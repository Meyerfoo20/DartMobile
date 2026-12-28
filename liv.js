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

// ---------- Rundan smäller in över spelarens fält ----------
function burst(c) {
  const box = $("huge").offsetHeight > 56 ? $("huge") : $("panels").children[c.p];
  if (calm.matches || $("play").hidden || $("panels").hidden || !box || c.win >= 0 || !Number.isFinite(c.sum)) return;
  const r = box.getBoundingClientRect(),
    d = document.createElement("div");
  d.className = `smack f${fl(c.p)}${c.bust ? " bust" : c.sum >= 100 ? " stor" : ""}`;
  d.ariaHidden = "true";
  d.textContent = c.bust ? "Tjock" : minus(c.sum);
  const size = Math.min(c.bust ? 44 : c.sum >= 100 ? 74 : 56, (r.width * 1.1) / d.textContent.length);
  d.style.cssText = `font-size:${size}px;left:${r.left + r.width / 2}px;top:${r.top + r.height * (box.id ? 0.16 : 0.5)}px`;
  $("play").append(d);
  setTimeout(() => d.remove(), 950);
  if (c.bust)
    $("panels").children[c.p].animate(
      [0, -9, 8, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 380, easing: "linear" },
    );
  else if (c.sum >= 100)
    $("panels").animate([{ transform: "scale(1.035)" }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
}

const root = document.documentElement;
// ---------- Startsidans tavla: hela fält, i temats färg ----------
{
  const p = (r, k) => `${(r * Math.sin(k * 18 * RAD)).toFixed(1)} ${(-r * Math.cos(k * 18 * RAD)).toFixed(1)}`,
    bit = (a, b, k) =>
      `M${p(a, k - 0.5)}L${p(b, k - 0.5)}A${b} ${b} 0 0 1 ${p(b, k + 0.5)}L${p(a, k + 0.5)}A${a} ${a} 0 0 0 ${p(a, k - 0.5)}`,
    all = (a, b, odd) => ORDER.map((_, i) => (i % 2 === odd ? bit(a, b, i) : "")).join("");
  $("hal").innerHTML =
    `<svg viewBox="-114 -114 228 228" aria-hidden="true"><circle class="kn" r="112"/><path class="mo" d="${all(10, 88, 0)}"/><path class="lj" d="${all(10, 88, 1)}"/><path class="ac" d="${all(52, 58, 1)}${all(88, 94, 1)}"/><path class="ro" d="${all(52, 58, 0)}${all(88, 94, 0)}"/><circle class="ac" r="10"/><circle class="ro" r="4.500"/>${ORDER.map((n, i) => `<text x="${(103 * Math.sin(i * 18 * RAD)).toFixed(1)}" y="${(3 - 103 * Math.cos(i * 18 * RAD)).toFixed(1)}">${n}</text>`).join("")}</svg>`;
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
