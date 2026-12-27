"use strict";
// Provsidan: allt man kan göra syns direkt, tunneln tar en dit.
const $ = (s) => document.querySelector(s);
const alla = (s) => [...document.querySelectorAll(s)];
const RAD = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const SPEL = ["Spel", ["501", "301", "701", "170"]],
  LEGS = ["Först till", ["1 leg", "2 legs", "3 legs", "5 legs"]];
const LAGEN = [
  { namn: "Spela", knapp: "Starta match", val: [SPEL, LEGS, ["Sista pilen", ["Dubbel", "Valfri"]]], nu: [0, 1, 0] },
  { namn: "Mot datorn", knapp: "Starta match", val: [["Datorns snitt", ["30", "40", "50", "60", "80"]], SPEL, LEGS], nu: [1, 0, 1] },
  {
    namn: "Online",
    knapp: "Fortsätt",
    lista: true,
    val: [
      [
        "Hur vill ni spela?",
        [
          ["Skapa match", "Du får en kod att skicka till din motståndare"],
          ["Gå med i match", "Skriv in koden du har fått"],
          ["Samma rum", "En mobil vid tavlan, den andra rättar poängen"],
        ],
      ],
    ],
    nu: [0],
    sen: true,
  },
  {
    namn: "Träna",
    knapp: "Börja träna",
    lista: true,
    val: [
      [
        "Välj övning",
        [
          ["Bob's 27", "Dubblar, från D1 till bull"],
          ["Runt klockan", "Träffa 1 till 20 i ordning"],
          ["Skarpskytt", "Ett fält i taget"],
          ["Utgångstrappan", "Stäng allt högre poäng"],
          ["Flest poäng", "Så mycket du kan på tio rundor"],
        ],
      ],
    ],
    nu: [0],
    sen: true,
  },
  { namn: "Turnering", knapp: "Lotta matcherna", val: [["Spelare", ["3", "4", "5", "6", "8"]], SPEL, LEGS], nu: [1, 0, 0], sen: true },
];
let vy = "hem",
  lage = 0,
  M = null;

// ---- sidorna ----
// platsen på sidan, oberoende av att vyn just glider in
const ruta = (s) => {
  const e = $(s);
  return { top: e.offsetTop, height: e.offsetHeight, bottom: e.offsetTop + e.offsetHeight };
};
// 3D-scenen läggs i de tomma ytor som sidan lämnar åt den
function scen(tid) {
  if (vy === "hem") {
    const h = ruta("#halhem"),
      r = Math.min(h.height * 0.42, 105);
    Tunnel.scene({ cy: h.top + h.height * 0.46, z: 8.6, r, tall: 0.86, k: 0.8, orb: 1 }, tid);
    Tunnel.say(null);
  } else if (vy === "stall") {
    const h = ruta("#halstall"),
      cy = h.top + h.height * 0.48;
    Tunnel.scene({ cy, z: 24, r: 0, tall: 0.7, k: 0.42 }, tid);
    Tunnel.say(LAGEN[lage].namn, innerWidth / 2, cy, Math.min(innerWidth - 56, 390), Math.min(58, h.height * 0.5));
  } else {
    const h = ruta("#haltavla"),
      n = ruta("#haltal"),
      r = Math.min(h.height / 2 - 4, (Math.min(innerWidth, 470) - 40) / 2);
    Tunnel.scene(
      {
        cy: h.top + h.height / 2,
        z: 6,
        r,
        base: n.bottom - n.height * 0.14,
        numH: n.height * 0.78,
        numW: Math.min(innerWidth, 470) - 70,
        wide: 1.75,
        tall: 1.6,
        k: 0.6,
      },
      tid,
    );
  }
}
function visa(till, bakat) {
  const fran = vy;
  if (fran === till) return;
  vy = till;
  document.body.dataset.vy = till;
  $("#rad").classList.remove("fram");
  Tunnel.go(
    till === "match" ? 9 : bakat ? (fran === "match" ? -7 : -3) : 3,
    till === "hem" ? 0 : lage,
    till === "match" || fran === "match" ? 1.2 : 0.75,
  );
  scen(till === "match" || fran === "match" ? 1.1 : 0.7);
  navigator.vibrate?.(8);
  if (!bakat) history.pushState({ vy: till }, "");
}
addEventListener("popstate", () => {
  if (vy === "hem") return;
  if (vy === "match") slapp();
  visa("hem", true);
});
alla(".bak").forEach((b) => (b.onclick = () => history.back()));
addEventListener("keydown", (e) => e.key === "Escape" && vy !== "hem" && history.back());
addEventListener("resize", () => scen(0));

let radT;
function saga(t, ms = 2600) {
  $("#rad").textContent = t;
  $("#rad").classList.add("fram");
  clearTimeout(radT);
  radT = setTimeout(() => $("#rad").classList.remove("fram"), ms);
}
const sen = (n) => saga(`${n} kopplas in när resten av appen byggs om`);
const svar = (l, fraga) => {
  const k = l.val.findIndex((v) => v[0] === fraga);
  return k < 0 ? null : l.val[k][1][l.nu[k]];
};
function hem() {
  const l = LAGEN[0];
  $("#snabbtext").textContent = `Neo mot Elias\n${svar(l, "Spel")}, först till ${svar(l, "Först till")}`;
}
function stall(i) {
  lage = i;
  fragor();
  visa("stall");
}
function fragor() {
  const l = LAGEN[lage];
  $("#rubrik").textContent = l.namn;
  $("#kor").textContent = l.knapp;
  $("#fragor").innerHTML = l.val
    .map(
      ([q, v], k) =>
        `<fieldset><legend>${q}</legend><div class="${l.lista ? "lista" : "rad"}">${v
          .map(
            (x, n) =>
              `<button data-k="${k}" data-n="${n}" aria-pressed="${l.nu[k] === n}">${l.lista ? `<b>${x[0]}</b><span>${x[1]}</span>` : q === "Först till" ? x.split(" ")[0] : x}</button>`,
          )
          .join("")}</div></fieldset>`,
    )
    .join("");
  alla("#fragor legend").forEach((g) => g.textContent === "Först till" && (g.textContent = "Först till antal legs"));
}
$("#fragor").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  LAGEN[lage].nu[+b.dataset.k] = +b.dataset.n;
  alla(`#fragor [data-k="${b.dataset.k}"]`).forEach((x) => x.setAttribute("aria-pressed", x === b));
  hem();
};
$("#val").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) stall(+b.dataset.l);
};
$("#andra").onclick = () => stall(0);
$("#start").onclick = () => ((lage = 0), borja());
$("#kor").onclick = () => (LAGEN[lage].sen ? sen(LAGEN[lage].namn) : borja());
$("#nav").onclick = (e) => {
  const b = e.target.closest("[data-sen]");
  if (b) sen(b.dataset.sen);
};

// fingret på tavlan
$("#c").onpointerup = (e) => {
  if (!M) return;
  const [x, y] = Tunnel.aim(e.clientX, e.clientY);
  if (Math.hypot(x, y) < 235) kasta(x, y);
};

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

// Med dubbel ut går det inte att stänga om ingen väg finns; då visas inget förslag
const ut = () =>
  M.last && !M.kast.length ? null : M.kvar[M.vem] && M.kast.length < 3 ? vag(M.kvar[M.vem], 3 - M.kast.length, M.dubbel) : null;

function borja() {
  const l = LAGEN[lage],
    start = +svar(l, "Spel");
  M = {
    start,
    dubbel: svar(l, "Sista pilen") !== "Valfri",
    till: parseInt(svar(l, "Först till")),
    namn: ["Neo", lage === 1 ? "Datorn" : "Elias"],
    snitt: lage === 1 ? +svar(l, "Datorns snitt") : 45,
    kvar: [start, start],
    legs: [0, 0],
    poang: [0, 0],
    pilar: [0, 0],
    borjar: 0,
    vem: 0,
    kast: [],
    fore: start,
    last: true,
    minne: [],
  };
  Tunnel.clear();
  Tunnel.lift();
  Tunnel.say(null);
  rita();
  // vyn måste ligga på plats innan 3D-delarna kan mätas in i den
  visa("match");
  const m = M;
  setTimeout(() => {
    if (M !== m) return;
    Tunnel.turn(0);
    Tunnel.number(start);
    M.last = false;
    rita();
    saga("Tryck på tavlan där pilen ska sitta");
  }, 950);
}
function slapp() {
  M = null;
  Tunnel.lift();
  Tunnel.clear();
  Tunnel.say(null);
  Tunnel.turn(null);
}
function rita() {
  const u = M.last && !M.kast.length ? null : ut(),
    sum = M.kast.reduce((a, k) => a + k.n * k.m, 0);
  $("#lage").textContent = M.till > 1 ? `Leg ${M.legs[0] + M.legs[1] + 1}, först till ${M.till}` : `${M.start}`;
  $("#folk").innerHTML = M.namn
    .map((n, i) => {
      const s = M.pilar[i] ? ((M.poang[i] / M.pilar[i]) * 3).toFixed(1).replace(".", ",") : "0";
      return `<div class="sp${i === M.vem ? " tur" : ""}"><strong>${n}</strong><span class="legs">${M.till > 1 ? Array.from({ length: M.till }, (_, k) => `<i class="${k < M.legs[i] ? "v" : ""}"></i>`).join("") : ""}</span><b>${M.kvar[i]}</b><em>Snitt ${s}</em></div>`;
    })
    .join("");
  $("#kvar").textContent = `${M.namn[M.vem]} har ${M.kvar[M.vem]} kvar`;
  $("#rtext").textContent = u ? "Så går det att gå ut" : `${M.namn[M.vem]} kastar`;
  $("#rsum").textContent = M.kast.length ? sum : "";
  alla("#pilar i").forEach((d, i) => {
    const k = M.kast[i],
      t = u && u[i - M.kast.length];
    d.className = k ? "satt" : t ? "tips" : "";
    d.textContent = k ? k.namn : t ? namnPa(t) : "";
  });
  const min = M.vem === 0 && !M.last;
  $("#kast").disabled = $("#max").disabled = !min;
  $("#ang").disabled = !min || !M.minne.length;
}
const kopia = () => JSON.stringify([M.kvar, M.legs, M.poang, M.pilar, M.borjar, M.vem, M.kast, M.fore]);
$("#ang").onclick = () => {
  if (!M || M.last || M.vem || !M.minne.length) return;
  [M.kvar, M.legs, M.poang, M.pilar, M.borjar, M.vem, M.kast, M.fore] = JSON.parse(M.minne.pop());
  Tunnel.lift();
  M.kast.forEach((k) => Tunnel.throwAt(k.x, k.y));
  Tunnel.number(M.kvar[M.vem]);
  rita();
};
async function kasta(x, y, sjalv) {
  if (!M || M.last || M.kast.length > 2 || (M.vem === 1 && !sjalv)) return;
  const m = M,
    f = { ...falt(x, y), x, y },
    v = f.n * f.m,
    i = M.vem;
  $("#rad").classList.remove("fram");
  if (!i) M.minne.push(kopia());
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
  if (ute) return vinst(m, i);
  const sum = M.kast.reduce((a, k) => a + k.n * k.m, 0),
    klar = tjock || M.kast.length > 2;
  if (sum === 180) {
    Tunnel.blast(1.4);
    saga("180!", 2200);
    navigator.vibrate?.([40, 40, 40, 40, 120]);
  }
  if (!klar) M.last = false;
  rita();
  if (!klar) return;
  await vanta(sum === 180 ? 2100 : 1100);
  if (M !== m) return;
  M.fore = M.kvar[i];
  byt(i ^ 1);
}
async function vinst(m, i) {
  M.legs[i]++;
  const slut = M.legs[i] >= M.till;
  rita();
  Tunnel.blast(1.6);
  saga(slut ? `${M.namn[i]} vinner matchen` : `${M.namn[i]} vinner legget`, 3000);
  await vanta(700);
  if (M !== m) return;
  if (slut) {
    const n = ruta("#haltal");
    Tunnel.clear();
    Tunnel.say("Vinst", innerWidth / 2, n.top + n.height * 0.45, Math.min(innerWidth, 470) - 60, n.height * 0.7);
  }
  await vanta(slut ? 3600 : 1800);
  if (M !== m) return;
  if (slut) return history.back();
  M.kvar = [M.start, M.start];
  M.minne = [];
  M.borjar ^= 1;
  byt(M.borjar);
}
function byt(vem) {
  M.vem = vem;
  M.kast = [];
  M.fore = M.kvar[vem];
  M.last = false;
  Tunnel.lift();
  Tunnel.turn(vem);
  Tunnel.number(M.kvar[vem]);
  rita();
  if (vem === 1) dator();
}
const slump = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.6;
function sikta(sprid) {
  const kvar = M.kvar[M.vem],
    u = vag(kvar, 3 - M.kast.length, M.dubbel),
    [a, b] = mal(...(u ? u[0] : kvar > 60 ? [20, 3] : [Math.min(20, Math.max(1, kvar - 32)), 1]));
  return [a + slump() * sprid, b + slump() * sprid];
}
async function dator() {
  const m = M;
  for (let k = 0; k < 3; k++) {
    await vanta(k ? 700 : 900);
    if (M !== m || M.vem !== 1 || M.last) return;
    await kasta(...sikta(1250 / M.snitt), true);
  }
}
$("#kast").onclick = () => M && kasta(...sikta(11));
$("#max").onclick = async () => {
  if (!M || M.last || M.vem) return;
  const m = M;
  if (M.kast.length) Tunnel.lift();
  M.kast = [];
  if (M.kvar[0] < 182) Tunnel.number((M.kvar[0] = Math.max(M.start, 301)));
  M.fore = M.kvar[0];
  for (const d of [-5, 0.5, 6]) {
    await kasta(d, 103 + d * 0.15);
    if (M !== m) return;
    await vanta(230);
  }
};

hem();
history.replaceState({ vy: "hem" }, "");
Tunnel.start($("#c"))
  .then(() => (scen(0), document.body.classList.add("klar")))
  .catch((e) => {
    document.body.classList.add("klar", "utan");
    saga("Mobilen kan inte visa 3D här", 5000);
    console.error(e);
  });
if (/[?&]fps/.test(location.search)) {
  const d = document.body.appendChild(document.createElement("div"));
  d.id = "fps";
  setInterval(() => (d.textContent = Math.round(Tunnel.fps) + " bilder/s, skärpa " + Tunnel.dpr.toFixed(1)), 500);
}
