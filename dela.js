// ===== Dela resultatet som bild, och reprisen som video =====
// Bilden är stående (1080 x 1920), så att den passar i en händelse på Instagram och Snapchat.
const flightColor = (n) => {
  const e = document.createElement("i");
  e.className = "f" + cleanInt(n, 0, 5);
  document.body.append(e);
  const q = getComputedStyle(e),
    v = (k) => q.getPropertyValue(k).trim(),
    c = v("--c"),
    i = v("--i");
  e.remove();
  return { c, i: i.startsWith("#") ? i : "#0f1b57" };
};
const bild = (src) =>
  new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = no;
    i.src = src;
  });
const typsnitt = () =>
  Promise.all(["900 100px Anybody", '600 40px "Familjen Grotesk"'].map((f) => document.fonts.load(f, "Treble 180 åäö"))).catch(() => {});
// En rad med siffertypsnittet, som krymper tills den får plats
function text(x, s, a, b, size, max) {
  x.font = `900 ${size}px Anybody, Impact, sans-serif`;
  const w = x.measureText(s).width;
  if (w > max) x.font = `900 ${(size * max) / w}px Anybody, Impact, sans-serif`;
  x.fillText(s, a, b);
}
// En våg med platt botten. down: vågen hänger nedåt från y i stället
function vag(x, a, y, w, h, ph, c, down) {
  x.fillStyle = c;
  x.beginPath();
  x.moveTo(a, y);
  for (let i = 0; i <= 48; i++) x.lineTo(a + (w * i) / 48, y + (h / 2 + (h / 2) * Math.sin(i / 3.82 + ph * 2)));
  x.lineTo(a + w, down ? y - 1 : y + h + 2);
  x.lineTo(a, down ? y - 1 : y + h + 2);
  x.fill();
}
// Vad bilden ska visa, från en sparad match
function resultat(R) {
  const P = R.names.map((_, i) => {
      const a = blank();
      R.legs.forEach((l) => addLeg(a, R, l, i));
      return a;
    }),
    X = isX01(R.game),
    w = R.won,
    solo = R.names.length === 1,
    legs = R.names.map((_, i) => R.legs.filter((l) => samma(R, l.w, i)).length),
    count = R.needS > 1 ? R.sets : R.needL > 1 ? legs : null,
    // vinnaren först, i lag vinnarlaget
    order = [w, ...(R.lag ? [(w + 2) % 4, (w + 1) % 4, (w + 3) % 4] : R.names.keys())].filter((v, i, A) => v >= 0 && A.indexOf(v) === i),
    last = R.legs.at(-1);
  let big, sub;
  if (solo) {
    const [v, t] = MODES[R.game]?.result?.(calc(R, unpack(last.t)).P[0]) || [R.score?.[0] ?? "", `poäng i ${gname(R.game)}`];
    big = String(v);
    sub = t;
  } else if (count) {
    big = (R.lag ? [order[0], order[2]] : order).map((i) => count[i]).join("–");
    sub = `${R.needS > 1 ? "i set" : "i leg"}, ${gname(R.game)}`;
  } else if (X) {
    const n = last.t.filter((t) => samma(R, t[0], w)).reduce((s, t) => s + t[1].reduce((q, d) => q + (d[4] || 1), 0), 0);
    big = String(n);
    sub = `pilar i ${gname(R.game)}`;
  } else {
    big = String(R.score?.[w] ?? legs[w]);
    sub = R.score ? `poäng i ${gname(R.game)}` : `leg i ${gname(R.game)}`;
  }
  const rows = X
    ? [
        ["Snitt", P.map((a) => nr(avg(a)))],
        ["Högsta runda", P.map((a) => a.hi || "–")],
        ["Högsta utgång", P.map((a) => a.hiOut || "–")],
        ...(P.some((a) => a.b[5]) ? [["180", P.map((a) => a.b[5])]] : [["100 eller mer", P.map((a) => a.b[3] + a.b[4])]]),
      ]
    : R.game === "cricket"
      ? [["Märken per runda", P.map((a) => nr(a.rounds ? a.marks / a.rounds : null, 2))]]
      : solo || !R.score
        ? []
        : [["Poäng", R.score.map((v) => v ?? "–")]];
  return { R, solo, order, big, sub, rows, name: lagNamn(R, Math.max(0, w)) };
}
async function resultBild(R, flights) {
  await typsnitt();
  const q = resultat(R),
    logo = await bild("icon-192.png"),
    W = 1080,
    H = 1920,
    cv = Object.assign(document.createElement("canvas"), { width: W, height: H }),
    x = cv.getContext("2d"),
    F = q.order.map((i) => flightColor(flights?.[i] ?? i)),
    C = F[0] || flightColor(0),
    Y = q.rows.length ? 1130 : 1360;
  x.fillStyle = "#0f1b57";
  x.fillRect(0, 0, W, H);
  x.fillStyle = C.c;
  x.fillRect(0, 0, W, Y);
  // en stor dartring i bakgrunden, samma färg men lite mörkare
  x.save();
  x.beginPath();
  x.rect(0, 0, W, Y + 30);
  x.clip();
  x.globalAlpha = C.i === "#fff" ? 0.13 : 0.09;
  x.strokeStyle = "#0f1b57";
  for (const [r, w] of [
    [640, 74],
    [390, 62],
  ])
    for (let i = 0; i < 10; i++) {
      x.lineWidth = w;
      x.beginPath();
      x.arc(W - 90, Y - 300, r, (i * Math.PI) / 5 + 0.16, (i * Math.PI) / 5 + 0.16 + Math.PI / 10);
      x.stroke();
    }
  x.restore();
  vag(x, 0, Y, W, 46, 0.4, C.c, 1);
  x.fillStyle = C.i;
  x.drawImage(logo, 80, 214, 96, 96);
  text(x, "Treble", 200, 284, 66, 500);
  x.textAlign = "right";
  x.font = `600 40px "Familjen Grotesk", sans-serif`;
  x.fillText(day(R.date), W - 80, 280);
  x.textAlign = "left";
  text(x, q.name, 76, 500, 150, W - 150);
  x.font = `600 52px "Familjen Grotesk", sans-serif`;
  const rest = R.lag ? [lagNamn(R, q.order[2])] : q.order.slice(1).map((i) => R.names[i]);
  let line = q.solo ? gname(R.game) : `vann mot ${rest.join(", ")}`;
  while (x.measureText(line).width > W - 160 && line.length > 8) line = line.slice(0, -2).trimEnd() + "…";
  x.fillText(line, 80, 584);
  text(x, q.big, 66, 950, q.big.length > 5 ? 260 : 380, W - 140);
  x.font = `600 52px "Familjen Grotesk", sans-serif`;
  x.fillText(q.sub, 80, 1040);
  if (q.rows.length) {
    // siffrorna: en spalt per spelare, vinnaren först
    const n = q.order.length,
      cw = n > 3 ? 158 : n > 2 ? 190 : 214,
      col = (k) => W - 80 - (n - 1 - k) * cw;
    let y = 1262;
    x.textAlign = "right";
    q.order.forEach((i, k) => {
      x.fillStyle = F[k].c;
      x.fillRect(col(k) - cw + 26, y + 16, cw - 26, 10);
      x.fillStyle = "#fff";
      x.font = `600 ${n > 2 ? 30 : 36}px "Familjen Grotesk", sans-serif`;
      let s = R.names[i];
      while (x.measureText(s).width > cw - 26 && s.length > 3) s = s.slice(0, -2) + "…";
      x.fillText(s, col(k), y);
    });
    for (const [t, V] of q.rows) {
      y += 98;
      x.textAlign = "left";
      x.fillStyle = "#cfd7ff";
      x.font = `600 44px "Familjen Grotesk", sans-serif`;
      x.fillText(t, 80, y);
      x.textAlign = "right";
      x.fillStyle = "#fff";
      q.order.forEach((i, k) => text(x, String(V[i]), col(k), y + 4, 58, cw - 26));
    }
    x.textAlign = "left";
  }
  x.fillStyle = "#fff";
  text(x, "treble.se", 80, 1782, 54, 500);
  x.fillStyle = "#cfd7ff";
  x.font = `600 38px "Familjen Grotesk", sans-serif`;
  x.textAlign = "right";
  x.fillText("Mobilen räknar pilarna", W - 80, 1780);
  return cv;
}

const Dela = {
  // R: matchen, rep: reprisen. Finns båda går det att välja.
  // Höjdpunkterna går att göra av alla matcher som har några bra rundor.
  async open(R, rep, tab) {
    stopAuto();
    Sound.unlock();
    const hoj = !!R && Hojd.finns(R);
    Object.assign(this, { R, rep, hoj, tab: tab === "hoj" && hoj ? tab : rep ? "rep" : "bild", file: null });
    $("dela").showModal();
    this.show();
  },
  async show() {
    const { R, rep, tab } = this,
      id = (this.job = {});
    this.stop();
    this.file = null;
    const T = [this.hoj && ["Filmen", "hoj"], rep && ["Reprisen", "rep"], R && ["Resultatet", "bild"]].filter(Boolean);
    $("dseg").hidden = T.length < 2;
    $("dseg").innerHTML = segs(T, tab);
    $("drad").hidden = tab !== "rep";
    $("dgo").disabled = true;
    $("dgo").textContent = tab !== "bild" ? "Gör videon …" : "Gör bilden …";
    $("dinfo").className = "";
    $("dinfo").textContent = "";
    const cv = $("dcv"),
      x = cv.getContext("2d"),
      F = R && S.match?.id === R.id ? R.names.map((_, i) => fl(i)) : null;
    try {
      if (tab === "bild") {
        const b = await resultBild(R, F);
        if (this.job !== id) return;
        cv.width = b.width;
        cv.height = b.height;
        x.drawImage(b, 0, 0);
        const png = await new Promise((ok) => b.toBlob(ok, "image/png"));
        this.ready(id, ["treble-resultat.png", png], "Dela bilden");
      } else await this.film(id, cv, x, tab === "hoj" ? new HojdFilm(R, F) : new Film(rep));
    } catch (e) {
      if (this.job !== id) return;
      console.warn(e);
      $("dinfo").textContent = tab !== "bild" ? "Filmen gick inte att visa." : "Bilden gick inte att göra.";
      $("dgo").textContent = "Dela";
    }
  },
  ready(id, file, t) {
    if (this.job !== id) return;
    this.file = file;
    $("dgo").disabled = false;
    $("dgo").textContent = t;
  },
  // Filmen spelas upp i rutan. Första varvet spelas den in samtidigt.
  async film(id, cv, x, F) {
    await F.load();
    if (this.job !== id) return;
    cv.width = 720;
    cv.height = 1280;
    F.draw(x, 0);
    const mime =
        window.MediaRecorder && cv.captureStream
          ? [
              "video/mp4;codecs=avc1.42E01F,mp4a.40.2",
              "video/mp4;codecs=avc1.42E01F,opus",
              "video/mp4",
              "video/webm;codecs=vp9,opus",
              "video/webm",
            ].find((m) => MediaRecorder.isTypeSupported(m))
          : "",
      snart = (p) => Promise.race([Promise.resolve(p).catch(() => null), nap(2500)]), // hellre en tyst film än ingen
      ljud = await Promise.all(F.ljud.map(async (q) => ({ ...q, b: await snart(q.s ? Sound.clip(q.s) : Sound.file(q.k)) })));
    if (this.job !== id) return;
    let t0 = performance.now(),
      rec = null,
      parts = [],
      nasta = 0; // nästa ljud på tur
    const c = Sound.ctx,
      out = c?.state === "running" && c.createMediaStreamDestination?.();
    this.S = [];
    // kan mobilen inte göra video blir det en bild av slutet
    const still = () => {
      const k = Object.assign(document.createElement("canvas"), { width: 720, height: 1280 });
      F.draw(k.getContext("2d"), F.still);
      k.toBlob((b) => this.ready(id, [F.namn + ".png", b], "Dela bilden"), "image/png");
    };
    if (mime) {
      const s = cv.captureStream(30);
      if (out) {
        // en ohörbar ton hela vägen: utan ljud från början väntar Chrome med att spela in bilden
        const o = c.createOscillator(),
          g = c.createGain();
        g.gain.value = 0.0002;
        o.connect(g).connect(out);
        o.start();
        this.S.push(o);
        for (const a of out.stream.getAudioTracks()) s.addTrack(a);
      }
      rec = new MediaRecorder(s, { mimeType: mime, videoBitsPerSecond: 5e6 });
      rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
      rec.onstop = () => {
        for (const q of s.getTracks()) q.stop();
        if (this.job !== id || !this.whole) return;
        if (parts.reduce((n, b) => n + b.size, 0) < 20000) return still();
        const v = mime.split(";")[0];
        this.ready(id, [`${F.namn}.${v.endsWith("mp4") ? "mp4" : "webm"}`, new Blob(parts, { type: v })], "Dela videon");
      };
      this.whole = false;
      this.rec = rec;
      rec.start();
    }
    // ljuden spelas när filmen når dem: i videon och, om ljudet är på, i mobilen
    const spela = (t, first) => {
      for (; nasta < ljud.length && ljud[nasta].t <= t; nasta++) {
        const { b, g, musik } = ljud[nasta];
        if (!b || !c) continue;
        if (first && out) this.S.push(Sound.play(b, out, 0, g).s);
        if (musik ? S.music : first && S.voice) this.S.push(Sound.play(b, musik ? Sound.song : Sound.voice, 0, g * 0.7).s);
      }
    };
    let lap = 0;
    const step = () => {
      if (this.job !== id || !$("dela").open) return;
      this.raf = requestAnimationFrame(step);
      const t = performance.now() - t0;
      F.draw(x, Math.min(t, F.dur));
      spela(t, !lap);
      if (rec && !lap) $("dgo").textContent = `Gör videon … ${Math.min(99, Math.round((t / F.dur) * 100))} %`;
      if (t < F.dur) return;
      if (!lap) {
        if (rec) {
          this.whole = true;
          rec.state === "inactive" ? still() : rec.stop();
        } else still();
      }
      lap++;
      nasta = 0;
      for (const q of this.S.splice(0))
        try {
          q.stop();
        } catch {}
      t0 = performance.now();
    };
    step();
  },
  stop() {
    cancelAnimationFrame(this.raf);
    if (this.rec?.state === "recording") this.rec.stop();
    this.rec = null;
    for (const s of this.S || [])
      try {
        s.stop();
      } catch {}
    this.S = [];
  },
};
$("dseg").onclick = (e) => {
  const v = e.target.dataset.v;
  if (!v || v === Dela.tab) return;
  Dela.tab = v;
  Dela.show();
};
$("dgo").onclick = async () => {
  if (!Dela.file) return;
  const [n, b] = Dela.file;
  if ((await saveFile(n, b).catch(() => false)) !== false)
    $("dinfo").textContent = matchMedia("(pointer:coarse)").matches ? "" : "Sparad bland hämtade filer.";
};
$("drad").onclick = async () => {
  if ($("drad").textContent !== "Säker?") {
    $("drad").textContent = "Säker?";
    return setTimeout(() => ($("drad").textContent = "Radera reprisen"), 3000);
  }
  await Store.del("repris", Dela.rep.id);
  if (Repris.last?.id === Dela.rep.id) Repris.last = null;
  $("drad").textContent = "Radera reprisen";
  $("dela").close();
  if ($("winner").open) delaKnapp();
  if (view === "stats") Stats.draw();
};
$("dela").addEventListener("close", () => {
  Dela.job = null;
  Dela.stop();
  if (S.match && !$("play").hidden && !$("winner").open) armAuto(calc(S.match));
});
// Lämnar man appen mitt i inspelningen blir filmen hackig: börja om när man är tillbaka
document.addEventListener("visibilitychange", () => {
  if ($("dela").open && Dela.tab !== "bild" && !Dela.file && !document.hidden) Dela.show();
});
// Knappen när matchen är slut, eller när leget gav en repris
function delaKnapp() {
  const M = S.match,
    c = M && calc(M),
    rep = Repris.last?.m === M?.id ? Repris.last : null,
    over = c?.win >= 0 && outcome(M, c.win).match;
  $("wdela").hidden = Net.remote || !(over || rep);
  const R = over ? record(M) : null,
    hoj = R && Hojd.finns(R);
  $("wdela").textContent = hoj ? "Se höjdpunkterna" : rep ? "Se och dela reprisen" : "Dela resultatet";
  $("wdela").onclick = () => Dela.open(R, rep, hoj && "hoj");
}
