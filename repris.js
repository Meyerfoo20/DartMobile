// ===== Repris på 180 och höga utgångar =====
// Medan någon kastar finns de senaste sekunderna av tavlan i minnet. När en pil landar sparas bilderna runt den, och blir
// rundan 180 eller en utgång på minst 100 läggs reprisen på mobilen. Bara tavlan är med, resten är bortklippt (tavelbild i tv.js).
// Går rundan inte längre att sluta så spelas inget in.
const Repris = {
  SIZE: 600, // bildens sida
  KEEP: 12, // så många repriser sparas
  HIGH: 100, // minsta utgång
  ring: [],
  pool: [],
  clips: new Map(), // pilens k -> löfte om bilderna

  // Kan rundan fortfarande bli något att spara?
  can() {
    const M = S.match;
    if (!M || !stream || document.hidden || $("play").hidden || notMe() || !isX01(M.game)) return false;
    const c = calc(M),
      D = turn().d;
    if (c.win >= 0 || c.lock || D.some((d) => d.v)) return false;
    return (
      D.every((d) => d.n === 20 && d.m === 3) ||
      (c.from >= this.HIGH && c.from <= 170 && !!checkout(c.rem, 3 - D.length, M.out === "double"))
    );
  },
  tick() {
    if (!this.can()) return void (this.ring.length && this.flush());
    const old = this.ring.length >= 24 ? this.ring.shift().cv : this.pool.pop(),
      cv = tavelbild(this.SIZE, 1.25, old || document.createElement("canvas"));
    if (!cv) return;
    this.at = tavelbild.at;
    this.ring.push({ cv, t: performance.now() });
  },
  flush() {
    this.pool.push(...this.ring.splice(0).map((q) => q.cv));
    if (this.pool.length > 30) this.pool.length = 30;
  },
  // En pil har landat. was: gick rundan att spara innan den kom?
  hit(d, was) {
    const M = S.match,
      c = calc(M),
      D = turn().d;
    if (!was || this.ring.length < 6) return;
    const alive =
      D.every((q) => q.n === 20 && q.m === 3) ||
      (c.win >= 0 && c.sum >= this.HIGH) ||
      (c.from >= this.HIGH && c.from <= 170 && !c.lock && !!checkout(c.rem, 3 - D.length, M.out === "double"));
    if (!alive && !d.q) return this.flush(); // en osäker pil kan bli rättad
    const F = this.ring.splice(0),
      at = this.at?.(d.c[0], d.c[1]);
    if (!at) return this.pool.push(...F.map((q) => q.cv));
    if (this.clips.size > 8) this.clips.clear();
    this.clips.set(
      d.k,
      (async () => {
        const [a, b] = this.cutAt(F, at),
          L = F.slice(a, b),
          J = [];
        for (const q of L) J.push(await jpeg(q.cv, 0.76));
        this.pool.push(...F.map((q) => q.cv));
        return { J, t: L.map((q) => Math.round(q.t - L[0].t)), x: at[0], y: at[1] };
      })().catch(() => null),
    );
  },
  // När syns pilen första gången? Klipp strax före och strax efter.
  cutAt(F, [x, y]) {
    const s = 24,
      r = this.SIZE * 0.09,
      m = Object.assign(document.createElement("canvas"), { width: s, height: s }),
      g = m.getContext("2d", { willReadFrequently: true }),
      P = F.map((q) => {
        g.drawImage(q.cv, x - r, y - r, 2 * r, 2 * r, 0, 0, s, s);
        return g.getImageData(0, 0, s, s).data;
      }),
      end = P.at(-1);
    let i = P.length - 1;
    const diff = (a) => {
      let n = 0;
      for (let j = 0; j < a.length; j += 4) n += Math.abs(a[j] - end[j]) + Math.abs(a[j + 1] - end[j + 1]);
      return n / (s * s);
    };
    const D = P.map(diff),
      top = Math.max(...D);
    while (i > 0 && D[i - 1] < top * 0.45) i--;
    return [Math.max(0, i - 7), Math.min(F.length, i + 7)];
  },
  // Rundan räknas: spara den. kind: "180" eller "ut"
  async keep(kind, c) {
    const M = S.match,
      T = M.turns[c.ti],
      n = M.names[T.p];
    if (this.done === M.id + "/" + M.done.length + "/" + c.ti) return null;
    const L = await Promise.all(T.d.map((d) => this.clips.get(d.k)));
    this.clips.clear();
    if (!L.length || L.some((q) => !q?.J.length)) return null;
    this.done = M.id + "/" + M.done.length + "/" + c.ti;
    const cut = [];
    let at = 0;
    for (const q of L) for (const b of q.J) cut.push([at, (at += b.size)]);
    const rec = {
      id: Date.now(),
      m: M.id,
      name: n,
      f: fl(T.p),
      kind,
      sum: c.sum,
      darts: T.d.map((d, i) => ({ s: lab(d), v: val(d), x: L[i].x, y: L[i].y, t: L[i].t })),
      cut,
      data: new Blob(
        L.flatMap((q) => q.J),
        { type: "application/octet-stream" },
      ),
    };
    await Store.put("repris", rec);
    this.last = rec;
    const old = (await Store.all("repris")).slice(0, -this.KEEP);
    for (const r of old) await Store.del("repris", r.id);
    return rec;
  },
  // 180 mitt i matchen
  async round(c) {
    const r = await this.keep("180", c).catch(() => null);
    if (r && !$("play").hidden && !$("winner").open)
      Chatt.show("180!", "Reprisen är sparad. Tryck här för att se den.", () => Dela.open(null, r));
  },
  // Utgång: vinstrutan är redan öppen
  async out(c) {
    if (!c.X || c.sum < this.HIGH) return;
    const r = await this.keep("ut", c).catch(() => null);
    if (r && $("winner").open) delaKnapp();
  },
  async html() {
    const L = (await Store.all("repris")).reverse();
    if (!L.length) return "";
    for (const u of this.urls || []) URL.revokeObjectURL(u);
    this.urls = [];
    return `<h3>Repriser</h3><div class="reps">${L.map((r) => {
      const [a, b] = r.cut.at(-1),
        u = URL.createObjectURL(r.data.slice(a, b, "image/jpeg"));
      this.urls.push(u);
      return `<button data-rep="${r.id}" class="f${cleanInt(r.f, 0, 5)}"><img src="${u}" alt=""><b>${r.kind === "ut" ? `Ut på ${r.sum}` : r.sum}</b><small>${esc(r.name)}, ${day(r.id)}</small></button>`;
    }).join("")}</div>`;
  },
};
setInterval(() => Repris.tick(), IOS ? 150 : 120);

// ---------- Filmen ----------
// Samma ritning används på skärmen och i videon som delas
class Film {
  constructor(r) {
    this.r = r;
    this.C = flightColor(r.f);
    let i = 0;
    this.clips = r.darts.map((d) => ({ ...d, I: d.t.map(() => i++) }));
    // tider i ms: varje pil spelas lite långsammare än på riktigt och får sedan stå still
    let t = 300;
    for (const c of this.clips) {
      c.a = t;
      c.play = (c.t.at(-1) + 130) * 1.25;
      c.hit = t + c.play * 0.55;
      t += c.play + 650;
      c.b = t;
    }
    this.end = t;
    this.dur = t + 2600;
    this.still = t - 50;
    this.namn = r.kind === "ut" ? "treble-utgang" : "treble-180";
    this.ljud = [
      { t: t + 150, k: "crowd-big", g: 0.5 },
      { t: t + 150, s: "c" + r.sum, g: 1 },
    ];
  }
  async load() {
    this.im = await Promise.all(this.r.cut.map(([a, b]) => createImageBitmap(this.r.data.slice(a, b, "image/jpeg"))));
    this.logo = await bild("icon-192.png");
    await typsnitt();
  }
  draw(x, t) {
    const W = 720,
      H = 1280,
      B = 720,
      Y = 280,
      { C, clips: K } = this,
      ease = (v) => ((v = Math.max(0, Math.min(1, v))), v * v * (3 - 2 * v));
    x.fillStyle = "#0f1b57";
    x.fillRect(0, 0, W, H);
    // tavlan, som zoomar mot pilen
    let k = K.findIndex((c) => t < c.b);
    if (k < 0) k = K.length - 1;
    const c = K[k],
      p = K[k - 1] || { x: this.im[0].width / 2, y: this.im[0].width / 2 },
      u = ease((t - c.a) / (c.play * 0.6)),
      z = k ? 1.9 - 0.45 * Math.sin(Math.PI * u) : 1 + 0.9 * u,
      S0 = this.im[0].width,
      s = S0 / z,
      lim = (v) => Math.max(0, Math.min(S0 - s, v - s / 2)),
      local = Math.max(0, (t - c.a) / 1.25);
    let j = c.t.findLastIndex((v) => v <= local);
    if (j < 0) j = 0;
    x.drawImage(this.im[c.I[j]], lim(p.x + (c.x - p.x) * u), lim(p.y + (c.y - p.y) * u), s, s, 0, Y, B, B);
    // namn och poäng i spelarens färg
    x.fillStyle = C.c;
    x.fillRect(0, 0, W, Y);
    vag(x, 0, Y, W, 26, t / 900, C.c, 1);
    x.fillStyle = C.i;
    text(x, this.r.name, 40, 118, 64, W - 360);
    x.font = `600 30px "Familjen Grotesk", sans-serif`;
    x.fillText(this.r.kind === "ut" ? `Gick ut på ${this.r.sum}` : "Tre pilar, tre tripplar", 42, 172);
    const sum = K.reduce((n, q) => n + (t >= q.hit ? q.v : 0), 0);
    x.textAlign = "right";
    text(x, String(sum), W - 40, 176, 150, 300);
    x.textAlign = "left";
    // pilarna
    K.forEach((q, i) => {
      const on = t >= q.hit,
        w = 200,
        a = 40 + i * 220,
        up = on ? Math.max(0, 1 - (t - q.hit) / 220) : 0;
      x.fillStyle = on ? C.c : "#27357f";
      x.fillRect(a, 1046 - up * 18, w, 104);
      if (!on) return;
      x.fillStyle = C.i;
      x.textAlign = "center";
      text(x, q.s, a + w / 2, 1118 - up * 18, 58, w - 20);
      x.textAlign = "left";
    });
    x.drawImage(this.logo, 40, 1184, 60, 60);
    x.fillStyle = "#fff";
    text(x, "treble.se", 116, 1228, 38, 400);
    // vattnet stiger och siffran står kvar
    const e = ease((t - this.end) / 700);
    if (e > 0) {
      const y = H - (H - 0) * e;
      vag(x, 0, y, W, 40, t / 500, C.c);
      x.fillStyle = C.c;
      x.fillRect(0, y + 30, W, H);
      x.save();
      x.beginPath();
      x.rect(0, y + 10, W, H);
      x.clip();
      x.fillStyle = C.i;
      x.textAlign = "center";
      const pop = 1 + 0.12 * Math.max(0, 1 - (t - this.end - 500) / 300);
      text(x, String(this.r.sum), W / 2, 690, 330 * Math.min(1.12, pop), W - 60);
      text(x, this.r.kind === "ut" ? "utgång" : this.r.name, W / 2, 790, 70, W - 100);
      if (this.r.kind === "ut") text(x, this.r.name, W / 2, 870, 48, W - 100);
      x.drawImage(this.logo, W / 2 - 150, 1090, 76, 76);
      x.textAlign = "left";
      text(x, "treble.se", W / 2 - 56, 1144, 46, 400);
      x.restore();
    }
  }
}
