// ===== Spetsen, läst av ett litet neuralt nät =====
// Nätet är tränat på riktiga kast: det får bilden före och efter pilen och svarar hur troligt det är att spetsen sitter i
// varje punkt. Här räknas det fram i bakgrundstråden. Finns inte WebAssembly med SIMD, eller laddas inte vikterna, gäller den
// vanliga mätningen i vision.js som förut.
const Spets = {
  N: 160, // rutans storlek i punkter
  S: 1.6, // punkter per mm på tavlan
  ok: false,
  looks: 4,
  async load(src) {
    if (this.wait) return this.wait;
    return (this.wait = (async () => {
      const code = Uint8Array.from(atob(this.code), (c) => c.charCodeAt(0)),
        [{ instance }, b] = await Promise.all([
          WebAssembly.instantiate(code),
          typeof src === "string" ? fetch(src).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("vikter")))) : src,
        ]);
      this.setup(instance.exports, b);
      return (this.ok = true);
    })());
  },
  setup(x, b) {
    this.x = x;
    const n = new Uint32Array(b, 0, 1)[0],
      L = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)));
    let at = 4 + n;
    this.W = {};
    for (const [k, h, , ci, co, g] of L) {
      const F = new Float32Array(b, at, co * (2 + g)),
        m = h * h * ci * co,
        Q = new Int8Array(b, at + F.byteLength, m),
        wt = x.alloc(m * 4),
        bi = x.alloc(co * 4),
        ga = g ? x.alloc(co * 4) : 0,
        w = new Float32Array(x.memory.buffer, wt, m);
      for (let i = 0; i < m; i++) w[i] = Q[i] * F[i % co];
      new Float32Array(x.memory.buffer, bi, co).set(F.subarray(co, 2 * co));
      if (g) new Float32Array(x.memory.buffer, ga, co).set(F.subarray(2 * co));
      this.W[k] = { k: h, ci, co, wt, bi, ga };
      at += F.byteLength + m + (-m & 3);
    }
  },
  // Kör nätet. X: 160 x 160 x 6 (före och efter, blå grön röd). Ger logaritmen av sannolikheten i 80 x 80 rutor, och för ingen pil.
  run(X) {
    const x = this.x,
      W = this.W,
      t = x.spara(),
      N = this.N,
      H = N / 2,
      p0 = x.alloc(H * H * 27 * 4),
      I = new Float32Array(x.memory.buffer, p0, H * H * 27);
    for (let y = 0, o = 0; y < H; y++)
      for (let u = 0; u < H; u++, o += 27) {
        const s = [0, 0, 0];
        for (let v = 0; v < 4; v++) {
          const i = ((y * 2 + (v >> 1)) * N + u * 2 + (v & 1)) * 6;
          for (let c = 0; c < 3; c++) {
            const f = X[i + c] / 255,
              e = X[i + 3 + c] / 255;
            I[o + v * 6 + c] = e - 0.45;
            I[o + v * 6 + 3 + c] = (e - f) * 2;
            s[c] += f / 4;
          }
        }
        for (let c = 0; c < 3; c++) I[o + 24 + c] = s[c] - 0.45;
      }
    const cv = (k, a, n, s = 1, relu = 1) => {
        const w = W[k],
          m = Math.ceil(n / s),
          y = x.alloc(m * m * w.co * 4);
        x.falt(a, n, n, w.ci, w.wt, w.bi, w.ga, w.k, s, w.co, y, relu);
        return y;
      },
      a = cv("i2", cv("i", p0, H), H),
      b = cv("d1b", cv("d1", a, H, 2), H / 2),
      c = cv("d2b", cv("d2", b, H / 2, 2), H / 4),
      d = cv("d3c", cv("d3b", cv("d3", c, H / 4, 2), H / 8), H / 8),
      up = (to, k, from, n, C) => {
        const u = cv(k, from, n / 2);
        x.plus2(to, u, n, n, C);
        return cv(k + "b", to, n);
      },
      u2 = up(c, "u2", d, H / 4, 64),
      u1 = up(b, "u1", u2, H / 2, 32),
      u0 = up(a, "u0", u1, H, 16),
      h = cv("o", u0, H, 1, 0),
      M = x.alloc(96 * 4),
      D = new Float32Array(x.memory.buffer, d, (H / 8) ** 2 * 96),
      m = new Float32Array(x.memory.buffer, M, 96).fill(-1e9);
    for (let i = 0; i < D.length; i++) if (D[i] > m[i % 96]) m[i % 96] = D[i];
    const no = new Float32Array(x.memory.buffer, cv("n", M, 1, 1, 0), 1)[0],
      z = new Float32Array(x.memory.buffer, h, H * H).slice();
    x.backa(t);
    let top = no,
      s = 0;
    for (const v of z) if (v > top) top = v;
    for (const v of z) s += Math.exp(v - top);
    s = Math.log(s + Math.exp(no - top)) + top;
    for (let i = 0; i < z.length; i++) z[i] -= s;
    return { z, no: Math.exp(no - s) };
  },
  // Fyra blickar på samma ställe: rak, vriden åt båda hållen och spegelvänd. Tillsammans är de säkrare än en.
  LOOKS: [
    [0, 0],
    [0.35, 0],
    [-0.35, 1],
    [0, 1],
  ],
  // Rutan runt (cx, cy) ur bilderna före och efter, vriden an och eventuellt speglad. Ger också vägen tillbaka till bilden.
  cut(ref, cur, w, h, cx, cy, s, an, flip) {
    const N = this.N,
      X = (this.X ||= new Uint8Array(N * N * 6)),
      k = s / this.S,
      c = Math.cos(an) * k,
      d = Math.sin(an) * k,
      m = flip ? -1 : 1,
      back = (u, v) => ((u = (u - N / 2) * m), (v -= N / 2), [cx + c * u + d * v, cy - d * u + c * v]);
    for (let v = 0, o = 0; v < N; v++)
      for (let u = 0; u < N; u++) {
        const [x, y] = back(u, v),
          x0 = Math.floor(x),
          y0 = Math.floor(y),
          fx = x - x0,
          fy = y - y0,
          a = Math.max(0, Math.min(w - 1, x0)),
          b = Math.max(0, Math.min(w - 1, x0 + 1)),
          e = Math.max(0, Math.min(h - 1, y0)) * w,
          f = Math.max(0, Math.min(h - 1, y0 + 1)) * w,
          i = (e + a) * 4,
          j = (e + b) * 4,
          p = (f + a) * 4,
          q = (f + b) * 4,
          A = (1 - fx) * (1 - fy),
          B = fx * (1 - fy),
          C = (1 - fx) * fy,
          D = fx * fy;
        for (const I of [ref, cur]) for (let n = 2; n >= 0; n--) X[o++] = I[i + n] * A + I[j + n] * B + I[p + n] * C + I[q + n] * D + 0.5;
      }
    return { X, back };
  },
  // Var sitter spetsen på pilen q? Lägger ihop hur troligt varje fält är och tar det troligaste.
  // Ger { x, y, p, no }: punkten i bilden, hur säkert fältet är och hur troligt det är att det inte finns någon pil. Eller null.
  read(G, q, ref, cur, w, h) {
    if (!this.ok) return null;
    const F = new Map(),
      t0 = performance.now(),
      n = this.looks;
    let no = 0;
    for (const [an, flip] of this.LOOKS.slice(0, n)) {
      const { X, back } = this.cut(ref, cur, w, h, q.x, q.y, G.s, an, flip),
        r = this.run(X),
        z = r.z,
        H = 80,
        pts = [];
      no += r.no / n;
      let top = -1e9,
        sum = 0;
      for (const v of z) if (v > top) top = v;
      // fyra gånger tätare runt topparna, med mjuka övergångar
      for (let i = 0; i < H * H; i++) {
        if (z[i] < top - 8) continue;
        const y = (i / H) | 0,
          x = i % H;
        for (let b = 0; b < 4; b++)
          for (let a = 0; a < 4; a++) {
            const u = x + (a + 0.5) / 4 - 0.5,
              v = y + (b + 0.5) / 4 - 0.5,
              e = Math.exp(this.cubic(z, H, u, v) - top);
            if (e < 1e-3) continue;
            sum += e;
            pts.push(...back(u * 2 + 1, v * 2 + 1), e);
          }
      }
      for (let i = 0; i < pts.length; i += 3) {
        const [bx, by] = G.fine(pts[i], pts[i + 1]),
          t = scoreAt(bx, by),
          k = t.m ? t.n + "/" + t.m : "0",
          e = (pts[i + 2] / sum) * (1 - r.no);
        if (!F.has(k)) F.set(k, { p: 0, L: [], k });
        const f = F.get(k);
        f.p += e / n;
        f.L.push(pts[i], pts[i + 1], e);
      }
    }
    // en långsam mobil får nöja sig med färre blickar, så att poängen ändå kommer direkt
    if (performance.now() - t0 > 900 && n > 1) this.looks = n / 2;
    const [f, g] = [...F.values()].sort((a, b) => b.p - a.p);
    if (!f) return null;
    // mitt i det troligaste stället i fältet
    let i = 0;
    for (let j = 0; j < f.L.length; j += 3) if (f.L[j + 2] > f.L[i + 2]) i = j;
    let x = 0,
      y = 0,
      e = 0;
    for (let j = 0; j < f.L.length; j += 3)
      if (Math.hypot(f.L[j] - f.L[i], f.L[j + 1] - f.L[i + 1]) < 5 * G.s) {
        x += f.L[j] * f.L[j + 2];
        y += f.L[j + 1] * f.L[j + 2];
        e += f.L[j + 2];
      }
    const t = scoreAt(...G.fine(x / e, y / e));
    const [, alt] = g?.p > 0.08 ? [0, g.k === "0" ? { n: 0, m: 0 } : { n: +g.k.split("/")[0], m: +g.k.split("/")[1] }] : [];
    return { ...((t.m ? t.n + "/" + t.m : "0") === f.k ? { x: x / e, y: y / e } : { x: f.L[i], y: f.L[i + 1] }), p: f.p, no, alt };
  },
  cubic(z, H, u, v) {
    const x = Math.floor(u),
      y = Math.floor(v),
      w = (t) => {
        const a = -0.75,
          f = (d) => (d < 1 ? (a + 2) * d ** 3 - (a + 3) * d * d + 1 : a * d ** 3 - 5 * a * d * d + 8 * a * d - 4 * a);
        return [f(1 + t), f(t), f(1 - t), f(2 - t)];
      },
      a = w(u - x),
      b = w(v - y),
      c = (i) => Math.max(0, Math.min(H - 1, i));
    let s = 0;
    for (let j = 0; j < 4; j++) {
      const r = c(y + j - 1) * H;
      for (let i = 0; i < 4; i++) s += b[j] * a[i] * z[r + c(x + i - 1)];
    }
    return s;
  },
  code: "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",
};
