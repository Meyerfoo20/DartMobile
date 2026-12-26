// ===== Startsidan: vad man spelar, vilka som är med och start =====
const names = () => S.names.map((n, i) => n.trim() || "Spelare " + (i + 1));
const unnamed = (n) => /^Spelare \d$/.test(n);
let past = []; // sparade matcher, för snitt och kända namn
const TABS = [
  ["Match", "match"],
  ["Träning", "train"],
  ["Turnering", "cup"],
];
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

function setup() {
  // En påbörjad turneringsmatch väntar under fliken Turnering. En match utan kast finns inte kvar.
  if (S.match?.cup != null) {
    if (S.cup) {
      if (started()) S.cup.now = S.match;
      S.tab = "cup";
    }
    S.match = null;
  } else if (!started()) S.match = null;
  const M = S.match,
    tab = M ? "paused" : S.tab;
  $("setup").className = tab;
  $("tabs").hidden = !!M;
  $("tabs").innerHTML = segs(TABS, S.tab);
  $("cuptab").hidden = tab !== "cup";
  $("lobby").hidden = $("startbar").hidden = tab === "cup";
  soundUI();
  tint(null);
  if (tab === "cup") return drawCup($("cuptab"));
  drawGame(M);
  drawLineup(M);
  rules();
  const need = M ? 0 : MODES[curGame()]?.min || 1,
    few = lineup().length < need;
  $("need").hidden = !few;
  $("need").textContent = few ? `${gname(curGame())} kräver minst två spelare. Lägg till en spelare eller en dator.` : "";
  $("camw").textContent = M ? "Fortsätt med kamera" : "Starta med kamera";
  $("cam").disabled = $("nocam").disabled = few;
  $("fresh").hidden = !M;
  fitNames();
}
// Kortet med spelet
function drawGame(M) {
  const train = !M && S.tab === "train",
    g = M ? M.game : curGame(),
    [L, T] = matchLen(g),
    len = cap(T > 1 ? `först till ${T} set, ${L} leg per set` : L > 1 ? `först till ${L} leg` : "ett leg"),
    best = train && results(past, names()[trainee()], g, g === "focus" ? S.focus : 0);
  $("whath").textContent = M ? "Pausad match" : train ? "Övning" : "Spel";
  $("gpic").innerHTML = gamePic(g);
  $("gamet").textContent = gname(g);
  $("gsub").innerHTML = (
    M
      ? [
          isX01(g) && outText(M.out),
          M.needS > 1 ? `Set ${M.setNo + 1}, leg ${M.legNo + 1}` : M.needL > 1 ? `Leg ${M.legNo + 1}, först till ${M.needL}` : "",
        ]
      : train
        ? [
            g === "focus" ? `Tio rundor mot ${S.focus === 25 ? "bull" : S.focus}` : gameOf(g).short,
            best ? `Ditt bästa: ${best.best}${g === "clock" ? " pilar" : ""}` : "",
          ]
        : isX01(g)
          ? [outText(S.out), len]
          : [gameOf(g).short, MODES[g] && L < 2 ? "" : len]
  )
    .filter(Boolean)
    .map((t) => `<span>${t}</span>`)
    .join("");
  $("game").textContent = train ? "Byt övning" : "Byt spel";
  $("rules").textContent = !train ? "Regler" : g === "focus" ? "Byt nummer" : "Så funkar det";
  $("game").parentElement.hidden = !!M;
}
// Spelarna, en färgad rad var
function drawLineup(M) {
  const c = M && calc(M),
    train = !M && S.tab === "train",
    list = M ? M.names : lineup().map((i) => names()[i]),
    mode = M && MODES[M.game],
    humans = S.names.map((_, i) => i).filter((i) => !S.bots[i] && (!unnamed(names()[i]) || i === trainee()));
  $("whoh").innerHTML = M ? "Ställning" : train ? "Spelare" : `Spelare <small>${list.length} av 4</small>`;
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
      return `<button class="pc f${f}" data-i="${k}" aria-label="${esc(n)}. ${M ? standing(M, c, i) + ". " : ""}${t}"><b>${esc(n)}</b><small>${M ? "" : '<svg><use href="#i-pe"/></svg>'}${t}</small>${M ? `<i>${big}</i>` : flight(f)}</button>`;
    })
    .join("");
  $("addrow").hidden = !!M || train || S.names.length >= 4;
}
function fitNames() {
  fit($("gamet"), $("gtext").clientWidth, 30, 125, 74);
  for (const b of $("players").children) {
    const w = b.clientWidth,
      h = b.clientHeight,
      sc = b.querySelector("i");
    if (!h) continue;
    if (sc) fit(sc, w * 0.4, Math.min(h * 0.5, 64), 120, 70);
    fit(b.querySelector("b"), w - (sc ? w * 0.4 + 18 : Math.min(h * 0.95, w * 0.42)) - 34, Math.min(h * 0.34, 84), 150, 74);
  }
}
const loadPast = () =>
  Store.all("matches").then((all) => {
    past = all;
    if (!$("setup").hidden) setup();
  });
$("tabs").onclick = (e) => {
  if (!e.target.dataset.v) return;
  S.tab = e.target.dataset.v;
  save();
  setup();
  $("lobby").scrollTop = 0;
};
$("fresh").onclick = () => {
  keepScore();
  S.match = null;
  save();
  setup();
  loadPast();
};
const change = (f) => {
  f();
  save();
  setup();
};
// ---------- Välj spel ----------
$("game").onclick = () => {
  const now = curGame();
  $("gamesh").textContent = S.tab === "train" ? "Välj övning" : "Välj spel";
  $("gl").innerHTML = GROUPS[S.tab]
    .map(
      ([t, L]) =>
        `${t && `<h3>${t}</h3>`}<div class="games">${L.map((g) => {
          const q = S.tab === "train" && results(past, names()[trainee()], g, g === "focus" ? S.focus : 0);
          return `<button data-g="${g}" aria-pressed="${g === now}">${gamePic(g)}<span><b>${gname(g)}</b><small>${gameOf(g).short}${q ? `. Bäst: ${q.best}` : ""}</small></span></button>`;
        }).join("")}</div>`,
    )
    .join("");
  $("games").showModal();
  $("games").scrollTop = 0;
};
$("gl").onclick = (e) => {
  const g = e.target.closest("button")?.dataset.g;
  if (!g) return;
  change(() => (S[S.tab === "train" ? "train" : "game"] = g));
  $("games").close();
};
// ---------- Regler ----------
function rules() {
  const g = curGame();
  $("rulen").textContent = gname(g);
  $("about").textContent = gameOf(g).about;
  $("focf").hidden = g !== "focus";
  $("foc").innerHTML = [...Array(20)]
    .map((_, i) => i + 1)
    .concat(25)
    .map((n) => `<button data-n="${n}" aria-pressed="${n === S.focus}">${n === 25 ? "Bull" : n}</button>`)
    .join("");
  $("lenf").hidden = S.tab === "train";
  $("out").innerHTML = segs(
    [
      ["Dubbel ut", "double"],
      ["Rak ut", "single"],
    ],
    S.out,
  );
  $("outf").hidden = !isX01(g);
  $("len").innerHTML = MODES[g]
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
const inMatch = () => (S.match?.lu || S.match?.names.map((_, i) => i) || []).indexOf(who);
function rename(n) {
  S.names[who] = n;
  if (inMatch() >= 0) S.match.names[inMatch()] = names()[who];
  save();
  setup();
}
$("players").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) openPlayer(+b.dataset.i);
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

// Mät om texten när typsnittet är på plats
document.fonts?.ready.then(() => {
  widths.clear();
  sizes();
  if (!$("setup").hidden) fitNames();
});
$("ver").textContent = "Version " + VERSION;
setup();
loadPast();
Vision.init();
