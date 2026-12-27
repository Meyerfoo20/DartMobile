// ===== Turnering =====
// P: spelarna i lottad ordning, {n: namn, b: datorns nivå eller 0, f: flight}. m: matcherna {r: runda, a, b, w: vinnaren, s: leg}. a och b är platser i P, null tills de är klara.
function newCup({ type, players, game, out, needL }, rnd = Math.random) {
  const P = [...players];
  for (let i = P.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [P[i], P[j]] = [P[j], P[i]];
  }
  const m = [],
    n = P.length;
  if (type === "rr") {
    // alla möter alla, så att ingen spelar två gånger i rad i onödan
    const L = [...Array(n + (n % 2))].map((_, i) => (i < n ? i : null));
    for (let r = 0; r < L.length - 1; r++) {
      for (let i = 0; i < L.length / 2; i++) {
        const a = L[i],
          b = L[L.length - 1 - i];
        if (a != null && b != null) m.push(r % 2 ? { r, a: b, b: a } : { r, a, b });
      }
      L.splice(1, 0, L.pop());
    }
  } else {
    const size = 2 ** Math.ceil(Math.log2(n)),
      free = size - n; // så många går direkt till nästa runda
    let k = 0;
    for (let i = 0; i < size / 2; i++) m.push(i < free ? { r: 0, a: k++, b: null, w: k - 1, bye: true } : { r: 0, a: k++, b: k++ });
    for (let q = size / 4, r = 1; q >= 1; q /= 2, r++) for (let i = 0; i < q; i++) m.push({ r, a: null, b: null });
  }
  const C = { id: Date.now(), type, P, game, out, needL, m };
  cupFill(C);
  return C;
}
// Utslagning: för in vinnarna i nästa runda
function cupFill(C) {
  if (C.type === "rr") return;
  const R = [...new Set(C.m.map((x) => x.r))].map((r) => C.m.filter((x) => x.r === r));
  for (let r = 1; r < R.length; r++)
    R[r].forEach((x, i) => {
      x.a = R[r - 1][i * 2].w ?? null;
      x.b = R[r - 1][i * 2 + 1].w ?? null;
    });
}
const cupNext = (C) => C.m.findIndex((x) => x.w == null && x.a != null && x.b != null);
function cupResult(C, i, w, legs) {
  const x = C.m[i];
  x.w = w ? x.b : x.a;
  x.s = [...legs];
  cupFill(C);
}
// Tabellen: vinster, sedan legskillnad, sedan inbördes möte
function cupTable(C) {
  const T = C.P.map((p, i) => ({ i, n: p.n, m: 0, v: 0, d: 0 }));
  for (const x of C.m) {
    if (x.w == null || x.bye) continue;
    T[x.a].m++;
    T[x.b].m++;
    T[x.w].v++;
    T[x.a].d += x.s[0] - x.s[1];
    T[x.b].d += x.s[1] - x.s[0];
  }
  const met = (a, b) => C.m.find((x) => x.w != null && ((x.a === a && x.b === b) || (x.a === b && x.b === a)))?.w;
  return T.sort((a, b) => b.v - a.v || b.d - a.d || (met(a.i, b.i) === a.i ? -1 : met(a.i, b.i) === b.i ? 1 : 0));
}
const cupWinner = (C) => (cupNext(C) >= 0 ? null : C.type === "rr" ? cupTable(C)[0].i : (C.m.at(-1).w ?? null));
const cupRound = (C, r) => {
  const n = C.m.filter((x) => x.r === r).length;
  return n === 1 ? "Final" : n === 2 ? "Semifinal" : n === 4 ? "Kvartsfinal" : `Runda ${r + 1}`;
};
const isFinal = (C, i) => C.type === "ko" && i === C.m.length - 1;
// Två datorer mot varandra behöver ingen titta på: spela matchen direkt
function cupSkip(C) {
  for (let i; (i = cupNext(C)) >= 0;) {
    const x = C.m[i],
      bots = [C.P[x.a].b, C.P[x.b].b];
    if (!bots[0] || !bots[1]) return;
    const M = newMatch({ game: C.game, out: C.out, names: ["a", "b"], needL: C.needL, needS: 1, bots });
    let legs = null;
    for (let k = 0; k < 9e4 && !legs; k++) {
      const c = calc(M);
      if (c.win >= 0) {
        const o = outcome(M, c.win);
        if (o.match) legs = o.legs;
        else advance(M, c.win);
      } else if (c.lock) M.turns.push({ p: nextUp(M, c), d: [] });
      else {
        const { n, m } = scoreAt(...botThrow(botAim(M, c), botSpread(M, c, bots[c.p])));
        M.turns.at(-1).d.push({ n, m });
      }
    }
    legs ||= [C.needL, 0];
    cupResult(C, i, legs[1] > legs[0] ? 1 : 0, legs);
  }
}
