// ===== Statistiksidan =====
const nr = (v, d = 1) => (v == null || !isFinite(v) ? "–" : v.toFixed(d).replace(".", ",")),
  pct = (a, b) => (b ? Math.round((a / b) * 100) + " %" : "–"),
  day = (t) => new Date(t).toLocaleDateString("sv-SE", { day: "numeric", month: "short" }).replace(".", ""),
  gname = (g) => gameOf(g).n,
  key = (n) => n.trim().toLowerCase();
// Tidigare resultat i ett spel, senast först
function results(list, who, game, focus) {
  const L = list
    .filter((r) => r.game === game && (r.focus || 0) === (focus || 0) && r.won >= 0 && r.score)
    .sort((a, b) => b.date - a.date)
    .map((r) => r.score[seat(r, who)])
    .filter((v) => v != null);
  return L.length ? { n: L.length, last: L[0], best: (gameOf(game).low ? Math.min : Math.max)(...L), all: L } : null;
}
// Vilken plats en spelare har i matchen. Datorn räknas inte.
const seat = (r, who) => r.names.findIndex((n, i) => !r.bots?.[i] && key(n) === key(who || ""));
const Stats = {
  who: null,
  span: 0,
  async open(who) {
    this.all = (await Store.all("matches")).sort((a, b) => b.date - a.date);
    this.fails = await Store.all("fails");
    const count = new Map();
    for (const r of this.all) r.names.forEach((n, i) => r.bots?.[i] || count.set(key(n), [n, (count.get(key(n))?.[1] || 0) + 1]));
    this.people = [...count.values()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    this.who = [who, this.who, this.people[0]].find((n) => n && count.has(key(n))) || null;
    go("stats");
  },
  mine() {
    const from = this.span ? Date.now() - this.span * 864e5 : 0;
    return this.all.filter((r) => r.date >= from && seat(r, this.who) >= 0);
  },
  total(list, who) {
    const a = blank();
    a.m = a.mw = a.cam = a.fix = 0;
    for (const r of list) {
      const i = seat(r, who);
      r.legs.forEach((l) => addLeg(a, r, l, i));
      if (r.won >= 0 && !(MODES[r.game] && r.names.length < 2)) {
        a.m++;
        if (r.won === i) a.mw++;
      }
    }
    return a;
  },
  draw() {
    const B = $("stb");
    if (!this.who) {
      B.innerHTML = `<p class="none">Inga matcher än. Spela ett leg, så samlas snitt, utgångar och träffbild här.</p>${this.camera()}`;
      return;
    }
    const L = this.mine(),
      a = this.total(L, this.who),
      A = avg(a);
    const chips = this.people
      .slice(0, 12)
      .map((n) => `<button data-who="${esc(n)}" aria-pressed="${key(n) === key(this.who)}">${esc(n)}</button>`)
      .join("");
    const spans = [
      ["Allt", 0],
      ["30 dagar", 30],
      ["7 dagar", 7],
    ]
      .map(([t, v]) => `<button data-span="${v}" aria-pressed="${this.span === v}">${t}</button>`)
      .join("");
    const best = Object.entries(a.best).sort((x, y) => y[0] - x[0])[0];
    const cards = [
      ...(a.darts
        ? [
            ["Första nio", nr(first9(a))],
            ["Högsta runda", a.hi || "–"],
            ["Utgångar", pct(a.hit, a.at), a.at ? `${a.hit} av ${a.at} på dubbel` : ""],
            ["Högsta utgång", a.hiOut || "–"],
            ["Bästa leg", best ? best[1] + " pilar" : "–", best ? `i ${best[0]}` : ""],
          ]
        : []),
      ["Vunna leg", a.legs ? `${a.won} av ${a.legs}` : "–"],
      ["Vunna matcher", a.m ? `${a.mw} av ${a.m}` : "–"],
      ...(a.rounds ? [["Cricket", nr(a.marks / a.rounds, 2), "märken per runda"]] : []),
    ];
    const played = L.filter((r) => isX01(r.game)).length;
    // glasen och staplarna har spelarens färg
    B.className = "f" + Math.max(0, fl(S.names.findIndex((n) => key(n) === key(this.who))));
    B.innerHTML = `<div class="chips">${chips}</div><div class="seg">${spans}</div>
      ${a.darts ? `<div class="hero pool"><b>${nr(A)}</b><span>i snitt på tre pilar<br><small>${a.darts} pilar i ${played} ${played === 1 ? "match" : "matcher"}</small></span>${pool(A / 100)}</div>` : ""}
      <div class="cards">${cards.map(([t, v, s]) => `<div><small>${t}</small><b>${v}</b>${s ? `<small>${s}</small>` : ""}</div>`).join("")}</div>
      ${this.trend(L)}${this.modes(L)}${this.rounds(a)}${this.doubles(a)}${this.heat(a)}${this.list(L)}${this.camera()}`;
  },
  // Snitt per match, äldst till vänster
  trend(L) {
    const v = L.map((r) => ({ r, a: avg(this.total([r], this.who)) }))
      .filter((x) => x.a != null)
      .reverse()
      .slice(-30);
    if (v.length < 2) return "";
    const W = 360,
      H = 130,
      lo = Math.max(0, Math.floor((Math.min(...v.map((x) => x.a)) - 5) / 10) * 10),
      hi = Math.ceil((Math.max(...v.map((x) => x.a)) + 3) / 10) * 10,
      X = (i) => 34 + (i / (v.length - 1)) * (W - 92),
      Y = (q) => H - 14 - ((q - lo) / (hi - lo)) * (H - 28),
      last = v.at(-1);
    return `<h3>Snittet match för match</h3><svg class="ch" viewBox="0 0 ${W} ${H}" role="img" aria-label="Snitt per match, senast ${nr(last.a)}">
      ${[lo, (lo + hi) / 2, hi].map((q) => `<path d="M34 ${Y(q)}H${W - 54}" class="gr"/><text x="28" y="${Y(q) + 4}" text-anchor="end">${q}</text>`).join("")}
      <path d="M${v.map((x, i) => `${X(i).toFixed(1)} ${Y(x.a).toFixed(1)}`).join("L")}" class="ln"/>
      ${v.map((x, i) => `<g data-tip="${day(x.r.date)}: ${nr(x.a)}"><circle cx="${X(i)}" cy="${Y(x.a)}" r="14" fill="transparent"/><circle cx="${X(i)}" cy="${Y(x.a)}" r="4.5" class="pt"/></g>`).join("")}
      <text x="${X(v.length - 1) + 9}" y="${Y(last.a) + 5}" class="lb">${nr(last.a)}</text></svg><p class="tipr" aria-live="polite">Tryck på en punkt för datum och snitt.</p>`;
  },
  // De andra spelen och träningen: bästa och senaste resultat
  modes(L) {
    const seen = new Map();
    for (const r of L) if (r.score && r.won >= 0) seen.set(r.game + "/" + (r.focus || ""), r);
    const rows = [...seen.values()]
      .map((r) => [r, results(L, this.who, r.game, r.focus)])
      .filter(([r, q]) => q && r.game !== "killer")
      .sort((a, b) => b[1].n - a[1].n);
    if (!rows.length) return "";
    return `<h3>Träning och fler spel</h3><table class="cmp wide"><tr><th></th><th>Bäst</th><th>Senast</th><th>Gånger</th></tr>${rows
      .map(
        ([r, q]) =>
          `<tr><th>${gname(r.game)}${r.focus ? " på " + (r.focus === 25 ? "bull" : r.focus) : ""}<small>${gameOf(r.game).unit || "poäng"}</small></th><td>${q.best}</td><td>${q.last}</td><td>${q.n}</td></tr>`,
      )
      .join("")}</table>`;
  },
  bars(rows, max) {
    return `<div class="bars">${rows.map(([t, v, s]) => `<span>${t}</span><i><u style="width:${max ? (v / max) * 100 : 0}%"></u></i><b>${s ?? v}</b>`).join("")}</div>`;
  },
  rounds(a) {
    const n = a.b.reduce((x, y) => x + y, 0);
    return n
      ? `<h3>Poäng per runda</h3><div class="tankar">${BUCKETS.map(
          ([t], i) => `<div><b>${a.b[i]}</b><div class="pool">${pool(a.b[i] / Math.max(...a.b))}</div><span>${t}</span></div>`,
        ).join("")}</div>`
      : "";
  },
  doubles(a) {
    const d = Object.entries(a.dbl)
      .sort((x, y) => y[1][0] - x[1][0])
      .slice(0, 6);
    return d.length
      ? `<h3>Dina dubblar</h3>${this.bars(
          d.map(([n, [t, h]]) => [n === "25" ? "Bull" : "D" + n, h / t, `${h} av ${t}`]),
          1,
        )}`
      : "";
  },
  // Var pilarna sitter på tavlan (bara pilar som kameran läst)
  heat(a) {
    if (a.xy.length < 6) return "";
    const p = a.xy.slice(-600);
    return `<h3>Så sitter pilarna</h3><svg class="map" viewBox="-190 -190 380 380" role="img" aria-label="Träffbild för ${p.length} pilar">${boardArt()}${p
      .filter(([x, y]) => Math.hypot(x, y) < 1.1)
      .map(([x, y]) => `<circle cx="${(x * 170).toFixed(1)}" cy="${(y * 170).toFixed(1)}" r="4"/>`)
      .join("")}</svg><p class="tipr">${p.length} pilar som kameran läst.</p>`;
  },
  list(L) {
    if (!L.length) return `<p class="none">Inga matcher under den här tiden.</p>`;
    return `<h3>Matcher</h3><div class="ml">${L.slice(0, 60)
      .map((r) => {
        const legs = r.names.map((_, i) => r.legs.filter((l) => l.w === i).length),
          res = (r.needS > 1 ? r.sets : r.score && r.needL < 2 ? r.score.map((v) => v ?? "–") : legs).join("–");
        return `<div><button data-open="${r.id}"><b>${res}</b><span>${r.names.map(esc).join(" – ")}<small>${day(r.date)}, ${gname(r.game)}${r.won >= 0 ? "" : ", inte klar"}</small></span></button><button data-del="${r.id}" aria-label="Radera matchen ${day(r.date)}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>`;
      })
      .join("")}</div>`;
  },
  camera() {
    const cam = this.all.reduce((s, r) => s + (r.cam || 0), 0),
      fix = this.all.reduce((s, r) => s + (r.fix || 0), 0),
      n = this.fails.length;
    if (!cam && !n) return "";
    return `<h3>Kamerans träffsäkerhet</h3><p class="cam">${cam ? `<b>${pct(cam - fix, cam)}</b> ${cam - fix} av ${cam} pilar lästes rätt. ` : ""}Varje pil du rättar sparas med bild på mobilen, så att avläsningen kan trimmas.</p>
      ${n ? `<div class="two"><button class="go" data-act="zip">Dela ${n} ${n === 1 ? "felbild" : "felbilder"}</button><button data-act="wipe">Rensa</button></div>${IOS ? '<p class="cam">Välj Mail eller Spara i Filer när du delar. Kopiera skickar bara filens adress.</p>' : ""}` : ""}`;
  },
  // Jämförelse mellan spelarna i en match
  table(R) {
    const P = R.names.map((_, i) => {
      const a = blank();
      R.legs.forEach((l) => addLeg(a, R, l, i));
      return a;
    });
    const mode = MODES[R.game];
    const rows = mode
      ? R.score
        ? [[mode.unit ? mode.unit[0].toUpperCase() + mode.unit.slice(1) : mode.lives ? "Liv kvar" : "Poäng", (_, i) => R.score[i] ?? "–"]]
        : []
      : R.game !== "cricket"
        ? [
            ["Snitt", (a) => nr(avg(a))],
            ["Första nio", (a) => nr(first9(a))],
            ["Högsta runda", (a) => a.hi || "–"],
            ["100 eller mer", (a) => a.b[3] + a.b[4] + a.b[5]],
            ["180", (a) => a.b[5]],
            ...(R.out === "double" ? [["Utgångar", (a) => (a.at ? `${a.hit}/${a.at}` : "–")]] : []),
            ["Högsta utgång", (a) => a.hiOut || "–"],
          ]
        : [["Märken per runda", (a) => nr(a.rounds ? a.marks / a.rounds : null, 2)]];
    return `<table class="cmp"><tr><th></th>${R.names.map((n) => `<th>${esc(n)}</th>`).join("")}</tr>${R.needS > 1 ? `<tr><th>Set</th>${R.sets.map((s) => `<td>${s}</td>`).join("")}</tr>` : ""}${mode && R.needL < 2 ? "" : `<tr><th>Vunna leg</th>${P.map((a) => `<td>${a.won}</td>`).join("")}</tr>`}${rows.map(([t, f]) => `<tr><th>${t}</th>${P.map((a, i) => `<td>${f(a, i)}</td>`).join("")}</tr>`).join("")}</table>`;
  },
  async zip() {
    const F = [],
      info = [];
    for (const [i, f] of this.fails.entries()) {
      const n = `fel-${String(i + 1).padStart(3, "0")}`;
      if (f.cur) F.push([`${n}-efter.jpg`, f.cur]);
      if (f.ref) F.push([`${n}-fore.jpg`, f.ref]);
      const { cur, ref, ...rest } = f;
      info.push({ bild: n, ...rest });
    }
    F.push(["fel.json", JSON.stringify(info, null, 1)]);
    // alla lästa pilar, även de som var rätt: utan dem går det inte att se hur ofta det blir fel
    F.push([
      "kast.json",
      JSON.stringify({
        version: VERSION,
        justering: S.adj,
        vinkel: S.adjT,
        mobil: navigator.userAgent,
        kamera: S.camlog || [],
        pilar: S.tips || [],
      }),
    ]);
    await saveFile("treble-fel.zip", await makeZip(F));
  },
};
