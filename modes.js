// ===== Fler spel: sällskapsspel och träning =====
// Varje spel räknar om allt från kasten, precis som 501, så att ångra och rättning alltid blir rätt.
// aim: fälten som ska lysa på tavlan. goals: vad du ska sikta på med pilarna du har kvar.

// Spel där alla kastar lika många rundor
function byRounds(M, turns, g) {
  const n = M.names.length,
    P = M.names.map((_, i) => ({ pts: g.start || 0, rnd: 0, dn: 0, sc: 0, rem: 0, mk: {}, out: false, ...g.make?.(i, M) })),
    rows = [];
  let win = -1,
    info = null;
  turns.forEach((t, ti) => {
    if (win >= 0) return;
    const p = P[t.p],
      from = p.pts,
      r = p.rnd,
      T = { sum: 0, hits: 0, seen: [], tell: "", stop: false };
    let used = 0;
    for (const d of t.d) {
      if (T.stop) break;
      used++;
      g.dart(p, d, r, T, P, t.p);
      if (T.win != null) win = T.win;
    }
    p.dn += used;
    const lock = T.stop || t.d.length >= 3;
    if (lock) {
      if (win < 0) g.close?.(p, r, T, P);
      p.rnd++;
    }
    const alive = P.filter((q) => !q.out);
    if (win < 0 && lock) {
      if (!alive.length) win = P.reduce((b, q, i) => (q.pts > P[b].pts || (q.pts === P[b].pts && q.rnd > P[b].rnd) ? i : b), 0);
      else if (g.rounds && alive.every((q) => q.rnd >= g.rounds(M) && q.rnd === alive[0].rnd)) {
        // lika: en runda till, tills någon leder ensam
        const top = Math.max(...P.map((q) => q.pts)),
          best = P.filter((q) => q.pts === top);
        if (best.length === 1) win = P.indexOf(best[0]);
      }
    }
    info = {
      p: t.p,
      ti,
      from,
      bust: false,
      sum: T.sum,
      marks: 0,
      lock: lock || win >= 0,
      used,
      rem: p.pts,
      tell: T.tell,
      mood: T.mood,
      rnd: r,
    };
    info.txt = g.row ? g.row(p, T, r) : `${T.sum} poäng, totalt ${p.pts}`;
    rows.push(info);
  });
  const c = { P, win, ...info, X: false, rows },
    t = turns.at(-1),
    p = P[t.p],
    left = 3 - t.d.length;
  P.forEach((q, i) => {
    q.big = g.big ? g.big(q, i, c) : q.pts;
    q.sub = g.sub ? g.sub(q, i, c) : "";
    q.score = g.score ? g.score(q) : q.pts;
  });
  if (!c.lock && win < 0) {
    const a = g.aims(p, p.rnd, left, t, P, t.p);
    c.goals = a.goals || [];
    c.aim = a.aim || c.goals.slice(0, 1);
    c.shut = a.shut;
  }
  c.rounds = g.rounds?.(M);
  return c;
}
const at = (n, m = 0) => ({ n, m }),
  thrice = (g, k) => Array(k).fill(g),
  roundOf = (R) => (q, i, c) =>
    q.rnd >= R && c.win < 0 ? "Extrarunda" : `Runda ${Math.min(R, q.rnd + (i === c.p && c.lock ? 0 : 1))} av ${R}`;

const HALVE = [at(15), at(16), at(0, 2), at(17), at(18), at(0, 3), at(19), at(20), at(25)],
  // hoppa över tal som inte går att ta ut på tre pilar
  outable = (v) => {
    while (v > 2 && !checkout(v, 3, true)) v--;
    return Math.max(2, Math.min(170, v));
  };
const MODES = {
  clock: {
    n: "Runt klockan",
    short: "1 till 20 och bull, i ordning",
    kind: "fun",
    about: "Träffa 1 till 20 i ordning och sedan bull. Enkel, dubbel och trippel räknas lika. Först klar vinner.",
    low: true, // få pilar är bra
    unit: "pilar",
    calc: (M, T) =>
      byRounds(M, T, {
        make: () => ({ at: 1 }),
        dart(p, d, r, T, P, i) {
          if (!d.m || d.n !== (p.at > 20 ? 25 : p.at)) return;
          T.hits++;
          T.sum++;
          p.at++;
          p.pts++;
          if (p.at > 21) T.win = i;
        },
        big: (q) => (q.at > 21 ? "Klar" : q.at > 20 ? "Bull" : q.at),
        sub: (q) => `${q.pts} av 21`,
        score: (q) => (q.at > 21 ? q.dn : null),
        row: (p, T) => `${T.hits} ${T.hits === 1 ? "träff" : "träffar"}, ${p.pts} av 21`,
        aims: (p, r, k) => ({
          goals: [...Array(k)]
            .map((_, j) => p.at + j)
            .filter((n) => n < 22)
            .map((n) => at(n > 20 ? 25 : n)),
        }),
      }),
    sum: "träffar",
    say: () => null,
    before: (c) => [c.P[c.p].at > 20 ? "bull" : "n" + c.P[c.p].at],
    live: (q) => `${q.pts} av 21`,
    result: (q) => [q.dn, "pilar runt klockan"],
    end: (q) => `Klar på ${q.dn} pilar.`,
    bot: (g) => (g.n === 25 ? at(25, 2) : at(g.n, 1)),
  },
  shanghai: {
    n: "Shanghai",
    short: "Ett nytt nummer varje runda",
    kind: "fun",
    about:
      "Sju rundor. I runda ett räknas bara 1, i runda två bara 2 och så vidare. Enkel, dubbel och trippel i samma runda är Shanghai och vinner direkt.",
    calc: (M, T) =>
      byRounds(M, T, {
        rounds: () => 7,
        dart(p, d, r, T, P, i) {
          const n = r < 7 ? r + 1 : 25;
          if (d.n !== n || !d.m) return;
          T.sum += val(d);
          p.pts += val(d);
          T.seen[d.m] = 1;
          if (T.seen[1] && T.seen[2] && T.seen[3]) {
            T.win = i;
            T.tell = "Shanghai!";
          }
        },
        sub: roundOf(7),
        aims: (p, r, k) => ({ goals: thrice(at(r < 7 ? r + 1 : 25), k) }),
      }),
    before: (c) => [c.P[c.p].rnd < 7 ? "n" + (c.P[c.p].rnd + 1) : "bull25"],
    note: (q, c) => (c.tell ? `Shanghai i runda ${c.rnd + 1}.` : ""),
    bot: (g) => at(g.n, g.n === 25 ? 2 : 3),
  },
  killer: {
    n: "Killer",
    short: "Ta liv på varandras dubblar",
    kind: "fun",
    min: 2,
    about:
      "Alla får ett nummer. Träffa din egen dubbel för att bli killer. Då kan du ta liv av de andra på deras dubblar. Tre liv var, sist kvar vinner.",
    calc: (M, T) =>
      byRounds(M, T, {
        make: (i, M) => ({ no: killerNumbers(M)[i], lives: 3, killer: false }),
        dart(p, d, r, T, P, i) {
          if (d.m !== 2 || d.n === 25) return;
          if (!p.killer) {
            if (d.n === p.no) {
              p.killer = true;
              T.hits++;
              T.tell = "Killer!";
              T.mood = "small";
            }
            return;
          }
          const v = P.find((q, j) => j !== i && q.no === d.n && !q.out);
          if (!v) return;
          v.lives--;
          T.sum++;
          T.hits++;
          if (!v.lives) {
            v.out = true;
            T.tell = `Nummer ${v.no} är ute`;
            T.mood = "small";
          }
          if (P.filter((q) => !q.out).length === 1) T.win = i;
        },
        big: (q) => (q.out ? "Ute" : "D" + q.no),
        sub: (q) => (q.out ? "" : q.killer ? "Killer" : "Träffa din dubbel"),
        score: (q) => q.lives,
        row: (p, T) => (T.sum ? `Tog ${T.sum} liv` : T.hits ? "Blev killer" : "Ingen träff"),
        aims(p, r, k, t, P, i) {
          if (!p.killer) return { goals: thrice(at(p.no, 2), k) };
          const a = P.filter((q, j) => j !== i && !q.out).map((q) => at(q.no, 2));
          return { aim: a, goals: a.length === 1 ? thrice(a[0], k) : [] };
        },
      }),
    sum: "liv",
    say: () => null,
    live: (q) => (q.out ? "Ute" : `${q.lives} liv`),
    end: (q) => `Sist kvar med ${q.lives} liv.`,
    lives: 3,
    last: () => "",
    bot: (g) => g,
  },
  halve: {
    n: "Halvera",
    short: "Missa rundan och poängen halveras",
    kind: "fun",
    about:
      "Nio rundor: 15, 16, valfri dubbel, 17, 18, valfri trippel, 19, 20 och bull. Alla börjar på 40 poäng. Missar du med alla tre pilarna halveras dina poäng.",
    calc: (M, T) =>
      byRounds(M, T, {
        start: 40,
        rounds: () => 9,
        dart(p, d, r, T) {
          const g = HALVE[r] || at(25);
          if (!d.m || (g.n ? d.n !== g.n : d.m !== g.m)) return;
          T.hits++;
          T.sum += val(d);
          p.pts += val(d);
        },
        close(p, r, T) {
          if (T.hits) return;
          p.pts = Math.ceil(p.pts / 2);
          T.tell = "Halverat!";
          T.mood = "aww";
        },
        row: (p, T) => (T.hits ? `${T.sum} poäng, totalt ${p.pts}` : `Halverat till ${p.pts}`),
        sub: roundOf(9),
        aims: (p, r, k) => ({ goals: thrice(HALVE[r] || at(25), k) }),
      }),
    before: (c) => [c.P[c.p].rnd > 7 ? "bull25" : HALVE[c.P[c.p].rnd]?.n && "n" + HALVE[c.P[c.p].rnd].n],
    bot: (g) => (g.n ? at(g.n, g.n === 25 ? 2 : 3) : at(g.m === 2 ? 16 : 20, g.m)),
  },
  high: {
    n: "Flest poäng",
    short: "Tio rundor, högst summa vinner",
    kind: "fun",
    about: "Tio rundor. Kasta så mycket poäng du kan. Högst summa vinner.",
    calc: (M, T) =>
      byRounds(M, T, {
        rounds: () => 10,
        dart(p, d, r, T) {
          T.sum += val(d);
          p.pts += val(d);
        },
        sub: roundOf(10),
        aims: () => ({}),
      }),
    bot: () => at(20, 3),
  },
  bob: {
    n: "Bob's 27",
    short: "Dubblar, från D1 till bull",
    kind: "train",
    about:
      "Dubbelträning. Du börjar på 27 poäng och kastar tre pilar på varje dubbel, från D1 till bull. Varje träff ger dubbelns värde. Missar du alla tre dras det av. Under 1 poäng är det slut.",
    calc: (M, T) =>
      byRounds(M, T, {
        start: 27,
        rounds: () => 21,
        dart(p, d, r, T) {
          const n = r > 19 ? 25 : r + 1;
          if (d.n !== n || d.m !== 2) return;
          T.hits++;
          T.sum += n * 2;
          p.pts += n * 2;
        },
        close(p, r, T) {
          if (T.hits) return;
          T.sum = -2 * (r > 19 ? 25 : r + 1);
          p.pts += T.sum;
          if (p.pts < 1) {
            p.out = true;
            p.pts = Math.max(0, p.pts);
            T.tell = "Slut på poäng";
            T.mood = "aww";
          }
        },
        sub: roundOf(21),
        aims: (p, r, k) => ({ goals: thrice(at(r > 19 ? 25 : r + 1, 2), k) }),
      }),
    before: (c) => [c.P[c.p].rnd > 19 ? "bull" : "d" + (c.P[c.p].rnd + 1)],
    bot: (g) => g,
  },
  outs: {
    n: "Utgångstrappan",
    short: "Gå ut på tre pilar, svårare för varje gång",
    kind: "train",
    about:
      "Tolv försök att gå ut på tre pilar, dubbel sist. Du börjar på 40. Klarar du det höjs talet med 10, annars sänks det med 5. Resultatet är din högsta utgång.",
    unit: "högsta utgång",
    calc: (M, T) =>
      byRounds(M, T, {
        rounds: () => 12,
        make: () => ({ lv: 40, rem: 40, made: 0 }),
        dart(p, d, r, T) {
          if (!T.seen.length) p.rem = p.lv;
          T.seen.push(d);
          p.rem -= val(d);
          if (p.rem === 0 && d.m === 2) {
            T.stop = true;
            T.hits = 1;
            T.sum = p.lv;
          } else if (p.rem < 2) T.stop = true;
        },
        close(p, r, T) {
          if (T.hits) {
            p.made++;
            p.pts = Math.max(p.pts, p.lv);
            T.tell = "Utgång!";
            T.mood = "small";
          }
          p.was = p.lv;
          p.lv = outable(T.hits ? p.lv + 10 : Math.max(20, p.lv - 5));
        },
        big: (q, i, c) => (i === c.p ? (c.lock ? q.was : c.used ? q.rem : q.lv) : q.lv),
        sub: roundOf(12),
        row: (p, T) => (T.hits ? `Ut på ${T.sum}` : `Missade ${p.was ?? p.lv}`),
        aims: (p, r, k, t) => ({ goals: checkout(t.d.length ? p.rem : p.lv, k, true) || [] }),
      }),
    last: (r) => r.sum || "Miss",
    result: (q) => (q.pts ? [q.pts, "är din högsta utgång"] : [0, "utgångar i Utgångstrappan"]),
    note: (q) => (q.made ? `${q.made} av 12 utgångar klarade.` : "Ingen utgång den här gången."),
    before: (c) => ["req", "n" + c.P[c.p].lv],
    bot: (g) => g || at(20, 1),
  },
  focus: {
    n: "Skarpskytt",
    short: "Tio rundor mot ett enda nummer",
    kind: "train",
    about:
      "Tio rundor mot ett enda nummer som du väljer. Enkel ger 1 poäng, dubbel 2 och trippel 3. Går du för bull ger 25 en poäng och bull två.",
    calc(M, T) {
      const n = M.focus || 20;
      return byRounds(M, T, {
        rounds: () => 10,
        dart(p, d, r, T) {
          if (d.n !== n || !d.m) return;
          T.hits++;
          T.sum += d.m;
          p.pts += d.m;
        },
        sub: roundOf(10),
        aims: (p, r, k) => ({ goals: thrice(at(n, n === 25 ? 2 : 3), k), aim: [at(n)] }),
      });
    },
    bot: (g) => g,
  },
};
const CLASSIC = {
  301: { n: "301", short: "Kort match", about: "Först från 301 ner till noll." },
  501: { n: "501", short: "Den klassiska matchen", about: "Den klassiska matchen. Först från 501 ner till noll." },
  701: { n: "701", short: "Lång match", about: "Som 501 men längre." },
  cricket: {
    n: "Cricket",
    short: "Stäng 15 till 20 och bull",
    about: "Stäng 15 till 20 och bull med tre träffar var. Extra träffar ger poäng tills alla andra har stängt.",
  },
};
// Det som går att välja under Match och under Träning
const GROUPS = {
  match: [
    ["Klassiska spel", ["501", "301", "701", "cricket"]],
    ["Fler spel", Object.keys(MODES).filter((k) => MODES[k].kind === "fun")],
  ],
  train: [["", ["bob", "outs", "focus", "clock", "high"]]],
};
const gameOf = (g) => MODES[g] || CLASSIC[g] || CLASSIC[501],
  isX01 = (g) => !MODES[g] && g !== "cricket",
  isTraining = (g) => MODES[g]?.kind === "train";
// Fälten som tänds på den lilla tavlan i listan: hel tårtbit, trippel eller dubbel
const PICS = {
  301: ["t20", "d20"],
  501: ["t20", "d20"],
  701: ["t20", "d20"],
  cricket: ["w20", "w19", "w18", "w17", "w16", "w15", "b"],
  clock: ["w1", "w2", "w3", "w4", "w5"],
  shanghai: ["w7"],
  killer: ["d11", "d4", "d19"],
  halve: ["w20", "w1", "w18", "w4", "w13", "w6", "w10", "w15", "w2", "w17"],
  high: ["t20", "t19", "t18"],
  bob: ORDER.map((n) => "d" + n),
  outs: ["d20", "d16", "d8"],
  focus: ["b"],
};
const gamePic = (g) =>
  `<svg class="gp" viewBox="-102 -102 204 204" aria-hidden="true"><circle r="100"/><path d="${ORDER.map((_, i) => wedge(41, 61, i) + wedge(81, 100, i)).join("")}" class="gr"/>${PICS[
    g
  ]
    .map((q) => {
      const i = ORDER.indexOf(+q.slice(1));
      return q === "b"
        ? '<circle r="23" class="gl"/>'
        : `<path class="gl" d="${q[0] === "w" ? wedge(23, 100, i) : q[0] === "t" ? wedge(41, 61, i) : wedge(81, 100, i)}"/>`;
    })
    .join("")}</svg>`;
// Vad ett mål heter på en pilruta
const goalName = (g) => (g.n ? (g.m ? lab(g) : g.n === 25 ? "Bull" : String(g.n)) : g.m === 2 ? "Dubbel" : "Trippel");
// Killer: varsitt nummer, samma varje gång matchen räknas om
function killerNumbers(M) {
  let s = Math.floor(M.id / 7) % 2147483647 || 1;
  const L = [...Array(20)].map((_, i) => i + 1);
  return M.names.map(() => {
    s = (s * 48271) % 2147483647;
    return L.splice(s % L.length, 1)[0];
  });
}
// Vem som kastar härnäst: den som är ute hoppas över
function nextUp(M, c = calc(M)) {
  let p = c.p;
  for (let i = 0; i < M.names.length; i++) {
    p = (p + 1) % M.names.length;
    if (!c.P[p].out) break;
  }
  return p;
}
