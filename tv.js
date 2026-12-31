// ===== Tavlan live för den som kollar på en match =====
// Mobilen som filmar skickar bilder på tavlan direkt till vännerna som kollar (WebRTC, samma väg som onlinespel i net.js).
// Bilden skickas när något rör sig, annars bara då och då. Allt utanför tavlan är bortklippt innan bilden lämnar mobilen.
// Står spelarna vid olika tavlor har varje mobil en egen adress, och den som kollar ser tavlan hos den som kastar.
// Går det inte att koppla ihop mobilerna följer en liten stillbild med läget efter varje pil (Titta.put). Utan kamera visas den ritade tavlan.
const TITTARE = 5; // så många kan se live samtidigt från en mobil, resten får stillbilder

// En bild på bara tavlan. r: hur långt utanför dubbelringen den når, så att vingarna syns
function tavelbild(size, r = 1.4, cv = document.createElement("canvas")) {
  if (!crop || !stream || !vid.videoWidth) return null;
  const P = [...Array(72)].map((_, i) => crop.G.toImage(r * Math.sin(i / 11.459), -r * Math.cos(i / 11.459))),
    lim = (v, hi) => Math.max(0, Math.min(hi, v)),
    x0 = lim(Math.min(...P.map((p) => p[0])), crop.w),
    x1 = lim(Math.max(...P.map((p) => p[0])), crop.w),
    y0 = lim(Math.min(...P.map((p) => p[1])), crop.h),
    y1 = lim(Math.max(...P.map((p) => p[1])), crop.h),
    k = size / Math.max(x1 - x0, y1 - y0),
    q = crop.cw / crop.w, // från utsnittets bildpunkter till kamerans
    x = cv.getContext("2d");
  if (cv.width !== size) cv.width = cv.height = size;
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.fillStyle = "#18256b";
  x.fillRect(0, 0, size, size);
  x.save();
  x.translate((size - (x1 - x0) * k) / 2 - x0 * k, (size - (y1 - y0) * k) / 2 - y0 * k);
  x.beginPath();
  for (const p of P) x.lineTo(p[0] * k, p[1] * k);
  x.clip();
  film(x, crop.x0 + x0 * q, crop.y0 + y0 * q, (x1 - x0) * q, (y1 - y0) * q, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k);
  x.restore();
  // var på bilden ett ställe på tavlan hamnade
  tavelbild.at = (u, v) => {
    const p = crop.G.toImage(u, v);
    return [(size - (x1 - x0) * k) / 2 + (p[0] - x0) * k, (size - (y1 - y0) * k) / 2 + (p[1] - y0) * k];
  };
  return cv;
}
const jpeg = (cv, q) => new Promise((ok) => cv.toBlob(ok, "image/jpeg", q));

const Tv = {
  ids: [], // adressen till varje mobil i matchen som filmar
  V: [], // de som kollar just nu
  told: new Set(),
  asked: 0,

  // ---------- Mobilen som filmar ----------
  sync() {
    const M = S.match,
      play = !!M && !$("play").hidden && !Net.remote,
      want = play && !!stream && !S.dold && (Titta.lit || Date.now() - this.asked < 45000);
    if (want && !this.peer && Date.now() > (this.rest || 0)) this.open();
    if (!want && this.peer) this.shut();
    // be de andra mobilerna i matchen att också visa sin tavla
    if (play && Titta.lit && M.net && Date.now() - (this.begged || 0) > 15000) {
      this.begged = Date.now();
      this.pass({ t: "tv", a: "vill" });
    }
    if (!play) this.ids = [];
  },
  me: () => S.match?.net?.me ?? 0,
  async open() {
    const key = (this.peer = {});
    try {
      await Net.load();
    } catch {
      this.peer = null;
      this.rest = Date.now() + 20000;
      return;
    }
    if (this.peer !== key) return;
    const id = "treble-" + Array.from(crypto.getRandomValues(new Uint8Array(20)), (v) => (v % 36).toString(36)).join(""),
      p = (this.peer = new Peer(id, Net.opt));
    p.on("open", () => p === this.peer && this.tell(id));
    p.on("connection", (c) => this.guest(c));
    p.on("disconnected", () => setTimeout(() => p === this.peer && !p.destroyed && p.disconnected && p.reconnect(), 3000));
    p.on("error", () => {
      if (p !== this.peer || p.open || this.V.length) return;
      this.shut();
      this.rest = Date.now() + 20000;
    });
  },
  shut() {
    const p = this.peer;
    this.peer = null;
    for (const c of this.V) c.close();
    this.V = [];
    p?.destroy?.();
    this.told.clear();
    if (S.match && !$("play").hidden) this.tell("");
  },
  tell(id) {
    const i = this.me();
    this.ids[i] = id;
    if (S.match?.net) this.pass({ t: "tv", a: "id", i, id });
    this.nudge();
  },
  // Läget behöver skickas igen, fast ingen har kastat
  nudge() {
    if (!Titta.lit || !S.match) return;
    this.fresh = true;
    Titta.send(S.match);
  },
  pass(m, from) {
    if (Net.on && !Net.local) for (const l of Net.links) if (l !== from && l.live) Net.send(m, l);
  },
  // Från en annan mobil i matchen. Navet skickar vidare till de andra.
  hear(L, m) {
    if (!S.match?.net) return;
    if (m.a === "vill") {
      if (!Net.me) this.pass({ t: "tv", a: "vill" }, L);
      this.asked = Date.now();
      this.sync();
      if (this.ids[this.me()]) this.pass({ t: "tv", a: "id", i: this.me(), id: this.ids[this.me()] });
    } else if (m.a === "id") {
      const i = Net.me ? cleanInt(m.i, 0, SEATS - 1) : L.i, // navet vet själv vem som skickar
        id = cleanTv(m.id);
      if (i === this.me()) return;
      if (!Net.me) this.pass({ t: "tv", a: "id", i, id }, L);
      if ((this.ids[i] || "") === id) return;
      this.ids[i] = id;
      this.nudge();
    }
  },
  guest(c) {
    c.on("open", () => {
      if (this.V.includes(c)) return;
      if (this.V.length >= TITTARE) return c.close();
      this.V.push(c);
      const n = cleanName(c.metadata?.n);
      if (!this.told.has(n)) Chatt.show(n, "kollar på matchen", () => {});
      this.told.add(n);
      this.last = 0;
      this.roll();
    });
    c.on("data", (m) => m?.t === "chatt" && Reaktion.hear(c, m.m));
    const off = () => (this.V = this.V.filter((x) => x !== c));
    c.on("close", off);
    c.on("error", off);
  },
  roll() {
    if (this.rolling) return;
    this.rolling = setTimeout(
      async () => {
        try {
          await this.frame();
        } catch {}
        this.rolling = 0;
        if (this.V.length) this.roll();
      },
      IOS ? 330 : 200,
    ); // iPhone får lite lugnare takt, så att den inte blir varm
  },
  async frame() {
    if (document.hidden || !stream || $("play").hidden) return;
    const mine = !notMe(),
      now = Date.now(),
      gap = now - (this.last || 0);
    if (gap < (mine ? 200 : 2500)) return;
    // har något hänt sedan förra bilden? Jämför en pytteliten kopia.
    const s = tavelbild(28, 1.25, (this.mini ||= document.createElement("canvas")));
    if (!s) return;
    const d = s.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, 28, 28).data;
    let diff = 0;
    if (this.old)
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - this.old[i]) + Math.abs(d[i + 1] - this.old[i + 1]) > 36) diff++;
    if (gap < (mine ? 2000 : 6000) && this.old && diff < 5) return;
    this.old = d;
    this.last = now;
    const cv = tavelbild(400, 1.25, (this.big ||= document.createElement("canvas"))),
      b = cv && (await jpeg(cv, 0.6));
    if (!b) return;
    const m = { t: "b", b: await b.arrayBuffer() };
    for (const c of this.V)
      // hinner nätet inte med hoppar vi över bilder, så att det inte blir fördröjt
      if (c.open && !(c.dataChannel?.bufferedAmount > 60000)) c.send(m);
  },
  // Stillbilden som följer med läget: tavlan hos den som kastar, så stor som får plats
  async still(M, room) {
    let src = null;
    if (isFar(M)) {
      if (this.far?.n !== M.turns.length) return null;
      src = await createImageBitmap(this.far.b).catch(() => null);
    } else if (stream && !isBot(M)) src = tavelbild(280, 1.25);
    if (!src) return null;
    for (const [w, q] of [
      [280, 0.5],
      [240, 0.42],
      [200, 0.35],
    ]) {
      const cv = Object.assign(document.createElement("canvas"), { width: w, height: w });
      cv.getContext("2d").drawImage(src, 0, 0, w, w);
      const s = cv.toDataURL("image/jpeg", q).split(",")[1];
      if (s && s.length < room) return { i: M.net?.st[M.turns.at(-1).p] ?? 0, d: s };
    }
    return null;
  },

  // ---------- Den som kollar ----------
  W: new Map(), // mobil i matchen -> {id, c, im, at}
  async watch(ids) {
    ids.forEach((id, i) => {
      const w = this.W.get(i);
      if (w && w.id !== id) this.drop(i);
      if (id && !this.W.has(i)) this.W.set(i, { id });
    });
    for (const i of [...this.W.keys()]) if (!ids[i]) this.drop(i);
    if (!this.W.size) return;
    if (!this.eye) {
      const key = (this.eye = {});
      try {
        await Net.load();
      } catch {
        if (this.eye === key) this.eye = null;
        return;
      }
      if (this.eye !== key) return;
      const p = (this.eye = new Peer(Net.opt));
      p.on("open", () => p === this.eye && this.dial());
      p.on("disconnected", () => setTimeout(() => p === this.eye && !p.destroyed && p.disconnected && p.reconnect(), 3000));
      p.on("error", () => {}); // mobilen hittas inte just nu: vi provar igen om en stund
    } else this.dial();
  },
  dial() {
    if (!this.eye?.open) return;
    for (const w of this.W.values()) {
      if (w.c?.open || Date.now() < (w.next || 0)) continue;
      w.c?.close();
      w.next = Date.now() + 12000;
      const c = (w.c = this.eye.connect(w.id, { reliable: true, metadata: { n: Moln.me?.name } }));
      c?.on("data", async (m) => {
        if (w.c !== c || m?.t !== "b" || !(m.b?.byteLength < 2e5)) return;
        const im = await createImageBitmap(new Blob([m.b], { type: "image/jpeg" })).catch(() => null);
        if (!im) return;
        w.im = im;
        w.at = Date.now();
        this.paint();
      });
      c?.on("close", () => w.c === c && (w.next = Date.now() + 3000));
    }
  },
  drop(i) {
    this.W.get(i)?.c?.close();
    this.W.delete(i);
  },
  leave() {
    for (const i of [...this.W.keys()]) this.drop(i);
    this.eye?.destroy?.();
    this.eye = this.pic = null;
    this.now = "";
  },
  // Stillbilden från läget
  async take(b, i) {
    this.pic = null;
    if (!b || typeof b.d !== "string" || !/^[\w+/=]{100,20000}$/.test(b.d)) return this.paint();
    const im = new Image();
    im.src = "data:image/jpeg;base64," + b.d;
    await im.decode().catch(() => {});
    if (!im.naturalWidth) return;
    this.pic = { i, im };
    this.paint();
  },
  // Visa tavlan hos den som kastar. Finns ingen bild visas den ritade.
  paint() {
    if (view !== "titta") return;
    const M = Titta.M,
      p = M && (M.wait ? M.turns.at(-2) : M.turns.at(-1)).p, // tavlan ligger kvar tills pilarna är hämtade
      i = M && (Titta.st?.[p] ?? 0),
      w = this.W.get(i),
      live = !!w?.im && Date.now() - w.at < 9000,
      im = !M || isBot(M, p) || Titta.end ? null : live ? w.im : this.pic?.i === i ? this.pic.im : null;
    $("tvk").hidden = !im;
    $("tvt").toggleAttribute("hidden", !!im);
    if (!im) return void (this.now = "");
    const cv = $("tvkc"),
      s = im.width;
    if (cv.width !== s) cv.width = cv.height = s;
    cv.getContext("2d").drawImage(im, 0, 0);
    const key = i + M.names[p];
    if (this.now !== key) {
      this.now = key;
      $("tvk").classList.remove("byt");
      void $("tvk").offsetWidth;
      $("tvk").classList.add("byt");
    }
    $("tvk").className = `${$("tvk").classList.contains("byt") ? "byt " : ""}f${cleanInt(M.fl[p], 0, 5)}${live ? " pa" : ""}`;
    $("tvkn").textContent = M.names[p];
    $("tvkl").textContent = live ? "Live" : "Senaste bilden";
  },
};
const cleanTv = (id) => (/^treble-[a-z0-9]{20}$/.test(id) ? id : "");
setInterval(() => {
  if (view === "titta") {
    Tv.dial();
    Tv.paint();
  } else Tv.sync();
}, 2500);
