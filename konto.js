// ===== Konto, vänner och öppna matcher (Firebase) =====
// Firebase sköter vem man är, vilka man känner och vilka som letar match. Själva matchen går direkt mellan mobilerna (net.js).
// Innan nycklar.js säger klar är allt det här dolt, och appen fungerar som vanligt.
const foldName = (n) =>
  n
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const goodName = (n) => /^[\p{L}\d_]{3,14}$/u.test(n.trim()) && /^[a-z0-9_]{3,14}$/.test(foldName(n));
const hashOf = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};
const INNE = 150000; // hörs appen inte av på så länge räknas man som borta
const Moln = {
  on: !!FIREBASE?.klar && !window.claude,
  state: "ute", // ute, laddar, namn (inloggad men utan användarnamn) eller inne
  uid: "",
  me: null, // {name, key, f, avg, n, c}
  friends: new Map(), // id -> {name, f, avg, on, play}
  asks: new Map(), // de som vill bli vänner med mig
  invites: new Map(), // de som utmanar mig just nu
  blocks: {},
  lobby: [],
  waits: [], // det jag väntar på: {kind: "open"} och {kind: "vän", id, name}
  subs: [],
  per: new Map(),
  skew: 0,

  // ---------- Starta ----------
  load() {
    return (this.lib ||= new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = "lib/firebase.js";
      s.onload = ok;
      s.onerror = () => {
        this.lib = null;
        no(new Error("lib"));
      };
      document.head.append(s);
    }).then(() => this.boot()));
  },
  boot() {
    const { emulator, klar, ...conf } = FIREBASE,
      app = FB.initializeApp(conf);
    this.auth = FB.initializeAuth(app, {
      persistence: [FB.indexedDBLocalPersistence, FB.browserLocalPersistence],
      popupRedirectResolver: FB.browserPopupRedirectResolver,
    });
    this.auth.languageCode = "sv";
    this.db = FB.getDatabase(app);
    if (emulator) {
      FB.connectAuthEmulator(this.auth, "http://localhost:" + emulator.auth, { disableWarnings: true });
      FB.connectDatabaseEmulator(this.db, "localhost", emulator.db);
    }
    return new Promise((ok) =>
      FB.onAuthStateChanged(this.auth, (u) => {
        this.who(u);
        ok();
      }),
    );
  },
  at(p) {
    return FB.ref(this.db, p);
  },
  async get(p) {
    return (await FB.get(this.at(p))).val();
  },
  put(p, v) {
    return FB.set(this.at(p), v);
  },
  del(p) {
    return FB.remove(this.at(p));
  },
  watch(p, f, q) {
    const off = FB.onValue(
      q || this.at(p),
      (s) => f(s.val()),
      () => {},
    );
    this.subs.push(off);
    return off;
  },
  now() {
    return Date.now() + this.skew;
  },
  // Någon loggade in eller ut
  who(u) {
    this.quiet();
    this.user = u;
    this.uid = u?.uid || "";
    this.me = null;
    this.state = u ? "laddar" : "ute";
    if ((S.acc || "") !== this.uid) {
      S.acc = this.uid;
      delete S.prof;
      save();
    }
    if (!u) return this.draw();
    // samma mobil som sist: visa namnet direkt, även utan nät
    if (S.prof) this.enter(S.prof);
    this.watch("users/" + this.uid, (p) => {
      if (p?.name) return this.enter(p);
      this.state = "namn";
      this.me = null;
      this.draw();
    });
    this.mode();
    this.draw();
  },
  enter(p) {
    const first = !this.me;
    this.me = p;
    S.prof = p;
    this.state = "inne";
    if (first) {
      this.adopt(p.name);
      this.listen();
      Notis.start();
    }
    save();
    this.draw();
    if (first && this.next && view === "konto") {
      const v = this.next;
      this.next = "";
      go(v);
    }
  },
  // Mitt namn på den här mobilen ska vara kontots namn, så att matcherna hamnar rätt
  adopt(n) {
    if (S.names.some((q, i) => !S.bots[i] && key(q) === key(n))) return;
    const i = trainee();
    if (unnamed(names()[i])) S.names[i] = n;
  },
  listen() {
    const u = this.uid;
    Chatt.listen();
    Liga.listen();
    this.watch(".info/serverTimeOffset", (v) => (this.skew = v || 0));
    this.watch(".info/connected", (v) => {
      this.up = !!v;
      if (v) this.plug();
      this.draw();
    });
    this.watch("friends/" + u, (v) => {
      const ids = Object.keys(v || {});
      for (const id of this.friends.keys()) if (!ids.includes(id)) this.unfollow(id);
      for (const id of ids) if (!this.friends.has(id)) this.follow(id);
      this.draw();
    });
    this.watch("requests/" + u, async (v) => {
      const ids = Object.keys(v || {}).filter((id) => !this.blocks[id]),
        L = await Promise.all(ids.map((id) => this.person(id)));
      // har jag redan frågat den andra vill vi samma sak
      for (const id of ids)
        if (this.friends.has(id)) this.deny(id).catch(() => {});
        else if (await this.get(`sent/${u}/${id}`).catch(() => null)) return this.accept(id).catch(() => {});
      const had = this.asks.size;
      this.asks = new Map(ids.map((id, i) => [id, L[i]]).filter((x) => x[1]));
      if (this.asks.size > had) navigator.vibrate?.(40);
      this.draw();
    });
    this.watch("blocks/" + u, (v) => {
      this.blocks = v || {};
      this.draw();
    });
    this.watch("invites/" + u, async (v) => {
      const L = Object.entries(v || {}).filter(([id, q]) => q.ok === undefined && this.now() - q.t < 3 * 60000 && !this.blocks[id]);
      const P = await Promise.all(L.map(([id]) => this.friends.get(id)?.name || this.person(id).then((p) => p?.name)));
      this.invites = new Map(L.map(([id, q], i) => [id, { ...q, name: P[i] }]).filter((x) => x[1].name));
      askInvite();
    });
  },
  person(id) {
    return this.get("users/" + id).catch(() => null);
  },
  follow(id) {
    const f = { name: "", f: 0 };
    this.friends.set(id, f);
    const a = FB.onValue(
        this.at("users/" + id),
        (s) => {
          Object.assign(f, s.val() || { name: "Raderat konto", gone: 1 });
          this.draw();
        },
        () => {},
      ),
      b = FB.onValue(
        this.at("status/" + id),
        (s) => {
          const v = s.val() || {};
          f.seen = Math.max(0, ...Object.values(v.on || {}));
          f.began = +v.play || 0;
          this.fresh(f);
          this.draw();
        },
        () => {},
      ),
      // matchen som pågår, veckan och duellen (titta.js och topp.js)
      more = [
        ["live/" + id + "/h", "lh"],
        ["live/" + id + "/t", "lt"],
        ["week/" + id, "week"],
        ["duels/" + Duell.pair(id), "duel"],
      ].map(([p, k]) =>
        FB.onValue(
          this.at(p),
          (s) => {
            f[k] = s.val();
            this.draw();
          },
          () => {},
        ),
      );
    this.per.set(id, () => [a, b, ...more].forEach((off) => off()));
  },
  // Inne är den vars app har hört av sig nyss. Mobilen hinner inte alltid säga till när den stänger appen,
  // så en gammal rad betyder ingenting. Svarar om något ändrades.
  fresh(f) {
    const was = `${f.on}${f.play}`,
      now = this.now();
    f.on = now - (f.seen || 0) < INNE;
    f.play = !f.on && now - (f.began || 0) < 3 * 36e5 && !(f.lt && now - f.lt > 30 * 6e4);
    return was !== `${f.on}${f.play}`;
  },
  beat() {
    if (!this.uid || this.state !== "inne") return;
    if (this.node && this.up && !this.off && !document.hidden) FB.set(this.node, FB.serverTimestamp()).catch(() => {});
    let d = false;
    for (const f of this.friends.values()) d = this.fresh(f) || d;
    if (d) this.draw();
  },
  unfollow(id) {
    this.per.get(id)?.();
    this.per.delete(id);
    this.friends.delete(id);
  },
  quiet() {
    this.node = null;
    Chatt.reset();
    Liga.reset();
    for (const f of this.subs) f();
    for (const f of this.per.values()) f();
    this.subs = [];
    this.per.clear();
    this.friends.clear();
    this.asks.clear();
    this.invites.clear();
    this.blocks = {};
    this.lobby = [];
    this.lobOff = null;
    this.waits = [];
    this.up = false;
    Object.assign(Topp, { mine: null, sent: "" });
  },

  // ---------- Vem är online ----------
  // Gratisnivån tillåter 100 samtidiga anslutningar. Därför kopplar appen ner när man spelar eller lägger undan mobilen.
  mode() {
    if (!this.uid) return;
    const play = $("setup").hidden && !$("play").hidden,
      want = !document.hidden && !play;
    clearTimeout(this.later);
    // Vännerna ska se direkt att man har lagt undan mobilen, annars får man inga notiser
    if (this.node && !this.off && !play) (want ? FB.set(this.node, FB.serverTimestamp()) : FB.remove(this.node)).catch(() => {});
    if (want) {
      if (this.off) FB.goOnline(this.db);
      else if (this.played) this.sync(); // var aldrig nedkopplad, så matchen måste skickas härifrån
      this.off = this.played = false;
      return;
    }
    if (play) this.played = true;
    if (this.off) return;
    this.later = setTimeout(
      async () => {
        if (play && this.up) await Promise.race([this.put(`status/${this.uid}/play`, FB.serverTimestamp()), nap(3000)]).catch(() => {});
        FB.goOffline(this.db);
        this.off = true;
        this.node = null;
      },
      play ? 3000 : 30000,
    );
  },
  async plug() {
    const u = this.uid,
      r = FB.push(this.at(`status/${u}/on`));
    try {
      await FB.onDisconnect(r).remove();
      const old = this.node;
      this.node = r;
      if (old) FB.remove(old).catch(() => {});
      if (!document.hidden) await FB.set(r, FB.serverTimestamp());
      await this.del(`status/${u}/play`);
      // städa bort egna rader som blev kvar när mobilen stängde appen
      for (const [k, t] of Object.entries((await this.get(`status/${u}/on`)) || {}))
        if (this.now() - t > 10 * 6e4) await this.del(`status/${u}/on/${k}`);
      // en match som inte lämnades på vanligt sätt
      if ($("play").hidden) {
        await this.del("live/" + u);
        await this.del("matchchat/" + u);
      }
    } catch {}
    for (const w of this.waits) w.posted = "";
    this.post();
    this.sync();
  },

  // ---------- Konto ----------
  async google() {
    await this.load();
    await FB.signInWithPopup(this.auth, new FB.GoogleAuthProvider());
  },
  async mail(fresh, m, p) {
    await this.load();
    await (fresh ? FB.createUserWithEmailAndPassword : FB.signInWithEmailAndPassword)(this.auth, m.trim(), p);
  },
  async forgot(m) {
    await this.load();
    await FB.sendPasswordResetEmail(this.auth, m.trim());
  },
  async logout() {
    if (S.push) await Notis.disable().catch(() => {});
    await this.tidy();
    await FB.signOut(this.auth);
  },
  // Ta bort det som säger att jag är online
  async tidy() {
    this.unwait();
    await Promise.race([this.del("status/" + this.uid), nap(2500)]).catch(() => {});
  },
  // Välj eller byt användarnamn. Matcherna som spelats under det gamla namnet på den här mobilen följer med.
  async setName(n) {
    n = n.trim();
    const k = foldName(n),
      was = this.me;
    if (!goodName(n)) throw new Error("namn");
    if (k !== was?.key) {
      const has = await this.get("names/" + k);
      if (has && has !== this.uid) throw new Error("upptaget");
      if (!has)
        await this.put("names/" + k, this.uid).catch(() => {
          throw new Error("upptaget");
        });
    }
    const i = trainee(),
      old = was?.name || names()[i];
    if (was) await FB.update(this.at("users/" + this.uid), { name: n, key: k });
    else await this.put("users/" + this.uid, { name: n, key: k, f: S.fl[i], c: FB.serverTimestamp() });
    if (was && was.key !== k) await this.del("names/" + was.key);
    if (!unnamed(old) && key(old) !== key(n)) {
      for (const r of await Store.all("matches")) {
        const j = seat(r, old);
        if (j < 0 || seat(r, n) >= 0) continue;
        r.names = r.names.map((q, x) => (x === j ? n : q));
        await Store.put("matches", r);
      }
    }
    const at = S.names.findIndex((q, j) => !S.bots[j] && key(q) === key(old));
    if (!S.names.some((q) => key(q) === key(n))) S.names[at < 0 ? i : at] = n;
    save();
    loadPast();
    this.sync();
  },
  // Allt som hör till kontot tas bort, även hos vännerna
  async erase(pass) {
    const u = this.uid,
      user = this.user,
      byMail = user.providerData.some((p) => p.providerId === "password");
    if (byMail) await FB.reauthenticateWithCredential(user, FB.EmailAuthProvider.credential(user.email, pass));
    else await FB.reauthenticateWithPopup(user, new FB.GoogleAuthProvider());
    this.unwait();
    const sent = Object.keys((await this.get("sent/" + u)) || {}),
      k = this.me?.key,
      F = [...this.friends.keys()];
    await Promise.allSettled([
      ...F.flatMap((f) => [
        this.del(`duels/${Duell.pair(f)}`),
        Chatt.drop(f),
        this.del(`friends/${f}/${u}`),
        this.del(`friends/${u}/${f}`),
        this.del(`invites/${f}/${u}`),
      ]),
      ...[...Liga.all.keys()].map((l) => Liga.leave(l)),
      ...sent.map((f) => this.del(`requests/${f}/${u}`)),
      ...[...this.asks.keys()].map((f) => this.deny(f)),
      ...Object.keys(this.blocks).map((f) => this.del(`sent/${f}/${u}`)),
      ...["sent", "blocks", "matches", "status", "lobby", "joins", "live", "week", "matchchat", "push", "ligor"].map((p) =>
        this.del(`${p}/${u}`),
      ),
    ]);
    for (const f of this.subs) f();
    this.subs = [];
    await this.del("users/" + u);
    if (k) await this.del("names/" + k);
    delete S.prof;
    delete S.molnAt;
    delete S.push;
    await FB.deleteUser(user);
  },

  // ---------- Vänner ----------
  async ask(n) {
    this.direct = false;
    const k = foldName(n);
    if (!/^[a-z0-9_]{3,14}$/.test(k)) return "Ett användarnamn har 3 till 14 bokstäver eller siffror.";
    if (k === this.me.key) return "Det där är du.";
    const id = await this.get("names/" + k);
    if (!id) return `Det finns ingen som heter ${n.trim()}.`;
    if (this.friends.has(id)) return `Du och ${this.friends.get(id).name} är redan vänner.`;
    if (this.blocks[id]) return "Du har blockerat den personen. Ta bort blockeringen under Konto först.";
    if (this.asks.has(id)) {
      await this.accept(id);
      this.direct = true; // ni ville bli vänner båda två
      return "";
    }
    await this.askId(id);
    return "";
  },
  async askId(id) {
    // har den andra blockerat mig säger reglerna nej. Det ska inte synas.
    await this.put(`sent/${this.uid}/${id}`, FB.serverTimestamp());
    await this.put(`requests/${id}/${this.uid}`, FB.serverTimestamp()).then(
      () => Notis.send(id, "fragar"),
      () => {},
    );
  },
  async accept(id) {
    const u = this.uid,
      t = FB.serverTimestamp();
    await FB.update(FB.ref(this.db), { [`friends/${u}/${id}`]: t, [`friends/${id}/${u}`]: t, [`requests/${u}/${id}`]: null });
    Notis.send(id, "ja");
    this.unsent(id);
  },
  deny(id) {
    this.del(`sent/${id}/${this.uid}`).catch(() => {});
    return this.del(`requests/${this.uid}/${id}`);
  },
  async unfriend(id) {
    const u = this.uid;
    await Duell.drop(id).catch(() => {});
    await Chatt.drop(id);
    await FB.update(FB.ref(this.db), { [`friends/${u}/${id}`]: null, [`friends/${id}/${u}`]: null });
    this.unsent(id);
  },
  // Glöm gamla förfrågningar åt båda håll, annars skulle en ny räknas som ett ja
  unsent(id) {
    for (const p of [`sent/${this.uid}/${id}`, `sent/${id}/${this.uid}`]) this.del(p).catch(() => {});
  },
  async block(id, name) {
    await this.put(`blocks/${this.uid}/${id}`, String(name).slice(0, 14));
    if (this.friends.has(id)) await this.unfriend(id);
    await Promise.allSettled([this.deny(id), this.del(`invites/${this.uid}/${id}`)]);
  },
  unblock(id) {
    return this.del(`blocks/${this.uid}/${id}`);
  },
  report(id, name, why) {
    return FB.set(FB.push(this.at("reports")), {
      from: this.uid,
      to: id,
      name: String(name).slice(0, 16),
      why,
      t: FB.serverTimestamp(),
    });
  },

  // ---------- Hitta en motståndare ----------
  // Öppna matcher läses bara medan sidan visas
  look(on) {
    if (on === !!this.lobOff) return;
    if (!on) {
      this.lobOff();
      this.subs = this.subs.filter((f) => f !== this.lobOff);
      this.lobOff = null;
      this.lobby = [];
      return;
    }
    this.lobOff = this.watch(
      "lobby",
      (v) => {
        this.lobby = Object.entries(v || {})
          .map(([id, q]) => ({ ...q, id, n: Math.max(1, Math.floor(q.S / 10)), S: q.S % 10 || 1 })) // S: antal set, och tiotalet är hur många som är med
          .filter((q) => q.id !== this.uid && !this.blocks[q.id] && (CLASSIC[q.g] || MODES[q.g]) && this.now() - q.t < 2 * 36e5)
          .sort((a, b) => b.t - a.t);
        this.seen = true;
        this.draw();
      },
      FB.query(this.at("lobby"), FB.orderByChild("t"), FB.limitToLast(40)),
    );
  },
  async host(w) {
    await Net.host();
    if (!Net.on) return;
    this.waits = [w];
    this.post();
  },
  // Bjud in en vän till rummet jag redan är i
  invite(id) {
    const f = this.friends.get(id);
    if (!f || !Net.on || Net.me || this.waits.some((w) => w.id === id)) return;
    Net.note = "";
    this.waits.push({ kind: "vän", id, name: f.name });
    setup();
  },
  pathOf(w) {
    return w.kind === "open" ? "lobby/" + this.uid : `invites/${w.id}/${this.uid}`;
  },
  // Lägg ut det jag väntar på, eller uppdatera det när något ändras i rummet
  post() {
    if (!this.up || !this.me) return;
    for (const w of [...this.waits]) this.postOne(w);
  },
  async postOne(w) {
    const g = S.game,
      open = w.kind === "open",
      [L, T] = MODES[g] ? [S.modeL, 1] : [S.needL, S.needS],
      R = { g, out: S.out, L, S: T + (open ? 10 * (SEATS - Net.free()) : 0) },
      s = JSON.stringify(R);
    if (s === w.posted) return;
    const fresh = !w.posted,
      p = this.pathOf(w);
    w.posted = s;
    const v = open
      ? { ...R, name: this.me.name, f: Net.mine().f, ...(this.me.avg ? { avg: this.me.avg } : {}), t: FB.serverTimestamp() }
      : { ...R, code: Net.code, t: FB.serverTimestamp() };
    try {
      if (fresh) {
        await FB.onDisconnect(this.at(p)).remove();
        if (open) await FB.onDisconnect(this.at("joins/" + this.uid)).remove();
      }
      await this.put(p, v);
    } catch {
      if (this.waits.includes(w)) this.fail(w);
      return;
    }
    if (fresh && w.id) Notis.send(w.id, "match");
    if (!this.waits.includes(w)) return this.del(p);
    if (!fresh || w.off) return;
    w.off = open
      ? this.watch("joins/" + this.uid, (J) => this.pick(J || {}))
      : this.watch(p + "/ok", (ok) => ok === false && this.waits.includes(w) && this.fail(w, `${w.name} tackade nej.`));
  },
  // Det blev inget. Är jag ensam i rummet stängs det, annars fortsätter vi.
  fail(w, why = "Matchen gick inte att lägga ut. Kolla att du har internet och försök igen.") {
    this.unwait(w);
    if (this.waits.length || Net.far) {
      Net.note = why;
      setTimeout(() => {
        if (Net.note !== why) return;
        Net.note = "";
        if (view === "room") setup();
      }, 5000);
      return this.draw();
    }
    const here = view === "room";
    Net.leave();
    Net.why = why;
    if (here) go("online");
  },
  // De som knackar på får koden, en i taget. Dyker någon inte upp får nästa chansen.
  pick(J) {
    clearTimeout(this.again);
    this.knocks = J;
    if (!this.waits.some((w) => w.kind === "open") || Net.free() < 1) return;
    const L = Object.entries(J).sort((a, b) => a[1].t - b[1].t),
      now = Date.now();
    if (this.given && Net.links.some((l) => l.P?.some((p) => p.acc === this.given.id))) this.given = null;
    if (this.given && now - this.given.t < 14000)
      return (this.again = setTimeout(() => this.pick(this.knocks), 14100 - now + this.given.t));
    const next = L.find(([id, q]) => !q.code && !this.blocks[id]);
    if (!next) return;
    this.given = { id: next[0], t: now };
    this.put(`joins/${this.uid}/${next[0]}/code`, Net.code).catch(() => {});
    this.again = setTimeout(() => this.pick(this.knocks), 14100);
  },
  // Någon kom, eller så slutade jag vänta. Utan w: på allt.
  unwait(w) {
    for (const q of w ? [w] : [...this.waits]) {
      const open = q.kind === "open";
      this.waits = this.waits.filter((x) => x !== q);
      if (open) {
        this.given = null;
        clearTimeout(this.again);
      }
      q.off?.();
      for (const p of open ? ["lobby/" + this.uid, "joins/" + this.uid] : [this.pathOf(q)]) {
        this.del(p).catch(() => {});
        FB.onDisconnect(this.at(p))
          .cancel()
          .catch(() => {});
      }
    }
  },
  // Gå med i en öppen match: knacka på och vänta på koden
  async enterOpen(id) {
    const p = `joins/${id}/${this.uid}`;
    await FB.onDisconnect(this.at(p))
      .remove()
      .catch(() => {});
    try {
      await this.put(p, { t: FB.serverTimestamp() });
    } catch {
      throw new Error("borta");
    }
    const code = await new Promise((ok) => {
      let had = false;
      const off = this.watch(p, (v) => {
        if (v?.code) end(v.code);
        else if (v) had = true;
        else if (had) end("");
      });
      const t = setTimeout(() => end(""), 30000),
        end = (c) => {
          clearTimeout(t);
          setTimeout(off);
          ok(c);
        };
    });
    this.del(p).catch(() => {});
    if (!code) throw new Error("borta");
    await Net.join(code);
  },
  async answerInvite(id, yes) {
    const q = this.invites.get(id);
    this.invites.delete(id);
    await this.put(`invites/${this.uid}/${id}/ok`, yes).catch(() => {});
    if (yes && q) await Net.join(q.code);
  },
  // Kopplingen ändrades (net.js)
  net() {
    if (!this.waits.length) return;
    // matchen startar eller är full: ingen mer släpps in
    if (!Net.on || Net.ready || Net.free() < 1) return this.unwait();
    for (const w of [...this.waits]) if (w.id && Net.links.some((l) => l.P?.some((p) => p.acc === w.id))) this.unwait(w);
    this.post();
    if (this.knocks) this.pick(this.knocks);
  },

  // ---------- Matcherna sparas på kontot ----------
  // Bara matcher där jag själv är med. Ändringar känns igen på en kontrollsumma, så att varje match skickas en gång.
  sync() {
    if (this.syncing) return (this.more = true);
    this.syncing = this.syncNow()
      .catch(() => {})
      .then(() => {
        this.syncing = null;
        if (this.more) {
          this.more = false;
          this.sync();
        }
      });
  },
  async syncNow() {
    const u = this.uid,
      n = this.me?.name;
    if (!u || !n || !this.up) return;
    if (S.molnAt?.u !== u) S.molnAt = { u, t: 0 };
    const M = this.at("matches/" + u),
      got = (await FB.get(FB.query(M, FB.orderByChild("u"), FB.startAt(S.molnAt.t + 1)))).val() || {},
      here = new Map((await Store.all("matches")).map((r) => [String(r.id), r]));
    let t = S.molnAt.t,
      fresh = false;
    for (const [id, q] of Object.entries(got)) {
      t = Math.max(t, q.u || 0);
      const mine = here.get(id);
      if (q.x) {
        if (mine) {
          await Store.del("matches", mine.id);
          here.delete(id);
          fresh = true;
        }
        continue;
      }
      const h = hashOf(q.r || "");
      if (mine?.moln === h) continue;
      // har matchen ändrats här sedan sist gäller den här mobilens version
      if (mine && this.pack(mine).h !== mine.moln) continue;
      const r = okRecord(q.r);
      if (!r) continue;
      r.moln = h;
      await Store.put("matches", r);
      here.set(id, r);
      fresh = true;
    }
    if (this.uid !== u) return;
    const up = [];
    for (const r of here.values()) {
      if (seat(r, n) < 0 || S.match?.id === r.id) continue;
      const { s, h } = this.pack(r);
      if (r.moln !== h) up.push([r, s, h]);
    }
    for (let i = 0; i < up.length; i += 20) {
      const L = up.slice(i, i + 20);
      await FB.update(M, Object.fromEntries(L.map(([r, s]) => [r.id, { u: FB.serverTimestamp(), r: s }])));
      for (const [r, , h] of L) {
        const now = await Store.get("matches", r.id);
        if (now) await Store.put("matches", { ...now, moln: h });
      }
    }
    S.molnAt = { u, t };
    save();
    this.saved = [...here.values()].filter((r) => seat(r, n) >= 0).length;
    // snittet som vänner och motståndare ser
    const mine = [...here.values()].filter((r) => isX01(r.game) && seat(r, n) >= 0).sort((a, b) => b.date - a.date),
      a = mine.length ? avg(Stats.total(mine.slice(0, 30), n)) : null,
      p = {
        n: this.saved,
        f:
          S.fl[
            Math.max(
              0,
              S.names.findIndex((q) => key(q) === key(n)),
            )
          ] ?? 0,
      };
    if (a != null && isFinite(a)) p.avg = Math.min(180, Math.round(a * 10) / 10);
    if (Object.entries(p).some(([k, v]) => this.me[k] !== v)) await FB.update(this.at("users/" + u), p);
    // märkena som vännerna ser. Egen skrivning, för databasens regler kanske inte känner till dem än.
    const m = Marken.mask();
    if (m && this.me.m !== m && !this.noMark) await FB.update(this.at("users/" + u), { m }).catch(() => (this.noMark = true));
    await Topp.post([...here.values()]).catch(() => {});
    await Duell.flush().catch(() => {});
    await Liga.flush().catch(() => {});
    if (fresh) loadPast();
    this.draw();
  },
  pack(r) {
    const { moln, ...rest } = r,
      s = JSON.stringify(rest);
    return { s, h: hashOf(s) };
  },
  // En match raderades i statistiken
  forget(id) {
    if (this.uid && this.up) this.put(`matches/${this.uid}/${id}`, { u: FB.serverTimestamp(), x: true }).catch(() => {});
  },
  draw() {
    clearTimeout(this.drawing);
    this.drawing = setTimeout(() => molnDraw(), 30);
  },
};
// En match från kontot, kontrollerad innan den sparas
function okRecord(s) {
  try {
    const r = JSON.parse(s);
    if (!Number.isFinite(r.id) || !Array.isArray(r.names) || !Array.isArray(r.legs) || (!CLASSIC[r.game] && !MODES[r.game])) return null;
    for (const l of r.legs) unpack(l.t);
    r.names = r.names.slice(0, 4).map((n) => String(n).slice(0, 20));
    return r;
  } catch {
    return null;
  }
}
document.addEventListener("visibilitychange", () => Moln.on && Moln.mode());
addEventListener("online", () => Moln.on && Moln.db && !Moln.off && FB.goOnline(Moln.db));
setInterval(() => Moln.beat(), 45000);
