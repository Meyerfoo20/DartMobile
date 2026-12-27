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
  const box = $("panels").children[c.p];
  if (calm.matches || $("play").hidden || $("panels").hidden || !box || c.win >= 0 || !Number.isFinite(c.sum)) return;
  const r = box.getBoundingClientRect(),
    d = document.createElement("div");
  d.className = `smack f${fl(c.p)}${c.bust ? " bust" : c.sum >= 100 ? " stor" : ""}`;
  d.ariaHidden = "true";
  d.textContent = c.bust ? "Tjock" : minus(c.sum);
  const size = Math.min(c.bust ? 62 : c.sum >= 100 ? 118 : 84, (r.width * 1.3) / d.textContent.length);
  d.style.cssText = `font-size:${size}px;left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px`;
  $("play").append(d);
  setTimeout(() => d.remove(), 950);
  if (c.bust)
    box.animate(
      [0, -9, 8, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 380, easing: "linear" },
    );
  else if (c.sum >= 100)
    $("panels").animate([{ transform: "scale(1.035)" }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
}

// ---------- Startsidans tavla ----------
// Pilens duns: ett kort brus och en låg ton. Aldrig när kameran är igång, och bara om något ljud är påslaget.
function thud() {
  if (stream || !(S.voice || S.crowd)) return;
  try {
    const C = Sound.ctx || (thud.c ||= new (window.AudioContext || window.webkitAudioContext)()),
      t = C.currentTime + 0.01,
      g = C.createGain(),
      o = C.createOscillator(),
      n = C.createBufferSource(),
      b = C.createBuffer(1, C.sampleRate * 0.05, C.sampleRate),
      f = C.createBiquadFilter(),
      q = C.createGain();
    if (C.state !== "running") C.resume().catch(() => {});
    b.getChannelData(0).forEach((_, i, d) => (d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3));
    n.buffer = b;
    f.type = "bandpass";
    f.frequency.value = 1500;
    q.gain.value = 0.7;
    o.frequency.setValueAtTime(170, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.1);
    g.gain.setValueAtTime(0.75, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(g).connect(C.destination);
    n.connect(f).connect(q).connect(C.destination);
    o.start(t);
    n.start(t);
    o.stop(t + 0.16);
  } catch {}
}
// Pilen sitter: fältet hoppar till, tavlan skakar och ringen blinkar
function struck(btn) {
  thud();
  navigator.vibrate?.(18);
  if (calm.matches) return;
  btn
    .querySelector(".art")
    ?.animate([{ transform: "none" }, { transform: "translateY(-14px) scale(1.12) rotate(-5deg)" }, { transform: "none" }], {
      duration: 240,
    });
  $("bd")?.classList.add("stot");
}
// Luta mobilen, så lutar tavlan med. iPhone vill fråga om lov för sensorn, så där gungar den av sig själv i stället.
let lean = 0;
function tip(x, y) {
  const b = $("bd");
  if (!b || view !== "home" || $("setup").hidden) return;
  b.classList.add("hand");
  b.style.setProperty("--rx", x.toFixed(2) + "deg");
  b.style.setProperty("--ry", y.toFixed(2) + "deg");
  clearTimeout(lean);
  lean = setTimeout(() => b.classList.remove("hand"), 2500);
}
const within = (v, m) => Math.max(-m, Math.min(m, v));
let rest = null;
addEventListener("deviceorientation", (e) => {
  if (e.beta == null || calm.matches || view !== "home") return;
  rest ||= [e.beta, e.gamma];
  // vänjer sig sakta vid hur mobilen hålls
  rest = [rest[0] + (e.beta - rest[0]) * 0.012, rest[1] + (e.gamma - rest[1]) * 0.012];
  const x = within((rest[0] - e.beta) * 0.55, 9),
    y = within((e.gamma - rest[1]) * 0.55, 9);
  if (Math.hypot(x, y) > 0.35) tip(x, y);
});
addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse" && !calm.matches)
    tip(within((0.5 - e.clientY / innerHeight) * 14, 7), within((e.clientX / innerWidth - 0.5) * 14, 7));
});
