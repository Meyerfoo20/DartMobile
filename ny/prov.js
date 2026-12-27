"use strict";
// Provmenyn: svep genom tunneln, välj, starta och kasta på tavlan med fingret.
const $ = (s) => document.querySelector(s);
const RAD = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const spel = ["501", "301", "701", "170"];
const LAGEN = [
  {
    namn: "Spela",
    knapp: "Starta",
    val: [
      ["Spel", spel],
      ["Legs", ["3", "5", "1"]],
      ["Avslut", ["Dubbel", "Rakt"]],
    ],
  },
  {
    namn: "Mot datorn",
    knapp: "Möt datorn",
    val: [
      ["Spel", spel],
      ["Legs", ["3", "5", "1"]],
      ["Datorns snitt", ["40", "50", "60", "30"]],
    ],
  },
  {
    namn: "Online",
    knapp: "Skapa match",
    val: [
      ["Spel", spel],
      ["Legs", ["3", "5", "1"]],
      ["Kamera", ["Båda", "Bara jag"]],
    ],
    sen: true,
  },
  {
    namn: "Träna",
    knapp: "Börja träna",
    val: [
      ["Övning", ["Dubblar", "Runt tavlan", "121"]],
      ["Varv", ["1", "2", "3"]],
    ],
    sen: true,
  },
  {
    namn: "Turnering",
    knapp: "Lotta matcher",
    val: [
      ["Spelare", ["4", "6", "8"]],
      ["Spel", spel],
      ["Legs", ["2", "3", "1"]],
    ],
    sen: true,
  },
];
const valt = LAGEN.map((l) => l.val.map(() => 0));
let lage = 0,
  M = null;

// ---- menyn ----
function visaLage(i) {
  lage = i;
  $("#val").innerHTML = LAGEN[i].val
    .map(
      ([n, v], k) =>
        `<button data-k="${k}" class="${v[valt[i][k]].length > 5 ? "smal" : ""}"><b>${v[valt[i][k]]}</b><span>${n}</span></button>`,
    )
    .join("");
  $("#kor").textContent = LAGEN[i].knapp;
  document.querySelectorAll("#prickar button").forEach((b, k) => b.setAttribute("aria-current", k === i));
}
$("#prickar").innerHTML = LAGEN.map((l, i) => `<button data-i="${i}" aria-label="${l.namn}"><i></i></button>`).join("");
$("#prickar").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) Tunnel.to(+b.dataset.i);
};
$("#val").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const k = +b.dataset.k;
  valt[lage][k] = (valt[lage][k] + 1) % LAGEN[lage].val[k][1].length;
  visaLage(lage);
};
let radT;
function saga(t, ms = 2600) {
  $("#rad").textContent = t;
  $("#rad").classList.add("fram");
  clearTimeout(radT);
  radT = setTimeout(() => $("#rad").classList.remove("fram"), ms);
}
$("#kor").onclick = () => {
  if (LAGEN[lage].sen) return saga(`${LAGEN[lage].namn} kopplas in när resten av appen byggs om`);
  borja();
};

// ---- fingret ----
const cv = $("#c");
let grepp = null;
cv.onpointerdown = (e) => {
  grepp = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp, v: 0, far: 0 };
  cv.setPointerCapture(e.pointerId);
};
cv.onpointermove = (e) => {
  if (!grepp || M) return;
  // uppåt eller åt vänster = framåt i tunneln
  const d = -(e.clientX - grepp.x + (e.clientY - grepp.y)) / 120,
    dt = Math.max(1, e.timeStamp - grepp.t);
  grepp.v = grepp.v * 0.6 + (d / dt) * 1000 * 0.4;
  grepp.far = Math.max(grepp.far, Math.hypot(e.clientX - grepp.x0, e.clientY - grepp.y0));
  Object.assign(grepp, { x: e.clientX, y: e.clientY, t: e.timeStamp });
  if (grepp.far > 8) Tunnel.drag(d);
};
cv.onpointerup = cv.onpointercancel = (e) => {
  const g = grepp;
  grepp = null;
  if (!g) return;
  if (M) {
    if (e.type === "pointerup") {
      const [x, y] = Tunnel.aim(e.clientX, e.clientY);
      if (Math.hypot(x, y) < 235) kasta(x, y);
    }
    return;
  }
  if (g.far > 8) return Tunnel.settle(e.timeStamp - g.t > 90 ? 0 : g.v * 0.16);
  const s = Tunnel.signAt(e.clientX, e.clientY);
  if (s) Tunnel.go(s);
  else if (s === 0) $("#kor").click();
};
let hjul = 0;
addEventListener("wheel", (e) => {
  if (M || e.timeStamp - hjul < 260 || Math.abs(e.deltaY) < 8) return;
  hjul = e.timeStamp;
  Tunnel.go(Math.sign(e.deltaY));
});
addEventListener("keydown", (e) => {
  if (e.key === "Escape" && M) return sluta();
  if (M) return;
  const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
  if (d) Tunnel.go(d);
});

// ---- matchen ----
const vanta = (ms) => new Promise((r) => setTimeout(r, ms));
function falt(x, y) {
  const r = Math.hypot(x, y),
    n = RAD[Math.floor((((Math.atan2(x, y) * 180) / Math.PI + 369) % 360) / 18)];
  if (r <= 6.35) return { n: 25, m: 2, ring: 6, namn: "Bull" };
  if (r <= 15.9) return { n: 25, m: 1, ring: 5, namn: "25" };
  if (r > 170) return { n: 0, m: 0, ring: 0, namn: "Miss" };
  if (r >= 162) return { n, m: 2, ring: 2, namn: "D" + n };
  if (r >= 99 && r <= 107) return { n, m: 3, ring: 3, namn: "T" + n };
  return { n, m: 1, ring: 1, namn: "" + n };
}
const mal = (n, m) => {
  if (n === 25) return m === 2 ? [0, 0] : [0, 11];
  const a = (RAD.indexOf(n) * 18 * Math.PI) / 180,
    r = m === 3 ? 103 : m === 2 ? 166 : 135;
  return [Math.sin(a) * r, Math.cos(a) * r];
};
// kortaste vägen ut
const ALLA = [];
for (const m of [3, 1, 2]) for (let n = 20; n; n--) ALLA.push([n, m]);
ALLA.push([25, 2], [25, 1]);
function vag(rest, kvar, dubbel) {
  for (const [n, m] of [...ALLA.filter((a) => a[1] === 2), ...ALLA]) if (n * m === rest && (!dubbel || m === 2)) return [[n, m]];
  if (kvar < 2) return null;
  for (let d = 2; d <= kvar; d++)
    for (const [n, m] of ALLA) {
      if (rest - n * m < (dubbel ? 2 : 1)) continue;
      const r = vag(rest - n * m, d - 1, dubbel);
      if (r && r.length < d) return [[n, m], ...r];
    }
  return null;
}
const namnPa = ([n, m]) => (n === 25 ? (m === 2 ? "Bull" : "25") : (m === 3 ? "T" : m === 2 ? "D" : "") + n);

function borja() {
  const v = LAGEN[lage].val.map(([, x], k) => x[valt[lage][k]]);
  M = {
    start: +v[0],
    dubbel: v[2] !== "Rakt",
    kvar: [+v[0], +v[0]],
    poang: [0, 0],
    pilar: [0, 0],
    vem: 0,
    kast: [],
    fore: +v[0],
    last: true,
    id: Math.random(),
  };
  $("#folk div:last-child span").textContent = lage === 1 ? "Datorn" : "Elias";
  M.snitt = lage === 1 ? +v[2] : 45;
  $("#meny").classList.add("bort");
  document.body.classList.add("spelar");
  Tunnel.clear();
  Tunnel.lift();
  Tunnel.enter();
  navigator.vibrate?.(12);
  const m = M;
  setTimeout(() => {
    if (M !== m) return;
    Tunnel.turn(0);
    Tunnel.number(M.kvar[0]);
    rita();
    $("#match").classList.remove("bort");
    $("#stang").classList.remove("bort");
    M.last = false;
    saga("Tryck på tavlan där pilen ska sitta");
  }, 1050);
}
function sluta() {
  M = null;
  $("#match").classList.add("bort");
  $("#stang").classList.add("bort");
  $("#meny").classList.remove("bort");
  $("#rad").classList.remove("fram");
  document.body.classList.remove("spelar");
  Tunnel.leave();
}
$("#stang").onclick = sluta;
function rita() {
  const rest = M.kvar[M.vem],
    kvar = 3 - M.kast.length,
    ut = kvar && rest ? vag(rest, kvar, M.dubbel) : null;
  document.querySelectorAll("#pilar div").forEach((d, i) => {
    const k = M.kast[i],
      t = ut && ut[i - M.kast.length];
    d.className = "glas" + (k ? " satt" : t ? " tips" : "");
    d.textContent = k ? k.namn : t ? namnPa(t) : "";
  });
  document.querySelectorAll("#folk div").forEach((d, i) => {
    d.classList.toggle("tur", i === M.vem);
    d.querySelector("b").textContent = M.kvar[i];
    d.querySelector("small").textContent = M.pilar[i] ? "Snitt " + ((M.poang[i] / M.pilar[i]) * 3).toFixed(1).replace(".", ",") : "Snitt 0";
  });
  $("#kast").disabled = $("#max").disabled = false;
}
async function kasta(x, y, sjalv) {
  if (!M || M.last || M.kast.length > 2 || (M.vem === 1 && !sjalv)) return;
  const m = M,
    f = falt(x, y),
    v = f.n * f.m,
    i = M.vem;
  $("#rad").classList.remove("fram");
  M.kast.push(f);
  M.pilar[i]++;
  const rest = M.kvar[i] - v,
    ute = rest === 0 && (!M.dubbel || f.m === 2),
    tjock = !ute && rest < (M.dubbel ? 2 : 1);
  M.last = true;
  Tunnel.throwAt(x, y);
  await vanta(330);
  if (M !== m) return;
  if (f.ring) Tunnel.light(f.n, f.ring);
  navigator.vibrate?.(f.m > 1 ? [14, 30, 14] : 10);
  if (tjock) {
    M.poang[i] -= M.fore - M.kvar[i];
    M.kvar[i] = M.fore;
    saga("Tjock, poängen står kvar");
  } else {
    M.kvar[i] = rest;
    M.poang[i] += v;
  }
  Tunnel.number(M.kvar[i]);
  rita();
  if (ute) {
    await vanta(700);
    if (M !== m) return;
    Tunnel.clear();
    Tunnel.say("Vinst");
    Tunnel.blast(1.6);
    saga((i ? $("#folk div:last-child span").textContent : "Neo") + " vinner legget", 3000);
    await vanta(4200);
    if (M === m) sluta();
    return;
  }
  const sum = M.kast.reduce((a, k) => a + k.n * k.m, 0);
  if (sum === 180) {
    Tunnel.blast(1.4);
    saga("180!", 2200);
    navigator.vibrate?.([40, 40, 40, 40, 120]);
  }
  if (tjock || M.kast.length > 2) {
    await vanta(sum === 180 ? 2100 : 1000);
    if (M !== m) return;
    byt();
  } else M.last = false;
}
function byt() {
  M.vem ^= 1;
  M.kast = [];
  M.fore = M.kvar[M.vem];
  M.last = false;
  Tunnel.lift();
  Tunnel.turn(M.vem);
  Tunnel.number(M.kvar[M.vem]);
  rita();
  if (M.vem === 1) dator();
}
const slump = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.6;
function sikta(sprid) {
  const ut = vag(M.kvar[M.vem], 3 - M.kast.length, M.dubbel),
    [a, b] = mal(...(ut ? ut[0] : M.kvar[M.vem] > 60 ? [20, 3] : [Math.min(20, Math.max(1, M.kvar[M.vem] - 32)), 1]));
  return [a + slump() * sprid, b + slump() * sprid];
}
async function dator() {
  const m = M;
  for (let k = 0; k < 3; k++) {
    await vanta(k ? 780 : 900);
    if (M !== m || M.vem !== 1) return;
    await kasta(...sikta(1250 / M.snitt), true);
  }
}
$("#kast").onclick = () => M && kasta(...sikta(11));
$("#max").onclick = async () => {
  if (!M || M.last || M.vem) return;
  const m = M;
  if (M.kast.length) Tunnel.lift();
  M.kast = [];
  if (M.kvar[0] < 182) {
    M.kvar[0] = M.start < 182 ? 501 : M.start;
    Tunnel.number(M.kvar[0]);
  }
  M.fore = M.kvar[0];
  for (const d of [-5, 0.5, 6]) {
    await kasta(d, 103 + d * 0.15);
    if (M !== m) return;
    await vanta(230);
  }
};

visaLage(0);
Tunnel.start(
  cv,
  LAGEN.map((l) => l.namn),
  (i) => (visaLage(i), navigator.vibrate?.(6)),
)
  .then(() => document.body.classList.add("klar"))
  .catch((e) => {
    // utan 3D: samma val som en vanlig lista
    document.body.classList.add("klar", "utan");
    $("#prickar").innerHTML = "";
    saga("Mobilen kan inte visa 3D här", 5000);
    console.error(e);
  });
if (/[?&]fps/.test(location.search)) {
  const d = document.body.appendChild(document.createElement("div"));
  d.id = "fps";
  setInterval(() => (d.textContent = Math.round(Tunnel.fps) + " bilder/s, skärpa " + Tunnel.dpr.toFixed(1)), 500);
}
