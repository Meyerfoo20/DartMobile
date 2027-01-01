// ===== Liga: några vänner möter varandra under ett par veckor, med tabell och slutspel =====
// Ligan ligger i databasen under leagues/<id>, och ligor/<jag>/<id> säger vilka jag är med i. Alla i ligan kan läsa den.
// Ett resultat skrivs av den av de två som räknade matchen, och går att ta bort av dem båda.
// Tabellen och slutspelet räknas ut på varje mobil från resultaten. Inget av det lagras.
const LIGAMAX = 8,
  DYGN = 864e5;
const Liga = {
  all: new Map(), // id -> ligan
  off: new Map(),
  ok: false, // reglerna i databasen tillåter det
  cur: "", // ligan som visas
  next: null, // matchen som ska börja: {l, k, a, b, at}
  listen() {
    const u = Moln.uid;
    Moln.get("ligor/" + u).then(
      () => {
        this.ok = true;
        Moln.draw();
      },
      () => {},
    );
    Moln.watch("ligor/" + u, (v) => {
      const ids = Object.keys(v || {});
      for (const id of this.off.keys()) if (!ids.includes(id)) this.drop(id);
      for (const id of ids) if (!this.off.has(id)) this.follow(id);
    });
    this.flush().catch(() => {});
  },
  follow(id) {
    const off = FB.onValue(
      Moln.at("leagues/" + id),
      (s) => {
        if (s.val()) {
          this.all.set(id, s.val());
          // märket för en vunnen liga finns kvar fast ligan tas bort
          if (this.of(id).champ === Moln.uid && !S.lvann?.includes(id)) {
            S.lvann = [...(S.lvann || []), id].slice(-30);
            save();
            Marken.check();
          }
        }
        Moln.draw();
      },
      // ligan är borttagen, och då får ingen läsa den längre. Städa bort min rad.
      () => this.off.get(id) === off && Moln.del(`ligor/${Moln.uid}/${id}`).catch(() => {}),
    );
    this.off.set(id, off);
    Moln.subs.push(off);
  },
  drop(id) {
    this.off.get(id)?.();
    this.off.delete(id);
    this.all.delete(id);
    Moln.draw();
  },
  reset() {
    this.all.clear();
    this.off.clear();
    this.ok = false;
  },
  async make({ n, ids, g, L, weeks, x }) {
    const u = Moln.uid,
      id = FB.push(Moln.at("leagues")).key,
      me = Moln.me,
      p = { [u]: { n: me.name, f: cleanInt(me.f, 0, 5) } };
    for (const i of ids) p[i] = { n: Moln.friends.get(i).name, f: cleanInt(Moln.friends.get(i).f, 0, 5) };
    await FB.update(FB.ref(Moln.db), {
      ["leagues/" + id]: { by: u, n, g, L, x, t: FB.serverTimestamp(), end: Math.round(Moln.now() + weeks * 7 * DYGN), p },
      ...Object.fromEntries([u, ...ids].map((i) => [`ligor/${i}/${id}`, true])),
    });
    for (const i of ids) Notis.send(i, "liga", n);
    return id;
  },

  // ---------- Tabellen ----------
  key: (a, b, x) => [a, b].sort().join("_") + (x > 1 ? "_" + x : ""),
  // Allt som visas om en ligan: spelarna, matcherna, tabellen och slutspelet
  of(id) {
    const q = this.all.get(id);
    if (!q) return null;
    const now = Moln.now(),
      R = q.r || {},
      P = Object.entries(q.p || {})
        .filter(([, p]) => !p.ut)
        .map(([u, p]) => ({ u, n: cleanName(p.n) || "Spelare", f: cleanInt(p.f, 0, 5), s: 0, v: 0, p: 0, d: 0, l: 0, sum: 0, many: 0 })),
      by = new Map(P.map((p) => [p.u, p])),
      M = [];
    for (let x = 1; x <= (q.x === 2 ? 2 : 1); x++)
      for (let i = 0; i < P.length; i++)
        for (let j = i + 1; j < P.length; j++) {
          const k = this.key(P[i].u, P[j].u, x),
            r = this.clean(R[k], P[i].u, P[j].u);
          M.push({ k, a: P[i].u, b: P[j].u, r });
          if (!r) continue;
          for (const [me, mine, yours, s] of [
            [by.get(r.a), r.la, r.lb, r.sa],
            [by.get(r.b), r.lb, r.la, r.sb],
          ]) {
            me.s++;
            me.v += r.w === me.u ? 1 : 0;
            me.p += r.w === me.u ? 2 : 0;
            me.d += mine - yours;
            me.l += mine;
            if (s) ((me.sum += s), me.many++);
          }
        }
    const T = [...P].sort(
        (a, b) => b.p - a.p || b.d - a.d || b.l - a.l || b.sum / (b.many || 1) - a.sum / (a.many || 1) || a.n.localeCompare(b.n, "sv"),
      ),
      played = M.filter((m) => m.r).length,
      done = M.length > 0 && (played === M.length || now > q.end),
      // när gruppspelet tog slut
      at = played === M.length ? Math.max(q.t, ...M.map((m) => m.r.t)) : q.end,
      F = [];
    let champ = null;
    if (done && played) {
      const win = (m, late) => {
        m.r = this.clean(R[m.k], m.a, m.b);
        // den som inte hinner spela åker ut: den som kom högst i tabellen går vidare
        m.wo = !m.r && now > late;
        m.late = late;
        m.w = m.r?.w || (m.wo ? [m.a, m.b].sort((a, b) => T.findIndex((p) => p.u === a) - T.findIndex((p) => p.u === b))[0] : null);
        F.push(m);
        return m.w;
      };
      let a = T[0]?.u,
        b = T[1]?.u;
      if (T.length > 3) {
        a = win({ k: "s1", t: "Semifinal", a: T[0].u, b: T[3].u }, at + 7 * DYGN);
        b = win({ k: "s2", t: "Semifinal", a: T[1].u, b: T[2].u }, at + 7 * DYGN);
      }
      if (a && b && T.length > 1) champ = win({ k: "f", t: "Final", a, b }, at + 14 * DYGN);
    }
    return { id, q, P: by, T, M, F, played, done, champ, open: !done };
  },
  // Ett resultat från databasen, om det hör till de två spelarna
  clean(r, a, b) {
    if (!r || [r.a, r.b].sort().join() !== [a, b].sort().join() || (r.w !== a && r.w !== b)) return null;
    const num = (v) => (Number.isFinite(v) ? Math.max(0, Math.min(180, v)) : 0);
    return {
      a: r.a,
      b: r.b,
      w: r.w,
      la: cleanInt(r.la, 0, 20),
      lb: cleanInt(r.lb, 0, 20),
      sa: num(r.sa),
      sb: num(r.sb),
      t: +r.t || 0,
      by: r.by,
    };
  },
  // Mina matcher som går att spela nu
  mine: (V) => [...V.F, ...(V.open ? V.M : [])].filter((m) => !m.r && !m.wo && (m.a === Moln.uid || m.b === Moln.uid)),

  // ---------- Spela en ligamatch ----------
  foe: (m) => (m.a === Moln.uid ? m.b : m.a),
  play(V, m, far) {
    const u = Moln.uid,
      o = V.P.get(this.foe(m));
    if (Net.on) Net.leave();
    this.next = { l: V.id, k: m.k, a: u, b: o.u, n: o.n, g: V.q.g, L: V.q.L, at: Date.now() };
    Object.assign(S, { tab: "match", game: V.q.g, out: "double", needL: V.q.L, needS: 1 });
    if (far) return spela(() => Moln.host({ kind: "vän", id: o.u, name: o.n }));
    useTeam("match");
    const fl = [cleanInt(Moln.me.f, 0, 5), o.f];
    if (fl[0] === fl[1]) fl[1] = (fl[1] + 1) % FLIGHTS.length;
    Object.assign(S, {
      names: [Moln.me.name, o.n],
      bots: [0, 0],
      me: null,
      fl: [...fl, ...FLIGHTS.map((_, i) => i).filter((i) => !fl.includes(i))],
    });
    save();
    go("lobby");
  },
  // Är matchen som börjar den som valdes? Spelarna, spelet och längden ska stämma.
  mark(M) {
    const q = this.next;
    if (
      !q ||
      Date.now() - q.at > 36e5 ||
      M.names.length !== 2 ||
      M.bots?.some((b) => b) ||
      M.game !== q.g ||
      M.needL !== q.L ||
      M.needS !== 1 ||
      M.out !== "double"
    )
      return;
    const id = M.names.map((n, i) => M.net?.acc?.[i] || (key(n) === key(Moln.me?.name || "") ? q.a : key(n) === key(q.n) ? q.b : ""));
    if ([...id].sort().join() === [q.a, q.b].sort().join()) M.liga = { l: q.l, k: q.k, p: id };
  },
  // Inför start: säg att det är en ligamatch, eller att reglerna inte stämmer längre
  tell() {
    const q = this.next;
    if (!q || Date.now() - q.at > 36e5) return;
    const same = S.game === q.g && S.needL === q.L && S.needS === 1 && S.out === "double";
    $("gsub").textContent = same
      ? `Ligamatch mot ${q.n}. Först till ${q.L} leg, och resultatet räknas i tabellen.`
      : "Reglerna är ändrade, så den här matchen räknas inte i ligan.";
  },
  // Matchen är slut. Resultatet sparas här och skickas när mobilen är uppkopplad igen.
  finish(M, R) {
    const q = M.liga;
    if (!q || R.won < 0 || q.sent) return "";
    q.sent = 1;
    this.next = null;
    const P = R.names.map((_, i) => {
        const a = blank();
        R.legs.forEach((l) => addLeg(a, R, l, i));
        return { l: R.legs.filter((l) => l.w === i).length, s: Math.round(Math.min(180, avg(a) || 0) * 10) / 10 };
      }),
      r = { a: q.p[0], b: q.p[1], w: q.p[R.won], la: P[0].l, lb: P[1].l, sa: P[0].s, sb: P[1].s };
    S.liga = [...(S.liga || []).filter((x) => x.l !== q.l || x.k !== q.k), { l: q.l, k: q.k, u: Moln.uid, r }].slice(-20);
    save();
    this.flush().catch(() => {});
    return "Resultatet är med i ligan. ";
  },
  async flush() {
    for (const x of S.liga || []) {
      if (x.u !== Moln.uid || !Moln.up || Moln.off) continue;
      const p = `leagues/${x.l}/r/${x.k}`,
        old = await Moln.get(p).catch(() => null);
      if (!old) {
        const err = await Moln.put(p, { ...x.r, by: Moln.uid, t: FB.serverTimestamp() }).then(
          () => null,
          (e) => e,
        );
        if (err && !/permission/i.test(String(err.code || err.message))) return; // nätet: provar igen senare
      }
      S.liga = S.liga.filter((y) => y !== x);
      save();
    }
  },
  undo: (l, k) => Moln.del(`leagues/${l}/r/${k}`),
  async leave(id) {
    const u = Moln.uid;
    if (this.all.get(id)?.by === u) await Moln.del("leagues/" + id);
    else await Moln.put(`leagues/${id}/p/${u}/ut`, true).catch(() => {});
    await Moln.del(`ligor/${u}/${id}`);
  },
  // Vad som händer i ligan, på en rad
  line(V) {
    if (V.champ) return `${V.champ === Moln.uid ? "Du" : V.P.get(V.champ)?.n || "Någon"} vann ligan`;
    const me = V.T.findIndex((p) => p.u === Moln.uid),
      n = this.mine(V).length;
    if (V.done) return V.played ? (n ? "Du är i slutspel" : "Slutspel pågår") : "Ingen hann spela";
    return `${V.played ? `Du ligger ${nth(me + 1)} av ${V.T.length}` : `${V.T.length} spelare`}, ${n ? `${n} ${n === 1 ? "match" : "matcher"} kvar` : "du har spelat klart"}`;
  },
};

// ---------- På topplistans sida ----------
function ligaKort() {
  if (!Liga.ok) return "";
  const L = [...Liga.all.keys()].map((id) => Liga.of(id)).sort((a, b) => !!a.champ - !!b.champ || b.q.t - a.q.t);
  return `<h3>Ligor</h3>${L.map((V) => `<div class="du"><button class="lik" data-liga="${V.id}">${gamePic("cup")}<span><b>${esc(cleanLiga(V.q.n))}</b><small>${esc(Liga.line(V))}</small></span></button></div>`).join("")}${
    L.length ? "" : `<p class="none">Alla möter alla under ett par veckor. Sedan blir det slutspel.</p>`
  }<button id="lny">Starta en liga</button>`;
}
const cleanLiga = (n) =>
  String(n ?? "")
    .replace(/[\u0000-\u001f<>]/g, "")
    .trim()
    .slice(0, 20) || "Ligan";

// ---------- Ligans sida ----------
function drawLiga() {
  if (Moln.state !== "inne") return goMoln("topp");
  const V = Liga.of(Liga.cur);
  $("lit").textContent = V ? cleanLiga(V.q.n) : "Ligan";
  if (!V) {
    $("lib").innerHTML = `<p class="none">Ligan finns inte längre.</p>`;
    return;
  }
  const u = Moln.uid,
    name = (id) => esc(V.P.get(id)?.n || "–"),
    left = Math.ceil((V.q.end - Moln.now()) / DYGN),
    row = (m) => {
      const ja = !m.r && !m.wo && (m.a === u || m.b === u) && (V.open || V.F.includes(m)),
        r = m.r,
        [a, b] = r ? [r.a, r.b] : [m.a, m.b],
        egen = r && (a === u || b === u);
      return `<div class="lm${ja ? " min" : ""}"><span>${m.t ? `<small>${m.t}</small>` : ""}<b class="${r && r.w !== a ? "ute" : ""}">${name(a)}</b><b class="${r && r.w !== b ? "ute" : ""}">${name(b)}</b></span>${
        r
          ? `<i><b>${r.la}</b><b>${r.lb}</b></i>${egen ? `<button class="ic" data-bort="${m.k}" aria-label="Ta bort resultatet"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ""}`
          : m.wo
            ? `<em>${name(m.w)} vidare</em>`
            : ja
              ? `<button class="go" data-spela="${m.k}">Spela</button>`
              : `<em>${m.late ? `senast ${day(m.late)}` : "Inte spelad"}</em>`
      }</div>`;
    },
    mine = Liga.mine(V).filter((m) => !m.t),
    rest = V.M.filter((m) => !mine.includes(m) && (m.r || V.open)).sort((a, b) => (b.r?.t || 0) - (a.r?.t || 0));
  $("lib").innerHTML =
    `<p class="lead">${[
      V.champ ? Liga.line(V) : V.done ? Liga.line(V) : left > 1 ? `${left} dagar kvar` : "Sista dagen",
      `${V.played} av ${V.M.length} matcher spelade`,
    ].join(". ")}.</p>` +
    (V.champ
      ? `<div class="mast f${V.P.get(V.champ)?.f ?? 0}">${gamePic("cup", 1)}<b>${name(V.champ)}</b><small>vinner ligan</small></div>`
      : "") +
    (V.F.length
      ? `<h3>Slutspel</h3>${V.F.map(row).join("")}${V.T.length > 3 && V.F.length < 3 ? `<p class="none">Finalen spelas när båda semifinalerna är klara.</p>` : ""}`
      : "") +
    `<h3>Tabell</h3><table class="tab"><tr><th></th><th></th><th><abbr title="Spelade">S</abbr></th><th><abbr title="Vunna">V</abbr></th><th><abbr title="Skillnad i leg">+/−</abbr></th><th><abbr title="Poäng">P</abbr></th></tr>${V.T.map(
      (p, i) =>
        `<tr class="f${p.f}${p.u === u ? " jag" : ""}${i === (V.T.length > 3 ? 3 : 1) && i < V.T.length - 1 ? " streck" : ""}"><td><i>${i + 1}</i></td><th>${esc(p.n)}</th><td>${p.s}</td><td>${p.v}</td><td>${p.d > 0 ? "+" : ""}${minus(p.d)}</td><td><b>${p.p}</b></td></tr>`,
    ).join(
      "",
    )}</table><p class="tipr">${V.T.length > 3 ? "De fyra främsta" : "De två främsta"} går till ${V.T.length > 3 ? "slutspel" : "final"}. En vinst ger 2 poäng.</p>` +
    (mine.length ? `<h3>Dina matcher</h3>${mine.map(row).join("")}` : "") +
    (rest.length ? `<h3>${mine.length ? "Alla andra matcher" : "Matcher"}</h3>${rest.map(row).join("")}` : "") +
    `<p class="tipr">${gname(V.q.g)}, dubbel ut, först till ${V.q.L} leg.</p><button id="lut">${V.q.by === u ? "Ta bort ligan" : "Lämna ligan"}</button><p class="err" id="lierr" role="alert" hidden></p>`;
}
$("lib").onclick = (e) => {
  const b = e.target.closest("button"),
    V = Liga.of(Liga.cur);
  if (!b || !V) return;
  const sure = (t) => {
    if (b.dataset.sure) return true;
    b.dataset.sure = 1;
    const old = b.innerHTML;
    b.innerHTML = t;
    b.classList.add("sure");
    setTimeout(() => b.isConnected && ((b.innerHTML = old), delete b.dataset.sure, b.classList.remove("sure")), 3000);
    return false;
  };
  if (b.dataset.spela)
    return openLigaMatch(
      V,
      [...V.F, ...V.M].find((m) => m.k === b.dataset.spela),
    );
  if (b.dataset.bort && sure("Ta bort?")) busy(b, $("lierr"), () => Liga.undo(V.id, b.dataset.bort));
  if (b.id === "lut" && sure("Säker?")) busy(b, $("lierr"), () => Liga.leave(V.id)).then((ok) => ok && go("topp"));
};
// Var ska matchen spelas?
let liM = null;
function openLigaMatch(V, m) {
  const o = V.P.get(Liga.foe(m)),
    f = Moln.friends.get(o.u);
  liM = m;
  $("lsh").textContent = `Mot ${o.n}`;
  Notis.reach(o.u);
  const call = f && (f.on || (f.push && !f.play));
  $("lson").disabled = !call;
  $("lsonw").textContent = !f
    ? "Ni behöver vara vänner för att spela online"
    : call
      ? `${o.n} får en utmaning`
      : f.play
        ? `${o.n} spelar just nu`
        : `Går när ${o.n} är online`;
  $("lspel").showModal();
}
$("lshar").onclick = () => {
  $("lspel").close();
  const V = Liga.of(Liga.cur);
  if (V) Liga.play(V, liM, false);
};
$("lson").onclick = () => {
  $("lspel").close();
  const V = Liga.of(Liga.cur);
  if (V) Liga.play(V, liM, true);
};

// ---------- Starta en liga ----------
const nyL = { ids: new Set(), g: "501", L: 2, weeks: 4 };
function openNyLiga() {
  nyL.ids.clear();
  $("lnamn").value = "";
  $("lnerr").hidden = true;
  drawNyLiga();
  $("nyliga").showModal();
}
function drawNyLiga() {
  const F = [...Moln.friends].filter(([, f]) => f.name && !f.gone),
    n = nyL.ids.size + 1;
  $("lnv").innerHTML = F.length
    ? F.map(
        ([id, f]) => `<button data-id="${id}" class="f${cleanInt(f.f, 0, 5)}" aria-pressed="${nyL.ids.has(id)}">${esc(f.name)}</button>`,
      ).join("")
    : `<p class="none">Lägg till vänner först, så kan ni starta en liga.</p>`;
  $("lng").innerHTML = segs(
    [
      ["501", "501"],
      ["301", "301"],
    ],
    nyL.g,
  );
  $("lnl").innerHTML = segs(
    [
      ["1 leg", 1],
      ["2 leg", 2],
      ["3 leg", 3],
    ],
    nyL.L,
  );
  $("lnw").innerHTML = segs(
    [
      ["2 veckor", 2],
      ["4 veckor", 4],
      ["6 veckor", 6],
    ],
    nyL.weeks,
  );
  const x = n < 5 ? 2 : 1,
    many = ((n * (n - 1)) / 2) * x;
  $("lni").textContent =
    n < 3
      ? "Välj minst två vänner."
      : `${n} spelare, ${many} matcher. Alla möter alla ${x > 1 ? "två gånger" : "en gång"}, och ${n > 3 ? "de fyra främsta går till slutspel" : "de två främsta möts i final"}.`;
  $("lnok").disabled = n < 3;
}
$("nyliga").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const { id, v } = b.dataset;
  if (id) {
    if (nyL.ids.has(id)) nyL.ids.delete(id);
    else if (nyL.ids.size < LIGAMAX - 1) nyL.ids.add(id);
  } else if (v && b.parentElement.id === "lng") nyL.g = v;
  else if (v && b.parentElement.id === "lnl") nyL.L = +v;
  else if (v && b.parentElement.id === "lnw") nyL.weeks = +v;
  else return;
  drawNyLiga();
};
$("lnok").onclick = () => {
  const n = nyL.ids.size + 1;
  busy($("lnok"), $("lnerr"), async () => {
    Liga.cur = await Liga.make({
      n: cleanLiga($("lnamn").value),
      ids: [...nyL.ids],
      g: nyL.g,
      L: nyL.L,
      weeks: nyL.weeks,
      x: n < 5 ? 2 : 1,
    });
  }).then((ok) => {
    if (!ok) return;
    $("nyliga").close();
    go("liga");
  });
};
