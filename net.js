// ===== Spela online: mobiler kopplas ihop med en kod =====
// Den som skapade rummet är navet: alla andra mobiler är kopplade dit, och navet skickar vidare. Upp till fyra spelare,
// en eller flera vid varje mobil. Så kan två stå vid samma tavla och en tredje vara någon helt annanstans.
// Först provas direktkontakt (WebRTC, där PeerJS server hjälper mobilerna att hitta varandra). Går inte det spelas
// matchen via servrarna i relay.js. Båda vägarna fungerar var för sig, och ingen av dem kräver samma nät.
// Varje mobil äger kasten från sina egna spelare: bara den kan lägga till och ändra dem.
const SEATS = 4;
const Net = {
  on: false, // i ett rum eller en match
  local: false, // samma rum: den andra mobilen visar och ändrar matchen här (room.js)
  remote: false, // jag är den mobilen
  me: 0, // min plats i kedjan: 0 = skapade rummet
  code: "",
  // Kopplingarna. Navet har en per mobil som gått med, de andra har bara en, till navet.
  // {i, uid, conn, live, name, P: [spelarna där], ready, left (gick själv), gone (vi spelar vidare utan den)}
  links: [],
  set: null, // spelet, reglerna och spelarna, bestäms av den som skapade rummet
  st: [], // hur det står till med varje mobil, från navet
  ready: false,
  get conn() {
    return this.links[0]?.conn;
  },
  get live() {
    return this.links.some((l) => l.live);
  },
  // den första på andra sidan, när någon har presenterat sig
  get far() {
    return this.links.find((l) => l.name) || null;
  },
  peer: null,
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
    if (!local && !code) useTeam("net");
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
  // Lyssna efter någon som kommer via servrarna, så länge någon saknas eller får plats
  door() {
    const all = this.links.length && this.links.every((l) => l.gone || (l.live && !l.conn.relay)),
      want = this.on && this.me === 0 && this.code && !(all && (this.local || started())); // även när det är fullt, så att den som ringer får veta det
    if (!want) {
      this.ajar?.close();
      this.ajar = null;
    } else
      this.ajar ||= new Door(this.code, (r) => {
        this.answer(r);
        setTimeout(() => this.links.some((l) => l.conn === r) || r.close(), 40000);
      });
  },
  // Lediga platser för fler spelare
  free() {
    return SEATS - Math.max(1, this.seats().length) - this.links.reduce((n, l) => n + Math.max(1, l.P?.length || 0), 0);
  },
  async join(code) {
    this.reset();
    useTeam("net");
    this.on = true;
    this.me = 1;
    this.links = [{ i: 0 }];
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
        lead = this.links[0]?.relay ? 0 : 4000,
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
              this.use(this.links[0], conn);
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
  // Någon ringer. De som redan är med får komma tillbaka, nya släpps in så länge det finns plats och matchen inte har börjat.
  answer(conn) {
    conn.on("open", () => {
      // kopplingen kan säga till två gånger att den är öppen, men får bara en lyssnare. Annars räknas varje tryck dubbelt.
      if (conn.greeted) return;
      conn.greeted = true;
      const first = (m) => {
        if (m?.t !== "hej") return;
        conn.off("data", first);
        const uid = String(m.uid || "").slice(0, 12);
        let L = this.links.find((l) => l.uid === uid);
        const no = (w) => {
          conn.send({ t: "full", w });
          setTimeout(() => conn.close(), 500);
        };
        if (!L && this.local) {
          if (this.links[0]?.live) return no("rum");
          for (const l of this.links) this.cut(l);
          this.links = [];
        }
        if (!L && !this.local) {
          if (started()) return no("igang");
          if (this.free() < 1) return no("full");
        }
        if (!L) this.links.push((L = { uid }));
        L.P = cleanSeats(m.P, m);
        this.use(L, conn);
        this.got(L, m);
      };
      conn.on("data", first);
    });
  },
  use(L, conn) {
    if (L.conn && L.conn !== conn) L.conn.close();
    L.conn = conn;
    L.left = L.gone = false;
    if (this.match()?.net.S[L.i]) this.match().net.S[L.i].gone = false;
    L.seen = Date.now();
    L.sent = this.sent = "";
    L.farAt = null;
    clearTimeout(L.out);
    if (!conn.wired) {
      conn.wired = true;
      conn.on("data", (m) => L.conn === conn && this.got(L, m));
      conn.on("close", () => L.conn === conn && this.lost(L));
    }
    clearInterval(L.beat);
    L.beat = setInterval(
      () => {
        this.send({ t: "puls" }, L);
        if (Date.now() - L.seen > (conn.relay ? 17000 : 10000)) this.lost(L);
      },
      conn.relay ? 5000 : 3000,
    );
    L.live = true;
    this.door();
    this.hello(true);
    this.push(true, L);
    this.change();
  },
  send(m, L = this.links[0]) {
    try {
      if (L?.conn?.open) L.conn.send(m);
    } catch {}
  },
  cut(L) {
    const c = L.conn;
    L.conn = null;
    L.live = false;
    clearInterval(L.beat);
    clearTimeout(L.out);
    c?.close();
  },
  // Kontakten bröts. Den som gick med ringer upp igen, navet väntar.
  lost(L) {
    if (!this.on || !L.conn) return;
    this.cut(L);
    this.door();
    if (!this.match()) L.ready = false;
    if (this.me === 0 && !this.local) {
      // innan matchen har börjat blir platsen ledig igen
      const drop = () => {
        if (L.live || started() || !this.links.includes(L)) return;
        this.links = this.links.filter((l) => l !== L);
        this.door();
        this.renew();
        this.change();
      };
      if (L.left) drop();
      else L.out = setTimeout(drop, 25000);
    }
    this.hello();
    this.change();
    if (this.me) this.again();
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
      Object.assign(this, { on: true, me: 1, you: N.me, code: N.code });
      this.again();
    } else
      this.host(N.code).catch(() => {
        if (this.run === run) setTimeout(() => this.run === run && ((this.on = false), this.resume()), 5000);
      });
    const back = (i) => ({ i, uid: N.S[i].uid, gone: N.S[i].gone, name: this.who(i) || "Motståndare", P: this.P(i), ready: true });
    this.links = N.me
      ? [back(0)]
      : N.S.map((_, i) => i)
          .slice(1)
          .map(back);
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
    if (this.me && !this.live && this.far) this.again();
  },
  reset() {
    this.run = (this.run || 0) + 1;
    clearTimeout(this.retry);
    if ($("play").hidden) Chatt.rum = []; // nya mobiler, ny chatt
    this.stop?.();
    if (this.remote) this.giveBack();
    this.local = false;
    this.told = "";
    this.ajar?.close();
    this.ajar = null;
    Air.rest();
    const old = this.links;
    this.links = [];
    this.st = [];
    this.set = this.fault = null;
    this.on = this.ready = false;
    this.first = this.me = this.you = 0;
    this.code = this.sent = this.note = "";
    for (const l of old) this.cut(l);
    this.peer?.destroy();
    this.peer = null;
  },
  leave() {
    S.room = S.join = null;
    if (S.team === "net") useTeam("match");
    if (!this.on) return save();
    for (const l of this.links) this.send({ t: "adjo" }, l);
    const p = this.peer,
      C = this.links.map((l) => l.conn);
    this.peer = null; // låt hejdå hinna fram
    for (const l of this.links) ((l.conn = null), clearInterval(l.beat));
    setTimeout(() => {
      for (const c of C) c?.close();
      p?.destroy();
    }, 400);
    this.reset();
    save();
    this.change();
  },
  // Rummet stängdes, eller så kom jag inte in
  out(why) {
    if (this.match()) S.match = null;
    this.reset();
    if (S.team === "net") useTeam("match");
    save();
    this.why = why;
    if ($("setup").hidden) {
      stopCam();
      show("setup");
      go("online");
    } else if (view === "room" || view === "games") go("online");
    else this.change();
  },

  // ---------- Det som skickas ----------
  // Spelarna vid den här mobilen. Med konto spelar man under sitt användarnamn, och de andra kan bli vän med mig efteråt.
  seats() {
    const me = trainee();
    return S.names
      .map((_, i) => ({
        name: names()[i],
        f: S.fl[i],
        bot: S.bots[i],
        ...(i === me && Moln.me ? { name: Moln.me.name, acc: Moln.uid } : {}),
      }))
      .filter((p) => !p.bot)
      .slice(0, S.team === "net" ? SEATS - 1 : 1)
      .map(({ bot, ...p }) => p);
  },
  mine() {
    return this.seats()[0];
  },
  // Vilka som är med, och för den som skapade rummet: vad som ska spelas
  hello(force) {
    if (!this.live) return;
    const m = { t: "hej", uid: (S.uid ||= Math.random().toString(36).slice(2, 12)), ...this.mine(), P: this.seats(), ready: this.ready };
    if (this.me === 0 && this.local) m.local = 1;
    else if (this.me === 0) {
      m.set = this.set = this.rules();
      m.st = this.st = [
        { on: true, ready: this.ready },
        ...this.links.map((l) => ({ on: !!l.live, ready: !!l.ready, left: !!l.left, gone: !!l.gone })),
      ];
    }
    this.links.forEach((l, j) => {
      if (!l.live) return;
      const x = m.set ? { ...m, you: l.i ?? j + 1 } : m, // ett eget meddelande var, det kan ligga i kö en stund
        s = JSON.stringify(x);
      if (force || s !== l.said) this.send(x, l);
      l.said = s;
    });
  },
  // Spelarna i ordning, mobil för mobil. Alla mobiler får minst en plats.
  rules() {
    const M = this.match();
    if (M && started()) return this.set || { ...M, st: M.net.st, acc: M.net.acc };
    const g = S.game,
      [needL, needS] = MODES[g] ? [S.modeL, 1] : [S.needL, S.needS],
      E = [this.seats(), ...this.links.map((l) => (l.P?.length ? l.P : [{ name: "Motståndare", f: 1 }]))],
      many = E.map(() => 1),
      R = { id: this.set?.id || Date.now(), game: g, out: S.out, needL, needS, names: [], fl: [], st: [], acc: [] };
    let free = SEATS - E.length;
    E.forEach((P, i) => {
      const x = Math.max(0, Math.min(free, P.length - 1));
      many[i] += x;
      free -= x;
    });
    E.forEach((P, i) =>
      P.slice(0, many[i]).forEach((p) => {
        const same = (n) => R.names.some((q) => key(q) === key(n));
        let n = p.name;
        for (let k = 2; same(n); k++) n = unnamed(p.name) ? "Spelare " + k : p.name.slice(0, 14) + " " + k;
        let f = p.f;
        while (R.fl.includes(f)) f = (f + 1) % FLIGHTS.length;
        R.names.push(n);
        R.fl.push(f);
        R.st.push(i);
        R.acc.push(p.acc || "");
      }),
    );
    R.start = Math.min(this.first || 0, R.names.length - 1);
    return R;
  },
  build() {
    const { st, acc, ...R } = this.set,
      me = this.me ? this.you : 0,
      M = newMatch({
        ...R,
        net: {
          code: this.code,
          me,
          st,
          acc,
          S: this.me
            ? this.st.map((_, i) => ({ uid: i ? "" : this.links[0].uid }))
            : [{ uid: S.uid }, ...this.links.map((l) => ({ uid: l.uid }))],
          g: 0,
        },
      });
    M.id = M.date = R.id;
    this.links.forEach((l, j) => (l.i = this.me ? 0 : j + 1));
    this.built = JSON.stringify(this.set);
    return M;
  },
  // Någon kom, gick eller ändrade något medan jag redan står och väntar på att matchen ska börja
  renew() {
    if (!this.match() || started() || (!this.me && !this.links.length)) {
      if (this.match() && !started() && !this.me) this.toRoom();
      return;
    }
    if (!this.me) this.set = this.rules();
    if (!this.set || JSON.stringify(this.set) === this.built) return;
    if ($("play").hidden) return;
    S.match = this.build();
    save();
    render();
  },
  // Alla andra gick innan matchen började: tillbaka till rummet
  toRoom() {
    S.match = null;
    this.ready = false;
    if ($("setup").hidden) {
      stopCam();
      show("setup");
    }
    go("room");
  },
  // Spelarna vid en mobil i matchen, och vad de heter tillsammans
  P(i) {
    const M = this.match();
    return M ? M.names.map((name, p) => ({ name, f: M.fl[p], acc: M.net.acc?.[p] || "", p })).filter((q) => M.net.st[q.p] === i) : [];
  },
  who(i) {
    return listed(this.P(i).map((p) => p.name)) || "";
  },
  // De mobiler som saknas just nu: [plats, har den lämnat själv]
  away() {
    const M = this.match();
    if (!M) return [];
    if (!this.me) return this.links.filter((l) => !l.live && !l.gone).map((l) => [l.i, !!l.left]);
    if (!this.live) return [[0, !!this.links[0]?.left]];
    return this.st.flatMap((s, i) => (i === M.net.me || s.on || s.gone ? [] : [[i, !!s.left]]));
  },
  // De som inte har ställt upp sin mobil än
  slow() {
    const M = this.match();
    if (!M) return [];
    if (!this.me) return this.links.filter((l) => !l.gone && !(l.live && l.ready)).map((l) => l.i);
    if (!this.live || !this.st.length) return [0];
    return this.st.flatMap((s, i) => (i === M.net.me || s.gone || (s.on && s.ready) ? [] : [i]));
  },
  // Går det att spela vidare utan dem som saknas? Det avgör den som skapade matchen.
  canSkip() {
    const M = this.match();
    if (!M || this.me || !started()) return false;
    const off = this.links.filter((l) => !l.live).map((l) => l.i);
    return M.net.st.filter((i) => !off.includes(i)).length > 1;
  },
  skip() {
    for (const l of this.links)
      if (!l.live) {
        l.gone = true;
        S.match.net.S[l.i].gone = true;
      }
    save();
    this.hello(true);
    this.change();
  },
  // Den som är borta får tre missar när det är dess tur, så att turen går vidare
  pass() {
    clearTimeout(this.due);
    const gone = () => {
      const M = this.match();
      return M && !this.me && M.net.S[M.net.st[M.turns.at(-1).p]]?.gone && calc(M).win < 0;
    };
    if ($("play").hidden || !gone()) return;
    this.due = setTimeout(() => {
      if ($("play").hidden || !gone()) return;
      const M = S.match,
        t = turn();
      while (!calc(M).lock && t.d.length < 3) t.d.push({ n: 0, m: 0, k: ++kid });
      let c = calc(M);
      if (c.win < 0) {
        M.turns.push({ p: nextUp(M, c), d: [] });
        c = calc(M);
      }
      save();
      render();
      keepScore();
      c.win >= 0 ? winner(c) : announce(c);
    }, 900);
  },
  match: () => (S.match?.net ? S.match : null),
  at: (M) => [M.net.g, M.setNo, M.legNo],
  // Skicka läget när något ändrats. Hela matchen följer med när den andra ligger efter.
  push(force, only) {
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
    for (const l of only ? [only] : this.links) {
      if (!l.live || (!force && s === l.sent)) continue;
      l.sent = s;
      const { net, turns, bots, cup, lu, team, ...rest } = M;
      this.send(String(l.farAt) === String(at) ? m : { ...m, M: rest }, l);
    }
  },
  // Bild på tavlan efter varje pil. Allt utanför tavlans kant klipps bort innan bilden skickas.
  async photo(d) {
    const to = this.links.filter((l) => l.live && !l.conn.relay); // bilderna går bara direkt mellan mobilerna
    if (!to.length || !crop) return;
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
    if (!b) return;
    const m = { t: "bild", k: d.k, b: await b.arrayBuffer() };
    for (const l of to) this.send(m, l);
  },

  // ---------- Det som kommer ----------
  got(L, m) {
    L.seen = Date.now();
    if (!m || typeof m !== "object") return;
    if (m.t === "hej") {
      const was = L.name,
        P = cleanSeats(m.P, m);
      Object.assign(L, { name: P[0].name, P, ready: !!m.ready, relay: L.conn?.relay });
      L.uid = String(m.uid || "").slice(0, 12);
      if (this.me && m.local && !this.remote) this.borrow();
      if (this.me && m.set) {
        this.set = cleanSet(m.set);
        this.st = (Array.isArray(m.st) ? m.st : [])
          .slice(0, SEATS)
          .map((q) => ({ on: !!q?.on, ready: !!q?.ready, left: !!q?.left, gone: !!q?.gone }));
        this.you = cleanInt(m.you, 1, SEATS - 1);
      }
      this.renew();
      if (!this.me) this.hello();
      if (!was) navigator.vibrate?.(60);
      if (this.hosting() && !was) this.meet();
      this.change();
    } else if (m.t === "synka") {
      this.hello(true);
      this.push(true, L);
    } else if (this.remote && m.t === "rum") this.mirror(m);
    else if (this.remote && m.t === "narbild") this.photoOf(m);
    else if (this.remote && m.t === "vrid") this.question(m);
    else if (this.remote && m.t === "stat" && Array.isArray(m.s)) {
      this.stat = cleanStat(m.s);
      if (S.match && !isBot()) status(...this.stat);
    } else if (m.t === "gor") this.obey(m);
    else if (m.t === "lage") this.take(L, m);
    else if (m.t === "bild" && m.b?.byteLength < 3e5) {
      this.picture(m);
      if (!this.me) for (const l of this.links) if (l !== L && l.live && !l.conn.relay) this.send({ t: "bild", k: m.k, b: m.b }, l);
    } else if (m.t === "chatt") Chatt.hear(L, m.m);
    else if (m.t === "adjo") {
      if (this.remote) return this.part(`${L.name} har avslutat.`);
      if (this.me && !started()) return this.out(`${L.name || "Den som skapade matchen"} stängde matchen.`);
      L.left = true;
      if (this.local) this.links = this.links.filter((l) => l !== L || (this.cut(l), false));
      else this.lost(L);
      this.change();
    } else if (m.t === "full")
      this.out(
        { igang: "Matchen har redan börjat.", rum: "Det är redan en mobil kopplad till den matchen." }[m.w] ||
          `Matchen är full. Det går att vara ${SEATS} spelare.`,
      );
  },
  // Läget från en annan mobil: ta deras kast, behåll dem som jag har från någon annan
  take(L, m) {
    const M = this.match(),
      at = Array.isArray(m.at) ? m.at.map((v) => cleanInt(v, 0, 999)) : null;
    if (!M || at?.length !== 3) return;
    L.farAt = at;
    const mine = this.at(M),
      i = at.findIndex((v, j) => v !== mine[j]),
      ahead = i >= 0 ? at[i] > mine[i] : m.id !== M.id && !!this.me;
    if (i >= 0 && !ahead) return this.push(true, L);
    if (ahead) {
      const R = cleanMatch(m.M, M);
      if (!R) return this.push(true, L); // be om hela matchen
      keepScore();
      remember(turn());
      R.turns = cleanTurns(m.turns, M.names.length) || R.turns;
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
      L.farAt = null;
      return this.push(true, L);
    }
    const T = cleanTurns(m.turns, M.names.length);
    if (!T) return;
    const st = M.net.st,
      // navet litar på varje mobil om dess egna spelare, de andra litar på navet om alla utom sina egna
      theirs = (p) => (this.me ? st[p] !== M.net.me : st[p] === L.i),
      was = JSON.stringify(M.turns),
      old = M.turns,
      N = [];
    for (let j = 0; j < Math.max(T.length, old.length); j++) {
      const a = old[j],
        b = T[j];
      N.push(theirs((a || b).p) ? b || a : a || { p: b.p, d: this.me ? b.d : [] });
    }
    if (JSON.stringify(N) === was) return;
    M.turns = N;
    const E = N.length - 1,
      t = N[E],
      far = isFar(M, t.p),
      more = far && t.d.length > (old[E]?.d.length || 0);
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
    if (N.length > old.length) {
      keepScore();
      if (!far) navigator.vibrate?.([40, 60, 40]);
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
// Min tur? Annars kastar datorn eller någon vid en annan mobil
const isFar = (M = S.match, p = M?.turns.at(-1).p) => !!M?.net && M.net.st[p] !== M.net.me;
// Före första pilen väntar alla tills varje mobil är uppställd
const waiting = () => !!S.match?.net && !started() && !!Net.slow().length;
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
// Spelarna vid en mobil
const cleanAcc = (v) => (/^[\w-]{6,128}$/.test(v) ? v : ""),
  cleanSeats = (P, m) =>
    (Array.isArray(P) && P.length ? P : [m])
      .slice(0, SEATS - 1)
      .map((p) => ({ name: cleanName(p?.name), f: cleanInt(p?.f, 0, 5), acc: cleanAcc(p?.acc) }));
function cleanTurns(T, many = 2) {
  if (!Array.isArray(T) || !T.length || T.length > 2000) return null;
  return T.map((t) => ({
    p: cleanInt(t?.p, 0, many - 1),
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
  const N = R.names.slice(0, SEATS);
  if (!N.length) return null;
  return {
    id: cleanInt(R.id, 1, 9e15),
    game: String(R.game),
    out: R.out === "single" ? "single" : "double",
    needL: cleanInt(R.needL, 1, 11),
    needS: cleanInt(R.needS, 1, 7),
    start: cleanInt(R.start, 0, N.length - 1),
    names: N.map(cleanName),
    fl: N.map((_, i) => cleanInt(R.fl[i], 0, 5)),
    st: N.map((_, i) => cleanInt(R.st?.[i], 0, SEATS - 1)),
    acc: N.map((_, i) => cleanAcc(R.acc?.[i])),
  };
}
// Hela matchen från den andra, när den har gått vidare till nästa leg eller en returmatch
function cleanMatch(R, M) {
  const s = cleanSet(R),
    many = M.names.length;
  if (!s || s.names.length !== many) return null;
  const legs = (l) => {
    try {
      return pack(cleanTurns(unpack(l.t), many) || []);
    } catch {
      return [];
    }
  };
  const two = (v) => M.names.map((_, i) => cleanInt(v?.[i], 0, 99)),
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
      w: cleanInt(l?.w, 0, many - 1),
      t: legs(l),
    })),
  });
}
document.addEventListener("visibilitychange", () => Net.wake());
addEventListener("online", () => Net.wake());
