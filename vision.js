// ===== Bildigenkänning (rena funktioner, inga beroenden) =====
// Tavelkoordinater: mitten = (0,0), x höger, y nedåt, ytterkanten av dubbelringen = radie 1 (170 mm)
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const RMM = 170,
  RINGS = [6.35, 15.9, 99, 107, 162, 170];
const CAL = [9, 99, 189, 279].map((a) => {
  a *= Math.PI / 180;
  return [Math.sin(a), -Math.cos(a)];
}); // 20|1, 6|10, 3|19, 11|14

function scoreAt(x, y) {
  const r = Math.hypot(x, y) * RMM;
  if (r <= RINGS[0]) return { n: 25, m: 2 };
  if (r <= RINGS[1]) return { n: 25, m: 1 };
  if (r > RINGS[5]) return { n: 0, m: 0 };
  const a = ((Math.atan2(x, -y) * 180) / Math.PI + 369) % 360,
    n = ORDER[Math.floor(a / 18) % 20];
  return { n, m: r >= RINGS[2] && r <= RINGS[3] ? 3 : r >= RINGS[4] ? 2 : 1 };
}
function solve(A, b) {
  // Gauss med pivotering
  const n = b.length;
  A = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    [A[i], A[p]] = [A[p], A[i]];
    if (Math.abs(A[i][i]) < 1e-12) return null;
    for (let j = 0; j < n; j++)
      if (j !== i) {
        const f = A[j][i] / A[i][i];
        for (let k = i; k <= n; k++) A[j][k] -= f * A[i][k];
      }
  }
  return A.map((r, i) => r[n] / r[i]);
}
function homography(src, dst) {
  const A = [],
    b = [];
  src.forEach(([x, y], i) => {
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  });
  const h = solve(A, b);
  return h && [...h, 1];
}
const mul = (A, B) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]));
function inv3(m) {
  const [a, b, c, d, e, f, g, h, i] = m,
    D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [
    e * i - f * h,
    c * h - b * i,
    b * f - c * e,
    f * g - d * i,
    a * i - c * g,
    c * d - a * f,
    d * h - e * g,
    b * g - a * h,
    a * e - b * d,
  ].map((v) => v / D);
}
const app = (m, x, y) => {
  const w = m[6] * x + m[7] * y + m[8];
  return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
};

// --- Hitta tavlan automatiskt via den röd/gröna ringen ---
function chroma(d, k) {
  const r = d[k],
    g = d[k + 1],
    b = d[k + 2];
  return (r - g) / (r + g + b + 30);
}
function boardScore(d, w, h, H) {
  let s = 0,
    n = 0;
  const at = (r, a) => {
    const [x, y] = app(H, r * Math.sin(a), -r * Math.cos(a)),
      X = Math.round(x),
      Y = Math.round(y);
    if (X < 0 || Y < 0 || X >= w || Y >= h) return 0;
    return Math.max(-0.12, Math.min(0.12, chroma(d, (Y * w + X) * 4))) / 0.12;
  };
  for (let i = 0; i < 20; i++)
    for (const o of [-7.6, -4, 0, 4, 7.6]) {
      const a = ((i * 18 + o) * Math.PI) / 180,
        sg = i % 2 ? -1 : 1;
      for (const r of [163.2, 166, 168.8, 100.2, 103, 105.8]) {
        s += sg * at(r / RMM, a);
        n++;
      }
      for (const r of [159, 173.5, 95.5, 110.5]) s -= 0.35 * Math.abs(at(r / RMM, a));
    }
  return s / n;
}
// Anpassa en ellips Ax²+Bxy+Cy²+Dx+Ey=1 till punkter
function fitConic(pts) {
  const M = Array.from({ length: 5 }, () => Array(5).fill(0)),
    b = Array(5).fill(0);
  for (const [x, y] of pts) {
    const v = [x * x, x * y, y * y, x, y];
    for (let i = 0; i < 5; i++) {
      b[i] += v[i];
      for (let j = 0; j < 5; j++) M[i][j] += v[i] * v[j];
    }
  }
  return solve(M, b);
}
// Ellipsens avbildning från enhetscirkeln: [skala/vridning, mitt]
function conicMap(q) {
  const [A, B, C, D, E] = q,
    det = 4 * A * C - B * B;
  if (!(det > 0) || A <= 0) return null;
  const ex = (B * E - 2 * C * D) / det,
    ey = (B * D - 2 * A * E) / det,
    F = 1 + A * ex * ex + B * ex * ey + C * ey * ey;
  if (!(F > 0)) return null;
  const a = A / F,
    b = B / 2 / F,
    g = C / F,
    T = (a + g) / 2,
    Q = Math.hypot((a - g) / 2, b),
    l1 = T + Q,
    l2 = T - Q;
  if (!(l2 > 0)) return null;
  const th = 0.5 * Math.atan2(2 * b, a - g),
    cs = Math.cos(th),
    sn = Math.sin(th),
    s1 = 1 / Math.sqrt(l1),
    s2 = 1 / Math.sqrt(l2);
  if (s2 / s1 > 6) return null;
  return [s1 * cs * cs + s2 * sn * sn, (s1 - s2) * cs * sn, ex, (s1 - s2) * cs * sn, s1 * sn * sn + s2 * cs * cs, ey, 0, 0, 1];
}
// Gröna fläckar i bilden: på en darttavla är de tio dubbelfälten, tio trippelfälten och 25-ringen
function greenBlobs(d, w, h, thr) {
  const N = w * h,
    m = new Uint8Array(N),
    st = new Int32Array(N),
    out = [];
  for (let i = 0; i < N; i++) {
    const k = i * 4;
    if (d[k + 1] - d[k] > 12 && d[k + 1] > 28 && chroma(d, k) < -thr) m[i] = 1;
  }
  const min = Math.max(5, N * 8e-6),
    max = N * 0.03;
  for (let i = 0; i < N; i++) {
    if (m[i] !== 1) continue;
    let sp = 0,
      n = 0,
      sx = 0,
      sy = 0,
      xx = 0,
      xy = 0,
      yy = 0;
    st[sp++] = i;
    m[i] = 2;
    while (sp) {
      const p = st[--sp],
        x = p % w,
        y = (p / w) | 0;
      n++;
      sx += x;
      sy += y;
      xx += x * x;
      xy += x * y;
      yy += y * y;
      if (x > 0 && m[p - 1] === 1) ((m[p - 1] = 2), (st[sp++] = p - 1));
      if (x < w - 1 && m[p + 1] === 1) ((m[p + 1] = 2), (st[sp++] = p + 1));
      if (y > 0 && m[p - w] === 1) ((m[p - w] = 2), (st[sp++] = p - w));
      if (y < h - 1 && m[p + w] === 1) ((m[p + w] = 2), (st[sp++] = p + w));
    }
    if (n < min || n > max) continue;
    const x = sx / n,
      y = sy / n,
      a = xx / n - x * x + 0.08,
      b = xy / n - x * y,
      c = yy / n - y * y + 0.08,
      q = Math.hypot((a - c) / 2, b),
      t = 0.5 * Math.atan2(2 * b, a - c);
    // fyllnadsgrad: tavlans fält är jämna, brus är spretigt
    const area = 4 * Math.PI * Math.sqrt(Math.max(1e-6, a * c - b * b));
    if (n / area < 0.45) continue;
    out.push({ x, y, n, ux: Math.cos(t), uy: Math.sin(t), el: Math.sqrt(((a + c) / 2 + q) / Math.max(0.05, (a + c) / 2 - q)) });
  }
  return out.sort((p, q) => q.n - p.n).slice(0, 48);
}
// Ellipser som går genom många gröna fläckar som dessutom ligger längs med den
function blobEllipses(B, w, h) {
  const res = [],
    S = Math.max(w, h) / 2,
    P = B.map((b) => [(b.x - w / 2) / S, (b.y - h / 2) / S]);
  if (P.length < 6) return res;
  let seed = 7;
  const rnd = (n) => ((seed = (seed * 48271) % 2147483647), seed % n);
  const inliers = (q) => {
    const I = [];
    for (let i = 0; i < P.length; i++) {
      const [x, y] = P[i],
        gx = 2 * q[0] * x + q[1] * y + q[3],
        gy = q[1] * x + 2 * q[2] * y + q[4],
        g = Math.hypot(gx, gy) || 1e-9,
        dist = Math.abs(q[0] * x * x + q[1] * x * y + q[2] * y * y + q[3] * x + q[4] * y - 1) / g;
      if (dist * S > Math.max(2.5, S * 0.012)) continue;
      // fältet ska ligga tangentiellt
      if (B[i].el > 1.6 && Math.abs(B[i].ux * gx + B[i].uy * gy) / g > 0.5) continue;
      I.push(i);
    }
    return I;
  };
  const tries = Math.min(5000, 400 * P.length);
  for (let t = 0; t < tries; t++) {
    const s = new Set();
    while (s.size < 5) s.add(rnd(P.length));
    let q = fitConic([...s].map((i) => P[i]));
    if (!q || q.some((v) => !isFinite(v)) || !conicMap(q)) continue;
    let I = inliers(q);
    if (I.length < 6) continue;
    const q2 = fitConic(I.map((i) => P[i])),
      M = q2 && conicMap(q2);
    if (!M) continue;
    I = inliers(q2);
    if (I.length < 6) continue;
    // hur många av de tio riktningarna är täckta?
    const Mi = inv3(M),
      sec = new Set(I.map((i) => Math.floor(((Math.atan2(...app(Mi, ...P[i]).reverse()) + Math.PI) / (2 * Math.PI)) * 9.999)));
    const v = sec.size + 0.1 * Math.min(I.length, 12);
    if (sec.size < 5) continue;
    const old = res.find((r) => Math.hypot(r.M[2] - M[2], r.M[5] - M[5]) < 0.04 && Math.abs(r.M[0] + r.M[4] - M[0] - M[4]) < 0.05);
    if (!old) res.push({ v, M });
    else if (v > old.v) ((old.v = v), (old.M = M));
  }
  return res
    .sort((a, b) => b.v - a.v)
    .slice(0, 6)
    .map(({ M }) => [M[0] * S, M[1] * S, M[2] * S + w / 2, M[3] * S, M[4] * S, M[5] * S + h / 2, 0, 0, 1]);
}
// Andra sättet, för mycket sneda vyer där fälten är smala streck: ta hela den rödgröna ringen som en
// sammanhängande form och lägg en ellips längs dess ytterkant
function ringEllipses(d, w, h) {
  const N = w * h,
    m = new Uint8Array(N),
    dil = new Uint8Array(N),
    seen = new Uint8Array(N),
    st = new Int32Array(N),
    R = Math.max(1, Math.round(Math.max(w, h) / 480)),
    min = Math.min(w, h) * 0.18,
    out = [];
  for (let i = 0; i < N; i++) {
    const k = i * 4,
      c = chroma(d, k);
    if (Math.max(d[k], d[k + 1], d[k + 2]) > 28 && (c > 0.11 || c < -0.055)) m[i] = 1;
  }
  for (let y = R; y < h - R; y++)
    for (let x = R; x < w - R; x++)
      if (m[y * w + x]) for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) dil[(y + j) * w + x + i] = 1;
  for (let i = 0; i < N; i++) {
    if (!dil[i] || seen[i]) continue;
    let sp = 0,
      x0 = w,
      x1 = 0,
      y0 = h,
      y1 = 0;
    const px = [];
    st[sp++] = i;
    seen[i] = 1;
    while (sp) {
      const p = st[--sp],
        x = p % w,
        y = (p / w) | 0;
      if (m[p]) px.push(p);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const [ok, q] of [
        [x > 0, p - 1],
        [x < w - 1, p + 1],
        [y > 0, p - w],
        [y < h - 1, p + w],
      ])
        if (ok && dil[q] && !seen[q]) {
          seen[q] = 1;
          st[sp++] = q;
        }
    }
    const a = x1 - x0,
      b = y1 - y0;
    if (Math.max(a, b) < min || Math.min(a, b) < min * 0.25 || px.length < min * 3) continue;
    out.push({ px, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, S: (a + b) / 4 });
  }
  const res = [];
  for (const { px, cx, cy, S } of out.sort((a, b) => b.px.length - a.px.length).slice(0, 6)) {
    const far = Array(120).fill(null);
    for (const p of px) {
      const x = ((p % w) - cx) / S,
        y = (((p / w) | 0) - cy) / S,
        r = x * x + y * y,
        b = Math.floor(((Math.atan2(y, x) + Math.PI) / (2 * Math.PI)) * 119.99);
      if (!far[b] || r > far[b][2]) far[b] = [x, y, r];
    }
    let pts = far.filter(Boolean),
      q = null;
    if (pts.length < 70) continue;
    for (let it = 0; it < 4; it++) {
      q = fitConic(pts);
      if (!q) break;
      const e = (p) => Math.abs(q[0] * p[0] * p[0] + q[1] * p[0] * p[1] + q[2] * p[1] * p[1] + q[3] * p[0] + q[4] * p[1] - 1),
        lim = Math.max(0.03, median(pts.map(e)) * 3),
        nx = pts.filter((p) => e(p) < lim);
      if (nx.length < 40) break;
      pts = nx;
    }
    const M = q && conicMap(q);
    if (!M) continue;
    const A = [M[0] * S, M[1] * S, M[2] * S + cx, M[3] * S, M[4] * S, M[5] * S + cy, 0, 0, 1],
      Ai = inv3(A),
      rr = Math.ceil(S * 0.35);
    let bx = 0,
      by = 0,
      n = 0;
    for (let y = Math.max(0, (A[5] - rr) | 0); y < Math.min(h, A[5] + rr); y++)
      for (let x = Math.max(0, (A[2] - rr) | 0); x < Math.min(w, A[2] + rr); x++)
        if (m[y * w + x]) {
          const [u, v] = app(Ai, x, y);
          if (u * u + v * v < 0.09) {
            bx += x;
            by += y;
            n++;
          }
        }
    res.push({ A, bull: n > 4 ? [{ x: bx / n, y: by / n, el: 1 }] : [] });
  }
  return res;
}
function findBoard(d, w, h) {
  const cand = [];
  // Prova en ellips som dubbelringens ytterkant, med och utan bullen som ledtråd till perspektivet
  const test = (Af, B) => {
    const Ai = inv3(Af),
      vs = [[0, 0]];
    for (const b of B) {
      const [u, v] = app(Ai, b.x, b.y);
      if (Math.hypot(u, v) < 0.35 && b.el < 6) vs.push([u, v]);
    }
    let best = null;
    for (const [vx, vy] of vs.slice(0, 5)) {
      const v2 = vx * vx + vy * vy,
        G = 1 / Math.sqrt(1 - v2),
        k = v2 > 1e-9 ? (G - 1) / v2 : 0;
      const Bo = [1 + k * vx * vx, k * vx * vy, G * vx, k * vx * vy, 1 + k * vy * vy, G * vy, G * vx, G * vy, G],
        AB = mul(Af, Bo);
      for (let t = 0; t < 36; t += 1.5) {
        const r = (t * Math.PI) / 180,
          H = mul(AB, [Math.cos(r), -Math.sin(r), 0, Math.sin(r), Math.cos(r), 0, 0, 0, 1]),
          sc = boardScore(d, w, h, H);
        if (!best || sc > best.sc) best = { sc, H };
      }
    }
    if (best) cand.push(best);
  };
  for (const thr of [0.16, 0.1, 0.06]) {
    const B = greenBlobs(d, w, h, thr);
    for (const M of blobEllipses(B, w, h))
      for (const k of [170 / 166, 170 / 103]) {
        const A = [...M];
        for (const i of [0, 1, 3, 4]) A[i] *= k;
        if (Math.hypot(A[0], A[3]) < Math.max(w, h) * 1.2) test(A, B);
      }
    if (cand.some((c) => c.sc > 0.45)) break;
  }
  let win = null;
  const climbAll = () => {
    cand.sort((a, b) => b.sc - a.sc);
    for (const c of cand.splice(0).slice(0, 4)) {
      if (c.sc < 0.08) break;
      const r = climb(d, w, h, c.H, c.sc);
      if (!win || r.score > win.score) win = r;
      if (win.score > 0.6) break;
    }
  };
  climbAll();
  if (!win || win.score < 0.4) {
    for (const { A, bull } of ringEllipses(d, w, h)) test(A, bull);
    climbAll();
  }
  return win && win.score > 0.36 ? { pts: upright(win.pts), score: win.score } : null;
}
// Finjustera de fyra punkterna mot färgerna
function climb(d, w, h, H0, sc) {
  let P = CAL.map(([x, y]) => app(H0, x, y));
  const cross = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let step = Math.max(w, h) / 100; step > 0.12; step /= 2)
    for (let it = 0; it < 10; it++) {
      let ch = false;
      const moves = [],
        ctr = app(H0, 0, 0),
        R = S0(P);
      for (const v of cross) moves.push(P.map((p) => [p[0] + v[0] * step, p[1] + v[1] * step]));
      for (const z of [1, -1]) {
        moves.push(P.map((p) => [p[0] + ((p[0] - ctr[0]) * z * step) / R, p[1] + ((p[1] - ctr[1]) * z * step) / R]));
        moves.push(P.map((p) => [p[0] - ((p[1] - ctr[1]) * z * step) / R, p[1] + ((p[0] - ctr[0]) * z * step) / R]));
      }
      for (let i = 0; i < 4; i++)
        for (const v of cross) moves.push(P.map((p, j) => (j === i ? [p[0] + v[0] * step, p[1] + v[1] * step] : p)));
      for (const Q of moves) {
        const H = homography(CAL, Q);
        if (!H) continue;
        const s = boardScore(d, w, h, H);
        if (s > sc + 1e-5) {
          sc = s;
          P = Q;
          ch = true;
        }
      }
      if (!ch) break;
    }
  return { pts: P, score: sc };
}
// Färgerna ser likadana ut var 36:e grad. Vrid de fyra punkterna k steg.
function turn36(P, k) {
  const H = homography(CAL, P),
    a = (k * Math.PI) / 5,
    c = Math.cos(a),
    s = Math.sin(a);
  return CAL.map(([x, y]) => app(H, x * c - y * s, x * s + y * c));
}
// Välj vridningen där 20 hamnar närmast en viss riktning i bilden (standard: uppåt)
function upright(P, dx = 0, dy = -1) {
  let b = null,
    v = -9;
  for (let k = 0; k < 10; k++) {
    const Q = turn36(P, k),
      H = homography(CAL, Q),
      c = app(H, 0, 0),
      t = app(H, 0, -1),
      l = Math.hypot(t[0] - c[0], t[1] - c[1]),
      q = ((t[0] - c[0]) * dx + (t[1] - c[1]) * dy) / l / Math.hypot(dx, dy);
    if (q > v) {
      v = q;
      b = Q;
    }
  }
  return b;
}

// --- Läs siffrorna runt tavlan för att veta var 20 sitter ---
const DIGITS = [
  "00000000000000000000000000000000000000000001344310012443100000259bb952248ab95200014acbbda549cccca510015a967bc78cb77ac7200135435bc8ad9338c9310011238ca7ad7227c931000148ba65ad7227c93000149ca623ad8239c8200149dc85338da66bc610027dfeba846bdbcc9410026abbba8436abb94100012444443112344310000000000000000110000000000000000000000000",
  "0000000000000000000000000000000000000000000000001243100000000000000248a841000000000000149dfc51000000000000159dfc510000000000001359db510000000000000127db410000000000000027db410000000000000027eb400000000000000028eb400000000000000028ea410000000000000127b831000000000000001343100000000000000000100000000000000000000000000000",
  "000000000000000000000000000000000100000000001232111344321000000147973258bba7300000138ceb559dccdb610000149dfb56bc87bd7200000259eb55ac99cc6100000127db449dedeb4100000027da56adccdb6100000028da68cb77bd8200000028da69ca66bd8200000028d958bcbbdb610000002697347abba63000000012321123443210000000000000001100000000000000000000000000",
  "00000000000000000000000000000000000000000000000001333100000000000000148a731000000000000038dea4100000000000026bdea4100000000000149bbda410000000000138b88ca41000000000027bb78da41000000000039dcaced72000000000038bbbdfd830000000000134569da510000000000001126972000000000000000124210000000000000000010000000000000000000000000000",
  "000000000000000000000000000000000100000000001232101244321000000147973248aba7310000138dfb548cccdb610000149dfb548977bc8200001259eb424457bc7200000127db41137bdb5100000017db31137adb6100000027ea434446bc8200000028ea569867bd8200000028da57bcccdb610000002697347abba63100000012321123443210000000000000001100000000000000000000000000",
  "000000000000000000000000000000100000000000000001234321000000000000137aba6310000000000027bccca51000000000014bc978851000000000016dda99631000000000028efccda41000000000029fd88cd72000000000028eb44ae82000000000017db66bd82000000000014bdbbdb510000000000026acca62000000000000013553100000000000000001100000000000000000000000000000",
  "000000000000000000000000000000000100000000001232101244321000000247973248bba6300000149dfa449cdcdb61000015adfb57bc87ad930000135aea68c9437da400000138ea69c8327db410000028ea6ab8327db400000029ea69c9438da300000039e958cb77bc8200000139d846adccca5100000137963369bb952000000013321123443100000000000000001100000000000000000000000000",
  "000000000000000000000000000000011111000000011243112455542100000258a8447accca510000149dfb559ddba951000015adfb55aca7642000001259eb56bdcb962000000128db56bdccdb6100000028da447767bd9200000028ea4454239d9300000029ea468756ad8200000139d946acbcdb5100000137a7337acca62000000013321123553200000000000000001100000000000000000000000000",
  "000000000000000000000000000000000000000000000001244320000000000000148ab96200000000000039ccbdb61000000000014aa66bd820000000000136524ad720000000000011127cb51000000000000136bb72000000000000137bb73100000000000138cd95310000000000016cfeba841000000000026bdccb95100000000001355555420000000000000111111000000000000000000000000000",
  "000000000000000000000000000000011111000000001233223555543100000147a9558bcccc941000138dfc758abceea41000149cfc633458cd8200001258dc610138ca4100000026dc51015bc72000000016dc51038ca41000000016dc5115bc720000000017dc4138ca410000000027db525ab7200000000026a9435884100000000013442123310000000000001100000000000000000000000000000000",
  "000000000000000000000000000000100000000000000001344321000000000000159ccb731000000000014adddec610000000000149a77ce720000000000024558dd61000000000000138dfb41000000000001137cfc510000000000135446ce82000000000026b957df82000000000016ceccec510000000000037bdcb62000000000000124553200000000000000001100000000000000000000000000000",
  "000000000000000000000000000000000000000000001232101244320000000147973258bba6200000148dfb559ccccb610000149dfb67bb87ac8300001259eb68ca659da300000127db57bc99cfa300000027da449cccefa300000028ea43689add8200000028ea457779cb5100000028d9469bbcc83000000026973369bb841000000012321123442100000000000000001100000000000000000000000000",
  "00000000000000000000000000001111100000000000002455554310000000000149cccdc830000000000148bbcff930000000000013458dd720000000000000139da41000000000000016cc610000000000000039d930000000000000016cc610000000000000039e930000000000000015cc610000000000000026a83000000000000000134310000000000000000010000000000000000000000000000000",
  "0000000000000000000000000000000000000000000012321012343210000001479732379ba7310000148ceb547bccca510000149dfb56ab98985100000259eb67bcaa963100000127db68deddda5100000027db69dd98cd8200000028da69da549d9300000028ea58cb76ad8200000038d945acccdb5100000027973369bba62000000012321123443200000000000000001100000000000000000000000000",
  "000000000000000000000000000001100000000000000001344321000000000000159bca731000000000014aeccec61000000000015cd87cd72000000000015ce99dc61000000000003afeefb41000000000015ceccfc51000000000028eb66ce82000000000029fb66cf82000000000027debbec610000000000138bcca62000000000000124553200000000000000001100000000000000000000000000000",
  "0000000000000000000000000000000000000000000001333211233200000000259985347a95100000025aeda658cfd6100000136adca659cfd610000002369ba6358dd610000000148ba5226cc610000000138ba5126cc510000000138ca4126cc510000000149ca4127cb510000000149ca4127db510000000147a83126a842100000012343101343210000000000100000100000000000000000000000000",
  "000000000000000000000000000000000000000000011332100012331000001258a6200137a941000025ade930137cec51000026ade93125adfc510000136ad93148bbdb5100000139d8337a98cb5100000039d846ab88cc6100000039d859cdbcfe930000013ad858abcdfe931000014ac7344569cb6200000148a6211125873100000023421000123310000000011000000000000000000000000000000000",
  "000000000000000000000000000000000000000000000001344310000000000000159bba620000000000014adccdb51000000000016dc76bd82000000000027db54ae93000000000016dc88dfa3000000000014adccef92000000000002699add720000000000148879cb51000000000014acbcc8300000000000026abb841000000000000024442100000000000000001000000000000000000000000000000",
  "000000000000000000000000000000000000000000001232101244321000000147983248aba7310000138dfb548cccdc720000159dfc659a77ac9300001359eb5355349c8300000127db411236bb6200000017db41137bb83100000017db3137bc841000000028ea448cda631000000028da57cfeca84100000027a857addcca5200000013432345555421000000001000111111000000000000000000000000",
  "00000000000000000000000000001111100000000000001355554210000000000038cddca51000000000014bfdcb941000000000015cea76420000000000015dfcb9620000000000016dfddeb510000000000148878de820000000000135424bf92000000000016a856ce82000000000016cdcceb510000000000038bdca62000000000000124553100000000000000001100000000000000000000000000000",
];
const DW = 20,
  DH = 16,
  DT = DIGITS.map((s) => {
    const a = [...s].map((c) => parseInt(c, 16)),
      m = a.reduce((x, y) => x + y) / a.length;
    let q = 0;
    const b = a.map((v) => {
      q += (v - m) ** 2;
      return v - m;
    });
    q = Math.sqrt(q);
    return b.map((v) => v / q);
  });
function readNumbers(d, w, h, P) {
  const H = homography(CAL, P),
    lum = (x, y) => {
      const u = Math.floor(x),
        v = Math.floor(y);
      if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) return NaN;
      const a = x - u,
        b = y - v,
        k = (v * w + u) * 4,
        g = (k) => d[k] * 0.4 + d[k + 1] * 0.4 + d[k + 2] * 0.2;
      return (g(k) * (1 - a) + g(k + 4) * a) * (1 - b) + (g(k + w * 4) * (1 - a) + g(k + w * 4 + 4) * a) * b;
    };
  // ruta för plats i (0 = nuvarande "20"), vriden rot grader; 2 mm per ruta med marginal för förskjutning
  const M = 3,
    memo = {},
    patch = (i, rot) => {
      const id = i + "/" + (((rot % 360) + 360) % 360);
      if (id in memo) return memo[id];
      const a = (i * 18 * Math.PI) / 180,
        cx = 197 * Math.sin(a),
        cy = -197 * Math.cos(a),
        c = Math.cos((rot * Math.PI) / 180),
        s = Math.sin((rot * Math.PI) / 180),
        W = DW + 2 * M,
        o = new Float32Array(W * (DH + 2 * M));
      let k = 0;
      for (let y = 0; y < DH + 2 * M; y++)
        for (let x = 0; x < W; x++) {
          let v = 0;
          for (const [e, f] of [
            [-0.5, -0.5],
            [0.5, -0.5],
            [-0.5, 0.5],
            [0.5, 0.5],
          ]) {
            const X = (x - W / 2 + 0.5) * 2 + e,
              Y = (y - (DH + 2 * M) / 2 + 0.5) * 2 + f,
              p = app(H, (cx + X * c - Y * s) / RMM, (cy + X * s + Y * c) / RMM);
            v += lum(p[0], p[1]);
          }
          o[k++] = v / 4;
        }
      return (memo[id] = o.some(isNaN) ? null : o);
    };
  const mm = {},
    match = (i, rot, n) => {
      const id = i + "/" + (((rot % 360) + 360) % 360) + "/" + n;
      if (id in mm) return mm[id];
      const p = patch(i, rot);
      if (!p) return (mm[id] = null);
      const T = DT[n],
        W = DW + 2 * M;
      let hi = -1,
        lo = 1;
      for (let oy = 0; oy <= 2 * M; oy++)
        for (let ox = 1; ox < 2 * M; ox++) {
          let s = 0,
            q = 0,
            e = 0;
          for (let y = 0; y < DH; y++)
            for (let x = 0, k = (y + oy) * W + ox; x < DW; x++, k++) {
              const v = p[k];
              s += v;
              q += v * v;
              e += v * T[y * DW + x];
            }
          const sd = Math.sqrt(Math.max(0, q - (s * s) / T.length));
          const c = sd > 12 ? e / sd : 0;
          if (c > hi) hi = c;
          if (c < lo) lo = c;
        }
      return (mm[id] = [hi, lo]);
    };
  const R = [];
  for (let k = 0; k < 10; k++) {
    let best = -9;
    for (let conv = 0; conv < 3; conv++) {
      let a = 0,
        b = 0,
        n = 0;
      for (let j = 0; j < 20; j++) {
        const i = (j + 2 * k) % 20,
          base = i * 18,
          rot = conv === 0 ? base : conv === 1 ? base + (j > 5 && j < 15 ? 180 : 0) : 2 * k * 18,
          m = match(i, rot, j);
        if (m) {
          a += m[0];
          b -= m[1];
          n++;
        }
      }
      if (n > 9) best = Math.max(best, a / n, b / n - 0.03);
    }
    R.push([best, k]);
  }
  R.sort((a, b) => b[0] - a[0]);
  return { k: R[0][1], score: R[0][0], margin: R[0][0] - R[1][0] };
}
const S0 = (P) => Math.hypot(P[0][0] - P[2][0], P[0][1] - P[2][1]) / 2;

// --- Geometri: skala och åt vilket håll en pil sticker ut i bilden ---
function makeGeom(H, imgW, imgH, cx, cy, lens) {
  // H: tavla->bild (px), cx,cy: bildens optiska mitt, lens: {k1,L,k}
  const Hi = inv3(H),
    J = (x, y) => {
      const e = 0.01,
        p = app(H, x, y),
        a = app(H, x + e, y),
        b = app(H, x, y + e);
      return Math.sqrt(Math.abs((a[0] - p[0]) * (b[1] - p[1]) - (a[1] - p[1]) * (b[0] - p[0]))) / e / RMM;
    };
  const L = Math.max(imgW, imgH),
    h = [H[0] - cx * H[6], H[1] - cx * H[7], H[2] - cx * H[8], H[3] - cy * H[6], H[4] - cy * H[7], H[5] - cy * H[8], H[6], H[7], H[8]];
  // brännvidd: ekrarnas vinkelräthet och lika skala i båda riktningar ger två ekvationer för 1/f²
  const hn = h[0] * h[0] + h[3] * h[3] + h[1] * h[1] + h[4] * h[4],
    wL = 1 / (0.8 * L) ** 2,
    A1 = (h[0] * h[1] + h[3] * h[4]) / hn,
    B1 = (h[6] * h[7]) / hn,
    A2 = (h[0] * h[0] + h[3] * h[3] - h[1] * h[1] - h[4] * h[4]) / hn,
    B2 = (h[6] * h[6] - h[7] * h[7]) / hn;
  const pw = 4e-4,
    q = (pw / wL / 1 - (4 * A1 * B1 + A2 * B2)) / (pw / wL / wL + 4 * A1 * A1 + A2 * A2),
    f = Math.max(0.55 * L, Math.min(4 * L, 1 / Math.sqrt(Math.max(q, 1 / (4 * L) ** 2))));
  let r1 = [h[0] / f, h[3] / f, h[6]],
    r2 = [h[1] / f, h[4] / f, h[7]],
    t = [h[2] / f, h[5] / f, h[8]];
  const l = Math.sqrt(Math.hypot(...r1) * Math.hypot(...r2));
  let n = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]],
    nl = Math.hypot(...n);
  n = n.map((v) => (v / nl) * l);
  if (n[0] * t[0] + n[1] * t[1] + n[2] * t[2] > 0) n = n.map((v) => -v);
  // bildvektor för en pil av längd mm rakt ut från (x,y)
  const out = (x, y, mm) => {
    const k = mm / RMM,
      p = [0, 1, 2].map((i) => r1[i] * x + r2[i] * y + t[i]),
      q = p.map((v, i) => v + n[i] * k);
    return [f * (q[0] / q[2] - p[0] / p[2]), f * (q[1] / q[2] - p[1] / p[2])];
  };
  // punkt (x,y) mm på tavlan, z mm ut från den -> bild
  const proj = (x, y, z) => {
    x /= RMM;
    y /= RMM;
    z /= RMM;
    const a = r1[0] * x + r2[0] * y + n[0] * z + t[0],
      b = r1[1] * x + r2[1] * y + n[1] * z + t[1],
      c = r1[2] * x + r2[2] * y + n[2] * z + t[2];
    return [cx + (f * a) / c, cy + (f * b) / c];
  };
  // bildpunkt -> var strålen passerar planet z mm framför tavlan
  const unproj = (u, v, z) => {
    z /= RMM;
    const M = inv3([r1[0], r2[0], n[0] * z + t[0], r1[1], r2[1], n[1] * z + t[1], r1[2], r2[2], n[2] * z + t[2]]),
      p = app(M, (u - cx) / f, (v - cy) / f);
    return [p[0] * RMM, p[1] * RMM];
  };
  const o = out(0, 0, 100),
    s = (f * l) / t[2] / RMM; // px per mm vid tavlan, oberoende av vinkeln
  const kk = lens ? lens.k1 / (lens.L * (lens.k || 1)) ** 2 : 0;
  const toBoard = (x, y) => {
    const a = x - cx,
      b = y - cy,
      q = 1 + kk * (a * a + b * b);
    return app(Hi, cx + a * q, cy + b * q);
  };
  return {
    H,
    Hi,
    s,
    out,
    proj,
    unproj,
    toBoard,
    tilt: (Math.acos(Math.min(1, Math.abs(n[0] * t[0] + n[1] * t[1] + n[2] * t[2]) / l / Math.hypot(...t))) * 180) / Math.PI,
  };
}

// Vilken del av kamerabilden som behövs: tavlan plus pilarna som sticker ut mot kameran
function cropFor(P, lens, W, H, max) {
  const Hm = homography(CAL, P),
    G = makeGeom(Hm, W, H, W / 2, H / 2);
  let x0 = 1e9,
    x1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  const add = (x, y) => {
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  };
  for (let a = 0; a < 360; a += 10) {
    const c = Math.cos(a / 57.2958),
      s = Math.sin(a / 57.2958),
      p = app(Hm, 1.33 * c, 1.33 * s);
    add(...p);
    const q = app(Hm, c, s),
      e = G.out(c, s, 165);
    add(q[0] + e[0], q[1] + e[1]);
  }
  const m = S0(P) * 0.06;
  x0 = Math.max(0, Math.floor(x0 - m));
  y0 = Math.max(0, Math.floor(y0 - m));
  x1 = Math.min(W, Math.ceil(x1 + m));
  y1 = Math.min(H, Math.ceil(y1 + m));
  const k = Math.min(1, max / Math.max(x1 - x0, y1 - y0)),
    w = Math.round((x1 - x0) * k),
    h = Math.round((y1 - y0) * k);
  return {
    x0,
    y0,
    cw: x1 - x0,
    ch: y1 - y0,
    w,
    h,
    k,
    G: makeGeom(mul([k, 0, -x0 * k, 0, k, -y0 * k, 0, 0, 1], Hm), W * k, H * k, (W / 2 - x0) * k, (H / 2 - y0) * k, lens && { ...lens, k }),
  };
}

// --- Finjustera inriktningen mot trådarna ---
// Letar upp färggränserna längs ringar och ekrar och anpassar tavla + linsfel med minsta kvadrat
function calibrate(frames, w, h, P) {
  const n = frames.length,
    px = (X, Y, c) => {
      const k = (Y * w + X) * 4 + c;
      let s = 0;
      for (const f of frames) s += f[k];
      return s / n;
    };
  const at = (x, y, c) => {
    const X = Math.floor(x),
      Y = Math.floor(y);
    if (X < 0 || Y < 0 || X >= w - 1 || Y >= h - 1) return NaN;
    const p = x - X,
      q = y - Y;
    return (px(X, Y, c) * (1 - p) + px(X + 1, Y, c) * p) * (1 - q) + (px(X, Y + 1, c) * (1 - p) + px(X + 1, Y + 1, c) * p) * q;
  };
  const cx = w / 2,
    cy = h / 2,
    L = 0.78 * Math.max(w, h),
    S = [];
  for (const r of [162, 170, 99, 107])
    for (let i = 0; i < 20; i++)
      for (const o of [-6, -3, 0, 3, 6]) {
        const a = ((i * 18 + o) * Math.PI) / 180;
        const od = i % 2;
        S.push([
          (r / RMM) * Math.sin(a),
          (-r / RMM) * Math.cos(a),
          Math.sin(a),
          -Math.cos(a),
          4,
          ...(r === 170 ? (od ? [4, 1] : [2, 1]) : r === 107 ? (od ? [3, -1] : [2, 1]) : od ? [3, 1] : [2, -1]),
        ]);
      }
  for (let i = 0; i < 20; i++) {
    const a = ((i * 18 + 9) * Math.PI) / 180;
    for (const r of [35, 45, 55, 65, 75, 85, 93, 113, 121, 129, 137, 145, 153, 166, 103])
      S.push([
        (r / RMM) * Math.sin(a),
        (-r / RMM) * Math.cos(a),
        Math.cos(a),
        Math.sin(a),
        r < 50 ? 3 : r === 166 || r === 103 ? 5 : 6,
        r === 166 || r === 103 ? 1 : 0,
        i % 2 ? 1 : -1,
      ]);
  }
  // parametrar: 4 punkter (8 tal) + linsfel
  let v = [...P.flat(), 0];
  const pts = (v) => [0, 1, 2, 3].map((i) => [v[i * 2], v[i * 2 + 1]]);
  const proj = (H, k, x, y) => {
    const [u, t] = app(H, x, y);
    let a = u - cx,
      b = t - cy,
      q = 1;
    for (let i = 0; i < 4; i++) {
      const A = a / q,
        B = b / q;
      q = 1 + (k * (A * A + B * B)) / (L * L);
    }
    return [cx + a / q, cy + b / q];
  };
  // off: tråden är ljus, så gränsen ser ut att ligga lite åt den mörka sidan. Mäts per färgpar.
  let used = 0,
    rms = 9,
    off = [0, 0, 0, 0, 0];
  const s = S0(P) / RMM;
  for (const [rng, it] of [
    [4.5, 3],
    [3, 3],
    [2, 4],
  ])
    for (let z = 0; z < it; z++) {
      const H = homography(CAL, pts(v));
      if (!H) return null;
      const rows = [];
      for (const [x, y, nx, ny, mx, gr, sg_] of S) {
        const p = proj(H, v[8], x, y),
          q = proj(H, v[8], x + nx * 0.01, y + ny * 0.01),
          l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
          ux = (q[0] - p[0]) / l,
          uy = (q[1] - p[1]) / l,
          mm = l / (0.01 * RMM);
        const R = Math.max(3, Math.min(rng, mx) * mm),
          N = Math.ceil(R * 2),
          V = [];
        let bad = false; // prov var halva pixel
        const inn = Math.max(2, (Math.min(4, mx * 0.7) * mm * 2) | 0),
          M = N + inn + 2;
        for (let i = -M; i <= M && !bad; i++) {
          const c = [0, 1, 2].map((c) => at(p[0] + (ux * i) / 2, p[1] + (uy * i) / 2, c));
          if (isNaN(c[0])) bad = true;
          V.push(c);
        }
        if (bad) continue;
        // steget: skillnad mellan medel på var sida, med lucka för själva tråden
        const gap = Math.max(1, Math.round(0.7 * mm)),
          win = inn;
        let best = 0,
          bi = 0;
        const sc = [];
        for (let i = -N; i <= N; i++) {
          let d = 0,
            va = 0;
          for (let c = 0; c < 3; c++) {
            let a = 0,
              b = 0;
            for (let j = gap; j < gap + win; j++) {
              a += V[Math.max(0, i + M - j)][c];
              b += V[Math.min(2 * M, i + M + j)][c];
            }
            d += Math.abs(a - b) / win;
          }
          sc.push(d);
          if (d > best) {
            best = d;
            bi = i;
          }
        }
        if (best < 45 || Math.abs(bi) === N) continue;
        const k = bi + N;
        let a = 0,
          b = 0;
        for (let j = 0; j < sc.length; j++) {
          const e = sc[j] - best * 0.75;
          if (e > 0 && Math.abs(j - k) <= win) {
            a += e;
            b += e * (j - N);
          }
        }
        rows.push([x, y, ux, uy, b / a / 2 - off[gr] * sg_ * mm, p, gr, sg_ * mm]);
      }
      if (rows.length < 150) return null;
      // Gauss-Newton med robusta vikter
      const J = [],
        eps = [0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.02],
        Hs = eps.map((e, i) => {
          const q = [...v];
          q[i] += e;
          return [homography(CAL, pts(q)), q[8]];
        });
      const res = rows.map((r) => r[4]),
        ab = res.map(Math.abs).sort((a, b) => a - b),
        sg = Math.max(0.25, ab[ab.length >> 1] * 1.5);
      const A = Array.from({ length: 14 }, () => Array(14).fill(0)),
        B = Array(14).fill(0);
      used = 0;
      let e2 = 0;
      for (const [x, y, ux, uy, d, p, gr, sm] of rows) {
        const W = Math.abs(d) > sg * 3.5 ? 0 : 1 / (1 + (d / sg / 1.5) ** 2);
        if (!W) continue;
        used++;
        e2 += d * d;
        const g = eps.map((e, i) => {
          const q = proj(Hs[i][0], Hs[i][1], x, y);
          return ((q[0] - p[0]) * ux + (q[1] - p[1]) * uy) / e;
        });
        for (let i = 0; i < 5; i++) g.push(i === gr ? sm : 0);
        for (let i = 0; i < 14; i++) {
          B[i] += W * g[i] * d;
          for (let j = 0; j < 14; j++) A[i][j] += W * g[i] * g[j];
        }
      }
      rms = Math.sqrt(e2 / used);
      const pr = (sg / 0.03) ** 2;
      A[8][8] += pr;
      B[8] -= pr * v[8];
      for (let i = 0; i < 8; i++) A[i][i] += 1e-3;
      for (let i = 9; i < 14; i++) {
        const q = sg * sg * 2;
        A[i][i] += q;
        B[i] -= q * off[i - 9];
      }
      const dl = solve(A, B);
      if (!dl || dl.some((x) => !isFinite(x))) return null;
      v = v.map((x, i) => x + dl[i]);
      off = off.map((x, i) => x + dl[i + 9]);
    }
  const Q = pts(v),
    mv = Math.max(...Q.map((p, i) => Math.hypot(p[0] - P[i][0], p[1] - P[i][1])));
  if (mv > S0(P) * 0.12 || used < 150 || Math.abs(v[8]) > 0.2) return null;
  return { pts: Q, lens: { k1: v[8], L }, used, rms, mm: rms / s };
}

// --- Lägg en ny bild exakt ovanpå den tomma tavlan ---
// Allt som jämförs ligger i samma läge och ljus, så små skakningar och autoexponering stör inte
// Samma bild sedd från mobilens gamla läge (P: gammal px -> ny px)
function rewarp(B, w, h, P, W, H) {
  const o = new Uint8ClampedArray(W * H * 4);
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i += 4) {
      const z = P[6] * x + P[7] * y + P[8],
        U = (P[0] * x + P[1] * y + P[2]) / z,
        V = (P[3] * x + P[4] * y + P[5]) / z,
        u = U | 0,
        v = V | 0;
      if (U < 0 || V < 0 || u >= w - 1 || v >= h - 1) continue;
      const a = U - u,
        c = V - v,
        k = (v * w + u) * 4,
        D = w * 4;
      for (let q = 0; q < 3; q++)
        o[i + q] = (B[k + q] * (1 - a) + B[k + 4 + q] * a) * (1 - c) + (B[k + D + q] * (1 - a) + B[k + D + 4 + q] * a) * c + 0.5;
      o[i + 3] = 255;
    }
  return o;
}
function average(buf) {
  const n = buf.length,
    o = new Uint8ClampedArray(buf[0].length);
  if (n === 1) {
    o.set(buf[0]);
    return o;
  }
  for (let i = 0; i < o.length; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) s += buf[j][i];
    o[i] = s / n + 0.5;
  }
  return o;
}
function align(A, B, w, h) {
  let g = [1, 1, 1];
  for (let c = 0; c < 3; c++) {
    const H = new Int32Array(256);
    let n = 0;
    for (let i = c; i < w * h * 4; i += 4 * 37)
      if (A[i] > 30 && A[i] < 240 && B[i] < 250) {
        H[Math.min(255, ((B[i] / A[i]) * 64) | 0)]++;
        n++;
      }
    let s = 0,
      k = 0;
    while (k < 255 && (s += H[k]) < n / 2) k++;
    if (n > 50) g[c] = (k + (H[k] ? (n / 2 - s + H[k]) / H[k] : 0.5)) / 64;
  }
  let best = 1e12,
    dx = 0,
    dy = 0;
  for (const [st, R] of [
    [3, 9],
    [1, 2],
  ]) {
    const X = dx,
      Y = dy;
    for (let v = -R; v <= R; v += st)
      for (let u = -R; u <= R; u += st) {
        let s = 0;
        for (let y = 14; y < h - 14; y += 9)
          for (let x = 14; x < w - 14; x += 9) {
            const e = Math.abs(B[((y + Y + v) * w + x + X + u) * 4 + 1] - A[(y * w + x) * 4 + 1] * g[1]);
            s += e > 40 ? 40 : e;
          }
        if (s < best || (u === 0 && v === 0 && s <= best)) {
          best = s;
          dx = X + u;
          dy = Y + v;
        }
      }
  }
  // delpixel, vridning och skala (Lucas-Kanade)
  let p = [dx, 0, 0, dy, 0, 0];
  const S = Math.max(w, h) / 2,
    mx = w / 2,
    my = h / 2;
  for (let it = 0; it < 5; it++) {
    const M = Array.from({ length: 6 }, () => Array(6).fill(0)),
      b = Array(6).fill(0);
    for (let y = 12; y < h - 12; y += 3)
      for (let x = 12; x < w - 12; x += 3) {
        const i = (y * w + x) * 4 + 1,
          gx = ((A[i + 4] - A[i - 4]) * g[1]) / 2,
          gy = ((A[i + w * 4] - A[i - w * 4]) * g[1]) / 2;
        if (gx * gx + gy * gy < 64) continue;
        const X = (x - mx) / S,
          Y = (y - my) / S,
          U = x + p[0] + p[1] * X + p[2] * Y,
          V = y + p[3] + p[4] * X + p[5] * Y,
          u = Math.floor(U),
          v = Math.floor(V);
        if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) continue;
        const a = U - u,
          c = V - v,
          k = (v * w + u) * 4 + 1,
          r = (B[k] * (1 - a) + B[k + 4] * a) * (1 - c) + (B[k + w * 4] * (1 - a) + B[k + w * 4 + 4] * a) * c - A[i] * g[1];
        const W = 1 / (1 + (r / 14) ** 2) ** 2,
          q = [gx, gx * X, gx * Y, gy, gy * X, gy * Y];
        for (let m = 0; m < 6; m++) {
          b[m] -= W * q[m] * r;
          for (let n = 0; n < 6; n++) M[m][n] += W * q[m] * q[n];
        }
      }
    for (let m = 0; m < 6; m++) M[m][m] += 50;
    const d = solve(M, b);
    if (!d) break;
    p = p.map((v, i) => v + d[i]);
    if (Math.max(...d.map(Math.abs)) < 0.01) break;
  }
  if (Math.hypot(p[1], p[2], p[4], p[5]) > 12) p = [dx, 0, 0, dy, 0, 0];
  return { g, p, shift: Math.hypot(p[0], p[3]) + Math.hypot(p[1], p[2], p[4], p[5]) };
}
function rectify(A, B, w, h) {
  const { g, p, shift } = align(A, B, w, h),
    o = new Uint8ClampedArray(w * h * 4),
    S = Math.max(w, h) / 2;
  for (let y = 0; y < h; y++) {
    const Y = (y - h / 2) / S;
    for (let x = 0; x < w; x++) {
      const X = (x - w / 2) / S;
      let U = x + p[0] + p[1] * X + p[2] * Y,
        V = y + p[3] + p[4] * X + p[5] * Y;
      U = U < 0 ? 0 : U > w - 1.001 ? w - 1.001 : U;
      V = V < 0 ? 0 : V > h - 1.001 ? h - 1.001 : V;
      const u = U | 0,
        v = V | 0,
        a = U - u,
        c = V - v,
        k = (v * w + u) * 4,
        i = (y * w + x) * 4,
        a0 = (1 - a) * (1 - c),
        a1 = a * (1 - c),
        a2 = (1 - a) * c,
        a3 = a * c,
        D = w * 4;
      for (let q = 0; q < 3; q++) o[i + q] = (B[k + q] * a0 + B[k + 4 + q] * a1 + B[k + D + q] * a2 + B[k + D + 4 + q] * a3) / g[q] + 0.5;
      if (B[k + 3] && B[k + 7] && B[k + D + 3] && B[k + D + 7]) o[i + 3] = 255;
      else {
        o[i] = A[i];
        o[i + 1] = A[i + 1];
        o[i + 2] = A[i + 2];
      }
    }
  } // utanför bild: räknas inte
  // finjustera ljuset när bilderna ligger rätt
  const f = [0, 1, 2].map((c) => {
    const r = [];
    for (let i = c; i < w * h * 4; i += 4 * 53) if (A[i] > 30 && A[i] < 240 && o[i] < 250) r.push(o[i] / A[i]);
    r.sort((x, y) => x - y);
    return r.length > 50 ? r[r.length >> 1] : 1;
  });
  if (Math.max(...f.map((v) => Math.abs(v - 1))) > 0.004) {
    const t = f.map((v) => {
      const q = new Uint8ClampedArray(256);
      for (let i = 0; i < 256; i++) q[i] = i / v + 0.5;
      return q;
    });
    for (let i = 0; i < o.length; i += 4) {
      o[i] = t[0][o[i]];
      o[i + 1] = t[1][o[i + 1]];
      o[i + 2] = t[2][o[i + 2]];
    }
  }
  o.shift_ = shift;
  return o;
}
// Binomialfilter 3x3 på en kanal med tecken kvar: bruset försvinner men tunna spetsar syns
function smooth(I, c, w, h, out) {
  const t = smooth.t && smooth.t.length === w * h ? smooth.t : (smooth.t = new Int32Array(w * h));
  for (let y = 0; y < h; y++)
    for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) t[i] = I[i * 4 - 4 + c] + 2 * I[i * 4 + c] + I[i * 4 + 4 + c];
  for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) out[i] = (t[i - w] + 2 * t[i] + t[i + w]) / 16;
  return out;
}
const soft = (I, w, h) => [0, 1, 2].map((c) => smooth(I, c, w, h, new Float32Array(w * h)));
function diffMap(A, B, w, h) {
  // hur mycket B skiljer sig från A (båda redan i samma läge)
  const a = soft(A, w, h),
    b = soft(B, w, h),
    D = new Uint8Array(w * h),
    Rw = new Uint8Array(w * h),
    hist = new Int32Array(256),
    [a0, a1, a2] = a,
    [b0, b1, b2] = b;
  for (let y = 4; y < h - 4; y++)
    for (let x = 4, i = y * w + 4; x < w - 4; x++, i++) {
      if (!B[i * 4 + 3] || !B[i * 4 - 9] || !B[i * 4 + 15]) continue;
      const e0 = b0[i] - a0[i],
        e1 = b1[i] - a1[i],
        e2 = b2[i] - a2[i];
      let m = Math.max(Math.abs(e0), Math.abs(e1), Math.abs(e2));
      if (m > 4) {
        m -=
          0.12 *
          (Math.abs(a1[i + 1] - a1[i - 1]) +
            Math.abs(a1[i + w] - a1[i - w]) +
            0.5 * Math.abs(a0[i + 1] - a0[i - 1]) +
            0.5 * Math.abs(a0[i + w] - a0[i - w]));
        Rw[i] = m < 0 ? 0 : m;
        if (m > 6 && e0 < 3 && e1 < 3 && e2 < 3) {
          // skugga: samma färg som tavlan, bara mörkare
          const k0 = (b0[i] + 2) / (a0[i] + 2),
            k1 = (b1[i] + 2) / (a1[i] + 2),
            k2 = (b2[i] + 2) / (a2[i] + 2),
            hi = Math.max(k0, k1, k2),
            lo = Math.min(k0, k1, k2);
          if (
            lo > 0.56
              ? hi - lo < 0.045 + 2.5 / (Math.min(a0[i], a1[i], a2[i]) + 3)
              : lo > 0.3 && hi - lo < hi * 0.1 + 2 / (Math.min(a0[i], a1[i], a2[i]) + 3)
          )
            m = Math.min(m, 5);
        }
        if (m < 0) m = 0;
      }
      D[i] = m;
      hist[m | 0]++;
    }
  let s = 0,
    k = 0,
    N = (w - 8) * (h - 8);
  while ((s += hist[k]) < N * 0.8) k++;
  return { D, R: Rw, a, b, T: Math.min(36, Math.max(12, k * 3.2)) };
}
function clean(D, T, w, h) {
  const M = new Uint8Array(w * h);
  let area = 0;
  for (let y = 6; y < h - 6; y++)
    for (let x = 6; x < w - 6; x++) {
      const p = y * w + x;
      if (D[p] <= T) continue;
      let c = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) c += D[p + j * w + i] > T;
      if (c >= 5) {
        M[p] = 1;
        area++;
      }
    }
  return { M, area };
}
// --- Passa in en 3D-modell av en pil ---
// Behövs när kameran står nästan framför tavlan: då syns vingen mer än spetsen.
// F: vingens mitt i bilden, d: pilens lutning, ro: vingens vridning, L/W: längd och vingbredd relativt en standardpil
const ZF = 126;
function fitDart(dm, M, occ, w, h, G, box, dim) {
  const { T, R } = dm,
    s = G.s,
    st = Math.max(1, Math.round(s * 0.9)),
    gw = Math.ceil(w / st),
    gh = Math.ceil(h / st),
    E = new Float32Array(gw * gh),
    mark = new Int32Array(gw * gh);
  let id = 0;
  // underlag: +1 pil, -1 tavla, nära 0 där något äldre skymmer eller där det kan vara skugga
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      let a = 0,
        o = 0,
        q = 0,
        n = 0;
      for (let j = 0; j < st; j++)
        for (let i = 0; i < st; i++) {
          const X = x * st + i,
            Y = y * st + j;
          if (X >= w || Y >= h) continue;
          const p = Y * w + X;
          n++;
          if (M[p]) a++;
          else if (occ && occ[p]) o++;
          else if (R[p] > T) q++;
        }
      E[y * gw + x] = n ? (a - (n - a - o - q) - 0.08 * o - 0.12 * q) / n : -1;
    }
  const cell = (x, y, k) => {
    const X = (x / st) | 0,
      Y = (y / st) | 0;
    if (X < 0 || Y < 0 || X >= gw || Y >= gh) return 0;
    const p = Y * gw + X;
    if (mark[p] === id) return 0;
    mark[p] = id;
    return E[p] * k;
  };
  const FL = [
    [104, 0],
    [120, 17],
    [143, 19],
    [146, 0],
  ];
  const pose = (q) => {
    const [Fx, Fy, dx, dy, ro, L] = q,
      z = ZF * L,
      l = Math.hypot(dx, dy, 1),
      X = G.unproj(Fx, Fy, z / l);
    return { x: X[0] - (dx * z) / l, y: X[1] - (dy * z) / l, d: [dx / l, dy / l, 1 / l] };
  };
  const score = (q, fine) => {
    id++;
    const P = pose(q),
      [, , , , ro, L, W] = q,
      d = P.d,
      at = (a, ux = 0, uy = 0, uz = 0) => G.proj(P.x + d[0] * a + ux, P.y + d[1] * a + uy, d[2] * a + uz);
    let S = 0;
    // axeln: spets, barrel, skaft
    let a = [d[1], -d[0], 0],
      l = Math.hypot(a[0], a[1]);
    if (l < 1e-3) {
      a = [1, 0, 0];
      l = 1;
    }
    a = a.map((v) => v / l);
    const b = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
    for (const [z0, z1, r] of [
      [0, 32, 1.1],
      [32, 80, 3.4],
      [80, 108, 2.2],
    ]) {
      const p = at(z0 * L),
        e = at(z1 * L),
        m = G.proj(P.x + d[0] * z0 * L + a[0] * r, P.y + d[1] * z0 * L + a[1] * r, d[2] * z0 * L + a[2] * r),
        R0 = Math.max(0.6, Math.hypot(m[0] - p[0], m[1] - p[1])),
        vx = e[0] - p[0],
        vy = e[1] - p[1],
        len = Math.hypot(vx, vy),
        nx = len > 0.1 ? -vy / len : 1,
        ny = len > 0.1 ? vx / len : 0,
        N = Math.ceil(len / st) + 1,
        K = Math.ceil(R0 / st);
      for (let i = 0; i <= N; i++)
        for (let k = -K; k <= K; k++) S += cell(p[0] + (vx * i) / N + (nx * R0 * k) / K, p[1] + (vy * i) / N + (ny * R0 * k) / K, 2.2);
    }
    // vingen: fyra blad
    for (let k = 0; k < 4; k++) {
      const c = Math.cos(ro + (k * Math.PI) / 2),
        e = Math.sin(ro + (k * Math.PI) / 2),
        u = [a[0] * c + b[0] * e, a[1] * c + b[1] * e, a[2] * c + b[2] * e],
        w0 = at(106 * L),
        w1 = at(146 * L),
        t = at(130 * L, u[0] * 19 * W, u[1] * 19 * W, u[2] * 19 * W),
        c0 = at(130 * L);
      const nA = Math.max(3, Math.ceil(Math.hypot(w1[0] - w0[0], w1[1] - w0[1]) / st)),
        nB = Math.max(3, Math.ceil(Math.hypot(t[0] - c0[0], t[1] - c0[1]) / st));
      for (let i = 0; i <= nA; i++) {
        const z = 106 + (40 * i) / nA,
          hw = z < 120 ? ((z - 104) / 16) * 17 : z < 143 ? 17 + ((z - 120) / 23) * 2 : (19 * (146 - z)) / 3,
          p = at(z * L),
          f = (hw / 19) * W;
        for (let j = 1; j <= nB; j++) {
          const g = (f * j) / nB;
          S += cell(p[0] + ((t[0] - c0[0]) * g) / W, p[1] + ((t[1] - c0[1]) * g) / W, 1);
        }
      }
    }
    const pr = (q[2] ** 2 + q[3] ** 2) / 0.05 + ((L - dim.L) / dim.sL) ** 2 + ((W - dim.W) / dim.sW) ** 2;
    return S - ((pr * box.n) / st / st) * 0.02;
  };
  const C = [];
  for (const [fx, fy] of box.c)
    for (const dx of [-0.3, -0.15, 0, 0.15, 0.3])
      for (const dy of [-0.3, -0.15, 0, 0.15, 0.3])
        for (const ro of [0, 0.4, 0.8, 1.2]) {
          const q = [fx, fy, dx, dy, ro, dim.L, dim.W];
          C.push([score(q), q]);
        }
  // startlägen där någon av silhuettens yttersta punkter är spetsen
  for (const e of box.ext)
    for (const [fx, fy] of box.c) {
      const T0 = G.unproj(e[0], e[1], 0),
        F0 = G.unproj(fx, fy, ZF * dim.L * 0.98),
        dx = (F0[0] - T0[0]) / (ZF * dim.L),
        dy = (F0[1] - T0[1]) / (ZF * dim.L);
      if (Math.hypot(dx, dy) > 0.75) continue;
      for (const ro of [0, 0.4, 0.8, 1.2]) {
        const q = [fx, fy, dx, dy, ro, dim.L, dim.W];
        C.push([score(q), q]);
      }
    }
  C.sort((a, b) => b[0] - a[0]);
  const top = [];
  for (const c of C) {
    if (top.length >= 9) break;
    if (
      top.every((t) => Math.hypot(t[1][2] - c[1][2], t[1][3] - c[1][3]) > 0.1 || Math.hypot(t[1][0] - c[1][0], t[1][1] - c[1][1]) > 8 * s)
    )
      top.push(c);
  }
  let best = null;
  const all = [];
  for (let [v, q] of top) {
    let step = [5 * s, 5 * s, 0.09, 0.09, 0.22, 0.05, 0.15];
    for (let it = 0; it < 7; it++) {
      let ch = true,
        g = 0;
      while (ch && g++ < 6) {
        ch = false;
        for (let i = 0; i < 7; i++)
          for (const e of [1, -1]) {
            const n = [...q];
            n[i] += step[i] * e;
            if (n[5] < 0.8 || n[5] > 1.2 || n[6] < 0.5 || n[6] > 1.35) continue;
            const z = score(n);
            if (z > v + 1e-6) {
              v = z;
              q = n;
              ch = true;
              break;
            }
          }
        for (const [i, j] of [
          [0, 2],
          [1, 3],
        ])
          for (const e of [1, -1])
            for (const u of [1, -1]) {
              const n = [...q];
              n[i] += step[i] * e;
              n[j] += step[j] * u;
              const z = score(n);
              if (z > v + 1e-6) {
                v = z;
                q = n;
                ch = true;
              }
            }
      }
      step = step.map((x) => x * 0.58);
    }
    const P = pose(q);
    all.push({ v, t: G.proj(P.x, P.y, 0) });
    if (!best || v > best.v) best = { v, q };
  }
  let pos = 0;
  for (let i = 0; i < E.length; i++) if (E[i] > 0) pos += E[i];
  const P = pose(best.q),
    tip = G.proj(P.x, P.y, 0),
    tail = G.proj(P.x + P.d[0] * 146 * best.q[5], P.y + P.d[1] * 146 * best.q[5], P.d[2] * 146 * best.q[5]);
  // finns en nästan lika bra tolkning med spetsen någon annanstans?
  let alt = 0;
  const vx = tail[0] - tip[0],
    vy = tail[1] - tip[1],
    vl = Math.hypot(vx, vy);
  for (const a of all) {
    const ex = a.t[0] - tip[0],
      ey = a.t[1] - tip[1],
      along = (ex * vx + ey * vy) / vl,
      pp = Math.abs(ex * vy - ey * vx) / vl;
    if (vl > 38 * s ? pp > 5 * s || Math.abs(along) > 30 * s : Math.hypot(ex, ey) > 5 * s) alt = Math.max(alt, a.v);
  }
  return { tip, tail, q: best.q, v: best.v, amb: alt / best.v, fit: best.v / Math.max(1, pos * 1.25) };
}

// --- Hitta pilspetsen ---
const MODEL = 110,
  NEEDLE = 14,
  TIPADJ = 0; // px, uppmätt systematiskt fel
// Söker den raka linje som täcker mest av pilen (spets-barrel-skaft) och går sedan till änden närmast tavlan
function locateDart(dm, M, w, h, G, occ, dim) {
  const { D, T, R: Rw } = dm,
    s = G.s,
    lab = new Uint8Array(w * h),
    st = new Int32Array(w * h),
    cs = [];
  for (let i = 0; i < w * h; i++)
    if (M[i] && !lab[i]) {
      let sp = 0,
        c = [];
      st[sp++] = i;
      lab[i] = 1;
      while (sp) {
        const p = st[--sp];
        c.push(p);
        for (let j = -2; j <= 2; j++)
          for (let k = -2; k <= 2; k++) {
            const q = p + j * w + k;
            if (q >= 0 && q < w * h && M[q] && !lab[q]) {
              lab[q] = 1;
              st[sp++] = q;
            }
          }
      }
      if (c.length > 4) cs.push(c);
    }
  if (!cs.length) return null;
  cs.sort((a, b) => b.length - a.length);
  const mid = (c) => {
    let x = 0,
      y = 0;
    for (const p of c) {
      x += p % w;
      y += (p / w) | 0;
    }
    return [x / c.length, y / c.length];
  };
  const [cx, cy] = mid(cs[0]),
    bc = G.unproj(cx, cy, 115).map((v) => Math.max(-1.3, Math.min(1.3, v / RMM))),
    E = G.out(bc[0], bc[1], 140),
    El = Math.hypot(...E),
    R = Math.max(95 * s, El * 1.15);
  const X = [],
    Y = [];
  for (const c of cs)
    for (const p of c) {
      const x = (p % w) - cx,
        y = ((p / w) | 0) - cy;
      if (x * x + y * y < R * R) {
        X.push(x);
        Y.push(y);
      }
    }
  const n = X.length,
    strong = El > MODEL * s,
    ea = Math.atan2(E[1], E[0]);
  let ux,
    uy,
    k = 0,
    m,
    conf = 1,
    pr,
    fit = null;
  const Q = Math.ceil(R) + 2,
    Wd = 2 * Q + 1;
  if (strong) {
    const occ = new Uint8Array(Wd * Wd);
    let best = { v: -1 };
    for (let a = ea - 0.75; a < ea + 0.75; a += 0.017) {
      const c = Math.cos(a),
        d = Math.sin(a),
        cnt = new Int16Array(Wd);
      occ.fill(0);
      for (let i = 0; i < n; i++) {
        const t = Math.round(X[i] * c + Y[i] * d) + Q,
          v = Math.round(-X[i] * d + Y[i] * c) + Q;
        for (let o = v - 1; o <= v + 1; o++) {
          const k = o * Wd + t;
          if (k >= 0 && k < occ.length && !occ[k]) {
            occ[k] = 1;
            cnt[o]++;
          }
        }
      }
      for (let o = 1; o < Wd - 1; o++) {
        const v = cnt[o] + 0.15 * (cnt[o - 1] + cnt[o + 1]) - Math.abs(a - ea) * 6 * s;
        if (v > best.v) best = { v, a, o: o - Q };
      }
    }
    ux = Math.cos(best.a);
    uy = Math.sin(best.a);
    m = best.o;
  } else {
    let near = [0, 0, 0];
    for (let i = 0; i < n; i++)
      if (X[i] ** 2 + Y[i] ** 2 < (45 * s) ** 2) {
        near[0] += X[i];
        near[1] += Y[i];
        near[2]++;
      }
    const all = mid(cs.slice(0, 3).flat());
    const ext = [];
    for (let a = 0; a < 16; a++) {
      const c = Math.cos((a * Math.PI) / 8),
        d = Math.sin((a * Math.PI) / 8);
      let b = -1e9,
        j = 0;
      for (let i = 0; i < n; i++) {
        const q = X[i] * c + Y[i] * d;
        if (q > b) {
          b = q;
          j = i;
        }
      }
      const e = [cx + X[j], cy + Y[j]];
      if (ext.every((o) => Math.hypot(o[0] - e[0], o[1] - e[1]) > 5 * s)) ext.push(e);
    }
    fit = fitDart(dm, M, occ, w, h, G, { n, ext, c: [[cx, cy], [cx + near[0] / near[2], cy + near[1] / near[2]], all] }, dim);
    let vx = fit.tail[0] - fit.tip[0],
      vy = fit.tail[1] - fit.tip[1],
      l = Math.hypot(vx, vy);
    conf = Math.max(0.1, Math.min(1, fit.fit * 1.6)) * (fit.amb > 0.93 ? 0.45 : fit.amb > 0.86 ? 0.7 : 1);
    if (l < NEEDLE * s) return { x: fit.tip[0], y: fit.tip[1], fx: fit.tail[0], fy: fit.tail[1], conf: conf * 0.9, area: n, fit };
    ux = vx / l;
    uy = vy / l;
    m = -(fit.tip[0] - cx) * uy + (fit.tip[1] - cy) * ux;
  }
  pr = X.map((x, i) => [x * ux + Y[i] * uy, -x * uy + Y[i] * ux]);
  // Täckning längs linjen
  const cover = () => {
    const c = new Uint8Array(Wd);
    for (const [t, v] of pr)
      if (Math.abs(v - k * t - m) < 1.8) {
        const i = Math.round(t) + Q;
        if (i >= 0 && i < Wd) c[i] = 1;
      }
    return c;
  };
  const mt = fit ? (fit.tip[0] - cx) * ux + (fit.tip[1] - cy) * uy : 0,
    mh = fit ? (fit.tail[0] - cx) * ux + (fit.tail[1] - cy) * uy : 0;
  // skugglikt eller skymt parti: kan vara pilens fortsättning, räknas inte som glapp
  const soft = (t) => {
    const v = k * t + m,
      x = Math.round(cx + ux * t - uy * v),
      y = Math.round(cy + uy * t + ux * v);
    if (x < 0 || y < 0 || x >= w || y >= h) return true;
    const p = y * w + x;
    return Rw[p] > T * 0.8 || (occ && occ[p]);
  };
  const ends0 = (z) => {
    const c = cover(),
      g = z * Math.max(5, 27 * s * Math.max(0.35, Math.min(1, El / (140 * s))));
    let i = Q,
      b = 0;
    while (b < Q && !c[Q + b] && !c[Q - b]) b++;
    i = c[Q + b] ? Q + b : Q - b;
    let lo = i,
      hi = i,
      gp = 0;
    for (let j = i - 1; j >= 0 && gp <= g && i - j < El * 1.3; j--) {
      if (c[j] && (c[j - 1] || c[j + 1])) {
        lo = j;
        gp = 0;
      } else gp += soft(j - Q) ? 0.2 : 1;
    }
    gp = 0;
    for (let j = i + 1; j < Wd && gp <= g; j++) {
      if (c[j]) {
        hi = j;
        gp = 0;
      } else gp += soft(j - Q) ? 0.2 : 1;
    }
    if (strong && hi - lo > El * 1.25) lo = hi - El * 1.25;
    return [lo - Q, hi - Q];
  };
  const ends = () => {
    if (fit) {
      // modellen säger ungefär var spetsen är
      const c = cover();
      let lo = null;
      for (let t = Math.floor(mt - 9 * s); t < mt + 9 * s; t++)
        if (c[t + Q] && (c[t + Q + 1] || c[t + Q - 1])) {
          lo = t;
          break;
        }
      return [lo === null ? mt : lo, mh];
    }
    const r = ends0(1);
    return r[1] - r[0] < El * 0.6 ? ends0(2) : r;
  };
  let [lo, hi] = ends();
  for (let it = 0; it < 3; it++) {
    // finjustera linjen efter pilens smala del
    const end = lo + (hi - lo) * (fit ? 0.5 : 0.62),
      B = new Map(),
      lim = it ? 3.2 * s : 4.5 * s;
    for (const [t, v] of pr)
      if (t >= lo - 1 && t <= end) {
        const e = v - k * t - m;
        if (Math.abs(e) < Math.max(2.2, lim)) {
          const i = Math.round(t / 2);
          B.has(i) ? B.get(i).push(v) : B.set(i, [v]);
        }
      }
    let c = 0,
      a = 0,
      b = 0,
      d = 0,
      e = 0;
    for (const [i, l] of B) {
      const t = i * 2,
        v = (Math.min(...l) + Math.max(...l)) / 2;
      c++;
      a += t;
      b += v;
      d += t * t;
      e += t * v;
    }
    if (c < 5) break;
    const K = (c * e - a * b) / (c * d - a * a || 1);
    if (Math.abs(K - k) > 0.25) break;
    k = K;
    m = (b - k * a) / c;
    [lo, hi] = ends();
  }
  const at = (t) => {
    const v = k * t + m;
    return [cx + ux * t - uy * v, cy + uy * t + ux * v];
  };
  // Var slutar spetsen? Mät hur täckande pilen är längs linjen: 1 = pil, 0 = bar tavla
  const near = Math.max(10, 24 * s * Math.min(1, El / (140 * s))),
    out = 14 * s,
    A = dm.a,
    Bc = dm.b,
    smp = (I, t, o) => {
      const [x, y] = at(t),
        X = x - uy * o,
        Y = y + ux * o,
        u = Math.floor(X),
        v = Math.floor(Y);
      if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) return [0, 0, 0];
      const p = X - u,
        q = Y - v,
        k = v * w + u;
      return I.map((c) => (c[k] * (1 - p) + c[k + 1] * p) * (1 - q) + (c[k + w] * (1 - p) + c[k + w + 1] * p) * q);
    };
  const md = (l) => {
      l.sort((x, y) => x - y);
      return l[l.length >> 1];
    },
    C = [[], [], []];
  for (let t = lo + 2; t < lo + near; t++) {
    let b = null,
      bd = T * 0.8;
    for (const o of [-0.7, 0, 0.7]) {
      const p = smp(Bc, t, o),
        q = smp(A, t, o),
        d = Math.max(...p.map((v, i) => Math.abs(v - q[i])));
      if (d > bd) {
        bd = d;
        b = p;
      }
    }
    if (b) b.forEach((v, i) => C[i].push(v));
  }
  let tip = lo + 0.5;
  if (C[0].length > 5) {
    const nc = C.map(md),
      pr = [];
    for (let t = lo - out; t <= lo + near; t += 0.5) {
      let n = 0,
        d = 0,
        qq = 0,
        dq = 0,
        eq = 0;
      for (const [o, z] of [
        [-0.9, 0.6],
        [0, 1],
        [0.9, 0.6],
      ]) {
        const p = smp(Bc, t, o),
          q = smp(A, t, o);
        for (let i = 0; i < 3; i++) {
          const e = p[i] - q[i],
            f = nc[i] - q[i];
          n += z * e * f;
          d += z * f * f;
          qq += z * q[i] * q[i];
          dq -= z * f * q[i];
          eq -= z * e * q[i];
        }
      }
      // räkna bort skugga (kontaktskuggan börjar precis vid spetsen)
      const lam = qq + 40 * T * T;
      n -= (dq * eq) / lam;
      d -= (dq * dq) / lam;
      d /= 2.2;
      n /= 2.2;
      const al = d > T * T * 0.3 ? Math.max(-0.3, Math.min(1.3, n / d)) : 0,
        wt = d > T * T * 0.3 ? Math.min(1, d / (T * T * 4)) : 0;
      pr.push([t, al, wt]);
    }
    const ins = pr.filter((p) => p[0] > lo + 3 && p[2] > 0.2).map((p) => p[1]);
    if (ins.length > 6) {
      const lv = Math.max(0.35, Math.min(1, md(ins)));
      let bs = 1e9,
        c = pr.reduce((s, p) => s + p[2] * Math.min(0.25, (p[1] / lv - 1) ** 2), 0);
      for (const [t, a, W] of pr) {
        if (c < bs - 1e-9) {
          bs = c;
          tip = t;
        }
        const r = a / lv;
        c += W * (Math.min(0.25, Math.max(0, r) ** 2) - Math.min(0.25, Math.min(0, r - 1) ** 2));
      }
      if (tip > lo + near * 0.6) tip = lo + 0.5;
    }
  }
  tip += TIPADJ;
  const nd = needle((t, o) => [smp(Bc, t, o), smp(A, t, o)], tip, El, s, T),
    [x, y] = nd ? [at(nd.t)[0] - uy * nd.o, at(nd.t)[1] + ux * nd.o] : at(tip),
    [fx, fy] = at(hi);
  if (strong && hi - lo < El * 0.6) conf *= 0.45;
  if (fit && Math.abs(tip - mt) > 9 * s) conf *= 0.6;
  return { x, y, fx, fy, conf, area: n, fit };
}

// Nålen är smal och kan vara mörk mot vitt fast pilkroppen är ljus mot svart. Följ den från pilkroppen
// in mot tavlan: en smal strimma som skiljer sig från den tomma tavlan mer än ytan på båda sidor.
function needle(smp, t0, El, s, T) {
  const far = Math.min(30 * s, El * 0.22) + 3,
    w = Math.max(2.5, 1.5 * s + 1),
    K = Math.max(NK, T),
    st = 0.5,
    O = Math.ceil(2 * (3 + 0.2 * far)),
    N = 2 * O + 1,
    top = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])),
    Z = [0, 0, 0],
    dif = (t, o) => {
      const [b, a] = smp(t, o);
      return { d: [b[0] - a[0], b[1] - a[1], b[2] - a[2]], a };
    };
  let S = new Float32Array(N).fill(-1e9),
    old = null,
    best = { v: 0 };
  const rows = [];
  for (let i = 0; i < N; i++) if (Math.abs(i - O) / 2 <= Math.max(2, 1.5 * s)) S[i] = -0.1 * Math.abs(i - O);
  for (let t = t0 + 2; t > t0 - far; t -= st) {
    const Q = new Float32Array(N).fill(-1e9),
      F = new Int8Array(N),
      V = new Float32Array(N),
      L = Array(N).fill(null),
      D = (o) => {
        const i = Math.round(o * 2) + O;
        return i >= 0 && i < N ? (L[i] ||= dif(t, o)) : dif(t, o);
      };
    for (let i = 0; i < N; i++) {
      const o = (i - O) / 2;
      if (Math.abs(o) > 3 + 0.2 * (t0 - t)) continue;
      let b = S[i],
        f = 0;
      for (const e of [-1, 1])
        if (S[i + e] - 0.12 > b) {
          b = S[i + e] - 0.12;
          f = e;
        }
      if (b < -1e8) continue;
      const c = D(o),
        l = D(o - w),
        r = D(o + w),
        // skarpa kanter i den tomma tavlan ändras lätt av minsta skakning
        gr = top(D(o - 1).a, D(o + 1).a) + (old && old[i] ? 2 * top(old[i].a, c.a) : 0);
      const val = Math.min(top(c.d, Z), top(c.d, l.d), top(c.d, r.d)) - 0.2 * gr;
      V[i] = val;
      Q[i] = b + st * (Math.max(0, Math.min(1, val / K)) - 0.55);
      F[i] = f;
      if (Q[i] > best.v) best = { v: Q[i], t, i, r: rows.length };
    }
    S = Q;
    old = L;
    rows.push({ t, F, V });
  }
  if (!(best.v > 0.8) || t0 - best.t <= 1) return null;
  // gå tillbaka längs vägen. Spetsen är där strimman tappat halva sin styrka.
  const P = [];
  for (let r = best.r, i = best.i; r >= 0; r--) {
    P.push([rows[r].t, (i - O) / 2, rows[r].V[i]]);
    i += rows[r].F[i];
  }
  const near = P.filter((p) => p[0] < best.t + Math.max(5, 4 * s)).map((p) => p[2]),
    lv = median(near) * 0.5;
  let j = 0;
  while (j < P.length - 1 && P[j][2] < lv) j++;
  const u = P[j];
  return t0 - u[0] > 0.5 ? { t: u[0] + 0.25, o: u[1] } : null;
}
const NK = 14;

// Avstånd i mm till närmaste gräns där poängen ändras
function edgeDist(x, y) {
  const r = Math.hypot(x, y) * RMM;
  let d = Math.min(...RINGS.map((q) => Math.abs(q - r)));
  if (r > RINGS[1] && r < RINGS[5]) {
    const a = ((Math.atan2(x, -y) * 180) / Math.PI + 369) % 18;
    d = Math.min(d, ((Math.min(a, 18 - a) * Math.PI) / 180) * r);
  }
  return d;
}

// --- Följer tavlan bild för bild ---
// Medelljus i rutor om 16x16 px. Bruset i enskilda pixlar försvinner men en pil eller hand syns tydligt.
// gx, gy: hur mycket rutan ändras om bilden flyttas en pixel i sidled eller höjdled.
const BS = 16;
function blocks(f, w, h) {
  const W = Math.floor((w - 1) / BS),
    H = Math.floor((h - 1) / BS),
    o = new Float32Array(W * H),
    gx = new Float32Array(W * H),
    gy = new Float32Array(W * H),
    l = (k) => f[k] + 2 * f[k + 1] + f[k + 2];
  for (let y = 0, n = 0; y < H; y++)
    for (let x = 0; x < W; x++, n++) {
      let s = 0,
        u = 0,
        v = 0;
      const p = (y * BS * w + x * BS) * 4;
      for (let j = 1; j < BS; j += 2) {
        const q = p + j * w * 4;
        for (let k = q + (1 + ((j >> 1) & 1)) * 4, e = q + BS * 4; k < e; k += 8) s += l(k);
        u += l(q + BS * 4) - l(q);
        v += l(p + BS * w * 4 + j * 4) - l(p + j * 4);
      }
      o[n] = s / 256;
      gx[n] = u / 32 / BS;
      gy[n] = v / 32 / BS;
    }
  return { v: o, gx, gy, W, H, x: 0, y: 0 };
}
function meanOf(L) {
  const o = { ...L[L.length - 1], v: new Float32Array(L[0].v.length) };
  for (const b of L) for (let i = 0; i < o.v.length; i++) o.v[i] += b.v[i] / L.length;
  return o;
}
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
// Hur många rutor har ändrats från A till B? Ljusändringar som gäller hela bilden eller hela rader (lampflimmer)
// räknas bort, och likaså att hela bilden darrat några pixlar.
function moved(A, B, T, k = 1) {
  const { W, H, gx, gy } = A,
    a = A.v,
    b = B.v,
    N = a.length,
    e = new Float32Array(N),
    E = new Float32Array(N),
    G = [];
  let ux = 0,
    uy = 0,
    med = 0;
  for (let it = 0; it < 3; it++) {
    const R = [];
    for (let y = 0; y < H; y++) {
      const r = [];
      for (let x = 0, i = y * W; x < W; x++, i++) if (a[i] > 14 && a[i] < 246) r.push((b[i] - ux * gx[i] - uy * gy[i]) / a[i]);
      R.push(r.length > W * 0.3 ? median(r) : 0);
    }
    const all = median(R.filter(Boolean)) || 1;
    for (let y = 0; y < H; y++) G[y] = R[y] && Math.abs(R[y] / all - 1) < 0.2 ? R[y] : all;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) e[i] = b[i] - Math.min(255, a[i] * G[y]);
    for (let i = 0; i < N; i++) E[i] = Math.abs(e[i] - ux * gx[i] - uy * gy[i]);
    med = median(E.slice());
    if (it === 2) break;
    // minsta kvadrat för darret, där rutor som ändrats av annat än darr väger lite
    let xx = 1,
      xy = 0,
      yy = 1,
      xe = 0,
      ye = 0;
    const c = Math.max(3, med * 4);
    for (let i = 0; i < N; i++) {
      const w = 1 / (1 + (E[i] / c) ** 2);
      xx += w * gx[i] * gx[i];
      xy += w * gx[i] * gy[i];
      yy += w * gy[i] * gy[i];
      xe += w * gx[i] * e[i];
      ye += w * gy[i] * e[i];
    }
    const d = xx * yy - xy * xy;
    ux = (xe * yy - ye * xy) / d;
    uy = (ye * xx - xe * xy) / d;
  }
  const far = Math.hypot(ux, uy),
    lim = Math.max(5, 7 * T.noise) * k,
    tol = 0.35 + 0.35 * Math.min(far, 5);
  let c = 0;
  for (let i = 0; i < N; i++) if (E[i] > lim + tol * (Math.abs(gx[i]) + Math.abs(gy[i]))) c++;
  return { c: far > 7 ? N : c, med, ux, uy };
}
class Tracker {
  constructor(G) {
    this.G = G;
    this.wait = false;
    this.reset();
  }
  reset() {
    this.occ = null;
    this.dim = { L: 1, W: 0.95, sL: 0.06, sW: 0.15 };
    this.pre = null;
    this.empty = this.ref = this.prev = null;
    this.still = 0;
    this.darts = 0;
    this.odd = 0;
    this.last = null;
    this.buf = [];
    this.blk = [];
    this.busy = []; // hur mycket som rört sig i de senaste bilderna
    this.tol = 3; // så många rutor får ändras utan att det räknas som rörelse
    this.noise = 1;
    this.level = 0;
    this.calm = 0;
    this.area = 0;
  }
  // En ny kamerabild. Mäter först när bilden är stilla, annars svarar den "move".
  feed(f, w, h) {
    const g = blocks(f, w, h),
      B = this.buf;
    let c = 0;
    if (this.prev) {
      // jämför med förra bilden och med den äldsta sparade, så att även långsam rörelse märks
      const a = moved(this.prev, g, this);
      c = a.c;
      g.x = this.prev.x + a.ux;
      g.y = this.prev.y + a.uy;
      if (B.length > 2) c = Math.max(c, moved(this.blk[0], g, this).c);
      this.noise += (Math.min(6, Math.max(0.3, a.med)) - this.noise) * 0.2;
      this.level = c;
    }
    const first = !this.prev;
    this.prev = g;
    if (first || c > this.tol) {
      this.still = 0;
      this.last = null;
      this.buf = [f];
      this.blk = [g];
      // Rör sig bilden lite grann hela tiden (brus, flimmer, vibration) är det bakgrund: vänj dig vid nivån
      if (first || c > g.v.length * 0.06) this.busy = [];
      else if (this.busy.push(c) >= 14) {
        const s = [...this.busy].sort((x, y) => x - y);
        this.tol = Math.max(this.tol, Math.min(g.v.length * 0.03, s[9] * 1.25 + 1));
        this.busy = [];
      }
      return { type: "move" };
    }
    B.push(f);
    this.blk.push(g);
    if (B.length > 5) {
      B.shift();
      this.blk.shift();
    }
    if (++this.still < 4) return { type: "move" };
    this.busy = [];
    this.tol = Math.max(3, this.tol * 0.995);
    if (!this.empty) {
      this.empty = this.ref = this.calmest();
      this.E = [w, h];
      return { type: "ready" };
    }
    if (this.last) {
      // spara batteri: räkna bara om när något faktiskt ändrats
      if (this.still % 4) return this.last;
      if (
        this.still % 60 &&
        this.last.type !== "blocked" &&
        this.last.w === this.wait &&
        moved(this.chk, meanOf(this.blk), this, 0.6).c < 2
      )
        return this.last.type === "cleared" || this.last.type === "dart" ? { type: "ready" } : this.last;
    }
    this.chk = meanOf(this.blk);
    this.last = this.check(this.calmest(), w, h);
    this.last.w = this.wait;
    return this.last;
  }
  // Medelbild av de senaste bilderna som ligger på samma ställe som den allra senaste
  calmest() {
    const L = this.blk,
      n = L[L.length - 1];
    return average(this.buf.filter((_, i) => Math.hypot(L[i].x - n.x, L[i].y - n.y) < 0.45));
  }
  // Mobilen har flyttats: G är det nya läget. Allt minne av tavlan och pilarna behålls.
  relocate(G) {
    this.pre = mul(G.H, this.G.Hi);
    this.prev = null;
    this.buf = [];
    this.blk = [];
    this.still = 0;
    this.last = null;
    this.odd = 0;
  }
  check(raw, w, h) {
    if (!this.E) this.E = [w, h];
    if (this.pre) {
      raw = rewarp(raw, w, h, this.pre, ...this.E);
      [w, h] = this.E;
    }
    const s2 = this.G.s ** 2,
      MIN = 110 * s2,
      MAX = 9000 * s2,
      idle = (t) => ({ type: t });
    const f = rectify(this.empty, raw, w, h),
      de = diffMap(this.empty, f, w, h),
      ce = clean(de.D, de.T, w, h);
    // Tom igen: nästan inget skiljer, eller så är alla pilarnas platser tomma även om ljuset ändrats lite på andra ställen
    let left = 1;
    if (this.ref !== this.empty && this.occ && ce.area < 450 * s2) {
      let n = 0,
        k = 0;
      for (let i = 0; i < w * h; i++) if (this.occ[i]) (n++, ce.M[i] && k++);
      left = n ? k / n : 1;
    }
    this.area = ce.area / s2;
    if (this.ref !== this.empty && (ce.area < (this.pre ? 300 : 100) * s2 || left < 0.12)) {
      this.ref = this.empty = f;
      this.darts = 0;
      this.odd = 0;
      return { type: "cleared" };
    }
    if (ce.area > w * h * 0.3) {
      if (++this.odd > 3) return idle("moved");
      return idle("blocked");
    }
    if (this.wait) {
      this.odd = 0;
      return idle("wait");
    }
    const same = this.ref === this.empty,
      dr = same ? de : diffMap(this.ref, f, w, h),
      cr = same ? ce : clean(dr.D, dr.T, w, h);
    this.area = cr.area / s2;
    if (cr.area < MIN) {
      this.odd = 0;
      // ljuset i rummet ändras sakta: låt jämförelsebilden följa med när inget har hänt
      if (cr.area > MIN * 0.2 || this.pre) this.calm = 0;
      else if (++this.calm > 2) {
        this.calm = 0;
        if (same) this.empty = f;
        this.ref = f;
      }
      return idle("ready");
    }
    if (cr.area > MAX) {
      if (++this.odd > 3) return idle("moved");
      return idle("blocked");
    }
    if (!same) {
      let back = 0;
      for (let i = 0; i < w * h; i++) if (cr.M[i] && !ce.M[i]) back++;
      if (back > cr.area * 0.6) return idle("pull");
    }
    const occ = same ? null : this.occ;
    const q = locateDart(dr, cr.M, w, h, this.G, occ, this.dim);
    if (!q) return idle("ready");
    this.occ = ce.M;
    let [bx, by] = this.G.toBoard(q.x, q.y);
    // riktning på tavlan bort från vingen, och inlärd justering längs pilen (mm)
    const l = Math.hypot(q.x - q.fx, q.y - q.fy) || 1,
      b2 = this.G.toBoard(q.x + ((q.x - q.fx) / l) * 3, q.y + ((q.y - q.fy) / l) * 3),
      m = Math.hypot(b2[0] - bx, b2[1] - by) || 1,
      ax = (b2[0] - bx) / m / RMM,
      ay = (b2[1] - by) / m / RMM,
      ad = this.adj || 0;
    bx += ax * ad;
    by += ay * ad;
    this.pair = { cur: f, ref: this.ref, w, h }; // bilden efter och före pilen, till närfoto och felrapport
    this.ref = f;
    this.darts++;
    this.odd = 0;
    return {
      type: "dart",
      x: bx,
      y: by,
      conf: Math.hypot(bx, by) > 1.35 ? Math.min(q.conf, 0.4) : q.conf,
      edge: edgeDist(bx, by) < 1.7 * Math.min(2, Math.cos((this.G.tilt * Math.PI) / 180) ** -0.6),
      ax,
      ay,
      img: [q.x, q.y, q.fx, q.fy],
      area: cr.area / s2,
    };
  }
}
// Rimliga alternativ i närheten av träffen, närmast först
function alternatives(x, y) {
  const out = [],
    me = scoreAt(x, y),
    key = (d) => d.n + "/" + d.m,
    seen = new Set([key(me)]);
  for (let r = 0.5; r <= 9 && out.length < 3; r += 0.5)
    for (let a = 0; a < 360; a += 15) {
      const t = (a * Math.PI) / 180,
        s = scoreAt(x + (r / RMM) * Math.cos(t), y + (r / RMM) * Math.sin(t));
      if (!seen.has(key(s))) {
        seen.add(key(s));
        out.push(s);
      }
    }
  return out.slice(0, 3);
}
