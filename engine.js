// ===== Kamerans beräkningar =====
// Körs i bakgrunden via worker.js. Går det inte (t.ex. när filen öppnas direkt från disk) körs samma kod på sidan.
class Engine {
  constructor() {
    this.full = [];
    this.gen = 0;
    this.tr = null;
    this.dens = 1; // skarpare kamerabild än den vi räknar i, se skarpa.js
  }
  handle(m, img) {
    if (m.dens) this.dens = m.dens;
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
    // reservsökningen är mindre kräsen, så där måste trådarna också stämma
    if (this.plain && !(c?.used > 300)) return null;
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
  // Kamerans zoom har ändrats: gamla bilder går inte att räkna med
  fresh() {
    this.full = [];
    return true;
  }
  // Vi vet ungefär var tavlan är: dra in linjerna därifrån. Mycket snabbare än att leta i hela bilden.
  follow(m, img) {
    const { w, h } = img,
      k = Math.min(1, 960 / Math.max(w, h)),
      S = k < 1 ? this.shrink(img, Math.round(w * k), Math.round(h * k)) : img,
      [map, score] = this.eyes(),
      C = map(S.data, S.w, S.h),
      c = [w / 2, h / 2];
    // först precis där den borde vara
    const H0 = homography(
        CAL,
        m.pts.map((p) => [p[0] * k, p[1] * k]),
      ),
      start = [];
    let best = H0 && climb(C, S.w, S.h, H0, score(C, S.w, S.h, H0), score);
    // Zoomen blir inte alltid exakt så stor som man ber om, och byter mobilen objektiv hoppar bilden i sidled:
    // jämför färgerna på många platser runt om och finjustera de bästa
    if (m.zoomed && !(best?.score > 0.5))
      for (const z of [1, 0.96, 1.04, 0.92, 1.08]) {
        const P = m.pts.map((p) => p.map((v, i) => (c[i] + (v - c[i]) * z) * k));
        for (let y = -110; y <= 110; y += 5)
          for (let x = -110; x <= 110; x += 5) {
            const H = homography(
              CAL,
              P.map((p) => [p[0] + x, p[1] + y]),
            );
            if (H) start.push([score(C, S.w, S.h, H), H]);
          }
      }
    start.sort((a, b) => b[0] - a[0]);
    for (const [sc, H] of start.slice(0, 3)) {
      const r = climb(C, S.w, S.h, H, sc, score);
      if (!best || r.score > best.score) best = r;
      if (best.score > 0.55) break;
    }
    if (!best || best.score < 0.36) return null;
    const q = calibrate(
      [img.data],
      w,
      h,
      best.pts.map((p) => [p[0] / k, p[1] / k]),
    );
    if (!q || q.used < 250) return null;
    if (m.zoomed) this.full = [];
    this.keep(img);
    return { pts: q.pts, lens: q.lens, fine: true };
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
    this.sc = 0;
    this.pts = pts;
    this.lens = lens;
    this.size = [w, h];
    this.crop = cropFor(pts, lens, w, h, 1000, null, this.dens);
    this.tr = new Tracker(this.crop.G);
    this.tr.leans = this.leans ||= []; // hur pilarna brukar luta, gäller hela matchen
    this.tr.light = this.light ||= []; // åt vilket håll skuggorna faller, gäller så länge lampan är densamma
    this.base = { pts, lens, size: this.size, crop: this.crop };
    this.pending = false;
    this.gen++;
  }
  // Siffrorna satt fel: vrid tavlan k steg om 36 grader utan att glömma pilarna som sitter i
  turn(m) {
    if (!this.tr) return null;
    this.light.length = this.leans.length = 0;
    const G = (o) => cropFor(o.pts, o.lens, ...o.size, 1000, o.crop).G,
      B = this.base;
    this.pts = turn36(this.pts, m.k);
    this.crop.G = G(this);
    // pilarna räknas i det läge mobilen hade när tavlan var tom
    B.pts = turn36(B.pts, m.k);
    this.tr.G = G(B);
    return this.geo();
  }
  // Lås rutnätet mot den tomma bild som pilarna mäts i. Mobilen rubbas lätt när man trycker på skärmen, och då ligger
  // läget från inriktningen snett. Ger nytt läge, eller null om tavlan inte går att känna igen i bilden.
  lock() {
    this.blind = false;
    const T = this.tr,
      B = this.base,
      { x0, y0, k } = B.crop,
      [w, h] = T.E,
      [W, H] = B.size,
      opt = { cx: (W / 2 - x0) * k, cy: (H / 2 - y0) * k, L: 0.78 * Math.max(W, H) * k },
      P0 = B.pts.map((p) => [(p[0] - x0) * k, (p[1] - y0) * k]),
      [map, score] = this.eyes(),
      C = map(T.empty, w, h),
      fit = (P) => {
        const c = calibrate([T.empty], w, h, P, opt);
        return c && { ...c, sc: score(C, w, h, homography(CAL, c.seen)) };
      };
    let c = fit(P0),
      found = null;
    // första gången, eller om färgerna inte stämmer lika bra som förut: leta också upp tavlan från noll i den här bilden,
    // behåll vridningen som ligger närmast och ta det läge som passar bäst
    if (!this.sc || !c || c.used < 380 || c.sc < 0.92 * this.sc) {
      const p = this.locate({ data: T.empty, w, h }, this.plain);
      if (p) {
        const far = (Q) => Q.reduce((s, q, i) => s + Math.hypot(q[0] - P0[i][0], q[1] - P0[i][1]), 0),
          all = [...Array(10).keys()].map((i) => turn36(p, i)).sort((a, b) => far(a) - far(b)),
          d = fit(all[0]);
        if (d && (!c || d.sc - 0.05 * d.rms > c.sc - 0.05 * c.rms)) c = d;
        found = all[0];
      }
    }
    if (!c || c.used < 250 || c.sc < 0.3) {
      // Trådarna gick inte att mäta, men färgerna visar tydligt att tavlan ligger någon annanstans: flytta rutnätet dit
      const now = score(C, w, h, homography(CAL, P0)),
        there = found ? score(C, w, h, homography(CAL, found)) : 0;
      // inget som liknar en tavla där den brukar vara: mobilen pekar någon annanstans
      this.blind = now < 0.45 * this.sc;
      if (there < 0.5 || there < now + 0.15) return null;
      this.aim(
        found.map((p) => [p[0] / k + x0, p[1] / k + y0]),
        null,
        W,
        H,
      );
      return this.geo();
    }
    this.sc = Math.max(c.sc, 0.97 * (this.sc || 0));
    const move = Math.max(...c.pts.map((p, i) => Math.hypot(p[0] - P0[i][0], p[1] - P0[i][1]))),
      pts = c.pts.map((p) => [p[0] / k + x0, p[1] / k + y0]),
      lens = { ...c.lens, L: c.lens.L / k, field: c.lens.field.map(([x, y, a, b, d]) => [x / k + x0, y / k + y0, a, b, d / k]) };
    this.moved = move / T.G.s;
    // långt ifrån: då behövs ett nytt utsnitt också
    if (this.moved > 22) this.aim(pts, lens, W, H);
    else {
      this.pts = B.pts = pts;
      this.lens = B.lens = lens;
      this.crop.G = B.crop.G = T.G = cropFor(pts, lens, W, H, 1000, B.crop).G;
    }
    return this.geo();
  }
  geo() {
    const B = this.base,
      { x0, y0, cw, ch, k } = B.crop;
    return {
      pts: this.pts,
      lens: this.lens,
      gen: this.gen,
      mm: this.moved,
      base: { pts: B.pts, lens: B.lens, size: B.size, crop: { x0, y0, cw, ch, k } },
    };
  }
  // Rättningen låg långt från träffen: kolla rutnätet en gång till
  relock() {
    return this.tr?.empty && !this.tr.pre ? this.lock() : null;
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
    // tavlan är tom och mobilen har rubbats en bit: börja om med ett nytt utsnitt där tavlan ligger rätt i bild
    if (r.type === "cleared" && fresh && !r.rest && !T.pre && Math.hypot(...T.drift) > 9) {
      const { k } = this.base.crop;
      this.aim(
        this.base.pts.map((p) => [p[0] + T.drift[0] / k, p[1] + T.drift[1] / k]),
        this.base.lens,
        ...this.base.size,
      );
      return { ...o, gen: this.gen, geo: this.geo() };
    }
    // ny tom bild: lås rutnätet mot den innan nästa pil
    if (T.empty !== this.held && !T.darts && !T.pre && (r.type === "ready" || r.type === "cleared")) {
      this.held = T.empty;
      o.geo = this.lock();
      if (o.geo) this.lost = 0;
      else if (this.blind) {
        // låtsas inte att allt är bra. Var tavlan tom sägs det först när den syns igen.
        this.held = null;
        this.owe ||= r.type === "cleared";
        return { ...o, type: "moved" };
      }
      // har rutnätet stämt förut ska det göra det nu också. Hellre rikta in en gång till än att räkna fel.
      else if ((this.lost = (this.lost || 0) + 1) < (this.sc > 0.5 ? 12 : 3) && r.type === "ready") return { ...o, type: "moved" };
      o.gen = this.gen;
      if (this.owe) {
        this.owe = false;
        Object.assign(o, { type: "cleared", fresh: true, rest: false });
      }
      if (this.tr !== T) return o;
    }
    if (r.type === "dart" && fresh) o.shot = this.cut(r.img);
    // inget nytt händer: läs de pilar som sitter en gång till
    else if (r.type === "ready" || r.type === "wait" || r.type === "dart") o.twice = T.again();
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
    if (!c || c.used < 380) return null;
    // samma håll som förut, om inte siffrorna eller sensorn (när den gällde från början) säger något säkrare
    const H = homography(CAL, this.pts),
      a = app(H, 0, 0),
      b = app(H, 0, -1),
      r = this.orient({ up: m.how === "up" ? m.up : null }, img, c.pts),
      pts = r.how === "guess" ? upright(c.pts, b[0] - a[0], b[1] - a[1]) : r.pts;
    if (this.tr.darts || this.tr.skew) {
      this.pts = pts;
      this.lens = c.lens;
      this.dim = this.size = [w, h];
      this.crop = cropFor(pts, c.lens, w, h, 1000, null, this.dens);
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
  // Tavlan känns igen på rött och grönt, eller på ljusa och mörka fält om den har andra färger
  eyes() {
    return this.plain ? [lightMap, lightScore] : [colorMap, boardScore];
  }
  // Sök först i en förminskad bild, sedan i full upplösning om tavlan är liten eller mycket sned.
  // Hittas ingen röd och grön ring provas mönstret av ljusa och mörka fält. plain: sök bara på det ena sättet.
  locate(img, plain) {
    const k = Math.min(1, 960 / Math.max(img.w, img.h)),
      s = k < 1 ? this.shrink(img, Math.round(img.w * k), Math.round(img.h * k)) : img,
      big = (b) => b.pts.map((p) => [p[0] / k, p[1] / k]);
    if (!plain) {
      this.plain = false;
      let b = findBoard(s.data, s.w, s.h);
      if (b) return big(b);
      b = k < 1 && findBoard(img.data, img.w, img.h);
      if (b) return b.pts;
      if (plain === false) return null;
    }
    const b = findBoard(s.data, s.w, s.h, true);
    if (b) this.plain = true;
    return b && big(b);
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
