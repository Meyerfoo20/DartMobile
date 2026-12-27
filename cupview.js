// ===== Turneringens sida: anmälan, träd, tabell och nästa match =====
// Två spelare i samma match får aldrig samma flight
function cupFlights(C, x) {
  const [a, b] = [C.P[x.a].f, C.P[x.b].f];
  return [a, a === b ? (b + 1) % FLIGHTS.length : b];
}
// Den första flighten som ingen annan har
function freeFlight(L) {
  const k = FLIGHTS.findIndex((_, k) => !L.some((p) => p.f === k));
  return k < 0 ? L.length % FLIGHTS.length : k;
}
const enter = (n, b = 0) => draft.players.push({ n, b, f: freeFlight(draft.players) });
let draft = null; // turneringen innan den är lottad
// På startsidan ligger turneringen under sin flik. Mellan två matcher öppnas den ovanpå spelet.
function openCup() {
  if ($("play").hidden) {
    view = "cup";
    return setup();
  }
  if (!$("cup").open) $("cup").showModal();
  drawCup($("cup"));
}
function drawCup(host) {
  if (!S.cup)
    draft ||= {
      type: "ko",
      players: names()
        .map((n, i) => ({ n, b: S.bots[i], f: fl(i) }))
        .filter((p) => !/^Spelare \d$/.test(p.n)),
      game: MODES[S.game] ? "501" : S.game,
      out: S.out,
      needL: 2,
    };
  if ($("cupb").parentElement !== host) {
    host.append($("cupb"));
    host.closest(".page, #cup").scrollTop = 0;
  }
  $("cupb").innerHTML = S.cup ? cupView(S.cup) : cupForm(draft);
  const w = S.cup && cupWinner(S.cup);
  for (const e of $("cupb").querySelectorAll("[data-fit]"))
    fit(e, e.parentElement.clientWidth - (w == null ? 32 : 140), w == null ? 34 : 64, 150, 74);
}
function cupForm(D) {
  const known = [...new Map(people().map((n) => [key(n), n])).values()].filter((n) => !D.players.some((p) => key(p.n) === key(n))),
    full = D.players.length >= 8,
    few = D.players.length < 3,
    human = D.players.some((p) => !p.b);
  return `<h3>Spelare <small>${D.players.length} av 8</small></h3>
    <div class="cps">${D.players.map((p, i) => `<button class="f${p.f}" data-drop="${i}" aria-label="Ta bort ${esc(p.n)}"><b>${esc(p.n)}</b>${p.b ? `<small>${BOT_NAMES[p.b]}</small>` : ""}<svg><use href="#i-x"/></svg></button>`).join("")}</div>
    ${
      full
        ? '<p class="none">Åtta spelare, så det är fullt.</p>'
        : `<form id="cupadd"><input id="cupn" maxlength="16" autocomplete="off" enterkeyhint="done" placeholder="Namn" aria-label="Namn på spelare"><button>Lägg till</button></form>
    ${
      known.length
        ? `<div class="chips">${known
            .slice(0, 8)
            .map((n) => `<button data-add="${esc(n)}">${esc(n)}</button>`)
            .join("")}</div>`
        : ""
    }
    <div class="cbot"><select id="cupl" aria-label="Datorns nivå">${BOTS.map(([v]) => `<option value="${v}"${v === botLevel() ? " selected" : ""}>Dator, snitt ${v}</option>`).join("")}</select><button data-act="bot">Lägg till</button></div>`
    }
    <h3>Form</h3><div class="seg" data-k="type">${segs(
      [
        ["Utslagning", "ko"],
        ["Alla möter alla", "rr"],
      ],
      D.type,
    )}</div>
    <h3>Spel</h3><div class="seg" data-k="game">${segs(
      Object.keys(CLASSIC).map((g) => [gname(g), g]),
      D.game,
    )}</div>
    ${
      isX01(D.game)
        ? `<div class="seg" data-k="out">${segs(
            [
              ["Dubbel ut", "double"],
              ["Rak ut", "single"],
            ],
            D.out,
          )}</div>`
        : ""
    }
    <div class="pills">${pill("needL", "leg för att vinna", D.needL, 6)}</div>
    <button class="go" data-act="draw" ${few || !human ? "disabled" : ""}>${few ? "Lägg till minst tre spelare" : human ? "Lotta och börja" : "Lägg till minst en människa"}</button>`;
}
function cupView(C) {
  const next = cupNext(C),
    won = cupWinner(C),
    P = (i) => (i == null ? "" : esc(C.P[i].n)),
    live = !$("play").hidden && !!stream;
  let top = "";
  if (won != null) top = `<div class="cwin f${C.P[won].f}"><b data-fit>${P(won)}</b><p>vinner turneringen</p>${flight(C.P[won].f)}</div>`;
  else {
    const now = C.now?.cup === next ? C.now : null, // matchen är pausad
      st = now && calc(now),
      x = C.m[next],
      [f, g] = cupFlights(C, x);
    top = `<p class="cnow">${now ? "Pausad: " : "Nästa match: "}${(C.type === "ko" ? cupRound(C, x.r) : `Match ${C.m.filter((q) => q.w != null).length + 1} av ${C.m.length}`).toLowerCase()}</p>
      <div class="cvs"><div class="f${f}"><b data-fit>${P(x.a)}</b>${now ? `<small>${standing(now, st, 0)}</small>` : ""}</div><div class="f${g}"><b data-fit>${P(x.b)}</b>${now ? `<small>${standing(now, st, 1)}</small>` : ""}</div></div>
      <div class="acts">${live ? '<button class="go" data-act="play">Spela matchen</button>' : `<button class="go" data-act="cam">${now ? "Fortsätt" : "Starta"} med kamera<small>Mobilen läser pilarna</small></button><button data-act="play">Räkna själv<small>Tryck in pilarna</small></button>`}</div>`;
  }
  const line = (x, q, i) =>
    `<span class="f${q == null ? 0 : C.P[q].f}${x.w != null && x.w === q ? " w" : ""}${q == null ? " no" : ""}"><b>${q == null ? "Väntar" : P(q)}</b><i>${x.s ? x.s[i] : ""}</i></span>`;
  const box = (x) => `<div class="cm${C.m[next] === x ? " now" : ""}">${line(x, x.a, 0)}${line(x, x.b, 1)}</div>`;
  let body;
  if (C.type === "ko") {
    const R = [...new Set(C.m.map((x) => x.r))];
    body = `<div class="tree" style="--n:${R.length}">${R.map((r) => `<div><h4>${cupRound(C, r)}</h4><section>${C.m.map((x) => (x.r !== r ? "" : x.bye ? `<div class="cm bye">${line(x, x.a, 0)}<small>Går vidare</small></div>` : box(x))).join("")}</section></div>`).join("")}</div>`;
  } else
    body = `<h3>Tabell</h3><table class="cmp wide"><tr><th></th><th>Spelade</th><th>Vunna</th><th>Leg</th></tr>${cupTable(C)
      .map(
        (t) =>
          `<tr><th><i class="dotc f${C.P[t.i].f}"></i>${esc(t.n)}</th><td>${t.m}</td><td>${t.v}</td><td>${t.d > 0 ? "+" : ""}${minus(t.d)}</td></tr>`,
      )
      .join("")}</table><h3>Matcher</h3><div class="rr">${C.m.map(box).join("")}</div>`;
  return `${top}${body}<button data-act="stop" class="${won == null ? "" : "go"}">${won == null ? "Avsluta turneringen" : "Ny turnering"}</button>`;
}
function cupPlay(camera) {
  const C = S.cup,
    i = cupNext(C),
    x = C.m[i],
    P = [C.P[x.a], C.P[x.b]],
    live = !$("play").hidden;
  S.match =
    C.now?.cup === i
      ? C.now
      : newMatch({
          game: C.game,
          out: C.out,
          names: P.map((p) => p.n),
          needL: C.needL,
          needS: 1,
          bots: P.map((p) => p.b),
          fl: cupFlights(C, x),
          cup: i,
        });
  delete C.now;
  $("cup").close();
  clean();
  save();
  if (camera) return $("cam").onclick();
  if (!live) return $("nocam").onclick();
  render();
  Caller.leg(S.match);
}
$("cupb").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset,
    k = b.closest("[data-k]:not(button)")?.dataset.k,
    D = draft;
  if (d.act === "play" || d.act === "cam") return cupPlay(d.act === "cam");
  if (d.act === "stop") {
    if (cupWinner(S.cup) == null && b.textContent !== "Säker? Tryck igen") {
      b.textContent = "Säker? Tryck igen";
      setTimeout(() => b.isConnected && (b.textContent = "Avsluta turneringen"), 3000);
      return;
    }
    draft = { type: S.cup.type, players: S.cup.P, game: S.cup.game, out: S.cup.out, needL: S.cup.needL };
    S.cup = null;
  } else if (d.act === "draw") {
    S.cup = newCup(D);
    cupSkip(S.cup);
    draft = null;
    b.closest(".page, #cup").scrollTop = 0;
  } else if (d.act === "bot") {
    S.botLv = +$("cupl").value;
    enter(botName(D.players.map((p) => p.n)), S.botLv);
  } else if (d.drop) D.players.splice(+d.drop, 1);
  else if (d.add) enter(d.add);
  else if (d.d) D.needL += +d.d;
  else if (k) D[k] = d.v;
  else return;
  save();
  openCup();
};
$("cupb").onsubmit = (e) => {
  e.preventDefault();
  const n = $("cupn").value.trim();
  if (!n || draft.players.some((p) => key(p.n) === key(n))) return;
  enter(n);
  openCup();
  $("cupn")?.focus();
};
// Stängs turneringen mellan två matcher är man tillbaka på startsidan
$("cup").addEventListener("close", () => {
  if (!$("play").hidden && S.match && calc(S.match).win >= 0) leave();
});
