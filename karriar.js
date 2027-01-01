// ===== Karriären: från puben till VM-finalen =====
// Sex arenor med tre motståndare var. Den sista i varje arena är svårast, och slår man den öppnar nästa arena.
// Varje match ger upp till tre stjärnor. Hur långt man har kommit hör till namnet och svårigheten: S.kar[namnet] = {d, s: [[stjärnor], ...]}.
const KARD = [
  ["Lugn", 18, 48],
  ["Lagom", 24, 72],
  ["Proffs", 30, 100],
]; // datorns snitt i första matchen och i finalen
// h: håret, hf: hårfärgen, s: skägg, g: glasögon, c: tröjan, k: huden
const ARENOR = [
  {
    n: "Stamkrogen",
    t: "Fredag kväll, och tavlan hänger bredvid toaletten.",
    f: 0,
    g: "301",
    out: "single",
    L: 1,
    P: [
      { n: "Kent", t: "Kastar bäst med en korv i andra handen", h: "flint", hf: "#8a5a2b", s: "mustasch", c: "#1f3dff" },
      { n: "Pia", t: "Har aldrig bråttom, och säger det gärna", h: "lang", hf: "#ffcb00", c: "#00824a" },
      { n: "Roger", t: "Krogens kung sedan 1994", h: "keps", hf: "#5b3a1e", s: "skagg", c: "#ffcb00" },
    ],
  },
  {
    n: "Dartklubben",
    t: "Källarlokal, nio tavlor och kaffe i termos.",
    f: 3,
    g: "501",
    out: "double",
    L: 1,
    P: [
      { n: "Jenny", t: "Tränar dubblar på lunchen", h: "tofs", hf: "#5b3a1e", c: "#ff86bf" },
      { n: "Håkan", t: "För statistik över allt du gör", h: "kort", hf: "#9aa0b5", g: 1, c: "#1f3dff" },
      { n: "Ove", t: "Har den enda nyckeln till lokalen", h: "flint", hf: "#cfd7ff", s: "skagg", g: 1, c: "#e4002b" },
    ],
  },
  {
    n: "Sporthallen",
    t: "Seriefinal. Läktaren är full och någon har tagit med en tuta.",
    f: 1,
    g: "501",
    out: "double",
    L: 2,
    P: [
      { n: "Malin", t: "Lugn som en filbunke", h: "lang", hf: "#ffcb00", c: "#0f1b57" },
      { n: "Jimmy", t: "Kastar snabbt och pratar snabbare", h: "tupp", hf: "#e4002b", c: "#ffcb00" },
      { n: "Stefan", t: "Räknar i huvudet snabbare än mobilen", h: "kort", hf: "#5b3a1e", s: "skagg", c: "#00824a", k: "#c98a5e" },
    ],
  },
  {
    n: "Svenska mästerskapet",
    kort: "SM",
    t: "Scen, strålkastare och en pokal som alla vill ha.",
    f: 2,
    g: "501",
    out: "double",
    L: 2,
    P: [
      { n: "Therese", t: "Har vunnit tre år i rad", h: "tofs", hf: "#0f1b57", c: "#e4002b", k: "#8d5a3b" },
      { n: "Rasmus", t: "Yngst i tävlingen, orädd", h: "kort", hf: "#ffcb00", c: "#1f3dff" },
      { n: "Magnus", t: "Regerande svensk mästare", h: "keps", hf: "#5b3a1e", s: "mustasch", c: "#00824a" },
    ],
  },
  {
    n: "Europatouren",
    kort: "Europa",
    t: "Ny stad varje helg, och publiken kan din ramsa.",
    f: 4,
    g: "501",
    out: "double",
    L: 3,
    P: [
      { n: "Leon", t: "Går alltid ut på dubbel 16", h: "tupp", hf: "#0f1b57", c: "#ffcb00", k: "#c98a5e" },
      { n: "Julian", t: "Ler när han missar, och han missar sällan", h: "kort", hf: "#8a5a2b", s: "skagg", c: "#e4002b" },
      { n: "Petra", t: "Vann hela touren förra året", h: "lang", hf: "#5b3a1e", g: 1, c: "#1f3dff" },
    ],
  },
  {
    n: "VM",
    t: "Den största scenen av alla. Hela världen tittar.",
    f: 0,
    g: "501",
    out: "double",
    L: 3,
    P: [
      { n: "Olivia", t: "Slog ut favoriten i kvartsfinalen", h: "tofs", hf: "#e4002b", c: "#00824a" },
      { n: "Jack", t: "Publikens favorit, utom ikväll", h: "flint", hf: "#0f1b57", s: "skagg", c: "#1f3dff", k: "#8d5a3b" },
      { n: "Max", t: "Världsetta. Missar nästan aldrig", h: "krona", hf: "#8a5a2b", c: "#ffcb00", L: 4 },
    ],
  },
];
const MOTST = ARENOR.flatMap((a, ai) => a.P.map((p, j) => ({ ...p, a: ai, j, boss: j === a.P.length - 1, L: p.L || a.L })));

// Motståndarens ansikte
function figur(p, cls = "") {
  const hud = p.k || "#ffd2b0",
    H = {
      kort: `<path d="M26 44a24 24 0 0 1 48 0q-8-12-24-12t-24 12Z" fill="${p.hf}"/>`,
      lang: `<path d="M23 78V44a27 28 0 0 1 54 0V78H68V42q-8-8-18-8t-18 8V78Z" fill="${p.hf}"/>`,
      tofs: `<circle cx="50" cy="15" r="10" fill="${p.hf}"/><path d="M26 44a24 24 0 0 1 48 0q-8-14-24-14t-24 14Z" fill="${p.hf}"/>`,
      tupp: `<path d="M34 30L38 12 46 22 52 8 57 21 66 13V30Q50 22 34 30Z" fill="${p.hf}"/>`,
      flint: `<path d="M26 46q-3 6 0 14l4-1V46ZM74 46q3 6 0 14l-4-1V46Z" fill="${p.hf}"/>`,
      keps: `<path d="M26 40a24 22 0 0 1 48 0Z" fill="${p.c}"/><path d="M24 38H84a4 4 0 0 1 0 7H24Z" fill="${NATT}"/>`,
      krona: `<path d="M26 44a24 24 0 0 1 48 0q-8-12-24-12t-24 12Z" fill="${p.hf}"/><path d="M30 28L27 8 39 17 50 4 61 17 73 8 70 28Z" fill="#ffcb00" stroke="${NATT}" stroke-width="3" stroke-linejoin="round"/>`,
    }[p.h];
  return `<svg class="fig ${cls}" viewBox="0 0 100 100" aria-hidden="true"><path d="M12 104a38 30 0 0 1 76 0Z" fill="${p.c}"/><path d="M40 64h20v14a10 8 0 0 1-20 0Z" fill="${hud}"/><ellipse cx="50" cy="48" rx="23" ry="25" fill="${hud}"/>${
    p.s === "skagg" ? `<path d="M27 50Q28 78 50 78T73 50Q68 58 50 57T27 50Z" fill="${p.hf}"/>` : ""
  }${H}<g fill="${NATT}"><circle cx="41" cy="48" r="3"/><circle cx="59" cy="48" r="3"/></g>${
    p.g
      ? `<g fill="none" stroke="${NATT}" stroke-width="2.600"><circle cx="41" cy="48" r="7.500"/><circle cx="59" cy="48" r="7.500"/><path d="M48.500 48h3"/></g>`
      : ""
  }${p.s === "mustasch" ? `<path d="M50 57q-8-3-13 4 7 3 13-1 6 4 13 1-5-7-13-4Z" fill="${p.hf}"/>` : ""}<path d="M43 64q7 6 14 0" fill="none" stroke="${p.s === "skagg" ? "#fff" : NATT}" stroke-width="3" stroke-linecap="round"/></svg>`;
}

// Arenan, platt ritad. Publiken blir större för varje steg.
function arenaBild(i) {
  const B = (x, y, r, a = "#e4002b", b = "#00824a") =>
      `<g transform="translate(${x} ${y})"><circle r="${r * 1.16}" fill="${NATT}"/>${[...Array(20)]
        .map((_, k) => {
          const p = (q, v) => `${(q * r * Math.sin(v)).toFixed(1)} ${(-q * r * Math.cos(v)).toFixed(1)}`,
            v = (k - 0.5) * 0.31416,
            w = v + 0.31416;
          return `<path d="M0 0L${p(1, v)}A${r} ${r} 0 0 1 ${p(1, w)}Z" fill="${k % 2 ? "#fff" : NATT}"/><path d="M${p(1, v)}A${r} ${r} 0 0 1 ${p(1, w)}L${p(0.88, w)}A${r} ${r} 0 0 0 ${p(0.88, v)}Z" fill="${k % 2 ? b : a}"/>`;
        })
        .join("")}<circle r="${r * 0.16}" fill="${b}"/><circle r="${r * 0.07}" fill="${a}"/></g>`,
    folk = (rows, f1, f2) =>
      [...Array(rows)]
        .map((_, r) => {
          const z = 9 + r * 3.4,
            n = Math.ceil(420 / (z * 2.5)),
            y = 214 - (rows - r) * z * 1.25 + 8;
          return `<g class="hopp" style="animation-delay:${-r * 0.37}s" fill="${mixa(f1, f2, rows > 1 ? r / (rows - 1) : 1)}" stroke="${mixa(f1, f2, rows > 1 ? r / (rows - 1) : 1)}" stroke-width="0">${[
            ...Array(n),
          ]
            .map((_, k) => {
              const x = (k + (r % 2) / 2) * z * 2.5 - 8,
                h = y - slump(k + r * 31) * z * 0.6;
              return `<circle cx="${x.toFixed(1)}" cy="${h.toFixed(1)}" r="${(z * 0.8).toFixed(1)}"/><rect x="${(x - z * 1.1).toFixed(1)}" y="${(h + z * 0.8).toFixed(1)}" width="${(z * 2.2).toFixed(1)}" height="60" rx="${(z * 0.8).toFixed(1)}"/>${
                slump(k * 3 + r) > 0.62
                  ? `<path d="M${(x + z).toFixed(1)} ${(h + z * 1.4).toFixed(1)}l${(z * 0.5).toFixed(1)} ${(-z * 2.7).toFixed(1)}" stroke-width="${(z * 0.45).toFixed(1)}" stroke-linecap="round"/>`
                  : ""
              }`;
            })
            .join("")}</g>`;
        })
        .join(""),
    ljus = (L) =>
      L.map(
        ([x, a, b, f], k) =>
          `<path class="sving" style="transform-origin:${x}px 0;animation-delay:${-k * 0.9}s" d="M${x - 4} 0H${x + 4}L${b} 190H${a}Z" fill="${f}" opacity=".34"/>`,
      ).join("");
  const S0 = [
    // krogen: lampor, bardisk och glas
    () =>
      `<rect width="390" height="210" fill="#7a0018"/><path d="M0 0H390V122H0Z" fill="#a30421"/>${[52, 195, 338]
        .map(
          (x) =>
            `<path d="M${x} 0V30" stroke="${NATT}" stroke-width="4"/><path d="M${x - 24} 52a24 24 0 0 1 48 0Z" fill="#ffcb00"/><path d="M${x - 24} 52H${x + 24}L${x + 62} 150H${x - 62}Z" fill="#ffcb00" opacity=".16"/>`,
        )
        .join("")}${B(195, 100, 38)}<path d="M0 150H390V210H0Z" fill="#4d0010"/><path d="M0 146H390V158H0Z" fill="#ffcb00"/>${[
        40, 74, 300, 336,
      ]
        .map(
          (x, k) =>
            `<g transform="translate(${x} ${146 - 34})"><path d="M0 4H22L20 34H2Z" fill="${k % 2 ? "#ffcb00" : "#ff9d00"}"/><path d="M22 10h6a5 5 0 0 1 0 14h-7" fill="none" stroke="#fff" stroke-width="4"/><path d="M-2 4a6 6 0 0 1 8-6 8 8 0 0 1 12 0 6 6 0 0 1 6 6Z" fill="#fff"/></g>`,
        )
        .join("")}`,
    // klubben: källare med tavlor på rad och vimplar
    () =>
      `<rect width="390" height="210" fill="#00824a"/><path d="M0 128H390V210H0Z" fill="#00452a"/>${[...Array(13)]
        .map((_, k) => `<path d="M${k * 32 - 4} ${18 + Math.sin(k) * 3}h28l-14 24Z" fill="${["#ffcb00", "#fff", "#e4002b"][k % 3]}"/>`)
        .join("")}<path d="M0 18H390" stroke="${NATT}" stroke-width="3"/>${[66, 195, 324].map((x) => B(x, 92, 30)).join("")}${[66, 195, 324]
        .map(
          (x) =>
            `<path d="M${x - 24} 136H${x + 24}L${x + 52} 210H${x - 52}Z" fill="${NATT}"/><path d="M${x - 40} 182H${x + 40}" stroke="#ffcb00" stroke-width="5"/>`,
        )
        .join("")}`,
    // sporthallen: takbalkar, resultattavla och läktare
    () =>
      `<rect width="390" height="210" fill="#1f3dff"/><path d="M0 0H390V24H0ZM0 42H390" fill="${NATT}" stroke="${NATT}" stroke-width="5"/><path d="M0 24l24 18 24-18 24 18 24-18 24 18 24-18 24 18 24-18 24 18 24-18 24 18 24-18 24 18 24-18 24 18 24-18" fill="none" stroke="${NATT}" stroke-width="4"/><rect x="26" y="58" width="92" height="50" rx="6" fill="${NATT}"/><text x="72" y="93" text-anchor="middle" fill="#ffcb00" style="font:900 28px Anybody">1–1</text><rect x="272" y="58" width="92" height="50" rx="6" fill="${NATT}"/><text x="318" y="93" text-anchor="middle" fill="#ffcb00" style="font:900 28px Anybody">501</text>${B(195, 92, 36)}${folk(2, "#1733d1", NATT)}`,
    // SM: scen med ridå
    () =>
      `<rect width="390" height="210" fill="#ff9d00"/><path d="M0 0H390V150H0Z" fill="#ffcb00"/><path d="M0 0H76Q70 90 34 150H0ZM390 0H314Q320 90 356 150H390Z" fill="#1f3dff"/><path d="M0 0H390V26H0Z" fill="#1733d1"/>${ljus(
        [
          [110, 130, 230, "#fff"],
          [280, 160, 260, "#fff"],
        ],
      )}${B(195, 88, 38)}<path d="M60 146H330L350 168H40Z" fill="${NATT}"/>${folk(2, "#1f3dff", NATT)}`,
    // Europa: stad och scen
    () =>
      `<rect width="390" height="210" fill="#ff86bf"/><path d="M0 150V84h26V60h30v30h22V46l14-18 14 18v50h24V70h34v80ZM390 150V78h-28V52h-26v40h-20V60l-16-26-16 26v40h-26V74h-30v76Z" fill="#e0468f"/>${ljus(
        [
          [70, 90, 190, "#fff"],
          [195, 140, 250, "#ffcb00"],
          [320, 200, 300, "#fff"],
        ],
      )}${B(195, 92, 36, "#1f3dff", "#ffcb00")}${folk(3, "#8f1457", NATT)}`,
    // VM: allt på en gång
    () =>
      `<rect width="390" height="210" fill="#7a0018"/><path d="M0 0H390V16H0Z" fill="${NATT}"/>${ljus([
        [40, 20, 130, "#ffcb00"],
        [120, 60, 170, "#fff"],
        [195, 150, 240, "#ffcb00"],
        [270, 220, 330, "#fff"],
        [350, 260, 370, "#ffcb00"],
      ])}${B(195, 82, 42)}<g transform="translate(58 62)"><path d="M0 0H40V16a20 20 0 0 1-40 0ZM14 34h12v12H14ZM4 46H36v9H4Z" fill="#ffcb00"/><path d="M0 5H-9a10 10 0 0 0 11 15M40 5h9a10 10 0 0 1-11 15" fill="none" stroke="#ffcb00" stroke-width="5"/></g><g transform="translate(292 62)"><path d="M0 0H40V16a20 20 0 0 1-40 0ZM14 34h12v12H14ZM4 46H36v9H4Z" fill="#ffcb00"/><path d="M0 5H-9a10 10 0 0 0 11 15M40 5h9a10 10 0 0 1-11 15" fill="none" stroke="#ffcb00" stroke-width="5"/></g>${[
        ...Array(26),
      ]
        .map(
          (_, k) =>
            `<rect x="${(slump(k) * 386).toFixed(0)}" y="${(20 + slump(k + 50) * 110).toFixed(0)}" width="8" height="5" fill="${["#ffcb00", "#fff", "#ff86bf", "#1f3dff"][k % 4]}" transform="rotate(${k * 37} ${(slump(k) * 386).toFixed(0)} ${(20 + slump(k + 50) * 110).toFixed(0)})"/>`,
        )
        .join("")}${folk(3, "#a30421", NATT)}`,
  ][i];
  return `<svg class="arena" viewBox="0 0 390 210" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${S0()}</svg>`;
}

const stjarnor = (n, cls = "") =>
  `<i class="stj ${cls}" role="img" aria-label="${n} av 3 stjärnor">${[0, 1, 2].map((k) => `<svg viewBox="0 0 24 24" class="${k < n ? "on" : ""}"><path d="M12 2l3 6.600 7.200.8-5.400 4.800 1.500 7.100L12 17.700 5.700 21.300l1.500-7.100L1.800 9.400 9 8.600Z"/></svg>`).join("")}</i>`;

const Karriar = {
  val: null, // vald motståndare på sidan
  // Spelarens karriär. d: svårigheten, s: stjärnor per match för varje svårighet
  min() {
    const n = key(jag()),
      K = (S.kar ||= {});
    if (!K[n]) {
      const a = avg(
        Stats.total(
          past.filter((r) => seat(r, jag()) >= 0),
          jag(),
        ),
      );
      K[n] = { d: !a || a < 45 ? 0 : a < 65 ? 1 : 2, s: [[], [], []] };
    }
    return K[n];
  },
  stars: (k = Karriar.min()) => MOTST.map((_, i) => k.s[k.d][i] || 0),
  // Nästa som inte är slagen. Alla slagna: antalet.
  nasta(k) {
    const i = this.stars(k).indexOf(0);
    return i < 0 ? MOTST.length : i;
  },
  niva(i, d) {
    const [, lo, hi] = KARD[d];
    return Math.round(lo + (hi - lo) * (i / (MOTST.length - 1)) ** 1.08);
  },
  sub() {
    const k = S.kar?.[key(jag())];
    if (!k || !k.s.flat().length) return "Från puben till VM-finalen";
    const i = this.nasta(k);
    return i >= MOTST.length ? "Världsmästare" : `${ARENOR[MOTST[i].a].n}, nästa: ${MOTST[i].n}`;
  },
  // Matchen mot den valda
  match(i = this.val ?? Math.min(this.nasta(), MOTST.length - 1)) {
    const k = this.min(),
      p = MOTST[i],
      a = ARENOR[p.a],
      me = jag(),
      f = S.fl[trainee()] ?? 0,
      M = newMatch({
        game: a.g,
        out: a.out,
        names: [me, key(p.n) === key(me) ? p.n + " J" : p.n],
        needL: p.L,
        needS: 1,
        bots: [0, this.niva(i, k.d)],
        fl: [f, [1, 0, 2, 3, 4].find((c) => c !== f && c !== a.f) ?? 1],
        team: "kar",
      });
    M.kar = { i, d: k.d, n: key(me), ...(p.boss ? { boss: 1 } : {}) };
    return M;
  },
  // Publiken låter mer ju längre man har kommit
  publik: () => (S.match?.kar ? [0.35, 0.5, 0.7, 0.9, 1.1, 1.35][MOTST[S.match.kar.i].a] : 1),
  // Matchen är slut. Svarar med raden till vinstrutan.
  win(M, w, R) {
    const q = M.kar,
      k = S.kar?.[q.n],
      b = $("wtr");
    if (!k) return "";
    const s = k.s[q.d];
    q.was ??= s[q.i] || 0;
    if (w) {
      s[q.i] = q.was;
      return `${M.names[1]} går vidare den här gången. `;
    }
    const P = [0, 1].map((i) => {
        const a = blank();
        R.legs.forEach((l) => addLeg(a, R, l, i));
        return a;
      }),
      c = calc(M),
      hel = M.needL > 1 ? !P[1].won : c.P[1].rem > +M.game * 0.3, // inget leg till motståndaren, eller långt före
      snitt = avg(P[0]) >= M.bots[1],
      st = 1 + hel + snitt,
      ny = !q.was && !this.klar(q.i, k, q.d),
      sist = q.i === MOTST.length - 1,
      a = MOTST[q.i].a;
    s[q.i] = Math.max(q.was, st);
    save();
    b.hidden = sist;
    $("again").classList.toggle("go", sist);
    b.textContent = MOTST[q.i].boss ? `Vidare till ${ARENOR[a + 1]?.n}` : `Nästa: ${MOTST[q.i + 1]?.n}`;
    b.onclick = () => (MOTST[q.i].boss ? (leave(), this.till(q.i + 1)) : this.go(q.i + 1));
    $("wmk2").innerHTML = `<div class="kwin">${stjarnor(st, "stor")}<small>${[
      hel ? "" : M.needL > 1 ? "Tappa inget leg" : "Vinn med god marginal",
      snitt ? "" : `Snitta ${M.bots[1]}`,
    ]
      .filter(Boolean)
      .join(" och ")}${st < 3 ? ` för ${st < 2 ? "tre stjärnor" : "den sista stjärnan"}` : "Tre stjärnor!"}</small></div>`;
    if (sist) return ny ? "Du har gått hela vägen, från krogen till VM-guldet. " : "";
    return MOTST[q.i].boss && ny ? `${ARENOR[a].n} är avklarad! ` : "";
  },
  klar: (i, k, d) => !!k.s[d].slice(i + 1).some(Boolean), // har man redan gått förbi matchen?
  // Nästa motståndare direkt från vinstrutan, med kameran igång
  go(i) {
    keepScore();
    $("winner").close();
    clean();
    S.match = this.match(i);
    save();
    render();
    Sound.stopTune(1.2);
    Caller.leg(S.match);
  },
  till(i) {
    this.val = i;
    go("karriar");
  },
};
function drawKarriar() {
  const k = Karriar.min(),
    St = Karriar.stars(k),
    n = Karriar.nasta(k),
    sist = MOTST.length - 1;
  if (Karriar.val == null || Karriar.val > n) Karriar.val = Math.min(n, sist);
  const i = Karriar.val,
    p = MOTST[i],
    a = ARENOR[p.a],
    lv = Karriar.niva(i, k.d),
    M = S.match?.kar ? S.match : null;
  $("kaa").innerHTML = arenaBild(p.a) + `<div><h3>${a.n}</h3><p>${a.t}</p></div>`;
  $("kaa").className = "f" + a.f;
  $("kap").innerHTML =
    `${figur(p)}<div><small>${p.boss ? (i === sist ? "Finalen" : "Arenans mästare") : `Match ${p.j + 1} av ${a.P.length}`}</small><h3>${p.n}</h3><p>${p.t}</p><p class="kafakta">Snitt ${lv}. ${a.g}, ${outText(a.out).toLowerCase()}, ${p.L > 1 ? `först till ${p.L} leg` : "ett leg"}.</p>${St[i] ? stjarnor(St[i]) : ""}</div>`;
  $("kav").innerHTML = ARENOR.map((b, ai) => {
    const L = MOTST.map((q, j) => j).filter((j) => MOTST[j].a === ai),
      las = L[0] > n;
    return `<section class="f${b.f}${las ? " las" : ""}"><h3>${b.n}${L.every((j) => St[j]) ? `<small>Klar, ${L.reduce((s, j) => s + St[j], 0)} av 9 stjärnor</small>` : las ? "<small>Låst</small>" : ""}</h3><div>${L.map(
      (j) =>
        `<button data-j="${j}" ${j > n ? "disabled" : ""} aria-pressed="${j === i}" aria-label="${MOTST[j].n}${j > n ? ", låst" : ""}">${figur(MOTST[j])}<b>${MOTST[j].n}</b>${j > n ? "<small>Låst</small>" : St[j] ? stjarnor(St[j]) : "<small>Nästa</small>"}</button>`,
    ).join("")}</div></section>`;
  }).join("");
  $("kad").innerHTML = segs(
    KARD.map(([t], d) => [t, d]),
    k.d,
  );
  $("kadt").textContent = `Motståndarna går från snitt ${KARD[k.d][1]} till ${KARD[k.d][2]}. Varje svårighet har sina egna stjärnor.`;
  $("kapa").hidden = !M;
  if (M) $("kapa").textContent = `Fortsätt matchen mot ${M.names[1]}`;
  $("nocam").innerHTML = manual(a.g);
  $("camw").textContent = "Starta med kamera";
  $("cam").disabled = $("nocam").disabled = false;
  $("need").hidden = $("fresh").hidden = true;
}
$("kav").onclick = (e) => {
  const j = e.target.closest("[data-j]")?.dataset.j;
  if (j == null) return;
  Karriar.val = +j;
  setup();
  $("v-karriar").scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" });
};
$("kad").onclick = (e) => {
  const d = e.target.dataset.v;
  if (d == null) return;
  change(() => {
    Karriar.min().d = +d;
    Karriar.val = null;
  });
};
$("kapa").onclick = () => go("paused");
