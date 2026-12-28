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

// ---------- Färgen och fälten bakom sidorna ----------
// Varje sida har sin färg (data-v, färgerna står i style.css). I matchen är det den kastandes. Bakom ligger tavlans tjugo fält.
const root = document.documentElement;
$("strål").firstElementChild.innerHTML = Array.from({ length: 10 }, (_, i) => {
  const p = (k) => `${(300 * Math.sin((k * 18 - 9) * RAD)).toFixed(1)} ${(-300 * Math.cos((k * 18 - 9) * RAD)).toFixed(1)}`;
  return `<path d="M0 0L${p(i * 2)}L${p(i * 2 + 1)}Z"/>`;
}).join("");
function scen() {
  const play = !$("play").hidden,
    v = play ? "play" : $("calib").hidden ? view : "calib",
    f = play && S.match ? fl(calc(S.match).p) : 0;
  root.dataset.v = v;
  root.classList.toggle("still", !!stream); // när kameran går rör sig inget i onödan
  root.classList.toggle("spel", play);
  root.classList.toggle("ekrar", play || v === "home");
  for (let i = 0; i < 6; i++) root.classList.toggle("sf" + i, play && f === i);
  const mid = (el) => {
      const r = el.getBoundingClientRect();
      return r.height ? r.top + r.height / 2 : innerHeight * 0.3;
    },
    y = play ? mid($("huge")) : v === "home" ? mid($("hal")) : innerHeight * 0.12;
  $("strål").style.setProperty("--y", ((y / innerHeight - 0.5) * 100).toFixed(1) + "%");
  $("strål").firstElementChild.style.transform = `rotate(${play ? f * 18 : 0}deg)`;
  // maskoten står mitt på startsidan, eller vid namnet när det är ont om plats
  const small = $("hal").clientHeight < 96;
  if (v === "home" && $("logo").parentElement !== (small ? $("head") : $("hal"))) (small ? $("head") : $("hal")).prepend($("logo"));
  tint();
}
$("logo").innerHTML = maskot();

// Loggan skrattar när man trycker på den
$("logo").onclick = () => {
  const b = $("logo");
  b.classList.remove("skratt");
  void b.offsetWidth;
  b.classList.add("skratt");
  clearTimeout(b.t);
  b.t = setTimeout(() => b.classList.remove("skratt"), 1100);
};
