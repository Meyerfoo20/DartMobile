// ===== Ljud: speaker, publik och musik =====
// speaker.mp3 är alla rop i en fil, inlästa med en och samma röst. Höj ?2 när filerna byts ut. speaker.json säger var varje rop börjar och hur långt det är (i byte).
// Vill du byta musiken permanent: ersätt sound/leg.mp3, sound/set.mp3 och sound/match.mp3.
const Sound = {
  ctx: null,
  buf: new Map(),
  turn: 0,
  until: 0,
  voices: new Set(),
  chain: Promise.resolve(),
  music: null,
  // Måste anropas från ett tryck, annars tillåter mobilen inget ljud
  unlock() {
    if (!this.ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      // iPhone: låt speakern höras även när ringknappen står på ljudlöst
      try {
        if (navigator.audioSession) navigator.audioSession.type = "playback";
      } catch {}
      const c = (this.ctx = new C()),
        out = c.createDynamicsCompressor();
      out.threshold.value = -10;
      out.ratio.value = 5;
      out.connect(c.destination);
      this.voice = c.createGain();
      this.crowd = c.createGain();
      this.song = c.createGain();
      for (const g of [this.voice, this.crowd, this.song]) g.connect(out);
      // Arenaeko på rösten
      const n = Math.round(c.sampleRate * 1.15),
        ir = c.createBuffer(2, n, c.sampleRate),
        pre = Math.round(c.sampleRate * 0.035);
      for (let q = 0; q < 2; q++) {
        const d = ir.getChannelData(q);
        let lp = 0;
        for (let i = pre; i < n; i++) {
          lp += ((Math.random() * 2 - 1) * Math.exp((-6.5 * (i - pre)) / n) - lp) * 0.42;
          d[i] = lp;
        }
      }
      const echo = c.createConvolver(),
        wet = c.createGain();
      echo.buffer = ir;
      wet.gain.value = 0.15; // mer än så gör siffrorna otydliga
      this.voice.connect(echo).connect(wet).connect(out);
      this.voice.gain.value = 1.15;
      this.crowd.gain.value = 0.5;
      this.load();
    }
    if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
    return this.ctx;
  },
  load() {
    return (this.pack ||= (async () => {
      try {
        const [i, b] = await Promise.all([fetch("sound/speaker.json?2"), fetch("sound/speaker.mp3?2")]);
        if (!i.ok || !b.ok) throw 0;
        const [idx, bytes] = await Promise.all([i.json(), b.arrayBuffer()]);
        for (const f of ["crowd-small", "crowd-big", "crowd-aww", "leg", "set", "match"]) this.file(f);
        // hoppa över en eventuell ID3-märkning först i filen
        const h = new Uint8Array(bytes, 0, 10),
          start = h[0] === 73 && h[1] === 68 && h[2] === 51 ? 10 + ((h[6] << 21) | (h[7] << 14) | (h[8] << 7) | h[9]) : 0;
        return { idx, bytes, start };
      } catch {
        return null;
      }
    })());
  },
  decode(bytes) {
    return new Promise((ok) => {
      const p = this.ctx.decodeAudioData(bytes, ok, () => ok(null));
      p?.catch?.(() => ok(null));
    });
  },
  // "You require" och siffran är inlästa som en hel mening: req + n121 blir r121
  join: (keys) =>
    keys.filter(Boolean).reduce((L, k) => (L.at(-1) === "req" && /^n\d+$/.test(k) ? [...L.slice(0, -1), "r" + k.slice(1)] : [...L, k]), []),
  async clip(k) {
    if (this.buf.has(k)) return this.buf.get(k);
    const p = await this.load(),
      e = p?.idx[k];
    if (!e) return null;
    const b = await this.decode(p.bytes.slice(p.start + e[0], p.start + e[0] + e[1]));
    this.buf.set(k, b);
    return b;
  },
  file(n) {
    const k = "fil/" + n;
    if (!this.buf.has(k))
      this.buf.set(
        k,
        fetch(`sound/${n}.mp3`)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
          .then((b) => this.decode(b))
          .catch(() => null),
      );
    return this.buf.get(k);
  },
  play(buffer, bus, t = 0, gain = 1) {
    const s = this.ctx.createBufferSource(),
      g = this.ctx.createGain();
    s.buffer = buffer;
    g.gain.value = gain;
    s.connect(g).connect(bus);
    s.start(Math.max(this.ctx.currentTime, t));
    return { s, g };
  },
  // Säg en rad rop efter varandra. queue: vänta in det som redan sägs. text: reserv om ljudfilen saknas.
  say(keys, text, queue) {
    if (Net.remote) return; // mobilen vid tavlan pratar
    if (!S.voice || !this.unlock()) return Promise.resolve();
    this.cut(); // poängen går före ett meddelande som läses upp
    if (!queue) this.hush();
    const id = this.turn;
    return (this.chain = this.chain.then(async () => {
      if (id !== this.turn) return;
      const got = (await Promise.all(this.join(keys).map((k) => this.clip(k)))).filter(Boolean);
      if (id !== this.turn) return;
      if (!got.length) return this.robot(text);
      const now = this.ctx.currentTime;
      let t = Math.max(now + 0.02, this.until + (this.until > now ? 0.22 : 0));
      this.duck(now, 0.28);
      for (const b of got) {
        const v = this.play(b, this.voice, t);
        this.voices.add(v);
        v.s.onended = () => this.voices.delete(v);
        t += b.duration + 0.05;
      }
      this.until = t;
      this.duck(t, 1);
    }));
  },
  robot(text) {
    const y = window.speechSynthesis;
    if (!y || !text) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-GB";
    const v = y.getVoices().find((v) => /en[-_]GB/i.test(v.lang));
    if (v) u.voice = v;
    y.speak(u);
  },
  // ---------- Meddelanden från chatten ----------
  // Inspelade rop räcker inte till det folk skriver, så mobilens egen röst läser. Poängen går alltid före:
  // blir ett meddelande avbrutet börjar det om när speakern är klar.
  mail: [],
  // iPhone läser bara upp om rösten har startats av ett tryck en gång
  prime() {
    const y = window.speechSynthesis;
    if (!y || this.primed || navigator.userActivation?.isActive === false) return;
    this.primed = true;
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    y.speak(u);
  },
  read(name, text) {
    if (Net.remote || !S.voice || S.say.msg === false || !window.speechSynthesis) return;
    const t = text
      .replace(/https?:\S+/g, "")
      .replace(/[\p{Extended_Pictographic}\u200d\ufe0f]/gu, "")
      .trim();
    this.mail.push({ P: [[`From ${name.replace(/_/g, " ")}.`, "en-GB"], ...(/[\p{L}\d]/u.test(t) ? [[t, tongue(t)]] : [])], n: 0 });
    if (this.mail.length > 4) this.mail.shift(); // ingen vill höra en lång kö
    this.post();
  },
  async post() {
    if (this.posting) return;
    this.posting = true;
    while (this.mail.length) {
      const m = this.mail.shift();
      // vänta tills speakern har ropat klart
      for (let i = 0; i < 40; i++) {
        await this.chain;
        if (!this.ctx || this.until <= this.ctx.currentTime) break;
        await nap(300);
      }
      await nap(250);
      if (!S.voice || S.say.msg === false) break;
      if (!(await this.tell(m.P)) && ++m.n < 3) this.mail.unshift(m);
    }
    this.mail = [];
    this.posting = false;
  },
  async tell(P) {
    const y = window.speechSynthesis,
      job = (this.job = { cut: false });
    if (this.ctx) this.duck(this.ctx.currentTime, 0.28);
    for (const [t, lang] of P) {
      if (job.cut) break;
      await new Promise((ok) => {
        const u = (job.u = new SpeechSynthesisUtterance(t));
        u.lang = lang;
        const v = this.pick(lang);
        if (v) u.voice = v;
        job.end = u.onend = u.onerror = () => ok();
        setTimeout(ok, 5000 + t.length * 130); // vissa mobiler säger aldrig till när de är klara
        y.speak(u);
      });
    }
    this.job = null;
    if (this.ctx) {
      this.duck(this.ctx.currentTime, 1);
      if (this.ctx.state !== "running") this.ctx.resume().catch(() => {});
    }
    return !job.cut;
  },
  cut() {
    const j = this.job;
    if (!j) return;
    j.cut = true;
    window.speechSynthesis?.cancel();
    j.end?.();
  },
  pick(lang) {
    const L = window.speechSynthesis.getVoices().filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith(lang.toLowerCase()));
    return L.find((v) => /natural|enhanced|premium|google/i.test(v.name)) || L[0];
  },
  hush() {
    this.turn++;
    this.until = 0;
    for (const v of this.voices) {
      v.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      v.s.stop(this.ctx.currentTime + 0.1);
    }
    this.voices.clear();
    this.cut();
    window.speechSynthesis?.cancel();
  },
  // Sänk musiken medan speakern pratar
  duck(t, v) {
    const g = this.song.gain;
    if (v < 1) {
      g.cancelScheduledValues(t);
      g.setTargetAtTime(v, t, 0.06);
    } else g.setTargetAtTime(0.8, t, 0.25);
  },
  async cheer(kind) {
    if (Net.remote) return;
    if (!S.crowd || !this.unlock()) return;
    const b = await this.file("crowd-" + kind);
    if (b) this.play(b, this.crowd, 0, (kind === "big" ? 1 : 0.75) * Karriar.publik());
  },
  // Musik när ett leg, set eller en match är klar. Egen låt går före den inbyggda.
  async tune(kind, queue = true) {
    if (Net.remote) return;
    this.stopTune(0.2);
    if (!S.music || !this.unlock()) return;
    const id = (this.tuneId = Date.now() + Math.random()),
      own = await Store.get("songs", kind),
      b = own ? null : await this.file(kind);
    if (queue) await this.chain;
    if (id !== this.tuneId) return;
    const c = this.ctx,
      t = Math.max(c.currentTime + 0.02, queue ? this.until - 0.1 : 0),
      g = c.createGain();
    g.connect(this.song);
    this.song.gain.cancelScheduledValues(c.currentTime);
    this.song.gain.setValueAtTime(0.8, c.currentTime);
    if (own) {
      const el = new Audio(URL.createObjectURL(own.blob)),
        len = { leg: 15, set: 30, match: 75 }[kind];
      c.createMediaElementSource(el).connect(g);
      const wait = setTimeout(() => el.play().catch(() => {}), (t - c.currentTime) * 1000);
      const end = setTimeout(() => this.stopTune(2), (t - c.currentTime + len) * 1000);
      this.music = {
        g,
        stop: (s) => {
          clearTimeout(wait);
          clearTimeout(end);
          setTimeout(() => {
            el.pause();
            URL.revokeObjectURL(el.src);
          }, s * 1000);
        },
      };
    } else if (b) {
      const v = this.play(b, g, t);
      this.music = { g, stop: (s) => v.s.stop(c.currentTime + s) };
    }
  },
  // En entrélåt som redan är klippt: tonas in snabbt och ut de sista två sekunderna
  walk(b, len) {
    this.stopTune(0.2);
    const c = this.unlock();
    if (!c) return;
    const g = c.createGain(),
      t = c.currentTime + 0.05;
    g.connect(this.song);
    this.song.gain.cancelScheduledValues(t);
    this.song.gain.setValueAtTime(0.8, t);
    const v = this.play(b, g, t),
      G = v.g.gain;
    G.setValueAtTime(0.0001, t);
    G.linearRampToValueAtTime(1, t + 0.15);
    G.setValueAtTime(1, t + Math.max(0.2, len - 2));
    G.linearRampToValueAtTime(0, t + len);
    const me = (this.music = { g, stop: (s) => v.s.stop(c.currentTime + s) });
    v.s.onended = () => this.music === me && (this.music = null);
    v.s.stop(t + len);
  },
  // Publikljud som någon som kollar har skickat
  async crowdy(k) {
    if (Net.remote || !S.crowd || !this.unlock()) return;
    const b = await this.file(k);
    if (b) this.play(b, this.crowd, 0, { klapp: 1.5, tuta: 0.5 }[k] || 0.8);
  },
  stopTune(fade = 0.7) {
    this.tuneId = 0;
    const m = this.music;
    this.music = null;
    if (!m) return;
    m.g.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 4);
    m.stop(fade + 0.1);
  },
};

// Vilket språk är meddelandet på? Svenska om inget tyder på engelska.
const tongue = (t) =>
  !/[åäö]|\b(och|att|jag|du|det|inte|hej|bra|nu|vi|med|som|ska|kan|va|tja|nej|ja|kom|igen|heja|snyggt|grattis)\b/i.test(t) &&
  /\b(the|you|your|nice|good|game|shot|is|are|what|hi|hello|yes|no|well|played|wow|one|lol|my|this|that|great|luck)\b/i.test(t)
    ? "en-GB"
    : "sv-SE";

// ---------- Vad speakern ropar ----------
const nameKey = (n) => "name_" + n.trim().toLowerCase().split(/\s+/)[0];
const Caller = {
  // Namnet om det finns inspelat, annars "Player one"
  name(M, i) {
    return (M.bots?.[i] && !M.kar) || /^spelare \d$/i.test(M.names[i]) ? "p" + (i + 1) : nameKey(M.names[i]);
  },
  dart: (d) => (!d.m ? "miss" : d.n === 25 ? (d.m === 2 ? "bull" : "bull25") : (d.m === 3 ? "t" : d.m === 2 ? "d" : "n") + d.n),
  score(sum, bust) {
    if (bust) return ["bust"];
    if (!sum) return ["noscore"];
    return ["c" + sum];
  },
  // "Second set. First leg. Neo, to throw first. Game on!"
  leg(M) {
    // före matchen kan spelarna ha en egen entrélåt (entre.js)
    if (!Entre.start(M, () => this.begin(M))) this.begin(M);
  },
  begin(M) {
    const p = starter(M),
      k = [];
    if (M.needS > 1 && !M.legNo) k.push("s" + (M.setNo + 1));
    if (M.needL > 1) k.push("l" + (M.legNo + 1));
    if (M.names.length > 1) k.push(this.name(M, p), "throw");
    k.push("gameon");
    if (S.say.left && !M.bots?.[p]) k.push(...(MODES[M.game]?.before?.(calc(M)) || []));
    Sound.say(k, "Game on!", true);
  },
  // Rundan är klar
  visit(r, X, mode) {
    const k = mode?.say ? mode.say(r) : this.score(Math.max(0, r.sum), r.bust);
    if (k) Sound.say(k, r.bust ? "Bust! No score." : r.sum > 0 ? String(r.sum) : "No score.", S.say.dart);
    if (r.mood) return Sound.cheer(r.mood);
    if (!X && !mode) return;
    if (r.bust) Sound.cheer("aww");
    else if (r.sum === 180) Sound.cheer("big");
    else if (r.sum >= 140) Sound.cheer("small");
  },
  // "Neo, you require one hundred and twenty one"
  require(M, i, rem, way) {
    const k = [M.names.length > 1 && this.name(M, i), "req", "n" + rem];
    if (S.say.route) k.push(...way.map(this.dart));
    Sound.say(k, `${M.names.length > 1 ? M.names[i] + ", you" : "You"} require ${rem}`, true);
  },
  // Träning: resultatet i stället för en vinnare
  result(v, record) {
    Sound.cheer(record ? "big" : "small");
    Sound.say([v ? "c" + v : "noscore"], null);
    Sound.tune("leg");
  },
  // Det du ska ta i nästa runda, i spelen som har ett eget mål
  target(M, c, mode) {
    Sound.say([M.names.length > 1 && this.name(M, c.p), ...mode.before(c)], null, true);
  },
  win(M, w, o) {
    const n = this.name(M, w),
      many = M.names.length > 1,
      who = many && n,
      mate = M.lag && o.match && this.name(M, (w + 2) % 4); // i lag ropas båda när matchen är vunnen
    Sound.cheer(M.bots?.[w] ? "aww" : o.set || o.match ? "big" : "small");
    if (o.match) Sound.say([M.needS > 1 ? "setmatch" : "match", who, mate], "Game shot, and the match!");
    else if (o.set) Sound.say(["gs" + (M.setNo + 1), who], "Game shot, and the set!");
    else Sound.say(["gl" + (M.legNo + 1), who], "Game shot, and the leg!");
    Sound.tune(o.match ? "match" : o.set ? "set" : "leg");
  },
};
