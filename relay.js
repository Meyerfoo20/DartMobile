// ===== Reservväg för onlinespel =====
// Många nät stoppar direktkontakt mellan två mobiler, till exempel mobilnät och företagsnät. Då går kasten via öppna
// servrar i stället. Flera används samtidigt, så det räcker att en av dem fungerar för båda.
// Allt krypteras på mobilen (AES-GCM) med en nyckel som bara de två spelarna har, så servrarna ser bara brus.
const RELAYS = [
  "wss://offchain.pub",
  "wss://relay.damus.io",
  "wss://relay.primal.net",
  "wss://broker.hivemq.com:8884/mqtt",
  "wss://broker.emqx.io:8084/mqtt",
];

// Så lite MQTT 3.1.1 som behövs: koppla upp, lyssna på ämnen och skicka
class Mqtt {
  constructor(url, on) {
    const str = (s) => {
        const b = utf8(s);
        return [b.length >> 8, b.length & 255, ...b];
      },
      ws = (this.ws = new WebSocket(url, "mqtt"));
    ws.binaryType = "arraybuffer";
    this.str = str;
    this.asked = 0;
    let buf = new Uint8Array(0);
    ws.onopen = () => this.packet(0x10, [...str("MQTT"), 4, 2, 0, 60, ...str("pil" + hex(crypto.getRandomValues(new Uint8Array(9))))]);
    ws.onclose = () => {
      clearInterval(this.beat);
      on.close();
    };
    ws.onmessage = ({ data }) => {
      this.asked = 0;
      const a = new Uint8Array(data),
        b = new Uint8Array(buf.length + a.length);
      b.set(buf);
      b.set(a, buf.length);
      buf = b;
      for (;;) {
        // längden ligger i en till fyra byte
        let n = 0,
          i = 1,
          k = 1;
        for (; i < 5; i++, k *= 128) {
          if (i >= buf.length) return;
          n += (buf[i] & 127) * k;
          if (buf[i] < 128) break;
        }
        const from = i + 1;
        if (buf.length < from + n) return;
        const type = buf[0] >> 4,
          body = buf.slice(from, from + n);
        buf = buf.slice(from + n);
        if (type === 2) {
          if (body[1]) return ws.close();
          this.beat = setInterval(() => this.ping(), 25000);
          on.open();
        } else if (type === 3) {
          const k = 2 + (body[0] << 8) + body[1];
          on.data(new TextDecoder().decode(body.slice(2, k)), body.slice(k));
        }
      }
    };
  }
  packet(head, body) {
    const L = [];
    let n = body.length;
    do {
      L.push((n % 128) | (n > 127 ? 128 : 0));
      n = Math.floor(n / 128);
    } while (n);
    const p = new Uint8Array(1 + L.length + body.length);
    p[0] = head;
    p.set(L, 1);
    p.set(body, 1 + L.length);
    if (this.ws.readyState === 1) this.ws.send(p);
  }
  ping() {
    this.asked ||= Date.now(); // servern ska svara
    this.pinged = Date.now();
    this.packet(0xc0, []);
  }
  listen(topic) {
    this.packet(0x82, [0, 1, ...this.str(topic), 0]);
  }
  forget(topic) {
    this.packet(0xa2, [0, 1, ...this.str(topic)]);
  }
  publish(topic, data) {
    const t = this.str(topic),
      b = new Uint8Array(t.length + data.length);
    b.set(t);
    b.set(data, t.length);
    this.packet(0x30, b);
    if (!(Date.now() - this.pinged < 5000)) this.ping();
  }
  close() {
    this.ws.close();
  }
}
// Anslutningarna till servrarna. Öppnas när någon behöver lyssna, och tappade anslutningar öppnas igen.
const Air = {
  urls: RELAYS,
  ears: new Map(), // ämne -> {data, up}
  pipes: [],
  start() {
    clearTimeout(this.idle);
    if (this.pipes.length) return;
    this.pipes = this.urls.map((url) => ({ url, up: false, fails: 0, bad: 0 }));
    this.pipes.forEach((q) => this.dial(q));
    // en server som inte svarar är död, även om webbläsaren inte har märkt det
    this.watch = setInterval(() => {
      for (const q of this.pipes) if (q.up && q.m.asked && Date.now() - q.m.asked > 8000) q.gone();
    }, 1000);
  },
  dial(q) {
    if (!this.pipes.includes(q)) return;
    q.rest = false;
    let dead = false;
    const m = (q.m = new (q.url.includes("mqtt") ? Mqtt : Nostr)(q.url, {
      open: () => {
        if (dead) return;
        q.up = true;
        q.fails = 0;
        for (const t of this.ears.keys()) m.listen(t);
        for (const e of [...this.ears.values()]) e.up?.(q);
      },
      data: (t, b) => dead || this.ears.get(t)?.data(b, q),
      bad: () => (q.bad = Date.now()), // servern sa nej, låt den vila
      close: () => q.gone(),
    }));
    q.gone = () => {
      if (dead) return;
      dead = true;
      q.up = false;
      q.rest = true;
      m.close();
      q.again = setTimeout(() => this.dial(q), Math.min(15000, 700 * 2 ** q.fails++));
    };
  },
  // Går det att nå någon av servrarna?
  async ready(ms = 7000) {
    this.start();
    for (const end = Date.now() + ms; Date.now() < end; await new Promise((ok) => setTimeout(ok, 100)))
      if (this.pipes.some((q) => q.up)) return true;
    return false;
  },
  listen(topic, ear) {
    this.start();
    this.ears.set(topic, ear);
    for (const q of this.pipes) if (q.up) (q.m.listen(topic), ear.up?.(q));
  },
  forget(topic) {
    if (!this.ears.delete(topic)) return;
    for (const q of this.pipes) if (q.up) q.m.forget(topic);
    this.rest();
  },
  // Stäng när ingen har lyssnat på en stund
  rest() {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => {
      if (this.ears.size) return;
      const P = this.pipes;
      this.pipes = [];
      clearInterval(this.watch);
      for (const q of P) q.gone(); // öppnas inte igen, eftersom den inte längre finns i listan
    }, 20000);
  },
  // Tillbaka från en annan app eller ett annat nät: vänta inte ut pausen
  wake() {
    for (const q of this.pipes)
      if (q.rest) {
        clearTimeout(q.again);
        q.fails = 0;
        this.dial(q);
      }
  },
};

// Koden leder till ett ämne där den som skapade rummet lyssnar. Där byter mobilerna nycklar (ECDH), så att bara de två
// kan läsa resten, även om någon annan gissar koden.
const doorOf = async (code) => "pilraknaren/" + hex(await sha(utf8("rum " + code))).slice(0, 32),
  pair = async () => {
    const k = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
    return { k, pub: hex(await crypto.subtle.exportKey("raw", k.publicKey)) };
  },
  secretOf = async (mine, pub) => {
    const his = await crypto.subtle.importKey("raw", unhex(pub), { name: "ECDH", namedCurve: "P-256" }, false, []);
    return hex(await sha(new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: his }, mine.k.privateKey, 256)))).slice(
      0,
      32,
    );
  };
// Den som skapade rummet: vänta på att någon knackar
class Door {
  constructor(code, found) {
    this.start(code, found).catch(() => {});
  }
  async start(code, found) {
    const name = await doorOf(code),
      mine = await pair(),
      met = new Set();
    if (this.done) return;
    this.topic = name + "/0";
    Air.listen(this.topic, {
      data: async (b, q) => {
        try {
          const { g } = JSON.parse(new TextDecoder().decode(b));
          if (!/^04[0-9a-f]{128}$/.test(g)) return;
          q.m.publish(name + "/1", utf8(JSON.stringify({ h: mine.pub, g })));
          if (met.has(g) || met.size > 200) return;
          met.add(g);
          const key = await secretOf(mine, g);
          if (!this.done) found(new Relay(key, 0));
        } catch {}
      },
    });
  }
  close() {
    this.done = true;
    if (this.topic) Air.forget(this.topic);
  }
}
// Den som går med: knacka tills någon svarar
class Knock {
  constructor(code, found) {
    this.start(code, found).catch(() => {});
  }
  async start(code, found) {
    const name = await doorOf(code),
      mine = await pair(),
      m = utf8(JSON.stringify({ g: mine.pub })),
      knock = (q) => q.m.publish(name + "/0", m);
    if (this.done) return;
    this.topic = name + "/1";
    Air.listen(this.topic, {
      up: knock,
      data: async (b) => {
        try {
          const { h, g } = JSON.parse(new TextDecoder().decode(b));
          if (g !== mine.pub || this.done) return;
          this.close();
          found(new Relay(await secretOf(mine, h), 1));
        } catch {}
      },
    });
    this.tap = setInterval(() => Air.pipes.forEach((q) => q.up && knock(q)), 2500);
  }
  close() {
    this.done = true;
    clearInterval(this.tap);
    if (this.topic) Air.forget(this.topic);
  }
}

// Ser ut som en PeerJS-anslutning: send, close, on och off.
// Servrarna lovar inte att allt kommer fram. Därför numreras meddelandena, den andra kvitterar, och det som inte har
// kvitterats skickas igen på alla servrar.
class Relay {
  constructor(key, me) {
    this.relay = true;
    this.open = false;
    this.ears = {};
    this.line = this.heard = Promise.resolve();
    this.nr = this.got = 0;
    this.wait = []; // skickat men inte kvitterat
    this.hold = {}; // kom före sin tur
    this.start(key, me).catch(() => this.end());
  }
  async start(key, me) {
    const raw = unhex(key),
      name = "pilraknaren/" + hex(await sha(raw)).slice(0, 32);
    this.key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
    if (this.done) return;
    this.out = name + "/" + me;
    this.in = name + "/" + (1 - me);
    Air.listen(this.in, { data: (b, q) => this.take(b, q), up: (q) => (this.open ? this.again(q) : me && this.write({ k: 1 }, q)) });
    this.me = me;
    this.tick = setInterval(() => this.check(), 1000);
  }
  // Den server som fungerar bäst just nu: den första som svarade, annars den som senast hördes
  best() {
    const now = Date.now(),
      ok = Air.pipes.filter((q) => q.up && now - q.bad > 60000);
    return ok.find((q) => q === this.q) || ok.find((q) => q === this.last) || ok[0] || Air.pipes.find((q) => q.up);
  }
  check() {
    const now = Date.now();
    this.n = (this.n || 0) + 1;
    if (this.done && (!this.wait.length || now > this.until)) return this.finish();
    if (!this.open && !this.done) {
      if (this.me && this.n % 2 === 0) for (const q of Air.pipes) if (q.up) this.write({ k: 1 }, q); // knacka på tills den andra svarar
      return;
    }
    const up = Air.pipes.filter((q) => q.up);
    if (!up.length) return;
    for (const w of this.wait) {
      const lost = w.q && (!w.q.up || w.q.bad > w.at); // servern försvann eller sa nej
      if (now - w.at < (lost ? 500 : Math.min(6000, 1500 + 600 * w.tries))) continue;
      if (w.q === this.q) this.q = null; // den andra hör inte på den här servern längre, byt
      w.at = now;
      w.tries++;
      w.q = null;
      for (const q of up) this.write({ n: w.n, m: w.m }, q);
    }
  }
  // Servern är uppe igen: skicka det som kan ha gått förlorat
  again(q) {
    for (const w of this.wait) {
      w.at = Date.now();
      this.write({ n: w.n, m: w.m }, q);
    }
  }
  write(m, q) {
    clearTimeout(this.due);
    this.due = 0;
    this.line = this.line
      .then(async () => {
        const iv = crypto.getRandomValues(new Uint8Array(12)),
          c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, this.key, utf8(JSON.stringify({ ...m, a: this.got })))),
          b = new Uint8Array(12 + c.length);
        b.set(iv);
        b.set(c, 12);
        if (q.up) q.m.publish(this.out, b);
      })
      .catch(() => {});
  }
  send(m) {
    // livstecken går på alla servrar och behöver inte kvitteras
    if (m.t === "puls") return Air.pipes.forEach((q) => q.up && Date.now() - q.bad > 60000 && this.write({ m }, q));
    const q = this.best();
    const w = { n: ++this.nr, m, q, at: q ? Date.now() : 0, tries: 1 };
    this.wait.push(w);
    if (q) this.write({ n: w.n, m }, q);
  }
  take(b, q) {
    this.heard = this.heard
      .then(async () => {
        const t = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, this.key, b.slice(12)),
          { k, n, m, a } = JSON.parse(new TextDecoder().decode(t));
        this.wait = this.wait.filter((w) => !(w.n <= a));
        if (this.done) return n && this.write({}, q);
        this.last = q;
        if (!this.open) {
          this.q = q;
          this.open = true;
          this.write({}, q); // så att den andra också öppnar
          this.tell("open");
        } else if (k) this.write({}, q);
        if (!n) return this.tell("data", m || { t: "puls" });
        if (n > this.got && n < this.got + 500) this.hold[n] = m;
        while (this.hold[this.got + 1]) {
          const x = this.hold[++this.got];
          delete this.hold[this.got];
          this.tell("data", x);
        }
        // kvittera, om inget annat ändå ska skickas strax
        this.due ||= setTimeout(() => this.open && this.write({}, q), 350);
      })
      .catch(() => {});
  }
  on(e, f) {
    (this.ears[e] ||= []).push(f);
  }
  off(e, f) {
    this.ears[e] = (this.ears[e] || []).filter((q) => q !== f);
  }
  tell(e, m) {
    for (const f of [...(this.ears[e] || [])]) f(m);
  }
  end() {
    if (this.done) return;
    this.close();
    this.tell("close");
  }
  close() {
    if (this.done) return;
    this.done = true;
    this.open = false;
    if (this.due) this.write({}, this.last);
    this.until = Date.now() + 8000; // det sista, till exempel ett hejdå, skickas tills det har kvitterats
    if (!this.wait.length) this.finish();
  }
  finish() {
    clearInterval(this.tick);
    this.wait = [];
    if (this.in) setTimeout(() => Air.forget(this.in), 300);
  }
}
