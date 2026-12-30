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
// Rött (+) och grönt (-) jämfört med omgivningen. Lampans färgton och kamerans vitbalans försvinner då,
// eftersom de påverkar hela trakten lika mycket, men de smala fälten på tavlan står kvar.
function colorMap(d, w, h) {
  const N = w * h,
    c = new Float32Array(N),
    W = w + 1,
    I = new Float64Array(W * (h + 1)),
    R = Math.max(6, Math.round(Math.max(w, h) * 0.03));
  for (let i = 0; i < N; i++) c[i] = Math.max(-0.4, Math.min(0.4, chroma(d, i * 4)));
  for (let y = 0; y < h; y++)
    for (let x = 0, s = 0; x < w; x++) {
      s += c[y * w + x];
      I[(y + 1) * W + x + 1] = I[y * W + x + 1] + s;
    }
  const o = new Float32Array(N);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R),
      y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R),
        x1 = Math.min(w, x + R + 1);
      o[y * w + x] = c[y * w + x] - (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
    }
  }
  return o;
}
function boardScore(C, w, h, H) {
  let s = 0,
    n = 0;
  const at = (r, a) => {
    const [x, y] = app(H, r * Math.sin(a), -r * Math.cos(a)),
      X = Math.round(x),
      Y = Math.round(y);
    if (X < 0 || Y < 0 || X >= w || Y >= h) return 0;
    return Math.max(-0.12, Math.min(0.12, C[Y * w + X])) / 0.12;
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
// Tavlor utan rött och grönt: hur ljus varje punkt är jämfört med trakten runt om
function lightMap(d, w, h) {
  const N = w * h,
    L = new Float32Array(N),
    W = w + 1,
    I = new Float64Array(W * (h + 1)),
    R = Math.round(Math.max(w, h) * 0.08);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0, s = 0; x < w; x++, i++) {
      s += L[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
      I[(y + 1) * W + x + 1] = I[y * W + x + 1] + s;
    }
  const o = new Float32Array(N);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R),
      y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R),
        x1 = Math.min(w, x + R + 1),
        m = (I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
      o[y * w + x] = Math.max(-1, Math.min(1.5, (L[y * w + x] - m) / (m + 25)));
    }
  }
  return o;
}
// Hur väl mönstret stämmer: varannan sektor ljus, och ringarna ljusare än de mörka fälten men mörkare än de ljusa
function lightScore(C, w, h, H) {
  let s = 0,
    q = 0;
  const at = (r, a) => {
      const [x, y] = app(H, (r / RMM) * Math.sin(a), (-r / RMM) * Math.cos(a)),
        X = Math.round(x),
        Y = Math.round(y);
      return X < 0 || Y < 0 || X >= w || Y >= h ? 0 : C[Y * w + X];
    },
    lim = (v) => Math.max(-1, Math.min(1, v));
  for (let i = 0; i < 20; i++)
    for (const o of [-6, 0, 6]) {
      const a = ((i * 18 + o) * Math.PI) / 180,
        sg = i % 2 ? 1 : -1,
        A = at(90, a),
        B = at(116, a),
        D = at(153, a);
      for (const v of [at(65, a), A, B, at(134, a), D]) s += sg * lim(v / 0.35);
      q -= sg * lim((at(103, a) - (A + B) / 2) / 0.2) + sg * lim((at(166, a) - D) / 0.2);
    }
  return s / 600 + q / 240;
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
// Färgade fläckar i bilden (sg 1 röda, -1 gröna): på en tavla är de dubbelfälten, trippelfälten och bullen
function colorBlobs(d, C, w, h, sg, thr) {
  const N = w * h,
    m = new Uint8Array(N),
    st = new Int32Array(N),
    out = [];
  for (let i = 0; i < N; i++) if (C[i] * sg > thr && Math.max(d[i * 4], d[i * 4 + 1]) > 28) m[i] = 1;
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
  return out.sort((p, q) => q.n - p.n).slice(0, 60);
}
// Ellipser som går genom många gröna fläckar som dessutom ligger längs med den
function blobEllipses(B, w, h, long = 1.6) {
  const res = [],
    S = Math.max(w, h) / 2,
    P = B.map((b) => [(b.x - w / 2) / S, (b.y - h / 2) / S]);
  if (P.length < 6) return res;
  // origo för ekvationen. Den går bara att lösa stabilt när origo ligger inuti ellipsen, och det gör fläckarnas mittpunkt alltid.
  let ox = 0,
    oy = 0;
  const at = (i) => [P[i][0] - ox, P[i][1] - oy];
  let seed = 7;
  const rnd = (n) => ((seed = (seed * 48271) % 2147483647), seed % n);
  const along = (q, i) => {
    const [x, y] = at(i),
      gx = 2 * q[0] * x + q[1] * y + q[3],
      gy = q[1] * x + 2 * q[2] * y + q[4];
    return Math.abs(B[i].ux * gx + B[i].uy * gy) < 0.5 * Math.hypot(gx, gy);
  };
  const inliers = (q) => {
    const I = [];
    for (let i = 0; i < P.length; i++) {
      const [x, y] = at(i),
        gx = 2 * q[0] * x + q[1] * y + q[3],
        gy = q[1] * x + 2 * q[2] * y + q[4],
        g = Math.hypot(gx, gy) || 1e-9,
        dist = Math.abs(q[0] * x * x + q[1] * x * y + q[2] * y * y + q[3] * x + q[4] * y - 1) / g;
      if (dist * S > Math.max(2.5, S * 0.012)) continue;
      // fältet ska ligga tangentiellt
      if (B[i].el > long && Math.abs(B[i].ux * gx + B[i].uy * gy) / g > 0.5) continue;
      I.push(i);
    }
    return I;
  };
  // dra fem fläckar av ungefär samma storlek i taget (listan är sorterad efter storlek)
  const span = 26;
  for (let t = 0; t < 7000; t++) {
    const s = new Set(),
      o = rnd(Math.max(1, P.length - span / 2)),
      m = Math.min(span, P.length - o);
    if (m < 5) continue;
    while (s.size < 5) s.add(o + rnd(m));
    const S5 = [...s];
    ox = S5.reduce((n, i) => n + P[i][0], 0) / 5;
    oy = S5.reduce((n, i) => n + P[i][1], 0) / 5;
    let q = fitConic(S5.map(at));
    if (!q || q.some((v) => !isFinite(v)) || !conicMap(q)) continue;
    if (S5.some((i) => B[i].el > long && !along(q, i))) continue;
    let I = inliers(q);
    if (I.length < 6) continue;
    const q2 = fitConic(I.map(at)),
      M = q2 && conicMap(q2);
    if (!M) continue;
    I = inliers(q2);
    if (I.length < 6) continue;
    M[2] += ox;
    M[5] += oy;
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
function ringEllipses(d, C, w, h) {
  const N = w * h,
    m = new Uint8Array(N),
    dil = new Uint8Array(N),
    seen = new Uint8Array(N),
    st = new Int32Array(N),
    R = Math.max(1, Math.round(Math.max(w, h) / 480)),
    min = Math.min(w, h) * 0.18,
    out = [];
  for (let i = 0; i < N; i++) {
    const k = i * 4;
    if (Math.max(d[k], d[k + 1], d[k + 2]) > 28 && (C[i] > 0.1 || C[i] < -0.055)) m[i] = 1;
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
// plain: leta efter ljusa och mörka fält i stället för rött och grönt
function findBoard(d, w, h, plain) {
  const cand = [],
    seen = [],
    C = (plain ? lightMap : colorMap)(d, w, h),
    score = plain ? lightScore : boardScore;
  // Prova en ellips som dubbelringens ytterkant, med och utan bullen som ledtråd till perspektivet
  const test = (Af, B, grid) => {
    let vs = [];
    if (grid) {
      for (const q of [0.12, 0.24]) for (let a = 0; a < 6.2; a += Math.PI / 5) vs.push([q * Math.cos(a), q * Math.sin(a)]);
    } else {
      // samma ellips en gång till?
      const z = 0.02 * Math.hypot(Af[0], Af[3]) + 0.5;
      if (seen.some((s) => s.every((q, i) => Math.abs(q - Af[i]) < z))) return;
      seen.push(Af);
      const Ai = inv3(Af);
      for (const b of B) {
        const [u, v] = app(Ai, b.x, b.y);
        if (Math.hypot(u, v) < 0.35 && b.el < 6) vs.push([u, v]);
      }
      vs = [[0, 0], ...vs.sort((a, b) => Math.hypot(...a) - Math.hypot(...b)).slice(0, 6)];
    }
    let best = null;
    for (const [vx, vy] of vs) {
      const v2 = vx * vx + vy * vy,
        G = 1 / Math.sqrt(1 - v2),
        k = v2 > 1e-9 ? (G - 1) / v2 : 0;
      const Bo = [1 + k * vx * vx, k * vx * vy, G * vx, k * vx * vy, 1 + k * vy * vy, G * vy, G * vx, G * vy, G],
        AB = mul(Af, Bo);
      for (let t = 0; t < 36; t += 1.5) {
        const r = (t * Math.PI) / 180,
          H = mul(AB, [Math.cos(r), -Math.sin(r), 0, Math.sin(r), Math.cos(r), 0, 0, 0, 1]),
          sc = score(C, w, h, H);
        if (!best || sc > best.sc) best = { sc, H };
      }
    }
    if (best) cand.push({ ...best, Af });
  };
  // de ljusa fälten utanför trippelringen, siffrorna och de ljusa fälten innanför ligger på var sin ellips
  if (plain)
    for (const thr of [0.3, 0.15]) {
      for (const M of blobEllipses(colorBlobs(d, C, w, h, 1, thr), w, h, 2.6))
        for (const k of [170 / 136, 170 / 197, 170 / 67]) {
          const A = [...M];
          for (const i of [0, 1, 3, 4]) A[i] *= k;
          if (Math.hypot(A[0], A[3]) < Math.max(w, h) * 1.2) test(A, []);
        }
      if (cand.some((c) => c.sc > 0.4)) break;
    }
  else
    for (const thr of [0.12, 0.07, 0.04]) {
      const G = colorBlobs(d, C, w, h, -1, thr),
        R = colorBlobs(d, C, w, h, 1, thr);
      for (const B of [G, R])
        for (const M of blobEllipses(B, w, h))
          for (const k of [170 / 166, 170 / 103]) {
            const A = [...M];
            for (const i of [0, 1, 3, 4]) A[i] *= k;
            if (Math.hypot(A[0], A[3]) < Math.max(w, h) * 1.2) test(A, [...G, ...R]);
          }
      if (cand.some((c) => c.sc > 0.45)) break;
    }
  // syns inte bullen: prova olika perspektiv för de mest lovande ellipserna
  if (!cand.some((c) => c.sc > 0.3)) for (const c of [...cand].sort((a, b) => b.sc - a.sc).slice(0, 10)) test(c.Af, null, true);
  let win = null;
  const climbAll = () => {
    cand.sort((a, b) => b.sc - a.sc);
    for (const c of cand.splice(0).slice(0, 4)) {
      if (c.sc < 0.08) break;
      const r = climb(C, w, h, c.H, c.sc, score);
      if (!win || r.score > win.score) win = r;
      if (win.score > 0.6) break;
    }
  };
  climbAll();
  if (!plain && (!win || win.score < 0.4)) {
    for (const { A, bull } of ringEllipses(d, C, w, h)) test(A, bull);
    climbAll();
  }
  return win && win.score > (plain ? 0.5 : 0.36) ? { pts: upright(win.pts), score: win.score } : null;
}
// Finjustera de fyra punkterna mot färgerna
function climb(C, w, h, H0, sc, score = boardScore) {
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
        const s = score(C, w, h, H);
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
// Välj vridningen där 20 hamnar närmast en viss riktning i bilden (standard: uppåt).
// Riktningen räknas om till tavlans plan först, för i en sned vy är vinklarna i bilden förvrängda.
function upright(P, dx = 0, dy = -1) {
  const H = homography(CAL, P),
    c = app(H, 0, 0),
    e = (0.02 * S0(P)) / Math.hypot(dx, dy),
    [x, y] = app(inv3(H), c[0] + dx * e, c[1] + dy * e);
  return turn36(P, Math.round((Math.atan2(x, -y) * 5) / Math.PI));
}
// Riktningen i bilden för "uppåt" i rummet, mätt vid punkten c.
// up: vektorn uppåt i kamerans system (x höger, y ner, z in i bilden) från mobilens lutningssensor
function upAt(up, c, w, h) {
  const f = 0.8 * Math.max(w, h),
    dx = up[0] - (up[2] * (c[0] - w / 2)) / f,
    dy = up[1] - (up[2] * (c[1] - h / 2)) / f;
  return Math.hypot(dx, dy) > 0.25 * Math.hypot(...up) ? [dx, dy] : null;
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
// Sifferstreck, egna ritningar: x 0-1 åt höger, y 0-1 nedåt
const STROKES = [
  [
    [
      [0.5, 0],
      [0.2, 0.08],
      [0.03, 0.3],
      [0, 0.5],
      [0.03, 0.7],
      [0.2, 0.92],
      [0.5, 1],
      [0.8, 0.92],
      [0.97, 0.7],
      [1, 0.5],
      [0.97, 0.3],
      [0.8, 0.08],
      [0.5, 0],
    ],
  ],
  [
    [
      [0, 0.2],
      [1, 0],
      [1, 1],
    ],
  ],
  [
    [
      [0, 0.22],
      [0.15, 0.06],
      [0.5, 0],
      [0.85, 0.07],
      [1, 0.27],
      [0.85, 0.5],
      [0.4, 0.76],
      [0, 1],
      [1, 1],
    ],
  ],
  [
    [
      [0, 0.1],
      [0.5, 0],
      [0.9, 0.1],
      [0.95, 0.3],
      [0.5, 0.47],
      [0.95, 0.6],
      [1, 0.8],
      [0.6, 1],
      [0.2, 0.98],
      [0, 0.85],
    ],
  ],
  [
    [
      [0.6, 0],
      [0, 0.67],
      [1, 0.67],
    ],
    [
      [0.72, 0.3],
      [0.72, 1],
    ],
  ],
  [
    [
      [0.95, 0],
      [0.12, 0],
      [0.05, 0.43],
      [0.5, 0.36],
      [0.92, 0.5],
      [1, 0.72],
      [0.8, 0.94],
      [0.4, 1],
      [0, 0.9],
    ],
  ],
  [
    [
      [0.8, 0],
      [0.35, 0.2],
      [0.06, 0.5],
      [0, 0.73],
      [0.2, 0.95],
      [0.5, 1],
      [0.85, 0.93],
      [1, 0.72],
      [0.82, 0.5],
      [0.5, 0.44],
      [0.12, 0.56],
    ],
  ],
  [
    [
      [0, 0],
      [1, 0],
      [0.35, 1],
    ],
  ],
  [
    [
      [0.5, 0],
      [0.12, 0.08],
      [0.08, 0.32],
      [0.5, 0.47],
      [0.95, 0.65],
      [0.95, 0.9],
      [0.5, 1],
      [0.05, 0.9],
      [0.05, 0.65],
      [0.5, 0.47],
      [0.92, 0.32],
      [0.88, 0.08],
      [0.5, 0],
    ],
  ],
  [
    [
      [0.2, 1],
      [0.65, 0.8],
      [0.94, 0.5],
      [1, 0.27],
      [0.8, 0.05],
      [0.5, 0],
      [0.15, 0.07],
      [0, 0.28],
      [0.18, 0.5],
      [0.5, 0.56],
      [0.88, 0.44],
    ],
  ],
];
const RC = 1.6,
  RW = 27,
  RH = 19,
  RM = 4; // mm per ruta, mallens storlek, förskjutning som provas
let RT = null;
function ringTemplates() {
  if (RT) return RT;
  return (RT = ORDER.map((n) => {
    const o = new Float32Array(RW * RH),
      D = String(n).split("").map(Number),
      wd = D.map((d) => (d === 1 ? 5 : 13.5)),
      W = wd.reduce((a, b) => a + b, 0) + 4 * (D.length - 1),
      h = 23,
      sg = 2.1;
    let x0 = -W / 2;
    D.forEach((d, q) => {
      for (const L of STROKES[d])
        for (let i = 1; i < L.length; i++) {
          const a = L[i - 1].map((v, k) => (k ? v * h - h / 2 : x0 + v * wd[q])),
            b = L[i].map((v, k) => (k ? v * h - h / 2 : x0 + v * wd[q])),
            l = Math.hypot(b[0] - a[0], b[1] - a[1]),
            N = Math.max(1, Math.round(l / 1));
          for (let t = 0; t < N; t++) {
            const X = a[0] + ((b[0] - a[0]) * (t + 0.5)) / N,
              Y = a[1] + ((b[1] - a[1]) * (t + 0.5)) / N;
            for (let y = 0; y < RH; y++)
              for (let x = 0; x < RW; x++) {
                const e = ((x - (RW - 1) / 2) * RC - X) ** 2 + ((y - (RH - 1) / 2) * RC - Y) ** 2;
                const v = Math.exp(-e / 2 / sg / sg);
                if (v > o[y * RW + x]) o[y * RW + x] = v;
              }
          }
        }
      x0 += wd[q] + 4;
    });
    return zero(o);
  }));
}
// Medelvärde 0 och längd 1, så att två rutor kan jämföras oavsett ljus
function zero(o) {
  let m = 0;
  for (const v of o) m += v / o.length;
  let s = 0;
  for (let i = 0; i < o.length; i++) {
    o[i] -= m;
    s += o[i] * o[i];
  }
  s = Math.sqrt(s) || 1;
  for (let i = 0; i < o.length; i++) o[i] /= s;
  return o;
}
// Läs siffrorna på ringen, även när de är böjda av ståltråd. Räta ut ringen till 20 rutor, plocka fram ljusa streck
// och se vilken av de tio möjliga vridningarna som passar bäst. På tavlor står 10 till 16 upp och ner sett inifrån.
function readRing(d, w, h, P) {
  const H = homography(CAL, P),
    W = RW + 2 * RM,
    Hh = RH + 2 * RM + 6,
    T = ringTemplates(); // några rutor extra inåt och utåt
  const px = (x, y) => {
    const u = Math.floor(x),
      v = Math.floor(y);
    if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) return NaN;
    const a = x - u,
      b = y - v,
      k = (v * w + u) * 4,
      g = (k) => Math.max(d[k], d[k + 1], d[k + 2]);
    return (g(k) * (1 - a) + g(k + 4) * a) * (1 - b) + (g(k + w * 4) * (1 - a) + g(k + w * 4 + 4) * a) * b;
  };
  // varje plats: rutnät med mitten på r = 200 mm, "uppåt" = utåt
  const R0 = [];
  for (let i = 0; i < 20; i++) {
    const a = (i * 18) / 57.29578,
      c = Math.cos(a),
      s = Math.sin(a),
      o = new Float32Array(W * Hh);
    let bad = 0;
    for (let y = 0; y < Hh; y++)
      for (let x = 0; x < W; x++) {
        let v = 0;
        const X = (x - (W - 1) / 2) * RC,
          Y = (y - (Hh - 1) / 2) * RC;
        for (const [e, f] of [
          [-0.4, -0.4],
          [0.4, -0.4],
          [-0.4, 0.4],
          [0.4, 0.4],
        ]) {
          const q = app(H, (200 * s + (X + e) * c - (Y + f) * s) / RMM, (-200 * c + (X + e) * s + (Y + f) * c) / RMM);
          v += px(q[0], q[1]) / 4;
        }
        if (isNaN(v)) {
          bad++;
          v = -1;
        }
        o[y * W + x] = v;
      }
    R0.push(bad > W * Hh * 0.25 ? null : o);
  }
  // ljusa smala streck: skillnad mot omgivningen, i förhållande till lokal styrka
  const S = R0.map((o) => {
    if (!o) return null;
    const q = new Float32Array(o.length),
      B = 4;
    for (let y = 0; y < Hh; y++)
      for (let x = 0; x < W; x++) {
        if (o[y * W + x] < 0) continue;
        let s = 0,
          n = 0;
        for (let j = Math.max(0, y - B); j <= Math.min(Hh - 1, y + B); j++)
          for (let i = Math.max(0, x - B); i <= Math.min(W - 1, x + B); i++)
            if (o[j * W + i] >= 0) {
              s += o[j * W + i];
              n++;
            }
        q[y * W + x] = Math.max(0, o[y * W + x] - s / n);
      }
    const z = [...q].sort((a, b) => a - b)[Math.floor(q.length * 0.93)] + 4;
    for (let i = 0; i < q.length; i++) q[i] = Math.min(1, q[i] / z);
    return q;
  });
  if (S.filter(Boolean).length < 8) return null;
  // själva trådringen finns överallt: dra bort det som är gemensamt
  const mean = new Float32Array(W * Hh),
    G = S.filter(Boolean);
  for (let i = 0; i < mean.length; i++) mean[i] = [...G.map((s) => s[i])].sort((a, b) => a - b)[G.length >> 1];
  for (const s of G) for (let i = 0; i < s.length; i++) s[i] = Math.max(0, s[i] - mean[i]);
  const memo = new Map();
  const match = (i, j, flip) => {
    if (!S[i]) return null;
    const id = i * 100 + j * 2 + (flip ? 1 : 0);
    if (memo.has(id)) return memo.get(id);
    const s = S[i],
      t = T[j];
    let best = 0;
    for (let oy = 0; oy <= 2 * RM + 6; oy++)
      for (let ox = 0; ox <= 2 * RM; ox++) {
        let a = 0,
          b = 0,
          c = 0;
        for (let y = 0; y < RH; y++)
          for (let x = 0, k = (y + oy) * W + ox; x < RW; x++, k++) {
            const v = s[k];
            a += v;
            b += v * v;
            c += v * (flip ? t[t.length - 1 - y * RW - x] : t[y * RW + x]);
          }
        const sd = Math.sqrt(b - (a * a) / t.length);
        const r = sd > 0.8 ? c / sd : 0;
        if (r > best) best = r;
      }
    memo.set(id, best);
    return best;
  };
  // hur mycket bättre passar just den siffran än de andra på samma plats, åt båda hållen?
  const base = S.map((o, i) => {
    if (!o) return null;
    const L = [];
    for (let j = 0; j < 20; j++) L.push(match(i, j, false), match(i, j, true));
    const m = L.reduce((a, b) => a + b, 0) / 40,
      sd = Math.sqrt(L.reduce((a, b) => a + (b - m) ** 2, 0) / 40);
    return [m, Math.max(0.035, sd)];
  });
  const res = [];
  for (let k = 0; k < 10; k++) {
    let top = -9,
      tc = 0;
    for (let conv = 0; conv < 3; conv++) {
      let a = 0,
        n = 0;
      for (let j = 0; j < 20; j++) {
        const i = (j + 2 * k) % 20;
        if (!S[i]) continue;
        const flip = conv === 0 ? j > 5 && j < 14 : conv === 1 ? j > 4 && j < 16 : false;
        a += Math.max(-1.5, Math.min(3, (match(i, j, flip) - base[i][0]) / base[i][1]));
        n++;
      }
      const v = n > 7 ? (a / n) * Math.sqrt(n / 20) - (conv ? 0.12 : 0) : -9;
      if (v > top) {
        top = v;
        tc = conv;
      }
    }
    res.push([top, k, tc]);
  }
  res.sort((a, b) => b[0] - a[0]);
  return { k: res[0][1], score: res[0][0], margin: res[0][0] - res[1][0], conv: res[0][2] };
}
const S0 = (P) => Math.hypot(P[0][0] - P[2][0], P[0][1] - P[2][1]) / 2;

const FW = 22, // hur långt bort trådarna räknas (mm)
  FL = 3; // hur försiktigt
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
  // Tvärtom: var i bilden en punkt på tavlan syns
  const toImage = (x, y) => {
    const p = app(H, x, y),
      a = p[0] - cx,
      b = p[1] - cy;
    let q = 1;
    for (let i = 0; i < 4; i++) q = 1 + kk * ((a / q) ** 2 + (b / q) ** 2);
    return [cx + a / q, cy + b / q];
  };
  // Som toBoard, men rättad efter var trådarna närmast punkten verkligen går i bilden
  const fine = (x, y) => {
    if (!lens?.field?.length) return toBoard(x, y);
    const X = x / lens.k + lens.x0,
      Y = y / lens.k + lens.y0,
      S = (FW * s) / lens.k;
    let a = 0,
      b = 0,
      c = 0,
      e = 0,
      g = 0;
    for (const [u, v, nx, ny, d] of lens.field) {
      const z = ((u - X) ** 2 + (v - Y) ** 2) / S / S;
      if (z > 9) continue;
      const w = Math.exp(-z / 2);
      a += w * nx * nx;
      b += w * nx * ny;
      c += w * ny * ny;
      e += w * nx * d;
      g += w * ny * d;
    }
    a += FL;
    c += FL;
    const D = a * c - b * b;
    return toBoard(x - ((e * c - g * b) / D) * lens.k, y - ((g * a - e * b) / D) * lens.k);
  };
  return {
    H,
    Hi,
    s,
    out,
    proj,
    unproj,
    toBoard,
    toImage,
    fine,
    tilt: (Math.acos(Math.min(1, Math.abs(n[0] * t[0] + n[1] * t[1] + n[2] * t[2]) / l / Math.hypot(...t))) * 180) / Math.PI,
  };
}

// Hur långt tavlan plus pilarna som sticker ut mot kameran når i bilden: [x0, y0, x1, y1]
function reach(Hm, G, m, long) {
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
      e = G.out(c, s, long);
    add(q[0] + e[0], q[1] + e[1]);
  }
  return [x0 - m, y0 - m, x1 + m, y1 + m];
}
// Vilken del av kamerabilden som behövs
// dens: hur många riktiga bildpunkter kameran har per bildpunkt i W och H
function cropFor(P, lens, W, H, max, same, dens = 1) {
  const Hm = homography(CAL, P);
  let [x0, y0, x1, y1] = reach(Hm, makeGeom(Hm, W, H, W / 2, H / 2), S0(P) * 0.06, 165);
  x0 = Math.max(0, Math.floor(x0));
  y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(W, Math.ceil(x1));
  y1 = Math.min(H, Math.ceil(y1));
  // same: behåll exakt samma utsnitt som förut
  if (same) ((x0 = same.x0), (y0 = same.y0), (x1 = x0 + same.cw), (y1 = y0 + same.ch));
  const k = same?.k || Math.min(dens, max / Math.max(x1 - x0, y1 - y0)),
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
    G: makeGeom(
      mul([k, 0, -x0 * k, 0, k, -y0 * k, 0, 0, 1], Hm),
      W * k,
      H * k,
      (W / 2 - x0) * k,
      (H / 2 - y0) * k,
      lens && { ...lens, k, x0, y0 },
    ),
  };
}

// --- Finjustera inriktningen mot trådarna ---
// Letar upp färggränserna längs ringar och ekrar och anpassar tavla + linsfel med minsta kvadrat
// opt: linsens mitt och skala när bilden är ett utsnitt ur kamerabilden
function calibrate(frames, w, h, P, opt = {}) {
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
  const cx = opt.cx ?? w / 2,
    cy = opt.cy ?? h / 2,
    L = opt.L ?? 0.78 * Math.max(w, h),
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
    rest = [],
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
      const pr = opt.flat ? 1e9 : (sg / 0.03) ** 2;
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
      // vad som skiljer sedan den här justeringen gjorts
      const Hn = homography(CAL, pts(v));
      rest = rows.map(([x, y, ux, uy, d, p, gr, sm]) => {
        const q = proj(Hn, v[8], x, y);
        return [q[0], q[1], ux, uy, d - (q[0] - p[0]) * ux - (q[1] - p[1]) * uy - dl[gr + 9] * sm];
      });
    }
  // Jämför där punkterna syns i bilden, med linsfelet inräknat: långt från bildens mitt skiljer det mycket
  const Q = pts(v),
    Hq = homography(CAL, Q),
    seen = CAL.map(([x, y]) => proj(Hq, v[8], x, y)),
    mv = Math.max(...seen.map((p, i) => Math.hypot(p[0] - P[i][0], p[1] - P[i][1])));
  if (mv > S0(P) * 0.12 || used < 150) return null;
  // orimligt linsfel: passa in en gång till och räkna med en rak lins
  if (Math.abs(v[8]) > 0.2) return opt.flat ? null : calibrate(frames, w, h, P, { ...opt, flat: true });
  // Det som är kvar när hela tavlan passats in: böjda trådar och lins som inte är perfekt. Sparas som små pilar
  // [x, y, riktning x, y, avvikelse] i bildpunkter, så att varje träff kan rättas efter trådarna närmast.
  const field = rest.filter((q) => Math.abs(q[4]) < Math.max(3 * rms, 1.2));
  // seen: punkterna där de syns i bilden, linsfelet inräknat
  return { pts: Q, seen, lens: { k1: v[8], L, field }, used, rms, mm: rms / s };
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
  // Först grovt i en förminskad bild, så att även en rejäl knuff hittas
  const Z = 4,
    zw = (w / Z) | 0,
    zh = (h / Z) | 0,
    small = (I) => {
      const o = new Float32Array(zw * zh);
      for (let y = 0; y < zh; y++)
        for (let x = 0; x < zw; x++) {
          let s = 0;
          for (let j = 0; j < Z; j += 2) for (let i = 0; i < Z; i += 2) s += I[((y * Z + j) * w + x * Z + i) * 4 + 1];
          o[y * zw + x] = s / 4;
        }
      return o;
    },
    a4 = small(A),
    b4 = small(B),
    M4 = 14;
  let best = 1e12,
    dx = 0,
    dy = 0;
  for (let v = -M4; v <= M4; v++)
    for (let u = -M4; u <= M4; u++) {
      let s = 0;
      for (let y = M4; y < zh - M4 && s < best; y += 2)
        for (let x = M4 + (y & 1); x < zw - M4; x += 2) s += Math.min(36, Math.abs(b4[(y + v) * zw + x + u] - a4[y * zw + x] * g[1]));
      // står det lika bra till utan förskjutning är det ingen förskjutning
      if (!u && !v) s *= 0.97;
      if (s < best) {
        best = s;
        dx = u * Z;
        dy = v * Z;
      }
    }
  best = 1e12;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : B[(y * w + x) * 4 + 1]);
  for (const [st, R] of [
    [2, 4],
    [1, 1],
  ]) {
    const X = dx,
      Y = dy;
    for (let v = -R; v <= R; v += st)
      for (let u = -R; u <= R; u += st) {
        let s = 0;
        for (let y = 14; y < h - 14; y += 9)
          for (let x = 14; x < w - 14; x += 9) {
            const b = at(x + X + u, y + Y + v),
              e = b < 0 ? 20 : Math.abs(b - A[(y * w + x) * 4 + 1] * g[1]);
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
      // utanför kamerabilden finns inget att jämföra med
      const out = U < -0.5 || V < -0.5 || U > w - 0.5 || V > h - 0.5;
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
      if (!out && B[k + 3] && B[k + 7] && B[k + D + 3] && B[k + D + 7]) o[i + 3] = 255;
      else {
        o[i] = A[i];
        o[i + 1] = A[i + 1];
        o[i + 2] = A[i + 2];
      }
    }
  } // utanför bild: räknas inte
  // Kameran ställer om exponering och vitbalans hela tiden, och det ändrar mörkt och ljust olika mycket.
  // Lär in ljuskurvan per färg från alla jämna ytor (medianen, så att pilar och händer inte stör) och räkna om bilden.
  const smoothAt = (i) => Math.abs(A[i + 4] - A[i - 4]) + Math.abs(A[i + w * 4] - A[i - w * 4]) < 22;
  for (let c = 0; c < 3; c++) {
    const J = new Uint16Array(64 * 256),
      cnt = new Uint32Array(64);
    for (let y = 2; y < h - 2; y += 2)
      for (let x = 2 + ((y >> 1) & 1); x < w - 2; x += 3) {
        const i = (y * w + x) * 4 + c;
        if (!o[i | 3] || !smoothAt(i)) continue;
        const q = o[i] >> 2;
        if (J[q * 256 + A[i]] < 65535) J[q * 256 + A[i]]++;
        cnt[q]++;
      }
    const tot = cnt.reduce((p, n) => p + n, 0),
      K = []; // [ljus i nya bilden, ljus i den tomma, antal punkter]
    for (let q = 0; q < 64; q++) {
      if (cnt[q] < Math.max(60, tot * 0.0015)) continue;
      let s = 0,
        k = 0;
      while ((s += J[q * 256 + k]) < cnt[q] / 2) k++;
      const x = q * 4 + 1.5;
      if (Math.abs(k - x) < 45) K.push([x, k, cnt[q]]);
    }
    if (K.length < 4) continue;
    // ljusare ska aldrig bli mörkare: slå ihop grannar som ligger i fel ordning, efter vikt
    const P = [];
    for (const [, k, n] of K) {
      P.push({ k, n, m: 1 });
      while (P.length > 1 && P[P.length - 2].k > P[P.length - 1].k) {
        const z = P.pop(),
          y = P[P.length - 1];
        y.k = (y.k * y.n + z.k * z.n) / (y.n + z.n);
        y.n += z.n;
        y.m += z.m;
      }
    }
    const Y = P.flatMap((p) => Array(p.m).fill(p.k)),
      N = K.reduce((s, p) => s + p[2], 0);
    // stämmer det redan med vanlig ljusjustering? Rör det då inte.
    if (K.reduce((s, p, i) => s + p[2] * Math.abs(Y[i] - p[0]), 0) / N < 2.2) continue;
    // mjuk kurva: avvikelsen vägs ihop över närliggande toner så att små nyanser finns kvar
    const L = new Uint8ClampedArray(256);
    for (let q = 0; q < 256; q++) {
      let s = 0,
        n = 0;
      for (let i = 0; i < K.length; i++) {
        const e = Math.sqrt(K[i][2]) / (1 + ((q - K[i][0]) / 9) ** 4);
        s += e * (Y[i] - K[i][0]);
        n += e;
      }
      L[q] = q + s / n + 0.5;
    }
    // använd kurvan bara om bilderna verkligen blir mer lika av den
    let e0 = 0,
      e1 = 0;
    for (let i = c; i < o.length; i += 4 * 31)
      if (o[i | 3]) {
        e0 += Math.min(24, Math.abs(o[i] - A[i]));
        e1 += Math.min(24, Math.abs(L[o[i]] - A[i]));
      }
    if (e1 > e0 * 0.82) continue;
    for (let i = c; i < o.length; i += 4) if (o[i | 3]) o[i] = L[o[i]];
  }
  evenLight(A, o, w, h);
  o.shift_ = shift;
  o.pose_ = p;
  return o;
}
// Mobiler ljusar upp delar av bilden olika mycket, och en skugga faller aldrig jämnt. Mät hur mycket ljuset ändrats
// i 6 x 6 rutor och lägg en mjuk yta genom dem. Rutor med en pil eller hand i avviker från ytan och får ingen vikt.
function evenLight(A, o, w, h) {
  const m = 6,
    B = 8;
  for (let c = 0; c < 3; c++) {
    const Q = []; // [ytans sex termer, ljusfaktor]
    const terms = (x, y) => [1, x, y, x * x, x * y, y * y];
    for (let ty = 0; ty < m; ty++)
      for (let tx = 0; tx < m; tx++) {
        const R = [];
        for (let y = Math.floor((ty * h) / m) + 2; y < Math.floor(((ty + 1) * h) / m) - 2; y += 4)
          for (let x = Math.floor((tx * w) / m) + 2; x < Math.floor(((tx + 1) * w) / m) - 2; x += 4) {
            const i = (y * w + x) * 4 + c;
            if (!o[i | 3] || Math.abs(A[i + 4] - A[i - 4]) + Math.abs(A[i + w * 4] - A[i - w * 4]) > 20) continue;
            if (A[i] > 24 && A[i] < 236 && o[i] < 246) R.push((o[i] + 4) / (A[i] + 4));
          }
        if (R.length > 40) Q.push([terms(((tx + 0.5) / m) * 2 - 1, ((ty + 0.5) / m) * 2 - 1), median(R), 1]);
      }
    if (Q.length < 14) continue;
    let k = null;
    for (let it = 0; it < 6; it++) {
      const M = Array.from({ length: 6 }, () => Array(6).fill(0)),
        b = Array(6).fill(0);
      for (const [t, r, z] of Q)
        for (let i = 0; i < 6; i++) {
          b[i] += z * t[i] * r;
          for (let j = 0; j < 6; j++) M[i][j] += z * t[i] * t[j];
        }
      for (let i = 1; i < 6; i++) M[i][i] += 0.02;
      k = solve(M, b);
      if (!k) break;
      for (const q of Q) q[2] = 1 / (1 + ((q[1] - q[0].reduce((s, t, i) => s + t * k[i], 0)) / 0.03) ** 2) ** 2;
    }
    if (!k) continue;
    const at = (x, y) =>
      Math.max(
        0.55,
        Math.min(
          1.8,
          terms((x / w) * 2 - 1, (y / h) * 2 - 1).reduce((s, t, i) => s + t * k[i], 0),
        ),
      );
    // liten skillnad, eller blir bilderna inte mer lika av det: låt bli
    let far = 0,
      e0 = 0,
      e1 = 0,
      n0 = 0,
      n1 = 0;
    for (let y = 5; y < h; y += 11)
      for (let x = 5; x < w; x += 11) {
        const i = (y * w + x) * 4 + c;
        if (!o[i | 3]) continue;
        const r = at(x, y),
          a = Math.abs(o[i] - A[i]),
          b = Math.abs(Math.min(255, o[i] / r) - A[i]);
        far = Math.max(far, Math.abs(r - 1));
        e0 += Math.min(24, a);
        e1 += Math.min(24, b);
        n0 += a > 12;
        n1 += b > 12;
      }
    if (far < 0.05 || e1 > e0 * 0.85 || n1 > n0) continue;
    for (let y = 0; y < h; y += B)
      for (let x = 0; x < w; x += B) {
        const r = 1 / at(x + B / 2, y + B / 2);
        for (let j = y; j < Math.min(h, y + B); j++)
          for (let i = x, q = (j * w + x) * 4 + c; i < Math.min(w, x + B); i++, q += 4)
            if (o[q | 3] && (o[q] < 252 || r > 1)) o[q] = o[q] * r + 0.5;
      }
  }
}
// Bilden B flyttad som i rectify men med sitt eget ljus kvar. Det som ligger utanför bilden tas från f.
function asIs(B, f, w, h) {
  const p = f.pose_,
    o = new Uint8ClampedArray(f),
    S = Math.max(w, h) / 2;
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      if (!f[i + 3]) continue;
      const X = (x - w / 2) / S,
        Y = (y - h / 2) / S,
        U = Math.max(0, Math.min(w - 1.001, x + p[0] + p[1] * X + p[2] * Y)),
        V = Math.max(0, Math.min(h - 1.001, y + p[3] + p[4] * X + p[5] * Y)),
        u = U | 0,
        t = V | 0,
        a = U - u,
        c = V - t,
        k = (t * w + u) * 4,
        D = w * 4;
      for (let q = 0; q < 3; q++)
        o[i + q] = (B[k + q] * (1 - a) + B[k + 4 + q] * a) * (1 - c) + (B[k + D + q] * (1 - a) + B[k + D + 4 + q] * a) * c + 0.5;
    }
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
// 1 = rött fält, 2 = grönt fält, 0 = något annat
const redGreen = (r, g, b) => (r > 60 && r > 1.6 * g && r > 1.5 * b ? 1 : g > 45 && g > 1.25 * r && g > 1.1 * b ? 2 : 0);
// Kamerans vitbalans driver ibland, och då ändras allt rött och grönt lika mycket. Räkna ut hur mycket (medianen).
function colorShift(a, b, w, h) {
  const out = [null, null, null];
  let any = false;
  const L = [0, 1, 2].map(() => [[], [], []]);
  for (let y = 5; y < h - 5; y += 2)
    for (let x = 5 + (y % 4), i = y * w + x; x < w - 5; x += 3, i += 3) {
      const k = redGreen(a[0][i], a[1][i], a[2][i]);
      if (!k || !b[0][i]) continue;
      for (let c = 0; c < 3; c++) L[k][c].push(b[c][i] - a[c][i]);
    }
  for (const k of [1, 2])
    if (L[k][0].length > 60) {
      out[k] = L[k].map((q) => median(q));
      if (out[k].some((q) => Math.abs(q) > 1.5)) any = true;
    }
  return any ? out : null;
}
function diffMap(A, B, w, h) {
  // hur mycket B skiljer sig från A (båda redan i samma läge)
  const a = soft(A, w, h),
    b = soft(B, w, h),
    D = new Uint8Array(w * h),
    Rw = new Uint8Array(w * h),
    hist = new Int32Array(256),
    [a0, a1, a2] = a,
    [b0, b1, b2] = b,
    tint = colorShift(a, b, w, h);
  for (let y = 4; y < h - 4; y++)
    for (let x = 4, i = y * w + 4; x < w - 4; x++, i++) {
      if (!B[i * 4 + 3] || !B[i * 4 - 9] || !B[i * 4 + 15]) continue;
      const z = tint && tint[redGreen(a0[i], a1[i], a2[i])],
        e0 = b0[i] - a0[i] - (z ? z[0] : 0),
        e1 = b1[i] - a1[i] - (z ? z[1] : 0),
        e2 = b2[i] - a2[i] - (z ? z[2] : 0);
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
// M: ändrade punkter, area: antal, core: antal i partier som är minst ett par millimeter tjocka.
// Kanter som ser lite annorlunda ut i nytt ljus blir tunna streck och syns bara i area. C: de tjocka partierna.
function clean(D, T, w, h, s = 1.5) {
  const M = new Uint8Array(w * h);
  let area = 0,
    core = 0;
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
  const C = new Uint8Array(w * h),
    q = Math.max(6, Math.round(8 * s)),
    W = Math.ceil(w / q),
    B = new Uint16Array(W * Math.ceil(h / q)),
    R = s > 2.4 ? 3 : s > 1.1 ? 2 : 1,
    need = Math.ceil((2 * R + 1) ** 2 * 0.84);
  for (let y = 6; y < h - 6; y++)
    for (let x = 6; x < w - 6; x++) {
      const p = y * w + x;
      if (!M[p]) continue;
      let c = 0;
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) c += M[p + j * w + i];
      if (c >= need) {
        core++;
        C[p] = 1;
        B[((y / q) | 0) * W + ((x / q) | 0)]++;
      }
    }
  // full: antal rutor om 8 mm som är i stort sett helt fyllda. En hand ger många, ljusändringar inga.
  let full = 0;
  for (const n of B) if (n > q * q * 0.6) full++;
  return { M, C, area, core, full, B, W, q };
}
// Skärpan i vissa mobilkameror ger trådarna färgfransar som skiftar när bilden rör sig en bråkdel av en bildpunkt.
// Fransarna ändrar färgen men knappt ljuset, och en ljusfläck är svag rakt igenom. En pil har alltid något parti som är
// tydligt mörkare eller ljusare än tavlan. Ta bort små klumpar utan sådana partier.
function real(d, c, A, w, h, s) {
  const { M, C } = c,
    [a0, a1, a2] = d.a,
    [b0, b1, b2] = d.b,
    seen = new Uint8Array(w * h),
    hist = new Int32Array(256);
  if (c.area < 20) return c;
  for (let i = 0; i < w * h; i += 7) hist[((A[i * 4] * 3 + A[i * 4 + 1] * 6 + A[i * 4 + 2]) / 10) | 0]++;
  const pct = (q) => {
      let n = (w * h * q) / 7,
        k = 0;
      while (k < 255 && (n -= hist[k]) > 0) k++;
      return k;
    },
    lim = Math.max(12, 0.13 * (pct(0.85) - pct(0.12)));
  let area = 0,
    core = 0;
  for (let i = 0; i < w * h; i++) {
    if (!M[i] || seen[i]) continue;
    const G = [i];
    seen[i] = 1;
    let q = 0,
      n = 0;
    while (q < G.length) {
      const p = G[q++];
      for (let j = -2; j <= 2; j++)
        for (let k = -2; k <= 2; k++) {
          const t = p + j * w + k;
          if (t >= 0 && t < w * h && M[t] && !seen[t]) {
            seen[t] = 1;
            G.push(t);
          }
        }
    }
    if (G.length < 900 * s * s) {
      const L = G.map((p) => Math.abs((b0[p] - a0[p]) * 0.3 + (b1[p] - a1[p]) * 0.59 + (b2[p] - a2[p]) * 0.11)).sort((x, y) => x - y);
      if (L[Math.floor(L.length * 0.9)] < lim) {
        for (const p of G) M[p] = C[p] = 0;
        continue;
      }
    }
    area += G.length;
    for (const p of G) core += C[p];
  }
  c.area = area;
  c.core = core;
  return c;
}
// Ta bort ändrade punkter som ligger längre än R från närmaste tjocka parti
function near(c, w, h, R) {
  const N = w * h,
    t = new Int32Array(N);
  const run = (I, n, m, a, b) => {
    for (let j = 0; j < m; j++) {
      let s = 0;
      for (let i = -R; i < n; i++) {
        if (i + R < n) s += I[j * b + (i + R) * a] ? 1 : 0;
        if (i - R - 1 >= 0) s -= I[j * b + (i - R - 1) * a] ? 1 : 0;
        if (i >= 0) t[j * b + i * a] = s;
      }
    }
  };
  run(c.C, w, h, 1, w);
  const u = Uint8Array.from(t, (v) => (v ? 1 : 0));
  run(u, h, w, w, 1);
  let area = 0;
  for (let i = 0; i < N; i++) if (c.M[i] && !(c.M[i] = t[i] ? 1 : 0) === false) area++;
  c.area = area;
}
// --- Vad vi vet om pilarna innan de mäts ---
// Samma spelares pilar sitter i ungefär samma lutning. x, y: mm åt höger och neråt per mm ut från tavlan.
const LEAN = { x: 0, y: -0.15, sx: 0.23, sy: 0.23, n: 0 };
function leanOf(L) {
  if (!L || L.length < 4) return LEAN;
  const k = L.slice(-24),
    mid = (i) => median(k.map((q) => q[i])),
    // lita inte på mer än ungefär 17 grader åt sidan: då är det nog vingar som lästs som spetsar
    x = Math.max(-0.3, Math.min(0.3, mid(0))),
    y = Math.max(-0.5, Math.min(0.15, mid(1))),
    // spridningen, men aldrig så liten att en ovanlig pil inte får plats
    sd = (i, m) => Math.max(0.13, Math.min(0.23, (1.48 * median(k.map((q) => Math.abs(q[i] - m))) + 0.03) * (k.length < 8 ? 1.5 : 1.15)));
  return { x, y, sx: sd(0, x), sy: sd(1, y), n: k.length };
}
// Vanliga sätt en pil kan sitta på, när den första sökningen bara hittade vingen
const STANCES = [
  [0, -0.15],
  [0, -0.4],
  [-0.2, -0.4],
  [0.2, -0.4],
  [0, 0.1],
];
// Lutningen hos en pil med spetsen i (x, y) och vingens bakkant i (fx, fy), båda i bilden
function leaning(G, x, y, fx, fy) {
  const t = G.toBoard(x, y).map((v) => v * RMM);
  let best = null;
  for (let z = 143; z > 70; z -= 1) {
    const X = G.unproj(fx, fy, z),
      e = Math.hypot(X[0] - t[0], X[1] - t[1], z) - 143,
      o = [(X[0] - t[0]) / z, (X[1] - t[1]) / z];
    if (e <= 0) return o;
    if (!best || e < best.e) best = { e, o };
  }
  return best.e < 14 ? best.o : null;
}
// Hur väl skulle pilen synas mot olika färger? En svart pil syns inte mot ett svart fält, så där säger det ingenting
// att inget har ändrats. Ger en funktion från plats i bilden till 0 (syns inte) .. 1 (skulle synas tydligt).
function showing(dm, M, w, h, P) {
  const { a, b, T } = dm,
    memo = new Map();
  if (!P) {
    P = [];
    let n = 0;
    for (let i = 0; i < w * h; i++) if (M[i]) n++;
    const st = Math.max(1, Math.floor(n / 160));
    n = 0;
    for (let i = 0; i < w * h; i++) if (M[i] && n++ % st === 0) P.push([b[0][i], b[1][i], b[2][i]]);
  }
  return (i) => {
    const r = a[0][i],
      g = a[1][i],
      c = a[2][i],
      k = ((r >> 4) << 8) | ((g >> 4) << 4) | (c >> 4);
    let v = memo.get(k);
    if (v === undefined) {
      let m = 0;
      for (const p of P) if (Math.max(Math.abs(p[0] - r), Math.abs(p[1] - g), Math.abs(p[2] - c)) > T * 1.5) m++;
      memo.set(k, (v = P.length ? m / P.length : 1));
    }
    return v;
  };
}
// --- Passa in en 3D-modell av en pil ---
// Behövs när kameran står nästan framför tavlan: då syns vingen mer än spetsen.
// F: vingens mitt i bilden, d: pilens lutning, ro: vingens vridning, L/W: längd och vingbredd relativt en standardpil
const ZF = 126;
function fitDart(dm, M, occ, w, h, G, box, dim, lean, seen) {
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
        n = 0,
        e = 0;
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
          else e += Math.max(0.08, seen(p));
        }
      E[y * gw + x] = n ? (a - e - 0.08 * o - 0.12 * q) / n : -1;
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
    const pr =
      ((q[2] - lean.x) / lean.sx) ** 2 + ((q[3] - lean.y) / lean.sy) ** 2 + ((L - dim.L) / dim.sL) ** 2 + ((W - dim.W) / dim.sW) ** 2;
    return S - ((pr * box.n) / st / st) * 0.02;
  };
  const C = [];
  for (const [fx, fy] of box.c)
    for (const dx of [-0.3, -0.15, 0, 0.15, 0.3])
      for (const dy of [-0.3, -0.15, 0, 0.15, 0.3])
        for (const ro of [0, 0.4, 0.8, 1.2]) {
          const q = [fx, fy, lean.x + dx, lean.y + dy, ro, dim.L, dim.W];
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
  LINE = 72,
  NEEDLE = 14,
  FLOOR = 0.08,
  THIN = 1.6,
  NEEDLEMM = 22,
  BACK = 2.5, // så mycket av nålen som brukar sticka ut ur tavlan
  TIPADJ = 0; // px, uppmätt systematiskt fel
// Söker den raka linje som täcker mest av pilen (spets-barrel-skaft) och går sedan till änden närmast tavlan
function locateDart(dm, M, w, h, G, occ, dim, light, lean = LEAN) {
  const seen = showing(dm, M, w, h),
    { D, T, R: Rw } = dm,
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
    zl = 1 / Math.hypot(lean.x, lean.y, 1),
    bc = G.unproj(cx, cy, 115 * zl).map((v, i) => Math.max(-1.3, Math.min(1.3, (v - (i ? lean.y : lean.x) * 115 * zl) / RMM))),
    E = ((p, q) => [q[0] - p[0], q[1] - p[1]])(
      G.proj(bc[0] * RMM, bc[1] * RMM, 0),
      G.proj(bc[0] * RMM + lean.x * 140 * zl, bc[1] * RMM + lean.y * 140 * zl, 140 * zl),
    ),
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
    // syns pilen så mycket från sidan att den går att följa som en linje?
    strong = lean.n ? El > LINE * s : Math.hypot(...G.out(bc[0], bc[1], 140)) > MODEL * s,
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
    fit = fitDart(dm, M, occ, w, h, G, { n, ext, c: [[cx, cy], [cx + near[0] / near[2], cy + near[1] / near[2]], all] }, dim, lean, seen);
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
  // Allt som ändrats nära linjen, även det som bara blivit mörkare: ett svart skaft ser ut som en skugga
  const pr2 = [];
  if (strong)
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (Rw[p] <= T || (occ && occ[p])) continue;
        const v = -(x - cx) * uy + (y - cy) * ux;
        if (Math.abs(v - m) > 9 * s) continue;
        const t = (x - cx) * ux + (y - cy) * uy;
        if (Math.abs(t) < Q - 1) pr2.push([t, v]);
      }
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
  const soft = (t, see = seen, low = 0.15) => {
    const v = k * t + m,
      x = Math.round(cx + ux * t - uy * v),
      y = Math.round(cy + uy * t + ux * v);
    if (x < 0 || y < 0 || x >= w || y >= h) return 0.2;
    const p = y * w + x;
    return Rw[p] > T * 0.8 || (occ && occ[p]) ? 0.2 : Math.max(low, see(p));
  };
  const ends0 = (z) => {
    const c = cover(),
      g = z * Math.max(5, 27 * s * Math.max(0.35, Math.min(1, El / (140 * s))));
    let i = Q,
      b = 0;
    while (b < Q && !c[Q + b] && !c[Q - b]) b++;
    i = c[Q + b] ? Q + b : Q - b;
    // efter ett glapp ska det som följer vara en riktig bit av pilen, inte några brusiga punkter
    const run = Math.max(6, Math.round(7 * s)),
      solid = (j) => {
        let n = 0;
        for (let q = 0; q < run; q++) n += c[j - q] || 0;
        return n >= run * 0.4;
      };
    let lo = i,
      hi = i,
      gp = 0;
    for (let j = i - 1; j >= 0 && gp <= g && i - j < El * 1.3; j--) {
      if (c[j] && (c[j - 1] || c[j + 1]) && (gp < 3 * s + 2 || solid(j))) {
        lo = j;
        gp = 0;
      } else gp += soft(j - Q);
    }
    gp = 0;
    for (let j = i + 1; j < Wd && gp <= g; j++) {
      if (c[j]) {
        hi = j;
        gp = 0;
      } else gp += soft(j - Q);
    }
    if (strong && hi - lo > El * 1.25) lo = hi - El * 1.25;
    return [lo - Q, hi - Q];
  };
  // Var är spetsen, om vingens bakkant är vid hi? Väg ihop det som syns längs linjen, det som borde ha synts om pilen
  // låg där, pilens längd och hur spelarens pilar brukar luta.
  let guess = null;
  const weigh = (hi) => {
    const F = [cx + ux * hi - uy * (k * hi + m), cy + uy * hi + ux * (k * hi + m)],
      z = 143 * zl,
      X = G.unproj(F[0], F[1], z),
      along = (lx, ly) => {
        const q = G.proj(X[0] - lx * z, X[1] - ly * z, 0);
        return (q[0] - cx) * ux + (q[1] - cy) * uy;
      },
      tp = along(lean.x, lean.y),
      e = (hi - tp) / 143; // bildpunkter per mm längs pilen
    if (!(e > 0.15 * s)) return null;
    const sd = Math.hypot(along(lean.x + lean.sx, lean.y) - tp, along(lean.x, lean.y + lean.sy) - tp, 7 * e),
      on = cover(),
      sh = new Uint8Array(Wd);
    for (const [t, v] of pr2)
      if (Math.abs(v - k * t - m) < 1.6) {
        const i = Math.round(t) + Q;
        if (i >= 0 && i < Wd) sh[i] = 1;
      }
    // Skaftets och pipans färger, där de syns. Vingen har ofta andra färger och räknas inte.
    const C = [];
    for (let t = Math.floor(hi - 125 * e); t < hi - 48 * e; t++) {
      if (!on[t + Q] && !sh[t + Q]) continue;
      const q = k * t + m,
        i = Math.round(cy + uy * t + ux * q) * w + Math.round(cx + ux * t - uy * q);
      if (i >= 0 && i < w * h) C.push([dm.b[0][i], dm.b[1][i], dm.b[2][i]]);
    }
    const see = C.length > 8 ? showing(dm, M, w, h, C) : seen,
      a = Math.max(-Q + 1, Math.floor(tp - 3 * sd)),
      b = Math.min(Q - 1, Math.ceil(Math.min(hi - 55 * e, tp + 3 * sd))),
      N = Math.ceil(28 * e), // nålen: smal och ofta osynlig, särskilt i en liten bild
      thin = 0.3 + THIN * Math.max(0, s - 0.7),
      from = Math.max(-Q, a - Math.ceil(60 * e)),
      miss = new Float32Array(Wd + 1),
      extra = new Float32Array(Wd + 1);
    for (let t = from; t < Math.min(hi, Q); t++) {
      const i = t + Q,
        c = on[i] || on[i - 1] || on[i + 1];
      miss[i + 1] = miss[i] + (c || sh[i] ? 0 : soft(t, see, FLOOR));
      extra[i + 1] = extra[i] + (c ? 1 : sh[i] ? 0.22 : 0);
    }
    const top = Math.round(Math.min(hi, Q - 1)) + Q;
    let best = null;
    for (let t = a; t <= b; t++) {
      const i = t + Q,
        n = Math.min(top, i + N),
        J =
          (0.5 / e) * (miss[top] - miss[n] + extra[i] - extra[Math.max(from + Q, i - Math.ceil(60 * e))]) +
          (thin * (miss[n] - miss[i])) / N +
          (t - tp) ** 2 / 2 / sd / sd;
      if (!best || J < best.J) best = { J, t };
    }
    if (!best) return null;
    // det synliga slutet: första täckta biten räknat från spetsen
    const run = Math.max(3, Math.round(3 * s));
    let lo = null;
    for (let t = Math.max(-Q, Math.floor(best.t - 2 * e)); t < hi && lo === null; t++) {
      let n = 0;
      for (let j = 0; j < run; j++) n += on[t + j + Q] || sh[t + j + Q] ? 1 : 0;
      if ((on[t + Q] || sh[t + Q]) && n >= run * 0.6) lo = t;
    }
    return { t: best.t, lo: lo ?? best.t, e, tp, sd, see };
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
    let r = ends0(1);
    if (r[1] - r[0] < El * 0.6) r = ends0(2);
    guess = weigh(r[1]);
    return guess ? [guess.lo, r[1]] : r;
  };
  let [lo, hi] = ends();
  for (let it = 0; it < 3; it++) {
    // finjustera linjen efter pilens smala del
    const end = lo + (hi - lo) * (fit ? 0.5 : 0.62),
      B = new Map(),
      lim = it ? 3.2 * s : 4.5 * s;
    for (const [t, v] of pr2.length ? pr.concat(pr2) : pr)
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
  // rakt framifrån ser skuggan alldeles vid spetsen ut som en bit av pilen (uppmätt på riktiga bilder)
  const back = strong ? 0 : BACK * s;
  const vis = tip;
  const nd = needle((t, o) => [smp(Bc, t, o), smp(A, t, o)], tip, El, s, T),
    [fx, fy] = at(hi);
  let [x, y] = nd ? [at(nd.t + back)[0] - uy * nd.o, at(nd.t + back)[1] + ux * nd.o] : at(tip + back);
  // skuggan på tavlan börjar precis där spetsen sitter
  const sh = shadeStart(dm, w, h, at, [ux, uy], Math.min(tip - 14 * s, hi - 1.12 * El), tip + 12 * s, s, tip);
  if (sh && lit(sh, G, light)) {
    [x, y] = sh.p;
    // spetsen syntes tydligt i skuggan: då spelar det mindre roll att resten av pilen var svår att se
    conf = Math.max(conf, 0.75);
    sh.used = true;
  }
  // Inget av nålen syntes, men pilens längd säger att den fortsätter: räkna med att den sitter där ändå
  if (guess && !nd && !sh?.used && vis - guess.t > 4 * guess.e) {
    const far = vis - guess.t > 34 * guess.e; // även en bit av pipan är osynlig
    [x, y] = at(far ? guess.t : Math.max(guess.t, vis - NEEDLEMM * guess.e));
    conf = Math.min(conf, far ? 0.45 : 0.6);
  }
  if (strong && hi - lo < El * 0.6) conf *= 0.45;
  if (fit && Math.abs(tip - mt) > 9 * s) conf *= 0.6;
  return { x, y, fx, fy, conf, area: n, fit, sh, sharp: !!nd };
}

// Är det verkligen en skugga? Den ska vara lång, sammanhängande och tydligt mörkare än tavlan bredvid.
// light: åt vilket håll (grader på tavlan) säkra skuggor har fallit förut. Då räcker en svagare skugga åt samma håll.
function lit(q, G, light = []) {
  if (!q.e) return false;
  const a = G.toBoard(...q.p),
    b = G.toBoard(q.p[0] + q.e[0] * 9, q.p[1] + q.e[1] * 9);
  q.dir = Math.atan2(b[1] - a[1], b[0] - a[0]) * 57.2958;
  if (Math.hypot(...a) > 1.36) return false;
  const off = (d) => Math.abs(((d - q.dir + 540) % 360) - 180);
  q.sure = q.v > 0.185 && q.med > 0.14 && q.cov > 0.9;
  if (light.length < 3) return q.sure;
  const near = light.filter((d) => off(d) < 45).length / light.length;
  if (near > 0.6) return q.sure || (q.v > 0.13 && q.med > 0.07 && q.cov > 0.6);
  return q.sure && near > 0.25;
}

// Pilen kastar en smal skugga på tavlan, och den börjar i spetsen. Leta längs pilens linje efter punkten där
// ett mörkt streck startar åt något håll. Syns ofta även på svarta fält, där själva nålen är osynlig.
function shadeStart(dm, w, h, at, [ux, uy], from, to, s, t0) {
  const [a0, a1, a2] = dm.a,
    [b0, b1, b2] = dm.b,
    dark = (x, y) => {
      const u = Math.floor(x),
        v = Math.floor(y);
      if (u < 1 || v < 1 || u >= w - 2 || v >= h - 2) return 0;
      const p = x - u,
        q = y - v,
        i = v * w + u,
        f = (i) => Math.max(-0.15, Math.min(0.45, Math.log((a0[i] + a1[i] + a2[i] + 18) / (b0[i] + b1[i] + b2[i] + 18))));
      return (f(i) * (1 - p) + f(i + 1) * p) * (1 - q) + (f(i + w) * (1 - p) + f(i + w + 1) * p) * q;
    };
  const R = Math.max(9, 15 * s),
    st = Math.max(0.5, 0.5 * s),
    dirs = [];
  for (let a = 0; a < 360; a += 6) {
    const c = Math.cos((a * Math.PI) / 180),
      d = Math.sin((a * Math.PI) / 180);
    if (Math.abs(c * ux + d * uy) < 0.86) dirs.push([c, d, a]); // inte pilen själv eller nålen
  }
  const all = [];
  for (let t = from; t <= to; t += st) {
    const P = at(t);
    let b = null;
    for (const [c, d, a] of dirs) {
      let S = 0,
        W = 0,
        B = 0,
        n = 0;
      for (let r = 1.6 * s + 0.8; r <= R; r += 1) {
        const x = P[0] + c * r,
          y = P[1] + d * r,
          o = 1.6 + 1.2 * s + 0.26 * r,
          g = dark(x, y) - 0.5 * (dark(x - d * o, y + c * o) + dark(x + d * o, y - c * o)),
          k = 1 - (0.5 * r) / R;
        S += k * Math.max(-0.1, Math.min(0.25, g));
        W += k;
      }
      for (let r = 2 * s + 1; r <= 7 * s + 2; r += 1) {
        const x = P[0] - c * r,
          y = P[1] - d * r,
          o = 1.6 + 1.2 * s;
        B += Math.max(0, Math.min(0.25, dark(x, y) - 0.5 * (dark(x - d * o, y + c * o) + dark(x + d * o, y - c * o))));
        n++;
      }
      const v = S / W - (0.8 * B) / n;
      if (!b || v > b.v) b = { v, a, t, p: P };
    }
    all.push(b);
  }
  all.sort((p, q) => q.v - p.v);
  const b = all[0],
    o = { ...b, dt: b.t - t0, cov: 0, med: 0 };
  // Skuggans mittlinje: tyngdpunkten i sidled på varje avstånd, en rät linje genom dem, och var den korsar pilen
  let [c, d] = [Math.cos((b.a * Math.PI) / 180), Math.sin((b.a * Math.PI) / 180)],
    P = b.p;
  for (let it = 0; it < 3; it++) {
    let n = 0,
      sr = 0,
      so = 0,
      rr = 0,
      ro = 0;
    for (let r = 2.5 * s + 1; r <= R; r += 0.75) {
      const m = 1.5 + 1.2 * s + 0.24 * r,
        x = P[0] + c * r,
        y = P[1] + d * r,
        e = 0.5 * (dark(x - d * m, y + c * m) + dark(x + d * m, y - c * m));
      let W = 0,
        M = 0;
      for (let q = -m; q <= m; q += 0.5) {
        const z = Math.max(0, dark(x - d * q, y + c * q) - e) * (1 - (q / m) ** 2);
        W += z;
        M += z * q;
      }
      if (W < 0.12) continue;
      const k = Math.min(W, 1.2) / (1 + (0.6 * r) / R);
      n += k;
      sr += k * r;
      so += (k * M) / W;
      rr += k * r * r;
      ro += (k * r * M) / W;
    }
    const D = n * rr - sr * sr;
    if (n < 2 || D < 1e-6) break;
    const g = Math.max(-0.5, Math.min(0.5, (n * ro - sr * so) / D)),
      f = (so - g * sr) / n,
      A = [P[0] - d * f, P[1] + c * f],
      l = Math.hypot(1, g),
      e = [(c - d * g) / l, (d + c * g) / l],
      X = e[0] * uy - e[1] * ux;
    if (Math.abs(X) < 0.35) break;
    // skärningen mellan skuggans linje (A, e) och pilens (at)
    const Q = at(b.t),
      z = ((A[0] - Q[0]) * e[1] - (A[1] - Q[1]) * e[0]) / (ux * e[1] - uy * e[0]);
    if (Math.abs(z) > 6 * s + 1) break;
    P = at(b.t + z);
    [c, d] = e;
    o.p = P;
    o.t = b.t + z;
    o.dt = o.t - t0;
    o.a = (Math.atan2(d, c) * 180) / Math.PI;
    o.w = n;
    o.e = e;
  }
  // hur stor del av sträckan 3 till 22 mm som är mörkare än båda sidorna, och hur mycket
  if (o.e) {
    const L = [];
    for (let r = 3 * s; r <= 22 * s; r += 1) {
      const x = o.p[0] + c * r,
        y = o.p[1] + d * r,
        m = 1.6 + 1.2 * s + 0.26 * r;
      L.push(dark(x, y) - 0.5 * (dark(x - d * m, y + c * m) + dark(x + d * m, y - c * m)));
    }
    o.cov = L.filter((q) => q > 0.03).length / L.length;
    o.med = median(L);
  }
  return o;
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
      if (Math.abs(o) > 1.2 + 1.2 * s + 0.12 * (t0 - t)) continue;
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
// När pilarna läses igen: [antal bilder efter att pilen räknats, hur stor skillnad som krävs, väg ihop med de förra bilderna]
const TWICE = [
  [5, 1],
  [6, 0.6, true],
];
class Tracker {
  constructor(G) {
    this.G = G;
    this.wait = false;
    this.light = [];
    this.leans = []; // hur spelarens pilar brukar luta
    this.no = 0; // pilarnas nummer
    this.frames = 0;
    this.reset();
  }
  reset() {
    this.occ = null;
    this.each = []; // de tjocka partierna för varje pil som sitter i
    this.skew = 0;
    this.hand = false; // har något stort rört sig framför tavlan sedan senaste pilen?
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
    this.since = 0;
    this.queue = [];
    this.jobs = []; // rundans pilar, som läses en gång till med nya bilder
  }
  // En ny kamerabild. Mäter först när bilden är stilla, annars svarar den "move".
  feed(f, w, h, now = 0) {
    // fler pilar hittades i förra mätningen: lämna dem en i taget
    this.frames++;
    if (this.queue.length) return (this.last = this.queue.shift());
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
    if (c > g.v.length * 0.04) this.hand = true;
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
    if (++this.still === 1) this.since = now;
    // långsam mobil: då räcker färre bilder så länge det varit stilla tillräckligt länge
    if (this.still < 4 && !(this.still > 1 && now - this.since > 330)) return { type: "move" };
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
    const res = this.check(this.calmest(), w, h);
    res.w = this.wait;
    this.last = res.rest ? null : res;
    return res;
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
  check(raw, w, h, again) {
    const input = [raw, w, h];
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
      ce = real(de, clean(de.D, de.T, w, h, this.G.s), this.empty, w, h, this.G.s);
    // Tom igen? Antingen skiljer nästan inget, eller så är platsen tom för varje pil som kastats.
    const P = this.ref === this.empty ? [] : this.each.map((C) => this.trace(f, C, w, h)).filter(Boolean),
      off = P.some((p) => p.base > 17.5), // allt skiljer runt omkring: mobilen har rubbats
      bare = P.length > 0 && !off && P.every((p) => p.v < 2);
    this.area = ce.area / s2;
    if (this.ref !== this.empty && (ce.area < (this.pre ? 300 : 100) * s2 || bare)) {
      // något nytt i bild redan, till exempel nästa pil: ha kvar den gamla tomma bilden och titta igen direkt
      const rest = ce.full > 4 && this.thing(f, ce, w, h, this.empty) > 2.6;
      if (!rest) this.empty = asIs(raw, f, w, h);
      this.drift = [f.pose_[0], f.pose_[3]]; // så långt har mobilen rubbats sedan utsnittet valdes (bildpunkter)
      this.ref = this.empty;
      this.occ = null;
      this.each = [];
      this.jobs = [];
      this.darts = 0;
      this.odd = 0;
      this.hand = false;
      return { type: "cleared", rest };
    }
    // en hand har varit framme och mobilen rubbats: be om en helt ny inriktning
    if (off && this.hand) return idle("moved");
    // nästan allt har ändrats men inget föremål syns: någon tände eller släckte en lampa
    if (this.ref === this.empty && ce.area > 3000 * s2 && ce.full > 4 && this.thing(f, ce, w, h, this.empty) < 3) {
      this.ref = this.empty = asIs(raw, f, w, h);
      this.odd = 0;
      return idle("ready");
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
      cr = same ? ce : real(dr, clean(dr.D, dr.T, w, h, this.G.s), this.ref, w, h, this.G.s);
    this.area = cr.area / s2;
    if (cr.area < MIN || cr.core < 40 * s2 || cr.core < 0.18 * cr.area) {
      this.odd = 0;
      // ljuset i rummet har ändrats: låt jämförelsebilden följa med när inget annat har hänt
      if (cr.core > 12 * s2 && cr.core > 0.18 * cr.area) this.calm = 0;
      else if (this.pre) this.calm = 0;
      else if (++this.calm > 2) {
        this.calm = 0;
        this.ref = f;
        if (same) this.ref = this.empty = asIs(raw, f, w, h);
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
    // En pil som satt i redan från början har dragits ut: då ser tavlan mer ut som en tom tavla än förut
    if (!again && this.gone(this.ref, f, cr.C, w, h)) {
      if (!same) {
        near(cr, w, h, Math.round(8 * this.G.s));
        for (let i = 0; i < w * h; i++) if (cr.M[i]) for (let c = 0; c < 3; c++) this.empty[i * 4 + c] = f[i * 4 + c];
      }
      this.ref = same ? (this.empty = asIs(raw, f, w, h)) : f;
      this.odd = 0;
      // togs alla pilar på en gång är tavlan tom nu
      return same ? idle("ready") : this.check(...input, true);
    }
    // stort parti men inget föremål: ljuset har ändrats
    if (cr.full > 4 && this.thing(f, cr, w, h, this.ref) < 2.6) {
      this.ref = f;
      if (same) this.ref = this.empty = asIs(raw, f, w, h);
      this.odd = 0;
      return idle("ready");
    }
    // ljuset ändrades samtidigt: behåll bara det som hänger ihop med något tjockt
    if (cr.core < 0.35 * cr.area) near(cr, w, h, Math.round(5 * this.G.s));
    const occ = same ? null : this.occ;
    // allt runt pilen skiljer sig också: mobilen rubbades i kastet. Rikta in på nytt innan pilen mäts.
    if (this.skew < 2 && this.trace(f, cr.C, w, h, this.ref)?.base > 17.5) {
      this.skew++;
      return idle("moved");
    }
    this.skew = 0;
    const Q = this.split(dr, cr, w, h, occ);
    if (!Q.length) {
      // något ändrades, men det var ingen pil: en ljusfläck, en skugga eller något bakom tavlan
      if (++this.calm > 1) {
        this.calm = 0;
        this.ref = f;
        if (same) this.ref = this.empty = asIs(raw, f, w, h);
      }
      return idle("ready");
    }
    this.occ = ce.M;
    if (cr.C.some(Boolean)) this.each.push(cr.C);
    this.hand = false;
    this.pair = { cur: f, ref: this.ref, w, h }; // bilden efter och före pilen, till närfoto och felrapport
    const job = { ref: this.ref, cur: f, occ, C: cr.C, darts: this.darts, n: 0, age: 0 };
    this.ref = f;
    this.odd = 0;
    for (const q of Q)
      if (q.sh?.used && q.sh.sure) {
        this.light.push(q.sh.dir);
        if (this.light.length > 15) this.light.shift();
      }
    for (const q of Q) {
      // lär bara av pilar där spetsen verkligen syntes
      const o =
        q.conf > 0.7 &&
        !q.redo &&
        !this.stub(q) &&
        (q.sharp || q.sh?.used || (q.fit && q.fit.amb < 0.86)) &&
        leaning(this.G, q.x, q.y, q.fx, q.fy);
      if (o && Math.hypot(...o) < 0.75) this.leans.push(o);
      if (this.leans.length > 40) this.leans.shift();
    }
    if (Q.length === 1) this.sharpen(Q[0], this.pair.ref, f, w, h);
    const out = Q.map((q) => this.hit(q, cr.area / s2));
    this.jobs.push({ ...job, at: this.frames, hits: out });
    this.queue = out.slice(1);
    return out[0];
  }
  // Läs en pil som redan räknats en gång till, med bilder som inte var med första gången. Hamnar spetsen någon
  // annanstans då går läsningen inte att lita på. Tar en läsning i taget. Ger svaret, eller null.
  again() {
    if (this.still < 5 || this.buf.length < 5 || this.hand || this.queue.length || this.pre) return null;
    const last = this.jobs[this.jobs.length - 1],
      J = this.jobs.find((j) =>
        j.n < TWICE.length
          ? this.frames - j.at >= TWICE[j.n][0]
          : j.n === TWICE.length && j !== last && this.darts > 2 && this.frames - last.at >= 7,
      );
    if (!J) return null;
    const [, k, mix] = TWICE[J.n] || [0, 1],
      done = ++J.n >= TWICE.length,
      [w, h] = this.E,
      // fler bilder ihop ger mindre brus, och då syns även en blek spets
      f = mix ? J.cur.map((v, i) => (v + J.new[i] + 1) >> 1) : rectify(this.empty, this.calmest(), w, h);
    if (done) J.cur = J.new = null;
    else J.new = f;
    const dr = diffMap(J.ref, f, w, h);
    dr.T *= k;
    const cr = real(dr, clean(dr.D, dr.T, w, h, this.G.s), J.ref, w, h, this.G.s),
      occ = J.occ ? J.occ.slice() : new Uint8Array(w * h);
    // de andra pilarna i rundan hör inte hit
    for (const o of this.jobs)
      if (o !== J)
        for (let i = 0; i < w * h; i++)
          if (o.C[i] && !J.C[i]) {
            cr.M[i] = cr.C[i] = 0;
            occ[i] = 1;
          }
    if (cr.core < 0.35 * cr.area) near(cr, w, h, Math.round(5 * this.G.s));
    const n = this.darts,
      known = this.leans;
    this.darts = J.darts;
    if (mix) this.leans = []; // utan det som lärts in om pilarna, så att ett inlärt fel inte upprepas
    const L = this.split(dr, cr, w, h, occ);
    if (L.length === 1) this.sharpen(L[0], J.ref, f, w, h);
    const Q = L.map((q) => this.place(q));
    this.leans = known;
    this.darts = n;
    return J.hits.map((a) => {
      const far = (b) => Math.hypot(b.x - a.x, b.y - a.y),
        b = Q.sort((x, y) => far(x) - far(y))[0];
      return { no: a.no, turn: J.n, done, ...(b && { x: b.x, y: b.y, conf: b.conf }) };
    });
  }
  // Finns det något föremål bland ändringarna, eller är det bara ljuset som är annorlunda?
  // Dela upp i sammanhängande klumpar och jämför var och en med det som ligger strax intill.
  thing(f, c, w, h, E) {
    const { B, W, q } = c,
      seen = new Uint8Array(B.length),
      L = [];
    for (let i = 0; i < B.length; i++) {
      if (seen[i] || B[i] < q * q * 0.3) continue;
      const S = [i],
        G = [];
      seen[i] = 1;
      while (S.length) {
        const k = S.pop();
        G.push(k);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [-1, -1],
          [1, -1],
          [-1, 1],
        ]) {
          const x = (k % W) + dx,
            n = k + dx + dy * W;
          if (x < 0 || x >= W || n < 0 || n >= B.length || seen[n] || B[n] < q * q * 0.3) continue;
          seen[n] = 1;
          S.push(n);
        }
      }
      if (G.length > 3) L.push(G);
    }
    L.sort((a, b) => b.length - a.length);
    let top = 0;
    for (const G of L.slice(0, 6)) {
      const m = new Uint8Array(w * h);
      for (const k of G)
        for (let y = ((k / W) | 0) * q; y < Math.min(h, (((k / W) | 0) + 1) * q); y++)
          for (let x = (k % W) * q; x < Math.min(w, ((k % W) + 1) * q); x++) m[y * w + x] = c.C[y * w + x];
      top = Math.max(top, this.trace(f, m, w, h, E)?.v || 0);
    }
    return top;
  }
  // Är partiet C tomt igen? Jämför skillnaden mot den tomma tavlan där med skillnaden strax intill,
  // så att nytt ljus, brus och liten oskärpa räknas bort. Ger 1 för "som intill" och högre om något sitter kvar.
  trace(f, C, w, h, E = this.empty) {
    const s = this.G.s,
      m = Math.round(26 * s);
    let x0 = w,
      x1 = 0,
      y0 = h,
      y1 = 0;
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i++)
        if (C[i]) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    if (x1 <= x0) return null;
    x0 = Math.max(1, x0 - m);
    y0 = Math.max(1, y0 - m);
    x1 = Math.min(w - 2, x1 + m);
    y1 = Math.min(h - 2, y1 + m);
    // hur ljusa olika toner blivit just här omkring
    const T = [0, 1, 2].map(() => Array.from({ length: 8 }, () => []));
    for (let y = y0; y < y1; y += 3)
      for (let x = x0; x < x1; x += 3) {
        const i = y * w + x;
        if (C[i] || !f[i * 4 + 3]) continue;
        for (let c = 0; c < 3; c++) T[c][E[i * 4 + c] >> 5].push(f[i * 4 + c]);
      }
    const L = T.map((t) => t.map((l, k) => (l.length > 30 ? median(l) - (k * 32 + 16) : null)));
    let a = 0,
      n = 0,
      b = 0,
      q = 0;
    for (let y = y0; y < y1; y += 2)
      for (let x = x0; x < x1; x += 2) {
        const i = y * w + x;
        if (!f[i * 4 + 3]) continue;
        let e = 0;
        for (let c = 0; c < 3; c++) {
          const t = E[i * 4 + c],
            k = t >> 5,
            // mitt emellan två tonsteg
            d0 = L[c][k],
            j = (t & 31) < 16 ? k - 1 : k + 1,
            d1 = L[c][j] ?? d0,
            z = Math.abs((t & 31) - 16) / 32;
          if (d0 === null) continue;
          e = Math.max(e, Math.abs(f[i * 4 + c] - t - (d0 * (1 - z) + d1 * z)));
        }
        if (e > 60) e = 60;
        if (C[i]) {
          a += e;
          n++;
        } else {
          b += e;
          q++;
        }
      }
    if (n < 12 || q < 30) return null;
    return { v: (a / n + 3) / (b / q + 3), base: b / q };
  }
  // Jämför det ändrade partiet C i bilderna A (före) och B (efter) med hur tavlans fält ska se ut
  gone(A, B, C, w, h) {
    const G = this.G,
      kind = (i) => {
        const [x, y] = G.toBoard(i % w, (i / w) | 0),
          r = Math.hypot(x, y) * RMM,
          a = ((Math.atan2(x, -y) * 180) / Math.PI + 369) % 360,
          e = a % 18;
        if (r > 167.5 || r < 22 || (Math.min(e, 18 - e) * r) / 57.3 < 2.5) return -1;
        const z = r > 164.5 || (r > 101.5 && r < 104.5) ? 2 : (r > 110 && r < 159) || r < 96 ? 0 : -1;
        return z < 0 ? -1 : z + (Math.floor(a / 18) % 2);
      },
      med = [0, 1, 2, 3].map(() => [[], [], []]);
    for (let y = 3; y < h; y += 5)
      for (let x = 3; x < w; x += 5) {
        const i = y * w + x;
        if (C[i]) continue;
        const k = kind(i);
        if (k >= 0) for (let c = 0; c < 3; c++) med[k][c].push(B[i * 4 + c]);
      }
    const T = med.map((m) => m.map((l) => (l.length > 20 ? median(l) : null)));
    let a = 0,
      b = 0,
      n = 0;
    for (let i = 0; i < w * h; i += 3) {
      if (!C[i]) continue;
      const k = kind(i);
      if (k < 0 || T[k][0] === null) continue;
      const e = (I) => Math.min(120, Math.abs(I[i * 4] - T[k][0]) + Math.abs(I[i * 4 + 1] - T[k][1]) + Math.abs(I[i * 4 + 2] - T[k][2]));
      a += e(A);
      b += e(B);
      n++;
    }
    return n > 25 * G.s ** 2 && a > b * 1.35 && a - b > 12 * n;
  }
  // Hur lång pilen lästes jämfört med hur lång en pil brukar se ut just där. 0 när kameran står så rakt framför att
  // det inte säger något.
  span(q) {
    const L = Math.hypot(...this.G.out(...this.G.toBoard(q.x, q.y), 140));
    return L > 45 * this.G.s ? Math.hypot(q.x - q.fx, q.y - q.fy) / L : 0;
  }
  stub(q) {
    const k = this.span(q);
    return k > 0 && k < 0.52;
  }
  // Oftast en pil, men kommer två tätt inpå varandra syns de först i samma mätning
  split(dr, cr, w, h, occ) {
    const s = this.G.s,
      s2 = s * s,
      look = (M, lean) => locateDart(dr, M, w, h, this.G, occ, this.dim, this.light, lean),
      find = (M) => {
        const q = look(M, leanOf(this.leans));
        if (!q || !this.stub(q)) return q;
        // Bara vingen hittades, och den är inte spetsen. Sök om med andra lutningar och ta den helaste pilen.
        let best = null;
        for (const [x, y] of STANCES) {
          const o = look(M, { x, y, sx: 0.2, sy: 0.2, n: x || y > -0.2 ? 1 : 0 });
          if (!o || this.stub(o)) continue;
          const v = o.conf - Math.abs(this.span(o) - 1) * 0.5;
          if (!best || v > best.v) best = { v, o };
        }
        if (best) return { ...best.o, conf: Math.min(best.o.conf, 0.7), redo: true };
        return { ...q, conf: Math.min(q.conf, 0.3) };
      },
      // allt utom det som hör till pilen q
      without = (M, q) => {
        const o = M.slice(),
          dx = q.fx - q.x,
          dy = q.fy - q.y,
          l = Math.hypot(dx, dy) || 1;
        let n = 0;
        for (let y = 0, i = 0; y < h; y++)
          for (let x = 0; x < w; x++, i++) {
            if (!o[i]) continue;
            const t = Math.max(-0.15, Math.min(1.15, ((x - q.x) * dx + (y - q.y) * dy) / l / l)),
              e = Math.hypot(x - q.x - t * dx, y - q.y - t * dy);
            if (e < (t > 0.6 || l < 60 * s ? 30 : 12) * s) o[i] = 0;
            else if (cr.C[i]) n++;
          }
        return { M: o, core: n / s2 };
      },
      // spetsen ska sitta på tavlan och pilen vara ungefär så lång som den borde se ut just där
      ok = (q, part) => {
        const [X, Y] = this.G.toBoard(q.x, q.y),
          R = Math.hypot(X, Y);
        if (R > 1.36) return false;
        const L = Math.hypot(...this.G.out(X, Y, 140));
        return L < 60 * s || Math.hypot(q.x - q.fx, q.y - q.fy) > L * part;
      },
      a = find(cr.M);
    if (!a || !ok(a, 0.22)) return [];
    const Q = [a];
    let rest = without(cr.M, a);
    for (let k = 0; k < 2 && rest.core > 150 && rest.core * s2 > cr.core * 0.2 && this.darts + Q.length < 3; k++) {
      const b = find(rest.M);
      if (!b) break;
      if (b.conf < 0.4 || !ok(b, 0.5)) break;
      Q.push(b);
      rest = without(rest.M, b);
    }
    // mät första pilen igen utan den andra i vägen
    if (Q.length > 1) {
      const c = find(Q.slice(1).reduce((M, q) => without(M, q).M, cr.M));
      if (c) Q[0] = c;
    }
    return Q;
  }
  hit(q, area) {
    this.darts++;
    return { type: "dart", no: ++this.no, ...this.place(q), area };
  }
  // Låt nätet i spets.js peka ut spetsen. Mätningen ovan säger var det ska titta. Tror det inte att där finns någon
  // pil letar det en bit längre bort från vingen. Hittas ingen spets då heller gäller mätningen, men osäkert.
  sharpen(q, ref, cur, w, h) {
    if (typeof Spets === "undefined" || !Spets.ok) return;
    try {
      let r = Spets.read(this.G, q, ref, cur, w, h);
      if (r && r.no > 0.4) {
        const l = Math.hypot(q.x - q.fx, q.y - q.fy) || 1,
          k = (45 * this.G.s) / l,
          o = Spets.read(this.G, { x: q.x + (q.x - q.fx) * k, y: q.y + (q.y - q.fy) * k }, ref, cur, w, h);
        if (o && o.p > r.p) r = o;
      }
      const field = (o) => scoreAt(...this.G.fine(o.x, o.y)),
        old = field(q),
        now = r && field(r),
        agree = r && old.m === now.m && (!now.m || old.n === now.n),
        known = this.G.tilt > 35 && this.G.tilt < 60; // så snett stod mobilen i kasten som nätet lärt sig av
      if (!known && !(r?.p > 0.8)) {
        // ovan vinkel och ett tveksamt nät: mätningen gäller. Säger de olika får spelaren avgöra.
        if (r?.p > 0.4 && !agree) Object.assign(q, { ask: true, alt: [now] });
        return;
      }
      if (!r || r.p < 0.2) return void (q.conf = Math.min(q.conf, 0.4));
      // fråga när nätet tvekar, och lite tidigare om mätningen hamnade i ett annat fält
      Object.assign(q, {
        x: r.x,
        y: r.y,
        conf: r.p,
        ai: true,
        ask: r.p < (agree ? 0.65 : 0.8),
        alt: [r.alt, agree ? null : old].filter(Boolean),
      });
    } catch (e) {
      Spets.ok = false; // hellre den vanliga mätningen än ingen alls
      console.warn(e);
    }
  }
  // Var på tavlan sitter spetsen?
  place(q) {
    let [bx, by] = this.G.fine(q.x, q.y);
    // riktning på tavlan bort från vingen, och inlärd justering längs pilen (mm)
    const l = Math.hypot(q.x - q.fx, q.y - q.fy) || 1,
      b2 = this.G.fine(q.x + ((q.x - q.fx) / l) * 3, q.y + ((q.y - q.fy) / l) * 3),
      m = Math.hypot(b2[0] - bx, b2[1] - by) || 1,
      ax = (b2[0] - bx) / m / RMM,
      ay = (b2[1] - by) / m / RMM,
      lit = !!q.sh?.used, // spetsen hittades med hjälp av skuggan: egen justering
      ad = q.ai ? 0 : this.adj?.[lit ? 1 : 0] || 0, // nätet behöver ingen justering
      raw = [bx, by];
    bx += ax * ad;
    by += ay * ad;
    // sned vy eller liten tavla i bilden: då är det svårare att se på vilken sida om tråden spetsen sitter
    const gap =
      edgeDist(bx, by) / Math.min(2, Math.cos((this.G.tilt * Math.PI) / 180) ** -0.6) / Math.max(1, Math.min(1.7, 1.15 / this.G.s));
    return {
      x: bx,
      y: by,
      conf: Math.hypot(bx, by) > 1.35 ? Math.min(q.conf, 0.4) : q.conf,
      edge: q.ask || (!q.ai && gap < 1.7), // nätet vet själv när det står och väger mellan två fält
      ai: !!q.ai,
      alt: q.alt,
      gap, // mm till närmaste tråd, räknat som om mobilen stod rakt framför
      ax,
      ay,
      raw,
      lit,
      img: [q.x, q.y, q.fx, q.fy],
    };
  }
}
// Rimliga alternativ i närheten av träffen, närmast först
function alternatives(x, y) {
  const out = [],
    me = scoreAt(x, y),
    key = (d) => d.n + "/" + d.m,
    seen = new Set([key(me)]);
  for (let r = 0.5; r <= 14 && out.length < 4; r += 0.5)
    for (let a = 0; a < 360; a += 15) {
      const t = (a * Math.PI) / 180,
        s = scoreAt(x + (r / RMM) * Math.cos(t), y + (r / RMM) * Math.sin(t));
      if (!seen.has(key(s))) {
        seen.add(key(s));
        out.push(s);
      }
    }
  return out.slice(0, 4);
}
