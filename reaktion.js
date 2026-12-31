// ===== Reaktioner från den som kollar =====
// Skickas samma väg som matchens chatt, men syns som en ikon som flyter upp och hörs som publikljud.
// Är tavlan live går reaktionen dessutom direkt mellan mobilerna, så att den hörs på en gång.
const HANDEN = `<path d="M9 21V10.500a1.6 1.6 0 0 1 3.2 0V7.300a1.6 1.6 0 0 1 3.2 0v-1a1.6 1.6 0 0 1 3.2 0v1.200a1.6 1.6 0 0 1 3.2 0V20c0 5-2.7 8-7 8-3.6 0-5.4-1.7-7.2-4.700l-3-5a1.7 1.7 0 0 1 2.8-1.900z"/>`;
const REA = {
  "👏": {
    k: "klapp",
    n: "Applåd",
    f: 2,
    p: `<g transform="translate(-3 3) rotate(-14 16 16)">${HANDEN}</g><g transform="translate(7 -1) rotate(10 16 16)">${HANDEN}</g>`,
  },
  "🎉": {
    k: "crowd-small",
    n: "Jubel",
    f: 3,
    p: `<circle cx="16" cy="16" r="12.5"/><path class="l" d="M8.5 13.500q2.3-3 4.6 0M18.9 13.500q2.3-3 4.6 0"/><path class="h" d="M8.8 18h14.400a7.2 7.2 0 0 1-14.4 0z"/>`,
  },
  "😮": {
    k: "crowd-aww",
    n: "Ooh",
    f: 4,
    p: `<circle cx="16" cy="16" r="12.5"/><circle class="h" cx="11.5" cy="12.5" r="1.9"/><circle class="h" cx="20.5" cy="12.5" r="1.9"/><ellipse class="h" cx="16" cy="21" rx="3.4" ry="4.3"/>`,
  },
  "📯": {
    k: "tuta",
    n: "Tuta",
    f: 1,
    p: `<rect x="3.5" y="15" width="8.5" height="13.5" rx="2"/><path d="M5.5 11.500h5V15h-5zM10.5 10.5 21 7v11l-10.5-4z"/><path class="l" d="M24.5 8.500q2.5 4 0 8M27.5 6q4 6.5 0 13"/>`,
  },
};
const reaPic = (r) => `<svg viewBox="0 0 32 32" aria-hidden="true">${r.p}</svg>`;
const Reaktion = {
  seen: new Set(),
  // Är meddelandet en reaktion? Då visas den, och hamnar inte i chatten.
  take(m, quiet) {
    const r = REA[m.x];
    if (!r) return null;
    if (this.seen.has(m.k)) return false;
    this.seen.add(m.k);
    if (this.seen.size > 300) this.seen = new Set([...this.seen].slice(-100));
    if (!quiet) this.show(r, m.jag ? "" : m.n);
    return true;
  },
  show(r, n) {
    if (S.rea === false && view !== "titta") return;
    const now = Date.now(),
      box = $("rea");
    if (now - (this.last || 0) > 500) {
      this.last = now;
      Sound.crowdy(r.k);
    }
    if (box.children.length > 7) return;
    // överst även när en ruta är öppen, som när matchen är slut
    try {
      if (box.matches(":popover-open")) box.hidePopover();
      box.showPopover();
    } catch {}
    const e = document.createElement("div");
    e.className = "f" + r.f;
    e.style.setProperty("--x", `${(Math.random() * 60 - 30).toFixed(0)}px`);
    e.style.right = `${(6 + Math.random() * 26).toFixed(0)}%`;
    e.innerHTML = `${reaPic(r)}${n ? `<span>${esc(n)}</span>` : ""}`;
    e.onanimationend = () => {
      e.remove();
      if (!box.children.length)
        try {
          box.hidePopover();
        } catch {}
    };
    box.append(e);
  },
  // Den som kollar trycker
  send(x) {
    const now = Date.now();
    if (!REA[x] || now - (this.sent || 0) < 900) return;
    this.sent = now;
    Sound.unlock();
    const k = Chatt.key(),
      m = { k, n: Moln.me.name, a: Moln.uid, x };
    this.take({ ...m, jag: 1 });
    for (const w of Tv.W.values()) if (w.c?.open) w.c.send({ t: "chatt", m });
    Moln.put(`matchchat/${Titta.id}/${k}`, { f: Moln.uid, n: m.n, x, t: FB.serverTimestamp() }).catch(() => {});
  },
  // Direkt från en mobil som kollar. Bara reaktioner släpps in den här vägen.
  hear(c, m) {
    const now = Date.now();
    c.rea = (c.rea || []).filter((t) => now - t < 10000);
    if (!REA[m?.x] || !/^c[a-z0-9]{8,20}$/.test(m.k) || c.rea.length > 11 || Moln.blocks[cleanAcc(m.a)]) return;
    c.rea.push(now);
    const q = { k: m.k, n: cleanName(c.metadata?.n), a: cleanAcc(m.a), x: m.x };
    if (Chatt.add(q)) Chatt.spread(q, "molnet");
  },
};
$("tvrea").innerHTML = Object.entries(REA)
  .map(([x, r]) => `<button data-x="${x}" class="f${r.f}">${reaPic(r)}<span>${r.n}</span></button>`)
  .join("");
$("tvrea").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  Reaktion.send(b.dataset.x);
  b.classList.remove("tryck");
  void b.offsetWidth;
  b.classList.add("tryck");
};
