// ===== Dina egna dubblar =====
// Utgångstabellen i game.js gäller en van motionär. Här räknas den om för en spelare som träffar vissa dubblar oftare än andra,
// så att förslagen lämnar dem som brukar gå in. Bara pilar som skrivits in en och en, eller lästs av kameran, säger något om det.
const Own = {
  NEED: 20, // så många pilar på dubbel innan förslagen ändras
  CALM: 10, // så många träffar väger vanan, så att ren tur inte ändrar förslagen
  GAIN: 0.07, // så många rundor ska en annan väg spara i snitt för att den ska vara värd att byta till
  LAST: 80, // så många av de senaste matcherna räknas
  ways: new Map(),
  // Väg ut för den som kastar. Som checkout, men med spelarens egna dubblar när de är kända.
  way(name, r, k, dbl) {
    const std = checkout(r, k, dbl);
    return (std && dbl && name && this.ways.get(key(name))?.[k][r]) || std;
  },
  // Inför varje leg: räkna om för dem som spelar. Mitt i ett leg ändras inget.
  ready(M) {
    const id = [M.id, M.done.length, !!past.length].join();
    if (id === this.id || (M.out !== "double" && M.game !== "outs")) return;
    this.id = id;
    // en spelare i taget, så att kameran och knapparna inte hackar
    M.names.forEach((n, i) => {
      if (M.bots?.[i]) return;
      setTimeout(
        () => {
          const F = this.of(past, n).F,
            same = JSON.stringify(F),
            old = this.ways.get(key(n));
          if (!F) return void this.ways.delete(key(n));
          if (old?.same === same) return;
          this.ways.set(key(n), Object.assign(this.solve(F), { same }));
          if (S.match === M && view === "play") render();
        },
        60 + 400 * i,
      );
    });
  },
  // Hur spelaren träffar dubblarna i sina senaste matcher
  of(list, name) {
    const L = list
        .filter((r) => isX01(r.game) && r.out === "double" && seat(r, name) >= 0)
        .sort((a, b) => b.date - a.date)
        .slice(0, this.LAST),
      dbl = Stats.total(L, name).dbl;
    return { F: this.skill(dbl), n: this.sum(dbl) };
  },
  sum: (dbl) => Object.entries(dbl).reduce((s, [n, [t]]) => s + (n <= 20 ? t : 0), 0),
  // En rad till statistiken om vad dubblarna gör med förslagen
  tell(list, name) {
    const { F, n } = this.of(list, name),
      left = this.NEED - n;
    if (left > 0)
      return `Kasta ${left} ${left === 1 ? "pil" : "pilar"} till på dubbel, så anpassas förslagen på utgång efter dem du träffar bäst.`;
    const W = F && this.solve(F),
      say = (w) => w.map(lab).join(", ");
    if (W) {
      // helst ett exempel som slutar på den bästa dubbeln, och hellre 80 än 116
      const top = +Object.entries(F).sort((a, b) => b[1] - a[1])[0][0],
        R = [...Array(120).keys()].slice(41).reverse(),
        diff = R.filter((r) => checkout(r, 3, true) && say(checkout(r, 3, true)) !== say(W[3][r])),
        r = diff.find((r) => r <= 100 && W[3][r].at(-1).n === top) || diff[0];
      if (r) return `Förslagen på utgång följer dina dubblar. På ${r} får du ${say(W[3][r])} i stället för ${say(checkout(r, 3, true))}.`;
    }
    return "Du träffar dubblarna ungefär lika bra, så du får de vanliga förslagen på utgång.";
  },
  // Hur mycket oftare (över 1) eller mer sällan spelaren träffar varje dubbel jämfört med sina andra. dbl är från addLeg.
  skill(dbl) {
    const D = Object.entries(dbl).filter(([n, [t]]) => n <= 20 && t),
      all = D.reduce((s, [, [t]]) => s + t, 0),
      rate = D.reduce((s, [, [, h]]) => s + h, 0) / all;
    if (all < this.NEED || !rate) return null;
    const F = {};
    for (const [n, [t, h]] of D) F[n] = Math.max(0.5, Math.min(2, (h + this.CALM) / (t * rate + this.CALM)));
    return F;
  },
  // Vad som händer när man siktar på varje fält: [poäng, om det är en dubbel, hur ofta]
  aims() {
    if (this.A) return this.A;
    const A = [];
    for (let n = 1; n <= 21; n++)
      for (let m = 1; m <= (n > 20 ? 2 : 3); m++) {
        const t = { n: n > 20 ? 25 : n, m },
          r = n > 20 ? (m === 2 ? 0 : 11) : m === 3 ? 103 : m === 2 ? 166 : 134,
          a = (ORDER.indexOf(n) * Math.PI) / 10,
          x = n > 20 ? 0 : r * Math.sin(a),
          y = -(n > 20 ? r : r * Math.cos(a)),
          H = {};
        let all = 0;
        for (let u = -3.2; u <= 3.21; u += 0.2)
          for (let v = -3.2; v <= 3.21; v += 0.2) {
            const w = Math.exp(-(u * u + v * v) / 2),
              s = scoreAt((x + u * 14) / RMM, (y + v * 14) / RMM);
            all += w;
            H[s.n * 4 + s.m] = (H[s.n * 4 + s.m] || 0) + w;
          }
        A.push({ t, v: val(t), out: Object.entries(H).map(([k, w]) => [(k >> 2) * (k & 3), (k & 3) === 2, w / all]) });
      }
    return (this.A = A);
  },
  // Räkna fram vägarna med dubbel ut, i samma form som WAYS.true
  solve(F = {}) {
    const A = this.aims().map((a) => {
        const f = a.t.m === 2 && F[a.t.n];
        if (!f) return a;
        // träffar dubbeln oftare: resten av utfallen krymper lika mycket
        const p = a.out.find((o) => o[1] && o[0] === a.v)[2],
          q = Math.min(0.9, p * f);
        return { ...a, out: a.out.map((o) => [o[0], o[1], o[1] && o[0] === a.v ? q : (o[2] * (1 - q)) / (1 - p)]) };
      }),
      W = [0, 8], // rundor kvar i snitt från varje tal
      V = [W, [], [], []], // samma sak med 1, 2 och 3 pilar kvar i rundan
      way = [null, [], [], []];
    for (let r = 2; r <= 170; r++) {
      let w = r > 60 ? W[r - 60] + 1 : 6,
        E;
      for (let i = 0; i < 40; i++) {
        E = [0, 1, 2, 3].map(() => []);
        for (let k = 1; k <= 3; k++) {
          let b = 1e9;
          for (const a of A) {
            let e = 0;
            for (const [v, dbl, p] of a.out) {
              const z = r - v;
              e += p * (!z && dbl ? 0 : z < 2 ? w : v ? V[k - 1][z] : k > 1 ? V[k - 1][r] : w);
            }
            E[k].push(e);
            if (e < b) b = e;
          }
          V[k][r] = b;
        }
        const now = 1 + V[3][r];
        if (Math.abs(now - w) < 1e-4) break;
        w = now;
      }
      W[r] = w;
      for (let k = 1; k <= 3; k++) {
        const std = checkout(r, k, true);
        if (!std) continue;
        let b = 1e9;
        A.forEach(({ t, v }, i) => {
          const z = r - v,
            rest = z > 0 ? way[k - 1]?.[z] : [],
            same = t.n === std[0].n && t.m === std[0].m; // det vanliga förslaget
          if (z < 0 || !rest || (!z && t.m !== 2)) return;
          let c = E[k][i];
          if (!same) {
            // en ren dubbel kvar tar man, och ingen siktar på en dubbel, bull eller en trippel i onödan på vägen dit
            if (!z || (r <= 40 && r % 2 === 0) || t.m === 2 || t.n === 25 || rest.at(-1).n === 25) return;
            if (t.m === 3 && r <= 60) return;
            if (rest.slice(0, -1).some((u) => val(u) > v)) return; // störst först
            c += this.GAIN * (rest.length + 1 > std.length ? 2 : 1);
          }
          if (c < b) {
            b = c;
            way[k][r] = [t, ...rest];
          }
        });
      }
    }
    return way;
  },
};
