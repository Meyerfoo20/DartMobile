// ===== Flights, tavlan att trycka på och text som fyller bredden =====

// ---------- Flights: varje spelares färg och mönster (färgerna står i style.css) ----------
const FLIGHTS = ["Röd", "Blå", "Gul", "Grön", "Rosa", "Vit"];
const PATTERN = [
  '<path d="M6 0L36 50L6 100H34L64 50L34 0ZM60 0L90 50L60 100H88L118 50L88 0Z"/>',
  [...Array(8)].map((_, i) => `<path d="M${i * 26 - 60} 100L${i * 26 - 10} 0h13L${i * 26 - 47} 100Z"/>`).join(""),
  [...Array(16)].map((_, i) => ((i + (i >> 2)) % 2 ? "" : `<path d="M${(i % 4) * 25} ${(i >> 2) * 25}h25v25h-25Z"/>`)).join(""),
  '<path d="M0 12h100v14H0ZM0 40h100v20H0ZM0 74h100v14H0Z"/>',
  [...Array(20)]
    .map((_, i) => `<circle cx="${(i % 5) * 22 + ((i / 5) & 1) * 11 + 4}" cy="${Math.floor(i / 5) * 25 + 12}" r="7.5"/>`)
    .join(""),
  '<path d="M0 0H52V50H0ZM52 50H100V100H52Z"/>',
];
let flightNo = 0;
// En flight sedd från sidan, med mönstret inuti
function flight(k, cls = "") {
  const id = "fl" + ++flightNo;
  return `<svg class="flight f${k} ${cls}" viewBox="0 0 100 100" aria-hidden="true"><clipPath id="${id}"><path d="M0 50L30 9Q33 5 38 4.600L84 1Q90 .6 92 5L98 19Q99 22 97 25L89 50L97 75Q99 78 98 81L92 95Q90 99.400 84 99L38 95.400Q33 95 30 91Z"/></clipPath><g clip-path="url(#${id})"><path class="fa" d="M0 0H100V100H0Z"/><g class="fc">${PATTERN[k]}</g></g><path class="fs" d="M-46 50H90"/></svg>`;
}

// ---------- Tavlan ----------
// Ringarna ritas mycket bredare än på en riktig tavla, så att varje fält går att träffa med ett finger
const REAL = [0, 6.35, 15.9, 99, 107, 162, 170, 400],
  DRAWN = [0, 11, 23, 41, 61, 81, 100, 125],
  RAD = Math.PI / 180;
const polar = (r, a) => `${(r * Math.sin(a * RAD)).toFixed(2)} ${(-r * Math.cos(a * RAD)).toFixed(2)}`;
const wedge = (r0, r1, i) => {
  const a = i * 18 - 9,
    b = i * 18 + 9;
  return `M${polar(r0, a)}L${polar(r1, a)}A${r1} ${r1} 0 0 1 ${polar(r1, b)}L${polar(r0, b)}A${r0} ${r0} 0 0 0 ${polar(r0, a)}Z`;
};
const spoken = (n, m) => (n === 25 ? (m === 2 ? "Bull, 50" : "25") : (m === 3 ? "Trippel " : m === 2 ? "Dubbel " : "") + n);
// Tavlan som knappsats. tab: går att nå med tangentbord
function boardPad(tab) {
  let s = '<circle r="101.500" class="rim"/>';
  const seg = (d, n, m, c) =>
    `<path d="${d}" class="${c}" data-n="${n}" data-m="${m}" role="button" aria-label="${spoken(n, m)}"${tab ? ' tabindex="0"' : ""}/>`;
  ORDER.forEach((n, i) => {
    const e = i % 2 ? "o" : "e";
    s += `<g data-w="${n}">${seg(wedge(23, 41, i) + wedge(61, 81, i), n, 1, "s " + e)}${seg(wedge(41, 61, i), n, 3, "r " + e)}${seg(wedge(81, 100, i), n, 2, "r " + e)}<text x="${(71 * Math.sin(i * 18 * RAD)).toFixed(2)}" y="${(5 - 71 * Math.cos(i * 18 * RAD)).toFixed(2)}">${n}</text></g>`;
  });
  const ring = "M0-23A23 23 0 1 1 0 23A23 23 0 1 1 0-23ZM0-11A11 11 0 1 0 0 11A11 11 0 1 0 0-11Z";
  s += `<g data-w="25">${seg(ring, 25, 1, "r o")}${seg("M0-11A11 11 0 1 1 0 11A11 11 0 1 1 0-11Z", 25, 2, "r e")}</g>`;
  return s + '<g class="hits"></g>';
}
// Från en riktig träff (1 = dubbelringens ytterkant) till samma ställe på den ritade tavlan
function toDrawn(x, y) {
  const r = Math.hypot(x, y) * 170 || 0.01;
  let k = 1;
  while (k < REAL.length - 1 && r > REAL[k]) k++;
  const q = DRAWN[k - 1] + ((Math.min(r, 400) - REAL[k - 1]) / (REAL[k] - REAL[k - 1])) * (DRAWN[k] - DRAWN[k - 1]),
    R = Math.min(q, 104);
  return [(x * 170 * R) / r, (y * 170 * R) / r];
}
// Var pilen ritas: där kameran såg den, annars mitt i fältet
function hitAt(d, i = 0) {
  if (d.c && same(scoreAt(d.c[0], d.c[1]), d)) return toDrawn(d.c[0], d.c[1]);
  if (!d.m) return null;
  if (d.n === 25) return d.m === 2 ? [0, 0] : [0, -17];
  const a = ORDER.indexOf(d.n) * 18 * RAD,
    r = d.m === 3 ? 50 : d.m === 2 ? 90.5 : 66,
    b = a + (i - 1) * 0.1; // flera i samma fält hamnar bredvid varandra
  return [r * Math.sin(b), -r * Math.cos(b)];
}
// Tänd fälten att sikta på och rita kastade pilar
function paintBoard(svg, { aim = [], shut = [], darts = [], fresh } = {}) {
  for (const p of svg.querySelectorAll("[data-m]"))
    p.classList.toggle(
      "lit",
      aim.some((d) => (d.n ? d.n === +p.dataset.n : d.m) && (d.m ? d.m === +p.dataset.m : true)),
    );
  for (const g of svg.querySelectorAll("[data-w]")) {
    g.classList.toggle("shut", shut.includes(+g.dataset.w));
    g.classList.toggle("on", !!g.querySelector(".s.lit"));
  }
  svg.querySelector(".hits").innerHTML = darts
    .map((d, i) => {
      const p = d && hitAt(d, i);
      return p
        ? `<g transform="translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})">${d.k === fresh ? '<circle class="ping" r="8"/>' : ""}<circle class="dot" r="7.500"/><text y="3.600">${i + 1}</text></g>`
        : "";
    })
    .join("");
}
// Riktiga proportioner, för träffbilden i statistiken
function boardArt() {
  const P = { b: "", s: "", r: "", g: "" };
  for (let i = 0; i < 20; i++) {
    const e = i % 2 === 0;
    P[e ? "b" : "s"] += wedge(16, 170, i);
    P[e ? "r" : "g"] += wedge(99, 107, i) + wedge(162, 170, i);
  }
  return `<g class="bd"><path d="${P.b}" fill="#101010"/><path d="${P.s}" fill="#2a2a2a"/><path d="${P.r}${P.g}" fill="#484848"/><circle r="16" fill="#484848" class="nb"/><circle r="6.5" fill="#101010" class="nb"/></g>`;
}

// ---------- Text som fyller bredden ----------
// Typsnittet Anybody går att dra ut från 50 till 150 procents bredd. Få siffror blir breda, många blir smala.
const meter = document.createElement("span"),
  widths = new Map();
meter.style.cssText =
  "position:absolute;visibility:hidden;white-space:pre;left:-9999px;top:0;font:900 100px/1 Anybody,Impact,sans-serif;letter-spacing:-0.015em";
document.body.append(meter);
function widthOf(t) {
  if (!widths.has(t)) {
    meter.textContent = t;
    widths.set(
      t,
      [50, 100, 150].map((s) => {
        meter.style.fontStretch = s + "%";
        return meter.getBoundingClientRect().width / 100;
      }),
    );
    if (widths.size > 900) widths.delete(widths.keys().next().value);
  }
  return widths.get(t);
}
// Fyll W x H bildpunkter. H är versalhöjden.
function fit(el, W, H, max = 150, min = 58, text = el.textContent) {
  const [a, b, c] = widthOf(text || " ");
  const low = a + ((b - a) * (min - 50)) / 50; // smalare än så blir svårt att läsa: minska storleken i stället
  let fs = H / 0.7,
    s;
  if (low * fs > W) {
    fs = W / low;
    s = min;
  } else if (b * fs > W) s = 50 + (50 * (W / fs - a)) / (b - a || 1);
  else s = 100 + (50 * (W / fs - b)) / (c - b || 1);
  el.style.fontSize = Math.max(10, fs).toFixed(1) + "px";
  el.style.fontStretch = Math.max(min, Math.min(max, s)).toFixed(1) + "%";
}
