// ===== Kamerans beräkningar =====
// Körs i bakgrunden via worker.js. Går det inte (t.ex. när filen öppnas direkt från disk) körs samma kod på sidan.
class Engine {
  constructor() {
    this.full = [];
    this.gen = 0;
    this.tr = null;
  }
  handle(m, img) {
    return this[m.t](m, img);
  }
  // Hitta tavlan i en hel kamerabild och rikta in linjerna
  find(m, img) {
    const { w, h } = img,
      p = this.locate(img);
    this.keep(img);
    if (!p) return null;
    const c = calibrate([img.data], w, h, p),
      o = { pts: c ? c.pts : p, lens: c ? c.lens : null, fine: !!c };
    return Object.assign(o, this.orient(m, img, o.pts));
  }
  // Var sitter 20? Säkrast först: där spelaren tryckt, sedan siffrorna på själva tavlan, sedan mobilens lutningssensor.
  // how: tap, digits, up eller guess. ask: siffrorna och sensorn säger olika, så spelaren behöver titta.
  orient(m, { data, w, h }, pts) {
    if (m.dir20) return { pts: upright(pts, ...m.dir20), how: "tap" };
    const ring = readRing(data, w, h, pts),
      thick = readNumbers(data, w, h, pts),
      u = m.up && upAt(m.up, app(homography(CAL, pts), 0, 0), w, h),
      byUp = upright(pts, ...(u || [0, -1])),
      same = (k) => Math.hypot(turn36(pts, k)[0][0] - byUp[0][0], turn36(pts, k)[0][1] - byUp[0][1]) < 0.2 * S0(pts);
    // läsbara siffror avgör. Håller sensorn med räcker det med att de är ganska läsbara.
    if (ring && ring.score > 0.55 && ring.margin > (u && same(ring.k) ? 0.08 : 0.28)) return { pts: turn36(pts, ring.k), how: "digits" };
    if (thick.margin > 0.08 && thick.score > 0.55) return { pts: turn36(pts, thick.k), how: "digits" };
    if (u) return { pts: byUp, how: "up", ask: !!ring && ring.margin > 0.15 && !same(ring.k) };
    // varken siffror eller sensor: siffrornas bästa förslag slår en ren gissning
    return { pts: ring && ring.margin > 0.12 ? turn36(pts, ring.k) : byUp, how: "guess" };
  }
  // Dra fyra ungefärliga punkter till trådarna
  refine(m, img) {
    this.keep(img);
    const c = calibrate([img.data], img.w, img.h, m.pts);
    return c && { pts: c.pts, lens: c.lens };
  }
  // Börja följa tavlan
  start(m) {
    let { pts, lens } = m;
    if (this.full.length > 1) {
      const c = calibrate(
        this.full.map((f) => f.data),
        m.w,
        m.h,
        pts,
      );
      if (c) ({ pts, lens } = c);
    }
    this.full = [];
    this.aim(pts, lens, m.w, m.h);
    return { pts, lens, gen: this.gen };
  }
  aim(pts, lens, w, h) {
    this.pts = pts;
    this.lens = lens;
    this.size = [w, h];
    this.crop = cropFor(pts, lens, w, h, 1000);
    this.tr = new Tracker(this.crop.G);
    this.base = { pts, lens, size: this.size, crop: this.crop };
    this.pending = false;
    this.gen++;
  }
  // Siffrorna satt fel: vrid tavlan k steg om 36 grader utan att glömma pilarna som sitter i
  turn(m) {
    if (!this.tr) return null;
    const G = (o) => cropFor(o.pts, o.lens, ...o.size, 1000, o.crop).G,
      B = this.base;
    this.pts = turn36(this.pts, m.k);
    this.crop.G = G(this);
    // pilarna räknas i det läge mobilen hade när tavlan var tom
    B.pts = turn36(B.pts, m.k);
    this.tr.G = G(B);
    const { x0, y0, cw, ch } = B.crop;
    return { pts: this.pts, lens: this.lens, base: { pts: B.pts, lens: B.lens, size: B.size, crop: { x0, y0, cw, ch } } };
  }
  frame(m, img) {
    const T = this.tr;
    if (!T) return { type: "none" };
    T.wait = m.wait;
    T.adj = m.adj;
    const r = T.feed(img.data, img.w, img.h, m.now),
      fresh = !r.sent;
    r.sent = true;
    const o = { ...r, fresh, darts: T.darts, pre: T.pre, gen: this.gen, hand: T.hand, dbg: [T.level, T.tol, T.noise, T.area] };
    if (r.type === "dart" && fresh) o.shot = this.cut(r.img);
    // nytt läge och tom tavla: börja om med färsk bild för den nya vinkeln
    if (this.pending && (r.type === "cleared" || r.type === "ready") && !T.darts && !r.rest) this.aim(this.pts, this.lens, ...this.dim);
    return o;
  }
  // Spelaren säger att tavlan är tom: börja om med bilden som den ser ut nu
  bare() {
    if (!this.tr) return null;
    this.aim(this.pts, this.lens, ...this.size);
    return { gen: this.gen };
  }
  // Det motorn jämför: tom tavla, senaste jämförelsebild och kamerabilden nu. Till kameratestet.
  dump() {
    const T = this.tr;
    if (!T?.empty) return null;
    const b = T.buf[T.buf.length - 1] || T.ref;
    return { w: T.E[0], h: T.E[1], empty: T.empty.slice(), ref: T.ref.slice(), cur: b.slice(), pts: this.pts, lens: this.lens };
  }
  // Bild på pilen och samma plats innan den satt där
  cut([x0, y0, x1, y1]) {
    const P = this.tr.pair,
      m = 46 * this.tr.G.s,
      a = Math.max(0, Math.floor(Math.min(x0, x1) - m)),
      b = Math.max(0, Math.floor(Math.min(y0, y1) - m)),
      w = Math.min(P.w, Math.ceil(Math.max(x0, x1) + m)) - a,
      h = Math.min(P.h, Math.ceil(Math.max(y0, y1) + m)) - b;
    const cut = (f) => {
      const o = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) o.set(f.subarray(((y + b) * P.w + a) * 4, ((y + b) * P.w + a + w) * 4), y * w * 4);
      for (let i = 3; i < o.length; i += 4) o[i] = 255;
      return o;
    };
    return { x: a, y: b, w, h, cur: cut(P.cur), ref: cut(P.ref) };
  }
  // Mobilen har knuffats eller vridits: hitta tavlan igen utan att glömma pilarna
  reaim(m, img) {
    const { w, h } = img,
      p = this.locate(img);
    this.full = [];
    const c = p && calibrate([img.data], w, h, p);
    if (!c || c.used < 450) return null;
    // samma håll som förut, om inte siffrorna eller sensorn (när den gällde från början) säger något säkrare
    const H = homography(CAL, this.pts),
      a = app(H, 0, 0),
      b = app(H, 0, -1),
      r = this.orient({ up: m.how === "up" ? m.up : null }, img, c.pts),
      pts = r.how === "guess" ? upright(c.pts, b[0] - a[0], b[1] - a[1]) : r.pts;
    if (this.tr.darts) {
      this.pts = pts;
      this.lens = c.lens;
      this.dim = this.size = [w, h];
      this.crop = cropFor(pts, c.lens, w, h, 1000);
      this.tr.relocate(this.crop.G);
      this.pending = true;
    } else this.aim(pts, c.lens, w, h);
    return { pts, lens: c.lens, gen: this.gen };
  }
  keep(img) {
    if (this.full.length && this.full[0].data.length !== img.data.length) this.full = [];
    this.full.push(img);
    if (this.full.length > 3) this.full.shift();
  }
  // Sök först i en förminskad bild, sedan i full upplösning om tavlan är liten eller mycket sned
  locate(img) {
    const k = 960 / Math.max(img.w, img.h);
    if (k < 1) {
      const s = this.shrink(img, Math.round(img.w * k), Math.round(img.h * k)),
        b = findBoard(s.data, s.w, s.h);
      if (b) return b.pts.map((p) => [p[0] / k, p[1] / k]);
    }
    const b = findBoard(img.data, img.w, img.h);
    return b && b.pts;
  }
  shrink({ data, w, h }, W, H) {
    const o = new Uint8ClampedArray(W * H * 4),
      kx = w / W,
      ky = h / H;
    for (let y = 0, i = 0; y < H; y++) {
      const y0 = Math.floor(y * ky),
        y1 = Math.max(y0 + 1, Math.min(h, Math.round((y + 1) * ky)));
      for (let x = 0; x < W; x++, i += 4) {
        const x0 = Math.floor(x * kx),
          x1 = Math.max(x0 + 1, Math.min(w, Math.round((x + 1) * kx)));
        let r = 0,
          g = 0,
          b = 0,
          n = 0;
        for (let v = y0; v < y1; v++)
          for (let u = x0; u < x1; u++) {
            const k = (v * w + u) * 4;
            r += data[k];
            g += data[k + 1];
            b += data[k + 2];
            n++;
          }
        o[i] = r / n;
        o[i + 1] = g / n;
        o[i + 2] = b / n;
        o[i + 3] = 255;
      }
    }
    return { data: o, w: W, h: H };
  }
}
