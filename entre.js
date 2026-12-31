// ===== Entrélåt =====
// Varje spelare kan välja en egen låt. Före matchen ropas spelarna upp en i taget, och låten spelas i 25 sekunder.
// Den som ska börja kasta kommer sist. Vattnet på skärmen sjunker medan låten spelas.
// Låten klipps till på mobilen när den väljs och lämnar den aldrig. Den hör till namnet, så den följer med i alla matcher.
const ENTRE_SEK = 25;
const Entre = {
  any: false, // finns det någon låt alls?
  on: false,
  id: (n) => "in:" + key(n),
  async look() {
    this.any = (await Store.all("songs")).some((s) => s.id.startsWith("in:"));
  },

  // ---------- Välja låt ----------
  // Läs filen och hitta stället där det händer mest: de 25 sekunder som låter starkast
  async read(blob) {
    if (!Sound.unlock()) return null;
    const b = await Sound.decode(await blob.arrayBuffer());
    if (!b || b.duration < 1) return null;
    const d = b.getChannelData(0),
      n = Math.floor(b.duration),
      E = Array.from({ length: n }, (_, i) => {
        let s = 0;
        for (let j = i * b.sampleRate, k = j + b.sampleRate; j < k; j += 16) s += d[j | 0] ** 2;
        return s;
      });
    let at = 0,
      top = -1;
    for (let i = 0; i + ENTRE_SEK <= n; i++) {
      const s = E.slice(i, i + ENTRE_SEK).reduce((x, y) => x + y, 0);
      if (s > top * 1.02) [at, top] = [i, s];
    }
    return { b, at };
  },
  // Klipp ut 25 sekunder från at, lika starkt för alla låtar
  async cut(b, at) {
    const len = Math.min(ENTRE_SEK, b.duration - at),
      make = async (rate) => {
        const C = window.OfflineAudioContext || window.webkitOfflineAudioContext,
          o = new C(2, Math.ceil(len * rate), rate),
          s = o.createBufferSource();
        s.buffer = b;
        s.connect(o.destination);
        s.start(0, at, len);
        return new Promise((ok, no) => {
          o.oncomplete = (e) => ok(e.renderedBuffer);
          o.startRendering()?.then?.(ok, no);
        });
      },
      r = await make(32000).catch(() => make(44100)),
      ch = [r.getChannelData(0), r.getChannelData(1)],
      n = r.length;
    let sum = 0,
      top = 0;
    for (const c of ch)
      for (let i = 0; i < n; i += 3) {
        sum += c[i] * c[i];
        top = Math.max(top, Math.abs(c[i]));
      }
    const g = Math.min(0.2 / Math.sqrt(sum / ((2 * n) / 3) || 1), 0.97 / (top || 1)),
      v = new DataView(new ArrayBuffer(44 + n * 4)),
      str = (p, s) => [...s].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)));
    str(0, "RIFF");
    v.setUint32(4, 36 + n * 4, true);
    str(8, "WAVEfmt ");
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 2, true);
    v.setUint32(24, r.sampleRate, true);
    v.setUint32(28, r.sampleRate * 4, true);
    v.setUint16(32, 4, true);
    v.setUint16(34, 16, true);
    str(36, "data");
    v.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 2; c++) v.setInt16(44 + i * 4 + c * 2, Math.max(-1, Math.min(1, ch[c][i] * g)) * 32767, true);
    return new Blob([v], { type: "audio/wav" });
  },
  async put(n, name, src, b, at) {
    await Store.put("songs", { id: this.id(n), name, src, at, dur: b.duration, clip: await this.cut(b, at) });
    this.any = true;
  },

  // ---------- Före matchen ----------
  // Ska någon ropas upp? Då väntar matchen, och done kallas när det är klart.
  start(M, done) {
    if (!this.any || !S.music || Net.remote || M.setNo || M.legNo || M.names.length < 2 || started() || !Sound.unlock()) return false;
    this.run(M).then((ok) => ok && done());
    return true;
  },
  async run(M) {
    const job = (this.job = {}),
      p = starter(M),
      L = [];
    // den som börjar kastar direkt efter sin låt
    for (let i = 1; i <= M.names.length; i++) {
      const q = (p + i) % M.names.length,
        s = !M.bots?.[q] && (await Store.get("songs", this.id(M.names[q])));
      if (s?.clip) L.push({ q, s });
    }
    const alive = () => this.job === job && S.match === M && !$("play").hidden && !started();
    if (!alive()) return false;
    this.on = L.length > 0;
    for (let i = 0; i < L.length && alive(); i++) await this.one(M, L[i], L[i + 1], alive);
    if (this.job !== job) return false;
    const ok = alive();
    this.on = false;
    $("entre").hidden = true;
    // kastade någon under låten tystnar den
    if (L.length) Sound.stopTune(ok ? 0.5 : 0.3);
    drive();
    return ok;
  },
  async one(M, { q, s }, next, alive) {
    const b = await Sound.decode(await s.clip.arrayBuffer());
    if (!b || !alive()) return;
    const e = $("entre"),
      len = Math.min(ENTRE_SEK, b.duration);
    e.className = "pool f" + fl(q);
    e.querySelector(".vatten")?.remove();
    e.insertAdjacentHTML("afterbegin", pool(1.06));
    $("enn").textContent = M.names[q];
    $("ens").textContent = s.name.replace(/\.[a-z0-9]{2,4}$/i, "");
    $("enx").textContent = next ? `Sedan ${M.names[next.q]}` : "";
    e.hidden = false;
    const h = $("enn"),
      W = Math.min(e.clientWidth, 760) - 40;
    fit(h, W, e.clientHeight * 0.26, 110);
    if (h.scrollWidth > W) h.style.fontSize = ((parseFloat(h.style.fontSize) * W) / h.scrollWidth) * 0.98 + "px";
    void e.offsetWidth;
    const box = e.querySelector(".niva");
    box.style.transition = `transform ${len}s linear`;
    box.style.transform = level(0);
    e.classList.add("skvalp");
    Sound.walk(b, len);
    // ropet kommer när låten har kommit igång
    const t0 = performance.now();
    let called = false;
    await new Promise((ok) => {
      this.skip = ok;
      const t = setInterval(() => {
        const at = performance.now() - t0;
        if (!called && at > 1400) {
          called = true;
          Sound.say([Caller.name(M, q)], M.names[q], true);
        }
        if (at > len * 1000 || !alive()) ok();
      }, 120);
      this.tick = t;
    });
    clearInterval(this.tick);
    if (next && alive()) {
      Sound.stopTune(0.5);
      await nap(450);
    }
  },
};
$("entre").onclick = () => Entre.skip?.();

// ---------- Raden i spelarrutan ----------
const pent = { b: null, n: "" }; // den avkodade låten, så länge rutan är öppen
async function drawEntre(err) {
  const n = names()[who],
    s = S.bots[who] ? null : await Store.get("songs", Entre.id(n));
  $("pent").hidden = !!S.bots[who];
  $("pens").textContent = err || (s ? s.name : "Spelas när du ropas upp före matchen, i 25 sekunder");
  $("pens").classList.toggle("fel", !!err);
  $("penv").hidden = !!s;
  $("penh").hidden = $("penb").hidden = !s;
  if (!s) return;
  const r = $("penr"),
    max = Math.max(0, Math.floor(s.dur - ENTRE_SEK));
  $("penb").hidden = !max;
  r.max = max;
  r.value = s.at;
  $("pent0").textContent = mmss(s.at);
}
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.round(t) % 60).padStart(2, "0")}`;
async function hearEntre() {
  const s = await Store.get("songs", Entre.id(names()[who])),
    b = s?.clip && Sound.unlock() && (await Sound.decode(await s.clip.arrayBuffer()));
  if (b && $("player").open) Sound.walk(b, Math.min(ENTRE_SEK, b.duration));
}
async function busyEntre(f) {
  $("pent").inert = true;
  $("pens").classList.remove("fel");
  $("pens").textContent = "Klipper låten …";
  let err = "";
  await nap(30);
  try {
    await f();
  } catch (e) {
    console.warn(e);
    err = "Filen gick inte att läsa. Prova en mp3 eller m4a.";
  }
  $("pent").inert = false;
  await drawEntre(err);
  if (!err) hearEntre();
}
$("penf").onchange = (e) => {
  const f = e.target.files?.[0],
    n = names()[who];
  e.target.value = "";
  if (!f) return;
  busyEntre(async () => {
    const r = await Entre.read(f);
    if (!r) throw new Error("ljud");
    Object.assign(pent, { b: r.b, n: Entre.id(n) });
    await Entre.put(n, f.name.slice(0, 80), f, r.b, r.at);
  });
};
$("penr").oninput = (e) => ($("pent0").textContent = mmss(+e.target.value));
$("penr").onchange = (e) => {
  const at = +e.target.value,
    n = names()[who];
  Sound.stopTune(0.2);
  busyEntre(async () => {
    const s = await Store.get("songs", Entre.id(n));
    if (pent.n !== Entre.id(n)) Object.assign(pent, { b: await Sound.decode(await s.src.arrayBuffer()), n: Entre.id(n) });
    if (!pent.b) throw new Error("ljud");
    await Entre.put(n, s.name, s.src, pent.b, at);
  });
};
$("penl").onclick = () => {
  Sound.unlock();
  Sound.music ? Sound.stopTune(0.3) : hearEntre();
};
$("pend").onclick = async () => {
  Sound.stopTune(0.3);
  await Store.del("songs", Entre.id(names()[who]));
  await Entre.look();
  drawEntre();
};
$("player").addEventListener("close", () => {
  Object.assign(pent, { b: null, n: "" });
  if (Sound.music) Sound.stopTune(0.4);
});
Entre.look();
