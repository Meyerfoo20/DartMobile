// ===== Nostr: skickar korta meddelanden via öppna servrar på port 443 =====
// Den porten är öppen på i stort sett alla nät, eftersom vanliga webbsidor använder den.
// Servrarna sparar inget: meddelandetypen (20000 till 29999) är till för sådant som bara ska vidare.
const KIND = 25117;
const hex = (b) => [...new Uint8Array(b)].map((v) => v.toString(16).padStart(2, "0")).join(""),
  unhex = (h) => new Uint8Array((h.match(/../g) || []).map((v) => parseInt(v, 16))),
  utf8 = (s) => new TextEncoder().encode(s),
  sha = async (b) => new Uint8Array(await crypto.subtle.digest("SHA-256", b));

// Varje meddelande måste vara underskrivet (Schnorr, BIP-340). Nyckeln görs ny varje gång sidan öppnas och är inget värd,
// det som skyddar innehållet är krypteringen i relay.js.
const Sign = (() => {
  const P = 2n ** 256n - 2n ** 32n - 977n,
    N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n,
    G = [
      0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
      0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n,
      1n,
    ],
    mod = (a, m = P) => ((a %= m) < 0n ? a + m : a),
    num = (b) => BigInt("0x" + hex(b)),
    b32 = (n) => unhex(n.toString(16).padStart(64, "0")),
    join = (...a) => {
      const r = new Uint8Array(a.reduce((s, x) => s + x.length, 0));
      let i = 0;
      for (const x of a) r.set(x, (i += x.length) - x.length);
      return r;
    };
  const inv = (a) => {
    let [r, q, x, y] = [mod(a), P, 1n, 0n];
    while (r > 1n) {
      const k = q / r;
      [r, q, x, y] = [q - k * r, r, y - k * x, x];
    }
    return mod(x);
  };
  const twice = ([x, y, z]) => {
    const a = mod(x * x),
      b = mod(y * y),
      c = mod(b * b),
      d = mod(4n * x * b),
      e = 3n * a,
      X = mod(e * e - 2n * d);
    return [X, mod(e * (d - X) - 8n * c), mod(2n * y * z)];
  };
  const add = ([a, b, c], [d, e, f]) => {
    const cc = mod(c * c),
      ff = mod(f * f),
      u = mod(a * ff),
      s = mod(b * ff * f),
      h = mod(d * cc - u),
      r = mod(e * cc * c - s),
      hh = mod(h * h),
      hhh = mod(hh * h),
      v = mod(u * hh),
      X = mod(r * r - hhh - 2n * v);
    return [X, mod(r * (v - X) - s * hhh), mod(h * c * f)];
  };
  const D = []; // G, 2G, 4G …
  const point = (k) => {
    let R = null;
    for (let i = 0; k; i++, k >>= 1n) {
      D[i] ||= i ? twice(D[i - 1]) : G;
      if (k & 1n) R = R ? add(R, D[i]) : D[i];
    }
    const z = inv(R[2]),
      zz = mod(z * z);
    return [mod(R[0] * zz), mod(R[1] * zz * z)];
  };
  // hemligt tal vars punkt har jämnt y, som BIP-340 vill ha det
  const secret = () => {
    const k = mod(num(crypto.getRandomValues(new Uint8Array(32))), N - 1n) + 1n,
      [x, y] = point(k);
    return [y & 1n ? N - k : k, b32(x)];
  };
  let me, tag;
  return {
    async event(topic, content, at) {
      me ||= secret();
      tag ||= sha(utf8("BIP0340/challenge")).then((t) => join(t, t));
      const [d, pub] = me,
        E = { pubkey: hex(pub), created_at: at, kind: KIND, tags: [["x", topic]], content },
        id = await sha(utf8(JSON.stringify([0, E.pubkey, at, KIND, E.tags, content]))),
        [k, R] = secret(),
        e = mod(num(await sha(join(await tag, R, pub, id))), N);
      return { id: hex(id), ...E, sig: hex(R) + hex(b32(mod(k + e * d, N))) };
    },
  };
})();

// Servrarna släpper bara igenom det som är nyss skrivet, så mobilens klocka jämförs med webbserverns
const Clock = {
  off: 0,
  set() {
    this.done ||= fetch("manifest.webmanifest", { method: "HEAD", cache: "no-store" })
      .then((r) => {
        const d = Date.parse(r.headers.get("date")) - Date.now();
        if (Math.abs(d) > 5000) this.off = d;
      })
      .catch(() => (this.done = null));
  },
  now: () => Math.floor((Date.now() + Clock.off) / 1000),
};

class Nostr {
  constructor(url, on) {
    Clock.set();
    this.asked = 0;
    this.line = Promise.resolve();
    const ws = (this.ws = new WebSocket(url));
    ws.onopen = () => on.open();
    ws.onclose = () => on.close();
    ws.onmessage = ({ data }) => {
      this.asked = 0;
      let m;
      try {
        m = JSON.parse(data);
      } catch {
        return;
      }
      if (m[0] === "EVENT" && m[2]?.kind === KIND) {
        const t = m[2].tags?.find?.((q) => q[0] === "x")?.[1];
        try {
          on.data(
            t,
            Uint8Array.from(atob(m[2].content), (c) => c.charCodeAt(0)),
          );
        } catch {}
      } else if ((m[0] === "OK" && m[2] === false) || m[0] === "CLOSED") on.bad();
    };
  }
  say(m) {
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
  }
  listen(topic) {
    this.say(["REQ", topic, { kinds: [KIND], "#x": [topic], since: Clock.now() - 40 }]);
  }
  forget(topic) {
    this.say(["CLOSE", topic]);
  }
  publish(topic, b) {
    const s = btoa(String.fromCharCode(...b));
    this.line = this.line
      .then(async () => {
        const e = await Sign.event(topic, s, Clock.now());
        this.asked ||= Date.now(); // servern ska kvittera
        this.say(["EVENT", e]);
      })
      .catch(() => {});
  }
  close() {
    this.ws.close();
  }
}
