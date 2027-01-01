// ===== Veckans topplista och dueller mellan vänner =====
// Varje mobil räknar ut sin egen vecka från de sparade matcherna och lägger den på kontot. Vännerna läser den.
// En duell är en övning som två vänner kastar var för sig, när det passar. De har ett försök var på sig i en vecka.
const OVNING = ["bob", "outs", "high", "clock"], // går att tävla i: samma villkor för alla
  VECKA = 7 * 864e5;
// Måndagen i veckan, som 2026-12-28. n: så många veckor bort
const monday = (t = Date.now(), n = 0) => {
  const d = new Date(t);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 7 * n);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, "0")).join("-");
};
const Topp = {
  tab: "s",
  ok: false, // reglerna i databasen tillåter det
  // nyckel: [rubrik, vad som står under siffran, minst så många pilar]
  TABS: {
    s: ["Snitt", "i snitt", 45],
    m: ["180", "gånger 180"],
    o: ["Utgång", "högsta utgång"],
    v: ["Vinster", "vunna matcher"],
    e: ["Övning", ""],
  },
  // Veckans övning är samma för alla
  drill: (w) => OVNING[Math.floor(Date.parse(w + "T12:00:00Z") / VECKA) % OVNING.length],
  low: (g) => !!MODES[g].low,
  // En spelares vecka, från matcherna
  week(all, n, w) {
    const L = all.filter((r) => monday(r.date) === w && seat(r, n) >= 0),
      a = Stats.total(
        L.filter((r) => isX01(r.game)),
        n,
      ),
      g = this.drill(w),
      E = L.filter((r) => r.game === g && r.won >= 0 && r.score)
        .map((r) => r.score[seat(r, n)])
        .filter((v) => v != null),
      q = { w };
    if (a.darts) Object.assign(q, { d: a.darts, s: Math.min(180, Math.round(avg(a) * 10) / 10) });
    if (a.b[5]) q.m = a.b[5];
    if (a.hiOut) q.o = a.hiOut;
    const v = L.filter((r) => r.won >= 0 && r.won === seat(r, n) && r.names.length > 1 && !r.bots?.some((b) => b)).length;
    if (v) q.v = v;
    if (E.length) q.e = (this.low(g) ? Math.min : Math.max)(...E);
    return q;
  },
  // Lägg min vecka på kontot, om den har ändrats
  async post(all) {
    const n = Moln.me.name,
      now = Moln.now(),
      q = { ...this.week(all, n, monday(now)), p: this.week(all, n, monday(now, -1)) },
      s = JSON.stringify(q);
    this.mine = q;
    if (s === this.sent) return;
    await Moln.put("week/" + Moln.uid, q);
    this.sent = s;
    this.ok = true;
  },
  // Alla i listan: jag och vännerna. was: förra veckan
  rows(tab, was) {
    const w = monday(Moln.now(), was ? -1 : 0),
      pickW = (q) => [q, q?.p].find((x) => x?.w === w),
      [, , min] = this.TABS[tab],
      low = tab === "e" && this.low(this.drill(w));
    return [
      { id: "", name: Moln.me.name, f: Moln.me.f, q: pickW(this.mine) },
      ...[...Moln.friends].filter(([, f]) => f.name && !f.gone).map(([id, f]) => ({ id, name: f.name, f: f.f, q: pickW(f.week) })),
    ]
      .map((r) => {
        const v = r.q?.[tab];
        return { ...r, v: Number.isFinite(v) && !(min && !(r.q.d >= min)) ? v : null, d: cleanInt(r.q?.d, 0, 1e6) };
      })
      .sort((a, b) => (a.v == null) - (b.v == null) || (low ? a.v - b.v : b.v - a.v) || a.name.localeCompare(b.name, "sv"));
  },
  // Min plats i listan på snitt, till raden under Online
  sub() {
    const R = this.rows("s").filter((r) => r.v != null),
      i = R.findIndex((r) => !r.id);
    return i < 0
      ? "Vem är bäst den här veckan?"
      : R.length < 2
        ? "Du är först ut den här veckan"
        : `Du ligger ${i + 1}:a av ${R.length} den här veckan`;
  },
};

// ---------- Dueller ----------
const Duell = {
  pair: (id) => [Moln.uid, id].sort().join("_"),
  // Min syn på en duell: {id, name, g, mitt, ditt, turn, done, won, t}
  of(id) {
    const f = Moln.friends.get(id),
      q = f?.duel;
    if (!q || !OVNING.includes(q.g)) return null;
    const num = (v) => (Number.isFinite(v) ? v : null),
      mitt = num(q.r?.[Moln.uid] ?? S.duell?.find((x) => x.id === id && x.t === q.t)?.v),
      ditt = num(q.r?.[id]),
      over = Moln.now() - q.t > VECKA,
      both = mitt != null && ditt != null;
    const d = { id, name: f.name, f: f.f, g: q.g, t: q.t, mitt, ditt, by: q.by, turn: mitt == null && !over, over, done: both || over };
    d.won = both ? Math.sign((mitt - ditt) * (Topp.low(q.g) ? -1 : 1)) : mitt != null ? 1 : ditt != null ? -1 : 0;
    return d;
  },
  all() {
    return [...Moln.friends.keys()]
      .map((id) => this.of(id))
      .filter(Boolean)
      .sort((a, b) => b.turn - a.turn || a.done - b.done || b.t - a.t);
  },
  // De som väntar på mig: den andra började, eller har redan kastat
  mine() {
    return this.all().filter((d) => d.turn && (d.by !== Moln.uid || d.ditt != null));
  },
  start(id, g) {
    const [a, b] = [Moln.uid, id].sort();
    return Moln.put("duels/" + this.pair(id), { a, b, by: Moln.uid, g, t: FB.serverTimestamp() }).then(
      () => void Notis.send(id, "duell", gname(g)),
    );
  },
  drop: (id) => Moln.del("duels/" + Duell.pair(id)),
  // Till uppställningen för övningen. Matchen märks, så att resultatet hamnar i duellen.
  play(d) {
    if (Net.on) Net.leave();
    S.tab = "train";
    S.train = d.g;
    const i = S.names.findIndex((n, j) => !S.bots[j] && key(n) === key(Moln.me.name));
    if (i >= 0) S.me = i;
    else S.names[trainee()] = Moln.me.name;
    this.next = { id: d.id, t: d.t, g: d.g };
    save();
    go("lobby");
  },
  // Den nya matchen är duellen, om det är samma övning som valdes
  mark(M) {
    if (this.next?.g === M.game && M.names.length === 1 && key(M.names[0]) === key(Moln.me?.name || ""))
      M.duell = { id: this.next.id, t: this.next.t };
    this.next = null;
  },
  // Övningen är klar. Resultatet sparas här och skickas när mobilen är uppkopplad igen.
  // Den som inte tog sig runt har inget resultat, och får sämsta tänkbara.
  finish(M, score) {
    if (!M.duell || M.duell.v === score) return;
    M.duell.v = score;
    S.duell = [...(S.duell || []).filter((x) => x.id !== M.duell.id), { id: M.duell.id, t: M.duell.t, v: score, u: Moln.uid }].slice(-20);
    save();
  },
  async flush() {
    for (const x of S.duell || []) {
      if (x.u !== Moln.uid) continue;
      const p = "duels/" + this.pair(x.id),
        q = await Moln.get(p).catch(() => null);
      if (q?.t === x.t && q.r?.[Moln.uid] == null) {
        await Moln.put(`${p}/r/${Moln.uid}`, x.v);
        Notis.send(x.id, "kastat");
      }
      S.duell = S.duell.filter((y) => y !== x);
      save();
    }
  },
};
const poang = (g, v) => `${minus(v)}${Topp.low(g) ? " pilar" : ""}`;
function duelText(d) {
  if (d.done) {
    if (d.mitt == null && d.ditt == null) return "Ingen hann kasta den här veckan.";
    if (d.mitt == null) return `Tiden gick ut. ${d.name} fick ${poang(d.g, d.ditt)}.`;
    if (d.ditt == null) return `${d.name} hann inte kasta. Du vann med ${poang(d.g, d.mitt)}.`;
    return `${d.won > 0 ? "Du vann" : d.won ? `${d.name} vann` : "Det blev lika"}, ${minus(d.won < 0 ? d.ditt : d.mitt)} mot ${poang(d.g, d.won < 0 ? d.mitt : d.ditt)}.`;
  }
  const left = Math.max(1, Math.ceil((VECKA - (Moln.now() - d.t)) / 864e5)),
    dagar = left === 1 ? "Sista dagen" : `${left} dagar kvar`;
  if (d.turn) return d.ditt != null ? `${d.name} fick ${poang(d.g, d.ditt)}. ${dagar}.` : `Ingen har kastat än. ${dagar}.`;
  return `Du fick ${poang(d.g, d.mitt)}. Väntar på ${d.name}. ${dagar}.`;
}

// ---------- Sidan ----------
const nth = (n) => n + (n % 10 === 1 || n % 10 === 2 ? (n % 100 > 10 && n % 100 < 13 ? ":e" : ":a") : ":e");
function drawTopp() {
  if (Moln.state !== "inne") return goMoln("topp");
  const T = Topp.TABS,
    tab = Topp.tab,
    w = monday(Moln.now()),
    g = Topp.drill(w),
    low = tab === "e" && Topp.low(g),
    R = Topp.rows(tab),
    best = R[0]?.v,
    was = Topp.rows(tab, true)[0],
    show = (v) => (tab === "s" ? nr(v) : minus(v));
  $("tseg").innerHTML = segs(
    Object.entries(T).map(([k, [t]]) => [t, k]),
    tab,
  );
  $("tlead").innerHTML =
    tab === "e"
      ? `<div class="games"><button id="tov">${gamePic(g)}<span><b>${gname(g)}</b><small>Veckans övning. Ditt bästa resultat räknas.</small></span></button></div>`
      : "";
  let place = 0;
  $("tlist").innerHTML = R.map((r, i) => {
    if (r.v != null && (i === 0 || r.v !== R[i - 1].v)) place = i + 1;
    // vattnet visar hur nära ledaren man är
    const part = r.v == null ? 0 : low ? best / Math.max(r.v, 1) : best > 0 ? Math.max(0, r.v) / best : 0;
    return `<div class="pool f${cleanInt(r.f, 0, 5)}${r.id ? "" : " jag"}">${pool(part * 0.8)}<i>${r.v == null ? "–" : place}</i><span><b>${esc(r.name)}</b><small>${
      r.v == null
        ? tab === "s" && r.d
          ? `${r.d} av ${T.s[2]} pilar`
          : "Inget än"
        : r.id
          ? tab === "s"
            ? `${r.d} pilar`
            : T[tab][1]
          : "Du"
    }</small></span><strong>${r.v == null ? "" : show(r.v)}</strong></div>`;
  }).join("");
  $("tinfo").textContent = [
    was?.v != null && `Förra veckan vann ${was.id ? was.name : "du"} med ${show(was.v)}.`,
    tab === "s" && `Man är med i listan efter ${T.s[2]} pilar i 301, 501 eller 701.`,
    tab === "v" && "Matcher mot datorn räknas inte.",
    "Listan börjar om på måndag.",
  ]
    .filter(Boolean)
    .join(" ");
  const D = Duell.all();
  $("tduell").innerHTML =
    ligaKort() +
    `<h3>Dueller</h3>` +
    (Moln.friends.size
      ? (D.length
          ? D.map(
              (d) =>
                `<div class="du${d.turn ? " min" : ""}">${gamePic(d.g)}<span><b>${esc(d.name)}</b><small>${esc(gname(d.g))}. ${esc(duelText(d))}</small></span>${
                  d.turn
                    ? `<button class="go" data-spela="${d.id}">Kasta</button>`
                    : d.done
                      ? `<button data-ny="${d.id}">Ny duell</button>`
                      : ""
                }</div>`,
            ).join("")
          : `<p class="none">Utmana en vän i en övning. Ni kastar var för sig när ni har tid, och har ett försök var.</p>`) +
        `<button id="tny">Starta en duell</button>`
      : `<p class="none">Lägg till en vän först, så kan ni tävla här.</p><button id="tvan">Lägg till en vän</button>`);
}
$("tseg").onclick = (e) => {
  const v = e.target.closest("[data-v]")?.dataset.v;
  if (!v) return;
  Topp.tab = v;
  drawTopp();
};
$("tlead").onclick = (e) => {
  if (!e.target.closest("#tov")) return;
  S.tab = "train";
  S.train = Topp.drill(monday(Moln.now()));
  Duell.next = null;
  save();
  go("lobby");
};
$("tduell").onclick = (e) => {
  const b = e.target.closest("button"),
    { spela: s, ny, liga } = b?.dataset || {};
  if (liga) {
    Liga.cur = liga;
    return go("liga");
  }
  if (b?.id === "lny") return openNyLiga();
  if (s) Duell.play(Duell.of(s));
  else if (ny) openDuel(ny);
  else if (b?.id === "tny") openDuel();
  else if (b?.id === "tvan") go("vanner");
};
// Välj vem och vad
let duVem = "";
function openDuel(id) {
  const F = [...Moln.friends].filter(([, f]) => f.name && !f.gone);
  duVem = id || (F.length === 1 ? F[0][0] : "");
  drawDuel();
  $("dual").showModal();
}
function drawDuel() {
  const F = [...Moln.friends].filter(([, f]) => f.name && !f.gone),
    f = Moln.friends.get(duVem),
    d = f && Duell.of(duVem);
  $("duerr").hidden = true;
  $("dut").textContent = f ? `Duell mot ${f.name}` : "Vem ska du möta?";
  $("dup").textContent = !f
    ? "Välj en vän."
    : d && !d.done
      ? `Ni har redan en duell i ${gname(d.g)}. Avsluta den först.`
      : "Välj övning. Ni har ett försök var och en vecka på er. Bäst resultat vinner.";
  $("dul").innerHTML = !f
    ? F.map(([id, q]) => `<button data-vem="${id}">${flightTile(q)}<span><b>${esc(q.name)}</b></span></button>`).join("")
    : d && !d.done
      ? ""
      : OVNING.map(
          (g) => `<button data-g="${g}">${gamePic(g)}<span><b>${gname(g)}</b><small>${esc(MODES[g].short)}</small></span></button>`,
        ).join("");
  $("dubort").hidden = !(d && !d.done);
}
$("dul").onclick = (e) => {
  const b = e.target.closest("button"),
    { vem: v, g } = b?.dataset || {};
  if (v) {
    duVem = v;
    drawDuel();
  }
  if (g)
    busy(b, $("duerr"), () => Duell.start(duVem, g)).then((ok) => {
      if (!ok) return;
      $("dual").close();
      go("topp");
    });
};
$("dubort").onclick = () =>
  busy($("dubort"), $("duerr"), () => Duell.drop(duVem)).then((ok) => {
    if (ok) drawDuel();
  });
$("tpic").outerHTML = gamePic("topp");
