// ===== Spela online: två mobiler kopplas ihop med en kod =====
// Först provas direktkontakt (WebRTC, där PeerJS server hjälper mobilerna att hitta varandra). Går inte det spelas
// matchen via servrarna i relay.js. Båda vägarna fungerar var för sig, och ingen av dem kräver samma nät.
// Varje mobil äger sin spelares kast: bara den som kastar kan lägga till och ändra sina egna pilar.
const Net = {
  on: false, // i ett rum eller en match
  live: false, // kontakt just nu
  local: false, // samma rum: den andra mobilen visar och ändrar matchen här (room.js)
  remote: false, // jag är den mobilen
  me: 0, // 0 = skapade rummet, 1 = gick med
  code: "",
  far: null, // den andra: {name, f, ready}
  set: null, // spelet och reglerna, bestäms av den som skapade rummet
  ready: false,
  peer: null,
  conn: null,
  opt: {}, // egen PeerServer: {host, port, path}
  id: (code) => "pilraknaren-" + code,

  load() {
    return (this.lib ||= new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = "lib/peerjs.min.js";
      s.onload = ok;
      s.onerror = () => {
        this.lib = null;
        no(new Error("lib"));
      };
      document.head.append(s);
    }));
  },
  // Skapa ett rum och få en kod, eller öppna samma rum igen
  async host(code, local) {
    this.reset();
    this.local = !!local;
    this.on = true;
    this.me = 0;
    const run = this.run,
      fixed = !!code;
    Air.start();
    if (fixed) {
      this.code = code;
      this.door();
    }
    for (let i = 0; i < 20; i++) {
      const c = code || String(10000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90000)),
        err = await this.open(this.id(c)).catch((e) => e.type || e.message);
      if (run !== this.run) return;
      if (err === "unavailable-id") {
        if (fixed) await new Promise((ok) => setTimeout(ok, 2500)); // servern minns den gamla anslutningen en stund
        if (run !== this.run) return;
        continue;
      }
      // utan PeerJS går det att hitta varandra via servrarna i relay.js
      if (err && !(await Air.ready())) throw new Error(err);
      if (run !== this.run) return;
      this.code = c;
      if (!err) this.peer.on("connection", (conn) => this.answer(conn));
      this.door();
      return;
    }
    if (!fixed) throw new Error("unavailable-id");
  },
  // Lyssna efter någon som kommer via servrarna, så länge vi inte redan har direktkontakt
  door() {
    const want = this.on && this.me === 0 && this.code && !(this.live && !this.conn.relay);
    if (!want) {
      this.ajar?.close();
      this.ajar = null;
    } else
      this.ajar ||= new Door(this.code, (r) => {
        this.answer(r);
        setTimeout(() => this.conn !== r && r.close(), 40000);
      });
  },
  async join(code) {
    this.reset();
    this.on = true;
    this.me = 1;
    this.code = code;
    const run = this.run;
    try {
      await this.dial();
    } catch (e) {
      if (run === this.run) throw e;
    }
  },
  open(id) {
    return this.load().then(
      () =>
        new Promise((ok, no) => {
          this.peer?.destroy();
          const p = (this.peer = id ? new Peer(id, this.opt) : new Peer(this.opt)),
            t = setTimeout(() => no(new Error("timeout")), 8000);
          p.on("open", () => (clearTimeout(t), ok()));
          p.on("error", (e) => {
            clearTimeout(t);
            this.fault?.(e.type);
            no(e);
          });
          // tappad kontakt med servern: behövs för att den andra ska hitta tillbaka
          p.on("disconnected", () => setTimeout(() => this.peer === p && !p.destroyed && p.disconnected && p.reconnect(), 2000));
        }),
    );
  },
  // Ring upp den som skapade rummet, på båda vägarna samtidigt. Direktkontakt är bäst och får några sekunders försprång.
  dial() {
    this.stop?.();
    return new Promise((ok, no) => {
      const run = this.run,
        from = Date.now(),
        lead = this.far?.relay ? 0 : 4000,
        tries = [];
      let done = false,
        there = false;
      const end = (e, conn) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        this.fault = this.stop = null;
        knock.close();
        for (const c of tries) if (c !== conn) c.close();
        e ? no(new Error(e)) : ok();
      };
      const go = (conn, wait = 0) => {
        if (done) return conn.close();
        tries.push(conn);
        conn.on("open", () =>
          setTimeout(
            () => {
              if (done || run !== this.run || !conn.open) return;
              this.use(conn);
              end(null, conn);
            },
            Math.max(0, from + wait - Date.now()),
          ),
        );
      };
      const t = setTimeout(() => end(there || Air.pipes.some((q) => q.up) ? "timeout" : "network"), 26000);
      this.stop = () => end("stopp");
      const knock = new Knock(this.code, (r) => {
        there = true;
        go(r, lead);
      });
      // PeerJS vet om rummet finns. Gör det inte det får den andra vägen en stund på sig innan vi ger upp.
      this.fault = (e) => e === "peer-unavailable" && setTimeout(() => there || end(e), 5000);
      (async () => {
        if (!this.peer || this.peer.destroyed || !this.peer.open) await this.open();
        if (!done && run === this.run) go(this.peer.connect(this.id(this.code), { reliable: true }));
      })().catch(() =>
        setTimeout(() => there || end(Air.pipes.some((q) => q.up) ? "timeout" : "network"), Math.max(0, from + 14000 - Date.now())),
      );
    });
  },
  // Bara en motståndare släpps in, och samma person får komma tillbaka
  answer(conn) {
    conn.on("open", () => {
      // kopplingen kan säga till två gånger att den är öppen, men får bara en lyssnare. Annars räknas varje tryck dubbelt.
      if (conn.greeted) return;
      conn.greeted = true;
      const first = (m) => {
        if (m?.t !== "hej") return;
        conn.off("data", first);
        if (this.far && this.far.uid !== m.uid && !(this.local && !this.live)) {
          conn.send({ t: "full" });
          return setTimeout(() => conn.close(), 500);
        }
        this.use(conn);
        this.got(m);
      };
      conn.on("data", first);
    });
  },
  use(conn) {
    if (this.conn && this.conn !== conn) this.conn.close();
    this.conn = conn;
    this.bye = false;
    this.seen = Date.now();
    this.sent = "";
    this.farAt = null;
    if (!conn.wired) {
      conn.wired = true;
      conn.on("data", (m) => this.conn === conn && this.got(m));
      conn.on("close", () => this.conn === conn && this.lost());
    }
    clearInterval(this.beat);
    this.beat = setInterval(
      () => {
        this.send({ t: "puls" });
        if (Date.now() - this.seen > (conn.relay ? 17000 : 10000)) this.lost();
      },
      conn.relay ? 5000 : 3000,
    );
    this.live = true;
    this.door();
    this.hello(true);
    this.push(true);
    this.change();
  },
  send(m) {
    try {
      if (this.conn?.open) this.conn.send(m);
    } catch {}
  },
  // Kontakten bröts. Den som gick med ringer upp igen, den andra väntar.
  lost() {
    if (!this.on || !this.conn) return;
    const c = this.conn;
    this.conn = null;
    this.live = false;
    clearInterval(this.beat);
    c.close();
    this.door();
    if (this.far && !this.match()) this.far.ready = false;
    this.change();
    if (this.me === 1) this.again();
  },
  again() {
    const run = this.run;
    clearTimeout(this.retry);
    this.retry = setTimeout(async () => {
      if (run !== this.run || this.live || !this.on) return;
      try {
        await this.dial();
      } catch {
        if (run === this.run) this.again();
      }
    }, 2500);
  },
  // Fortsätt en pausad onlinematch efter omladdning eller avbrott
  resume() {
    const N = S.match?.net;
    if (!N || (this.on && this.code === N.code)) return;
    const run = (this.run || 0) + 1;
    if (N.me) {
      this.reset();
      Object.assign(this, { on: true, me: 1, code: N.code });
      this.again();
    } else
      this.host(N.code).catch(() => {
        if (this.run === run) setTimeout(() => this.run === run && ((this.on = false), this.resume()), 5000);
      });
    this.far = { name: S.match.names[1 - N.me], uid: N.uid, acc: N.acc, ready: true };
    this.change();
  },
  // Tillbaka från en annan app, till exempel efter att ha skickat koden: se till att den andra hittar hit
  async wake() {
    if (!this.on || document.hidden) return;
    const p = this.peer,
      run = this.run;
    Air.wake();
    if (p && !p.destroyed && p.disconnected) p.reconnect();
    else if (this.me === 0 && this.code && p?.destroyed) {
      const err = await this.open(this.id(this.code)).catch((e) => e.type || e.message);
      if (run !== this.run) return;
      if (err) return setTimeout(() => run === this.run && this.wake(), 3000);
      this.peer.on("connection", (conn) => this.answer(conn));
    }
    if (this.me === 1 && !this.live && this.far) this.again();
  },
  reset() {
    this.run = (this.run || 0) + 1;
    clearInterval(this.beat);
    clearTimeout(this.retry);
    this.stop?.();
    if (this.remote) this.giveBack();
    this.local = false;
    this.told = "";
    this.ajar?.close();
    this.ajar = null;
    Air.rest();
    const old = this.conn;
    this.conn = this.far = this.set = this.fault = null;
    this.on = this.live = this.ready = this.bye = false;
    this.code = this.sent = this.said = "";
    old?.close();
    this.peer?.destroy();
    this.peer = null;
  },
  leave() {
    S.room = S.join = null;
    if (!this.on) return save();
    this.send({ t: "adjo" });
    const p = this.peer,
      c = this.conn;
    this.peer = this.conn = null; // låt hejdå hinna fram
    setTimeout(() => {
      c?.close();
      p?.destroy();
    }, 400);
    this.reset();
    save();
    this.change();
  },

  // ---------- Det som skickas ----------
  mine() {
    const i = trainee();
    // med konto spelar man under sitt användarnamn, och den andra kan bli vän med mig efteråt
    return { name: Moln.me?.name || names()[i], f: S.fl[i], ...(Moln.me ? { acc: Moln.uid } : {}) };
  },
  // Vem jag är, och för den som skapade rummet: vad som ska spelas
  hello(force) {
    if (!this.live) return;
    const m = { t: "hej", uid: (S.uid ||= Math.random().toString(36).slice(2, 12)), ...this.mine(), ready: this.ready };
    if (this.me === 0 && this.local) m.local = 1;
    else if (this.me === 0 && this.far) m.set = this.set = this.rules();
    const s = JSON.stringify(m);
    if (force || s !== this.said) this.send(m);
    this.said = s;
  },
  rules() {
    if (this.match()) return this.set;
    const g = S.game,
      [needL, needS] = MODES[g] ? [S.modeL, 1] : [S.needL, S.needS],
      a = this.mine(),
      b = this.far,
      f = b.f === a.f ? (a.f + 1) % FLIGHTS.length : b.f,
      id = this.set?.id || Date.now();
    return {
      id,
      game: g,
      out: S.out,
      needL,
      needS,
      start: this.first || 0,
      names: [a.name, key(b.name) === key(a.name) ? (unnamed(a.name) ? "Spelare 2" : a.name.slice(0, 14) + " 2") : b.name],
      fl: [a.f, f],
    };
  },
  build() {
    const R = this.set,
      M = newMatch({ ...R, net: { code: this.code, me: this.me, uid: this.far?.uid, acc: this.far?.acc, g: 0 } });
    M.id = M.date = R.id;
    return M;
  },
  match: () => (S.match?.net ? S.match : null),
  at: (M) => [M.net.g, M.setNo, M.legNo],
  // Skicka läget när något ändrats. Hela matchen följer med när den andra ligger efter.
  push(force) {
    if (this.local) return this.cast(force);
    const M = this.match();
    if (!this.live || !M) return;
    const at = this.at(M),
      m = {
        t: "lage",
        at,
        id: M.id,
        turns: M.turns.map((t) => ({
          p: t.p,
          d: t.d.map(({ n, m, k, q, c, v, a }) => ({
            n,
            m,
            k,
            ...(v ? { v, a } : {}),
            ...(q ? { q } : {}),
            ...(c ? { c: [c[0], c[1]] } : {}),
          })),
        })),
      },
      s = JSON.stringify(m);
    if (!force && s === this.sent) return;
    this.sent = s;
    if (String(this.farAt) !== String(at)) {
      const { net, turns, bots, cup, lu, team, ...rest } = M;
      m.M = rest;
    }
    this.send(m);
  },
  // Bild på tavlan efter varje pil. Allt utanför tavlans kant klipps bort innan bilden skickas.
  async photo(d) {
    if (!this.live || !crop || this.conn.relay) return; // bilderna går bara direkt mellan mobilerna
    const P = [...Array(72)].map((_, i) => crop.G.toImage(1.4 * Math.sin(i / 11.459), -1.4 * Math.cos(i / 11.459))),
      lim = (v, hi) => Math.max(0, Math.min(hi, v)),
      x0 = lim(Math.min(...P.map((p) => p[0])), crop.w),
      x1 = lim(Math.max(...P.map((p) => p[0])), crop.w),
      y0 = lim(Math.min(...P.map((p) => p[1])), crop.h),
      y1 = lim(Math.max(...P.map((p) => p[1])), crop.h),
      k = 460 / Math.max(x1 - x0, y1 - y0),
      q = crop.cw / crop.w, // från utsnittets bildpunkter till kamerans
      cv = Object.assign(document.createElement("canvas"), { width: 460, height: 460 }),
      x = cv.getContext("2d");
    x.fillRect(0, 0, 460, 460);
    x.translate((460 - (x1 - x0) * k) / 2 - x0 * k, (460 - (y1 - y0) * k) / 2 - y0 * k);
    x.beginPath();
    for (const p of P) x.lineTo(p[0] * k, p[1] * k);
    x.clip();
    film(x, crop.x0 + x0 * q, crop.y0 + y0 * q, (x1 - x0) * q, (y1 - y0) * q, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k);
    const b = await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.74));
    if (b) this.send({ t: "bild", k: d.k, b: await b.arrayBuffer() });
  },

  // ---------- Det som kommer ----------
  got(m) {
    this.seen = Date.now();
    if (!m || typeof m !== "object") return;
    if (m.t === "hej") {
      const was = this.far;
      this.far = {
        name: cleanName(m.name),
        f: cleanInt(m.f, 0, 5),
        uid: String(m.uid || "").slice(0, 12),
        ready: !!m.ready,
        acc: /^[\w-]{6,128}$/.test(m.acc) ? m.acc : "",
        relay: this.conn?.relay,
      };
      if (this.me === 1 && m.local && !this.remote) this.borrow();
      if (this.me === 1 && m.set) {
        this.set = cleanSet(m.set);
        // reglerna ändrades medan jag redan står och väntar
        if (this.match() && !started() && this.set && $("play").hidden === false) {
          S.match = this.build();
          save();
          render();
        }
      }
      if (this.me === 0) this.hello();
      if (!was) navigator.vibrate?.(60);
      if (this.hosting() && was?.uid !== this.far.uid) this.meet();
      this.change();
    } else if (m.t === "synka") {
      this.hello(true);
      this.push(true);
    } else if (this.remote && m.t === "rum") this.mirror(m);
    else if (this.remote && m.t === "narbild") this.photoOf(m);
    else if (this.remote && m.t === "vrid") this.question(m);
    else if (this.remote && m.t === "stat" && Array.isArray(m.s)) {
      this.stat = cleanStat(m.s);
      if (S.match && !isBot()) status(...this.stat);
    } else if (m.t === "gor") this.obey(m);
    else if (m.t === "lage") this.take(m);
    else if (m.t === "bild" && m.b?.byteLength < 3e5) this.picture(m);
    else if (m.t === "adjo") {
      if (this.remote) return this.part(`${this.far.name} har avslutat.`);
      this.bye = true;
      if (!this.match()) this.far = null;
      this.lost();
    } else if (m.t === "full") {
      this.reset();
      this.why = "Det är redan två mobiler i den matchen.";
      this.change();
    }
  },
  // Den andras läge: ta deras kast, behåll mina egna
  take(m) {
    const M = this.match(),
      at = Array.isArray(m.at) ? m.at.map((v) => cleanInt(v, 0, 999)) : null;
    if (!M || at?.length !== 3) return;
    this.farAt = at;
    const mine = this.at(M),
      i = at.findIndex((v, j) => v !== mine[j]),
      ahead = i >= 0 ? at[i] > mine[i] : m.id !== M.id && this.me === 1;
    if (i >= 0 && !ahead) return this.push(true);
    if (ahead) {
      const R = cleanMatch(m.M, M);
      if (!R) return this.push(true); // be om hela matchen
      keepScore();
      remember(turn());
      R.turns = cleanTurns(m.turns) || R.turns;
      R.net = { ...M.net, g: at[0] };
      if (R.id === M.id) Object.assign(R, { cam: M.cam, fix: M.fix });
      S.match = R;
      if ($("winner").open) $("winner").close();
      clean();
      Sound.stopTune(1.2);
      save();
      render();
      Caller.leg(R);
      return this.change();
    }
    if (m.id !== M.id) {
      // olika returmatcher: den som skapade rummet bestämmer
      this.farAt = null;
      return this.push(true);
    }
    const T = cleanTurns(m.turns);
    if (!T) return;
    const me = M.net.me,
      was = JSON.stringify(M.turns),
      old = M.turns,
      N = [];
    for (let j = 0; j < Math.max(T.length, old.length); j++) {
      const a = old[j],
        b = T[j];
      N.push((a || b).p === me ? a || { p: me, d: [] } : b || a);
    }
    if (JSON.stringify(N) === was) return;
    M.turns = N;
    const L = N.length - 1,
      t = N[L],
      more = t.p !== me && t.d.length > (old[L]?.d.length || 0);
    if (more) {
      newest = t.d.at(-1).k;
      return after(t.d.at(-1));
    }
    save();
    render();
    const c = calc(M);
    if (c.win >= 0) return winner(c);
    if ($("winner").open) {
      $("winner").close();
      won = false;
      Sound.stopTune();
    }
    if (N.length > old.length && t.p === me) {
      keepScore();
      navigator.vibrate?.([40, 60, 40]);
      announce(c);
    }
  },
  picture(m) {
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(new Blob([m.b], { type: "image/jpeg" }));
    showFar(this.url);
  },
  change() {
    Moln.net();
    if (this.local || this.remote) return this.face();
    if (!$("play").hidden && this.match()) {
      render();
      armAuto(calc(S.match));
    } else if (view === "room" || view === "online") setup();
  },
};
// Min tur? Annars kastar datorn eller den som är med online
const isFar = (M = S.match, p = M?.turns.at(-1).p) => !!M?.net && p !== M.net.me;
// Före första pilen väntar båda tills den andra också har startat
const waiting = () => !!S.match?.net && !started() && !(Net.live && Net.far?.ready);
const notMe = () => !!isBot() || isFar() || waiting();

// ---------- Lita inte på det som kommer utifrån ----------
const cleanInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(+v) || 0)),
  cleanName = (v) =>
    String(v ?? "")
      .trim()
      .slice(0, 16) || "Motståndare";
// En inskriven runda
const cleanSum = (d) => {
  const v = cleanInt(d.v, 1, 3);
  return { n: cleanInt(d.n, 0, 180), m: d.m ? 1 : 0, v, ...(Number.isFinite(d.a) ? { a: cleanInt(d.a, 0, v) } : {}) };
};
function cleanTurns(T) {
  if (!Array.isArray(T) || !T.length || T.length > 2000) return null;
  return T.map((t) => ({
    p: cleanInt(t?.p, 0, 1),
    d: (Array.isArray(t?.d) ? t.d : []).slice(0, 3).map((d) => {
      if (d?.v) return { ...cleanSum(d), k: "f" + String(d.k).slice(0, 20).replace(/^f/, "") };
      const n = +d?.n === 25 ? 25 : cleanInt(d?.n, 0, 20),
        m = n ? cleanInt(d.m, 0, n === 25 ? 2 : 3) : 0,
        c = Array.isArray(d?.c) && d.c.slice(0, 2).every(Number.isFinite) ? [d.c[0], d.c[1]] : null;
      return { n: m ? n : 0, m, k: "f" + String(d?.k).slice(0, 20).replace(/^f/, ""), ...(d?.q ? { q: 1 } : {}), ...(c ? { c } : {}) };
    }),
  }));
}
function cleanSet(R) {
  if (!R || (!CLASSIC[R.game] && MODES[R.game]?.kind !== "fun") || !Array.isArray(R.names) || !Array.isArray(R.fl)) return null;
  return {
    id: cleanInt(R.id, 1, 9e15),
    game: String(R.game),
    out: R.out === "single" ? "single" : "double",
    needL: cleanInt(R.needL, 1, 11),
    needS: cleanInt(R.needS, 1, 7),
    start: cleanInt(R.start, 0, 1),
    names: [0, 1].map((i) => cleanName(R.names[i])),
    fl: [0, 1].map((i) => cleanInt(R.fl[i], 0, 5)),
  };
}
// Hela matchen från den andra, när den har gått vidare till nästa leg eller en returmatch
function cleanMatch(R, M) {
  const s = cleanSet(R);
  if (!s) return null;
  const legs = (l) => {
    try {
      return pack(cleanTurns(unpack(l.t)) || []);
    } catch {
      return [];
    }
  };
  const two = (v) => [0, 1].map((i) => cleanInt(v?.[i], 0, 99)),
    X = newMatch(s);
  return Object.assign(X, {
    id: s.id,
    date: cleanInt(R.date, 1, 9e15),
    names: M.names,
    fl: M.fl,
    setNo: cleanInt(R.setNo, 0, 99),
    legNo: cleanInt(R.legNo, 0, 99),
    sets: two(R.sets),
    legs: two(R.legs),
    done: (Array.isArray(R.done) ? R.done : []).slice(0, 200).map((l) => ({
      s: cleanInt(l?.s, 0, 99),
      l: cleanInt(l?.l, 0, 99),
      w: cleanInt(l?.w, 0, 1),
      t: legs(l),
    })),
  });
}
document.addEventListener("visibilitychange", () => Net.wake());
addEventListener("online", () => Net.wake());
