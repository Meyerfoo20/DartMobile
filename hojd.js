// ===== Höjdpunkterna: en kort film med matchens bästa rundor =====
// Byggs av den sparade matchen, så den går att göra för alla matcher i 501, 301, 701 och cricket. Hade rundan kamera sparas en
// stillbild på tavlan medan matchen pågår (bara i minnet, bara tavlan). Annars ritas tavlan, och pilarna flyger in.
const Hojd = {
  foto: new Map(), // "matchens id/leg/runda" -> {b: bilden, P: var pilarna syns, v: hur bra rundan var}
  KVAR: 8,
  varde: (X, r, ut) => (X ? r.sum + (ut ? 50 + r.sum / 2 : 0) : r.marks * 20),
  // Rundan är klar: ta en bild på tavlan innan pilarna hämtas
  async ta(c) {
    const M = S.match;
    if (!stream || notMe() || MODES[M.game] || c.bust || Net.remote) return;
    const t = M.turns[c.ti],
      v = this.varde(c.X, c, c.win >= 0),
      id = `${M.id}/${M.done.length}/${c.ti}`;
    if (!t.d.length || t.d.some((d) => d.m && !d.c)) return;
    const svag = [...this.foto].filter(([k]) => k.startsWith(M.id + "/")).sort((a, b) => a[1].v - b[1].v);
    if (c.win < 0 && (v < 40 || (svag.length >= this.KVAR && svag[0][1].v >= v))) return;
    const cv = tavelbild(600, 1.25);
    if (!cv) return;
    const P = t.d.map((d) => d.c && tavelbild.at(d.c[0], d.c[1])),
      b = await jpeg(cv, 0.8);
    if (!b) return;
    for (const k of this.foto.keys()) if (!k.startsWith(M.id + "/")) this.foto.delete(k);
    if (svag.length >= this.KVAR) this.foto.delete(svag[0][0]);
    this.foto.set(id, { b, P, v });
  },
  // De bästa rundorna i tidsordning. Den som avgjorde matchen kommer alltid sist.
  valj(R) {
    if (!R || MODES[R.game] || R.names.length < 2 || !(R.won >= 0)) return [];
    const L = [];
    R.legs.forEach((l, li) => {
      const turns = unpack(l.t),
        c = calc(R, turns);
      for (const r of c.rows) {
        const ut = c.win >= 0 && r === c.rows.at(-1),
          d = turns[r.ti].d.slice(0, 3);
        if (r.bust || (!ut && (c.X ? r.sum < 26 : r.marks < 3))) continue;
        L.push({
          li,
          ti: r.ti,
          p: r.p,
          sum: r.sum,
          marks: r.marks,
          rem: r.rem,
          X: c.X,
          ut,
          d,
          v: this.varde(c.X, r, ut),
          sist: ut && li === R.legs.length - 1,
        });
      }
    });
    const sist = L.filter((q) => q.sist),
      rest = L.filter((q) => !q.sist)
        .sort((a, b) => b.v - a.v)
        .slice(0, 4);
    return rest.length + sist.length < 2 ? [] : [...rest, ...sist].sort((a, b) => a.li - b.li || a.ti - b.ti);
  },
  finns: (R) => Hojd.valj(R).length > 1,
};
// Var pilen sitter på tavlan, 1 är dubbelringens ytterkant
function pilPlats(d, i) {
  if (d.c) return d.c;
  const a =
      (d.n === 25 || !d.m ? slump(i + d.n) * 20 : ORDER.indexOf(d.n)) * 0.314159 + (d.n === 25 ? 0 : (slump(i * 7 + d.n) - 0.5) * 0.16),
    r = !d.m
      ? 1.13
      : d.n === 25
        ? d.m === 2
          ? 0.015
          : 0.065
        : d.m === 3
          ? 0.606
          : d.m === 2
            ? 0.976
            : 0.79 + (slump(i * 3 + d.n) - 0.5) * 0.16;
  return [r * Math.sin(a), -r * Math.cos(a)];
}
// Tavlan, ritad en gång
function ritadTavla() {
  const W = 1000,
    c = Object.assign(document.createElement("canvas"), { width: W, height: W }),
    x = c.getContext("2d"),
    R = W * 0.4;
  x.fillStyle = "#1b2a72";
  x.fillRect(0, 0, W, W);
  x.translate(W / 2, W / 2);
  const rund = (r, f) => {
      x.fillStyle = f;
      x.beginPath();
      x.arc(0, 0, r * R, 0, 7);
      x.fill();
    },
    ring = (r1, r2, f) => {
      for (let i = 0; i < 20; i++) {
        const a = (i - 5.5) * 0.314159;
        x.fillStyle = f(i);
        x.beginPath();
        x.arc(0, 0, r1 * R, a, a + 0.3155);
        x.arc(0, 0, r2 * R, a + 0.3155, a, true);
        x.fill();
      }
    };
  rund(1.24, NATT);
  ring(1, 0.09, (i) => (i % 2 ? "#f2f2f2" : "#101010"));
  ring(1, 0.953, (i) => (i % 2 ? "#00824a" : "#e4002b"));
  ring(0.629, 0.582, (i) => (i % 2 ? "#00824a" : "#e4002b"));
  rund(0.094, "#00824a");
  rund(0.037, "#e4002b");
  x.fillStyle = "#fff";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.font = `900 ${R * 0.13}px Anybody, Impact, sans-serif`;
  ORDER.forEach((n, i) => x.fillText(n, 1.125 * R * Math.sin(i * 0.314159), -1.125 * R * Math.cos(i * 0.314159)));
  return { cv: c, at: ([a, b]) => [W / 2 + a * R, W / 2 + b * R] };
}

class HojdFilm {
  // R: matchen, f: spelarnas flights
  constructor(R, f) {
    this.R = R;
    this.F = R.names.map((_, i) => flightColor(f?.[i] ?? (R.lag ? i % 2 : i)));
    this.q = resultat(R);
    let t = 2500;
    this.K = Hojd.valj(R).map((k) => {
      const hel = !!k.d[0].v,
        a = t,
        slag = hel ? [700] : k.d.map((_, i) => 620 + i * 620),
        dur = slag.at(-1) + (k.ut || k.sum >= 140 ? 1750 : 1350);
      t += dur;
      return { ...k, hel, a, dur, b: t, slag };
    });
    this.end = t;
    this.dur = t + 3600;
    this.still = t + 2400;
    this.namn = "treble-hojdpunkter";
    this.vem = (i) => lagNamn(R, i);
    // ljudet: musik hela vägen, speakern ropar summan och publiken svarar
    this.ljud = [{ t: 0, k: "match", g: 0.42, musik: 1 }];
    for (const k of this.K) {
      const e = k.a + k.slag.at(-1) + 180;
      if (k.X) this.ljud.push({ t: e, s: "c" + k.sum, g: 1 });
      this.ljud.push({ t: e, k: k.ut || k.sum >= 140 || k.marks > 6 ? "crowd-big" : "crowd-small", g: 0.4 });
    }
    this.ljud.push({ t: this.end + 200, k: "crowd-big", g: 0.5 });
  }
  async load() {
    this.logo = await bild("icon-192.png");
    await typsnitt();
    this.T = ritadTavla();
    for (const k of this.K) {
      const f = Hojd.foto.get(`${this.R.id}/${k.li}/${k.ti}`);
      if (f && !k.hel && f.P.length === k.d.length && f.P.every(Boolean)) {
        k.im = await createImageBitmap(f.b).catch(() => null);
        k.P = f.P;
      }
      if (!k.im) k.P = k.d.map((d, i) => this.T.at(pilPlats(d, k.ti * 3 + i)));
    }
  }
  draw(x, t) {
    const W = 720,
      H = 1280;
    x.textAlign = "left";
    x.textBaseline = "alphabetic";
    const i = this.K.findIndex((k) => t < k.b);
    if (t < this.K[0].a) this.start(x, t, W, H);
    else if (i < 0) this.slut(x, t - this.end, W, H);
    else this.runda(x, this.K[i], t - this.K[i].a, W, H, i);
    // vågen mellan klippen, i nästa spelares färg
    const byten = [...this.K.map((k) => [k.a, this.F[k.p].c]), [this.end, this.F[this.q.order[0]].c]];
    for (const [b, c] of byten) {
      const u = (t - b + 260) / 520;
      if (u <= 0 || u >= 1) continue;
      const topp = u < 0.5 ? H + 40 - mjuk(u * 2) * (H + 90) : -50,
        bot = u < 0.5 ? H + 60 : H + 40 - mjuk((u - 0.5) * 2) * (H + 100);
      x.save();
      x.beginPath();
      x.rect(0, 0, W, Math.max(0, bot));
      x.clip();
      vag(x, 0, topp, W, 36, t / 300, c);
      x.fillStyle = c;
      x.fillRect(0, topp + 30, W, H);
      x.restore();
    }
  }
  // Namnen slår in från var sitt håll
  start(x, t, W, H) {
    const { q, R } = this,
      a = 0,
      b = 1,
      in1 = studs((t - 150) / 500),
      in2 = studs((t - 500) / 500);
    const A = this.F[a],
      B = this.F[b],
      fler = !R.lag && R.names.length > 2;
    x.fillStyle = A.c;
    x.fillRect(0, 0, W, H);
    vag(x, 0, 620, W, 44, t / 700, B.c);
    x.fillStyle = B.c;
    x.fillRect(0, 660, W, H);
    x.drawImage(this.logo, 40, 60, 64, 64);
    x.fillStyle = A.i;
    text(x, "Höjdpunkter", 122, 108, 44, 420);
    x.font = `600 34px "Familjen Grotesk", sans-serif`;
    x.fillText(`${gname(R.game)}, ${day(R.date)}`, 42, 190);
    const stor = (s, y, c, dx) => {
      x.fillStyle = c;
      text(x, s, 40 + dx, y, 150, W - 80);
    };
    stor(this.vem(a), 540, A.i, -(1 - in1) * W);
    x.save();
    stor(fler ? listed(R.names.slice(1)) : this.vem(b), 850, B.i, (1 - in2) * W);
    x.restore();
    if (t > 1000) {
      const z = studs((t - 1000) / 350);
      x.save();
      x.translate(W - 120, 640);
      x.rotate(-0.1);
      x.scale(z, z);
      x.fillStyle = NATT;
      x.beginPath();
      x.arc(0, 0, 74, 0, 7);
      x.fill();
      x.fillStyle = "#fff";
      x.textAlign = "center";
      text(x, "mot", 0, 15, 48, 120);
      x.restore();
    }
    x.textAlign = "left";
  }
  runda(x, k, t, W, H) {
    const C = this.F[k.p],
      Y = 280,
      B = 720,
      S0 = k.im ? k.im.width : this.T.cv.width,
      n = k.slag.length,
      klar = k.slag.at(-1),
      nu = Math.max(
        0,
        k.slag.findLastIndex((s) => t >= s - 420),
      ),
      u = mjuk((t - k.slag[nu] + 420) / 420),
      fore = nu ? k.P[nu - 1] : [S0 / 2, S0 / 2],
      ut = mjuk((t - klar - 250) / 500), // zooma ut och visa hela rundan
      mal = k.P[Math.min(nu, k.P.length - 1)],
      z = k.hel ? 1 : ((nu ? 1.75 : 1 + 0.75 * u) - (nu ? 0.3 * Math.sin(Math.PI * u) : 0)) * (1 - ut) + 1.12 * ut,
      s = S0 / z,
      mitt = (j) => (fore[j] + (mal[j] - fore[j]) * u) * (1 - ut) + (S0 / 2) * ut,
      lim = (v) => Math.max(0, Math.min(S0 - s, v - s / 2)),
      ox = lim(mitt(0)),
      oy = lim(mitt(1)),
      pa = (p) => [((p[0] - ox) / s) * B, Y + ((p[1] - oy) / s) * B],
      slagT = t - k.slag[nu],
      sk = slagT > 0 && slagT < 160 ? (1 - slagT / 160) * 9 : 0;
    x.fillStyle = NATT;
    x.fillRect(0, 0, W, H);
    x.save();
    x.beginPath();
    x.rect(0, Y, W, B);
    x.clip();
    x.translate(Math.sin(t) * sk, Math.cos(t * 1.3) * sk);
    x.drawImage(k.im || this.T.cv, ox, oy, s, s, 0, Y, B, B);
    if (!k.hel)
      k.P.forEach((p, j) => {
        const v = t - k.slag[j];
        if (v < -160) return;
        const [a, b] = pa(p),
          f = Math.max(0, Math.min(1, (v + 160) / 160)),
          i2 = C.c === "#ffcb00" ? "#1f3dff" : "#ffcb00";
        if (!k.im)
          Scen.pil(
            x,
            a + (1 - f) * 360,
            b - (1 - f) * 420,
            0.55 + 0.3 * slump(j + k.ti) + (v > 0 ? Math.sin(v / 22) * 0.14 * Math.exp(-v / 130) : 0),
            1.15 * z * (1 + (1 - f) * 1.4) * 0.9,
            i2,
            "#fff",
          );
        if (v > 0 && v < 520) {
          x.strokeStyle = "#fff";
          x.lineWidth = 12 * (1 - v / 520);
          x.beginPath();
          x.arc(a, b, 24 + 110 * mjuk(v / 520), 0, 7);
          x.stroke();
        }
        if (k.im && v > 0) {
          // på bilden syns alla pilar hela tiden: ringa in den som räknas
          x.strokeStyle = NATT;
          x.lineWidth = 12;
          x.beginPath();
          x.arc(a, b, 30, 0, 7);
          x.stroke();
          x.strokeStyle = "#ffcb00";
          x.lineWidth = 6;
          x.stroke();
        }
      });
    x.restore();
    // namnet och summan
    x.fillStyle = C.c;
    x.fillRect(0, 0, W, Y);
    vag(x, 0, Y, W, 26, t / 900, C.c, 1);
    x.fillStyle = C.i;
    const sum = k.X ? (k.hel ? Math.round(k.sum * mjuk(t / 700)) : k.d.reduce((v, d, j) => v + (t >= k.slag[j] ? val(d) : 0), 0)) : k.marks,
      visa = k.X || t >= klar;
    text(x, this.R.names[k.p], 40, 118, 64, 315);
    x.font = `600 30px "Familjen Grotesk", sans-serif`;
    const legs = this.R.legs.length > 1 ? `Leg ${k.li + 1}. ` : "";
    x.fillText(
      legs + (k.X ? (k.ut ? `Går ut på ${k.sum}` : `${k.rem} kvar`) : k.ut ? "Stänger allt" : k.marks === 1 ? "märke" : "märken"),
      42,
      172,
    );
    x.textAlign = "right";
    if (visa) text(x, String(sum), W - 40, 176, 150, 310);
    x.textAlign = "left";
    // pilarna
    if (!k.hel)
      for (let j = 0; j < 3; j++) {
        const d = k.d[j],
          on = d && t >= k.slag[j],
          upp = on ? Math.max(0, 1 - (t - k.slag[j]) / 220) : 0;
        x.fillStyle = on ? C.c : "#27357f";
        x.fillRect(40 + j * 220, 1046 - upp * 18, 200, 104);
        if (!on) continue;
        x.fillStyle = C.i;
        x.textAlign = "center";
        text(x, lab(d), 140 + j * 220, 1118 - upp * 18, 58, 180);
        x.textAlign = "left";
      }
    x.drawImage(this.logo, 40, 1184, 60, 60);
    x.fillStyle = "#fff";
    text(x, "treble.se", 116, 1228, 38, 400);
    // summan smäller in över tavlan
    const e = t - klar - 300;
    if (e > 0) {
      const p = mjuk(e / 170),
        str = k.X ? String(k.sum) : "x" + k.marks;
      x.save();
      x.globalAlpha = p;
      x.translate(W / 2, Y + B / 2 + 60);
      x.rotate(-0.07);
      x.scale(1 + (1 - p) * 1.8, 1 + (1 - p) * 1.8);
      x.textAlign = "center";
      x.lineJoin = "round";
      x.font = `900 300px Anybody, Impact, sans-serif`;
      const w = x.measureText(str).width;
      if (w > W - 110) x.font = `900 ${(300 * (W - 110)) / w}px Anybody, Impact, sans-serif`;
      x.lineWidth = 46;
      x.strokeStyle = NATT;
      x.strokeText(str, 0, 50);
      x.fillStyle = "#fff";
      x.fillText(str, 0, 50);
      if (k.ut) {
        x.fillStyle = C.c;
        x.fillRect(-170, 92, 340, 92);
        x.fillStyle = C.i;
        text(x, k.sist ? "Match!" : "Leg!", 0, 160, 66, 320);
      }
      x.restore();
    }
  }
  slut(x, t, W, H) {
    const { q, R } = this,
      C = this.F[q.order[0]],
      in1 = (d) => studs((t - d) / 420);
    x.fillStyle = C.c;
    x.fillRect(0, 0, W, H);
    x.strokeStyle = NATT;
    x.globalAlpha = 0.12;
    for (const [r, w] of [
      [430, 52],
      [262, 44],
    ])
      for (let i = 0; i < 10; i++) {
        x.lineWidth = w;
        x.beginPath();
        x.arc(W - 60, 420, r, (i * Math.PI) / 5 + t / 4000, (i * Math.PI) / 5 + t / 4000 + Math.PI / 10);
        x.stroke();
      }
    x.globalAlpha = 1;
    x.fillStyle = C.i;
    const rad = (s, y, z, d) => {
      const p = in1(d);
      if (p > 0) text(x, s, 46 - (1 - p) * W, y, z, W - 92);
    };
    rad(q.name, 250, 130, 200);
    x.font = `600 40px "Familjen Grotesk", sans-serif`;
    if (t > 450) x.fillText("vinner matchen", 50, 318);
    rad(q.big, 560, q.big.length > 5 ? 180 : 250, 500);
    vag(x, 0, 690, W, 36, t / 700, NATT);
    x.fillStyle = NATT;
    x.fillRect(0, 720, W, H);
    // siffrorna
    const n = q.order.length,
      cw = n > 2 ? 118 : 160,
      kol = (j) => W - 46 - (n - 1 - j) * cw;
    x.textAlign = "right";
    q.order.forEach((i, j) => {
      x.fillStyle = this.F[i].c;
      x.fillRect(kol(j) - cw + 18, 826, cw - 18, 8);
      x.fillStyle = "#fff";
      x.font = `600 ${n > 2 ? 22 : 27}px "Familjen Grotesk", sans-serif`;
      let s = R.names[i];
      while (x.measureText(s).width > cw - 18 && s.length > 3) s = s.slice(0, -2) + "…";
      x.fillText(s, kol(j), 812);
    });
    q.rows.slice(0, 4).forEach(([tx, V], r) => {
      if (t < 800 + r * 160) return;
      const y = 896 + r * 68;
      x.textAlign = "left";
      x.fillStyle = "#cfd7ff";
      x.font = `600 31px "Familjen Grotesk", sans-serif`;
      x.fillText(tx, 46, y);
      x.textAlign = "right";
      x.fillStyle = "#fff";
      q.order.forEach((i, j) => text(x, String(V[i]), kol(j), y + 3, 40, cw - 18));
    });
    x.textAlign = "left";
    x.drawImage(this.logo, 46, 1178, 64, 64);
    x.fillStyle = "#fff";
    text(x, "treble.se", 126, 1224, 42, 400);
  }
}
