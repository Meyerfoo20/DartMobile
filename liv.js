// ===== Liv: rörelser, ljus och små ljud =====
// Allt här är utsmyckning. Har mobilen inställningen Minska rörelse på står det stilla, och siffrorna byts direkt.
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// Sidorna öppnar sig som en cirkel från fingret
addEventListener(
  "pointerdown",
  (e) => {
    document.documentElement.style.setProperty("--x", e.clientX + "px");
    document.documentElement.style.setProperty("--y", e.clientY + "px");
  },
  true,
);

// ---------- Poängen räknar ner ----------
// Texten byts bild för bild till det nya värdet. fit() får den bredaste texten, så att siffran inte hoppar i storlek.
const rolls = new Map();
function roll(el, to, done) {
  const old = rolls.get(el),
    from = +(old ? old.now : el.textContent);
  to = String(to);
  if (old?.to === to) return;
  if (old) cancelAnimationFrame(old.id);
  rolls.delete(el);
  if (
    calm.matches ||
    document.hidden ||
    !el.offsetParent ||
    el.textContent === "" ||
    !Number.isFinite(from) ||
    !Number.isFinite(+to) ||
    from === +to
  ) {
    el.textContent = to;
    return;
  }
  const r = { to, now: from, wide: String(Math.max(from, +to)), t: performance.now(), ms: Math.min(750, 260 + Math.abs(to - from) * 4) },
    step = (t) => {
      const k = Math.min(1, Math.max(0, (t - r.t) / r.ms)),
        e = 1 - (1 - k) ** 3;
      r.now = Math.round(from + (to - from) * e);
      el.textContent = r.now;
      if (k < 1) return (r.id = requestAnimationFrame(step));
      rolls.delete(el);
      done();
    };
  rolls.set(el, r);
  r.id = requestAnimationFrame(step);
}
const wideOf = (el) => rolls.get(el)?.wide;

// ---------- Vattnet i spelarnas rutor ----------
// Full ruta vid start, tom när man går ut. Ytan gungar till när nivån ändras.
const VAG = `<svg viewBox="0 0 800 20" preserveAspectRatio="none"><path d="M0 10${"q50-12 100 0t100 0".repeat(4)}V20H0Z"/></svg>`;
const level = (part) => `translateY(${((1 - (part > 0 ? 0.06 + 0.86 * Math.min(1, part) : 0)) * 100).toFixed(1)}%)`;
// Samma vatten på de andra sidorna. Ligger underst i ett fält med klassen pool. Utan nivå börjar det tomt.
const pool = (part = 0) =>
  `<div class="vatten" aria-hidden="true"><div class="niva" style="transform:${level(part)}">${VAG}${VAG}</div></div>`;
function water(e, part) {
  const box = e.querySelector(".niva"),
    to = level(part);
  if (box.dataset.to === to) return;
  box.dataset.to = to;
  box.style.transform = to;
  e.classList.add("skvalp");
  clearTimeout(e.t);
  e.t = setTimeout(() => e.classList.remove("skvalp"), 2600);
}

// ---------- Rundan smäller in över spelarens fält ----------
function burst(c) {
  const box = $("panels").children[S.match?.lag ? c.p % 2 : c.p];
  if (calm.matches || $("play").hidden || $("panels").hidden || !box || c.win >= 0 || !Number.isFinite(c.sum)) return;
  const r = box.getBoundingClientRect(),
    d = document.createElement("div");
  d.className = `smack f${fl(c.p)}${c.bust ? " bust" : c.sum >= 100 ? " stor" : ""}`;
  d.ariaHidden = "true";
  d.textContent = c.bust ? "Tjock" : minus(c.sum);
  const size = Math.min(c.bust ? 36 : c.sum >= 100 ? 48 : 40, r.height * 0.24, (r.width * 0.9) / d.textContent.length);
  // över statistiken, så att poängen syns när vattnet sjunker
  d.style.cssText = `font-size:${size}px;left:${r.left + r.width / 2}px;top:${r.top + r.height * 0.8}px`;
  $("play").append(d);
  setTimeout(() => d.remove(), 950);
  if (c.bust)
    $("panels").children[S.match?.lag ? c.p % 2 : c.p].animate(
      [0, -9, 8, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 380, easing: "linear" },
    );
  else if (c.sum >= 100)
    $("panels").animate([{ transform: "scale(1.035)" }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
}

// Loggan skrattar när man trycker på den
$("logo").onclick = () => {
  const b = $("logo");
  b.classList.remove("skratt");
  void b.offsetWidth;
  b.classList.add("skratt");
  clearTimeout(b.t);
  b.t = setTimeout(() => b.classList.remove("skratt"), 1100);
};
