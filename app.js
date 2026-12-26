// ===== Skärmen, spelet och kameran =====
const $ = (i) => document.getElementById(i),
  esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const KEY = "pilraknaren1";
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
  bots: [], // datorns nivå per spelare, 0 = människa
  modeL: 1, // leg i de andra spelen
  focus: 20, // numret i Skarpskytt
  cup: null, // pågående turnering
  adj: [0, 0], // justering längs pilen i mm: vanlig avläsning, avläsning med skugga
};
try {
  Object.assign(S, JSON.parse(localStorage.getItem(KEY) || "{}"));
} catch {}
if (S.v !== 2) Object.assign(S, { v: 2, voice: S.voice !== false, say: { dart: false, left: true, route: false } });
if (S.match?.v !== 2) S.match = null;
if (!Array.isArray(S.fl) || new Set(S.fl).size < 4) S.fl = [0, 1, 2, 3];
S.bots = S.names.map((_, i) => (BOT_NAMES[S.bots?.[i]] ? S.bots[i] : 0));
if (!MODES[S.game] && !CLASSIC[S.game]) S.game = "501";
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch {}
};
const show = (id) => ["setup", "calib", "play"].forEach((s) => ($(s).hidden = s !== id));
const fl = (i) => S.match?.fl?.[i] ?? S.fl[i] ?? i % FLIGHTS.length;
// Mobilens egen list får samma färg som skärmen
const tint = (el) => (document.querySelector('meta[name="theme-color"]').content = el ? getComputedStyle(el).backgroundColor : "#000000");
const segs = (opts, now) =>
  opts.map(([t, v]) => `<button data-v="${v}" aria-pressed="${String(now) === String(v)}">${t}</button>`).join("");

const HAND = "Tryck där pilen sitter"; // utan kamera

// ---------- Spelet ----------
const turn = () => S.match.turns.at(-1);
// Är det datorn som kastar? Då är svaret dess nivå.
const isBot = (M = S.match, p = M?.turns.at(-1).p) => M?.bots?.[p] || 0;
const minus = (v) => String(v).replace("-", "−");
let skip = false,
  won = false,
  kid = Date.now(),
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
  if (!M) return;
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
  if (c.lock || c.win >= 0) return null;
  mark();
  const x = { n: d.n, m: d.m, k: ++kid, ...(q ? { q: 1 } : {}) };
  turn().d.push(x);
  return x;
}
function after(d) {
  save();
  const c = calc(S.match),
    mode = MODES[S.match.game];
  render();
  if (d && S.say.dart) Sound.say([Caller.dart(d)], lab(d));
  if (c.win >= 0) return winner(c);
  if ((c.X || mode) && c.lock && c.sum === 180) boom();
  armAuto(c);
  if (c.lock) Caller.visit(c, c.X, mode);
  if (d?.q) Sound.say(["check"], "Check that dart, please.", c.lock || S.say.dart);
}
// Utan kamera går turen vidare av sig själv efter tredje pilen. Knappen visar hur länge det är kvar.
let autoT = 0;
function stopAuto() {
  clearTimeout(autoT);
  $("next").classList.remove("auto");
}
function armAuto(c) {
  stopAuto();
  if (stream || !c.lock || c.win >= 0 || isBot()) return;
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
  if ($("play").hidden || !isBot()) return;
  const c = calc(S.match);
  if (c.win >= 0) return;
  botT = setTimeout(
    () => {
      if ($("play").hidden || !isBot()) return;
      if (document.querySelector("dialog[open]")) return drive(400);
      if (c.lock) return next(true);
      botDart();
      after(turn().d.at(-1));
    },
    wait ?? (c.lock ? 2000 : turn().d.length ? 750 : 1300),
  );
}
function botDart() {
  const [x, y] = botThrow(botAim(S.match, calc(S.match)), isBot()),
    { n, m } = scoreAt(x, y);
  turn().d.push({ n, m, k: ++kid, c: [x, y] });
}
// Hundraåttio fyller hela skärmen en kort stund
function boom() {
  const b = $("boom");
  b.hidden = false;
  b.className = "f" + fl(calc(S.match).p);
  fit(b.firstElementChild, innerWidth * 0.94, innerHeight * 0.5);
  clearTimeout(boom.t);
  boom.t = setTimeout(() => (b.hidden = true), 1700);
}
// Tavlan är tom: låt kameran börja om med hur den ser ut nu
async function clearBoard() {
  const r = await Vision.ask({ t: "bare" });
  if (r && crop) aim(r.gen);
}
function next(auto, empty) {
  const M = S.match,
    t = turn(),
    now = calc(M),
    bot = isBot();
  if (now.win >= 0) return;
  if (bot && !now.lock) {
    // snabba på: datorns pilar på en gång
    for (let c = now; !c.lock && c.win < 0; c = calc(M)) botDart();
    return after();
  }
  if (!auto && !bot && cam.darts > 0) {
    // har en hand varit framme är pilarna hämtade, annars väntar kameran tills de är det
    if (empty || cam.hand) clearBoard();
    else skip = true;
  }
  if (!bot) mark();
  closeup = null;
  $("shot").hidden = true;
  remember(t);
  M.turns.push({ p: nextUp(M, now), d: [] });
  save();
  render();
  keepScore();
  const c = calc(M),
    mode = MODES[M.game],
    rem = c.P[c.p].rem,
    way = c.X && rem <= 170 ? checkout(rem, 3, M.out === "double") : null;
  if (S.say.left && mode?.before && !isBot()) Caller.target(M, c, mode);
  else if (S.say.left && way) Caller.require(M, c.p, rem, way);
  else if (M.names.length > 2) Sound.say([Caller.name(M, c.p)], M.names[c.p], true);
}
function undo() {
  const M = S.match;
  if (hist.length) M.turns = JSON.parse(hist.pop());
  else {
    if (!turn().d.length && M.turns.length > 1) M.turns.pop();
    while (isBot() && M.turns.length > 1) M.turns.pop(); // datorns kast går inte att ångra för sig
    turn().d.pop();
  }
  won = false;
  save();
  render();
}
function winner(c) {
  if (won) return;
  won = true;
  if ($("hist").open) $("hist").close();
  const M = S.match,
    w = c.win,
    o = outcome(M, w),
    n = M.names[w],
    R = record(M),
    mode = MODES[M.game],
    solo = mode && M.names.length === 1,
    cup = M.cup != null && o.match;
  stopAuto();
  $("winner").className = "f" + fl(w);
  const p = c.P[w],
    res = solo && (mode.result?.(p) || [p.pts, `poäng i ${mode.n}`]),
    old =
      solo &&
      results(
        past.filter((r) => r.id !== M.id),
        n,
        M.game,
        M.focus,
      ),
    top = solo && p.score > 0 && (!old || (mode.low ? p.score < old.best : p.score > old.best));
  $("wt").textContent = solo ? res[0] : n;
  $("wh").textContent = solo
    ? res[1]
    : o.match
      ? cup && isFinal(S.cup, M.cup)
        ? "vinner turneringen"
        : "vinner matchen"
      : o.set
        ? `tar set ${M.setNo + 1}`
        : "tar leget";
  $("rain").innerHTML = [...Array(12)]
    .map((_, i) => `<i style="left:${(i * 37) % 96}%;animation-delay:${((i * 5) % 12) * 0.13}s">${flight(fl(w))}</i>`)
    .join("");
  $("ws").textContent = solo
    ? (mode.note ? mode.note(p, c) + " " : "") +
      (!old ? "Nu har du ett resultat att slå." : top ? `Nytt rekord! Ditt förra bästa var ${old.best}.` : `Ditt bästa är ${old.best}.`)
    : (c.X
        ? `${p.dn} pilar, ut på ${c.sum}. `
        : mode
          ? (mode.end?.(p, c) || mode.note?.(p, c) || `${p.pts} poäng.`) + " "
          : `${p.pts} poäng på ${p.dn} pilar. `) +
      (o.match ? "" : `${stream && !isBot() ? "Dra ut pilarna eller tryck, så börjar" : "Nu börjar"} ${M.names[nextStarter(M, o)]}.`);
  $("wb").innerHTML = solo
    ? old
      ? `<table class="cmp"><tr><th>Bäst</th><td>${top ? p.score : old.best}</td></tr><tr><th>Förra gången</th><td>${old.last}</td></tr><tr><th>Gånger du spelat</th><td>${old.n + 1}</td></tr></table>`
      : ""
    : Stats.table({ ...R, sets: o.sets, legs: o.match || M.needS === 1 ? R.legs : R.legs.filter((l) => l.s === M.setNo) });
  $("again").textContent = cup ? "Till turneringen" : solo ? "En gång till" : o.match ? "Returmatch" : o.set ? "Nästa set" : "Nästa leg";
  $("wstat").hidden = !o.match || cup;
  $("wfix").textContent = isBot(M, w) ? "Fel poäng? Ändra ett kast" : "Fel poäng? Ändra sista pilen";
  $("winner").showModal();
  fit($("wt"), $("wbox").clientWidth, Math.min(96, innerHeight * 0.11));
  tint($("winner"));
  keepScore();
  solo ? Caller.result(p.score, top && old) : Caller.win(M, w, o);
}
const nextStarter = (M, o) => (o.set ? starter(M, M.setNo + 1, 0) : starter(M, M.setNo, M.legNo + 1));
// Skriv in resultatet om matchen hör till turneringen
function toCup(M, w) {
  const o = outcome(M, w);
  if (M.cup == null || !o.match || !S.cup?.m[M.cup]) return false;
  cupResult(S.cup, M.cup, w, o.legs);
  cupSkip(S.cup);
  return true;
}
// Tomt bord inför nästa leg eller match
function clean() {
  won = false;
  hist = [];
  photos.clear();
  if (cam.darts > 0 && cam.hand) clearBoard();
  else skip = cam.darts > 0;
}
// Gå vidare till nästa leg, set eller en returmatch
function goOn() {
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
  if (o.match) S.match = newMatch({ ...M, start: (M.start + 1) % M.names.length });
  save();
  render();
  Sound.stopTune(1.2);
  Caller.leg(S.match);
}
$("again").onclick = goOn;
$("wfix").onclick = () => {
  const c = calc(S.match);
  $("winner").close();
  won = false;
  Sound.stopTune();
  if (isBot(S.match, c.p)) return openHist(); // datorns pil går inte att ändra, men dina egna
  openEdit(c.ti, S.match.turns[c.ti].d.length - 1);
};
function leave() {
  const M = S.match;
  if (M && calc(M).win >= 0 && outcome(M, calc(M).win).match) {
    toCup(M, calc(M).win);
    keepScore();
    S.match = null;
  }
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
  `<button class="dt ${d ? (d.q ? "q" : "") : goal ? "goal" : "e"} ${now ? "nx" : ""}" data-t="${ti}" data-i="${i}" aria-label="Pil ${i + 1}: ${d ? lab(d) + (d.q ? ", osäker" : "") + ". Ändra" : (goal ? "sikta på " + goalName(goal).toLowerCase() : "inte kastad") + ". Lägg till"}">${d ? lab(d) + (d.q ? "?" : "") : goal ? `<small>Sikta</small><span${goalName(goal).length > 4 ? ' class="lng"' : ""}>${goalName(goal)}</span>` : ""}</button>`;
const dots = (v, of, w) =>
  `<i class="legs" role="img" aria-label="${v} av ${of} ${w}">${[...Array(of)].map((_, k) => `<u class="${k < v ? "w" : ""}"></u>`).join("")}</i>`;
// Vunna leg som prickar, så länge de får plats
const marks = (M, i) =>
  (M.needS > 1 ? `<b>${M.sets[i]}</b> set ` : "") +
  (M.needL > 1 ? (M.needL > 6 ? `<b>${M.legs[i]}</b> leg` : dots(M.legs[i], M.needL, "leg")) : "");
let shown = "";
function render() {
  const M = S.match;
  if (!M) return;
  stopAuto();
  const c = calc(M),
    mode = MODES[M.game],
    rows = c.X || !!mode, // en rad per spelare, annars crickettavlan
    bot = c.win < 0 && isBot(),
    t = turn(),
    p = c.P[c.p],
    T = M.turns.length - 1,
    many = M.names.length;
  $("play").className = `f${fl(c.p)} n${many}${rows ? "" : " ck"}${stream ? " live" : ""}${bot ? " bot" : ""}`;
  // Spelarna: den som kastar har hela ytan, de andra väntar på en rad
  $("panels").hidden = !rows;
  $("cricket").hidden = rows;
  if (rows) {
    const P = $("panels"),
      id = M.id + ":" + many;
    if (P.dataset.id !== id) {
      P.dataset.id = id;
      P.innerHTML = M.names
        .map(
          (_, i) =>
            `<section class="pn" data-p="${i}"><h2></h2><span class="mk"></span><small class="av"></small><button class="lr"></button><div class="big"></div><p class="tell"></p></section>`,
        )
        .join("");
    }
    M.names.forEach((n, i) => {
      const e = P.children[i],
        q = c.P[i],
        now = i === c.p,
        put = (k, v) => (e.querySelector(k).textContent = v),
        L = c.rows.findLast((r) => r.p === i && r.ti !== T);
      e.className = `pn f${fl(i)}${now ? " cur" : ""}`;
      put("h2", n);
      e.querySelector(".mk").innerHTML = mode?.lives ? dots(q.lives, mode.lives, "liv") : marks(M, i);
      put(".av", mode ? q.sub : q.dn ? "Snitt " + nr((q.sc / q.dn) * 3) : "");
      put(".big", mode ? q.big : q.rem);
      const l = L && (L.bust ? "tjock" : mode?.last ? mode.last(L) : minus(L.sum));
      put(".lr", "Förra " + l);
      e.querySelector(".lr").hidden = !L || l === "" || (now && many > 1);
      put(".tell", now ? (c.bust ? "Tjock!" : c.tell || "") : "");
    });
  } else {
    const svg = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`,
      mk = [
        "",
        svg('<path d="M5 19L19 5"/>'),
        svg('<path d="M5 19L19 5M5 5l14 14"/>'),
        svg('<circle cx="12" cy="12" r="10"/><path d="M7 17L17 7M7 7l10 10"/>'),
      ],
      mid = many === 2 ? 1 : 0; // två spelare: talen i mitten som på en krittavla
    const row = (h, f, cls = "") => {
      const x = c.P.map((q, i) => `<td class="f${fl(i)}${i === c.p ? " cur" : ""}">${f(q, i)}</td>`);
      x.splice(mid, 0, `<th>${h}</th>`);
      return `<tr class="${cls}">${x.join("")}</tr>`;
    };
    $("cricket").innerHTML =
      row("", (_, i) => `<b>${esc(M.names[i])}</b><span class="mk">${marks(M, i)}</span>`, "h") +
      CN.map((n) => row(n === 25 ? "Bull" : n, (q) => mk[q.mk[n]], c.P.every((q) => q.mk[n] >= 3) ? "out" : "")).join("") +
      row("Poäng", (q) => q.pts, "t");
  }
  // Pilarna: kastade, och vad du ska sikta på med dem som är kvar
  const go = mode ? c.goals : c.X && !c.lock && c.win < 0 && p.rem <= 170 ? checkout(p.rem, 3 - t.d.length, M.out === "double") : null,
    k = t.d.length;
  $("darts").innerHTML =
    [0, 1, 2].map((i) => tile(t.d[i], T, i, go?.[i - k], i === k && !c.lock)).join("") +
    `<div id="sum"><b>${minus(c.sum)}</b><small>${c.X ? "summa" : mode?.sum || "poäng"}</small></div>`;
  paintBoard($("board"), {
    aim: mode ? c.aim || [] : go ? [go[0]] : [],
    shut: rows ? [] : ORDER.concat(25).filter((n) => !CN.includes(n) || (p.mk[n] >= 3 && c.P.every((q) => q.mk[n] >= 3))),
    darts: t.d,
    fresh: t.d.at(-1)?.k === kid ? kid : 0,
  });
  // osäker pil: svara med ett enda tryck
  const qi = t.d.findLastIndex((d) => d.q),
    q = t.d[qi];
  $("quick").hidden = !q;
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
  $("next").textContent =
    bot && !c.lock
      ? "Snabba på"
      : c.lock && stream && !bot
        ? "Pilarna är hämtade"
        : many > 1
          ? "Nästa: " + M.names[nextUp(M, c)]
          : "Nästa runda";
  $("next").classList.toggle("hot", !!c.lock);
  $("miss").disabled = !!c.lock || !!bot;
  $("undo").disabled = !hist.length && !M.turns.some((t) => t.d.length && !isBot(M, t.p));
  if (!$("play").hidden) {
    sizes();
    if (bot) status(M.names[c.p] + " kastar", "");
    else if (!stream) status(HAND, "");
    if (rows) {
      const n = c.p + "/" + (mode ? p.big : p.rem);
      if (n !== shown) {
        shown = n;
        const R = $("panels").children[c.p].querySelector(".big");
        R.classList.remove("pop");
        void R.offsetWidth;
        R.classList.add("pop");
      }
    }
    tint($("play"));
  }
  if ($("hist").open) drawHist();
  drive();
}
// Dra ut siffrorna så att de fyller spelarens yta
function sizes() {
  const M = S.match,
    P = $("panels");
  if (!M || P.hidden) return;
  const n = M.names.length,
    W = P.clientWidth,
    css = getComputedStyle(P),
    band = parseFloat(css.getPropertyValue("--band")),
    H = P.clientHeight - (n - 1) * band;
  for (const e of P.children) {
    const now = e.classList.contains("cur"),
      say = e.querySelector(".tell").textContent;
    fit(e.querySelector("h2"), now ? W * 0.5 : W * 0.3, now ? Math.min(26, H * 0.13) : 15, 110, 74);
    const big = e.querySelector(".big");
    if (now) fit(big, W - 28, H - Math.min(26, H * 0.13) - 44 - (say ? 44 : 0));
    else fit(big, W * 0.26, Math.min(26, band * 0.5), 100);
  }
}
document.fonts?.ready.then(() => {
  widths.clear();
  sizes();
  if (!$("setup").hidden) fitNames();
});
function drawHist() {
  const M = S.match,
    c = calc(M);
  $("hl").innerHTML = c.rows
    .filter((r) => M.turns[r.ti].d.length || r.ti === M.turns.length - 1)
    .map(
      (r) =>
        `<div class="f${fl(r.p)}"><span>${esc(M.names[r.p])}<small>${r.txt || (r.bust ? "Tjock" : r.sum + " poäng") + (c.X ? ", " + r.rem + " kvar" : "")}</small></span>${[0, 1, 2].map((i) => tile(M.turns[r.ti].d[i], r.ti, i)).join("")}</div>`,
    )
    .reverse()
    .join("");
}

// ---------- Ändra en pil ----------
// Förslag: det kameran läste först, sedan de närmaste fälten
const options = (d) => (d?.c ? [d, ...alternatives(d.c[0], d.c[1]).filter((a) => !same(a, d))].slice(0, 5) : []);
const photos = new Map();
let et = 0,
  ei = 0,
  cross = null;
function openEdit(ti, i) {
  const t = S.match.turns[ti];
  if (!t || isBot(S.match, t.p)) return;
  et = ti;
  ei = Math.min(i, t.d.length);
  const d = t.d[ei];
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
  const L = (S.tips ||= []);
  for (const d of t.d) {
    if (!d.raw || !d.r) continue;
    const q = { k: d.k, p: d.raw, l: d.lit ? 1 : 0, n: d.n, m: d.m };
    if (d.at) q.t = +(((d.at[0] - d.raw[0]) * d.raw[2] + (d.at[1] - d.raw[1]) * d.raw[3]) * RMM * RMM).toFixed(1);
    const i = L.findIndex((o) => o.k === d.k);
    i < 0 ? L.push(q) : (L[i] = q);
  }
  if (L.length > 150) L.splice(0, L.length - 150);
  S.adj = [bias(0), bias(1)];
}
// Den förskjutning i mm längs pilen som bäst förklarar vad pilarna räknades som
function bias(lit) {
  const L = (S.tips || []).filter((q) => q.l === lit);
  if (L.length < 8) return 0;
  let best = 0,
    top = -1e9;
  for (let t = -6; t <= 6; t += 0.5) {
    let v = (-t * t) / 12.5;
    for (const q of L) {
      if (q.t != null && Math.abs(q.t) < 12) {
        v -= Math.min(6, (t - q.t) ** 2 / 3);
        continue;
      }
      const [x, y, ax, ay] = q.p;
      let p = 0;
      for (let e = -5; e <= 5; e++) if (same(scoreAt(x + ax * (t + e), y + ay * (t + e)), q)) p += Math.exp((-e * e) / 8) / 5.01;
      v += Math.log(0.04 + 0.96 * Math.min(1, p));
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
  if (gap(d.c, nw) < 15) return false; // grannfält eller nära bullen: ingen vridning
  twist = { k: diff / 2, skip: d.k };
  $("tw1").textContent =
    `Kameran läste ${d.r[0]} men det var ${nw.n}. Då är siffrorna troligen vridna på hela tavlan, och varje pil blir fel.`;
  setTimeout(() => $("twist").showModal(), 60);
  return true;
}
$("twyes").onclick = async () => {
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
// Spara felet med bilder. Rättas pilen tillbaka tas det bort igen.
async function logFail(d, right, at) {
  const p = photos.get(d.k);
  if (!d.r || !p) return;
  if (right && right.n === d.r[0] && right.m === d.r[1]) return Store.del("fails", d.k);
  const [cur, ref] = await p.jpg;
  await Store.put("fails", {
    id: d.k,
    date: Date.now(),
    read: lab({ n: d.r[0], m: d.r[1] }),
    right: right ? lab(right) : "ingen pil",
    tip: at || null,
    ...p.meta,
    cur,
    ref,
  });
  const all = await Store.all("fails");
  if (all.length > 200) Store.del("fails", Math.min(...all.map((f) => f.id)));
}
function setDart(nw, ti = et, i = ei) {
  const M = S.match,
    t = M.turns[ti];
  if ($("edit").open) $("edit").close();
  if (!t) return;
  const old = t.d[i];
  if (same(old, nw)) {
    if (old.q) {
      mark();
      delete old.q;
      save();
      render();
    }
    return;
  }
  mark();
  const off = old?.c && old.r && !nw.at && nw.n ? gap(old.c, nw) : 0;
  if (!askTwist(old, nw, ti) && off > 6 && stream && crop && ti === M.turns.length - 1) recheck(old.k);
  const d = { n: nw.n, m: nw.m, k: old?.k || ++kid };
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
  armAuto(c);
  const r = c.rows[ti];
  Sound.say(["corr", ...(r?.lock ? Caller.score(r.sum, r.bust) : [Caller.dart(d)])], "Correction. " + (r?.lock ? r.sum : lab(d)));
}
$("darts").onclick = $("hl").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) openEdit(+b.dataset.t, +b.dataset.i);
};
$("panels").onclick = (e) => e.target.closest(".lr") && openHist();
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
onBoard($("board"), (D) => {
  const c = calc(S.match);
  if (c.win >= 0 || isBot()) return;
  if (c.lock) {
    if (stream) return;
    next(true); // rundan är full, så det här är nästa spelares första pil
  }
  const d = addDart(D);
  navigator.vibrate?.(12);
  if (d) after(d);
});
onBoard($("eboard"), (D) => setDart(D));
$("alts").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) setDart({ n: +b.dataset.n, m: +b.dataset.m });
};
$("edmiss").onclick = () => setDart({ n: 0, m: 0 });
$("phuse").onclick = () => cross?.pick && setDart(cross.pick);
$("eddel").onclick = () => {
  mark();
  const [d] = S.match.turns[et].d.splice(ei, 1);
  if (d?.r) {
    logFail(d, null);
    S.match.cam++;
    S.match.fix++;
  }
  won = false;
  $("edit").close();
  save();
  render();
};
$("edit").addEventListener("close", () => {
  const c = S.match && calc(S.match);
  if (c && c.win >= 0) winner(c);
  else if (c) armAuto(c);
});
for (const b of document.querySelectorAll("[data-close]")) b.onclick = () => b.closest("dialog").close();
for (const i of ["edit", "hist", "sp", "menu", "rule", "player", "help", "cams", "games"])
  $(i).addEventListener("click", (e) => {
    if (e.target === $(i)) $(i).close();
  });
$("miss").onclick = () => {
  const d = addDart({ n: 0, m: 0 });
  if (d) after(d);
};
$("undo").onclick = undo;
$("next").onclick = () => next(false, !!(stream && calc(S.match).lock));

// ---------- Ljudinställningar ----------
async function soundUI() {
  $("voice").checked = !!S.voice;
  $("says").inert = !S.voice;
  for (const k of ["dart", "left", "route"]) $("say" + k).checked = !!S.say[k];
  $("sayroute").disabled = !S.say.left;
  $("crowd").checked = S.crowd;
  $("music").checked = S.music;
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
for (const k of ["dart", "left", "route"])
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
  const n = nameKey(names().find((_, i) => !S.bots[i]) || "");
  Sound.cheer("big");
  Sound.say(["c180a", n, "req", "n121"], "One hundred and eighty!");
};
$("listen2").onclick = test;
$("snd").onclick = $("more").onclick = () => {
  Sound.unlock();
  soundUI();
  $("sp").showModal();
};
$("sp").addEventListener("close", () => Sound.stopTune());

// ---------- Statistik ----------
$("tostats").onclick = () => Stats.open(S.names.find((n) => n.trim()));
$("stats").onclick = async (e) => {
  const b = e.target.closest("button, [data-tip]");
  if (!b) return;
  const d = b.dataset;
  if (d.tip) b.closest("svg").nextElementSibling.textContent = d.tip;
  if (d.who) {
    Stats.who = d.who;
    Stats.draw();
  }
  if (d.span != null) {
    Stats.span = +d.span;
    Stats.draw();
  }
  if (d.open) {
    const r = Stats.all.find((r) => r.id === +d.open);
    $("mt").textContent = `${day(r.date)}, ${gname(r.game)}`;
    $("mb").innerHTML = Stats.table(r);
    $("onematch").showModal();
  }
  if (d.del) {
    if (b.textContent === "Radera") {
      b.textContent = "Säker?";
      setTimeout(() => (b.textContent = "Radera"), 3000);
    } else {
      await Store.del("matches", +d.del);
      if (S.match?.id === +d.del) S.match = null;
      save();
      setup();
      Stats.open(Stats.who);
    }
  }
  if (d.act === "zip") {
    b.disabled = true;
    await Stats.zip().catch(() => {});
    b.disabled = false;
  }
  if (d.act === "wipe") {
    if (b.textContent === "Rensa") {
      b.textContent = "Säker?";
      setTimeout(() => (b.textContent = "Rensa"), 3000);
    } else {
      await Store.clear("fails");
      Stats.open(Stats.who);
    }
  }
};

// ---------- Startsidan ----------
const names = () => S.names.map((n, i) => n.trim() || "Spelare " + (i + 1));
let past = []; // sparade matcher, för snitt och kända namn
const started = () => !!S.match && (S.match.done.length > 0 || S.match.turns.some((t) => t.d.length)),
  openMatch = () => started() || S.match?.cup != null; // en turneringsmatch ligger kvar även innan första pilen
// Matchens längd: träning är alltid en omgång, och de andra spelen har en egen längd
const matchLen = (g = S.game) => (isTraining(g) ? [1, 1] : MODES[g] ? [S.modeL, 1] : [S.needL, S.needS]);
const outText = (o) => (o === "double" ? "Dubbel ut" : "Rak ut");
const focusName = (n) => (n === 25 ? "bull" : String(n));
function setup() {
  const M = S.match,
    open = openMatch(),
    c = open ? calc(M) : null,
    mode = MODES[S.game],
    list = open ? M.names : names();
  $("players").innerHTML = list
    .map((n, i) => {
      const bot = open ? isBot(M, i) : S.bots[i],
        st =
          !bot && past.length
            ? Stats.total(
                past.filter((r) => seat(r, n) >= 0),
                n,
              )
            : null,
        a = st && avg(st);
      const info = c
        ? (c.X ? c.P[i].rem + " kvar" : MODES[M.game]?.live?.(c.P[i]) || c.P[i].pts + " poäng") +
          (M.needL > 1 || M.needS > 1 ? ", " + (M.needS > 1 ? M.sets[i] + " set, " : "") + M.legs[i] + " leg" : "")
        : bot
          ? `${BOT_NAMES[bot]}, snitt ${bot}`
          : a != null
            ? `Snitt ${nr(a)}`
            : "Namn och flight";
      return `<button class="pc f${fl(i)}" data-i="${i}" aria-label="${esc(n)}. ${info}. Ändra"><b>${esc(n)}</b><small><svg><use href="#i-pe"/></svg>${info}</small>${flight(fl(i))}</button>`;
    })
    .join("");
  const [L, T] = matchLen(),
    few = !open && S.names.length < (mode?.min || 1),
    len = T > 1 ? `först till ${T} set, ${L} leg per set` : L > 1 ? `först till ${L} leg` : "ett leg",
    big = len[0].toUpperCase() + len.slice(1);
  $("gamet").textContent = gname(S.game);
  $("rulet").textContent = open
    ? [
        M.cup != null && "Turnering",
        gname(M.game),
        isX01(M.game) && outText(M.out).toLowerCase(),
        M.needS > 1 && `set ${M.setNo + 1}`,
        (M.needL > 1 || M.needS > 1) && `leg ${M.legNo + 1}`,
      ]
        .filter(Boolean)
        .join(", ")
    : few
      ? `${mode.n} kräver minst två spelare`
      : isX01(S.game)
        ? `${outText(S.out)}, ${len}`
        : S.game === "focus"
          ? `Nummer: ${focusName(S.focus)}`
          : mode && L < 2
            ? mode.short
            : big;
  $("rules").querySelector("i").textContent = isTraining(S.game) && S.game !== "focus" ? "Så funkar det" : "Ändra";
  $("rules").disabled = open;
  $("game").hidden = $("addrow").hidden = open;
  $("addp").disabled = $("addbot").disabled = S.names.length >= 4;
  $("tocup").textContent = S.cup && cupWinner(S.cup) == null ? "Fortsätt turnering" : "Turnering";
  $("cam").textContent = open ? "Fortsätt med kamera" : "Starta med kamera";
  $("cam").disabled = $("nocam").disabled = few;
  $("fresh").hidden = !open;
  $("fresh").textContent = M?.cup != null ? "Avbryt och gå till turneringen" : "Avsluta och börja om";
  soundUI();
  rules();
  fitNames();
  tint(null);
}
function fitNames() {
  for (const b of $("players").children) {
    const w = b.clientWidth,
      h = b.clientHeight;
    if (h) fit(b.querySelector("b"), w - Math.min(h * 0.95, w * 0.42) - 34, Math.min(h * 0.34, 84), 150, 74);
  }
}
const loadPast = () =>
  Store.all("matches").then((all) => {
    past = all;
    if (!$("setup").hidden) setup();
  });
$("fresh").onclick = () => {
  const cup = S.match?.cup != null;
  keepScore();
  S.match = null;
  save();
  setup();
  loadPast();
  if (cup) openCup();
};
// Ändras något som gäller själva matchen börjar en ny. Den gamla ligger kvar i statistiken.
const change = (f) => {
  if (openMatch()) keepScore();
  f();
  S.match = null;
  save();
  setup();
};
// ---------- Välj spel ----------
$("game").onclick = () => {
  const me = names().find((_, i) => !S.bots[i]);
  $("gl").innerHTML = GROUPS.map(
    ([t, L]) =>
      `<h3>${t}</h3><div class="games">${L.map((g) => {
        const q = MODES[g] && g !== "killer" && results(past, me, g, g === "focus" ? S.focus : 0);
        return `<button data-g="${g}" aria-pressed="${g === S.game}">${gamePic(g)}<span><b>${gameOf(g).n}</b><small>${gameOf(g).short}${q ? `. Bäst: ${q.best}` : ""}</small></span></button>`;
      }).join("")}</div>`,
  ).join("");
  $("games").showModal();
  $("games").scrollTop = 0;
};
$("gl").onclick = (e) => {
  const g = e.target.closest("button")?.dataset.g;
  if (!g) return;
  if (g !== S.game) change(() => (S.game = g));
  $("games").close();
};
// ---------- Regler ----------
function rules() {
  const mode = MODES[S.game];
  $("rulen").textContent = gname(S.game);
  $("about").textContent = gameOf(S.game).about;
  $("focf").hidden = S.game !== "focus";
  $("foc").innerHTML = [...Array(20)]
    .map((_, i) => i + 1)
    .concat(25)
    .map((n) => `<button data-n="${n}" aria-pressed="${n === S.focus}">${n === 25 ? "Bull" : n}</button>`)
    .join("");
  $("lenf").hidden = isTraining(S.game);
  $("out").innerHTML = segs(
    [
      ["Dubbel ut", "double"],
      ["Rak ut", "single"],
    ],
    S.out,
  );
  $("outf").hidden = !isX01(S.game);
  $("len").innerHTML = mode
    ? stepper("modeL", "leg", "Leg för att vinna", S.modeL, 10)
    : stepper("needL", "leg", S.needS > 1 ? "Leg för att vinna ett set" : "Leg för att vinna", S.needL, 10) +
      stepper("needS", "set", "Set för att vinna", S.needS, 6);
}
const stepper = (k, w, t, v, max) =>
  `<div><span>${t}<small>${v === 1 ? `Ett ${w} avgör` : `Bäst av ${v * 2 - 1}`}</small></span><button data-k="${k}" data-d="-1" aria-label="Färre ${w}" ${v < 2 ? "disabled" : ""}>−</button><b>${v}</b><button data-k="${k}" data-d="1" aria-label="Fler ${w}" ${v > max ? "disabled" : ""}>+</button></div>`;
$("foc").onclick = (e) => e.target.dataset.n && change(() => (S.focus = +e.target.dataset.n));
$("rules").onclick = () => $("rule").showModal();
$("out").onclick = (e) => e.target.dataset.v && change(() => (S.out = e.target.dataset.v));
$("len").onclick = (e) => {
  const { k, d } = e.target.dataset;
  if (k) change(() => (S[k] += +d));
};
// ---------- Spelare: namn, flight och ordning ----------
let who = 0;
function openPlayer(i) {
  who = i;
  drawPlayer();
  $("pname").value = S.names[i];
  $("player").showModal();
}
const levels = (now) =>
  BOTS.map(([v]) => `<button data-v="${v}" aria-pressed="${v === now}">${BOT_NAMES[v]}<small>Snitt ${v}</small></button>`).join("");
// Alla som har spelat här förut, en gång per match
const people = () => past.flatMap((r) => r.names.filter((n, i) => !r.bots?.[i] && !/^Spelare \d$/.test(n)));
// Datorns nivå från början: den som ligger närmast ditt eget snitt
function botLevel() {
  const me = names().find((_, i) => !S.bots[i]),
    a =
      me &&
      avg(
        Stats.total(
          past.filter((r) => seat(r, me) >= 0),
          me,
        ),
      );
  return S.botLv || BOTS.map(([v]) => v).reduce((b, v) => (Math.abs(v - (a || 40)) < Math.abs(b - (a || 40)) ? v : b));
}
const botName = (taken) => ["Datorn", ...[2, 3, 4, 5, 6, 7, 8].map((n) => "Datorn " + n)].find((n) => !taken.includes(n));
function drawPlayer() {
  const bot = S.bots[who];
  $("player").className = "f" + fl(who);
  $("plt").textContent = bot ? S.names[who] : "Spelare";
  $("pnamef").hidden = $("known").hidden = !!bot;
  $("lvlf").hidden = !bot;
  $("lvl").innerHTML = levels(bot);
  $("flights").innerHTML = FLIGHTS.map(
    (n, k) => `<button data-k="${k}" class="f${k}" aria-label="${n}" aria-pressed="${k === fl(who)}">${flight(k)}</button>`,
  ).join("");
  const count = new Map();
  for (const n of people()) count.set(key(n), [n, (count.get(key(n))?.[1] || 0) + 1]);
  const free = [...count.values()].filter(([n]) => !S.names.some((q) => key(q) === key(n))).sort((a, b) => b[1] - a[1]);
  $("known").innerHTML = free
    .slice(0, 8)
    .map(([n]) => `<button data-n="${esc(n)}">${esc(n)}</button>`)
    .join("");
  const open = openMatch();
  $("pfirst").hidden = open || who === 0;
  $("pdrop").hidden = open || S.names.length < 2;
}
function rename(n) {
  S.names[who] = n;
  if (S.match?.cup == null && S.match?.names.length === S.names.length) S.match.names = names();
  save();
  setup();
}
$("players").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) S.match?.cup != null && openMatch() ? openCup() : openPlayer(+b.dataset.i);
};
$("lvl").onclick = (e) => {
  const v = +e.target.closest("button")?.dataset.v;
  if (!v) return;
  S.bots[who] = S.botLv = v;
  if (S.match?.bots && S.match.cup == null) S.match.bots[who] = v;
  save();
  setup();
  drawPlayer();
};
$("pname").oninput = (e) => rename(e.target.value);
$("pname").onfocus = (e) => /^Spelare \d$/.test(e.target.value) && e.target.select();
$("pname").onkeydown = (e) => e.key === "Enter" && $("player").close();
$("known").onclick = (e) => {
  const n = e.target.dataset.n;
  if (!n) return;
  $("pname").value = n;
  rename(n);
  drawPlayer();
};
$("flights").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const k = +b.dataset.k,
    o = S.fl.indexOf(k);
  if (o >= 0) S.fl[o] = fl(who); // två spelare kan inte ha samma flight: byt med den andra
  S.fl[who] = k;
  save();
  setup();
  drawPlayer();
};
$("pfirst").onclick = () => {
  change(() => {
    S.names.unshift(...S.names.splice(who, 1));
    S.bots.unshift(...S.bots.splice(who, 1));
    S.fl.unshift(...S.fl.splice(who, 1));
  });
  $("player").close();
};
$("pdrop").onclick = () => {
  change(() => {
    S.names.splice(who, 1);
    S.bots.splice(who, 1);
    S.fl.push(...S.fl.splice(who, 1)); // flighten blir ledig igen
  });
  $("player").close();
};
$("addp").onclick = () => {
  change(() => {
    S.names.push("Spelare " + (S.names.length + 1));
    S.bots.push(0);
  });
  openPlayer(S.names.length - 1);
};
$("addbot").onclick = () => {
  const v = botLevel();
  change(() => {
    // en spelare som ingen har gett ett namn byts mot datorn
    if (S.names.length > 1 && /^Spelare \d$/.test(S.names.at(-1)) && !S.bots.at(-1)) {
      S.names.pop();
      S.bots.pop();
    }
    S.names.push(botName(S.names));
    S.bots.push(v);
  });
  openPlayer(S.names.length - 1);
};
$("tocup").onclick = () => openCup();
function begin() {
  const fresh = !started(),
    [needL, needS] = matchLen();
  S.match ||= newMatch({
    game: S.game,
    out: S.out,
    names: names(),
    needL,
    needS,
    bots: S.bots,
    focus: S.game === "focus" ? S.focus : 0,
  });
  hist = [];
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
  if ($("play").hidden && $("calib").hidden) return;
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
  $("recal").textContent = stream ? "Rikta in kameran igen" : "Starta kameran";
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
let wl = null;
async function lock() {
  try {
    wl = await navigator.wakeLock?.request("screen");
  } catch {}
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (!$("play").hidden || !$("calib").hidden) lock();
  if (Sound.ctx) Sound.unlock();
});
$("quit").onclick = () => {
  $("menu").close();
  keepScore();
  stopAuto();
  stopCam();
  Sound.hush();
  Sound.stopTune();
  try {
    wl?.release();
  } catch {}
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
const VERSION = "2026-12-27 c",
  EYE = "2026-12-27"; // höjs när avläsningen ändras, då börjar inlärningen av spetsarna om
// Mobilens lutningssensor: vet vad som är uppåt i rummet, även när mobilen står på sidan eller skärmen är låst
const Tilt = {
  v: null,
  t: 0,
  async start() {
    if (this.on || !("DeviceMotionEvent" in window)) return;
    this.on = true;
    // iPhone räknar åt andra hållet än alla andra
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    addEventListener("devicemotion", (e) => {
      const g = e.accelerationIncludingGravity;
      if (g?.x == null || g.y == null || g.z == null) return;
      const s = ios ? -1 : 1,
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
      const b = await createImageBitmap(vid, ...a, { resizeWidth: 240, resizeHeight: 240, resizeQuality: "medium" });
      x.drawImage(b, 0, 0, 24, 24);
      const p = px();
      x.drawImage(vid, ...a, 0, 0, 24, 24);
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
      if (s > t * 0.5 + 1728 * 6) {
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
        for (const j of this.jobs.values()) j(null);
        this.jobs.clear();
        ok();
      };
      const t = setTimeout(direct, 6000);
      if (location.protocol === "file:") return direct();
      try {
        const w = (this.worker = new Worker("worker.js"));
        w.onerror = direct;
        w.onmessage = ({ data: { id, r, err } }) => {
          if (err) this.fault(err);
          if (r === "ok") {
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
  // Klipp ut en del av kamerabilden och låt motorn räkna på den
  async ask(m, a) {
    await this.init();
    let img = null;
    if (a) {
      const [x, y, cw, ch, w, h] = a;
      if (this.worker && this.bitmaps) {
        try {
          img = { bmp: await createImageBitmap(vid, x, y, cw, ch, { resizeWidth: w, resizeHeight: h, resizeQuality: "medium" }) };
        } catch {
          this.bitmaps = false;
        }
      }
      if (!img) {
        if (work.width !== w || work.height !== h) {
          work.width = w;
          work.height = h;
        }
        wx.drawImage(vid, x, y, cw, ch, 0, 0, w, h);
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
      const id = ++this.id;
      this.jobs.set(id, ok);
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
function fail(t) {
  $("err").textContent = t;
  $("err").hidden = false;
  stopCam();
  show("setup");
  setup();
}
function stopCam() {
  run++;
  clearTimeout(timer);
  stream?.getTracks().forEach((t) => t.stop());
  stream = track = crop = null;
  cam = { darts: 0, pre: null, gen: 0 };
  $("thumb").hidden = $("shot").hidden = true;
}
$("cam").onclick = async () => {
  Sound.unlock();
  Tilt.start();
  $("err").hidden = true;
  save();
  if (!navigator.mediaDevices?.getUserMedia)
    return fail("Webbläsaren släpper inte fram kameran här. Öppna sidan i Chrome eller Safari via en https-adress.");
  $("cam").disabled = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1440 } },
    });
  } catch (e) {
    return fail(
      e.name === "NotFoundError"
        ? "Ingen kamera hittades på enheten."
        : e.name === "NotReadableError"
          ? "Kameran används av en annan app. Stäng den och försök igen."
          : "Kameran är inte tillgänglig. Tillåt kameran om du får frågan och tryck en gång till. I Claude-appen går det inte: öppna sidans länk i Chrome eller Safari i stället.",
    );
  } finally {
    $("cam").disabled = false;
  }
  track = stream.getVideoTracks()[0];
  track.onended = () => {
    if (stream) fail("Kameran stängdes av. Spelet är sparat, starta kameran igen.");
  };
  vid.srcObject = stream;
  try {
    await vid.play();
  } catch {}
  await Vision.init();
  if (vw()) await Vision.trust();
  if (!stream) return;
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
    want = Math.min(1200 / Math.max(g.cw, g.ch), room(), 3.5),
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
const vw = () => vid.videoWidth,
  vh = () => vid.videoHeight,
  NAMES = ["20|1", "6|10", "3|19", "11|14"];
// Rubrik, en rad om vad du gör nu, och fyra saker som ska stämma
function say(h, t) {
  $("calh").textContent = h;
  $("calmsg").textContent = t;
  const g = pts && geom().G,
    li = (n, ok) => `<li class="${ok == null ? "" : ok ? "ok" : "no"}">${n}</li>`;
  $("checks").innerHTML =
    li("Tavlan", pts ? true : null) +
    li("Siffrorna", pts ? !(how === "guess" || ask20) : null) +
    li("Ljuset", pts ? !!fine : null) +
    li("Avståndet", g ? g.s >= 1 && g.tilt <= 76 : null);
  $("caldone").disabled = !pts;
  $("caldone").textContent = pts ? "Spela" : "Väntar på tavlan";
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
  show("calib");
  lock();
  guard();
  tint(null);
  say("Letar efter tavlan", "Rikta bakkameran så att hela tavlan syns.");
  draw();
  seek();
}
async function seek() {
  clearTimeout(timer);
  const id = run;
  if ($("calib").hidden) return;
  if (vw() && !drag && !touched) {
    const dim = vw() + "x" + vh(),
      // hittad med säkra siffror: följ den bara, det går mycket fortare än att leta igen
      sure = pts && fine && tries < 2 && (how === "digits" || how === "tap") && !ask20,
      f = await Vision.ask(sure ? { t: "follow", pts } : { t: "find", dir20, up: Tilt.up() }, wholeFrame());
    if (id !== run || $("calib").hidden) return;
    if (drag || touched || dim !== vw() + "x" + vh()) {
      if (!touched) dir20 = null;
    } else if (f) {
      tries = 0;
      ({ pts, lens, fine } = f);
      if (!sure) ((how = f.how), (ask20 = f.ask));
      await autoZoom();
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
const geom = () => cropFor(pts, lens, vw(), vh(), 1000);
function verdict() {
  const c = geom(),
    g = c.G;
  say(
    ...(g.s < 1
      ? ["Flytta mobilen närmare", "Tavlan är liten i bild. Då är det svårt att se exakt var spetsen sitter."]
      : g.tilt > 76
        ? ["För snett", "Kameran ser tavlan nästan från kanten. Flytta den lite mer framför."]
        : how === "guess" || ask20
          ? ["Stämmer siffrorna?", "Jämför de gula siffrorna med tavlans. Om de är fel: tryck på 20 på tavlan."]
          : !fine
            ? ["Tänd mer ljus", "Trådarna syns dåligt. Det går att spela, men poängen blir osäkrare."]
            : Math.max(c.cw, c.ch) < 800 && track?.getCapabilities?.().zoom && room(true) / room() > 1.25
              ? [
                  "Tavlan är hittad",
                  "Ta bort alla pilar och tryck på Spela. Ännu säkrare blir det om du vrider mobilen så att tavlan står i mitten.",
                ]
              : ["Tavlan är hittad", "Ta bort alla pilar och tryck på Spela. Fel siffror? Tryck på 20 på tavlan."]),
  );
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
  L.drawImage(vid, p[0] - r, p[1] - r, 2 * r, 2 * r, 0, 0, 132, 132);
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
      say("20 är flyttad", "Kolla att de gula siffrorna stämmer, ta bort alla pilar och tryck på Spela.");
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
  if (r) say("Rutnätet sitter", "Linjerna drogs in mot trådarna. Ta bort alla pilar och tryck på Spela.");
  else say("Rikta in för hand", NEAR);
  draw();
};
$("auto").onclick = () => openCal();
$("calhelp").onclick = () => $("help").showModal();
$("calback").onclick = () => {
  stopCam();
  if (openMatch()) {
    status(HAND, "");
    show("play");
    render();
  } else {
    show("setup");
    setup();
  }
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
  const r = await Vision.ask({ t: "start", pts, lens, w: vw(), h: vh() });
  $("caldone").disabled = false;
  if (id !== run) return;
  if (r) ({ pts, lens } = r);
  aim(r?.gen);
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
  crop = { ...geom(), dim: vw() + "x" + vh() };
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
    r = await Vision.ask({ t: "reaim", up: Tilt.up(), how }, wholeFrame());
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
  x.drawImage(vid, crop.x0, crop.y0, crop.cw, crop.ch, ox, oy, crop.w * k, crop.h * k);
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
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    c.getContext("2d").putImageData(new ImageData(d, w, h), 0, 0);
    return c;
  };
  const a = canvas(cur),
    b = canvas(ref),
    cv = document.createElement("canvas");
  cv.width = cv.height = 480;
  const q = cv.getContext("2d");
  q.fillRect(0, 0, 480, 480);
  q.drawImage(a, cx - box / 2 - x, cy - box / 2 - y, box, box, 0, 0, 480, 480);
  const jpg = (c) => new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.9));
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
      cam: [vw(), vh(), track?.getSettings?.().zoom || 1],
      crop: [crop.x0, crop.y0, crop.cw, crop.ch, crop.w, crop.h],
      k1: G0 && lens ? +lens.k1.toFixed(4) : 0,
      darts: r.darts,
    },
  });
  if (photos.size > 45) photos.delete(photos.keys().next().value);
}
let tick = 0,
  lostSaid = 0;
async function loop() {
  clearTimeout(timer);
  const id = run;
  if (!crop || $("play").hidden) return;
  const t0 = performance.now();
  if (vw() && !document.hidden) {
    if (vw() + "x" + vh() !== crop.dim) {
      status("Riktar in kameran igen …", "");
      const ok = await reAim();
      if (id !== run) return;
      if (!ok) return (timer = setTimeout(loop, 400));
    }
    const c = calc(S.match);
    const r = await Vision.ask({ t: "frame", now: t0, wait: c.lock || c.win >= 0 || skip || !!isBot(), adj: S.adj }, [
      crop.x0,
      crop.y0,
      crop.cw,
      crop.ch,
      crop.w,
      crop.h,
    ]);
    if (id !== run) return;
    if (!r || r.type === "none") {
      if (++silent === 8) status("Bildtolkningen stannade. Tryck här", "warn");
    } else {
      silent = 0;
      const old = cam.gen;
      cam = { darts: r.darts, pre: r.pre, gen: old, hand: r.hand };
      if (r.geo) newGeo(r.geo);
      await react(r);
      if (id !== run) return;
      if (r.gen !== old) aim(r.gen);
      if (++tick % 4 === 0 || r.type === "dart") thumb();
      note(r, c.lock || isBot());
      if ($("cams").open) drawCam(r);
    }
  }
  timer = setTimeout(loop, Math.max(20, 110 - (performance.now() - t0)));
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
  x.drawImage(vid, crop.x0, crop.y0, crop.cw, crop.ch, 0, 0, o.width, o.height);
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
$("thumb").onclick = $("stat").onclick = openCam;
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
    const full = cv(vw(), vh());
    full.getContext("2d").drawImage(vid, 0, 0);
    F.push(["hela.jpg", await blob(full, "image/jpeg", 0.95)]);
    for (let i = 0; i < 6; i++) {
      const c = cv(crop.w, crop.h);
      c.getContext("2d").drawImage(vid, crop.x0, crop.y0, crop.cw, crop.ch, 0, 0, crop.w, crop.h);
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
          fel: Vision.errs,
          logg: camLog,
          kast: S.match?.turns.slice(-4),
        },
        null,
        1,
      ),
    ]);
    await saveFile("pilraknaren-kameratest.zip", await makeZip(F));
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
  if (isBot() && calc(S.match).win < 0) {
    // datorn kastar: följ bara med i vad som händer på tavlan
    if (r.type === "cleared" && r.fresh) {
      shots = [];
      skip = false;
    } else if (r.type === "moved") await reAim();
    return;
  }
  if (r.type === "dart" && r.fresh) {
    shots.push(r.img);
    const q = r.conf < 0.5 || r.edge,
      D = scoreAt(r.x, r.y),
      d = addDart(D, q);
    if (d) {
      d.c = [r.x, r.y, r.ax, r.ay];
      d.r = [D.n, D.m];
      d.raw = [r.raw[0], r.raw[1], r.ax, r.ay].map((v) => +v.toFixed(5));
      d.lit = r.lit;
      snap(d.k, r);
      closeup = { k: d.k, till: Date.now() + 4500 };
      after(d);
    }
    status(q ? "Osäker pil" : "Redo för nästa pil", q ? "warn" : "on");
  } else if (r.type === "cleared" && r.fresh) {
    shots = [];
    if (skip) skip = false;
    else if (calc(S.match).win >= 0) {
      if ($("winner").open && !outcome(S.match, calc(S.match).win).match) goOn();
    } else if (turn().d.length) next(true);
    if (!isBot()) status("Tavlan tom, kasta", "on");
  } else if (r.type === "ready") {
    if (!(r.darts && turn().d.at(-1)?.q)) status(r.darts ? "Redo för nästa pil" : "Redo, kasta", "on");
  } else if (r.type === "wait") status("Hämta pilarna", "call");
  else if (r.type === "pull") status("Hämta alla pilar", "call");
  else if (r.type === "blocked") status("Något skymmer tavlan", "warn");
  else if (r.type === "moved") {
    const ok = await reAim();
    if (ok) status("Riktar in kameran igen …", "");
    else if (ok === false) {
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

$("ver").textContent = "Version " + VERSION;
setup();
loadPast();
Vision.init();
