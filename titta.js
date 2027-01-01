// ===== Kolla live på en väns match =====
// Mobilen som spelar är nedkopplad från databasen (se Moln.mode), så läget skickas som ett kort anrop efter varje pil.
// Bara vänner får läsa det, och det tas bort när matchen lämnas. Tavlan genom kameran sköter tv.js.
const LIVE = 20 * 60000; // har inget hänt på så länge räknas matchen inte som igång
const Titta = {
  id: "", // vännen jag kollar på
  M: null,
  no: false, // reglerna i databasen tillåter det inte än

  // ---------- Mobilen som spelar ----------
  may(M) {
    return (
      Moln.on &&
      Moln.state === "inne" &&
      Moln.user &&
      Moln.friends.size > 0 &&
      !S.dold &&
      !this.no &&
      !Net.remote &&
      seat(M, Moln.me.name) >= 0
    );
  },
  url: async () => {
    const { emulator, databaseURL } = FIREBASE,
      base = emulator ? "http://localhost:" + emulator.db : databaseURL;
    return `${base}/live/${Moln.uid}.json?print=silent&auth=${await Moln.user.getIdToken()}`;
  },
  // Kallas när matchen ritas om. Skickar högst en gång i taget, och alltid det senaste.
  send(M) {
    if (!this.may(M) || $("play").hidden || !started()) return;
    clearTimeout(this.t);
    this.t = setTimeout(() => this.put(), 500);
  },
  async put() {
    const M = S.match;
    if (this.busy || !M || $("play").hidden || !this.may(M)) return;
    const b = this.pack(M);
    if (b.m === this.sent && !Tv.fresh) return;
    this.busy = true;
    this.lit = true;
    Tv.fresh = false;
    try {
      // en liten bild på tavlan, om den får plats
      const pic = await Tv.still(M, 19500 - b.m.length).catch(() => null),
        m = pic ? `${b.m.slice(0, -1)},"b":${JSON.stringify(pic)}}` : b.m;
      const r = await fetch(await this.url(), { method: "PUT", body: JSON.stringify({ ...b, m, t: { ".sv": "timestamp" } }) });
      if (r.status === 401 || r.status === 403) this.no = true;
      else if (r.ok) this.sent = b.m;
    } catch {}
    this.busy = false;
    if (S.match && !$("play").hidden && this.sent !== b.m && !this.no) this.t = setTimeout(() => this.put(), 5000);
    else if (S.match) this.send(S.match); // hann något ändras medan det skickades?
  },
  pack(M) {
    const c = calc(M),
      { turns, done, lu, team, cup, net, duell, ...rest } = M,
      // vems tur det är, om rundan nyss har börjat, vid vilken mobil var och en står och var tavlorna går att se live
      now = { nu: turns.at(-1).p, ny: +!turns.at(-1).d.length, st: net?.st, tv: Array.from(Tv.ids, (x) => x || "") };
    return {
      h: JSON.stringify({ g: M.game, n: sidor(M, c).map(({ n }) => n.slice(0, 35)), s: sidor(M, c).map(({ i }) => short(M, c, i)) }).slice(
        0,
        400,
      ),
      m: JSON.stringify({ ...rest, fl: M.names.map((_, i) => fl(i)), T: pack(turns), ...now }),
    };
  },
  // Matchen lämnades: sluta visa den
  stop() {
    Chatt.end();
    clearTimeout(this.t);
    this.sent = "";
    if (!this.lit || !Moln.user) return;
    this.lit = false;
    this.url()
      .then((u) => fetch(u, { method: "DELETE" }))
      .catch(() => {});
  },

  // ---------- Vännen som kollar ----------
  open(id) {
    this.id = id;
    this.M = null;
    this.end = "";
    this.key = "";
    go("titta");
    this.off = Moln.watch("live/" + id, (v) => this.take(v));
    Chatt.join(id);
    Sound.prime();
  },
  close() {
    Chatt.part();
    if (!this.off) return;
    Tv.leave();
    this.off();
    Moln.subs = Moln.subs.filter((f) => f !== this.off);
    this.off = null;
    this.M = null;
    this.id = "";
  },
  take(v) {
    let M = null,
      R = null;
    try {
      R = v && JSON.parse(v.m);
      const T = R && roomTurns(unpack(R.T || []), R.names.length);
      M = R && cleanRoom(R);
      // en runda som just börjat har inga pilar och följer inte med
      if (M) M.turns = T?.length ? T : [{ p: starter(M), d: [] }];
    } catch {}
    if (M) {
      const c = calc(M);
      // rundan är slut och pilarna hämtade: nästa spelares tavla
      if (R.ny && c.win < 0 && M.turns.at(-1).d.length) M.turns.push({ p: cleanInt(R.nu, 0, M.names.length - 1), d: [] });
      else if (c.lock && c.win < 0) {
        M.turns.push({ p: nextUp(M, c), d: [] });
        M.wait = true;
      }
      this.M = M;
      this.t0 = v.t;
      this.end = "";
      this.st = M.names.map((_, i) => cleanInt(R.st?.[i], 0, SEATS - 1));
      Tv.watch((Array.isArray(R.tv) ? R.tv : []).slice(0, SEATS).map(cleanTv));
      Tv.take(R.b, cleanInt(R.b?.i, 0, SEATS - 1));
    } else this.end = this.M ? "slut" : "inget";
    if (view === "titta") drawTitta();
  },
};
// Ställningen med ett par tecken, till vänlistan
const short = (M, c, i) => String(c.X ? c.P[i].rem : (MODES[M.game]?.live?.(c.P[i]) ?? c.P[i].pts)).slice(0, 14);
// Rubriken från en väns match: {g, n, s}, eller null om den inte är igång
function liveOf(f) {
  if (f.on || !f.lh || !(Moln.now() - f.lt < LIVE)) return null;
  try {
    const q = JSON.parse(f.lh);
    if (!CLASSIC[q.g] && !MODES[q.g]) return null;
    return { g: q.g, n: q.n.slice(0, 4).map(String), s: q.s.slice(0, 4).map(String) };
  } catch {
    return null;
  }
}
const liveText = (q) => `${gname(q.g)}: ${q.n.map((n, i) => `${n} ${q.s[i]}`).join(", ")}`;

function drawTitta() {
  const f = Moln.friends.get(Titta.id),
    M = Titta.M;
  if (!f) return go("vanner");
  $("tith").textContent = f.name;
  drawRum();
  $("tvs").className = "";
  if (!M) {
    $("tvs").textContent = Titta.end ? `${f.name} spelar ingen match just nu.` : "Hämtar matchen …";
    $("tvb").hidden = true;
    return;
  }
  const c = calc(M),
    mode = MODES[M.game],
    rows = c.X || !!mode,
    over = c.win >= 0,
    o = over && outcome(M, c.win),
    t = M.turns.at(-1),
    last = M.wait ? M.turns.at(-2) : t, // den senaste rundan ligger kvar tills nästa pil
    p = c.P[c.p],
    solo = M.names.length === 1;
  $("tvb").hidden = false;
  $("tvs").className = over || Titta.end ? "" : "pa";
  $("tvs").textContent = over
    ? solo
      ? `Klart. ${mode?.unit ? `${p.score ?? p.pts} ${mode.unit}` : ""}`.trim()
      : `${lagNamn(M, c.win)} ${o.match ? "vann matchen" : o.set ? "tog setet" : "tog leget"}.`
    : Titta.end
      ? `${f.name} har pausat eller lämnat matchen.`
      : `Live: ${M.names[M.turns.at(-1).p]} ${M.wait || !t.d.length ? "ska kasta" : "kastar"}`;
  $("tvg").textContent = [
    gname(M.game),
    c.X && outText(M.out).toLowerCase(),
    M.needS > 1 ? `först till ${M.needS} set` : M.needL > 1 ? `först till ${M.needL} leg` : "",
  ]
    .filter(Boolean)
    .join(", ");
  // spelarna, med samma vatten som i matchen
  const sid = sidor(M, c),
    id = M.id + ":" + sid.length,
    B = $("tvp"),
    now = over ? c.win : M.turns.at(-1).p;
  B.hidden = !rows;
  $("tvc").hidden = rows;
  if (rows) {
    if (Titta.key !== id) {
      Titta.key = id;
      B.className = "n" + sid.length;
      B.innerHTML = sid.map(() => `<section>${pool(1)}<h3></h3><span class="mk"></span><b></b><small></small></section>`).join("");
    }
    sid.forEach(({ n, i, q }) => {
      const e = B.children[i];
      e.className = `pool f${cleanInt(M.fl[i], 0, 5)}${samma(M, i, now) ? " nu" : ""}`;
      e.querySelector("h3").textContent = n;
      e.querySelector(".mk").innerHTML = mode?.lives ? dots(q.lives, mode.lives, "liv") : marks(M, i);
      e.querySelector("small").textContent = mode ? q.sub : q.dn ? `Snitt ${nr((q.sc / q.dn) * 3)}` : "Inga pilar än";
      roll(e.querySelector(":scope > b"), mode ? q.big : q.rem, () => {});
      water(e, c.X ? q.rem / +M.game : mode?.lives ? q.lives / mode.lives : 1);
    });
  } else $("tvc").innerHTML = crickets(M, c, (i) => cleanInt(M.fl[i], 0, 5), now);
  // pilarna i rundan
  const k = last.d.filter((d) => !d.v).length,
    go = c.X && !over && !last.d[0]?.v ? checkout(M.wait ? c.P[now].rem : p.rem, M.wait ? 3 : 3 - t.d.length, M.out === "double") : null;
  const who = last.d.length ? last.p : now;
  $("tvd").className = "f" + cleanInt(M.fl[who], 0, 5);
  $("tvd").innerHTML = last.d[0]?.v
    ? `<span class="hel">${lab(last.d[0])}</span>`
    : [0, 1, 2].map((i) => `<span class="${last.d[i] ? "" : "e"}">${last.d[i] ? lab(last.d[i]) : ""}</span>`).join("");
  $("tvut").textContent = go && !Titta.end ? `${M.names[now]} kan gå ut med ${go.map(lab).join(", ")}` : "";
  Tv.paint();
  if (!k && last.d.length) $("tvt").toggleAttribute("hidden", true); // inskrivna rundor har inga pilar att visa
  paintBoard($("tvt"), { darts: last.d[0]?.v ? [] : last.d, aim: go ? [go[0]] : [] });
  // rundorna före
  const R = c.rows.filter((r) => M.turns[r.ti].d.length && M.turns[r.ti] !== last).slice(-6);
  $("tvr").innerHTML = R.length
    ? `<h3>Rundorna före</h3>${R.reverse()
        .map((r) => {
          const D = M.turns[r.ti].d;
          return `<div class="f${cleanInt(M.fl[r.p], 0, 5)}"><b>${esc(M.names[r.p])}</b><span>${D[0].v ? "" : D.map(lab).join(", ")}</span><i>${r.bust ? "Tjock" : mode?.last ? mode.last(r) : minus(r.sum)}</i></div>`;
        })
        .join("")}`
    : "";
}
$("tvt").innerHTML = boardPad().replace(/ role="button" aria-label="[^"]*"/g, "");
