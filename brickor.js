// ===== Brickorna: ett eget märke för varje spel och för rutorna på startsidan =====
// Allt ritas på en bricka som är 64 bred med runda hörn. Inga id:n används, så samma bricka kan ligga på flera sidor.
const BR = { r: "#e4002b", b: "#1f3dff", y: "#ffcb00", g: "#00824a", p: "#ff86bf", l: "#cfd7ff", n: "#0f1b57", w: "#fff" };
const brLine = (d, c, w = 5, x = "") =>
  `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const brDot = (x, y, r, c) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r}" fill="${c}"/>`;
const brText = (t, y, s, c, x = 32, st = 66) =>
  `<text x="${x}" y="${y}" text-anchor="middle" class="${c === BR.n ? "m" : ""}" style="font:900 ${s}px Anybody;font-stretch:${st}%">${t}</text>`;
// En pil med spetsen i x, y
const brDart = (x, y, rot, s, c, c2 = c) =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">${brLine("M0 0V-30", c, 3)}<path d="M-3.6-20a2 2 0 0 1 2-2h3.2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-3.2a2 2 0 0 1-2-2ZM0-25 9-33V-46L0-39Z" fill="${c}"/><path d="M0-25-9-33V-46L0-39Z" fill="${c2}"/></g>`;
// 501, 301 och 701: vattnet visar hur lång matchen är
const brPool = (t, y, dark, c) => [
  dark,
  `<path d="M0 ${y}q8-6 16 0t16 0 16 0 16 0V49a15 15 0 0 1-15 15H15A15 15 0 0 1 0 49Z" fill="${c}"/>${brText(t, 44, 31, BR.w)}`,
];
const brTarget = (c) => brDot(29, 36, 19.5, BR.w) + brDot(29, 36, 13, c) + brDot(29, 36, 6.5, BR.w) + brDart(29, 36, 43, 0.8, BR.n);
const BRICKA = {
  501: brPool("501", 21, "#7a0018", BR.r),
  301: brPool("301", 38, "#101f8a", BR.b),
  701: brPool("701", 14, "#00452a", BR.g),
  cricket: [
    BR.y,
    `<ellipse cx="32" cy="32" rx="19.5" ry="19.5" fill="none" stroke="${BR.n}" stroke-width="6.5"/>${brLine("M24 24l16 16M40 24l-16 16", BR.n, 6.5)}`,
  ],
  clock: [
    BR.p,
    brDot(32, 32, 22.5, BR.w) +
      brLine("M32 15v2M32 47v2M15 32h2M47 32h2", BR.n, 3.6) +
      brLine("M32 32l10 6", BR.n) +
      brLine("M32 32V20", BR.r) +
      brDot(32, 32, 4, BR.n),
  ],
  shanghai: [
    BR.r,
    `<rect x="14" y="11" width="29" height="38" rx="6" fill="${BR.y}" transform="rotate(-14 29 30)"/><g transform="rotate(7 36 33)"><rect x="21" y="14" width="30" height="39" rx="6" fill="${BR.w}"/>${brText("7", 44.5, 30, BR.n, 36, 80)}</g>`,
  ],
  killer: [
    BR.l,
    `<path d="M31 54C13 42 10 33 10 27a10.800 10.800 0 0 1 21-3.700 10.800 10.800 0 0 1 21 3.700C52 33 49 42 31 54Z" fill="${BR.r}"/>${brDart(26, 42, 42, 0.86, BR.n)}`,
  ],
  halve: [BR.b, `<path d="M30 11A19 19 0 0 0 30 49Z" fill="${BR.w}"/><path d="M35 16A19 19 0 0 1 35 54Z" fill="${BR.y}"/>`],
  high: [
    BR.y,
    `<path d="M13 43L10 20l12 9L32 14l10 15 12-9-3 23Z" fill="${BR.n}" stroke="${BR.n}" stroke-width="3" stroke-linejoin="round"/>${brLine("M14 51h36", BR.n)}`,
  ],
  bob: [
    BR.g,
    `<ellipse cx="32" cy="32" rx="22" ry="22" fill="none" stroke="${BR.w}" stroke-width="7"/><ellipse cx="32" cy="32" rx="22" ry="22" fill="none" stroke="${BR.y}" stroke-width="7" stroke-dasharray="13.823"/>${brText("27", 40, 22, BR.w, 32, 74)}`,
  ],
  outs: [
    BR.p,
    `<path d="M10 52V42H22V32H34V22H46V52Z" fill="${BR.n}" stroke="${BR.n}" stroke-width="3" stroke-linejoin="round"/>${brLine("M40 21V9", BR.n, 3.5)}<path d="M41 8L55 13 41 18Z" fill="${BR.r}"/>`,
  ],
  focus: [BR.r, brTarget(BR.r)],
  dub: [
    BR.b,
    `<circle cx="32" cy="32" r="20.500" fill="none" stroke="${BR.w}" stroke-width="7"/><path d="M26.300 12.300A20.500 20.500 0 0 1 37.700 12.300" fill="none" stroke="${BR.y}" stroke-width="9"/>${brDot(32, 32, 7, BR.r)}`,
  ],
  // startsidan
  bot: [
    BR.y,
    brLine("M32 20V13", BR.n, 4) +
      brDot(32, 10.5, 4, BR.r) +
      `<path d="M7 33.500a2.500 2.500 0 0 1 5 0v8a2.500 2.500 0 0 1-5 0ZM52 33.500a2.500 2.500 0 0 1 5 0v8a2.500 2.500 0 0 1-5 0Z" fill="${BR.n}"/><rect x="13" y="20" width="38" height="33" rx="10" fill="${BR.n}"/>` +
      `<g class="blink">${brDot(24, 33, 5.6, BR.w)}${brDot(40, 33, 5.6, BR.w)}${brDot(24, 33, 2.6, BR.r)}${brDot(40, 33, 2.6, BR.r)}</g>` +
      brLine("M25 45h14", BR.w, 3.2),
  ],
  net: [
    BR.b,
    `<g transform="rotate(-8 19 38)"><rect x="10" y="23" width="18" height="31" rx="5" fill="${BR.w}"/>${brDot(19, 37, 5.2, BR.r)}</g><g transform="rotate(8 45 38)"><rect x="36" y="23" width="18" height="31" rx="5" fill="${BR.w}"/>${brDot(45, 37, 5.2, BR.r)}</g>` +
      brLine("M20 15Q32 5 44 15", BR.y, 4.4),
  ],
  train: [BR.r, brTarget(BR.r)],
  cup: [
    BR.p,
    brLine("M20 17H12.500v3a8.500 8.500 0 0 0 8.500 8.500M44 17h7.500v3a8.500 8.500 0 0 1-8.500 8.500", BR.n, 4) +
      `<path d="M19 11.500H45V26a13 13 0 0 1-26 0ZM29 37h6v8h-6Z" fill="${BR.n}"/><rect x="19" y="44" width="26" height="8.500" rx="3" fill="${BR.n}"/><path d="M32 15.500l2.300 4.700 5.200.7-3.800 3.600.9 5.100L32 27.100l-4.600 2.500.9-5.100-3.800-3.600 5.200-.7Z" fill="${BR.y}"/>`,
  ],
  karriar: [
    BR.r,
    `<path d="M14 8H50L41 30H23Z" fill="${BR.b}"/><path d="M26 8H38L36 30H28Z" fill="${BR.w}"/><ellipse cx="32" cy="41" rx="15" ry="15" fill="${BR.y}"/><path d="M32 31.500l2.900 6 6.600.8-4.900 4.500 1.300 6.500-5.900-3.200-5.900 3.200 1.300-6.500-4.900-4.500 6.600-.8Z" fill="${BR.n}"/>`,
  ],
  room: [
    BR.g,
    `<g transform="rotate(-9 25 33)"><rect x="13" y="12" width="23" height="40" rx="6" fill="${BR.w}"/>${brDot(24.5, 30, 6.5, BR.r)}</g><g transform="rotate(9 42 38)"><rect x="32" y="22" width="19" height="32" rx="5" fill="${BR.y}"/>${brLine("M38 34h7M38 41h7", BR.n, 3.4)}</g>`,
  ],
  away: [
    BR.b,
    brDot(32, 32, 21, BR.w) +
      brLine("M12 32H52M32 12Q18 32 32 52Q46 32 32 12", BR.b, 3.4) +
      brDot(19, 23, 6, BR.r) +
      brDot(45, 41, 6, BR.y),
  ],
  // konto, vänner och öppna matcher
  konto: [
    BR.y,
    brDot(32, 23, 10.5, BR.n) +
      `<path d="M12 52a20 17 0 0 1 40 0Z" fill="${BR.n}" stroke="${BR.n}" stroke-width="3" stroke-linejoin="round"/>`,
  ],
  vanner: [
    BR.y,
    `<g fill="${BR.r}">${brDot(42, 22, 8, BR.r)}<path d="M30 49a15 14 0 0 1 26-2v5H32Z"/></g>` +
      brDot(24, 26, 9.5, BR.n) +
      `<path d="M8 53a16 15 0 0 1 32 0Z" fill="${BR.n}" stroke="${BR.y}" stroke-width="3" paint-order="stroke"/>`,
  ],
  topp: [
    BR.g,
    `<path d="M9 53V36a3 3 0 0 1 3-3H23V53Z" fill="${BR.p}"/><path d="M41 53V40H52a3 3 0 0 1 3 3V53Z" fill="${BR.b}"/><path d="M23 53V27a3 3 0 0 1 3-3H38a3 3 0 0 1 3 3V53Z" fill="${BR.w}"/>${brText("1", 46, 20, BR.n, 32, 90)}<path d="M32 7l2.300 4.700 5.200.7-3.800 3.600.9 5.100L32 18.600l-4.600 2.500.9-5.100-3.800-3.600 5.200-.7Z" fill="${BR.y}"/>`,
  ],
  oppna: [BR.r, brDart(14, 51, 45, 1.02, BR.w, BR.y) + brDart(50, 51, -45, 1.02, BR.w, BR.y)],
};
// I listor: en slät bricka. På ett färgfält (stack): vit kant och en mörk bricka snett bakom, som guppar i vattnet.
function gamePic(g, stack) {
  const [c, inne] = BRICKA[g];
  return stack
    ? `<svg class="gp br stapel" viewBox="0 0 84 84" aria-hidden="true"><g class="bak"><rect x="10" y="10" width="64" height="64" rx="15" fill="${BR.n}" transform="rotate(-13 42 42)"/></g><g class="fram"><g transform="rotate(6 42 42) translate(10 10)"><rect x="-1.500" y="-1.500" width="67" height="67" rx="16.500" fill="${BR.w}"/><rect x="2" y="2" width="60" height="60" rx="13" fill="${c}"/><g transform="translate(2 2) scale(.9375)">${inne}</g></g></g></svg>`
    : `<svg class="gp br" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="15" fill="${c}"/>${inne}</svg>`;
}
