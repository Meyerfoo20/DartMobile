// ===== Datorn som motståndare =====
// Nivån är snittet den får i 501. Talet bredvid är spridningen i mm runt punkten den siktar på.
const BOTS = [
  [30, 29],
  [40, 20.7],
  [50, 16.2],
  [60, 13.2],
  [75, 10.1],
  [90, 7.9],
];
const BOT_NAMES = { 30: "Nybörjare", 40: "Hobbyspelare", 50: "Pubspelare", 60: "Klubbspelare", 75: "Elit", 90: "Proffs" };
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
// Kasta mot målet med normalfördelat fel. Returnerar var pilen satte sig (1 = dubbelringens ytterkant).
function botThrow(g, level, rnd = Math.random) {
  const s = (BOTS.find(([v]) => v === level) || BOTS[2])[1],
    r = g.n === 25 ? (g.m === 1 ? 11 : 0) : g.m === 3 ? 103 : g.m === 2 ? 166 : 134,
    a = (g.n === 25 ? 0 : ORDER.indexOf(g.n)) * 0.314159,
    q = Math.sqrt(-2 * Math.log(1 - rnd())) * s,
    b = 6.28318 * rnd();
  return [(r * Math.sin(a) + q * Math.cos(b)) / RMM, (-r * Math.cos(a) + q * Math.sin(b)) / RMM];
}
