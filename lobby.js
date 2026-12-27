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
};
const NAV = ["home", "train", "cup", "stats"];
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
function setup() {
  // En påbörjad turneringsmatch väntar på turneringens sida. En match utan kast finns inte kvar.
  if (S.match?.cup != null) {
    if (S.cup && started()) S.cup.now = S.match;
    S.match = null;
  } else if (!started()) S.match = null;
  if (!PAGES[view] || (view === "paused" && !S.match)) view = "home";
  if (view === "room" && !Net.on) view = "online";
  if (Net.remote) view = "room";
  if (Net.hosting() && !["lobby", "games", "train", "cup"].includes(view)) Net.leave();
  const code = Net.hosting() && view === "lobby";
  for (const [id] of Object.values(PAGES)) $(id).hidden = id !== PAGES[view][0];
  $("setup").className = "at-" + view + (code ? " at-room" : "");
  $("nav").hidden = !NAV.includes(view);
  for (const b of $("nav").children) b.setAttribute("aria-current", b.dataset.go === view ? "page" : "false");
  $("startbar").hidden = !["lobby", "paused", "room"].includes(view);
  $("codebox").hidden = view !== "room" && !code;
  if (code) drawCode();
  soundUI();
  tint(null);
  PAGES[view][1]();
  fitNames();
}
$("nav").onclick = (e) => {
  const v = e.target.closest("button")?.dataset.go;
  if (v === "stats") Stats.open(names()[trainee()]);
  else if (v) go(v);
};
$("setup").addEventListener("click", (e) => e.target.closest(".back") && back());

// ---------- Hem ----------
// Bilderna är renderade i 3D och ligger i img/
const PV = "?3", // höjs när en bild byts ut
  pic = (n, w, h, cls = "art") => `<img class="${cls}" src="img/${n}.webp${PV}" width="${w}" height="${h}" alt="">`,
  // en rad rutor efter varandra, som style.css bläddrar i
  film = (n, w, k) => `<span class="art film ${n}" style="--n:${k};aspect-ratio:${w}/300">${pic(n, w * k, 300, "")}</span>`,
  dartPic = (f) => pic("pil" + f, 420, 118, "dart");
const listed = (L) => (L.length > 1 ? L.slice(0, -1).join(", ") + " och " + L.at(-1) : L[0]);
function drawHome() {
  const M = S.match,
    c = M && calc(M),
    team = S.team === "bot" ? S.teams?.match || { names: [] } : S,
    known = team.names.filter((n) => n.trim() && !unnamed(n)),
    C = S.cup && cupWinner(S.cup) == null ? S.cup : null,
    x = C && C.m[cupNext(C)],
    bots = S.team === "bot" ? S.bots : S.teams?.bot?.bots,
    lv = bots?.find((b) => b) || botLevel();
  const field = (at, id, title, sub, art) =>
      `<button class="tile fl ${at}" data-id="${id}">${art}<span><b>${title}</b><small>${sub}</small></span></button>`,
    rest = (i) => (c.X ? c.P[i].rem : (c.P[i].big ?? c.P[i].pts));
  $("tiles").className = M ? "on" : "";
  $("tiles").innerHTML =
    `<div id="bd"${drawHome.seen ? "" : ' class="ny"'}><i class="led"></i>${pic("tavla", 1200, 1200, "")}<i class="ljus"><u></u></i>` +
    field("tl", "bot", "Mot<br>datorn", `Snitt ${lv}`, film("robot", 182, 13)) +
    field("tr", "net", "Online", "Eller i<br>samma rum", pic("mobiler", 420, 397)) +
    field("bl", "train", "Träna", "Fem övningar", pic("trio", 275, 420)) +
    field(
      "br",
      "cup",
      "Turnering",
      x ? `${C.now ? "Pausad" : "Nästa"}: ${esc(C.P[x.a].n)} mot ${esc(C.P[x.b].n)}` : "3 till 8 spelare",
      film("guld", 254, 15),
    ) +
    `<button class="tile bu" data-id="play" aria-label="Spela${known.length > 1 ? " " + gname(S.game) + " med " + esc(listed(known)) : ""}"><b>Spela</b><small>${gname(S.game)}</small></button></div>` +
    (M
      ? `<button class="tile" data-id="on"><span><b>Fortsätt</b><small>${gname(M.game)}</small></span>${M.names
          .map((n, i) => `<i class="f${fl(i)}${i === c.p ? " cur" : ""}"><u>${rest(i)}</u><small>${esc(n)}</small></i>`)
          .join("")}</button>`
      : "");
  setTimeout(() => (drawHome.seen = true), 1600); // tavlan rullar in en gång, när appen öppnas
}
// Ett tryck på startsidan är ett kast: pilen sätter sig där fingret var, sedan öppnas sidan
function toss(e, then) {
  if (toss.on) return;
  const hit = e.target.closest("button");
  if (!e.clientX || calm.matches) return then();
  toss.on = true;
  const d = Object.assign(new Image(), { src: "img/kast.webp" + PV, className: "kast", alt: "" });
  d.style.left = e.clientX - 43 + "px";
  d.style.top = e.clientY - 2 + "px";
  document.body.append(d);
  setTimeout(() => struck(hit), 120);
  setTimeout(() => {
    toss.on = false;
    d.remove();
    $("bd")?.classList.remove("stot");
    if (view === "home") then(); // den som redan har tryckt på menyn är på väg någon annanstans
  }, 340);
}
$("tiles").onclick = (e) => {
  const id = e.target.closest("button")?.dataset.id;
  if (id) toss(e, () => openTile(id));
};
function openTile(id) {
  if (id === "on") {
    if (!S.match.net) useTeam(S.match.team || "match");
    go("paused");
  }
  if (id === "play" || id === "bot") {
    S.tab = "match";
    useTeam(id === "bot" ? "bot" : "match");
    go("lobby");
  }
  if (id === "train" || id === "cup") go(id);
  if (id === "net") go("online");
}
// Uppställningen med kompisar och den mot datorn ligger kvar var för sig
function useTeam(t) {
  if ((S.team || "match") === t) return;
  const me = trainee(),
    fresh = { names: [S.names[me]], bots: [0], fl: [S.fl[me], ...S.fl.filter((_, i) => i !== me)] };
  S.teams = { ...S.teams, [S.team || "match"]: { names: S.names, bots: S.bots, fl: S.fl } };
  if (t === "bot") {
    fresh.names.push("Datorn");
    fresh.bots.push(botLevel());
  }
  Object.assign(S, S.teams[t] || fresh, { team: t, me: null });
  save();
}

// ---------- Välj spel eller övning ----------
function drawList() {
  const train = view === "train",
    now = train ? S.train : S.game;
  $("listh").className = "ph" + (train ? " pic" : "");
  $("listh").innerHTML =
    (train ? "" : '<button class="ic back" aria-label="Tillbaka"><svg><use href="#i-ba"/></svg></button>') +
    `<h2 data-big>${train ? "Träna" : "Välj spel"}</h2>${train ? pic("trio", 275, 420) : ""}`;
  $("gl").innerHTML = GROUPS[view]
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
    few = !M && lineup().length < (MODES[g]?.min || 1);
  $("gpic").innerHTML = gamePic(g);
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
  $("need").textContent = few ? `${gname(g)} kräver minst två. Lägg till en spelare eller en dator.` : "";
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
  return lvl + out + foc + len;
}
const pill = (k, w, v, max) =>
  `<div class="pill"><button data-k="${k}" data-d="-1" aria-label="Färre ${w}" ${v < 2 ? "disabled" : ""}>−</button><span><b>${v}</b> ${w}</span><button data-k="${k}" data-d="1" aria-label="Fler ${w}" ${v > max ? "disabled" : ""}>+</button></div>`;
$("lrules").onclick = (e) => {
  const d = e.target.closest("button")?.dataset;
  if (!d) return;
  if (e.target.closest("#first")) {
    Net.first = +d.v;
    setup();
  } else if (d.n) change(() => (S.focus = +d.n));
  else if (d.d) change(() => (S[d.k] += +d.d));
  else if (e.target.closest("#lvlin")) change(() => (S.bots[S.bots.findIndex((b) => b)] = S.botLv = +d.v));
  else change(() => (S.out = d.v));
};
// Spelarna, en färgad rad var
function drawTeam(M) {
  const c = M && calc(M),
    train = !M && S.tab === "train",
    list = M ? M.names : lineup().map((i) => names()[i]),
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
        f = M ? fl(i) : S.fl[k],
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
      return `<button class="pc f${f}" data-i="${k}" aria-label="${esc(n)}. ${M ? standing(M, c, i) + ". " : ""}${t}"><b>${esc(n)}</b><small>${M ? "" : '<svg><use href="#i-pe"/></svg>'}${t}</small>${M ? `<i>${big}</i>` : dartPic(f)}</button>`;
    })
    .join("");
  $("addrow").hidden = !!M || train || S.names.length >= 4;
}
function fitNames() {
  const W = $("setup").clientWidth;
  for (const e of $("setup").querySelectorAll("[data-big]")) {
    const art = e.nextElementSibling?.classList.contains("art");
    if (e.offsetParent) fit(e, Math.min(W, 620) * (art ? 0.62 : 1) - (view === "games" ? 100 : view === "online" ? 84 : 40), 40, 140, 74);
  }
  if (view === "games" || view === "train") for (const b of $("gl").querySelectorAll("b")) fit(b, b.parentElement.clientWidth, 18, 100, 66);
  if (!$("codebox").hidden && !$("codeb").hidden) fit($("codeb"), Math.min(W, 620) - 76, 66, 150, 74);
  if (!["lobby", "paused", "room"].includes(view)) return;
  fit($("gamet"), $("gblock").clientWidth - 170, 50, 150, 74);
  for (const b of $("players").children) {
    const w = b.clientWidth,
      h = b.clientHeight,
      sc = b.querySelector("i");
    if (sc) fit(sc, w * 0.36, Math.min(h * 0.46, 56), 120, 70);
    fit(b.querySelector("b"), w - (sc ? w * 0.36 + 18 : w * 0.4) - 34, Math.min(h * 0.32, 60), 130, 74);
  }
}
const loadPast = () =>
  Store.all("matches").then((all) => {
    past = all;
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
    fixed = !!S.match || S.tab === "train"; // ordningen går bara att ändra inför en match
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
  $("pfirst").hidden = fixed || who === 0;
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
  if (b && !(view === "paused" && S.match.net)) openPlayer(+b.dataset.i);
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
// Mät om texten när typsnittet är på plats
document.fonts?.ready.then(() => {
  widths.clear();
  sizes();
  if (!$("setup").hidden) fitNames();
});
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
