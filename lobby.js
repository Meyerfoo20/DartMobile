// ===== Startsidan: vad man spelar, vilka som är med och start =====
const names = () => S.names.map((n, i) => n.trim() || "Spelare " + (i + 1));
const unnamed = (n) => /^Spelare \d$/.test(n);
let past = []; // sparade matcher, för snitt och kända namn
let view = "home"; // sidan som visas: home, lobby, games, train, cup, stats, paused eller play
const curGame = () => (S.tab === "train" ? S.train : S.game);
// Den som tränar: vald i listan, annars den första människan
const trainee = () =>
  S.names[S.me] != null && !S.bots[S.me]
    ? S.me
    : Math.max(
        0,
        S.names.findIndex((_, i) => !S.bots[i]),
      );
const lineup = () => (S.tab === "train" ? [trainee()] : S.names.map((_, i) => i));
// Matchens längd: träning är alltid en omgång, och de andra spelen har en egen längd
const matchLen = (g) => (S.tab === "train" || isTraining(g) ? [1, 1] : MODES[g] ? [S.modeL, 1] : [S.needL, S.needS]);
const outText = (o) => (o === "double" ? "Dubbel ut" : "Rak ut");
const cap = (t) => t[0].toUpperCase() + t.slice(1);
// En pausad match: poäng och vunna leg
const standing = (M, c, i) =>
  (c.X ? c.P[i].rem + " kvar" : MODES[M.game]?.live?.(c.P[i]) || c.P[i].pts + " poäng") + (legsWon(M, i) ? ", " + legsWon(M, i) : "");
const legsWon = (M, i) => (M.needS > 1 ? `${M.sets[i]} set och ${M.legs[i]} leg` : M.needL > 1 ? `${M.legs[i]} leg` : "");

// ---------- Gå mellan sidorna ----------
const PAGES = {
  home: ["v-home", () => drawHome()],
  lobby: ["v-lobby", () => drawLobby(null)],
  paused: ["v-lobby", () => drawLobby(S.match)],
  games: ["v-list", () => drawList()],
  train: ["v-list", () => drawList()],
  cup: ["v-cup", () => drawCup($("cuptab"))],
  online: ["v-online", () => drawOnline()],
  room: ["v-lobby", () => drawRoom()],
  stats: ["stats", () => Stats.all && Stats.draw()],
  more: ["v-more", () => drawMore()],
  konto: ["v-konto", () => drawKonto()],
  vanner: ["v-vanner", () => drawVanner()],
  oppna: ["v-oppna", () => drawOppna()],
  topp: ["v-topp", () => drawTopp()],
  titta: ["v-titta", () => drawTitta()],
  chatt: ["v-chatt", () => drawChatt()],
  marken: ["v-marken", () => drawMarken()],
  tranare: ["v-tranare", () => drawTranare()],
  liga: ["v-liga", () => drawLiga()],
  karriar: ["v-karriar", () => drawKarriar()],
};
const NAV = ["home", "train", "cup", "stats", "more"];
function go(v) {
  view = v;
  $("err").hidden = true;
  // mobilens bakåtknapp ska gå ett steg tillbaka i appen
  try {
    if (v !== "home" && !history.state) history.pushState("sida", "");
  } catch {}
  setup();
  const p = $(PAGES[view][0]);
  p.scrollTop = 0;
  p.classList.remove("in");
  void p.offsetWidth;
  p.classList.add("in");
}
function back() {
  if (view === "home") return history.state && history.back();
  if (["vanner", "oppna", "topp"].includes(view)) return go("online");
  if (view === "liga") return go("topp");
  if (view === "tranare") return go("train");
  if (view === "titta" || view === "chatt") return go("vanner");
  if (view === "marken") return Marken.from === "stats" ? Stats.open(Stats.who) : go(Marken.from);
  if (view === "konto") return go(Moln.next ? "online" : kontoFran);
  if (view === "room" || (view === "lobby" && Net.hosting())) {
    Net.leave();
    return go("online");
  }
  go(
    view === "games" && Net.on && !Net.local
      ? "room"
      : view === "games"
        ? "lobby"
        : view === "lobby" && S.tab === "train"
          ? "train"
          : "home",
  );
}
// Varje del har en färg, samma som sin ruta på startsidan: spela röd, datorn blå, träna gul, turnering grön, online rosa. Resten är vitt.
function hue() {
  if (view === "karriar") return ARENOR[MOTST[Karriar.val ?? 0].a].f;
  if (view === "lobby" || view === "games") return Net.on ? 4 : S.tab === "train" ? 2 : S.team === "bot" ? 1 : 0;
  return (
    { train: 2, cup: 3, online: 4, room: 4, vanner: 4, oppna: 4, topp: 4, titta: 4, chatt: 4, liga: 4, marken: 2, tranare: 2 }[view] ?? 5
  );
}
// Rubriken på en sida: färgen, titeln och bilden från rutan på startsidan
function dress(e) {
  const f = hue(),
    pic =
      view === "karriar"
        ? gamePic("karriar", 1)
        : f < 5
          ? f
            ? gamePic(
                { vanner: "vanner", titta: "vanner", chatt: "vanner", oppna: "oppna", topp: "topp", liga: "topp" }[view] ||
                  ["", "bot", "train", "cup", "net"][f],
                1,
              )
            : flight(0)
          : view === "stats"
            ? STAT_PIC
            : view === "konto"
              ? gamePic("konto", 1)
              : MORE_PIC;
  e.className = "ph f" + f;
  e.querySelector(".art")?.remove();
  e.insertAdjacentHTML("beforeend", `<div class="art a${f}" aria-hidden="true">${view === "marken" ? Marken.art(MARKEN[3]) : pic}</div>`);
}
function setup() {
  // En påbörjad turneringsmatch väntar på turneringens sida. En match utan kast finns inte kvar.
  if (S.match?.cup != null) {
    if (S.cup && started()) S.cup.now = S.match;
    S.match = null;
  } else if (!started()) S.match = null;
  if (view !== "titta") Titta.close();
  if (view !== "chatt") Chatt.close();
  if (view !== "lobby") Duell.next = Tranare.next = null;
  if (!PAGES[view] || (view === "paused" && !S.match)) view = "home";
  if (view === "room" && !Net.on) view = "online";
  if (Net.remote) view = "room";
  if (Net.hosting() && !["lobby", "games", "train", "cup"].includes(view)) Net.leave();
  const code = Net.hosting() && view === "lobby";
  for (const [id] of Object.values(PAGES)) $(id).hidden = id !== PAGES[view][0];
  $("setup").className = "at-" + view + (code ? " at-room" : "");
  $("nav").hidden = !NAV.includes(view);
  for (const b of $("nav").children) b.setAttribute("aria-current", b.dataset.go === view ? "page" : "false");
  $("startbar").hidden = !["lobby", "paused", "room", "karriar"].includes(view);
  $("codebox").hidden = view !== "room" && !code;
  if (code) drawCode();
  $("addbot").hidden = view === "room" && !Net.remote;
  $("addp").textContent = $("addbot").hidden ? "Spelare vid din tavla" : "Spelare";
  $("rbjud").hidden = true; // drawRoom visar den
  $("back").hidden = view === "home" || NAV.includes(view);
  document.body.dataset.f = hue();
  tint(null);
  soundUI();
  PAGES[view][1]();
  $("gblock").className = "f" + hue();
  if (Duell.next?.g === curGame()) {
    $("gsub").textContent = `Duell mot ${Moln.friends.get(Duell.next.id)?.name}. Du har ett försök, och det räknas.`;
    $("game").hidden = true;
  }
  const tx = view === "lobby" && Tranare.next != null && S.tr?.L[Tranare.next];
  if (tx) {
    $("gsub").textContent =
      `Dagens pass, övning ${Tranare.next + 1} av 3. ${gameOf(tx.g).short}${tx.f ? `: ${mal(tx.g, tx.f)}` : ""}. Mål: ${trMal(tx)}.`;
    $("game").hidden = true;
    $("lrules").innerHTML = "";
  }
  if (["lobby", "room"].includes(view)) Liga.tell();
  const ph = $(PAGES[view][0]).querySelector(".ph");
  if (ph) dress(ph);
  fitNames();
}
$("nav").onclick = (e) => {
  const v = e.target.closest("button")?.dataset.go;
  if (v === "stats") Stats.open(names()[trainee()]);
  else if (v) go(v);
};
$("setup").addEventListener("click", (e) => e.target.closest(".back") && back());

// ---------- Hem ----------
const STAT_PIC = '<svg class="gp cp" viewBox="-8.5 0 100 100" aria-hidden="true"><path d="M14 90V62M38 90V36M62 90V52M86 90V12"/></svg>',
  MORE_PIC =
    '<svg class="gp cp" viewBox="1.5 0 100 100" aria-hidden="true"><path d="M4 24H50M82 24H96M4 74H18M50 74H96"/><circle cx="66" cy="24" r="13"/><circle cx="34" cy="74" r="13"/></svg>';
// Tre siffror om en spelare, i glas som fylls. Samma på startsidan och på kontot.
function siffror(n) {
  const L = past.filter((r) => seat(r, n) >= 0),
    a = Stats.total(L, n),
    A = avg(a),
    del = a.m ? a.mw / a.m : 0;
  return `<button class="siff" aria-label="Öppna statistiken">${[
    ["Snitt", a.darts ? nr(A) : "–", (A || 0) / 100],
    ["Högsta runda", a.hi || "–", (a.hi || 0) / 180],
    ["Vinster", a.m ? Math.round(del * 100) + " %" : "–", del],
  ]
    .map(([t, v, h]) => `<span class="pool"><b>${v}</b><small>${t}</small>${pool(Math.min(h, 1) * 0.86)}</span>`)
    .join("")}</button>`;
}
const jag = () => Moln.me?.name || names()[trainee()];
function drawHej() {
  const n = jag(),
    q = Moln.asks.size + olasta() + (Moln.state === "inne" ? Duell.mine().length : 0),
    html = `<h2>${unnamed(n) ? "Hej!" : `Hej, ${esc(n)}`}</h2>${
      Moln.on
        ? `<button id="hejk" aria-label="Konto och vänner${q ? `, ${q} nya` : ""}">${gamePic("konto")}${q ? `<i>${q}</i>` : ""}</button>`
        : ""
    }${siffror(n)}`;
  // rita bara om när något har ändrats, annars hoppar vattnet
  if (drawHej.sist !== html) $("hej").innerHTML = drawHej.sist = html;
}
$("hej").onclick = (e) => {
  if (e.target.closest("#hejk")) openKonto("home");
  else if (e.target.closest(".siff")) Stats.open(jag());
};
const listed = (L) => (L.length > 1 ? L.slice(0, -1).join(", ") + " och " + L.at(-1) : L[0]);
function drawHome() {
  drawHej();
  const M = S.match,
    c = M && calc(M),
    team = (S.team || "match") !== "match" ? S.teams?.match || { names: [] } : S,
    known = team.names.filter((n) => n.trim() && !unnamed(n)),
    C = S.cup && cupWinner(S.cup) == null ? S.cup : null,
    x = C && C.m[cupNext(C)],
    bots = S.team === "bot" ? S.bots : S.teams?.bot?.bots,
    set = known.length > 1 && known.length === team.names.length && known.length >= (MODES[S.game]?.min || 1),
    lv = bots?.find((b) => b) || botLevel();
  // hur mycket som är kvar för den som ligger bäst till
  const left = !M ? 0 : c.X ? Math.min(...c.P.map((q) => q.rem)) / +M.game : 0.6;
  const tile = (id, cls, title, sub, art) =>
    `<button class="tile ${cls}" data-id="${id}"><b data-w="${id === "play" ? 0.5 : id === "on" ? 0.54 : 0.8}">${title}</b><small>${sub}</small>${art}</button>`;
  $("tiles").className = M ? "on" : set ? "kvick" : "";
  $("tiles").innerHTML =
    (M
      ? tile(
          "on",
          "f5 pool",
          "Fortsätt",
          `${gname(M.game)}: ${esc(listed(sidor(M, c).map(({ n, i }) => `${n} ${c.X ? c.P[i].rem : (MODES[M.game]?.live?.(c.P[i]) ?? c.P[i].pts)}`)))}`,
          `<div class="art">${gamePic(M.game, 1)}</div>` + pool(left),
        )
      : "") +
    tile(
      "play",
      "f0",
      "Spela",
      known.length > 1 ? `${gname(S.game)} med ${esc(listed(known))}` : "501, cricket och sju spel till",
      `<div class="art">${flight(0)}</div>`,
    ) +
    // samma spelare och spel som sist: starta direkt
    (set && !M
      ? `<div class="snabb f0"><button class="go" data-now="cam">Starta med kamera</button><button data-now="nocam">Räkna själv</button></div>`
      : "") +
    tile("bot", "f1 half", "Mot datorn", `Snitt ${lv}`, `<div class="art">${gamePic("bot", 1)}</div>`) +
    tile("net", "f4 half", "Online", esc(molnSub() || "Eller i samma rum"), `<div class="art">${gamePic("net", 1)}</div>`) +
    tile("train", "f2 half", "Träna", Tranare.sub(), `<div class="art">${gamePic("train", 1)}</div>`) +
    tile(
      "cup",
      "f3 half",
      "Turnering",
      x ? `${C.now ? "Pausad" : "Nästa"}: ${esc(C.P[x.a].n)} mot ${esc(C.P[x.b].n)}` : "3 till 8 spelare",
      `<div class="art">${gamePic("cup", 1)}</div>`,
    ) +
    tile("karriar", "f5 bred", "Karriär", esc(Karriar.sub()), `<div class="art">${gamePic("karriar", 1)}</div>`);
  sjo();
}
// Rutor på samma rad delar våg: varje ruta börjar där grannen till vänster slutar. Nästa rad ligger lite före, så att de inte gungar i takt.
function sjo() {
  const L = $("tiles").getBoundingClientRect().left;
  let rad = -1,
    topp,
    bot;
  for (const e of $("tiles").querySelectorAll(".tile")) {
    const r = e.getBoundingClientRect();
    if (topp === undefined || Math.abs(r.top - topp) > 4) rad++;
    topp = r.top;
    if (e.dataset.id === "bot") bot = rad;
    e.classList.toggle("rak", rad > bot);
    e.style.setProperty("--x0", `${(L - r.left - rad * 97).toFixed(2)}px`);
  }
}
new ResizeObserver(sjo).observe($("tiles"));
$("tiles").onclick = (e) => {
  const { id, now } = e.target.closest("button")?.dataset || {};
  if (id) openTile(id);
  if (!now) return;
  // samma spelare och spel som sist
  S.tab = "match";
  useTeam("match");
  $(now).onclick();
};
function openTile(id) {
  if (id === "on") {
    if (!S.match.net && !S.match.kar) useTeam(S.match.team || "match");
    go("paused");
  }
  if (id === "play" || id === "bot") {
    S.tab = "match";
    useTeam(id === "bot" ? "bot" : "match");
    go("lobby");
  }
  if (["train", "cup"].includes(id)) go(id);
  if (id === "karriar") Karriar.till(null);
  if (id === "net") go("online");
}
// Uppställningen med kompisar och den mot datorn ligger kvar var för sig
function useTeam(t) {
  const old = S.team || "match";
  if (old === t) return;
  const me = trainee(),
    fresh = { names: [S.names[me]], bots: [0], fl: [S.fl[me], ...S.fl.filter((_, i) => i !== me)] };
  S.teams = { ...S.teams, [old]: { names: S.names, bots: S.bots, fl: S.fl } };
  if (t === "bot") {
    fresh.names.push("Datorn");
    fresh.bots.push(botLevel());
  }
  // online börjar man alltid ensam vid sin tavla. Bytte man namn där följer det med tillbaka.
  const T = t !== "net" && S.teams[t];
  if (T && old === "net") {
    const i = T.names.findIndex((n, j) => !T.bots[j] && n === S.netMe);
    if (i >= 0 && !T.names.includes(S.names[0])) T.names[i] = S.names[0];
  }
  if (t === "net") S.netMe = S.names[me];
  Object.assign(S, T || fresh, { team: t, me: null });
  save();
}

// ---------- Välj spel eller övning ----------
function drawList() {
  const train = view === "train",
    now = train ? S.train : S.game;
  $("listh").innerHTML = `<h2 data-big>${train ? "Träna" : "Välj spel"}</h2>`;
  $("gl").innerHTML =
    (train
      ? `<button class="passkort" data-pass>${gamePic("dub")}<span><b>Dagens pass</b><small>${Tranare.sub() === "Dagens pass väntar" ? "Tre övningar som väljs efter vad du missar mest" : Tranare.sub()}</small></span></button>`
      : "") +
    GROUPS[view]
      .map(
        ([t, L]) =>
          `${t && `<h3>${t}</h3>`}<div class="games">${L.map((g) => {
            const q = train && results(past, names()[trainee()], g, g === "focus" ? S.focus : 0);
            return `<button data-g="${g}"${train ? "" : ` aria-pressed="${g === now}"`}>${gamePic(g)}<span><b>${gname(g)}</b><small>${gameOf(g).short}</small></span>${q ? `<i>${q.best}<small>bäst</small></i>` : ""}</button>`;
          }).join("")}</div>`,
      )
      .join("");
}
$("gl").onclick = (e) => {
  if (e.target.closest("[data-pass]")) return go("tranare");
  const g = e.target.closest("button")?.dataset.g;
  if (!g) return;
  S.tab = view === "train" ? "train" : "match";
  S[S.tab === "train" ? "train" : "game"] = g;
  save();
  go(Net.on && !Net.local ? "room" : "lobby");
};
$("game").onclick = () => go(S.tab === "train" ? "train" : "games");

// ---------- Uppställningen inför en match, eller en pausad match ----------
function drawLobby(M) {
  const train = !M && S.tab === "train",
    g = M ? M.game : curGame(),
    best = train && results(past, names()[trainee()], g, g === "focus" ? S.focus : 0),
    two = !M && !train && S.lag && S.team !== "bot" && lagSpel(g) ? 4 - lineup().length : 0, // så många saknas till två lag
    few = two > 0 || (!M && lineup().length < (MODES[g]?.min || 1));
  $("gpic").innerHTML = gamePic(g, 1);
  $("gamet").textContent = gname(g);
  $("gsub").textContent = M
    ? [
        "Pausad",
        isX01(g) && outText(M.out).toLowerCase(),
        M.needS > 1 ? `set ${M.setNo + 1}, leg ${M.legNo + 1}` : M.needL > 1 && `leg ${M.legNo + 1}`,
      ]
        .filter(Boolean)
        .join(", ")
    : gameOf(g).about + (best ? ` Ditt bästa är ${best.best}${g === "clock" ? " pilar" : ""}.` : "");
  $("game").textContent = train ? "Byt övning" : "Byt spel";
  $("game").hidden = !!M;
  $("lrules").innerHTML = M ? "" : rules(g, train);
  drawTeam(M);
  $("need").hidden = !few;
  $("need").textContent =
    two > 0
      ? `2 mot 2 kräver fyra spelare. Lägg till ${["", "en", "två", "tre"][two]} till.`
      : few
        ? `${gname(g)} kräver minst två. Lägg till en spelare eller en dator.`
        : "";
  $("nocam").innerHTML = manual(g);
  $("camw").textContent = M ? "Fortsätt med kamera" : "Starta med kamera";
  $("cam").disabled = $("nocam").disabled = few;
  $("fresh").hidden = !M;
}
// Knappen för att spela utan kamera säger hur man räknar
const manual = (g) => `Räkna själv<small>${isX01(g) && S.input !== "dart" ? "Skriv poängen" : "Tryck in pilarna"}</small>`;
// Reglerna ligger framme, så att de går att ändra med ett tryck
function rules(g, train, room) {
  const [L, T] = matchLen(g),
    out = isX01(g)
      ? `<div class="seg" data-k="out">${segs(
          [
            ["Dubbel ut", "double"],
            ["Rak ut", "single"],
          ],
          S.out,
        )}</div>`
      : "",
    foc =
      g === "focus"
        ? `<div id="foc" role="group" aria-label="Nummer">${[...Array(20)]
            .map((_, i) => i + 1)
            .concat(25)
            .map((n) => `<button data-n="${n}" aria-pressed="${n === S.focus}">${n === 25 ? "Bull" : n}</button>`)
            .join("")}</div>`
        : "",
    lvl =
      !train && !room && S.team === "bot" && S.bots.filter((b) => b).length === 1
        ? `<div class="seg" id="lvlin" role="group" aria-label="Datorns snitt">${segs(
            BOTS.map(([v]) => [v, v]),
            S.bots.find((b) => b),
          )}</div><p>Datorns nivå: ${BOT_NAMES[S.bots.find((b) => b)].toLowerCase()}, snitt ${S.bots.find((b) => b)}${isX01(g) ? "" : " i 501"}.</p>`
        : "",
    len = train
      ? ""
      : `<div class="pills">${MODES[g] ? pill("modeL", "leg", S.modeL, 10) : pill("needL", "leg", S.needL, 10) + pill("needS", "set", S.needS, 6)}</div>
      <p>${T > 1 ? `Först till ${T} set vinner. Ett set är först till ${L} leg.` : L > 1 ? `Först till ${L} leg vinner.` : "Ett leg avgör."}</p>`;
  // 2 mot 2. Online går det när alla fyra platserna är tagna.
  const N = room ? (Net.set?.names.length === 4 ? Net.set : null) : { lag: 1, names: names() },
    lag =
      !train && S.team !== "bot" && lagSpel(g) && N && (S.lag || N.names.length > 1)
        ? `<div class="seg" data-k="lag">${segs(
            [
              ["Var för sig", 0],
              ["2 mot 2", 1],
            ],
            S.lag ? 1 : 0,
          )}</div>${S.lag && N.names.length === 4 ? `<p>${esc(lagNamn(N, 0))} mot ${esc(lagNamn(N, 1))}. Laget delar poäng och turas om att kasta.${room ? "" : ` <button data-byt>Byt lag</button>`}</p>` : ""}`
        : "";
  return lvl + lag + out + foc + len;
}
const pill = (k, w, v, max) =>
  `<div class="pill"><button data-k="${k}" data-d="-1" aria-label="Färre ${w}" ${v < 2 ? "disabled" : ""}>−</button><span><b>${v}</b> ${w}</span><button data-k="${k}" data-d="1" aria-label="Fler ${w}" ${v > max ? "disabled" : ""}>+</button></div>`;
$("lrules").onclick = (e) => {
  const d = e.target.closest("button")?.dataset;
  if (!d) return;
  if (e.target.closest("#first")) {
    Net.first = +d.v;
    setup();
  } else if (d.byt != null)
    change(() => {
      // de tre andra flyttar ett steg, så på tre tryck har alla varit i samma lag
      S.me = null;
      for (const L of [S.names, S.bots, S.fl]) L.splice(1, 3, L[2], L[3], L[1]);
    });
  else if (e.target.closest("[data-k=lag]")) change(() => (S.lag = +d.v));
  else if (d.n) change(() => (S.focus = +d.n));
  else if (d.d) change(() => (S[d.k] += +d.d));
  else if (e.target.closest("#lvlin")) change(() => (S.bots[S.bots.findIndex((b) => b)] = S.botLv = +d.v));
  else change(() => (S.out = d.v));
};
// Spelarna, en färgad rad var
function drawTeam(M) {
  const c = M && calc(M),
    train = !M && S.tab === "train",
    list = M ? M.names : lineup().map((i) => names()[i]),
    i2 = (k) => (!train && S.lag && S.team !== "bot" && list.length === 4 && lagSpel(curGame()) ? k % 2 : k), // laget har samma färg
    mode = M && MODES[M.game],
    humans = S.names.map((_, i) => i).filter((i) => !S.bots[i] && (!unnamed(names()[i]) || i === trainee()));
  $("whoh").hidden = train;
  $("whoh").innerHTML = M ? "Ställning" : `Spelare <small>${list.length} av 4</small>`;
  $("whot").hidden = !train || humans.length < 2;
  $("whot").innerHTML = segs(
    humans.map((i) => [esc(names()[i]), i]),
    trainee(),
  );
  $("players").className = "n" + list.length;
  $("players").innerHTML = list
    .map((n, i) => {
      const k = M ? (M.lu?.[i] ?? i) : lineup()[i],
        f = M ? fl(i) : S.fl[i2(k)],
        bot = M ? isBot(M, i) : S.bots[k],
        st =
          !bot && past.length
            ? Stats.total(
                past.filter((r) => seat(r, n) >= 0),
                n,
              )
            : null,
        a = st && avg(st),
        first = !M && !i && list.length > 1;
      const info = M
        ? [i === c.p && "Kastar nu", legsWon(M, i)]
        : !bot && unnamed(n)
          ? ["Tryck för att skriva namn"]
          : [first && "Kastar först", bot ? (first ? "" : BOT_NAMES[bot] + ", ") + "snitt " + bot : a != null && `snitt ${nr(a)}`];
      const t = cap(info.filter(Boolean).join(", ") || "Ändra namn och flight"),
        big = M && (c.X ? c.P[i].rem : mode ? c.P[i].big : c.P[i].pts);
      return `<button class="pc f${f}${M ? " pool" : ""}" data-i="${k}" aria-label="${esc(n)}. ${M ? standing(M, c, i) + ". " : ""}${t}"><b>${esc(n)}</b><small>${M ? "" : '<svg><use href="#i-pe"/></svg>'}${t}</small>${M ? `<i>${big}</i>` + pool(c.X ? c.P[i].rem / +M.game : mode?.lives ? c.P[i].lives / mode.lives : 1) : flight(f)}</button>`;
    })
    .join("");
  $("addrow").hidden = !!M || train || S.names.length >= 4;
}
// Alla rubriker har samma bredd på bokstäverna. Bara för långa ord trycks ihop.
const head = (e, W, H) => fit(e, W, H, 92, 66);
function fitNames() {
  const W = Math.min($("setup").clientWidth, 720);
  for (const e of $("setup").querySelectorAll("[data-big]")) if (e.offsetParent) head(e, W - 32 - 96, 38);
  if (view === "games" || view === "train") for (const b of $("gl").querySelectorAll("b")) fit(b, b.parentElement.clientWidth, 21, 92, 66);
  if (view === "home") {
    const h = $("hej").firstElementChild;
    head(h, h.clientWidth, 34);
    if (h.scrollWidth > h.clientWidth) h.style.fontSize = ((parseFloat(h.style.fontSize) * h.clientWidth) / h.scrollWidth) * 0.99 + "px"; // långa namn
    const T = [...$("tiles").querySelectorAll(".tile")],
      half = T.filter((b) => b.classList.contains("half")).map((b) => b.firstElementChild);
    for (const b of T) {
      const t = b.firstElementChild;
      if (!half.includes(t)) head(t, b.clientWidth * t.dataset.w, Math.min(b.clientHeight * 0.36, 76));
    }
    // de fyra små rutorna: samma storlek, den som det längsta ordet klarar
    const fits = (t) => fit(t, t.parentElement.clientWidth - 32, Math.min(t.parentElement.clientHeight * 0.24, 34), 82, 82);
    half.forEach(fits);
    const min = Math.min(...half.map((t) => parseFloat(t.style.fontSize)));
    for (const t of half) t.style.fontSize = min + "px";
  }
  if (!$("codebox").hidden && !$("codeb").hidden) head($("codeb"), W - 32, 62);
  if (!["lobby", "paused", "room"].includes(view)) return;
  head($("gamet"), $("gblock").clientWidth - 150, 38);
  for (const b of $("players").children) {
    const w = b.clientWidth,
      sc = b.querySelector("i");
    if (sc) head(sc, w * 0.4, 38);
    head(b.querySelector("b"), w * 0.6 - 18, 25);
  }
}
const loadPast = () =>
  Store.all("matches").then((all) => {
    past = all;
    Marken.check();
    if (!$("setup").hidden) setup();
  });
$("fresh").onclick = () => {
  keepScore();
  S.match = null;
  save();
  go("home");
  loadPast();
};
const change = (f) => {
  f();
  save();
  setup();
};
// ---------- Spelare: namn, flight och ordning ----------
let who = 0;
function openPlayer(i) {
  who = i;
  drawPlayer();
  drawEntre();
  $("pname").value = S.names[i];
  $("player").showModal();
}
const levels = (now) =>
  BOTS.map(([v]) => `<button data-v="${v}" aria-pressed="${v === now}">${BOT_NAMES[v]}<small>Snitt ${v}</small></button>`).join("");
// Alla som har spelat här förut, en gång per match
const people = () => past.flatMap((r) => r.names.filter((n, i) => !r.bots?.[i] && !unnamed(n)));
// Datorns nivå från början: den som ligger närmast ditt eget snitt
function botLevel() {
  const me = names()[trainee()],
    a =
      avg(
        Stats.total(
          past.filter((r) => seat(r, me) >= 0),
          me,
        ),
      ) || 40;
  return S.botLv || BOTS.map(([v]) => v).reduce((b, v) => (Math.abs(v - a) < Math.abs(b - a) ? v : b));
}
const botName = (taken) => ["Datorn", ...[2, 3, 4, 5, 6, 7, 8].map((n) => "Datorn " + n)].find((n) => !taken.includes(n));
function drawPlayer() {
  const bot = S.bots[who],
    fixed = (!!S.match && view !== "room") || S.tab === "train"; // ordningen går bara att ändra inför en match
  $("player").className = "f" + S.fl[who];
  $("plt").textContent = bot ? S.names[who] : "Spelare";
  $("pnamef").hidden = $("known").hidden = !!bot;
  $("lvlf").hidden = !bot;
  $("lvl").innerHTML = levels(bot);
  $("flights").innerHTML = FLIGHTS.map(
    (n, k) => `<button data-k="${k}" class="f${k}" aria-label="${n}" aria-pressed="${k === S.fl[who]}">${flight(k)}</button>`,
  ).join("");
  const count = new Map();
  for (const n of people()) count.set(key(n), [n, (count.get(key(n))?.[1] || 0) + 1]);
  const free = [...count.values()].filter(([n]) => !S.names.some((q) => key(q) === key(n))).sort((a, b) => b[1] - a[1]);
  $("known").innerHTML = free
    .slice(0, 8)
    .map(([n]) => `<button data-n="${esc(n)}">${esc(n)}</button>`)
    .join("");
  $("pfirst").hidden = fixed || who === 0 || view === "room"; // där väljer den som skapade matchen
  $("pdrop").hidden = fixed || S.names.length < 2 || (!bot && S.bots.filter((b) => !b).length < 2);
}
// Ändringar följer med in i en pausad match
const inMatch = () =>
  !S.match?.net && (S.match?.team || "match") === (S.team || "match")
    ? (S.match?.lu || S.match?.names.map((_, i) => i) || []).indexOf(who)
    : -1;
function rename(n) {
  S.names[who] = n;
  if (inMatch() >= 0) S.match.names[inMatch()] = names()[who];
  save();
  setup();
}
$("players").onclick = (e) => {
  const b = e.target.closest("button");
  if (b && !(view === "paused" && (S.match.net || S.match.kar))) openPlayer(+b.dataset.i);
};
$("whot").onclick = (e) => e.target.dataset.v && change(() => (S.me = +e.target.dataset.v));
$("lvl").onclick = (e) => {
  const v = +e.target.closest("button")?.dataset.v;
  if (!v) return;
  S.bots[who] = S.botLv = v;
  if (S.match?.bots && inMatch() >= 0) S.match.bots[inMatch()] = v;
  save();
  setup();
  drawPlayer();
};
$("pname").oninput = (e) => {
  rename(e.target.value);
  drawEntre(); // låten hör till namnet
};
$("pname").onfocus = (e) => /^Spelare \d$/.test(e.target.value) && e.target.select();
$("pname").onkeydown = (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault(); // annars trycker samma Enter på knappen under, som lade till en spelare till
  $("player").close();
};
$("known").onclick = (e) => {
  const n = e.target.dataset.n;
  if (!n) return;
  $("pname").value = n;
  rename(n);
  drawPlayer();
  drawEntre();
};
$("flights").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const k = +b.dataset.k,
    o = S.fl.indexOf(k);
  if (o >= 0) S.fl[o] = S.fl[who]; // två spelare kan inte ha samma flight: byt med den andra
  S.fl[who] = k;
  save();
  setup();
  drawPlayer();
};
$("pfirst").onclick = () => {
  change(() => {
    S.me = null;
    S.names.unshift(...S.names.splice(who, 1));
    S.bots.unshift(...S.bots.splice(who, 1));
    S.fl.unshift(...S.fl.splice(who, 1));
  });
  $("player").close();
};
$("pdrop").onclick = () => {
  change(() => {
    S.me = null;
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
    if (S.names.length > 1 && unnamed(S.names.at(-1)) && !S.bots.at(-1)) {
      S.names.pop();
      S.bots.pop();
    }
    S.names.push(botName(S.names));
    S.bots.push(v);
  });
  openPlayer(S.names.length - 1);
};

// Länk med en kod i: öppna Online med koden ifylld
{
  const kod = new URLSearchParams(location.search).get("kod");
  if (/^\d{5}$/.test(kod || "")) {
    view = "online";
    $("oncode").value = kod;
    try {
      history.replaceState(null, "", location.pathname);
      history.pushState("sida", "");
    } catch {}
  }
}
if (S.team === "net") useTeam("match"); // sidan laddades om i ett rum
molnStart();
// Mät om texten när typsnittet är på plats
document.fonts?.ready.then(() => {
  widths.clear();
  sizes();
  if (!$("setup").hidden) fitNames();
});
// ---------- Mer: ljud, guiden och helskärm ----------
function drawMore() {
  drawLat();
  $("mask2").querySelector("small").textContent = S.askDbl === false ? "Av" : "På";
  $("full2").hidden = !document.fullscreenEnabled;
  $("morekonto").hidden = !Moln.on;
  $("morekonto").querySelector("small").textContent = Moln.me
    ? `Inloggad som ${Moln.me.name}`
    : "Vänner, öppna matcher och sparad statistik";
}
$("mask2").onclick = () => {
  $("mask").onclick();
  drawMore();
};
$("full2").onclick = () => $("full").onclick();
$("moresnd").onclick = () => $("snd").onclick();
$("moreguide").onclick = () => Guide.open();
$("ver").textContent = "Version " + VERSION;
// Laddade mobilen om sidan mitt i en match med kamera? Gå tillbaka dit, allt är sparat.
const died = S.live && Date.now() - S.live < 5 * 60000 && started() && S.match.cup == null;
delete S.live;
if (died) {
  view = "paused";
  Vakt.tell("sidan laddades om");
}
setup();
if (died) {
  $("err").textContent = "Mobilen laddade om sidan mitt i matchen. Allt är sparat, tryck på Fortsätt med kamera.";
  $("err").hidden = false;
}
loadPast();
Vision.init();
// Laddades sidan om medan den visade en annan mobils match? Gå tillbaka dit.
if (S.join && Date.now() - S.join.t < 2 * HOURS && view === "home") {
  const c = S.join.code;
  view = "online";
  setup();
  $("oncode").value = c;
  connect(() => Net.join(c), $("onjoin").querySelector("button"));
}
