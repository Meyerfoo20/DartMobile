// ===== Figurerna: allt ritas platt, med samma färger som resten av appen =====
const ROSA = "#ff2f6e",
  BLA = "#2f55ff",
  GUL = "#ffcf1f",
  SVART = "#15161c";
// Trippelringen: 20 fält varannan färg, mellan radierna r0 och r1
function ringen(x, y, r0, r1, a = ROSA, b = BLA) {
  const p = (r, i) => `${(x + r * Math.sin((i * 18 - 9) * RAD)).toFixed(1)} ${(y - r * Math.cos((i * 18 - 9) * RAD)).toFixed(1)}`,
    half = (odd) =>
      Array.from({ length: 10 }, (_, k) => k * 2 + odd)
        .map((i) => `M${p(r0, i)}L${p(r1, i)}A${r1} ${r1} 0 0 1 ${p(r1, i + 1)}L${p(r0, i + 1)}A${r0} ${r0} 0 0 0 ${p(r0, i)}`)
        .join("");
  return `<path fill="${a}" d="${half(0)}"/><path fill="${b}" d="${half(1)}"/>`;
}
// En pil som sitter i kanten, med vingarna utåt
const hår = (a, c, d) =>
  `<g transform="translate(100 128) rotate(${a})"><path stroke="${SVART}" stroke-width="5" d="M0 -84V-108"/><path fill="${c}" d="M0 -100L-15 -112V-126L0 -120L15 -126V-112Z"/><path fill="${d}" d="M0 -100L15 -112V-126L0 -120Z"/></g>`;
const maskot = () =>
  `<svg class="maskot" viewBox="0 -6 200 226" aria-hidden="true">${hår(-34, ROSA, "#c91450")}${hår(34, GUL, "#e0a800")}${hår(0, "#fff", "#cfd3e6")}
  <circle cx="100" cy="128" r="90" fill="${SVART}"/>${ringen(100, 128, 64, 84)}<circle cx="100" cy="128" r="62" fill="#fff"/>
  <g fill="#ffa3c0"><ellipse cx="58" cy="142" rx="11" ry="7"/><ellipse cx="142" cy="142" rx="11" ry="7"/></g>
  <g class="öppna"><ellipse cx="77" cy="119" rx="10" ry="14" fill="${SVART}"/><ellipse cx="123" cy="119" rx="10" ry="14" fill="${SVART}"/><circle cx="80.500" cy="113" r="4" fill="#fff"/><circle cx="126.500" cy="113" r="4" fill="#fff"/></g>
  <path class="slutna" fill="none" stroke="${SVART}" stroke-width="6" stroke-linecap="round" d="M66 121Q77 108 88 121M112 121Q123 108 134 121"/>
  <path fill="${SVART}" d="M80 144H120Q118 170 100 170Q82 170 80 144Z"/><path fill="${ROSA}" d="M87 162Q100 150 113 162Q107 170 100 170Q93 170 87 162Z"/></svg>`;
const FIG = {
  robot: `<svg viewBox="0 0 120 120"><path stroke="#fff" stroke-width="4" d="M60 34V16"/><path fill="${ROSA}" d="M60 20L46 10V0L60 6L74 0V10Z"/><path fill="#fff" d="M6 62H18V90H6ZM102 62H114V90H102Z"/><path fill="${BLA}" d="M16 34H104V112H16Z"/><path fill="${SVART}" d="M26 46H94V86H26Z"/><g class="öga" fill="${GUL}"><path d="M38 56H50V74H38ZM70 56H82V74H70Z"/></g><path fill="#fff" d="M40 95H48V103H40ZM56 95H64V103H56ZM72 95H80V103H72Z"/></svg>`,
  mobiler: `<svg viewBox="0 0 120 120"><g transform="rotate(-8 34 64)"><path fill="${ROSA}" d="M8 14H60V114H8Z"/><path fill="#fff" d="M15 22H53V56H15Z"/><path fill="#ffa3c0" d="M15 64H25V74H15ZM29 64H39V74H29ZM43 64H53V74H43ZM15 79H25V89H15ZM29 79H39V89H29ZM43 79H53V89H43ZM15 94H39V104H15Z"/><path fill="${GUL}" d="M43 94H53V104H43Z"/><text x="34" y="47">301</text></g><g transform="rotate(8 88 60)"><path fill="${BLA}" d="M62 8H114V108H62Z"/><path fill="#fff" d="M69 16H107V50H69Z"/><path fill="#9fb2ff" d="M69 58H79V68H69ZM83 58H93V68H83ZM97 58H107V68H97ZM69 73H79V83H69ZM83 73H93V83H83ZM97 73H107V83H97ZM69 88H93V98H69Z"/><path fill="${GUL}" d="M97 88H107V98H97Z"/><text x="88" y="41">121</text></g></svg>`,
  traff: `<svg viewBox="0 0 120 120"><circle cx="66" cy="66" r="54" fill="#fff"/>${ringen(66, 66, 40, 50)}<circle cx="66" cy="66" r="36" fill="${SVART}"/><circle cx="66" cy="66" r="22" fill="#fff"/><circle cx="66" cy="66" r="10" fill="${ROSA}"/><path stroke="#9aa0b4" stroke-width="5" d="M66 66L34 34"/><path fill="${GUL}" d="M38 38L12 34L2 14L22 18L18 -2L34 12Z"/></svg>`,
  pokal: `<svg viewBox="0 0 120 120"><path fill="none" stroke="#e0a800" stroke-width="10" d="M32 22H11V34Q11 58 36 60M88 22H109V34Q109 58 84 60"/><path fill="${GUL}" d="M28 8H92V40Q92 74 60 74Q28 74 28 40Z"/><path fill="#e0a800" d="M60 8H92V40Q92 74 60 74ZM52 72H68V94H52Z"/><path fill="${SVART}" d="M32 94H88V116H32Z"/><path fill="#fff" d="M42 101H78V109H42Z"/><circle cx="60" cy="38" r="17" fill="#fff"/><circle cx="60" cy="38" r="11" fill="${ROSA}"/><circle cx="60" cy="38" r="4.500" fill="#fff"/></svg>`,
};
const figur = (n) => FIG[n].replace("<svg", `<svg class="art fig ${n}" aria-hidden="true"`);
// Spelarens pil, från sidan. Vingen har spelarens flight.
const dartPic = (f) =>
  `<svg class="dart f${f}" viewBox="0 0 420 118" aria-hidden="true"><path stroke="var(--stål, #c9cede)" stroke-width="5" d="M0 59H90"/><path fill="var(--stål, #c9cede)" d="M84 47H226V71H84Z"/><path fill="${SVART}" d="M104 47H112V71H104ZM122 47H130V71H122ZM140 47H148V71H140ZM158 47H166V71H158ZM176 47H184V71H176Z"/><path fill="var(--c)" d="M226 52H250V66H226Z"/><path fill="var(--stål, #c9cede)" d="M250 55H322V63H250Z"/>${flight(f).replace("<svg", '<svg x="302" y="0" width="118" height="118"')}</svg>`;
