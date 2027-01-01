// ===== Märken att samla =====
// Allt räknas ur de sparade matcherna, så märkena följer med till en ny mobil. Ordningen får inte ändras:
// platsen i listan är också biten i talet som vännerna ser (users/<id>/m). Nya märken läggs sist.
const MARKEN = [
  { id: "vinst", s: "1", n: "Första vinsten", h: "Vinn en match", v: (q) => q.wins, of: 1, f: 3 },
  { id: "ton", s: "100", n: "Hundra", h: "Få minst 100 på en runda", v: (q) => q.hi, of: 100, f: 1 },
  { id: "140", s: "140", n: "Nästan där", h: "Få minst 140 på en runda", v: (q) => q.hi, of: 140, f: 1 },
  { id: "180", s: "180", n: "Första 180", h: "Få 180 på en runda", v: (q) => q.hi, of: 180, f: 0 },
  { id: "tio180", s: "10x", n: "Tio 180", h: "Få 180 tio gånger", v: (q) => q.b[5], of: 10, f: 0, step: 1 },
  { id: "ut50", s: "50", n: "Bra stängt", h: "Gå ut på minst 50", v: (q) => q.hiOut, of: 50, f: 3 },
  { id: "ut100", s: "100", n: "Hundra ut", h: "Gå ut på minst 100", v: (q) => q.hiOut, of: 100, f: 3 },
  { id: "ut170", s: "170", n: "Högsta utgången", h: "Gå ut på 170", v: (q) => q.hiOut, of: 170, f: 0 },
  { id: "leg30", s: "30", n: "Snabbt leg", h: "Vinn ett leg i 501 på högst 30 pilar", v: (q) => q.best["501"] || 0, of: 30, low: 1, f: 2 },
  { id: "leg21", s: "21", n: "Proffsleg", h: "Vinn ett leg i 501 på högst 21 pilar", v: (q) => q.best["501"] || 0, of: 21, low: 1, f: 0 },
  { id: "snitt50", s: "50", n: "Snitt 50", h: "Snitta minst 50 i en match", v: (q) => q.top, of: 50, f: 2 },
  { id: "snitt70", s: "70", n: "Snitt 70", h: "Snitta minst 70 i en match", v: (q) => q.top, of: 70, f: 0 },
  { id: "rad3", s: "3", n: "Tre i rad", h: "Vinn tre matcher i rad", v: (q) => q.row, of: 3, f: 4, step: 1 },
  { id: "rad10", s: "10", n: "Tio i rad", h: "Vinn tio matcher i rad", v: (q) => q.row, of: 10, f: 4, step: 1 },
  { id: "bull", s: "Bull", n: "Mitt i prick", h: "Avsluta ett leg på bull", v: (q) => q.bull, of: 1, f: 0 },
  { id: "dubblar", s: "D20", n: "Alla dubblar", h: "Avsluta på alla dubblar från 1 till 20", v: (q) => q.dbls, of: 20, f: 3, step: 1 },
  { id: "dator", s: "Bot", n: "Datorn slagen", h: "Slå datorn på den svåraste nivån", v: (q) => q.bot, of: 1, f: 5 },
  { id: "hundra", s: "100", n: "Stamgäst", h: "Spela hundra matcher", v: (q) => q.n, of: 100, f: 5, step: 1 },
  { id: "cricket", s: "15+", n: "Cricketvinst", h: "Vinn en match i Cricket", v: (q) => q.cricket, of: 1, f: 2 },
  { id: "dagar", s: "7", n: "Hela veckan", h: "Spela sju dagar i rad", v: (q) => q.days, of: 7, f: 4, step: 1 },
  {
    id: "pass10",
    s: "10",
    n: "Tio pass",
    h: "Gör tio träningspass",
    v: () => (S.trh || []).filter((p) => p.n === key(jag())).length,
    of: 10,
    f: 1,
    step: 1,
  },
  { id: "liga", s: "1:a", n: "Ligamästare", h: "Vinn en liga med dina vänner", v: () => S.lvann?.length || 0, of: 1, f: 2 },
  { id: "krog", s: "Pub", n: "Krogens kung", h: "Slå Roger på Stamkrogen i karriären", v: () => karMax(), of: 3, f: 0 },
  { id: "sm", s: "SM", n: "Svensk mästare", h: "Vinn Svenska mästerskapet i karriären", v: () => karMax(), of: 12, f: 2 },
  { id: "vm", s: "VM", n: "Världsmästare", h: "Vinn VM-finalen i karriären", v: () => karMax(), of: 18, f: 0 },
];
// Så många matcher i karriären som spelaren har vunnit, på den svårighet där det gått bäst
const karMax = () => Math.max(0, ...(S.kar?.[key(jag())]?.s || []).map((s) => s.filter(Boolean).length));
const Marken = {
  from: "konto",
  // Allt som märkena behöver, för spelaren n
  sum(all, n) {
    const L = all.filter((r) => seat(r, n) >= 0).sort((a, b) => a.date - b.date),
      q = { ...Stats.total(L, n), wins: 0, row: 0, bull: 0, bot: 0, cricket: 0, top: 0, days: 0, n: 0 };
    let row = 0,
      run = 0,
      last = 0;
    const outs = new Set();
    for (const r of L) {
      const i = seat(r, n);
      for (const l of r.legs) {
        const d = l.w === i && isX01(r.game) && r.out === "double" && l.t.at(-1)?.[1].at(-1);
        if (!d || d[4] || d[1] !== 2) continue;
        if (d[0] === 25) q.bull = 1;
        else outs.add(d[0]);
      }
      if (isX01(r.game)) {
        const a = Stats.total([r], n);
        if (a.darts >= 30) q.top = Math.max(q.top, avg(a));
      }
      if (r.won >= 0) q.n++;
      if (r.won >= 0 && r.names.length > 1) {
        const w = samma(r, r.won, i);
        row = w ? row + 1 : 0;
        q.row = Math.max(q.row, row);
        if (w) {
          q.wins++;
          if (r.game === "cricket") q.cricket = 1;
          if (r.bots?.some((b) => b === 90)) q.bot = 1;
        }
      }
      const d = Math.round(new Date(r.date).setHours(12, 0, 0, 0) / 864e5);
      if (d !== last) run = d === last + 1 ? run + 1 : 1;
      last = d;
      q.days = Math.max(q.days, run);
    }
    q.dbls = outs.size;
    return q;
  },
  has: (m, q) => (m.low ? m.v(q) > 0 && m.v(q) <= m.of : m.v(q) >= m.of),
  // Räkna om. Svarar med de märken som är nya. Ett märke man har fått tas aldrig tillbaka.
  check() {
    const n = jag();
    if (unnamed(n)) return [];
    const first = !S.mk || S.mkn !== key(n);
    if (first) {
      S.mk = {};
      S.mkn = key(n);
    }
    this.q = this.sum(past, n);
    const fresh = MARKEN.filter((m) => !S.mk[m.id] && this.has(m, this.q));
    for (const m of fresh) S.mk[m.id] = Date.now();
    if (fresh.length || first) save();
    return first ? [] : fresh;
  },
  mask: () => MARKEN.reduce((s, m, i) => s + (S.mk?.[m.id] ? 2 ** i : 0), 0),
  // Vännens märken, ur talet på kontot
  of: (v) => (Number.isInteger(v) && v > 0 ? MARKEN.filter((_, i) => Math.floor(v / 2 ** i) % 2) : []),
  // Ett märke: en liten dartring med talet i mitten
  art(m, on = true) {
    const o = 2 * Math.PI * 42,
      z = [0, 46, 46, 34, 26][m.s.length] || 26;
    return `<svg class="mk1 f${m.f}${on ? "" : " las"}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="49" class="b"/><circle cx="50" cy="50" r="42" class="r"/><circle cx="50" cy="50" r="42" class="s" stroke-dasharray="${o / 20}" transform="rotate(-9 50 50)"/><circle cx="50" cy="50" r="35" class="m"/><text x="50" y="${50 + z * 0.36}" font-size="${z}" text-anchor="middle">${m.s}</text></svg>`;
  },
  // Raden på kontot och i statistiken
  strip() {
    const L = MARKEN.filter((m) => S.mk?.[m.id]).sort((a, b) => S.mk[b.id] - S.mk[a.id]);
    return `<button class="mkrad" data-act="marken"><span><b>Märken</b><small>${L.length ? `${L.length} av ${MARKEN.length}` : "Vinn en match, så får du ditt första"}</small></span><i>${(L.length
      ? L
      : MARKEN
    )
      .slice(0, 4)
      .map((m) => this.art(m, !!L.length))
      .join("")}</i></button>`;
  },
  open(from) {
    this.from = from;
    this.check();
    go("marken");
  },
};
function drawMarken() {
  const q = (Marken.q ||= Marken.sum(past, jag())),
    n = MARKEN.filter((m) => S.mk?.[m.id]).length;
  $("mkn").textContent = `${n} av ${MARKEN.length}`;
  $("mkl").innerHTML = MARKEN.map((m) => {
    const at = S.mk?.[m.id],
      v = m.v(q),
      left = at ? day(at) : m.step ? `${Math.min(v, m.of)} av ${m.of}` : v > 0 && m.of > 1 ? `Ditt bästa: ${Math.round(v)}` : "";
    return `<div class="${at ? "" : "las"}">${Marken.art(m, !!at)}<b>${m.n}</b><small>${m.h}</small>${left ? `<em>${left}</em>` : ""}</div>`;
  }).join("");
}
// Nya märken visas när leget är slut
function markWin() {
  const L = Marken.check();
  $("wmk").innerHTML = L.map((m) => `<div>${Marken.art(m)}<span><small>Nytt märke</small><b>${m.n}</b></span></div>`).join("");
}
