// ===== Reservväg för onlinespel =====
// Vissa nät stoppar direktkontakt mellan två mobiler. Då går kasten via en öppen MQTT-server i stället.
// Allt krypteras på mobilen (AES-GCM) med en nyckel som bara de två spelarna har, så servern ser bara brus.
const RELAYS = ["wss://broker.hivemq.com:8884/mqtt", "wss://broker.emqx.io:8084/mqtt"];
const hex = (b) => [...new Uint8Array(b)].map((v) => v.toString(16).padStart(2, "0")).join("");
const newKey = () => hex(crypto.getRandomValues(new Uint8Array(16)));

// Så lite MQTT 3.1.1 som behövs: koppla upp, lyssna på ett ämne och skicka
class Mqtt {
  constructor(url, topic, on) {
    const str = (s) => {
        const b = new TextEncoder().encode(s);
        return [b.length >> 8, b.length & 255, ...b];
      },
      ws = (this.ws = new WebSocket(url, "mqtt"));
    ws.binaryType = "arraybuffer";
    this.str = str;
    let buf = new Uint8Array(0);
    ws.onopen = () => this.packet(0x10, [...str("MQTT"), 4, 2, 0, 60, ...str("pil" + newKey().slice(0, 18))]);
    ws.onclose = () => {
      clearInterval(this.beat);
      on.close();
    };
    ws.onmessage = ({ data }) => {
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
          this.packet(0x82, [0, 1, ...str(topic), 0]);
          this.beat = setInterval(() => this.packet(0xc0, []), 25000);
        } else if (type === 9) on.open();
        else if (type === 3) on.data(body.slice(2 + (body[0] << 8) + body[1]));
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
  publish(topic, data) {
    const t = this.str(topic),
      b = new Uint8Array(t.length + data.length);
    b.set(t);
    b.set(data, t.length);
    this.packet(0x30, b);
  }
  close() {
    this.ws.close();
  }
}
// Ser ut som en PeerJS-anslutning: send, close, on och off. Båda lyssnar på alla servrar och svarar på den som fungerade.
class Relay {
  constructor(key, me, urls = RELAYS) {
    this.relay = true;
    this.open = false;
    this.ears = {};
    this.line = Promise.resolve();
    this.heard = Promise.resolve();
    this.start(key, me, urls).catch(() => this.end());
  }
  async start(key, me, urls) {
    const raw = new Uint8Array(key.match(/../g).map((h) => parseInt(h, 16))),
      name = "pilraknaren/" + hex(await crypto.subtle.digest("SHA-256", raw)).slice(0, 32);
    this.key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
    if (this.done) return;
    this.out = name + "/" + me;
    this.S = urls.map((url) => ({ url, up: false, fails: 0 }));
    const dial = (q) => {
      if (this.done) return;
      const m = new Mqtt(q.url, name + "/" + (1 - me), {
        open: () => {
          const again = q.fails;
          q.up = true;
          q.fails = 0;
          this.knock();
          if (again && this.best === q) this.tell("again"); // något kan ha gått förlorat under avbrottet
        },
        data: (b) => this.take(b, q),
        // tappad anslutning: försök igen några gånger innan den räknas som bruten
        close: () => {
          q.up = false;
          if (++q.fails < 6) return setTimeout(dial, 1000, q);
          if (this.best === q || this.S.every((r) => r.fails > 5)) this.end();
        },
      });
      q.m = m;
    };
    this.S.forEach(dial);
    // knacka på tills den andra svarar
    this.tap = setInterval(() => this.knock(), 800);
  }
  knock() {
    if (!this.open) for (const s of this.S || []) if (s.up) this.write({ t: "knack" }, s);
  }
  write(m, s) {
    this.line = this.line
      .then(async () => {
        const iv = crypto.getRandomValues(new Uint8Array(12)),
          c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, this.key, new TextEncoder().encode(JSON.stringify(m)))),
          b = new Uint8Array(12 + c.length);
        b.set(iv);
        b.set(c, 12);
        s.m.publish(this.out, b);
      })
      .catch(() => {});
  }
  take(b, s) {
    this.heard = this.heard
      .then(async () => {
        const t = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, this.key, b.slice(12)),
          m = JSON.parse(new TextDecoder().decode(t));
        if (this.done) return;
        if (!this.open) {
          this.best = s;
          for (let i = 0; i < 2; i++) this.write({ t: "knack" }, s); // så att den andra också öppnar
          this.open = true;
          clearInterval(this.tap);
          this.tell("open");
        }
        if (m.t !== "knack") this.tell("data", m);
      })
      .catch(() => {});
  }
  send(m) {
    if (this.best) this.write(m, this.best);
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
    this.done = true;
    this.open = false;
    clearInterval(this.tap);
    // låt det sista som skickats hinna fram
    this.line.then(() => setTimeout(() => this.S?.forEach((s) => s.m.close()), 150));
  }
}
