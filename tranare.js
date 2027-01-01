// ===== Tränaren: dagens pass =====
// Tre korta övningar som väljs efter vad matcherna visar att man missar mest. Ett pass tar en kvart.
// Passet gäller hela dagen och ligger i S.tr. Gjorda pass ligger i S.trh, en rad per dag.
const idag = (t = Date.now()) => new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const mal = (g, f) => (g === "dub" ? "D" + f : g === "focus" ? (f === 25 ? "Bull" : "T" + f) : gname(g)); // vad övningen kallas i passet
const Tranare = {
  LAST: 40, // så många av de senaste matcherna räknas
  next: null, // övningen som är vald inför start: platsen i passet

  // Vad visar matcherna? Var hamnar pilarna när man går på trippel 20 och 19, och hur går dubblarna?
  look(all, n) {
    const L = all
        .filter((r) => isX01(r.game) && seat(r, n) >= 0)
        .sort((a, b) => b.date - a.date)
        .slice(0, this.LAST),
      a = Stats.total(L, n),
      near = { 20: [20, 1, 5], 19: [19, 3, 7] }, // en miss hamnar hos grannen
      bed = { 20: [0, 0, 0], 19: [0, 0, 0] }; // försök, rätt nummer, trippel
    for (const r of L) {
      const i = seat(r, n);
      for (const l of r.legs) {
        let rem = +r.game;
        const turns = unpack(l.t);
        for (const row of calc(r, turns).rows) {
          if (row.p !== i) continue;
          let left = rem;
          for (const d of turns[row.ti].d) {
            if (d.v) break; // rundan skrevs in som en summa
            if (left > 170)
              for (const k of [20, 19])
                if (near[k].includes(d.n)) {
                  bed[k][0]++;
                  if (d.n === k) bed[k][1]++;
                  if (d.n === k && d.m === 3) bed[k][2]++;
                }
            left -= val(d);
          }
          if (!row.bust) rem -= row.sum;
        }
      }
    }
    return { a, bed, n: L.length };
  },
  // Välj tre övningar: ett nummer att samla poäng på, en dubbel och ett test
  plan(all, n, old = []) {
    const { a, bed } = this.look(all, n),
      no = old.length,
      last = (g) => old.flatMap((p) => p.L.filter((x) => x.g === g).map((x) => x.f)).slice(-2),
      stuck = (g, f) => last(g).length > 1 && last(g).every((x) => x === f), // samma två gånger i rad räcker
      rate = (k) => bed[k][1] / bed[k][0],
      know = (k) => bed[k][0] >= 30,
      P = [];
    // poängen
    let f = no % 4 === 3 ? 25 : know(20) && know(19) && rate(19) < rate(20) - 0.04 ? 19 : 20;
    if (stuck("focus", f)) f = f === 20 ? 19 : 20;
    P.push({
      g: "focus",
      f,
      why:
        f === 25
          ? "Bull ger dig fler vägar ut. Var fjärde pass får den plats."
          : know(f)
            ? `Av pilarna du kastar mot ${f} hamnar ${pct(bed[f][1], bed[f][0])} rätt, och ${pct(bed[f][2], bed[f][0])} i trippeln.`
            : f === 20
              ? "Trippel 20 ger mest poäng, så den är värd mest att träna."
              : "När trippel 20 är täckt av pilar är 19 nästa val.",
    });
    // dubbeln som kostar mest: många försök och färre träffar än de andra
    const D = Object.entries(a.dbl)
        .map(([d, [t, h]]) => ({ d: +d, t, h, r: (h + 1.5) / (t + 10) }))
        .filter((x) => x.d <= 20 && x.t >= 8),
      top = [...D].sort((x, y) => y.r - x.r)[0],
      cost = D.filter((x) => x !== top)
        .map((x) => ({ ...x, c: x.t * (top.r - x.r) }))
        .filter((x) => x.c > 0.3)
        .sort((x, y) => y.c - x.c),
      q = cost.find((x) => !stuck("dub", x.d)) || cost[0];
    P.push(
      q
        ? { g: "dub", f: q.d, why: `Du har satt ${q.h} av ${q.t} på D${q.d}. På D${top.d} har du ${top.h} av ${top.t}.` }
        : { g: "dub", f: [20, 16, 10, 8, 12, 18][no % 6], why: "En av dubblarna man oftast behöver för att gå ut." },
    );
    // testet
    const svag = a.at >= 20 && a.hit / a.at < 0.2,
      t = svag ? ["outs", "bob"][no % 2] : ["outs", "high", "bob"][no % 3];
    P.push({
      g: t,
      f: 0,
      why: {
        outs:
          a.at >= 20
            ? `Du sätter ${pct(a.hit, a.at)} av pilarna på dubbel. Här tränar du hela vägen ut.`
            : "Här tränar du hela vägen ut, som i slutet av en match.",
        bob: "Varje dubbel en gång, och missarna kostar. Bra träning på att hålla nerverna.",
        high: "Tio rundor där allt räknas. Du ser direkt om du kastar jämnare.",
      }[t],
    });
    return P.map((x) => ({ ...x, goal: this.goal(x, all, n, a), was: results(all, n, x.g, x.f)?.last ?? null }));
  },
  // Målet: lite mer än vad man brukar få. Första gången räknas det ut från snittet.
  goal({ g, f }, all, n, a) {
    const old = results(all, n, g, f)?.all.slice(0, 5),
      A = Math.max(20, Math.min(90, avg(a) || 35)),
      m = old && old.reduce((s, v) => s + v, 0) / old.length,
      d = a.dbl[f] || [0, 0];
    if (g === "focus")
      return m != null ? Math.min(90, Math.max(3, Math.floor(m) + 1)) : f === 25 ? Math.round(A / 7) : Math.round(6 + A * 0.2);
    if (g === "dub")
      return m != null ? Math.min(30, Math.max(1, Math.floor(m) + 1)) : Math.max(2, Math.round((30 * (d[1] + 1.5)) / (d[0] + 12)));
    if (g === "outs") return m != null ? Math.min(170, Math.max(40, Math.ceil((m + 3) / 5) * 5)) : A > 55 ? 80 : 60;
    if (g === "bob") return m != null ? Math.max(40, Math.ceil((m + 5) / 10) * 10) : 60;
    return m != null ? Math.ceil((m + 5) / 10) * 10 : Math.round((A * 10) / 10) * 10;
  },
  // Dagens pass för den som tränar. Byter man spelare blir det ett nytt.
  get() {
    const n = jag(),
      d = idag();
    if (S.tr?.d !== d || S.tr.n !== key(n)) {
      const old = (S.trh || []).filter((p) => p.n === key(n) && p.d !== d),
        same = (S.trh || []).find((p) => p.n === key(n) && p.d === d); // passet är redan gjort
      S.tr = same ? JSON.parse(JSON.stringify(same)) : { d, n: key(n), L: this.plan(past, n, old) };
      save();
    }
    return S.tr;
  },
  left: (T) => T.L.findIndex((x) => x.v == null),
  sub() {
    if (S.tr?.d !== idag() || S.tr.n !== key(jag())) return "Dagens pass väntar";
    const i = this.left(S.tr);
    return i < 0 ? "Dagens pass är klart" : i ? `Dagens pass: ${i} av 3 klara` : "Dagens pass väntar";
  },
  // Till uppställningen för en övning
  play(i) {
    const x = this.get().L[i];
    if (Net.on) Net.leave();
    S.tab = "train";
    S.train = x.g;
    if (x.g === "focus") S.focus = x.f;
    if (x.g === "dub") S.dub = x.f;
    const me = S.names.findIndex((n, j) => !S.bots[j] && key(n || "") === key(jag()));
    if (me >= 0) S.me = me;
    else if (Moln.me) S.names[trainee()] = Moln.me.name;
    save();
    go("lobby");
    this.next = i;
    setup();
  },
  // Matchen som startas är övningen
  mark(M) {
    const x = this.next != null && S.tr?.L[this.next];
    if (x && M.game === x.g && (M.focus || 0) === (x.f || 0) && M.names.length === 1) M.tr = this.next;
    this.next = null;
  },
  // Övningen är klar. Kastar man om den räknas det bästa.
  finish(M, v) {
    const x = M.tr != null && S.tr?.L[M.tr];
    if (!x || S.tr.n !== key(M.names[0])) return null;
    x.v = Math.max(v || 0, x.v ?? -999);
    if (this.left(S.tr) < 0)
      S.trh = [...(S.trh || []).filter((p) => !(p.d === S.tr.d && p.n === S.tr.n)), JSON.parse(JSON.stringify(S.tr))].slice(-120);
    save();
    return x;
  },
  // Nästa övning direkt från vinstrutan, med kameran igång
  go(i) {
    const x = S.tr.L[i];
    keepScore();
    $("winner").close();
    clean();
    Object.assign(S, { tab: "train", train: x.g, ...(x.g === "focus" ? { focus: x.f } : x.g === "dub" ? { dub: x.f } : {}) });
    S.match = { ...newMatch({ game: x.g, out: S.out, names: [...S.match.names], needL: 1, needS: 1, focus: x.f, fl: S.match.fl }), tr: i };
    save();
    render();
    Sound.stopTune(1.2);
    Caller.leg(S.match);
  },
  // Hur många pass den här veckan, måndag först
  week(n) {
    const a = new Date();
    a.setHours(12, 0, 0, 0);
    a.setDate(a.getDate() - ((a.getDay() + 6) % 7));
    return [...Array(7)].map((_, i) => {
      const d = idag(+a + i * 864e5);
      return { d, t: "MTOTFLS"[i], on: (S.trh || []).some((p) => p.d === d && p.n === key(n)), now: d === idag() };
    });
  },
};
const trTal = (x, v) =>
  `${v}${x.g === "dub" ? (v === 1 ? " träff" : " träffar") : " poäng"}`.replace(" poäng", x.g === "outs" ? "" : " poäng");
const trMal = (x) => (x.g === "outs" ? `gå ut på minst ${x.goal}` : trTal(x, x.goal));
function drawTranare() {
  const n = jag(),
    T = Tranare.get(),
    i = Tranare.left(T),
    k = T.L.filter((x) => x.v != null && x.v >= x.goal).length,
    W = Tranare.week(n),
    many = W.filter((w) => w.on).length;
  $("trt").textContent =
    i < 0
      ? k === 3
        ? "Klart! Du nådde alla tre målen."
        : k
          ? `Klart! Du nådde ${k} av 3 mål.`
          : "Klart! Målen ligger kvar till nästa gång."
      : i
        ? `${3 - i} kvar idag`
        : "Tre övningar, ungefär en kvart";
  $("trl").innerHTML = T.L.map((x, j) => {
    const done = x.v != null,
      ok = done && x.v >= x.goal;
    return `<button data-i="${j}" class="pool${done ? (ok ? " klar" : " kastad") : j === i ? " nu" : ""}">${done ? pool(Math.max(0, Math.min(1, x.v / Math.max(1, x.goal))) * 0.9) : ""}${gamePic(x.g)}<span><b>${mal(x.g, x.f)}</b><small>${esc(x.why)}</small><em>${
      done
        ? `${x.g === "outs" && !x.v ? "Ingen utgång" : trTal(x, x.v)}${ok ? ", målet nått" : `, målet var ${x.goal}`}`
        : `Mål: ${trMal(x)}${x.was != null ? `. Förra gången ${x.was}` : ""}`
    }</em></span></button>`;
  }).join("");
  $("trgo").hidden = i < 0;
  $("trgo").textContent = i ? `Fortsätt med ${mal(T.L[Math.max(0, i)].g, T.L[Math.max(0, i)].f)}` : "Börja passet";
  $("trv").innerHTML =
    `<h3>${many ? `${many} ${many === 1 ? "pass" : "pass"} den här veckan` : "Veckan"}</h3><div>${W.map((w) => `<i class="${w.on ? "on" : ""}${w.now ? " nu" : ""}">${w.t}</i>`).join("")}</div>`;
  const few = past.filter((r) => isX01(r.game) && seat(r, n) >= 0).length;
  $("tri").textContent =
    few < 3
      ? "Spela några matcher i 501, så väljs övningarna efter vad du missar mest."
      : "Övningarna väljs efter dina senaste matcher och byts varje dag.";
}
$("trl").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) Tranare.play(+b.dataset.i);
};
$("trgo").onclick = () => Tranare.play(Tranare.left(Tranare.get()));
// I vinstrutan: hur det gick och vad som kommer
function trWin(M, p) {
  const x = M.tr != null ? Tranare.finish(M, p.score) : null,
    i = x ? Tranare.left(S.tr) : -1,
    b = $("wtr");
  b.hidden = !x;
  $("again").classList.toggle("go", !x);
  if (!x) return "";
  b.textContent = i < 0 ? "Se passet" : `Nästa: ${mal(S.tr.L[i].g, S.tr.L[i].f)}`;
  b.onclick = () => {
    if (i >= 0) return Tranare.go(i);
    leave();
    go("tranare");
  };
  return p.score >= x.goal ? "Du nådde målet. " : `Målet var ${x.goal}. `;
}
