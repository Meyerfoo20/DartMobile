// ===== Spelregler, set och legs (ingen koppling till skärmen) =====
const val = (d) => d.n * d.m,
  // d.v: en hel runda inskriven som en summa. v är antalet pilar, a hur många av dem som kastades mot en dubbel.
  lab = (d) =>
    d.v
      ? d.m
        ? String(d.n)
        : d.n
          ? "Tjock"
          : "0"
      : !d.m
        ? "Miss"
        : d.n === 25
          ? d.m === 2
            ? "Bull"
            : "25"
          : (d.m === 3 ? "T" : d.m === 2 ? "D" : "") + d.n;
const same = (a, b) => a && b && a.n === b.n && a.m === b.m && (a.v || 0) === (b.v || 0) && a.a === b.a;
const CN = [20, 19, 18, 17, 16, 15, 25];

function newMatch({ game, out, names, needL, needS, start = 0, bots, focus, fl, cup, lu, team, net }) {
  const zero = names.map(() => 0);
  return {
    v: 2,
    id: Date.now(),
    date: Date.now(),
    game,
    out,
    names: [...names],
    needL,
    needS,
    start,
    setNo: 0,
    legNo: 0,
    sets: [...zero],
    legs: [...zero],
    done: [],
    cam: 0,
    fix: 0,
    turns: [{ p: start, d: [] }],
    ...(bots?.some((b) => b) ? { bots: [...bots] } : {}), // datorns nivå per spelare, 0 = människa
    ...(focus ? { focus } : {}),
    ...(fl ? { fl: [...fl] } : {}),
    ...(lu ? { lu: [...lu] } : {}), // spelarnas platser på startsidan
    ...(team ? { team } : {}), // uppställningen matchen startades från
    ...(net ? { net: { ...net } } : {}), // onlinematch: {code, me: min mobil, st: spelarnas mobiler, acc: deras konton, S: mobilerna, g}
    ...(cup != null ? { cup } : {}), // vilken match i turneringen
  };
}
// Vem som börjar växlar varje leg, och varannat set börjar på nästa spelare
const starter = (M, set = M.setNo, leg = M.legNo) => (M.start + set + leg) % M.names.length;

// Räknar om hela leget från kasten, så att ångra och rättning alltid blir rätt
function calc(M, turns = M.turns) {
  if (MODES[M.game]) return MODES[M.game].calc(M, turns);
  const X = M.game !== "cricket",
    st = +M.game,
    dbl = M.out === "double";
  const P = M.names.map(() => ({ rem: st, pts: 0, mk: Object.fromEntries(CN.map((n) => [n, 0])), sc: 0, dn: 0 }));
  const rows = [];
  let win = -1,
    info = null;
  turns.forEach((t, ti) => {
    if (win >= 0) return;
    const p = P[t.p],
      from = p.rem;
    let bust = false,
      end = false,
      sum = 0,
      used = 0,
      marks = 0;
    for (const d of t.d) {
      if (end) break;
      used += d.v || 1;
      if (X) {
        sum += val(d);
        p.rem -= val(d);
        if (d.v) end = true;
        if (p.rem === 0 && (!dbl || d.m === 2 || d.v)) {
          win = t.p;
          end = true;
        } else if (p.rem <= 0 || (dbl && p.rem === 1) || (d.v && !d.m && d.n)) bust = end = true;
      } else if (d.m && CN.includes(d.n)) {
        const a = Math.min(d.m, 3 - p.mk[d.n]),
          ex = d.m - a,
          open = P.some((q, i) => i !== t.p && q.mk[d.n] < 3);
        p.mk[d.n] += a;
        marks += a + (open ? ex : 0);
        if (ex && open) {
          p.pts += ex * d.n;
          sum += ex * d.n;
        }
        if (CN.every((n) => p.mk[n] >= 3) && P.every((q) => q.pts <= p.pts)) {
          win = t.p;
          end = true;
        }
      }
    }
    if (bust) {
      p.rem = from;
      sum = 0;
    }
    p.sc += sum;
    p.dn += used;
    info = { p: t.p, ti, from, bust, sum, marks, lock: end || t.d.length >= 3, used, rem: p.rem };
    rows.push(info);
  });
  return { P, win, ...info, X, rows };
}

// Vad händer om spelare w vinner det här leget?
function outcome(M, w) {
  const legs = [...M.legs],
    sets = [...M.sets];
  legs[w]++;
  const set = legs[w] >= M.needL;
  if (set) sets[w]++;
  return { legs, sets, set, match: sets[w] >= M.needS };
}
const pack = (turns) =>
  turns
    .filter((t) => t.d.length)
    .map((t) => [
      t.p,
      t.d.map((d) =>
        d.v ? [d.n, d.m, null, null, d.v, d.a ?? null] : d.c ? [d.n, d.m, +d.c[0].toFixed(3), +d.c[1].toFixed(3)] : [d.n, d.m],
      ),
    ]);
const unpack = (T) =>
  T.map(([p, d]) => ({
    p,
    d: d.map(([n, m, x, y, v, a]) => ({ n, m, ...(x != null ? { c: [x, y] } : {}), ...(v ? { v, ...(a != null ? { a } : {}) } : {}) })),
  }));
// Avsluta leget och gör i ordning nästa. Returnerar vad som hände.
function advance(M, w) {
  const o = outcome(M, w);
  M.done.push({ s: M.setNo, l: M.legNo, w, t: pack(M.turns) });
  M.sets = o.sets;
  if (o.set) {
    M.legs = M.names.map(() => 0);
    M.setNo++;
    M.legNo = 0;
  } else {
    M.legs = o.legs;
    M.legNo++;
  }
  if (o.match) M.won = w;
  M.turns = [{ p: starter(M), d: [] }];
  return o;
}
// Matchen så som den sparas till statistiken
function record(M) {
  const legs = [...M.done],
    t = pack(M.turns),
    w = t.length ? calc(M).win : -1;
  if (t.length) legs.push({ s: M.setNo, l: M.legNo, w, t });
  const won = M.won ?? (w >= 0 && outcome(M, w).match ? w : -1);
  const mode = MODES[M.game],
    score = mode && (t.length || legs.length) ? calc(M, t.length ? M.turns : unpack(legs.at(-1).t)).P.map((q) => q.score) : null;
  const setsWon = w >= 0 && M.won == null ? outcome(M, w).sets : M.sets;
  return {
    id: M.id,
    date: M.date,
    game: M.game,
    out: M.out,
    names: M.names,
    needL: M.needL,
    needS: M.needS,
    won,
    sets: setsWon,
    cam: M.cam,
    fix: M.fix,
    legs,
    ...(M.bots ? { bots: M.bots } : {}),
    ...(M.focus ? { focus: M.focus } : {}),
    ...(score ? { score } : {}),
  };
}

// ---------- Utgångar ----------
const DARTS = [];
for (let n = 20; n; n--) DARTS.push({ n, m: 3 });
DARTS.push({ n: 25, m: 2 });
for (let n = 20; n; n--) DARTS.push({ n, m: 1 });
DARTS.push({ n: 25, m: 1 });
const DOUBLES = [20, 16, 18, 12, 10, 8, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1].map((n) => ({ n, m: 2 }));
DARTS.push(...DOUBLES);
const SINGLE_FIRST = [...DARTS.filter((d) => d.m === 1), ...DARTS.filter((d) => d.m > 1)],
  LAST = [...DOUBLES, { n: 25, m: 2 }],
  memo = {};
function checkout(r, k, dbl) {
  const id = r + "/" + k + dbl;
  if (id in memo) return memo[id];
  let res = null;
  const L = dbl ? LAST : SINGLE_FIRST;
  for (let n = 1; n <= k && !res; n++) {
    if (n === 1) {
      const d = L.find((d) => val(d) === r);
      if (d) res = [d];
    } else
      for (const e of L) {
        const q = r - val(e);
        if (q <= 0) continue;
        if (n === 2) {
          const a = SINGLE_FIRST.find((d) => val(d) === q);
          if (a) {
            res = [a, e];
            break;
          }
        } else {
          let f = null;
          for (const a of DARTS) {
            const b = q - val(a),
              c = b > 0 && DARTS.find((d) => val(d) === b);
            if (c) {
              f = [a, c, e];
              break;
            }
          }
          if (f) {
            res = f;
            break;
          }
        }
      }
  }
  return (memo[id] = res);
}

// ---------- Räkna per runda ----------
// Går summan att få på tre pilar, och vad händer med den när spelaren har rem kvar?
const NEVER = [163, 166, 169, 172, 173, 175, 176, 178, 179];
function judge(v, rem, dbl) {
  if (!(v >= 0 && v <= 180) || NEVER.includes(v)) return "no";
  const left = rem - v;
  if (left < 0 || (dbl && left === 1) || (!left && !checkout(rem, 3, dbl))) return "bust";
  return left ? "ok" : "out";
}
// Hur många pilar kan ha kastats mot en dubbel? Går igenom alla sätt att få summan med u pilar.
// how: "ok", "out" eller "bust". Svaret är de antal som är möjliga.
const onDouble = (r) => r === 50 || (r <= 40 && r > 0 && r % 2 === 0),
  VALUES = [0, ...new Set(DARTS.map(val))],
  ways = {};
function atDouble(rem, v, how, u = 3) {
  const id = [rem, how === "bust" ? "" : v, how, u].join();
  if (ways[id]) return ways[id];
  const S = new Set();
  const walk = (r, k, n) => {
    const one = onDouble(r) ? 1 : 0;
    if (r > 60 * k + 50 && how !== "ok") return;
    for (const x of VALUES) {
      const q = r - x,
        last = k === 1;
      if (how === "out" && last) {
        if (!q && one) S.add(n + 1);
      } else if (q < 0 || q === 1 || !q) {
        // över, ett kvar eller noll utan dubbel
        if (how === "bust") S.add(n + one);
      } else if (!last) walk(q, k - 1, n + one);
      else if (how === "ok" && q === rem - v) S.add(n + one);
    }
  };
  walk(rem, u, 0);
  return (ways[id] = [...S].sort());
}
// Minsta antal pilar för att gå ut
const fewest = (rem, dbl) => [1, 2, 3].find((k) => checkout(rem, k, dbl));

// ---------- Statistik ----------
const BUCKETS = [
  ["0–39", 0],
  ["40–59", 40],
  ["60–99", 60],
  ["100–139", 100],
  ["140–179", 140],
  ["180", 180],
];
const blank = () => ({
  pts: 0,
  darts: 0,
  f9p: 0,
  f9d: 0,
  hi: 0,
  b: BUCKETS.map(() => 0),
  at: 0,
  hit: 0,
  dbl: {},
  hiOut: 0,
  legs: 0,
  won: 0,
  best: {},
  marks: 0,
  rounds: 0,
  xy: [],
});
// Lägg ett leg till statistiken för spelare i
function addLeg(a, R, leg, i) {
  const turns = unpack(leg.t),
    c = calc(R, turns),
    X = c.X;
  let visits = 0,
    darts = 0;
  for (const r of c.rows) {
    if (r.p !== i) continue;
    const t = turns[r.ti];
    visits++;
    darts += r.used;
    for (const d of t.d) if (d.c) a.xy.push(d.c);
    if (!X) {
      if (R.game !== "cricket") continue;
      a.marks += r.marks;
      a.rounds++;
      continue;
    }
    a.pts += r.sum;
    a.darts += r.used;
    if (visits <= 3) {
      a.f9p += r.sum;
      a.f9d += r.used;
    }
    a.hi = Math.max(a.hi, r.sum);
    let k = 0;
    BUCKETS.forEach(([, v], j) => r.sum >= v && (k = j));
    a.b[k]++;
    if (R.out === "double") {
      // pil på dubbel: resten går att ta ut med en enda dubbel. För en inskriven runda har spelaren svarat själv.
      const s = t.d[0]?.v ? t.d[0] : null;
      if (s?.a != null) {
        a.at += s.a;
        if (c.win === i && r === c.rows.at(-1)) a.hit++;
      }
      let rem = r.from;
      for (const d of s ? [] : t.d.slice(0, r.used)) {
        if (rem === 50 || (rem <= 40 && rem > 0 && rem % 2 === 0)) {
          const n = rem / 2,
            q = (a.dbl[n] ||= [0, 0]);
          a.at++;
          q[0]++;
          if (val(d) === rem && d.m === 2) {
            a.hit++;
            q[1]++;
          }
        }
        rem -= val(d);
      }
    }
    if (c.win === i && r === c.rows.at(-1)) a.hiOut = Math.max(a.hiOut, r.sum);
  }
  if (!visits) return;
  if (leg.w >= 0 && !(MODES[R.game] && (isTraining(R.game) || R.names.length < 2))) {
    a.legs++;
    if (leg.w === i) {
      a.won++;
      if (X) a.best[R.game] = Math.min(a.best[R.game] || 999, darts);
    }
  }
}
const avg = (a) => (a.darts ? (a.pts / a.darts) * 3 : null),
  first9 = (a) => (a.f9d ? (a.f9p / a.f9d) * 3 : null);
