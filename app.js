// ===== Skärmen, spelet och kameran =====
const $ = (i) => document.getElementById(i),
  esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const KEY = "pilraknaren1",
  TAG = document.currentScript?.src.match(/\?.*/)?.[0] || ""; // ?v=... från index.html, så att bakgrundstråden får samma version
let S = {
  game: "501",
  out: "double",
  names: ["Spelare 1", "Spelare 2"],
  fl: [0, 1, 2, 3], // vilken flight varje spelare har
  needL: 2,
  needS: 1,
  voice: true,
  say: {},
  crowd: true,
  music: true,
  match: null,
  tab: "match", // fliken på startsidan: match, train eller cup
  train: "bob", // vald övning
  bots: [], // datorns nivå per spelare, 0 = människa
  modeL: 1, // leg i de andra spelen
  focus: 20, // numret i Skarpskytt
  cup: null, // pågående turnering
  input: "dart", // utan kamera: dart = tryck in pil för pil, sum = skriv rundans summa
  askDbl: true, // fråga hur många pilar som kastades mot en dubbel
  adj: [0, 0], // justering längs pilen i mm: vanlig avläsning, avläsning med skugga
};
try {
  Object.assign(S, JSON.parse(localStorage.getItem(KEY) || "{}"));
} catch {}
if (S.v !== 2) Object.assign(S, { v: 2, voice: S.voice !== false, say: { dart: false, left: true, route: false } });
S.say.msg ??= true; // läs upp meddelanden
if (S.pins !== 1) Object.assign(S, { pins: 1, input: "dart" }); // siffrorna pil för pil är nytt förval
if (S.match?.v !== 2) S.match = null;
// en pausad onlinematch från när man bara kunde vara två
if (S.match?.net && !S.match.net.st) {
  const N = S.match.net;
  Object.assign(N, {
    st: [0, 1],
    acc: N.me ? [N.acc || "", ""] : ["", N.acc || ""],
    S: N.me ? [{ uid: N.uid }, {}] : [{}, { uid: N.uid }],
  });
}
if (!Array.isArray(S.fl) || new Set(S.fl).size < 4) S.fl = [0, 1, 2, 3];
S.bots = S.names.map((_, i) => (BOT_NAMES[S.bots?.[i]] ? S.bots[i] : 0));
if (isTraining(S.game)) Object.assign(S, { train: S.game, tab: "train", game: "501" });
if (!MODES[S.game] && !CLASSIC[S.game]) S.game = "501";
if (!MODES[S.train]) S.train = "bob";
if (S.tab !== "train") S.tab = "match";
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(Net.remote ? { ...S, match: Net.kept } : S));
  } catch {}
  Net.push();
};
const show = (id) => {
  ["setup", "calib", "play"].forEach((s) => ($(s).hidden = s !== id));
  Net.tell();
  if (Moln.on) Moln.mode();
};
// Ett lag har samma färg hela matchen
const fl = (i) => (S.match?.lag ? flEgen(i % 2) : flEgen(i)),
  flEgen = (i) => S.match?.fl?.[i] ?? S.fl[S.match?.lu?.[i] ?? i] ?? i % FLIGHTS.length;
const segs = (opts, now) =>
  opts.map(([t, v]) => `<button data-v="${v}" aria-pressed="${String(now) === String(v)}">${t}</button>`).join("");

// Mobilens egen list får samma färg som skärmen
const tint = (el) => (document.querySelector('meta[name="theme-color"]').content = el ? getComputedStyle(el).backgroundColor : "#0f1b57");
const HAND = "Tryck in pilarna"; // utan kamera

// ---------- Spelet ----------
const turn = () => S.match.turns.at(-1);
// Är det datorn som kastar? Då är svaret dess nivå.
const isBot = (M = S.match, p = M?.turns.at(-1).p) => M?.bots?.[p] || 0;
const minus = (v) => String(v).replace("-", "−");
let skip = false,
  won = false,
  kid = Date.now(),
  newest = 0, // senaste pilen, den som får en ring på tavlan
  hist = [];
// Varje ändring sparas först, så att Ångra tar tillbaka kast, rättningar och spelarbyten
const mark = () => {
  hist.push(JSON.stringify(S.match.turns));
  if (hist.length > 80) hist.shift();
};
// Räkna kamerans pilar: d.r är vad kameran läste
function tally(turns) {
  let cam = 0,
    fix = 0;
  for (const t of turns)
    for (const d of t.d)
      if (d.r) {
        cam++;
        if (d.r[0] !== d.n || d.r[1] !== d.m) fix++;
      }
  return { cam, fix };
}
// Spara matchen till statistiken (samma id skrivs över, så det går att göra ofta)
function keepScore() {
  const M = S.match;
  if (!M || Net.remote) return;
  const R = record(M),
    t = M.won == null ? tally(M.turns) : { cam: 0, fix: 0 };
  R.cam += t.cam;
  R.fix += t.fix;
  if (R.legs.reduce((s, l) => s + l.t.length, 0) < 2) return;
  Store.put("matches", R);
  past = past.filter((r) => r.id !== R.id).concat(R);
}
function addDart(d, q) {
  const c = calc(S.match);
  if (c.lock || c.win >= 0 || notMe()) return null;
  mark();
  const x = { n: d.n, m: d.m, k: (newest = ++kid), ...(q ? { q: 1 } : {}) };
  turn().d.push(x);
  return x;
}
function after(d) {
  save();
  const c = calc(S.match);
  render();
  if (c.lock || c.win >= 0) Hojd.ta(c).catch(() => {});
  if (d && !d.v && S.say.dart) Sound.say([Caller.dart(d)], lab(d));
  // vinst, tjock och 180 räknas först när kameran är säker eller någon har svarat
  onhold = !!stake(c) && unsure();
  if (onhold) return turn().d.some((q) => q.q) ? Sound.say(["check"], "Check that dart, please.", true) : null;
  if (c.win >= 0) return winner(c);
  tellRound(c);
  if (d?.q) Sound.say(["check"], "Check that dart, please.", c.lock || S.say.dart);
}
function tellRound(c) {
  const mode = MODES[S.match.game];
  if ((c.X || mode) && c.lock && c.sum === 180) {
    boom();
    Repris.round(c);
  } else if ((c.X || mode) && c.lock) burst(c);
  armAuto(c);
  if (c.lock) Caller.visit(c, c.X, mode);
}
// Utan kamera går turen vidare av sig själv efter tredje pilen. Knappen visar hur länge det är kvar.
let autoT = 0;
function stopAuto() {
  clearTimeout(autoT);
  $("next").classList.remove("auto");
}
function armAuto(c) {
  stopAuto();
  if (stream || !c.lock || c.win >= 0 || notMe() || Net.remote) return;
  void $("next").offsetWidth;
  $("next").classList.add("auto");
  autoT = setTimeout(() => {
    if (!$("play").hidden && !document.querySelector("dialog[open]")) next(true);
  }, 4000);
}
// ---------- Datorn kastar ----------
let botT = 0;
function drive(wait) {
  clearTimeout(botT);
  if ($("play").hidden || !isBot() || Net.remote) return;
  const c = calc(S.match);
  if (c.win >= 0) return;
  botT = setTimeout(
    () => {
      if ($("play").hidden || !isBot()) return;
      if (Entre.on || document.querySelector("dialog[open]")) return drive(400);
      if (c.lock) return next(true);
      botDart();
      after(turn().d.at(-1));
    },
    wait ?? (c.lock ? 2000 : turn().d.length ? 750 : 1300),
  );
}
function botDart() {
  const c = calc(S.match),
    [x, y] = botThrow(botAim(S.match, c), botSpread(S.match, c, isBot())),
    { n, m } = scoreAt(x, y);
  turn().d.push({ n, m, k: (newest = ++kid), c: [x, y] });
}
// Hundraåttio fyller hela skärmen en kort stund
function boom() {
  const b = $("boom");
  b.hidden = false;
  b.className = "pool f" + fl(calc(S.match).p);
  if (!b.querySelector(".vatten")) b.insertAdjacentHTML("beforeend", pool());
  b.querySelector(".niva").style.transform = b.querySelector(".niva").dataset.to = level(0);
  void b.offsetWidth;
  water(b, 1.1);
  fit(b.querySelector("b"), innerWidth * 0.94, innerHeight * 0.5);
  clearTimeout(boom.t);
  boom.t = setTimeout(() => (b.hidden = true), 2300);
}
// Tavlan är tom: låt kameran börja om med hur den ser ut nu
async function clearBoard() {
  const r = await Vision.ask({ t: "bare" });
  if (r && crop) aim(r.gen);
}
function next(auto, empty, glued) {
  if (Net.remote) return Net.ask("nasta");
  const M = S.match,
    t = turn(),
    now = calc(M),
    bot = isBot();
  if (isFar()) return;
  if (now.win >= 0) return unsure() ? accept() : undefined;
  if (onhold) Caller.visit(now, now.X, MODES[M.game]); // hämtade pilarna utan att svara
  onhold = false;
  if (bot && !now.lock) {
    // snabba på: datorns pilar på en gång
    for (let c = now; !c.lock && c.win < 0; c = calc(M)) botDart();
    return after();
  }
  if (!auto && !bot && Vakt.rebased) {
    Vakt.rebased = false;
    clearBoard();
  } else if (!auto && !bot && cam.darts > 0) {
    // har en hand varit framme är pilarna hämtade, annars väntar kameran tills de är det
    if (empty || cam.hand) clearBoard();
    else skip = true;
  }
  if (!bot && !glued) mark();
  closeup = null;
  $("shot").hidden = true;
  remember(t);
  M.turns.push({ p: nextUp(M, now), d: [] });
  save();
  render();
  keepScore();
  announce(calc(M));
}
// Vad speakern säger när en ny runda börjar
function announce(c) {
  const M = S.match,
    mode = MODES[M.game],
    rem = c.P[c.p].rem,
    way = c.X && rem <= 170 ? Own.way(!isBot() && M.names[c.p], rem, 3, M.out === "double") : null;
  if (S.say.left && mode?.before && !notMe()) Caller.target(M, c, mode);
  else if (S.say.left && way) Caller.require(M, c.p, rem, way);
  else if (M.names.length > 2) Sound.say([Caller.name(M, c.p)], M.names[c.p], true);
}
function undo() {
  if (Net.remote) return Net.ask("angra");
  const M = S.match;
  if (M.net) {
    if (isFar()) return;
    turn().d.pop(); // online går det bara att ångra i sin egen runda
  } else if (hist.length) M.turns = JSON.parse(hist.pop());
  else {
    if (!turn().d.length && M.turns.length > 1) M.turns.pop();
    while (isBot() && M.turns.length > 1) M.turns.pop(); // datorns kast går inte att ångra för sig
    turn().d.pop();
  }
  won = false;
  save();
  render();
  const c = calc(M);
  if (c.win >= 0) winner(c); // en rättad vinst togs tillbaka
}
function winner(c) {
  if (won) return;
  if (unsure()) return void (onhold = true);
  won = true;
  if ($("hist").open) $("hist").close();
  const M = S.match,
    w = c.win,
    o = outcome(M, w),
    n = lagNamn(M, w),
    R = record(M),
    mode = MODES[M.game],
    solo = mode && M.names.length === 1,
    cup = M.cup != null && o.match;
  stopAuto();
  $("winner").className = "pool f" + fl(w);
  molnWin(o.match);
  $("winner").querySelector(".vatten")?.remove();
  $("winner").insertAdjacentHTML("beforeend", pool());
  setTimeout(() => $("winner").open && water($("winner"), 1), 60);
  const p = c.P[w],
    res = solo && (mode.result?.(p) || [p.pts, `poäng i ${mode.n}`]),
    old =
      solo &&
      !Net.remote &&
      results(
        past.filter((r) => r.id !== M.id),
        n,
        M.game,
        M.focus,
      ),
    dl = solo && M.duell && Moln.friends.get(M.duell.id)?.name,
    top = solo && p.score > 0 && (!old || (mode.low ? p.score < old.best : p.score > old.best));
  $("wt").textContent = solo ? res[0] : n;
  $("wh").textContent = solo
    ? res[1]
    : o.match
      ? cup && isFinal(S.cup, M.cup)
        ? "vinner turneringen"
        : M.kar && !w && M.kar.i === MOTST.length - 1
          ? "är världsmästare"
          : "vinner matchen"
      : o.set
        ? `tar set ${M.setNo + 1}`
        : "tar leget";
  $("rain").innerHTML = [...Array(12)]
    .map((_, i) => `<i style="left:${(i * 37) % 96}%;animation-delay:${((i * 5) % 12) * 0.13}s">${flight(fl(w))}</i>`)
    .join("");
  if (solo) Duell.finish(M, p.score);
  const pass = solo && !Net.remote ? trWin(M, p) : ((($("wtr").hidden = true), $("again").classList.add("go")), "");
  $("wmk2").innerHTML = "";
  const kar = M.kar && o.match && !Net.remote ? Karriar.win(M, w, R) : "";
  const liga = o.match && !Net.remote ? Liga.finish(M, record(M)) : "";
  $("ws").textContent = solo
    ? pass +
      (dl ? `Resultatet är med i duellen mot ${dl}. ` : "") +
      (mode.note ? mode.note(p, c) + " " : "") +
      (Net.remote
        ? ""
        : !old
          ? "Nu har du ett resultat att slå."
          : top
            ? `Nytt rekord! Ditt förra bästa var ${old.best}.`
            : `Ditt bästa är ${old.best}.`)
    : kar +
      liga +
      (c.X
        ? `${M.lag ? `${M.names[w]} går ut på ${c.sum}` : `${p.dn} pilar, ut på ${c.sum}`}. `
        : mode
          ? (mode.end?.(p, c) || mode.note?.(p, c) || `${p.pts} poäng.`) + " "
          : `${p.pts} poäng på ${p.dn} pilar. `) +
      (o.match
        ? ""
        : `${hasCam() && !isBot() && !isFar() ? "Dra ut pilarna eller tryck, så börjar" : "Nu börjar"} ${M.names[nextStarter(M, o)]}.`);
  $("wb").innerHTML = solo
    ? old
      ? `<table class="cmp"><tr><th>Bäst</th><td>${top ? p.score : old.best}</td></tr><tr><th>Förra gången</th><td>${old.last}</td></tr><tr><th>Gånger du spelat</th><td>${old.n + 1}</td></tr></table>`
      : ""
    : Stats.table({ ...R, sets: o.sets, legs: o.match || M.needS === 1 ? R.legs : R.legs.filter((l) => l.s === M.setNo) });
  $("again").textContent =
    cup || (M.inCup && o.match)
      ? "Till turneringen"
      : solo
        ? "En gång till"
        : M.kar && o.match
          ? w
            ? "Försök igen"
            : "Spela igen"
          : o.match
            ? "Returmatch"
            : o.set
              ? "Nästa set"
              : "Nästa leg";
  $("wstat").hidden = !o.match || cup || Net.remote;
  $("wend").textContent = Net.remote ? "Koppla från" : "Avsluta";
  // utan alla på plats blir det en ny match i stället
  $("again").hidden = !!M.net && o.match && (Net.links.some((l) => l.gone) || Net.st.some((q) => q.gone));
  $("wfix").textContent = `Fel poäng? Ändra ${isBot(M, w) || isFar(M, w) ? "ett kast" : M.turns[c.ti].d[0]?.v ? "rundan" : "sista pilen"}`;
  $("winner").showModal();
  $("winner").scrollTop = 0;
  fit($("wt"), $("wbox").clientWidth, Math.min(84, innerHeight * 0.1), 104, 66);
  tint($("winner"));
  keepScore();
  if (Net.remote) $("wmk").innerHTML = "";
  else {
    markWin();
    Repris.out(c);
  }
  delaKnapp();
  solo ? Caller.result(p.score, top && old) : Caller.win(M, w, o);
}
const nextStarter = (M, o) => (o.set ? starter(M, M.setNo + 1, 0) : starter(M, M.setNo, M.legNo + 1));
// Skriv in resultatet om matchen hör till turneringen
function toCup(M, w) {
  const o = outcome(M, w);
  if (M.cup == null || !o.match || !S.cup?.m[M.cup]) return false;
  cupResult(S.cup, M.cup, w, o.legs);
  delete S.cup.now;
  cupSkip(S.cup);
  return true;
}
// Tomt bord inför nästa leg eller match
function clean() {
  won = false;
  hist = [];
  dropPhotos();
  if (cam.darts > 0 && cam.hand) clearBoard();
  else skip = cam.darts > 0;
}
// Gå vidare till nästa leg, set eller en returmatch
function goOn() {
  if (Net.remote) return Net.ask("vidare");
  const M = S.match,
    w = calc(M).win;
  if (w < 0) return;
  remember(turn());
  if (toCup(M, w)) {
    keepScore();
    save();
    $("winner").close();
    Sound.stopTune(1.2);
    return openCup();
  }
  const t = tally(M.turns),
    o = advance(M, w);
  M.cam += t.cam;
  M.fix += t.fix;
  keepScore();
  $("winner").close();
  clean();
  const { tr, kar } = M;
  if (o.match) S.match = newMatch({ ...M, start: (M.start + 1) % M.names.length, net: M.net && { ...M.net, g: M.net.g + 1 } });
  if (kar) S.match.kar = { ...kar, was: undefined };
  if (tr != null) S.match.tr = tr; // samma övning i passet en gång till
  save();
  render();
  Sound.stopTune(1.2);
  Caller.leg(S.match);
}
$("again").onclick = goOn;
$("wfix").onclick = () => {
  const c = calc(S.match);
  if (S.match.kar?.was != null) S.kar[S.match.kar.n].s[S.match.kar.d][S.match.kar.i] = S.match.kar.was; // stjärnorna räknas om
  $("winner").close();
  won = false;
  Sound.stopTune();
  if (isBot(S.match, c.p) || isFar(S.match, c.p)) return openHist(); // datorns pil går inte att ändra, men dina egna
  openEdit(c.ti, S.match.turns[c.ti].d.length - 1);
};
function leave() {
  if (Net.remote) return Net.part();
  Titta.stop();
  const M = S.match;
  if (M && calc(M).win >= 0 && outcome(M, calc(M).win).match) {
    view = M.kar
      ? "karriar"
      : toCup(M, calc(M).win)
        ? "cup"
        : M.net
          ? "online"
          : Net.hosting()
            ? "lobby"
            : S.tab === "train"
              ? "train"
              : "home";
    keepScore();
    S.match = null;
  } else view = "home";
  if (view === "home" || !Net.hosting()) Net.leave(); // i samma rum är den andra kvar till nästa match
  $("winner").close();
  won = false;
  stopCam();
  Sound.hush();
  Sound.stopTune();
  save();
  show("setup");
  setup();
  loadPast();
}
$("wend").onclick = leave;
$("wstat").onclick = () => {
  const n = S.match.names[calc(S.match).win];
  leave();
  Stats.open(n);
};
$("winner").addEventListener("cancel", (e) => e.preventDefault());

// ---------- Rita spelet ----------
const tile = (d, ti, i, goal, now) =>
  `<button class="dt ${d ? (d.q ? "q" : d.v ? "v" : "") : goal ? "goal" : "e"} ${now ? "nx" : ""}" data-t="${ti}" data-i="${i}" aria-label="${d?.v ? "Runda" : `Pil ${i + 1}`}: ${d ? lab(d) + (d.q ? ", osäker" : "") + ". Ändra" : (goal ? "sikta på " + goalName(goal).toLowerCase() : "inte kastad") + ". Lägg till"}">${d ? lab(d) + (d.q ? "?" : "") : goal ? `<small>Sikta</small><span${goalName(goal).length > 4 ? ' class="lng"' : ""}>${goalName(goal)}</span>` : now ? `<small>Pil ${i + 1}</small>` : ""}</button>`;
const dots = (v, of, w) =>
  `<i class="legs" role="img" aria-label="${v} av ${of} ${w}">${[...Array(of)].map((_, k) => `<u class="${k < v ? "w" : ""}"></u>`).join("")}</i>`;
// Vunna leg som prickar, så länge de får plats
const marks = (M, i) =>
  (M.needS > 1 ? `<b>${M.sets[i]}</b> set ` : "") +
  (M.needL > 1 ? (M.needL > 6 ? `<b>${M.legs[i]}</b> leg` : dots(M.legs[i], M.needL, "leg")) : "");
// Vad som gäller, överst när man skriver själv
const length = (M) =>
  (M.kar ? `${ARENOR[MOTST[M.kar.i].a].n}, ` : "") +
  (M.needS > 1 ? `Först till ${M.needS} set` : M.needL > 1 ? `Först till ${M.needL} leg` : `${gname(M.game)}, ett leg`);
// Crickettavlan. col: spelarens färg, cur: den som kastar
function crickets(M, c, col, cur) {
  const svg = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`,
    mk = [
      "",
      svg('<path d="M5 19L19 5"/>'),
      svg('<path d="M5 19L19 5M5 5l14 14"/>'),
      svg('<circle cx="12" cy="12" r="10"/><path d="M7 17L17 7M7 7l10 10"/>'),
    ],
    mid = M.lag || M.names.length === 2 ? 1 : 0; // två spelare: talen i mitten som på en krittavla
  const row = (h, f, cls = "") => {
    const x = sidor(M, c).map(({ q, i }) => `<td class="f${col(i)}${samma(M, i, cur) ? " cur" : ""}">${f(q, i)}</td>`);
    x.splice(mid, 0, `<th>${h}</th>`);
    return `<tr class="${cls}">${x.join("")}</tr>`;
  };
  return (
    row("", (_, i) => `<b>${esc(lagNamn(M, i))}</b><span class="mk">${marks(M, i)}</span>`, "h") +
    CN.map((n) => row(n === 25 ? "Bull" : n, (q) => mk[q.mk[n]], c.P.every((q) => q.mk[n] >= 3) ? "out" : "")).join("") +
    row("Poäng", (q) => q.pts, "t")
  );
}
let shown = "";
function render() {
  const M = S.match;
  if (!M) return;
  stopAuto();
  const c = calc(M),
    mode = MODES[M.game],
    rows = c.X || !!mode, // en rad per spelare, annars crickettavlan
    bot = c.win < 0 && isBot(),
    far = c.win < 0 && isFar(),
    t = turn(),
    p = c.P[c.p],
    T = M.turns.length - 1,
    many = M.names.length;
  $("play").className =
    `f${fl(c.p)} n${M.lag ? 2 : many}${rows ? "" : " ck"}${stream ? " live" : ""}${bot ? " bot" : ""}${Net.remote ? " remote" : ""}`;
  // Spelarna sida vid sida: poängen stort, snitt, förra rundan och antal pilar under. Vattnet sjunker med poängen.
  $("panels").hidden = !rows;
  $("cricket").hidden = rows;
  if (rows) {
    const P = $("panels"),
      L = sidor(M, c),
      id = M.id + ":" + L.length;
    if (P.dataset.id !== id) {
      P.dataset.id = id;
      P.innerHTML = L.map(
        ({ i }) =>
          `<section class="pn" data-p="${i}"><div class="vatten" aria-hidden="true"><div class="niva">${VAG}${VAG}</div></div><h2></h2><span class="mk"></span><div class="big"></div><p class="tell"></p><dl><div><dt></dt><dd class="av"></dd></div><div><dt>Förra</dt><dd class="lr"></dd></div><div><dt>Pilar</dt><dd class="dn"></dd></div></dl></section>`,
      ).join("");
      void P.offsetWidth; // rutorna fylls från botten när matchen börjar
    }
    L.forEach(({ n, i, q, now, rad }) => {
      const e = P.children[i],
        put = (k, v) => (e.querySelector(k).textContent = v),
        L = c.rows.findLast((r) => rad(r) && r.ti !== T);
      e.className = `pn f${fl(i)}${now ? " cur" : ""}${e.classList.contains("skvalp") ? " skvalp" : ""}`;
      put("h2", n);
      // i laget lyser den som står på tur
      if (M.lag) {
        const nu = now ? c.p : [1, 2, 3].map((k) => (c.p + k) % 4).find((k) => k % 2 === i);
        e.querySelector("h2").innerHTML = [i, i + 2]
          .map((k) => `<span class="${k === nu ? "" : "vila"}">${esc(M.names[k])}</span>`)
          .join(" ");
      }
      e.querySelector(".mk").innerHTML = mode?.lives ? dots(q.lives, mode.lives, "liv") : marks(M, i);
      put("dt", mode ? q.sub : "Snitt");
      put(".av", mode ? "" : q.dn ? nr((q.sc / q.dn) * 3) : "–");
      put(".dn", q.dn);
      water(e, c.X ? q.rem / +M.game : mode.lives ? q.lives / mode.lives : 1);
      roll(e.querySelector(".big"), mode ? q.big : q.rem, sizes);
      const l = L && (L.bust ? "tjock" : mode?.last ? mode.last(L) : minus(L.sum));
      put(".lr", l || "–");
      put(".tell", now ? (c.bust ? "Tjock!" : c.tell || "") : "");
    });
  } else {
    $("cricket").innerHTML = crickets(M, c, fl, c.p);
  }
  // Pilarna: kastade, och vad du ska sikta på med dem som är kvar
  Own.ready(M);
  const go = mode
      ? c.goals
      : c.X && !c.lock && c.win < 0 && p.rem <= 170
        ? Own.way(!bot && M.names[c.p], p.rem, 3 - t.d.length, M.out === "double")
        : null,
    k = t.d.length;
  // Kastar någon vid en annan mobil pil för pil syns tavlan och bilden därifrån, även för den som själv skriver summor
  const watch = far && padOn() && !farSums(M, t),
    pad = padOn() && !watch,
    hand = pad && !bot && !far; // jag skriver själv: vägen ut i stället för tre pilrutor
  $("play").classList.toggle("pad", pad);
  $("pad").hidden = !pad;
  // Egen pil för pil: siffrorna. Tavlan syns när kameran läser, när någon annan kastar och när en pil är osäker.
  const pins = !pad && !stream && !bot && !far && !t.d.some((d) => d.q);
  $("play").classList.toggle("pins", pins);
  $("pins").hidden = !pins;
  $("field").hidden = pad || pins;
  $("btm").hidden = pad;
  $("camb").hidden = !pins || Net.remote;
  $("tosum").hidden = pad || watch || !c.X || hasCam();
  $("miss").hidden = watch;
  // den egna skrivna rundan går att ändra medan den andra kastar
  render.watch = watch;
  $("undo").querySelector("span").textContent = watch ? "Ändra" : "Ångra";
  if (pad) drawPad(c);
  $("darts").classList.toggle("line", hand);
  if (hand) $("darts").innerHTML = drawSay(c, go);
  else
    $("darts").innerHTML =
      [0, 1, 2].map((i) => tile(t.d[i], T, i, go?.[i - k], i === k && !c.lock)).join("") +
      `<div id="sum"><b>${minus(c.sum)}</b><small>${c.X ? "summa" : mode?.sum || "poäng"}</small></div>`;
  paintBoard($("board"), {
    aim: mode ? c.aim || [] : go ? [go[0]] : [],
    shut: rows ? [] : ORDER.concat(25).filter((n) => !CN.includes(n) || (p.mk[n] >= 3 && c.P.every((q) => q.mk[n] >= 3))),
    darts: t.d,
    fresh: t.d.at(-1)?.k === newest ? newest : 0,
  });
  render.pins = () => pins && drawPins(c, mode ? c.aim || [] : go ? [go[0]] : [], rows ? [] : ORDER.filter((n) => !CN.includes(n)));
  render.pins();
  // osäker pil: svara med ett enda tryck
  const qi = t.d.findLastIndex((d) => d.q),
    q = t.d[qi];
  $("quick").hidden = !q || far;
  if (q) {
    const b = (a, t) => `<button data-i="${qi}" data-n="${a.n}" data-m="${a.m}">${t}</button>`;
    $("quick").innerHTML =
      `<span>Var det <b>${lab(q)}</b>?</span>${b(q, "Ja")}` +
      options(q)
        .slice(1, 3)
        .map((a) => b(a, lab(a)))
        .join("") +
      `<button data-i="${qi}">Annat</button>`;
  }
  $("next").textContent = far
    ? c.lock
      ? M.names[c.p] + " hämtar pilarna"
      : "Väntar på " + M.names[c.p]
    : bot && !c.lock
      ? "Snabba på"
      : c.win >= 0 && t.d.some((d) => d.q)
        ? "Ja, räkna vinsten"
        : c.lock && hasCam() && !bot
          ? "Pilarna är hämtade"
          : many > 1
            ? "Nästa: " + M.names[nextUp(M, c)]
            : "Nästa runda";
  $("next").classList.toggle("hot", !!c.lock && !far);
  $("next").disabled = !!far || waiting();
  $("miss").disabled = !!c.lock || !!bot || far || waiting();
  $("undo").disabled = Net.remote
    ? !Net.h
    : watch
      ? lastMine() < 0
      : M.net
        ? far || !t.d.length
        : !hist.length && !M.turns.some((t) => t.d.length && !isBot(M, t.p));
  if (!$("play").hidden) {
    sizes();
    if (!far) $("farpic").hidden = true;
    netBar();
    if (render.away && !bot && !far && stream) status("Din tur, kasta", "on");
    render.away = bot || far;
    if (pad) status(length(M), "");
    else if (bot || far) status(M.names[c.p] + " kastar", "");
    else if (Net.remote) status(...Net.stat);
    else if (!stream) status(many > 1 ? `${M.names[c.p]} kastar` : HAND, "");
    if (rows) {
      const n = c.p + "/" + (mode ? p.big : p.rem);
      if (n !== shown) {
        shown = n;
        const R = $("panels").children[M.lag ? c.p % 2 : c.p].querySelector(".big");
        R.classList.remove("pop");
        void R.offsetWidth;
        R.classList.add("pop");
      }
    }
    tint($("play"));
    document.body.dataset.f = fl(c.p);
  }
  if ($("hist").open) drawHist();
  drive();
  if (M.net) Net.pass();
  Titta.send(M);
  Chatt.tick();
  drawRum();
}
// Dra ut siffrorna så att de fyller spelarens yta
function sizes() {
  if (!S.match || $("panels").hidden) return;
  for (const e of $("panels").children) {
    const name = e.querySelector("h2"),
      big = e.querySelector(".big");
    fit(name, name.clientWidth - 3, Math.min(15, e.clientHeight * 0.11, e.clientWidth * 0.12), 92, 54);
    fit(big, big.clientWidth, Math.min(big.clientHeight * 0.84, 116), 104, 58, wideOf(big));
  }
}
function drawHist() {
  const M = S.match,
    c = calc(M);
  $("hl").innerHTML = c.rows
    .filter((r) => M.turns[r.ti].d.length || (r.ti === M.turns.length - 1 && !padOn()))
    .map(
      (r) =>
        `<div class="f${fl(r.p)}"><span>${esc(M.names[r.p])}<small>${r.txt || (r.bust ? "Tjock" : r.sum + " poäng") + (c.X ? ", " + r.rem + " kvar" : "")}</small></span>${(M.turns[r.ti].d[0]?.v ? [0] : [0, 1, 2]).map((i) => tile(M.turns[r.ti].d[i], r.ti, i)).join("")}</div>`,
    )
    .reverse()
    .join("");
}

// ---------- Ändra en pil ----------
// Förslag: det kameran läste först, sedan de närmaste fälten
const options = (d) => {
  if (!d?.c) return [];
  const z = checks.get(d.k), // det kameran såg när den läste pilen igen, och det näst troligaste första gången
    o = [d, ...(z?.alt ? [z.alt] : []), ...(z?.near || []), ...alternatives(d.c[0], d.c[1])];
  return o.filter((a, i) => o.findIndex((b) => same(a, b)) === i).slice(0, 5);
};
const photos = new Map();
let et = 0,
  ei = 0,
  cross = null;
function openEdit(ti, i) {
  const t = S.match.turns[ti];
  if (!t || isBot(S.match, t.p) || isFar(S.match, t.p)) return;
  et = ti;
  ei = Math.min(i, t.d.length);
  const d = t.d[ei];
  if (t.d[0]?.v) return openSum(ti);
  if (!d && ti === S.match.turns.length - 1 && calc(S.match).lock) return;
  stopAuto();
  $("edit").className = "f" + fl(t.p);
  $("edt").textContent = `${S.match.names[t.p]}, pil ${ei + 1}`;
  $("eddel").hidden = !d;
  const o = options(d),
    ph = d && photos.get(d.k);
  $("alts").hidden = o.length < 2;
  $("alts").innerHTML = o
    .map((a, j) => `<button data-n="${a.n}" data-m="${a.m}">${lab(a)}${j ? "" : "<small>stämmer</small>"}</button>`)
    .join("");
  $("phs").textContent = d?.r
    ? `Kameran läste ${lab({ n: d.r[0], m: d.r[1] })}. Vad blev det?`
    : d
      ? `Står som ${lab(d)}. Tryck där pilen sitter.`
      : "Tryck där pilen sitter.";
  cross = ph ? { ph, x: 0.5, y: 0.5 } : null;
  $("how2").hidden = !ph;
  paintBoard($("eboard"), { aim: d ? [d] : [] });
  editView(ph ? "photo" : "board");
  if (!$("edit").open) $("edit").showModal();
  $("edit").scrollTop = 0;
}
// Rätta i bilden kameran tog, eller på den ritade tavlan
function editView(v) {
  $("how2").innerHTML = segs(
    [
      ["På bilden", "photo"],
      ["På tavlan", "board"],
    ],
    v,
  );
  const ph = v === "photo";
  $("phc").hidden = $("phuse").hidden = !ph;
  $("eboard").toggleAttribute("hidden", ph);
  $("phuse").disabled = !cross?.pick;
  if (ph && !cross.pick) $("phuse").textContent = "Dra krysset till pilens spets";
  drawPhoto();
}
$("how2").onclick = (e) => e.target.dataset.v && editView(e.target.dataset.v);
// Rita tavlans trådar. to: mm på tavlan -> punkt på ritytan
function wires(x, to) {
  x.beginPath();
  for (const r of [170, 162, 107, 99, 15.9, 6.35])
    for (let i = 0; i <= 120; i++) x[i ? "lineTo" : "moveTo"](...to(r * Math.sin(i / 19.0986), -r * Math.cos(i / 19.0986)));
  for (let i = 0; i < 20; i++) {
    const g = (i * 18 + 9) / 57.29578;
    x.moveTo(...to(15.9 * Math.sin(g), -15.9 * Math.cos(g)));
    x.lineTo(...to(170 * Math.sin(g), -170 * Math.cos(g)));
  }
  x.stroke();
}
function drawPhoto() {
  if (!cross) return;
  const x = $("phc").getContext("2d"),
    X = cross.x * 480,
    Y = cross.y * 480,
    ph = cross.ph;
  x.drawImage(ph.cv, 0, 0, 480, 480);
  x.strokeStyle = "rgba(255, 203, 0, 0.75)";
  x.lineWidth = 1.5;
  wires(x, (u, v) => {
    const [a, b] = ph.at(u / RMM, v / RMM);
    return [240 + ((a - ph.cx) / ph.w) * 480, 240 + ((b - ph.cy) / ph.w) * 480];
  });
  for (const [c, w] of [
    ["#000", 7],
    ["#ffcb00", 3],
  ]) {
    x.strokeStyle = c;
    x.lineWidth = w;
    x.beginPath();
    x.arc(X, Y, 26, 0, 7);
    for (const [a, b] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      x.moveTo(X + a * 9, Y + b * 9);
      x.lineTo(X + a * 44, Y + b * 44);
    }
    x.stroke();
  }
}
let pd = null;
$("phc").onpointerdown = (e) => {
  if (!cross) return;
  $("phc").setPointerCapture(e.pointerId);
  pd = { x: e.clientX, y: e.clientY, cx: cross.x, cy: cross.y, far: 0 };
};
$("phc").onpointermove = (e) => {
  if (!pd) return;
  const b = $("phc").getBoundingClientRect(),
    w = Math.min(b.width, b.height),
    dx = (e.clientX - pd.x) / w,
    dy = (e.clientY - pd.y) / w;
  pd.far = Math.max(pd.far, Math.hypot(dx, dy) * w);
  if (pd.far > 6) aimAt(pd.cx + dx * 0.7, pd.cy + dy * 0.7); // lite långsammare än fingret, för precision
};
$("phc").onpointerup = $("phc").onpointercancel = (e) => {
  if (!pd) return;
  if (pd.far <= 6 && e.type === "pointerup") {
    const b = $("phc").getBoundingClientRect(),
      w = Math.min(b.width, b.height);
    aimAt((e.clientX - b.left - (b.width - w) / 2) / w, (e.clientY - b.top - (b.height - w) / 2) / w);
  }
  pd = null;
};
function aimAt(x, y) {
  cross.x = Math.max(0, Math.min(1, x));
  cross.y = Math.max(0, Math.min(1, y));
  drawPhoto();
  const p = cross.ph,
    b = p.board(p.cx + (cross.x - 0.5) * p.w, p.cy + (cross.y - 0.5) * p.w),
    q = scoreAt(...b);
  cross.pick = { ...q, at: b };
  $("phuse").disabled = false;
  $("phuse").textContent = `Använd ${lab(q)}`;
}
// ---------- Lär av kasten ----------
// Alla lästa pilar sparas med vad de till slut räknades som, även de som var rätt. Av många pilar syns det om spetsarna
// mäts lite för kort eller för långt, och då flyttas de lika mycket längs pilen.
function remember(t) {
  Samla.round(t);
  const L = (S.tips ||= []);
  for (const d of t.d) {
    if (!d.raw || !d.r || d.ai) continue; // nätets spetsar ska inte flyttas
    const q = { k: d.k, p: d.raw, l: d.lit ? 1 : 0, n: d.n, m: d.m, c: d.r[0] === d.n && d.r[1] === d.m ? 0 : 1 };
    if (d.at) q.t = +(((d.at[0] - d.raw[0]) * d.raw[2] + (d.at[1] - d.raw[1]) * d.raw[3]) * RMM * RMM).toFixed(1);
    const i = L.findIndex((o) => o.k === d.k);
    i < 0 ? L.push(q) : (L[i] = q);
  }
  if (L.length > 150) L.splice(0, L.length - 150);
  S.adj = [bias(0), bias(1)];
}
// Den förskjutning i mm längs pilen som bäst förklarar vad pilarna räknades som. En pil som spelaren själv rättat eller
// märkt ut väger mest. En som bara släppts igenom säger mindre: då skulle appen lära sig av sina egna fel.
function bias(lit) {
  const L = (S.tips || []).filter((q) => q.l === lit);
  if (L.length < 8) return 0;
  let best = 0,
    top = -1e9;
  for (let t = -6; t <= 6; t += 0.5) {
    let v = (-t * t) / 12.5;
    for (const q of L) {
      if (q.t != null && Math.abs(q.t) < 12) {
        v -= Math.min(5, (t - q.t) ** 2 / 6);
        continue;
      }
      const [x, y, ax, ay] = q.p;
      let p = 0;
      for (let e = -5; e <= 5; e++) if (same(scoreAt(x + ax * (t + e), y + ay * (t + e)), q)) p += Math.exp((-e * e) / 8) / 5.01;
      v += (q.c ? 1 : 0.2) * Math.log(0.04 + 0.96 * Math.min(1, p));
    }
    if (v > top) ((top = v), (best = t));
  }
  return best;
}
// Lästes 13 när det var 12? Då är det inte spetsen som är fel utan var 20 sitter, och alla pilar blir fel.
let twist = null;
function askTwist(d, nw, ti) {
  if (!d?.r || !stream || !crop || nw.n > 20 || !nw.n || d.r[0] > 20 || !d.r[0] || ti !== S.match.turns.length - 1) return false;
  const from = ORDER.indexOf(d.r[0]),
    to = ORDER.indexOf(nw.n),
    diff = (from - to + 20) % 20;
  if (diff % 2 || diff === 0 || nw.m !== d.r[1]) return false;
  if (d.q || checks.get(d.k)?.conf < 0.65) return false; // kameran var redan osäker på pilen: den lästes bara fel
  if (gap(d.c, nw) < 15) return false; // grannfält eller nära bullen: ingen vridning
  twist = { k: diff / 2, skip: d.k };
  $("tw1").textContent =
    `Kameran läste ${d.r[0]} men det var ${nw.n}. Då är siffrorna troligen vridna på hela tavlan, och varje pil blir fel.`;
  setTimeout(() => $("twist").showModal(), 60);
  if (Net.hosting()) setTimeout(() => Net.send({ t: "vrid", q: $("tw1").textContent }), 60);
  return true;
}
$("twyes").onclick = async () => {
  if (Net.remote) {
    Net.asked = false;
    $("twist").close();
    return Net.ask("vrid", { ja: 1 });
  }
  $("twist").close();
  const t = twist;
  twist = null;
  if (!t || !crop) return;
  const r = await Vision.ask({ t: "turn", k: t.k });
  if (!r) return;
  how = "tap";
  newGeo(r);
  // räkna om rundans övriga pilar som ingen har rättat
  const a = (-t.k * Math.PI) / 5,
    c = Math.cos(a),
    s = Math.sin(a);
  for (const d of turn().d) {
    if (!d.c || d.c[2] == null) continue;
    const [x, y, u, v] = d.c;
    d.c = [x * c - y * s, x * s + y * c, u * c - v * s, u * s + v * c];
    delete d.raw;
    if (d.k === t.skip || !same(d, { n: d.r[0], m: d.r[1] })) continue;
    const D = scoreAt(d.c[0], d.c[1]);
    d.n = D.n;
    d.m = D.m;
    d.r = [D.n, D.m];
  }
  save();
  render();
  status("Siffrorna är rättade", "on");
};
// Pilen rättades, eller var ingen pil: spara det med bilden
const logFail = (d, right, at) => Samla.keep(d, right, at);
function setDart(nw, ti = et, i = ei) {
  const M = S.match,
    t = M.turns[ti];
  if ($("edit").open) $("edit").close();
  if (!t) return;
  const old = t.d[i];
  if (Net.remote)
    return same(old, nw) && !old.q ? null : Net.ask("satt", { k: old?.k, ti, i, n: nw.n, m: nw.m, v: nw.v, b: nw.a, at: nw.at });
  if (old && checks.has(old.k)) Object.assign(checks.get(old.k), { ok: true, wait: false });
  if (same(old, nw)) {
    if (old.q) {
      mark();
      delete old.q;
      save();
      render();
      settle();
    }
    return;
  }
  mark();
  const off = old?.c && old.r && !nw.at && nw.n ? gap(old.c, nw) : 0;
  if (!askTwist(old, nw, ti) && off > 6 && stream && crop && ti === M.turns.length - 1) recheck(old.k);
  const d = { n: nw.n, m: nw.m, k: old?.k || ++kid, ...(nw.v ? { v: nw.v, ...(nw.a != null ? { a: nw.a } : {}) } : {}) };
  if (old?.r) d.r = old.r;
  if (old?.raw) Object.assign(d, { raw: old.raw, lit: old.lit }, nw.at ? { at: nw.at.map((v) => +v.toFixed(4)) } : {});
  if (old?.c) d.c = nw.at ? [nw.at[0], nw.at[1], old.c[2], old.c[3]] : old.c;
  if (old) logFail(old, d, nw.at);
  t.d[Math.min(i, t.d.length)] = d;
  won = false;
  if (!old && ti === M.turns.length - 1) return after(d);
  save();
  render();
  const c = calc(M);
  if (c.win >= 0) return winner(c);
  onhold = false;
  armAuto(c);
  const r = c.rows[ti];
  Sound.say(["corr", ...(r?.lock ? Caller.score(r.sum, r.bust) : [Caller.dart(d)])], "Correction. " + (r?.lock ? r.sum : lab(d)));
  if (d.v && ti === M.turns.length - 1 && !notMe()) next(true, false, true); // en vinst som inte var det: nästa på tur
}
$("darts").onclick = $("hl").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) openEdit(+b.dataset.t, +b.dataset.i);
};
$("panels").onclick = (e) => e.target.closest(".pn") && openHist();
function openHist() {
  $("hist").showModal();
  drawHist();
}
$("hist").addEventListener("close", () => {
  const c = S.match && !$("play").hidden && calc(S.match);
  if (c && c.win >= 0) winner(c);
});
$("quick").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const T = S.match.turns.length - 1,
    i = +b.dataset.i;
  b.dataset.n == null ? openEdit(T, i) : setDart({ n: +b.dataset.n, m: +b.dataset.m }, T, i);
};
// Ett tryck på tavlan är en pil. Gå på tangentbord med Enter.
const onBoard = (el, f) => {
  const go = (e) => {
    const { n, m } = e.target.dataset;
    if (m == null) return;
    e.preventDefault();
    f({ n: +n, m: +m });
  };
  el.onclick = go;
  el.onkeydown = (e) => (e.key === "Enter" || e.key === " ") && go(e);
};
$("board").innerHTML = boardPad(false);
$("eboard").innerHTML = boardPad(true);
onBoard($("board"), throwAt);
function throwAt(D) {
  const c = calc(S.match);
  if (c.win >= 0 || notMe()) return;
  if (Net.remote) return c.lock && Net.cam ? null : Net.ask("kast", D);
  if (c.lock) {
    if (stream) return;
    next(true); // rundan är full, så det här är nästa spelares första pil
    if (notMe()) return;
  }
  const d = addDart(D);
  navigator.vibrate?.(12);
  if (d) after(d);
}
onBoard($("eboard"), (D) => setDart(D));
$("alts").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) setDart({ n: +b.dataset.n, m: +b.dataset.m });
};
$("edmiss").onclick = () => setDart({ n: 0, m: 0 });
$("phuse").onclick = () => cross?.pick && setDart(cross.pick);
$("eddel").onclick = () => dropDart(et, ei);
function dropDart(ti, i) {
  if (Net.remote) {
    $("edit").close();
    return Net.ask("bort", { k: S.match.turns[ti].d[i]?.k });
  }
  mark();
  const [d] = S.match.turns[ti].d.splice(i, 1);
  if (d?.r) {
    logFail(d, null);
    S.match.cam++;
    S.match.fix++;
  }
  won = false;
  if ($("edit").open) $("edit").close();
  save();
  render();
}
$("edit").addEventListener("close", () => {
  const c = S.match && calc(S.match);
  if (c && c.win >= 0) winner(c);
  else if (c) armAuto(c);
});
for (const b of document.querySelectorAll("[data-close]")) b.onclick = () => b.closest("dialog").close();
for (const i of ["edit", "sume", "hist", "sp", "menu", "player", "cams", "pair", "mchat", "dela"])
  $(i).addEventListener("click", (e) => {
    if (e.target === $(i)) $(i).close();
  });
$("miss").onclick = () => {
  if (Net.remote) return Net.ask("kast", { n: 0, m: 0 });
  const d = addDart({ n: 0, m: 0 });
  if (d) after(d);
};
$("undo").onclick = () => (render.watch ? openSum(lastMine()) : undo());
$("next").onclick = () => next(false, !!(stream && calc(S.match).lock));

// ---------- Ljudinställningar ----------
async function soundUI() {
  $("voice").checked = !!S.voice;
  $("says").inert = !S.voice;
  for (const k of ["dart", "left", "route", "msg"]) $("say" + k).checked = !!S.say[k];
  $("sayroute").disabled = !S.say.left;
  $("crowd").checked = S.crowd;
  $("music").checked = S.music;
  $("reaon").checked = S.rea !== false;
  for (const b of [$("snd"), $("more")]) {
    b.querySelector("use").setAttribute("href", S.voice ? "#i-sp" : "#i-mu");
    b.setAttribute("aria-label", S.voice ? "Ljud, speaker på" : "Ljud, speaker av");
  }
  const own = Object.fromEntries((await Store.all("songs")).map((s) => [s.id, s.name]));
  $("songs").innerHTML = [
    ["leg", "Leg klart"],
    ["set", "Set klart"],
    ["match", "Match klar"],
  ]
    .map(
      ([k, t]) =>
        `<div><span>${t}<small>${own[k] ? esc(own[k]) : "Inbyggd låt"}</small></span><button data-play="${k}">Lyssna</button>${own[k] ? `<button data-drop="${k}">Ta bort</button>` : `<label class="btn">Egen låt<input type="file" accept="audio/*" data-song="${k}"></label>`}</div>`,
    )
    .join("");
}
$("voice").onchange = (e) => {
  S.voice = e.target.checked;
  save();
  soundUI();
  if (S.voice) Sound.say(["gameon"], "Game on!");
  else Sound.hush();
};
for (const k of ["dart", "left", "route", "msg"])
  $("say" + k).onchange = (e) => {
    S.say[k] = e.target.checked;
    save();
    soundUI();
  };
$("crowd").onchange = (e) => {
  S.crowd = e.target.checked;
  save();
  Sound.cheer("small");
};
$("reaon").onchange = (e) => {
  S.rea = e.target.checked;
  save();
};
$("music").onchange = (e) => {
  S.music = e.target.checked;
  save();
  S.music ? Sound.tune("leg", false) : Sound.stopTune();
};
$("songs").onclick = (e) => {
  const { play, drop } = e.target.dataset;
  if (play) {
    S.music = true;
    save();
    soundUI();
    Sound.hush();
    Sound.tune(play, false);
  }
  if (drop) Store.del("songs", drop).then(soundUI);
};
$("songs").onchange = async (e) => {
  const k = e.target.dataset.song,
    f = e.target.files?.[0];
  if (!k || !f) return;
  await Store.put("songs", { id: k, name: f.name, blob: f });
  await soundUI();
  Sound.tune(k, false);
};
const test = () => {
  S.voice = true;
  save();
  soundUI();
  const n = nameKey(names()[trainee()]);
  Sound.cheer("big");
  Sound.say(["c180", n, "req", "n121"], "One hundred and eighty!");
};
$("listen2").onclick = test;
$("snd").onclick = $("more").onclick = () => {
  Sound.unlock();
  soundUI();
  $("sp").showModal();
};
$("sp").addEventListener("close", () => Sound.stopTune());

// ---------- Statistik ----------
$("stats").onclick = async (e) => {
  const b = e.target.closest("button, [data-tip]");
  if (!b) return;
  const d = b.dataset;
  if (d.tip) b.closest("svg").nextElementSibling.textContent = d.tip;
  if (d.who) {
    Stats.who = d.who;
    Stats.draw();
  }
  if (d.act === "marken") return Marken.open("stats");
  if (d.rep) {
    const r = await Store.get("repris", +d.rep);
    if (r) Dela.open(null, r);
    return;
  }
  if (d.span != null) {
    Stats.span = +d.span;
    Stats.draw();
  }
  if (d.open) {
    const r = Stats.all.find((r) => r.id === +d.open);
    $("mt").textContent = `${day(r.date)}, ${gname(r.game)}`;
    $("mb").innerHTML = Stats.table(r);
    $("mdela").hidden = !(r.won >= 0);
    $("mdela").onclick = () => Dela.open(r);
    $("onematch").showModal();
  }
  if (d.del) {
    // två tryck, så att en match inte försvinner av misstag
    if (!b.dataset.sure) {
      const x = b.innerHTML;
      b.dataset.sure = 1;
      b.textContent = "Radera?";
      setTimeout(() => {
        delete b.dataset.sure;
        b.innerHTML = x;
      }, 3000);
    } else {
      await Store.del("matches", +d.del);
      Moln.forget(d.del);
      if (S.match?.id === +d.del) S.match = null;
      save();
      Stats.open(Stats.who);
    }
  }
  // bilderna packas till en fil och delas i samma tryck. Hinner mobilen glömma trycket blir det en knapp till.
  if (d.act === "pack") {
    b.disabled = true;
    b.textContent = "Packar bilderna …";
    await Samla.build(!Samla.fresh).catch((e) => Vision.fault(e));
    if (navigator.userActivation?.isActive && (await Samla.send(true).catch(() => false))) await Samla.tally();
    Stats.draw();
  }
  if (d.act === "send") {
    b.disabled = true;
    if (await Samla.send().catch(() => false)) await Samla.tally();
    Stats.draw();
  }
  if (d.act === "wipe") {
    if (b.textContent === "Rensa") {
      b.textContent = "Säker?";
      setTimeout(() => (b.textContent = "Rensa"), 3000);
    } else {
      await Samla.wipe();
      Stats.open(Stats.who);
    }
  }
};

// ---------- Spela, pausa och meny ----------
const started = () => !!S.match && (S.match.done.length > 0 || S.match.turns.some((t) => t.d.length));
function begin() {
  // från uppställningen börjar alltid en ny match, en pausad sparas i statistiken
  if (["lobby", "room", "karriar"].includes(view)) {
    keepScore();
    S.match = view === "room" ? Net.build() : view === "karriar" ? Karriar.match() : null;
    // alla andra hann gå medan kameran riktades in
    if (S.match?.net && !Net.me && !Net.links.length) return Net.toRoom();
  }
  view = "play";
  const fresh = !started();
  if (!S.match) {
    const L = lineup(),
      game = curGame(),
      [needL, needS] = matchLen(game);
    S.match = newMatch({
      game,
      out: S.out,
      names: L.map((i) => names()[i]),
      needL,
      needS,
      bots: L.map((i) => S.bots[i]),
      focus: game === "focus" ? S.focus : game === "dub" ? S.dub : 0,
      lag: S.tab !== "train" && S.lag && S.team !== "bot",
      lu: L,
      team: S.team,
    });
    Duell.mark(S.match);
    Tranare.mark(S.match);
    Liga.mark(S.match);
  }
  hist = [];
  // fortsätter matchen efter en omladdning får den andra mobilen komma tillbaka med samma kod
  if (!Net.on && !S.match.net) {
    const r = !fresh && S.room && Date.now() - S.room.t < 6 * HOURS ? S.room.code : null;
    S.room = null;
    if (r) Net.openRoom(r).catch(() => {});
  }
  if (S.match.net) {
    Net.resume();
    Net.ready = true;
    Net.hello();
  }
  save();
  show("play");
  render();
  soundUI();
  lock();
  guard();
  const c = calc(S.match);
  if (c.win >= 0) winner(c);
  else if (fresh) Caller.leg(S.match);
}
// Bakåtknappen på mobilen öppnar menyn i stället för att lämna matchen
function guard() {
  try {
    if (history.state !== "spel") history.pushState("spel", "");
  } catch {}
}
addEventListener("popstate", () => {
  if ($("play").hidden && $("calib").hidden) return back();
  guard();
  if (!$("play").hidden && !document.querySelector("dialog[open]")) openMenu();
});
function openMenu() {
  const M = S.match;
  stopAuto();
  $("menut").textContent = "Paus";
  $("menus").textContent =
    [
      gname(M.game),
      isX01(M.game) && outText(M.out).toLowerCase(),
      M.needS > 1 && `set ${M.setNo + 1}`,
      (M.needL > 1 || M.needS > 1) && `leg ${M.legNo + 1}`,
    ]
      .filter(Boolean)
      .join(", ") + (MODES[M.game] ? ". " + MODES[M.game].about : "");
  $("mcam").hidden = !stream;
  $("mask").hidden = !padOn() || M.out !== "double";
  $("mask").lastElementChild.textContent = S.askDbl === false ? "Av" : "På";
  $("mpair").hidden = !!M.net || Net.remote;
  $("mpair").firstChild.data = Net.hosting() && Net.live ? `${Net.far.name} är med` : "Koppla en mobil till";
  $("recal").hidden = $("mguide").hidden = $("msnd").hidden = Net.remote;
  $("quit").firstChild.data = Net.remote ? "Koppla från" : "Till startsidan";
  $("quit").lastElementChild.textContent = Net.remote
    ? "Matchen fortsätter på den andra mobilen"
    : "Matchen sparas, så att du kan fortsätta senare";
  $("recal").textContent = stream ? "Rikta in kameran igen" : "Starta kameran";
  molnMenu();
  $("full").hidden = !document.fullscreenEnabled;
  $("full").textContent = document.fullscreenElement ? "Lämna helskärm" : "Helskärm";
  $("menu").showModal();
}
$("menub").onclick = openMenu;
$("menu").addEventListener("close", () => S.match && !$("play").hidden && armAuto(calc(S.match)));
$("mcam").onclick = () => {
  $("menu").close();
  openCam();
};
$("mhist").onclick = () => {
  $("menu").close();
  openHist();
};
$("msnd").onclick = () => {
  $("menu").close();
  $("snd").onclick();
};
$("full").onclick = () => {
  $("menu").close();
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
};
$("quit").onclick = () => {
  if (Net.remote) return Net.part();
  $("menu").close();
  keepScore();
  stopAuto();
  stopCam();
  Sound.hush();
  Sound.stopTune();
  const w = wl;
  wl = null;
  w?.release().catch(() => {});
  view = S.match?.cup != null ? "cup" : "home";
  Net.leave();
  show("setup");
  setup();
  loadPast();
};
$("nocam").onclick = () => {
  Sound.unlock();
  stopCam();
  status(HAND, "");
  begin();
};

// ---------- Kontakt med bakgrundstråden ----------
const VERSION = "2027-01-02 a",
  EYE = "2026-12-27b"; // höjs när avläsningen ändras, då börjar inlärningen av spetsarna om
// Mobilens lutningssensor: vet vad som är uppåt i rummet, även när mobilen står på sidan eller skärmen är låst
const Tilt = {
  v: null,
  t: 0,
  async start() {
    if (this.on || !("DeviceMotionEvent" in window)) return;
    this.on = true;
    // iPhone räknar åt andra hållet än alla andra
    addEventListener("devicemotion", (e) => {
      const g = e.accelerationIncludingGravity;
      if (g?.x == null || g.y == null || g.z == null) return;
      const s = IOS ? -1 : 1,
        n = [g.x * s, g.y * s, g.z * s];
      if (Math.hypot(...n) < 5) return;
      this.v = this.v ? this.v.map((q, i) => q * 0.85 + n[i] * 0.15) : n;
      this.t = Date.now();
    });
    // en del webbläsare vill att man frågar först
    try {
      await DeviceMotionEvent.requestPermission?.();
    } catch {}
  },
  // uppåt i kamerabilden: x åt höger, y nedåt, z in i bilden
  up() {
    if (!this.v || Date.now() - this.t > 3000 || track?.getSettings?.().facingMode === "user") return null;
    const a = ((screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a),
      [x, y, z] = this.v;
    return [x * c - y * s, -(x * s + y * c), -z];
  },
};
const Vision = {
  errs: [],
  fault(e) {
    console.warn(e);
    this.errs.push(new Date().toISOString() + " " + String((e && e.stack) || e));
    if (this.errs.length > 20) this.errs.shift();
  },
  // En del mobiler ger fel utsnitt när bilden klipps direkt ur videon. Jämför med det vanliga sättet innan vi litar på det.
  async trust() {
    if (!this.worker || !this.bitmaps) return;
    const c = document.createElement("canvas"),
      W = vw(),
      H = vh(),
      a = [Math.round(W * 0.2), Math.round(H * 0.3), Math.round(W * 0.5), Math.round(H * 0.4)];
    c.width = c.height = 24;
    const x = c.getContext("2d", { willReadFrequently: true }),
      px = () => x.getImageData(0, 0, 24, 24).data;
    try {
      vid.pause();
      const b = await createImageBitmap(vid, ...a.map((v) => Math.round(v * dens())), {
        resizeWidth: 240,
        resizeHeight: 240,
        resizeQuality: "medium",
      });
      x.drawImage(b, 0, 0, 24, 24);
      const p = px();
      film(x, ...a, 0, 0, 24, 24);
      const q = px();
      let s = 0,
        t = 0,
        m = 0;
      for (let i = 0; i < p.length; i++) if (i % 4 < 3) m += q[i] / 1728;
      for (let i = 0; i < p.length; i++)
        if (i % 4 < 3) {
          s += Math.abs(p[i] - q[i]);
          t += Math.abs(q[i] - m);
        }
      // äldre Safari struntar i storleken man ber om
      if (b.width !== 240 || b.height !== 240 || s > t * 0.5 + 1728 * 6) {
        this.bitmaps = false;
        this.fault("Direktklippning ur videon stämmer inte, använder canvas");
      }
    } catch (e) {
      this.bitmaps = false;
      this.fault(e);
    }
    vid.play().catch(() => {});
  },
  jobs: new Map(),
  id: 0,
  bitmaps: "OffscreenCanvas" in window && "createImageBitmap" in window,
  init() {
    return (this.ready ||= new Promise((ok) => {
      const direct = () => {
        clearTimeout(t);
        this.worker?.terminate();
        this.worker = null;
        this.local ||= new Engine();
        Spets.load("spets.bin" + TAG).catch(() => {});
        for (const j of this.jobs.values()) j(null);
        this.jobs.clear();
        ok();
      };
      const t = setTimeout(direct, 6000);
      if (location.protocol === "file:") return direct();
      try {
        const w = (this.worker = new Worker("worker.js" + TAG));
        let up = false;
        w.onerror = () => (up ? Vakt.rethread() : direct());
        w.onmessage = ({ data: { id, r, err } }) => {
          if (err) this.fault(err);
          if (r === "ok") {
            up = true;
            clearTimeout(t);
            return ok();
          }
          const j = this.jobs.get(id);
          this.jobs.delete(id);
          j?.(r);
        };
        w.postMessage({ id: 0, m: { t: "ping" } });
      } catch {
        direct();
      }
    }));
  },
  // Släng tråden, så att init() startar en ny
  drop() {
    this.worker?.terminate();
    this.worker = this.ready = null;
    for (const j of this.jobs.values()) j(null);
    this.jobs.clear();
  },
  // Klipp ut en del av kamerabilden och låt motorn räkna på den
  async ask(m, a) {
    await this.init();
    let img = null;
    if (a) {
      const [x, y, cw, ch, w, h] = a,
        D = dens();
      if (this.worker && this.bitmaps) {
        try {
          const b = createImageBitmap(vid, Math.round(x * D), Math.round(y * D), Math.round(cw * D), Math.round(ch * D), {
              resizeWidth: w,
              resizeHeight: h,
              resizeQuality: "medium",
            }),
            bmp = await Promise.race([b, nap(4000)]);
          if (!bmp) {
            b.then((late) => late.close()).catch(() => {});
            return null; // videon har frusit, vakten tar hand om det
          }
          img = { bmp };
        } catch {
          this.bitmaps = false;
        }
      }
      if (!img) {
        if (work.width !== w || work.height !== h) {
          work.width = w;
          work.height = h;
        }
        film(wx, x, y, cw, ch, 0, 0, w, h);
        img = { data: wx.getImageData(0, 0, w, h).data, w, h };
      }
    }
    if (!this.worker) {
      try {
        return this.local.handle(m, img);
      } catch (e) {
        this.fault(e);
        return null;
      }
    }
    return new Promise((ok) => {
      const id = ++this.id,
        max = m.t === "frame" ? 12000 : 30000;
      // svarar inte tråden har mobilen stängt den. Har sidan legat i bakgrunden får den en chans till.
      let due = 0,
        t = 0;
      const wait = () => {
          due = Date.now() + max;
          t = setTimeout(late, max);
        },
        late = () => {
          if (document.hidden || Date.now() - due > 2000) return wait();
          this.jobs.delete(id);
          ok(null);
          Vakt.rethread();
        };
      wait();
      this.jobs.set(id, (r) => {
        clearTimeout(t);
        ok(r);
      });
      if (img?.bmp) this.worker.postMessage({ id, m, bmp: img.bmp }, [img.bmp]);
      else if (img) this.worker.postMessage({ id, m, buf: img.data.buffer, w: img.w, h: img.h }, [img.data.buffer]);
      else this.worker.postMessage({ id, m });
    });
  },
};
const wholeFrame = () => [0, 0, vw(), vh(), vw(), vh()];

// ---------- Kamera ----------
const vid = $("vid"),
  work = document.createElement("canvas"),
  wx = work.getContext("2d", { willReadFrequently: true });
let stream = null,
  track = null,
  cam = { darts: 0, pre: null, gen: 0 }, // läget i motorn efter senaste bilden
  crop = null, // utsnittet som följs just nu
  G0 = null, // geometrin som pilarnas lägen räknas i
  timer = 0,
  run = 0, // höjs när kameran startas om, så att gamla svar kastas
  pts = null,
  lens = null,
  fine = false,
  how = "guess", // hur vi vet var 20 sitter: tap, digits, up (lutningssensorn) eller guess
  ask20 = false, // siffrorna och sensorn säger olika
  dir20 = null,
  touched = false,
  tries = 0,
  shots = [];
function fail(t, short = "Kameran startade inte") {
  $("err").textContent = t;
  $("err").hidden = false;
  if (from === "play" && S.match) {
    // matchen är igång: spela vidare för hand
    stopCam();
    show("play");
    render();
    return status(short, "warn");
  }
  if (view === "play") view = "home";
  stopCam();
  show("setup");
  setup();
}
function stopCam() {
  if (stream && S.match && !Net.remote) for (const d of turn().d) if (d.r) Samla.keep(d, d, d.at);
  run++;
  HD.reset();
  clearTimeout(timer);
  Vakt.stop();
  stream?.getTracks().forEach((t) => t.stop());
  vid.srcObject = null;
  stream = track = crop = null;
  cam = { darts: 0, pre: null, gen: 0 };
  $("thumb").hidden = $("shot").hidden = true;
}
let from = "setup"; // sidan man kom ifrån när kameran startades
$("cam").onclick = async () => {
  if (Guide.first(() => $("cam").onclick())) return; // första gången: visa hur mobilen ställs
  from = $("play").hidden ? "setup" : "play";
  Sound.unlock();
  Tilt.start();
  $("err").hidden = true;
  save();
  if (!navigator.mediaDevices?.getUserMedia)
    return fail(
      "Webbläsaren släpper inte fram kameran här. Öppna sidan i Chrome eller Safari via en https-adress.",
      "Kameran går inte att nå här",
    );
  $("cam").disabled = true;
  try {
    guard(); // före kameran: på iPhone kan ett nytt steg i historiken pausa en kamera som är igång
    stream = await openLens();
  } catch (e) {
    return fail(
      e.name === "NotFoundError"
        ? "Ingen kamera hittades på enheten."
        : e.name === "NotReadableError"
          ? "Kameran används av en annan app. Stäng den och försök igen."
          : "Kameran är inte tillgänglig. Tillåt kameran om du får frågan och tryck en gång till. I Claude-appen går det inte: öppna sidans länk i Chrome eller Safari i stället.",
      { NotFoundError: "Ingen kamera hittades", NotReadableError: "Kameran används av en annan app" }[e.name] ||
        "Tillåt kameran och tryck igen",
    );
  } finally {
    $("cam").disabled = false;
  }
  track = stream.getVideoTracks()[0];
  vid.srcObject = stream;
  try {
    await vid.play();
  } catch {}
  await Vision.init();
  if (vw()) await Vision.trust();
  if (!stream) return;
  Vakt.start();
  const cap = track.getCapabilities?.() || {};
  $("torch").hidden = !cap.torch;
  $("zoomw").hidden = !cap.zoom;
  zoomer = { n: 0, own: false, start: track.getSettings?.().zoom || 1 };
  if (cap.zoom) {
    const z = $("zoom");
    z.min = cap.zoom.min;
    z.max = Math.min(cap.zoom.max, 5);
    z.step = cap.zoom.step || 0.1;
    z.value = track.getSettings().zoom || 1;
  }
  openCal();
};
// ---------- Zoom ----------
// Kameran zoomar själv in tills tavlan fyller bilden. Fler bildpunkter per millimeter ger säkrare poäng.
let zoomer = { n: 0, own: false, start: 1 }; // antal inzoomningar, spelaren har dragit själv, zoomen från början
async function setZoom(z) {
  try {
    await track.applyConstraints({ advanced: [{ zoom: z }] });
  } catch {
    return false;
  }
  $("zoom").value = z;
  return true;
}
// Hur många gånger större tavlan kan bli innan den eller pilarna hamnar utanför bild. mid: om den stod mitt i bilden
function room(mid) {
  const W = vw(),
    H = vh(),
    Hm = homography(CAL, pts),
    [x0, y0, x1, y1] = reach(Hm, makeGeom(Hm, W, H, W / 2, H / 2), S0(pts) * 0.08, 125);
  return mid
    ? Math.min(W / (x1 - x0), H / (y1 - y0))
    : Math.min(W / 2 / Math.max(W / 2 - x0, x1 - W / 2), H / 2 / Math.max(H / 2 - y0, y1 - H / 2));
}
const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
// Vi vet var tavlan är, och därmed var den hamnar efter zoomningen. Följ med dit i stället för att leta från noll.
// Går det inte (oskarpt, fel objektiv) backar zoomen, och tavlan är fortfarande hittad.
async function autoZoom() {
  const c = track?.getCapabilities?.().zoom;
  if (!c || zoomer.own || zoomer.n > 2) return;
  const now = track.getSettings().zoom || 1,
    g = geom(),
    want = Math.min(1200 / Math.max(g.cw, g.ch) / dens(), room(), 3.5),
    z = Math.max(Math.min(c.min, now), Math.min(c.max, now * want)),
    f = z / now;
  if (f < (zoomer.n ? 1.25 : 1.15)) return;
  zoomer.n++;
  const id = run,
    old = { pts, lens, fine },
    mid = [vw() / 2, vh() / 2],
    goal = pts.map((p) => p.map((v, i) => mid[i] + (v - mid[i]) * f)),
    stop = () => id !== run || $("calib").hidden || touched || drag || zoomer.own;
  say("Tavlan är hittad", "Zoomar in, så att spetsarna syns tydligare.");
  $("caldone").disabled = true;
  $("caldone").textContent = "Zoomar in …";
  if (await setZoom(z)) {
    const t0 = Date.now();
    while (Date.now() - t0 < 4000) {
      await nap(300);
      if (stop()) return;
      const r = await Vision.ask({ t: "follow", pts: goal, zoomed: true }, wholeFrame());
      if (stop()) return;
      if (r) {
        ({ pts, lens, fine } = r);
        return autoZoom(); // inzoomad syns läget bättre: räcker det, eller ett steg till?
      }
    }
    await setZoom(now);
    await nap(500);
    await Vision.ask({ t: "fresh" });
    if (stop()) return;
  }
  ({ pts, lens, fine } = old);
  zoomer.n = 9;
}
$("zoom").oninput = async (e) => {
  zoomer.own = true;
  touched = false;
  pts = null;
  tint(null);
  say("Letar efter tavlan", "");
  draw();
  await setZoom(+e.target.value);
  Vision.ask({ t: "fresh" });
};
let torch = false;
$("torch").onclick = () => {
  torch = !torch;
  track?.applyConstraints({ advanced: [{ torch }] }).catch(() => {});
  $("torch").textContent = torch ? "Släck lampan" : "Tänd lampan";
};

// ---------- Rikta in ----------
// Allt räknas i en bild som är högst 2560 bred. Är kamerans bild skarpare tas de extra bildpunkterna med i utsnittet runt tavlan.
const dens = () => Math.max(1, Math.max(vid.videoWidth, vid.videoHeight) / 2560),
  dimNow = () => vid.videoWidth + "x" + vid.videoHeight,
  // rita en del av kamerabilden
  film = (x, a, b, w, h, ...to) => {
    const d = dens();
    x.drawImage(vid, a * d, b * d, w * d, h * d, ...to);
  };
const vw = () => Math.round(vid.videoWidth / dens()),
  vh = () => Math.round(vid.videoHeight / dens()),
  NAMES = ["20|1", "6|10", "3|19", "11|14"];
// Rubrik och en rad om vad du gör nu. Med betyg: hur bra mobilen står, och de fyra saker som avgör det
function say(h, t, grade) {
  const B = pts && grade ? place() : null,
    li = (n, k) => `<li class="${!B ? "" : B.parts[k] >= 0.75 ? "ok" : "no"}">${n}</li>`,
    points = B && Math.round(Math.min(100, Math.max(1, B.now)));
  $("calh").textContent = h || { bra: "Bra placering", hyfsad: "Hyfsad placering", dålig: "Dålig placering" }[B.level];
  $("calmsg").textContent =
    t ||
    (B.level === "bra"
      ? "Ta bort alla pilar och tryck på Spela. Fel siffror? Tryck på 20 på tavlan."
      : `${B.tip} ${B.level === "hyfsad" ? "Du kan spela ändå, men fler pilar läses fel." : "Som den står nu blir för många pilar fel."}`);
  $("calp").textContent = B ? points : "";
  $("calp").setAttribute("aria-label", B ? `Betyg ${points} av 100` : "");
  $("calb").className = B ? { bra: "f3", hyfsad: "f2", dålig: "f0" }[B.level] : "";
  $("checks").innerHTML = li("Avstånd", "size") + li("Vinkel", "tilt") + li("Ljus", "light") + li("Stadig", "still");
  $("calib").style.setProperty("--klart", B ? points / 100 : 0);
  $("caldone").disabled = !pts || B?.level === "dålig";
  $("caldone").textContent = !pts
    ? "Väntar på tavlan"
    : B?.level === "dålig"
      ? "Flytta mobilen först"
      : B?.level === "hyfsad"
        ? "Spela ändå"
        : "Spela";
}
const NEAR = "Dra varje punkt till trådkorset mellan talen, på dubbelringens ytterkant.";
// Zooma in på tavlan när den är hittad, så att rutnätet går att granska
let zoomed = 1;
function lensTo() {
  const L = $("lens"),
    b = $("stage").getBoundingClientRect(),
    W = vw(),
    H = vh();
  if (drag || touched) return;
  if (!pts || !W || !b.width) {
    zoomed = 1;
    L.style.transform = "";
    return;
  }
  const k = Math.min(b.width / W, b.height / H),
    c = app(homography(CAL, pts), 0, 0),
    R = Math.max(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))) * 1.42 * k,
    z = Math.max(1, Math.min(4, Math.min(b.width, b.height) / 2 / R)),
    x = (W / 2 - c[0]) * k * z,
    y = (H / 2 - c[1]) * k * z;
  // små darrningar får inte flytta bilden
  if (L.style.transform && Math.abs(z - zoomed) < 0.06 && Math.hypot(x - lensTo.x, y - lensTo.y) < 8) return;
  lensTo.x = x;
  lensTo.y = y;
  zoomed = z;
  L.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${z.toFixed(3)})`;
}
function openCal() {
  run++;
  clearTimeout(timer);
  pts = null;
  touched = false;
  dir20 = null;
  tries = 0;
  if (!zoomer.own) zoomer.n = 0;
  placeReset();
  HD.tried = false;
  show("calib");
  lock();
  guard();
  say("Letar efter tavlan", "Rikta bakkameran så att hela tavlan syns.");
  draw();
  seek();
}
async function seek() {
  clearTimeout(timer);
  const id = run;
  if ($("calib").hidden) return;
  if (vw() && !drag && !touched) {
    const dim = dimNow(),
      // hittad med säkra siffror: följ den bara, det går mycket fortare än att leta igen
      sure = pts && fine && tries < 2 && (how === "digits" || how === "tap") && !ask20,
      f = await Vision.ask(sure ? { t: "follow", pts } : { t: "find", dir20, up: Tilt.up() }, wholeFrame());
    if (id !== run || $("calib").hidden) return;
    if (drag || touched || dim !== dimNow()) {
      if (!touched) dir20 = null;
    } else if (f) {
      tries = 0;
      ({ pts, lens, fine } = f);
      if (!sure) ((how = f.how), (ask20 = f.ask));
      await autoZoom();
      if (id !== run || $("calib").hidden) return;
      if (pts && !touched && (await sharpen())) return void (timer = setTimeout(seek, 100));
      if (id !== run || $("calib").hidden) return;
      if (pts && !touched) verdict();
    } else if (++tries > 4 || !pts) {
      pts = null;
      say("Letar efter tavlan", "Hela tavlan ska synas i bra ljus. Du kan också dra de fyra punkterna till dubbelringens ytterkant.");
      // inzoomad och tavlan är borta: mobilen har nog flyttats, börja om utzoomad
      if (tries > 2 && !zoomer.own && (track?.getSettings?.().zoom || 1) > zoomer.start * 1.05) {
        await setZoom(zoomer.start);
        await nap(400);
        await Vision.ask({ t: "fresh" });
        zoomer.n = 0;
        tries = 0;
      }
    }
    draw();
  }
  timer = setTimeout(seek, touched ? 1500 : 600);
}
const geom = () => cropFor(pts, lens, vw(), vh(), 1000, null, dens());
function verdict() {
  if (how === "guess" || ask20)
    say("Stämmer siffrorna?", "Jämför de gula siffrorna med tavlans. Om de är fel: tryck på 20 på tavlan.", true);
  else say("", "", true);
}
let drag = null,
  tap = null;
function draw() {
  const W = vw() || 16,
    H = vh() || 9,
    o = $("ov");
  o.setAttribute("viewBox", `0 0 ${W} ${H}`);
  o.setAttribute("preserveAspectRatio", "xMidYMid meet");
  lensTo();
  if (!vw()) {
    o.innerHTML = "";
    return;
  }
  const P = pts || CAL.map(([x, y]) => [W / 2 + x * Math.min(W, H) * 0.36, H / 2 + y * Math.min(W, H) * 0.36]);
  if (!pts && touched) pts = P;
  const h = homography(CAL, P),
    b = $("stage").getBoundingClientRect(),
    u = 1 / Math.min(b.width / W, b.height / H) / zoomed,
    D = 57.2958;
  const ring = (r) =>
    "M" +
    [...Array(73)]
      .map((_, i) =>
        app(h, (r / RMM) * Math.sin((i * 5) / D), (-r / RMM) * Math.cos((i * 5) / D))
          .map((v) => v.toFixed(1))
          .join(" "),
      )
      .join("L");
  let d = RINGS.map(ring).join("");
  for (let i = 0; i < 20; i++) {
    const a = (i * 18 + 9) / D;
    d +=
      "M" + app(h, (15.9 / RMM) * Math.sin(a), (-15.9 / RMM) * Math.cos(a)).join(" ") + "L" + app(h, Math.sin(a), -Math.cos(a)).join(" ");
  }
  // alla siffror innanför dubbelringen, så att de går att jämföra med tavlans egna
  const big = Math.max(11, Math.min(20, (S0(P) / u) * 0.11)) * u;
  const num = pts
    ? ORDER.map((n, i) => {
        const [x, y] = app(h, 0.79 * Math.sin((i * 18) / D), -0.79 * Math.cos((i * 18) / D)),
          f = n === 20 ? big * 1.35 : big;
        return `<text x="${x.toFixed(1)}" y="${(y + f * 0.35).toFixed(1)}" style="font-size:${f.toFixed(1)}px;stroke-width:${3.5 * u}px">${n}</text>`;
      }).join("")
    : "";
  o.innerHTML =
    (pts ? `<path d="${d}"/>${num}` : "") +
    P.map(
      (p, i) =>
        `<circle cx="${p[0]}" cy="${p[1]}" r="${(drag?.i === i ? 7 : touched || !pts ? 14 : 5) * u}"/>` +
        (pts && !touched
          ? ""
          : `<text x="${p[0]}" y="${p[1] - 22 * u}" style="font-size:${15 * u}px;stroke-width:${4 * u}px">${NAMES[i]}</text>`),
    ).join("");
  o._P = P;
}
// Hur många skärmpunkter en bildpunkt är, och var i kamerabilden ett tryck hamnade
const ovBox = () => {
  const b = $("ov").getBoundingClientRect(),
    k = Math.min(b.width / vw(), b.height / vh()) || 1;
  return { k, x: b.left + (b.width - vw() * k) / 2, y: b.top + (b.height - vh() * k) / 2 };
};
const toV = (e) => {
  const b = ovBox();
  return [(e.clientX - b.x) / b.k, (e.clientY - b.y) / b.k];
};
$("ov").onpointerdown = (e) => {
  if (!vw()) return;
  tap = { x: e.clientX, y: e.clientY, v: toV(e), t: Date.now(), had: !!pts, old: [pts && pts.map((p) => [...p]), lens, fine, touched] };
  const P = $("ov")._P,
    v = toV(e);
  let i = 0,
    b = 1e9;
  P.forEach((p, j) => {
    const q = Math.hypot(p[0] - v[0], p[1] - v[1]);
    if (q < b) {
      b = q;
      i = j;
    }
  });
  // bara ett tag nära en av punkterna får flytta den, annars räcker en stöt för att förstöra inriktningen
  if (pts && !touched && b * ovBox().k > 40) return;
  touched = true;
  lens = null;
  fine = false;
  pts = P.map((p) => [...p]);
  drag = { i, dx: pts[i][0] - v[0], dy: pts[i][1] - v[1] };
  $("ov").setPointerCapture(e.pointerId);
  $("loupe").hidden = false;
  move(e);
  say("Rikta in för hand", NEAR);
};
function move(e) {
  if (!drag) return;
  const v = toV(e),
    p = [v[0] + drag.dx, v[1] + drag.dy],
    o = pts[drag.i];
  pts[drag.i] = p;
  if (!homography(CAL, pts)) pts[drag.i] = o;
  draw();
  const L = $("loupe").getContext("2d"),
    r = Math.min(vw(), vh()) * 0.045;
  L.fillStyle = "#000";
  L.fillRect(0, 0, 132, 132);
  film(L, p[0] - r, p[1] - r, 2 * r, 2 * r, 0, 0, 132, 132);
  L.strokeStyle = "#fff";
  L.beginPath();
  L.moveTo(66, 40);
  L.lineTo(66, 92);
  L.moveTo(40, 66);
  L.lineTo(92, 66);
  L.stroke();
}
$("ov").onpointermove = move;
$("ov").onpointerup = $("ov").onpointercancel = async (e) => {
  if (!drag && !tap) return;
  const held = drag;
  drag = null;
  $("loupe").hidden = true;
  // ett kort tryck betyder "här är 20", ett drag flyttar en punkt
  if (tap?.had && Date.now() - tap.t < 450 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 9) {
    [pts, lens, fine, touched] = tap.old;
    const v = tap.v,
      H = homography(CAL, pts),
      c = app(H, 0, 0),
      R = Math.hypot(...app(inv3(H), ...v));
    tap = null;
    // bara ute vid siffrorna, så att en stöt mitt på tavlan inte vrider den
    if (R > 0.72 && R < 1.8) {
      dir20 = [v[0] - c[0], v[1] - c[1]];
      pts = upright(pts, ...dir20);
      how = "tap";
      ask20 = false;
      say("20 är flyttad", "Kolla att de gula siffrorna stämmer, ta bort alla pilar och tryck på Spela.", true);
    }
    return draw();
  }
  tap = null;
  if (!held) return;
  draw();
  const id = run,
    r = await Vision.ask({ t: "refine", pts }, wholeFrame());
  if (id !== run || drag) return;
  if (r) {
    ({ pts, lens } = r);
    fine = true;
  }
  if (r) say("Rutnätet sitter", "Linjerna drogs in mot trådarna. Ta bort alla pilar och tryck på Spela.", true);
  else say("Rikta in för hand", NEAR);
  draw();
};
$("auto").onclick = () => openCal();
$("calback").onclick = () => {
  stopCam();
  if (from === "play") {
    status(HAND, "");
    show("play");
    render();
  } else {
    show("setup");
    setup();
  }
};
$("camb").onclick = () => {
  stopAuto();
  $("cam").onclick();
};
$("recal").onclick = () => {
  $("menu").close();
  stopAuto();
  stream ? openCal() : $("cam").onclick();
};
$("caldone").onclick = async () => {
  Sound.unlock();
  if (!pts) return;
  const id = ++run;
  clearTimeout(timer);
  $("caldone").disabled = true;
  const r = await Vision.ask({ t: "start", pts, lens, w: vw(), h: vh(), dens: dens() });
  $("caldone").disabled = false;
  if (id !== run) return;
  if (r) ({ pts, lens } = r);
  aim(r?.gen);
  Object.assign(Nara, { fails: 0, lost: 0, moves: 0, tip: 0, due: 0 });
  skip = false;
  silent = 0;
  since = Date.now();
  camNote = "";
  begin();
  status("Håll tavlan tom …", "");
  $("thumb").hidden = false;
  loop();
};
// Nytt utsnitt efter inriktning. Motorn räknar ut samma utsnitt på sin sida.
function setCrop() {
  const old = crop;
  crop = { ...geom(), dim: dimNow(), zoom: zoomNow() };
  jumped(old, crop);
}
function aim(gen) {
  setCrop();
  G0 = crop.G;
  cam = { darts: 0, pre: null, gen };
  shots = [];
  const t = G0.tilt;
  if (Math.abs(t - (S.adjT ?? t)) > 12 || S.adjV !== EYE || !Array.isArray(S.adj)) ((S.adj = [0, 0]), (S.tips = []));
  S.adjV = EYE;
  S.adjT = t;
}
// Mobilen har knuffats eller vridits: hitta tavlan igen utan att störa spelet
let reTry = 0;
async function reAim() {
  if (Date.now() - reTry < 1500) return null; // nyss försökt
  reTry = Date.now();
  const id = run,
    r = await Vision.ask({ t: "reaim", up: Tilt.up(), how, dens: dens() }, wholeFrame());
  if (id !== run || !r) return false;
  ({ pts, lens } = r);
  if (r.gen !== cam.gen) aim(r.gen);
  else setCrop();
  return true;
}

// Motorn har låst rutnätet mot bilden: använd samma läge här
let nudge = 0;
function newGeo(g) {
  ({ pts, lens } = g);
  nudge = g.mm || 0;
  if (g.gen !== cam.gen) return; // nytt utsnitt: aim() tar hand om det
  crop.G = cropFor(pts, lens, vw(), vh(), 1000, crop).G;
  const b = g.base;
  G0 = cropFor(b.pts, b.lens, ...b.size, 1000, b.crop).G;
}
// Avståndet i mm från en träff till närmaste punkt i ett fält
function gap([x, y], f) {
  if (same(scoreAt(x, y), f)) return 0;
  for (let r = 1; r < 80; r++)
    for (let a = 0; a < 6.28; a += 0.13) if (same(scoreAt(x + (r / RMM) * Math.cos(a), y + (r / RMM) * Math.sin(a)), f)) return r;
  return 99;
}
// Rättades pilen till ett fält långt bort? Då kan rutnätet ligga snett: kolla det mot bilden och räkna om rundans andra pilar.
async function recheck(skipK) {
  const g = await Vision.ask({ t: "relock" });
  if (!g || !crop) return;
  newGeo(g);
  if (g.gen !== cam.gen) return aim(g.gen);
  if (g.mm < 2) return;
  for (const d of turn().d) {
    const p = photos.get(d.k);
    if (!p || !d.c || !d.r) continue;
    const [x, y] = G0.fine(p.cx, p.cy),
      D = scoreAt(x, y);
    d.c = [x, y, d.c[2], d.c[3]];
    if (d.raw) d.raw = d.c.map((v) => +v.toFixed(5));
    if (d.k === skipK || !same(d, { n: d.r[0], m: d.r[1] })) continue;
    d.n = D.n;
    d.m = D.m;
    d.r = [D.n, D.m];
  }
  save();
  render();
  status("Rutnätet är rättat", "on");
}

// ---------- Följ spelet ----------
function status(t, c) {
  const s = $("stat");
  if (s.textContent !== t) s.textContent = t;
  s.className = c;
  Net.tell();
}
// Närbild av senaste pilen, stor nog att se från kastlinjen: spetsen, trådarna runt om och vad den räknades som
let closeup = null;
function drawCloseup() {
  const p = photos.get(closeup.k),
    d = turn().d.find((q) => q.k === closeup.k) || S.match.turns.at(-2)?.d.find((q) => q.k === closeup.k);
  if (!p || !d) return false;
  const x = $("shot").getContext("2d"),
    mm = 27, // så många mm åt varje håll
    s = 260 / (mm * G0.s);
  x.fillStyle = "#000";
  x.fillRect(0, 0, 520, 520);
  const q = p.w / 480;
  x.drawImage(p.cv, 240 - 260 / s / q, 240 - 260 / s / q, 520 / s / q, 520 / s / q, 0, 0, 520, 520);
  x.strokeStyle = "#ffcb00";
  x.lineWidth = 2.5;
  wires(x, (u, v) => {
    const [a, b] = p.at(u / RMM, v / RMM);
    return [260 + (a - p.cx) * s, 260 + (b - p.cy) * s];
  });
  for (const [c, w] of [
    ["#000", 9],
    ["#fff", 5],
  ]) {
    x.lineWidth = w;
    x.strokeStyle = c;
    x.beginPath();
    x.arc(260, 260, 24, 0, 7);
    x.stroke();
  }
  if (d.q) return true; // frågan under bilden säger vad det blev
  x.font = "900 118px Anybody, Impact, sans-serif";
  x.textAlign = "center";
  x.lineJoin = "round";
  x.lineWidth = 20;
  x.strokeStyle = "#000";
  x.fillStyle = "#fff";
  x.strokeText(lab(d), 260, 470);
  x.fillText(lab(d), 260, 470);
  return true;
}
function thumb() {
  const near = !!closeup && Date.now() < closeup.till && drawCloseup();
  $("shot").hidden = !near;
  if (!near) closeup = null;
  const x = $("thumb").getContext("2d"),
    k = (200 / Math.min(crop.w, crop.h)) * 0.98,
    ox = (200 - crop.w * k) / 2,
    oy = (200 - crop.h * k) / 2;
  x.fillStyle = "#000";
  x.fillRect(0, 0, 200, 200);
  film(x, crop.x0, crop.y0, crop.cw, crop.ch, ox, oy, crop.w * k, crop.h * k);
  for (let s of shots) {
    if (cam.pre) s = app(cam.pre, s[0], s[1]);
    x.strokeStyle = "#ffcb00";
    x.lineWidth = 3;
    x.beginPath();
    x.arc(ox + s[0] * k, oy + s[1] * k, 7, 0, 7);
    x.stroke();
  }
}
// Spara närfoto av pilen: för rättning i bilden och för felrapporten
function snap(k, r) {
  const { x, y, w, h, cur, ref } = r.shot,
    G = G0,
    [cx, cy] = r.img,
    box = 76 * G.s;
  const canvas = (d) => {
    const c = newCanvas(w, h);
    c.getContext("2d").putImageData(new ImageData(d, w, h), 0, 0);
    return c;
  };
  const a = canvas(cur),
    b = canvas(ref),
    cv = newCanvas(480, 480);
  const q = cv.getContext("2d");
  q.fillRect(0, 0, 480, 480);
  q.drawImage(a, cx - box / 2 - x, cy - box / 2 - y, box, box, 0, 0, 480, 480);
  const jpg = (c) => new Promise((ok) => c.toBlob((o) => (free(c), ok(o)), "image/jpeg", 0.9));
  const f = (v) => +v.toFixed(4);
  photos.set(k, {
    cv,
    cx,
    cy,
    w: box,
    board: (u, v) => G0.fine(u, v),
    at: (u, v) => G0.toImage(u, v),
    jpg: Promise.all([jpg(a), jpg(b)]),
    meta: {
      hit: [f(r.x), f(r.y)],
      px: r.img.map(f),
      conf: f(r.conf),
      edge: r.edge,
      at: [x, y, w, h],
      H: G.H,
      s: f(G.s),
      tilt: f(G.tilt),
      adj: S.adj,
      raw: r.raw.map(f),
      dir: [f(r.ax), f(r.ay)],
      lit: r.lit,
      ai: r.ai,
      cam: [vid.videoWidth, vid.videoHeight, track?.getSettings?.().zoom || 1],
      crop: [crop.x0, crop.y0, crop.cw, crop.ch, crop.w, crop.h],
      k1: G0 && lens ? +lens.k1.toFixed(4) : 0,
      darts: r.darts,
      igen: [],
    },
  });
  dropPhotos(KEEP);
}
let tick = 0,
  lostSaid = 0;
async function loop() {
  clearTimeout(timer);
  const id = run;
  if (!crop || $("play").hidden) return;
  const t0 = performance.now();
  Vakt.beat = Date.now();
  try {
    await watch(id, t0);
  } catch (e) {
    Vision.fault(e); // ett fel i en bild får aldrig stoppa matchen
  }
  if (id !== run) return;
  // står allt stilla en stund räcker det att titta lite mer sällan, det håller iPhone sval
  const calm = IOS && Date.now() - since > 20000 ? 200 : 110;
  timer = setTimeout(loop, Math.max(20, calm - (performance.now() - t0)));
}
async function watch(id, t0) {
  if (Vakt.busy) return nap(200);
  if (vw() && !document.hidden) {
    if (dimNow() !== crop.dim) {
      status("Riktar in kameran igen …", "");
      const ok = await reAim();
      if (id !== run) return;
      if (!ok) return nap(300);
    }
    const c = calc(S.match);
    const r = await Vision.ask({ t: "frame", now: t0, wait: c.lock || c.win >= 0 || skip || notMe(), adj: S.adj }, [
      crop.x0,
      crop.y0,
      crop.cw,
      crop.ch,
      crop.w,
      crop.h,
    ]);
    HD.time(performance.now() - t0);
    if (id !== run) return;
    if (!r || r.type === "none") {
      if (++silent === 8) status("Bildtolkningen stannade. Tryck här", "warn");
    } else {
      silent = 0;
      const old = cam.gen;
      cam = { darts: r.darts, pre: r.pre, gen: old, hand: r.hand };
      if (r.geo) newGeo(r.geo);
      await react(r);
      if (r.twice && id === run) twice(r.twice);
      if (id !== run) return;
      if (r.gen !== old) aim(r.gen);
      if (r.type === "cleared" && r.fresh) Nara.due = Date.now() + 7000;
      else if (r.type === "ready" && !r.darts && Date.now() < Nara.due) await ((cutOff() && zoomOut(true)) || rezoom());
      if (id !== run) return;
      if (++tick % 4 === 0 || r.type === "dart") thumb();
      note(r, c.lock || notMe());
      if ($("cams").open) drawCam(r);
    }
  }
}
// ---------- Kamerafönstret ----------
let silent = 0,
  since = 0,
  camNote = "",
  camLog = [];
// Skriv ner vad motorn svarar, och säg till om bilden aldrig blir stilla
function note(r, locked) {
  const [lv, tol, nz, area] = r.dbg || [],
    f = (v) => +(v ?? 0).toFixed(2);
  if (r.type === "dart" ? r.fresh : r.type !== camNote) {
    camLog.push([
      new Date().toISOString().slice(11, 22),
      r.type,
      f(lv),
      f(tol),
      f(nz),
      f(area),
      ...(r.type === "dart" ? [f(r.x), f(r.y), f(r.conf)] : []),
    ]);
    if (camLog.length > 300) camLog.shift();
    camNote = r.type;
    since = Date.now();
  }
  if (r.type === "move" && !locked && Date.now() - since > 6000)
    status(lv > crop.w * crop.h * 0.0003 ? "Något rör sig framför tavlan" : "Bilden skakar. Ställ mobilen stadigt", "warn");
}
const SAYS = {
  move: "Väntar på att bilden ska bli stilla",
  ready: "Bilden är stilla. Redo för nästa pil",
  dart: "Såg pilen",
  wait: "Rundan är klar. Väntar på att pilarna hämtas",
  pull: "Pilar hämtas",
  cleared: "Tavlan är tom",
  blocked: "Något skymmer tavlan",
  moved: "Tavlan har flyttat sig i bilden",
};
function drawCam(r) {
  const o = $("camv"),
    x = o.getContext("2d", { willReadFrequently: true }),
    k = 700 / Math.max(crop.w, crop.h);
  if (o.width !== Math.round(crop.w * k) || o.height !== Math.round(crop.h * k)) {
    o.width = Math.round(crop.w * k);
    o.height = Math.round(crop.h * k);
  }
  film(x, crop.x0, crop.y0, crop.cw, crop.ch, 0, 0, o.width, o.height);
  if (tick % 5 === 0 || !drawCam.light) {
    const d = x.getImageData(0, 0, o.width, o.height).data,
      l = [];
    for (let i = 0; i < d.length; i += 4 * 97) l.push(d[i + 1]);
    drawCam.light = l.sort((a, b) => a - b)[Math.floor(l.length * 0.9)];
  }
  x.strokeStyle = "#ffcb00";
  x.lineWidth = 1.5;
  x.beginPath();
  for (const q of [170, 162, 107, 99, 15.9])
    for (let i = 0; i <= 72; i++) {
      const [u, v] = crop.G.toImage((q / RMM) * Math.cos(i / 11.459), (q / RMM) * Math.sin(i / 11.459));
      x[i ? "lineTo" : "moveTo"](u * k, v * k);
    }
  x.stroke();
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.strokeStyle = "#000";
  x.fillStyle = "#ffcb00";
  x.lineWidth = 4;
  ORDER.forEach((n, i) => {
    const [u, v] = crop.G.toImage(0.79 * Math.sin(i * 0.314159), -0.79 * Math.cos(i * 0.314159));
    x.font = `800 ${n === 20 ? 30 : 21}px sans-serif`;
    x.strokeText(n, u * k, v * k);
    x.fillText(n, u * k, v * k);
  });
  x.strokeStyle = "#ffcb00";
  x.lineWidth = 3;
  for (let s of shots) {
    if (cam.pre) s = app(cam.pre, s[0], s[1]);
    x.beginPath();
    x.arc(s[0] * k, s[1] * k, 9, 0, 7);
    x.stroke();
  }
  $("camt").textContent = SAYS[r.type] || "";
  const [lv = 0, tol = 0] = r.dbg || [],
    li = drawCam.light,
    row = (t, v, bad) => `<tr><th>${t}</th><td class="${bad ? "bad" : ""}">${v}</td></tr>`;
  $("camr").innerHTML =
    row("Ljus", li < 70 ? "Svagt, tänd mer" : "Bra", li < 70) +
    row("Upplösning", HD.big() ? "4K" : `${Math.max(vid.videoWidth, vid.videoHeight)} × ${Math.min(vid.videoWidth, vid.videoHeight)}`) +
    row("Tavlans storlek i bild", crop.G.s < 1 ? "Liten, flytta närmare" : "Bra", crop.G.s < 1) +
    row("Vinkel", crop.G.tilt > 76 ? "För snett" : "Bra", crop.G.tilt > 76) +
    row("Rörelse i bild", lv <= tol ? "Stilla" : lv > crop.w * crop.h * 0.0003 ? "Mycket" : "Lite skak", lv > tol);
}
const openCam = () => {
  if (!stream || !crop) return;
  drawCam.light = 0;
  $("camt").textContent = "";
  $("cams").showModal();
};
// Närbilden: tryck för att ändra just den pilen
function openShot() {
  const T = S.match.turns,
    ti = T.findLastIndex((t) => t.d.some((d) => d.k === closeup?.k));
  if (ti >= 0)
    openEdit(
      ti,
      T[ti].d.findIndex((d) => d.k === closeup.k),
    );
}
$("shot").onclick = openShot;
$("thumb").onclick = openCam;
$("stat").onclick = () => (Vakt.fails ? Vakt.push?.() : openCam());
$("thumb").onkeydown = (e) => (e.key === "Enter" || e.key === " ") && openCam();
$("shot").onkeydown = (e) => (e.key === "Enter" || e.key === " ") && openShot();
$("camre").onclick = () => {
  $("cams").close();
  $("recal").onclick();
};
// Allt som behövs för att se varför en pil missades: hela bilden, det motorn jämför och vad den svarat
$("camtest").onclick = async () => {
  const b = $("camtest");
  if (!crop || b.disabled) return;
  b.disabled = true;
  b.textContent = "Sparar …";
  try {
    const F = [],
      blob = (c, t, q) => new Promise((ok) => c.toBlob(ok, t, q)),
      cv = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
    const full = cv(vid.videoWidth, vid.videoHeight);
    full.getContext("2d").drawImage(vid, 0, 0);
    F.push(["hela.jpg", await blob(full, "image/jpeg", 0.95)]);
    for (let i = 0; i < 6; i++) {
      const c = cv(crop.w, crop.h);
      film(c.getContext("2d"), crop.x0, crop.y0, crop.cw, crop.ch, 0, 0, crop.w, crop.h);
      F.push([`bild-${i + 1}.jpg`, await blob(c, "image/jpeg", 0.92)]);
      await new Promise((ok) => setTimeout(ok, 110));
    }
    const d = await Vision.ask({ t: "dump" });
    if (d)
      for (const [n, k] of [
        ["tom", "empty"],
        ["fore", "ref"],
        ["nu", "cur"],
      ]) {
        const c = cv(d.w, d.h),
          im = new ImageData(d.w, d.h);
        if (d[k].length !== im.data.length) continue;
        im.data.set(d[k]);
        for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
        c.getContext("2d").putImageData(im, 0, 0);
        F.push([n + ".png", await blob(c, "image/png")]);
      }
    const { G, ...area } = crop;
    F.push([
      "kamera.json",
      JSON.stringify(
        {
          version: VERSION,
          mobil: navigator.userAgent,
          video: { ...track?.getSettings?.(), deviceId: undefined, groupId: undefined },
          bakgrund: !!Vision.worker,
          direkt: Vision.bitmaps,
          pts,
          lens,
          fine,
          how,
          rubbad: nudge,
          up: Tilt.up(),
          vriden: screen.orientation?.angle,
          area,
          s: G.s,
          tilt: G.tilt,
          betyg: Plats,
          fel: Vision.errs,
          kamera: S.camlog,
          logg: camLog,
          kast: S.match?.turns.slice(-4),
        },
        null,
        1,
      ),
    ]);
    await saveFile("treble-kameratest.zip", await makeZip(F));
    b.textContent = "Sparat";
  } catch (e) {
    Vision.fault(e);
    b.textContent = "Gick inte att spara";
  }
  setTimeout(() => {
    b.textContent = "Spara kameratest";
    b.disabled = false;
  }, 2500);
};
async function react(r) {
  if (notMe() && calc(S.match).win < 0) {
    // någon annan kastar: följ bara med i vad som händer på tavlan
    if (r.type === "cleared" && r.fresh) {
      shots = [];
      skip = false;
    } else if (r.type === "moved") await reAim();
    return;
  }
  if (r.type === "dart" && r.fresh) {
    shots.push(r.img);
    let q = r.conf < (G0?.s < 1.15 || Plats.now < 78 ? 0.65 : 0.5) || r.edge; // står mobilen mindre bra: fråga lite oftare
    const D = scoreAt(r.x, r.y),
      film = Repris.can(),
      d = addDart(D, q);
    if (d) {
      d.c = [r.x, r.y, r.ax, r.ay];
      d.r = [D.n, D.m];
      d.raw = [r.raw[0], r.raw[1], r.ax, r.ay].map((v) => +v.toFixed(5));
      d.lit = r.lit;
      if (r.ai) d.ai = 1;
      try {
        snap(d.k, r);
      } catch (e) {
        Vision.fault(e); // utan närbild räknas pilen ändå
      }
      closeup = { k: d.k, till: Date.now() + 4500 };
      watchDart(d, r);
      Repris.hit(d, film);
      if (!d.q) {
        const w = matters();
        if (w) q = w.q = 1;
      }
      after(d);
      if (S.match.net) Net.photo(d);
      else Net.closeup(d.k);
    }
    status(q ? "Osäker pil" : "Redo för nästa pil", q ? "warn" : "on");
  } else if (r.type === "cleared" && r.fresh) {
    shots = [];
    if (skip) skip = false;
    else if (calc(S.match).win >= 0) {
      if (unsure()) accept();
      else if ($("winner").open && !outcome(S.match, calc(S.match).win).match) goOn();
    } else if (turn().d.length) next(true);
    if (!notMe()) status("Tavlan tom, kasta", "on");
  } else if (r.type === "ready") {
    if (!(r.darts && turn().d.some((d) => d.q))) status(...readyText(r.darts));
  } else if (r.type === "wait") status("Hämta pilarna", "call");
  else if (r.type === "pull") status("Hämta alla pilar", "call");
  else if (r.type === "blocked") status("Något skymmer tavlan", "warn");
  else if (r.type === "moved") {
    const ok = await reAim();
    if (ok) status("Riktar in kameran igen …", "");
    else if (ok === false && !(await zoomOut())) {
      status("Ser inte tavlan. Tryck på kameran", "warn");
      if (Date.now() - lostSaid > 30000) {
        lostSaid = Date.now();
        Sound.say(["cam"], "The camera cannot see the board.", true);
      }
    }
  }
}
addEventListener("resize", () => {
  if (!$("calib").hidden) draw();
  if (!$("play").hidden) sizes();
  if (!$("setup").hidden) fitNames();
});
