// ===== Räkna per runda: skriv vad tre pilar blev, som på en vanlig dartapp =====
// En runda sparas som en enda "pil" med hela summan: {n: summa, m: 1, v: antal pilar, a: pilar mot en dubbel}. m: 0 betyder tjock.
const QUICK = [26, 41, 45, 60, 85, 100, 140, 180];
let typed = "";
// Spelas matchen med knappsatsen just nu? Bara 301, 501 och 701 utan kamera. Halva rundan i pilar skrivs klart i pilar.
const padOn = (M = S.match) => {
  const t = M?.turns.at(-1);
  return !!M && isX01(M.game) && S.input !== "dart" && !hasCam() && !(t.d.length && !t.d[0].v && !isBot(M, t.p) && !isFar(M, t.p));
};
// Skriver den andra också summor? Då finns inga pilar att visa. Mobilen minns hur var och en gjorde sist.
const sums = new Map();
function farSums(M, t) {
  const id = M.id + ":" + t.p,
    d = (t.d.length ? t : M.turns.findLast((r) => r.p === t.p && r.d.length))?.d[0];
  if (d) sums.set(id, !!d.v);
  return !!sums.get(id);
}
const dblOut = (M = S.match) => M.out === "double";

// ---------- Rita ----------
const digit = (k) => `<button data-d="${k}"${k % 2 || !k ? "" : ' class="l"'}>${k}</button>`; // vartannat fält ljust, som på tavlan
function drawPad(c) {
  const M = S.match,
    rem = c.P[c.p].rem,
    off = c.lock || c.win >= 0 || !!notMe(),
    way = !off && rem <= 170 && checkout(rem, 3, dblOut(M));
  if (off) typed = "";
  const q = (i) => {
    const v = QUICK[i];
    // när det går att gå ut blir den sista snabbknappen resten
    if (i === 7 && way) return `<button class="qk ut" data-q="${rem}" aria-label="Ut på ${rem}">${rem}<small>Ut</small></button>`;
    return `<button class="qk${(i + (i > 3)) % 2 ? " g" : ""}" data-q="${v}" ${off || judge(v, rem, dblOut(M)) === "bust" ? "disabled" : ""}>${v}</button>`;
  };
  const back = undoWay();
  $("keys").innerHTML =
    `${q(0)}${[1, 2, 3].map(digit).join("")}${q(4)}${q(1)}${[4, 5, 6].map(digit).join("")}${q(5)}${q(2)}${[7, 8, 9].map(digit).join("")}${q(6)}${q(3)}` +
    `<button class="fn l" data-a="undo" ${back ? "" : "disabled"}>${back === "edit" ? "Ändra" : "Ångra"}</button>${digit(0)}<button class="fn l" data-a="left" aria-label="Det skrivna är vad som är kvar">Kvar</button>${q(7)}`;
  for (const b of $("keys").querySelectorAll("[data-d], [data-a=left]")) b.disabled = off;
  drawBar();
}
function drawBar() {
  const M = S.match,
    c = calc(M),
    rem = c.P[c.p].rem,
    off = c.lock || c.win >= 0 || !!notMe(),
    how = typed === "" ? "" : judge(+typed, rem, dblOut(M));
  $("val").textContent = typed || (off ? "" : "Rundans poäng");
  $("val").className = typed ? how : "none";
  $("del").disabled = !typed;
  $("ok").textContent = { "": rem <= 180 && !off ? "Tjock" : "OK", ok: "OK", out: "Ut", bust: "Tjock", no: "Går inte" }[how];
  $("ok").className = "go" + (how === "bust" || (!how && rem <= 180) ? " bust" : "");
  $("ok").disabled = off || how === "no" || (!how && rem > 180);
}
// Vad Ångra gör: vanligt ångra, eller ändra den egna rundan när motståndaren online redan kastar
function undoWay() {
  const M = S.match;
  if (Net.remote) return Net.h ? "undo" : "";
  if (M.net) return lastMine() >= 0 ? "edit" : "";
  return hist.length || M.turns.some((t) => t.d.length && !isBot(M, t.p)) ? "undo" : "";
}
const lastMine = (M = S.match) => M.turns.findLastIndex((t) => t.d[0]?.v && !isFar(M, t.p));
// Raden mellan spelarna och knappsatsen: vems tur, och vägen ut
function drawSay(c, go) {
  const M = S.match,
    rem = c.P[c.p].rem;
  return `<div class="say"><span><b>${esc(M.names[c.p])}</b> ${waiting() ? "börjar" : "kastar"}</span>${
    go
      ? `<i class="way" aria-label="Väg ut: ${go.map(lab).join(", ")}">${go.map((d) => `<u>${lab(d)}</u>`).join("")}</i>`
      : rem <= 170
        ? "<small>Går inte ut nu</small>"
        : ""
  }</div>`;
}

// ---------- Skriva ----------
const shake = (el) => {
  navigator.vibrate?.([30, 40, 30]);
  el.classList.remove("shake");
  void el.offsetWidth;
  el.classList.add("shake");
};
const typeOn = (was, k) => {
  const n = was === "0" ? k : was + k;
  return n.length < 4 && +n <= 180 ? n : null;
};
function press(k) {
  const n = typeOn(typed, k);
  if (n == null) return shake($("val"));
  navigator.vibrate?.(8);
  typed = n;
  drawBar();
}
function wipe() {
  typed = typed.slice(0, -1);
  drawBar();
}
// Lägg in en runda. v: summan, null = tjock
async function sendSum(v) {
  const M = S.match,
    c = calc(M),
    rem = c.P[c.p].rem,
    at = M.turns.length;
  if (c.lock || c.win >= 0 || notMe() || $("ask").open) return;
  const D = await sumDart(v, rem, dblOut(M));
  if (!D) return D === 0 && shake($("val"));
  if (S.match !== M && !Net.remote) return; // matchen byttes medan frågan var uppe
  if (S.match.turns.length !== at || S.match.turns.at(-1).d.length) return;
  typed = "";
  navigator.vibrate?.(14);
  if (Net.remote) {
    drawBar();
    return Net.ask("summa", { n: D.n, m: D.m, v: D.v, b: D.a }); // a är redan upptaget av vad som ska göras
  }
  putSum(D);
}
function putSum(D) {
  mark();
  const x = { ...D, k: (newest = ++kid) };
  turn().d.push(x);
  after(x);
  if (calc(S.match).win < 0) next(true, false, true); // ett enda Ångra tar tillbaka både summan och bytet
}
// Från en skriven summa till det som sparas. 0 = går inte, null = frågan avbröts
async function sumDart(v, rem, dbl) {
  const how = v == null ? "bust" : judge(v, rem, dbl);
  if (how === "no") return 0;
  const q = await askDarts(rem, v ?? 0, how, dbl);
  if (!q) return null;
  return { n: how === "bust" ? v || 1 : v, m: how === "bust" ? 0 : 1, v: q.v, ...(q.a != null ? { a: q.a } : {}) };
}
$("keys").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const { d, q, a } = b.dataset;
  if (d) press(d);
  else if (q) sendSum(+q);
  else if (a === "undo") {
    typed = "";
    undoWay() === "edit" ? openSum(lastMine()) : undo();
  } else if (a === "left") {
    const c = calc(S.match),
      v = c.P[c.p].rem - +typed;
    if (!typed) {
      $("val").textContent = "Skriv vad du har kvar";
      return shake($("val"));
    }
    if (v < 0 || judge(v, v + +typed, dblOut()) === "no") return shake($("val"));
    sendSum(v);
  }
};
$("del").onclick = wipe;
$("ok").onclick = () => sendSum(typed === "" ? null : +typed);
addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const inEdit = $("sume").open && !$("ask").open;
  if (!inEdit && ($("play").hidden || document.querySelector("dialog[open]") || !padOn() || notMe())) return;
  if (/^\d$/.test(e.key)) inEdit ? editPress(e.key) : press(e.key);
  else if (e.key === "Backspace") inEdit ? editPress("del") : wipe();
  else if (e.key === "Enter" && e.target.tagName !== "BUTTON") {
    if (inEdit) $("suok").click();
    else if (typed) $("ok").click();
  } else return;
  e.preventDefault();
});
// Byt mellan att skriva summan och att trycka in pil för pil
function setInput(v) {
  S.input = v;
  typed = "";
  const t = turn();
  if (v === "sum" && t.d.length && !t.d[0].v && !notMe()) {
    if (Net.remote) t.d.forEach(() => Net.ask("angra"));
    else {
      mark();
      t.d = [];
    }
  }
  save();
  render();
}
$("todart").onclick = () => setInput("dart");
$("tosum").onclick = () => setInput("sum");

// ---------- Frågan om hur många pilar ----------
// Ställs bara när svaret inte går att räkna ut: antal pilar när leget går ut, och hur många som kastades mot en dubbel.
let answer = null;
function askDarts(rem, v, how, dbl) {
  const want = dbl && S.askDbl !== false,
    U = how === "out" ? [1, 2, 3].filter((u) => u >= fewest(rem, dbl)) : [3],
    opts = (u) => (want ? atDouble(rem, v, how, u) : [null]);
  if (U.length === 1 && opts(U[0]).length < 2) return Promise.resolve({ v: U[0], a: opts(U[0])[0] });
  let u = U.length === 1 ? U[0] : 0;
  const row = (t, L, k, now) =>
    `<h3>${t}</h3><div class="row">${L.map((x) => `<button data-${k}="${x}" aria-pressed="${x === now}">${x}</button>`).join("")}</div>`;
  const draw = () => {
    $("askt").textContent = how === "out" ? `Ut på ${v}` : how === "bust" ? "Tjock" : `${v} poäng`;
    $("askb").innerHTML =
      (U.length > 1 ? row("Hur många pilar behövdes?", U, "u", u) : "") +
      (u && opts(u).length > 1
        ? row(how === "out" ? "Hur många av dem mot en dubbel?" : "Hur många pilar kastades mot en dubbel?", opts(u), "a")
        : "");
    $("asknot").hidden = !want;
  };
  draw();
  $("ask").className = "f" + fl(S.match.turns.at(-1).p);
  $("ask").showModal();
  return new Promise((ok) => {
    answer = (x) => {
      answer = null;
      $("ask").close();
      ok(x);
    };
    $("askb").onclick = (e) => {
      const { u: nu, a } = e.target.dataset;
      if (nu) {
        u = +nu;
        opts(u).length < 2 ? answer({ v: u, a: opts(u)[0] }) : draw();
      } else if (a) answer({ v: u, a: +a });
    };
    $("asknot").onclick = () => {
      S.askDbl = false;
      save();
      if (u) return answer({ v: u });
      $("asknot").hidden = true;
    };
  });
}
$("ask").addEventListener("close", () => answer?.(null));

// ---------- Ändra en inskriven runda ----------
let sti = 0,
  stext = "";
function openSum(ti) {
  const M = S.match,
    d = M.turns[ti]?.d[0];
  if (!d?.v) return;
  sti = ti;
  stext = "";
  stopAuto();
  const n = M.turns.slice(0, ti + 1).filter((t) => t.p === M.turns[ti].p).length;
  $("sume").className = "f" + fl(M.turns[ti].p);
  $("sut").textContent = `${M.names[M.turns[ti].p]}, runda ${n}`;
  $("sukeys").innerHTML =
    [1, 2, 3, 4, 5, 6, 7, 8, 9].map(digit).join("") +
    `<button class="fn l" data-a="bust">Tjock</button>${digit(0)}<button class="fn l" data-a="del">Sudda</button>`;
  drawSum();
  if (!$("sume").open) $("sume").showModal();
}
const sumFrom = () => calc(S.match, S.match.turns.slice(0, sti + 1)).rows.at(-1)?.from ?? 0;
function drawSum() {
  const d = S.match.turns[sti].d[0],
    how = stext === "" ? "" : judge(+stext, sumFrom(), dblOut());
  $("suval").textContent = stext || lab(d);
  $("suval").className = stext ? how : "none";
  $("sus").textContent = `Hade ${sumFrom()} kvar före rundan. Står som ${lab(d).toLowerCase()}.`;
  $("suok").textContent = { "": "Spara", ok: "Spara", out: "Spara som utgång", bust: "Spara som tjock", no: "Går inte på tre pilar" }[how];
  $("suok").disabled = how === "no" || !how;
}
function editPress(k) {
  if (k === "del") stext = stext.slice(0, -1);
  else {
    const n = typeOn(stext, k);
    if (n == null) return shake($("suval"));
    stext = n;
  }
  drawSum();
}
async function saveSum(v) {
  const k = S.match.turns[sti]?.d[0]?.k,
    D = await sumDart(v, sumFrom(), dblOut());
  if (!D || S.match?.turns[sti]?.d[0]?.k !== k) return;
  $("sume").close();
  setDart(D, sti, 0);
}
$("sukeys").onclick = (e) => {
  const { d, a } = e.target.closest("button")?.dataset || {};
  if (a === "bust") saveSum(null);
  else if (d || a) editPress(d || a);
};
$("suok").onclick = () => saveSum(+stext);
$("sume").addEventListener("close", () => {
  const c = S.match && !$("play").hidden && calc(S.match);
  if (c && c.win >= 0) winner(c);
  else if (c) armAuto(c);
});
$("mask").onclick = () => {
  S.askDbl = S.askDbl === false;
  save();
  $("mask").lastElementChild.textContent = S.askDbl ? "På" : "Av";
};

// ===== Pil för pil: välj enkel, dubbel eller trippel och tryck på siffran =====
let field = 1, // gäller nästa pil, sedan tillbaka till enkel
  fieldAt = "";
const FIELDS = ["", "Enkel", "Dubbel", "Trippel"];
$("pins").innerHTML =
  `<div id="mul" role="group" aria-label="Vad träffade pilen?">${[1, 2, 3].map((m) => `<button data-x="${m}">${FIELDS[m]}</button>`).join("")}` +
  `<button data-n="25" data-m="2">Bull<small>50</small></button><button data-n="25" data-m="1">Yttre<small>25</small></button></div>` +
  `<div id="nums" role="group" aria-label="Siffror">${Array.from({ length: 20 }, (_, i) => `<button data-n="${i + 1}"><b>${i + 1}</b><small></small></button>`).join("")}</div>`;
// aim: fälten att sikta på, dim: siffror som inte ger något
function drawPins(c, aim, dim) {
  const at = S.match.turns.length + "/" + turn().d.length;
  if (at !== fieldAt) field = 1;
  fieldAt = at;
  $("pins").className = "m" + field;
  for (const b of $("mul").querySelectorAll("[data-x]")) {
    const x = +b.dataset.x;
    b.setAttribute("aria-pressed", x === field);
    b.classList.toggle("hint", x > 1 && x !== field && aim.some((d) => d.m === x && d.n !== 25));
  }
  for (const b of $("pins").querySelectorAll("[data-n]")) {
    const n = +b.dataset.n,
      m = +b.dataset.m || 0;
    b.classList.toggle(
      "lit",
      aim.some((d) => d.n === n && (!m || !d.m || d.m === m)),
    );
    b.classList.toggle("shut", dim.includes(n));
    if (m) continue;
    b.lastElementChild.textContent = field > 1 ? n * field : "";
    b.setAttribute("aria-label", `${FIELDS[field]} ${n}`);
  }
}
$("pins").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const { x, n, m } = b.dataset;
  if (x) {
    field = field === +x ? 1 : +x; // ett tryck till på samma tar tillbaka valet
    navigator.vibrate?.(6);
    return render.pins?.();
  }
  const D = { n: +n, m: +m || field };
  field = 1;
  throwAt(D);
};
