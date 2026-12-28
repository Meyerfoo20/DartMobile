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
  if (c.sum >= 100 && D3.on) Tunnel.blast(0.6);
  if (c.bust)
    $("panels").children[c.p].animate(
      [0, -9, 8, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 380, easing: "linear" },
    );
  else if (c.sum >= 100)
    $("panels").animate([{ transform: "scale(1.035)" }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
}

// ---------- Tunneln bakom sidorna ----------
// Sidan lämnar tomma ytor (#hal, rubrikerna och #huge) och 3D-delarna läggs där. Utan 3D, eller när en iPhone filmar,
// ligger en bild av tunneln bakom i stället och siffran skrivs som vanlig text (klassen flat).
const HUE = { home: 0, lobby: 0, games: 0, paused: 0, stats: 1, online: 2, room: 2, train: 3, cup: 4 };
const D3 = { on: false, place: "", key: "" };
const root = document.documentElement;
function scen(jump) {
  const cam = !!stream,
    off = !D3.on || (IOS && cam),
    play = !$("play").hidden;
  root.classList.toggle("flat", off);
  root.classList.remove("tal", "ord");
  if (!D3.on) return;
  Tunnel.off(off);
  if (off) return (D3.place = D3.key = "");
  if (!$("calib").hidden) return Tunnel.rest(true);
  Tunnel.rest(false);
  const place = play ? "play" : view,
    was = D3.place,
    W = innerWidth;
  let q, say;
  if (play) {
    const h = $("huge").getBoundingClientRect(),
      t = $("huge").textContent,
      ok = h.height > 56 && /^\d{1,3}$/.test(t);
    root.classList.toggle("tal", ok);
    q = { cx: h.left + h.width / 2, cy: h.top + h.height * 0.4, wide: 1.1, tall: 0.85, k: 0.5, still: cam, lit: cam ? 0.55 : 0.28 };
    if (h.height < 20) q.cy = innerHeight * 0.3; // cricket: tunneln syns bara runt tabellen
    if (ok) Object.assign(q, { base: h.bottom - h.height * 0.13, numH: h.height * 0.72, numW: Math.min(h.width, 640) - 20 });
    Tunnel.turn(fl(calc(S.match).p));
    if (ok) Tunnel.number(t);
    else Tunnel.clear();
  } else if (view === "home") {
    const h = $("hal").getBoundingClientRect(),
      r = Math.min(h.height * 0.41, W * 0.32, 150);
    q = { cy: h.top + h.height * 0.5, z: innerHeight < W * 2.05 ? 5.4 : 8.6, r: h.height < 70 ? 0 : r, tall: 0.86, k: 0.8, orb: 1 };
  } else {
    const p = $(PAGES[view][0]),
      big = p.querySelector("[data-big]"),
      h = (big?.closest(".ph") || $("gblock")).getBoundingClientRect(),
      cy = h.top + p.scrollTop + h.height * 0.5;
    q = { cy, tall: 0.62, k: 0.45 };
    if (big && Tunnel.has(big.textContent)) {
      root.classList.add("ord");
      say = [big.textContent, W / 2, cy, Math.min(W, 520) - 116, 50];
    }
    Tunnel.scroll(p.scrollTop);
  }
  if (play || view === "home") Tunnel.scroll(0);
  if (!play) Tunnel.page(HUE[view] ?? 0);
  if (place !== was) {
    if (was === "play") Tunnel.clear();
    if (was === "home") setTimeout(Tunnel.lift, 450); // pilen som startade matchen är kvar i tavlan man åkte ifrån
    const deep = play || was === "play";
    if (was && !jump) Tunnel.go(play ? 8 : was === "play" ? -6 : view === "home" ? -3 : 3, deep ? 1.1 : 0.75);
  }
  const key = JSON.stringify([q, say, place]);
  if (key !== D3.key) {
    Tunnel.scene(q, jump || !was ? 0 : place === was ? 0.35 : play || was === "play" ? 1 : 0.65);
    say ? Tunnel.say(...say) : Tunnel.say(null);
  }
  D3.key = key;
  D3.place = place;
}
root.classList.add("flat");
Tunnel.start($("tunnel"))
  .then(() => {
    D3.on = true;
    scen(true);
  })
  .catch(() => {}); // utan 3D är bilden kvar
for (const p of document.querySelectorAll(".page"))
  p.addEventListener("scroll", () => D3.on && Tunnel.scroll(p.scrollTop), { passive: true });

// Loggan skrattar när man trycker på den
$("logo").onclick = () => {
  const b = $("logo");
  b.classList.remove("skratt");
  void b.offsetWidth;
  b.classList.add("skratt");
  clearTimeout(b.t);
  b.t = setTimeout(() => b.classList.remove("skratt"), 1100);
};
