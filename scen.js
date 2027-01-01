// ===== Introts animationer =====
// Tre att välja på: Vågen, Arenan och Tavlan. Allt ritas i spelarens färg och rör sig i takt med låten.
// Bilden räknas fram ur tiden i låten och inget minns från bild till bild, så en mobil som hackar hinner alltid ikapp.
const SCENER = ["Vågen", "Arenan", "Tavlan"],
  NATT = "#0f1b57",
  ROP = 1.35; // då smäller namnet in, samtidigt som speakern ropar
const mixa = (a, b, k) => {
  const h = (s, i) =>
    parseInt(
      s
        .slice(1)
        .replace(/^(.)(.)(.)$/, "$1$1$2$2$3$3")
        .slice(i * 2, i * 2 + 2),
      16,
    );
  return (
    "#" +
    [0, 1, 2]
      .map((i) =>
        Math.round(h(a, i) + (h(b, i) - h(a, i)) * k)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
};
const slump = (n) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return s - Math.floor(s);
};
const del1 = (x) => Math.max(0, Math.min(1, x)),
  mjuk = (x) => 1 - (1 - del1(x)) ** 3,
  studs = (x) => ((x = del1(x)), 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2); // slår över lite och lägger sig

// Lyssna igenom klippet: hur starkt det är och var slagen sitter
function takten(b, len) {
  const R = 30,
    n = Math.ceil(len * R),
    vol = new Float32Array(n),
    bas = new Float32Array(n),
    slag = [];
  if (b) {
    const d = b.getChannelData(0),
      step = b.sampleRate / R,
      k = 1 - Math.exp((-2 * Math.PI * 140 * 4) / b.sampleRate);
    let lo = 0;
    for (let i = 0; i < n; i++) {
      let s = 0,
        l = 0;
      const a = Math.floor(i * step),
        e = Math.min(d.length, Math.floor((i + 1) * step));
      for (let j = a; j < e; j += 4) {
        lo += (d[j] - lo) * k;
        s += d[j] * d[j];
        l += lo * lo;
      }
      vol[i] = Math.sqrt((s * 4) / step);
      bas[i] = Math.sqrt((l * 4) / step);
    }
    const top = Math.max(...vol) || 1;
    for (let i = 0; i < n; i++) vol[i] /= top;
    const up = bas.map((x, i) => Math.max(0, x - (bas[i - 2] ?? 0))),
      big = [...up].sort((x, y) => y - x)[Math.floor(n * 0.06)] || 1;
    for (let i = 1; i < n - 1; i++)
      if (up[i] > big * 0.55 && up[i] >= up[i - 1] && up[i] >= up[i + 1] && i / R - (slag.at(-1) ?? -1) > 0.32) slag.push(i / R);
  } else vol.fill(0.6);
  // där inga slag hörs går en lugn takt, två i sekunden
  const S2 = [];
  for (const s of [...slag, len]) {
    for (let t = (S2.at(-1) ?? -0.5) + 0.5; t < s - 0.3; t += 0.5) S2.push(t);
    if (s < len) S2.push(s);
  }
  return {
    slag: S2,
    at(t) {
      const i = del1(t / len) * (n - 1),
        v = vol[i | 0] ?? 0;
      let k = S2.findLastIndex((s) => s <= t);
      return { v, k, h: k < 0 ? 0 : Math.exp((S2[k] - t) * 6) };
    },
  };
}

const Scen = {
  // c: duken. o: {n: namnet, f: färgen, an: vilken, len, takt, base: höjden där det mörka fältet längst ned börjar, mini}
  spela(c, o) {
    this.stopp(c);
    const F = flightColor(o.f),
      q = { ...o, c: F.c, i: F.i, t0: performance.now(), takt: o.takt || takten(null, o.len) };
    const rita = () => {
      if (!c.isConnected) return this.stopp(c);
      c.raf = requestAnimationFrame(rita);
      let t = (performance.now() - q.t0) / 1000;
      if (q.mini) {
        if (t * 1000 - (c.sist || 0) < 30 && c.sist <= t * 1000) return; // små bilder behöver inte fullt tempo
        c.sist = t * 1000;
        t = 1.2 + ((t + q.an * 0.7) % (q.len - 3));
      }
      this.bild(c, q, t);
    };
    rita();
  },
  stopp(c) {
    cancelAnimationFrame(c.raf);
    c.raf = 0;
  },
  bild(c, q, t) {
    const r = Math.min(2, devicePixelRatio || 1),
      W = c.clientWidth,
      H = c.clientHeight;
    if (!W || !H) return;
    if (c.width !== Math.round(W * r) || c.height !== Math.round(H * r))
      Object.assign(c, { width: Math.round(W * r), height: Math.round(H * r) });
    const x = c.getContext("2d"),
      b = q.takt.at(t),
      lugn = calm.matches ? 0 : 1; // den som har stängt av rörelser slipper skak och blixtar
    x.setTransform(r, 0, 0, r, 0, 0);
    x.lineJoin = x.lineCap = "round";
    const B = Math.min(H, q.base?.() ?? H),
      s = { x, q, t, W, H, B, U: Math.min(W, B * 0.95), v: b.v * (lugn || 0.4), h: b.h * lugn, k: b.k, lugn, slag: q.takt.slag };
    [this.vagen, this.arenan, this.tavlan][q.an].call(this, s);
    if (q.mini) return;
    // samma våg öppnar och stänger alla tre, så att introna hänger ihop
    const ut = Math.max(1 - mjuk(t / 0.7), mjuk((t - q.len + 0.55) / 0.5));
    if (ut > 0) this.vag(x, NATT, W, H, H + 30 - ut * (H + 60), 14, W * 0.9, t * 2);
  },
  // ---------- Delar ----------
  // Kurvor i stället för många små streck: det är lättare för mobilen att fylla
  vag(x, farg, W, H, y, hojd, langd, fas) {
    const varv = fas / 6.283;
    let a = -(varv - Math.floor(varv)) * langd,
      upp = 2 * hojd;
    x.fillStyle = farg;
    x.beginPath();
    x.moveTo(a, H + 2);
    x.lineTo(a, y);
    for (; a < W; a += langd / 2, upp = -upp) x.quadraticCurveTo(a + langd / 4, y + upp, a + langd / 2, y);
    x.lineTo(a, H + 2);
    x.fill();
  },
  // Namnet på en eller två rader, så stort som får plats
  rader(s, maxW, maxH) {
    const { x, q } = s,
      id = [q.n, maxW | 0, maxH | 0, document.fonts?.status].join(); // mät om när typsnittet har laddats
    if (q.rad?.id === id) return q.rad;
    const ord = q.n.split(" "),
      prova = (L) => {
        const n = Math.max(...L.map((l) => l.length)),
          font = (z) =>
            `900 ${n > 8 ? "ultra-condensed" : n > 5 ? "extra-condensed" : n > 3 ? "condensed" : "normal"} ${z}px Anybody, Impact, sans-serif`;
        x.font = font(100);
        const w = Math.max(...L.map((l) => x.measureText(l).width)) || 1,
          z = Math.min((maxW / w) * 100, maxH / (L.length * 0.84));
        return { id, L, z, font: font(z), w: (w * z) / 100, h: z * 0.84 * L.length };
      },
      en = prova([q.n]),
      tva = ord.length > 1 && prova([ord[0], ord.slice(1).join(" ")]);
    return (q.rad = tva && tva.z > en.z * 1.15 ? tva : en);
  },
  // Skriv namnet runt 0,0. f(x, bokstav, nr): egen plats för varje bokstav
  skriv(x, R, rita) {
    x.font = R.font;
    x.textAlign = "left";
    x.textBaseline = "alphabetic";
    let nr = 0;
    R.L.forEach((l, j) => {
      const w = x.measureText(l).width,
        y = (j - (R.L.length - 1) / 2) * R.z * 0.84 + R.z * 0.355;
      for (let i = 0; i < l.length; i++) rita(l[i], x.measureText(l.slice(0, i)).width - w / 2, y, nr++);
    });
  },
  pil(x, a, b, vrid, z, farg, farg2) {
    x.save();
    x.translate(a, b);
    x.rotate(vrid);
    x.scale(z, z);
    // mörk kant först, så att pilen syns mot alla fält
    for (const kant of [8, 0]) {
      const linje = (y1, y2, w, f) => {
        x.strokeStyle = kant ? NATT : f;
        x.lineWidth = w + kant;
        x.beginPath();
        x.moveTo(0, y1);
        x.lineTo(0, y2);
        x.stroke();
      };
      linje(0, -24, 3, "#cfd7ff");
      linje(-22, -46, 10, "#fff");
      linje(-50, -72, 4, "#cfd7ff");
      for (const [m, f] of [
        [-1, farg],
        [1, farg2],
      ]) {
        x.fillStyle = f;
        x.strokeStyle = NATT;
        x.lineWidth = kant;
        x.beginPath();
        x.moveTo(0, -62);
        x.lineTo(19 * m, -77);
        x.lineTo(19 * m, -101);
        x.lineTo(0, -90);
        x.closePath();
        kant ? x.stroke() : x.fill();
      }
    }
    x.restore();
  },

  // ---------- 1. Vågen: havet stiger och namnet surfar ----------
  vagen(s) {
    const { x, q, t, W, H, B, U, v, h, k, slag, lugn } = s,
      upp = mjuk((t - 0.25) / 1.1),
      niva = B * (1.1 - 0.42 * upp) - v * U * 0.05,
      // gult, rosa och vitt blir grumliga mot mörkblått, så de får egna vatten
      [v1, v2, ring] = { 2: ["#ff9d00", "#1f3dff", "#ff9d00"], 4: ["#e0468f", "#8f1457", "#e0468f"], 5: ["#9fb0ff", "#1f3dff", "#9fb0ff"] }[
        q.f
      ] || [mixa(q.c, NATT, 0.3), mixa(q.c, NATT, 0.55), NATT],
      hav = [v1, v2, "#1b2a72", NATT],
      yta = (a, j) => Math.sin((a / (W * (0.95 - j * 0.1))) * 6.283 + t * (1.1 + j * 0.35) * (j % 2 ? -1 : 1) + j * 1.7),
      hojd = U * (0.035 + 0.05 * v);
    x.fillStyle = q.c;
    x.fillRect(0, 0, W, H);
    // solen pumpar i takten
    for (const [j, m] of [
      [0, 0.1],
      [1, 0.2],
      [2, 0.34],
    ]) {
      x.fillStyle = mixa(q.c, j === 2 ? "#ffffff" : ring, j === 2 ? 0.9 : m * (ring === NATT ? 0.8 : 2));
      x.beginPath();
      x.arc(W / 2, B * 0.4, Math.max(0, U * (0.72 - j * 0.2) * upp * (1 + h * 0.07 * (j + 1))), 0, 7);
      x.fill();
    }
    const lager = (j) =>
      this.vag(
        x,
        hav[j],
        W,
        H,
        niva + (B - niva) * j * 0.27,
        hojd * (1 - j * 0.16),
        W * (0.95 - j * 0.1),
        t * (1.1 + j * 0.35) * (j % 2 ? -1 : 1) + j * 1.7,
      );
    // vattnet sprutar där slagen faller
    const stank = (fram) => {
      for (let i = Math.max(0, k - 3); i <= k; i++) {
        if ((i % 2 === 1) !== fram) continue;
        const u = t - slag[i],
          a0 = W * (0.1 + 0.8 * slump(i));
        if (u > 1.3 || t < 0.6 || !lugn) continue;
        for (let p = 0; p < 11; p++) {
          const vx = (p - 5) * U * 0.075,
            vy = -U * (1.15 + 0.75 * slump(i * 20 + p)),
            y = niva + U * 0.06 + vy * u + U * 1.9 * u * u;
          x.fillStyle = p % 3 ? "#fff" : "#cfd7ff";
          x.beginPath();
          x.arc(a0 + vx * u, y, U * (0.011 + 0.017 * slump(p + i * 7)) * (1.1 - u * 0.5), 0, 7);
          x.fill();
        }
      }
    };
    lager(0);
    stank(false);
    lager(1);
    if (t > ROP - 0.25) {
      const R = this.rader(s, W * 0.86, B * 0.34),
        p = studs((t - ROP + 0.25) / 0.6),
        lut = Math.sin(t * 1.3) * 0.05 * (0.5 + v);
      x.save();
      x.translate(W / 2 + Math.sin(t * 0.9) * W * 0.015, niva + U * 0.02 - R.h * 0.36 + (1 - p) * B * 0.7 + yta(W / 2, 1) * hojd);
      x.rotate(lut);
      x.scale(1 + h * 0.045, 1 + h * 0.045);
      x.lineWidth = R.z * 0.15;
      x.strokeStyle = NATT;
      x.fillStyle = "#fff";
      const upp2 = (i) => Math.sin(t * 3.2 - i * 0.7) * R.z * 0.05 * (0.4 + v);
      this.skriv(x, R, (l, a, b, i) => x.strokeText(l, a, b + upp2(i)));
      this.skriv(x, R, (l, a, b, i) => x.fillText(l, a, b + upp2(i)));
      x.restore();
    }
    stank(true);
    // maskoten följer med i sin balja
    const im = this.maskot();
    lager(2);
    if (im && !q.mini) {
      const z = U * 0.27,
        a = W * (1.15 - 0.95 * mjuk((t - 1.2) / 5)) + Math.sin(t * 0.7) * W * 0.05;
      x.save();
      x.translate(a, niva + (B - niva) * 0.72 + yta(a, 2) * hojd - h * U * 0.03);
      x.rotate(Math.sin(t * 2.1) * 0.12);
      x.drawImage(im, -z / 2, -z * 0.72, z, z);
      x.restore();
    }
    lager(3);
  },

  // ---------- 2. Arenan: ljuskäglor, publik och konfetti ----------
  arenan(s) {
    const { x, q, t, W, H, B, U, v, h, k, slag, lugn } = s,
      bak = mixa(NATT, q.c, 0.16),
      pa = mjuk((t - 0.3) / 0.8),
      farger = [q.c, "#ffcb00", "#ffffff", "#1f3dff", "#ff86bf"];
    x.fillStyle = bak;
    x.fillRect(0, 0, W, H);
    // ljusen sveper, och alla pekar på namnet när det smäller in
    const rigg = B * 0.13,
      L = W > 600 ? 7 : 5;
    for (let i = 0; i < L; i++) {
      const a = ((i + 0.5) / L) * W,
        mot = W / 2 + Math.sin(t * (0.9 + (i % 3) * 0.25) + i * 1.9) * W * 0.62,
        sikt = del1(1 - Math.abs(t - ROP) / 0.5),
        b = mot + (W / 2 - mot) * sikt,
        bred = U * (0.16 + 0.07 * h);
      x.globalAlpha = pa * (0.34 + 0.22 * ((k + i) % 2 ? h : 0));
      x.fillStyle = i % 2 ? q.c : i % 4 ? "#ffcb00" : mixa(q.c, "#ffffff", 0.55);
      x.beginPath();
      x.moveTo(a - 5, rigg);
      x.lineTo(a + 5, rigg);
      x.lineTo(b + bred, B * 1.05);
      x.lineTo(b - bred, B * 1.05);
      x.fill();
    }
    x.globalAlpha = 1;
    x.fillStyle = mixa(NATT, "#000000", 0.25);
    x.fillRect(0, rigg - U * 0.035, W, U * 0.03);
    for (let i = 0; i < L; i++) {
      x.fillStyle = (k + i) % 2 || h < 0.3 ? "#fff" : "#ffcb00";
      x.beginPath();
      x.arc(((i + 0.5) / L) * W, rigg, U * 0.03 * (0.5 + pa * 0.5 + h * 0.15), 0, 7);
      x.fill();
    }
    // rökpelare från sidorna på vart fjärde slag
    for (let i = Math.max(0, k - 4); i <= k; i++) {
      const u = t - slag[i];
      if (i % 4 || u > 1.1 || t < 1 || !lugn) continue;
      const hog = B * 0.62 * mjuk(u / 0.25),
        bort = mjuk((u - 0.35) / 0.75);
      for (const a of [W * 0.09, W * 0.91])
        for (let p = 0; p < 9; p++) {
          const m = p / 8;
          x.fillStyle = p % 2 ? "#fff" : "#cfd7ff";
          x.beginPath();
          x.arc(a + Math.sin(p * 2.1 + t * 5) * U * 0.018, B * 0.9 - hog * m, U * (0.02 + 0.055 * m) * (1 - bort), 0, 7);
          x.fill();
        }
    }
    // konfetti
    if (t > ROP && lugn)
      for (let i = 0; i < (q.mini ? 16 : 54); i++) {
        const fart = 0.16 + 0.16 * slump(i + 3),
          y = ((t - ROP) * fart + slump(i) * 1.1) % 1.15;
        if ((t - ROP) * fart + slump(i) * 1.1 < 1.1 && t - ROP < 1.2 && y > (t - ROP) * 1.2) continue;
        x.save();
        x.translate(W * slump(i * 3 + 1) + Math.sin(t * 2 + i) * U * 0.05, y * B - U * 0.05);
        x.rotate(t * (1 + slump(i) * 3) + i);
        x.scale(1, Math.cos(t * 4 + i * 2));
        x.fillStyle = farger[i % 5];
        x.fillRect(-U * 0.016, -U * 0.01, U * 0.032, U * 0.02);
        x.restore();
      }
    // namnet på en sned skylt
    if (t > ROP - 0.12) {
      const R = this.rader(s, W * 0.76, B * 0.26),
        p = mjuk((t - ROP + 0.12) / 0.2),
        z = 1 + (1 - p) * 2.2 + h * 0.055,
        efter = t - ROP,
        sk = lugn && efter > 0 && efter < 0.4 ? (0.4 - efter) * U * 0.06 : 0,
        bw = R.w / 2 + U * 0.07,
        bh = R.h / 2 + U * 0.055;
      x.save();
      x.globalAlpha = p;
      x.translate(W / 2 + Math.sin(t * 90) * sk, B * 0.42 + Math.cos(t * 77) * sk);
      x.rotate(-0.06 + Math.sin(t * 1.1) * 0.015);
      x.scale(z, z);
      for (const [d, f] of [
        [U * 0.035, mixa(NATT, "#000000", 0.35)],
        [0, q.c],
      ]) {
        x.fillStyle = f;
        x.beginPath();
        x.moveTo(-bw + d + U * 0.03, -bh + d);
        x.lineTo(bw + d + U * 0.03, -bh + d);
        x.lineTo(bw + d - U * 0.03, bh + d);
        x.lineTo(-bw + d - U * 0.03, bh + d);
        x.fill();
      }
      x.fillStyle = q.i;
      this.skriv(x, R, (l, a, b) => x.fillText(l, a, b));
      x.restore();
    }
    // publiken hoppar i takten
    const fas = (i) => {
      const a = slag[k] ?? 0,
        b = slag[k + 1] ?? a + 0.5;
      return Math.abs(Math.sin(del1((t - a) / Math.max(0.3, b - a)) * Math.PI + (i % 3) * 0.25));
    };
    for (let r = 0; r < 3; r++) {
      const z = U * (0.05 + r * 0.014),
        n = Math.ceil(W / (z * 2.5)) + 1,
        bas = B * 0.86 + r * z * 1.15,
        f = mixa(mixa(NATT, q.c, 0.42 - r * 0.21), "#ffffff", r ? 0 : 0.06);
      for (let i = 0; i < n; i++) {
        const id = i + r * 40,
          a = (i + (r % 2) * 0.5) * z * 2.5 + (slump(id) - 0.5) * z * 0.6,
          y = bas - fas(id) * z * (0.35 + 0.9 * v) * lugn - slump(id + 9) * z * 0.5,
          typ = slump(id + 77);
        x.fillStyle = x.strokeStyle = f;
        x.lineWidth = z * 0.42;
        if (typ < 0.52) {
          const vift = Math.sin(t * 5 + id) * z * 0.35;
          x.beginPath();
          for (const m of typ < 0.3 ? [-1, 1] : [1]) {
            x.moveTo(a + m * z * 0.7, y + z * 1.7);
            x.lineTo(a + m * z * 1.15 + vift, y - z * 1.1);
          }
          x.stroke();
        }
        if (r === 1 && i % Math.max(3, Math.round(n / 3)) === 1 && !q.mini) {
          // en skylt
          x.beginPath();
          x.moveTo(a, y);
          x.lineTo(a, y - z * 2);
          x.stroke();
          x.save();
          x.translate(a, y - z * 3);
          x.rotate(Math.sin(t * 2.4 + i) * 0.14);
          x.fillStyle = "#fff";
          x.fillRect(-z * 1.7, -z, z * 3.4, z * 2);
          x.fillStyle = NATT;
          x.textAlign = "center";
          x.textBaseline = "middle";
          x.font = `900 condensed ${z * 1.5}px Anybody, Impact, sans-serif`;
          x.fillText("180", 0, z * 0.1);
          x.restore();
          x.fillStyle = f;
        }
        x.beginPath();
        x.arc(a, y, z * 0.78, 0, 7);
        x.fill();
        x.beginPath();
        x.roundRect ? x.roundRect(a - z * 1.15, y + z * 0.85, z * 2.3, z * 5, z * 0.8) : x.rect(a - z * 1.15, y + z * 0.85, z * 2.3, z * 5);
        x.fill();
      }
    }
    x.fillStyle = NATT;
    x.fillRect(0, B, W, H - B);
  },

  // ---------- 3. Tavlan: den snurrar, pilarna sitter och bokstäverna hoppar ----------
  tavlan(s) {
    const { x, q, t, W, H, B, U, v, h, k, slag, lugn } = s,
      mork = mixa(q.c, NATT, 0.62),
      cy = B * 0.46,
      skak = (a) => {
        const u = t - a;
        return u > 0 && u < 0.22 ? (0.22 - u) * U * 0.1 * lugn : 0;
      },
      // tre pilar före namnet, sedan en på vartannat slag
      P = [0.45, 0.75, 1.05].map((a, i) => ({ a, i })).concat(slag.flatMap((a, i) => (a > 2.2 && i % 2 === 0 ? [{ a, i: i + 5 }] : [])));
    const nu = P.filter((p) => t > p.a - 0.16 && t < p.a + 3.2),
      sk = nu.reduce((m, p) => m + skak(p.a), 0) + skak(ROP) * 1.6;
    x.fillStyle = mork;
    x.fillRect(0, 0, W, H);
    x.save();
    x.translate(W / 2 + Math.sin(t * 80) * sk, cy + Math.cos(t * 67) * sk);
    const R0 = Math.max(W * 0.5, Math.min(Math.hypot(W / 2, B / 2), W * 0.74)) * (0.35 + 0.65 * studs(t / 0.8)) * (1 + 0.035 * h);
    x.save();
    x.rotate(t * 0.22 + 0.16 * Math.floor(k / 4) * lugn + (k % 4 === 0 ? (mjuk((t - (slag[k] ?? 0)) / 0.3) - 1) * 0.16 * lugn : 0));
    const ring = (r1, r2, f) => {
      for (let i = 0; i < 20; i++) {
        x.fillStyle = f(i);
        x.beginPath();
        x.arc(0, 0, r1 * R0, i * 0.31416, (i + 1) * 0.31416 + 0.004);
        x.arc(0, 0, r2 * R0, (i + 1) * 0.31416 + 0.004, i * 0.31416, true);
        x.fill();
      }
    };
    const ljus = mixa(q.c, "#ffffff", 0.82),
      tand = (i) => h > 0.25 && (i * 7 + k * 3) % 20 < 2;
    x.fillStyle = NATT;
    x.beginPath();
    x.arc(0, 0, R0 * 1.07, 0, 7);
    x.fill();
    ring(0.93, 0.1, (i) => (tand(i) ? "#ffcb00" : i % 2 ? NATT : q.c));
    ring(1, 0.92, (i) => (i % 2 ? q.c : ljus));
    ring(0.62, 0.54, (i) => (i % 2 ? q.c : ljus));
    x.fillStyle = ljus;
    x.beginPath();
    x.arc(0, 0, R0 * 0.12, 0, 7);
    x.fill();
    x.fillStyle = q.c === "#e4002b" ? NATT : "#e4002b";
    x.beginPath();
    x.arc(0, 0, R0 * 0.055, 0, 7);
    x.fill();
    x.restore();
    for (const p of nu) {
      const u = t - p.a,
        // över eller under namnet, aldrig mitt i det
        sida = p.i % 2 ? 1 : -1,
        a = (slump(p.i * 5) - 0.5) * W * 0.66,
        b = sida * B * (0.2 + 0.1 * slump(p.i * 9)) + (sida > 0 ? U * 0.04 : 0),
        in_ = del1((u + 0.16) / 0.16),
        vrid = 0.5 + 0.35 * slump(p.i);
      if (u > 0 && u < 0.5) {
        x.strokeStyle = "#fff";
        x.lineWidth = U * 0.02 * (1 - u * 2);
        x.beginPath();
        x.arc(a, b, U * 0.3 * mjuk(u * 2), 0, 7);
        x.stroke();
      }
      const ner = mjuk((u - 2.8) / 0.4); // ramlar ur
      x.globalAlpha = 1 - ner;
      this.pil(
        x,
        a + (1 - in_) * U * 0.8,
        b - (1 - in_) * U * 0.9 + ner * U * 0.3,
        vrid + (u > 0 ? Math.sin(u * 45) * 0.16 * Math.exp(-u * 7) : 0),
        (U / 330) * (1 + (1 - in_) * 1.6),
        q.c === "#ffcb00" ? "#1f3dff" : "#ffcb00",
        "#fff",
      );
      x.globalAlpha = 1;
    }
    // bokstäverna kommer en och en
    const R = this.rader(s, W * 0.84, B * 0.27),
      n = R.L.join("").length,
      kom = (i) => studs((t - 0.5 - (i / n) * (ROP - 0.6)) / 0.28),
      hopp = (i) => -Math.max(0, Math.sin(t * 7 - i * 0.9)) * R.z * 0.11 * (0.25 + v) * lugn - h * R.z * 0.05;
    x.scale(1 + h * 0.04, 1 + h * 0.04);
    for (const stryk of [1, 0])
      this.skriv(x, R, (l, a, b, i) => {
        const p = kom(i);
        if (p < 0.08) return;
        x.save();
        x.translate(a + R.z * 0.3, b - R.z * 0.3 + hopp(i));
        x.scale(p, p);
        x.rotate((1 - p) * 0.6 + Math.sin(t * 2 + i) * 0.03);
        x.lineWidth = R.z * 0.2;
        x.strokeStyle = NATT;
        x.fillStyle = "#fff";
        stryk ? x.strokeText(l, -R.z * 0.3, R.z * 0.3) : x.fillText(l, -R.z * 0.3, R.z * 0.3);
        x.restore();
      });
    x.restore();
    this.vag(x, NATT, W, H, B, U * (0.014 + 0.02 * v), W * 0.9, t * 1.5);
  },
  // Maskoten ur loggan, som bild
  maskot() {
    if (this.im) return this.im.ok ? this.im : null;
    const g = document.querySelector("#logo svg");
    if (!g) return null;
    const k = g.cloneNode(true),
      A = [...g.querySelectorAll("*")];
    // färgerna kommer från sidans stil, som bilden inte ser
    [...k.querySelectorAll("*")].forEach((e, i) => {
      const s = getComputedStyle(A[i]);
      for (const p of ["fill", "stroke", "stroke-width", "opacity"]) e.style.setProperty(p, s.getPropertyValue(p));
      e.style.animation = "none";
    });
    k.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    k.setAttribute("width", 400);
    k.setAttribute("height", 400);
    const im = (this.im = new Image());
    im.onload = () => (im.ok = true);
    im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(k));
    return null;
  },
};
