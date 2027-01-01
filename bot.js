// ===== Datorn som motståndare =====
// Nivån är snittet den får. Talen bredvid är spridningen i mm runt punkten den siktar på.
// Rak ut och korta spel ger högre respektive lägre snitt med samma spridning, så varje variant har sina egna tal.
const BOTS = [
  [30, 29],
  [40, 20.7],
  [50, 16.2],
  [60, 13.2],
  [75, 10.1],
  [90, 7.9],
];
const SPREAD = {
  "301double": [23.5, 18, 14.3, 12, 8.8, 6.6],
  "501double": [27.6, 20.2, 15.9, 13.2, 9.9, 7.6],
  "701double": [30.4, 21.3, 16.9, 13.8, 10.5, 8.1],
  "301single": [42.4, 26.2, 18.8, 14.8, 11.1, 8.2],
  "501single": [46.8, 27.5, 19.5, 15.4, 11.5, 8.8],
  "701single": [49.4, 27.9, 19.8, 15.6, 11.7, 9],
};
const BOT_NAMES = { 30: "Nybörjare", 40: "Hobbyspelare", 50: "Pubspelare", 60: "Klubbspelare", 75: "Elit", 90: "Proffs" };
// I karriären ligger motståndarna mellan nivåerna, och utanför dem
const SPREAD_ALLA = {
  "501double": [
    [18, 49],
    [20, 43],
    [23, 36.5],
    [27, 31],
    [30, 27.6],
    [40, 20.2],
    [50, 15.9],
    [60, 13.2],
    [75, 9.9],
    [90, 7.6],
    [97, 6.8],
    [101, 6.2],
    [107, 5.6],
  ],
  "301single": [
    [17, 95],
    [19, 80],
    [22, 68],
    [26, 55],
    [30, 42.4],
    [40, 26.2],
    [50, 18.8],
    [60, 14.8],
    [75, 11.1],
    [90, 8.2],
  ],
};
function spridning(id, level) {
  const T = SPREAD_ALLA[id] || SPREAD_ALLA["501double"],
    i = Math.max(1, Math.min(T.length - 1, T.findIndex(([v]) => v >= level) < 0 ? T.length - 1 : T.findIndex(([v]) => v >= level))),
    [a, x] = T[i - 1],
    [b, y] = T[i],
    u = Math.max(0, Math.min(1, (level - a) / (b - a)));
  return x * (y / x) ** u;
}
// Vad datorn siktar på med nästa pil
function botAim(M, c) {
  const t = M.turns.at(-1),
    k = 3 - t.d.length,
    p = c.P[c.p];
  if (MODES[M.game]) return MODES[M.game].bot(c.goals?.[0] || c.aim?.[M.turns.length % (c.aim.length || 1)]) || at(20, 3);
  if (M.game === "cricket") {
    const open = CN.find((n) => p.mk[n] < 3),
      best = Math.max(0, ...c.P.filter((q) => q !== p).map((q) => q.pts)),
      farm = CN.find((n) => p.mk[n] >= 3 && c.P.some((q) => q !== p && q.mk[n] < 3)),
      n = farm && (p.pts < best || !open) ? farm : open || 20;
    return at(n, n === 25 ? 2 : 3);
  }
  const dbl = M.out === "double",
    way = p.rem <= 170 && checkout(p.rem, k, dbl);
  if (way) return way[0];
  if (p.rem > 60 + (dbl ? 1 : 0)) return at(p.rem - 60 === 1 ? 19 : 20, 3);
  // går inte ut nu: lämna en bra dubbel
  for (const q of [40, 32, 36, 24, 16, 20, 8, 12, 4, 2]) {
    const n = p.rem - q;
    if (n > 0 && n <= 20) return at(n, 1);
  }
  return at(1, 1);
}
// Datorns spridning just nu. Den som har flyt i matchen kastar lite sämre och tvärtom, så att snittet stannar nära nivån.
function botSpread(M, c, level) {
  const i = Math.max(
      0,
      BOTS.findIndex(([v]) => v === level),
    ),
    T = SPREAD[M.game + M.out];
  if (!T) return BOTS[i][1];
  const s = BOT_NAMES[level] ? T[i] : spridning(M.game + M.out, level),
    z = blank(),
    p = c.P[c.p];
  for (const l of M.done) addLeg(z, M, l, c.p);
  const darts = z.darts + p.dn,
    now = darts ? ((z.pts + p.sc) / darts) * 3 : level;
  return s * Math.max(0.75, Math.min(1.4, now / level)) ** Math.min(1, darts / 15);
}
// Kasta mot målet med normalfördelat fel. Returnerar var pilen satte sig (1 = dubbelringens ytterkant).
function botThrow(g, s, rnd = Math.random) {
  const r = g.n === 25 ? (g.m === 1 ? 11 : 0) : g.m === 3 ? 103 : g.m === 2 ? 166 : 134,
    a = (g.n === 25 ? 0 : ORDER.indexOf(g.n)) * 0.314159,
    q = Math.sqrt(-2 * Math.log(1 - rnd())) * s,
    b = 6.28318 * rnd();
  return [(r * Math.sin(a) + q * Math.cos(b)) / RMM, (-r * Math.cos(a) + q * Math.sin(b)) / RMM];
}
