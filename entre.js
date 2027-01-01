// ===== Introlåt =====
// Varje spelare kan välja en egen låt och en animation (scen.js). Före matchen ropas alla upp i den ordning de kastar,
// och varje låt spelas i 25 sekunder. Den som inte har valt någon låt får den inbyggda, lite kortare.
// Låten klipps till på mobilen när den väljs. Den hör till namnet, så den följer med i alla matcher.
// Spelar man online får de andra mobilerna i rummet klippet, så att alla hör den samtidigt. Det sparas inte hos dem.
// Klippet kan fastna på vägen, men vem som har vad skickas alltid. Då går introna i takt på alla mobiler ändå.
const ENTRE_SEK = 25,
  UTAN_SEK = 12, // så långt intro får den som inte har valt någon låt
  PACK = 22050; // så många prov i sekunden när klippet skickas
// Packa ljud till en fjärdedel: 4 bitar per prov (IMA ADPCM). Räcker gott till en mobils högtalare, och alla webbläsare klarar det.
const IMA = [...Array(89)].reduce((L) => [...L, Math.min(32767, Math.floor(L.at(-1) * 1.1) + 1)], [7]).slice(0, 89),
  IMD = [-1, -1, -1, -1, 2, 4, 6, 8];
function imaStep(st, q) {
  const s = IMA[st.i];
  let d = s >> 3;
  if (q & 4) d += s;
  if (q & 2) d += s >> 1;
  if (q & 1) d += s >> 2;
  st.p = Math.max(-32768, Math.min(32767, st.p + (q & 8 ? -d : d)));
  st.i = Math.max(0, Math.min(88, st.i + IMD[q & 7]));
  return st.p;
}
function imaPack(x) {
  const out = new Uint8Array(Math.ceil(x.length / 2)),
    st = { p: 0, i: 0 };
  for (let j = 0; j < x.length; j++) {
    let d = Math.round(x[j] * 32767) - st.p,
      q = d < 0 ? 8 : 0,
      s = IMA[st.i];
    d = Math.abs(d);
    if (d >= s) ((q |= 4), (d -= s));
    if (d >= s >> 1) ((q |= 2), (d -= s >> 1));
    if (d >= s >> 2) q |= 1;
    imaStep(st, q);
    out[j >> 1] |= j & 1 ? q << 4 : q;
  }
  return out;
}
function imaOpen(b) {
  const x = new Float32Array(b.length * 2),
    st = { p: 0, i: 0 };
  for (let j = 0; j < x.length; j++) x[j] = imaStep(st, j & 1 ? b[j >> 1] >> 4 : b[j >> 1] & 15) / 32768;
  return x;
}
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

  // ---------- Online: alla i rummet hör varandras låtar ----------
  far: new Map(), // namnet -> {id, name, b, L}: klipp från de andra mobilerna. L: kopplingen det kom från
  inc: new Map(), // klipp som är på väg in
  mine: new Map(), // mina klipp, packade
  vem: new Map(), // namnet -> {an, len, name, L}: vad de andra har valt
  async pack(n) {
    const s = await Store.get("songs", this.id(n));
    if (!s?.clip) return null;
    const id = `${s.at}.${s.clip.size}.${s.name}`.slice(0, 60),
      old = this.mine.get(key(n));
    if (old?.id === id) return old;
    const v = new DataView(await s.clip.arrayBuffer()),
      rate = v.getUint32(24, true),
      many = Math.floor((v.byteLength - 44) / 4),
      x = new Float32Array(Math.floor((Math.min(many, rate * ENTRE_SEK) * PACK) / rate)),
      step = rate / PACK;
    for (let j = 0; j < x.length; j++) {
      // medelvärde över provet, båda kanalerna
      const a = Math.floor(j * step),
        e = Math.min(many, Math.max(a + 1, Math.floor((j + 1) * step)));
      let sum = 0;
      for (let k = a; k < e; k++) sum += v.getInt16(44 + k * 4, true) + v.getInt16(46 + k * 4, true);
      x[j] = sum / (e - a) / 65536;
    }
    const q = { id, name: s.name, b: imaPack(x) };
    this.mine.set(key(n), q);
    return q;
  },
  // Vad den här mobilen vet om ett namn: animationen och låtens längd. null om inget är valt.
  async val(n) {
    const s = await Store.get("songs", this.id(n)),
      an = S.an?.[key(n)];
    return s?.clip || an != null
      ? { an: an ?? null, len: s?.clip ? +Math.min(ENTRE_SEK, s.dur - s.at).toFixed(1) : 0, name: s?.name || "" }
      : null;
  },
  // Skicka det som saknas till varje mobil i rummet, i små bitar så att kasten inte får vänta.
  // I samma rum skickar den andra mobilen sina låtar till mobilen vid tavlan, som spelar dem.
  async share() {
    if (this.busy || !Net.on || !Net.live || (Net.local && !Net.remote) || started()) return;
    this.busy = true;
    try {
      const own = Net.remote ? Net.lob?.names || [] : Net.seats().map((p) => p.name),
        V = {},
        L = [];
      for (const n of own) {
        const v = await this.val(n),
          q = v?.len && (await this.pack(n));
        if (v) V[key(n)] = v;
        if (q) L.push([key(n), q, null]);
      }
      if (!Net.me) for (const [n, q] of this.far) L.push([n, q, q.L]); // navet skickar vidare
      for (const l of Net.links) {
        if (!l.live) continue;
        const A = { ...V };
        if (!Net.me) for (const [n, { L: from, ...v }] of this.vem) if (from !== l) A[n] = v;
        const text = JSON.stringify(A);
        if (text !== (l.vem ?? "{}")) {
          l.vem = text;
          Net.send({ t: "entre", a: "vem", V: A }, l);
        }
        if (l.conn?.relay) continue;
        l.songs ||= {};
        for (const [n, q, from] of L) {
          if (from === l || l.songs[n] === q.id) continue;
          l.songs[n] = q.id;
          const P = 24000,
            of = Math.ceil(q.b.length / P);
          for (let i = 0; i < of && l.live; i++) {
            Net.send({ t: "entre", a: "bit", n, id: q.id, name: q.name, i, of, b: q.b.slice(i * P, (i + 1) * P).buffer }, l);
            for (let w = 0; w < 100 && l.conn?.dataChannel?.bufferedAmount > 100000; w++) await nap(30);
            await nap(8);
          }
        }
      }
    } catch (e) {
      console.warn(e);
    }
    this.busy = false;
  },
  hear(L, m) {
    if (m.a === "hopp") {
      if (!Net.me) Tv.pass({ t: "entre", a: "hopp", n: cleanSong(m.n) }, L);
      if (this.now === cleanSong(m.n)) this.skip?.();
      return;
    }
    if (m.a === "vem") {
      for (const [n, v] of this.vem) if (v.L === L) this.vem.delete(n);
      for (const [n, v] of Object.entries(m.V && typeof m.V === "object" ? m.V : {}).slice(0, 8))
        this.vem.set(cleanSong(n), {
          an: v?.an == null ? null : cleanInt(v.an, 0, 2),
          len: Math.max(0, Math.min(ENTRE_SEK, +v?.len || 0)),
          name: songName(v?.name),
          L,
        });
      return;
    }
    const n = cleanSong(m.n),
      of = cleanInt(m.of, 1, 16),
      i = cleanInt(m.i, 0, of - 1);
    if (m.a !== "bit" || !n || !(m.b?.byteLength > 0 && m.b.byteLength <= 24000) || (this.inc.size > 8 && !this.inc.has(n))) return;
    let q = this.inc.get(n);
    if (!q || q.id !== m.id)
      this.inc.set(
        n,
        (q = {
          id: String(m.id).slice(0, 60),
          name: songName(m.name),
          L,
          B: [],
          of,
        }),
      );
    q.B[i] = new Uint8Array(m.b);
    if (Object.keys(q.B).length < q.of) return;
    this.inc.delete(n);
    const b = new Uint8Array(q.B.reduce((s, x) => s + x.length, 0));
    let at = 0;
    for (const x of q.B) {
      b.set(x, at);
      at += x.length;
    }
    if (this.far.size > 8) this.far.clear();
    this.far.set(n, { id: q.id, name: q.name, b, L });
  },
  // Introt för en spelare i matchen. null: datorn har inget.
  async intro(M, q) {
    if (M.bots?.[q])
      // i karriären ropas motståndaren upp, och inför en arenas mästare alltid
      return M.kar
        ? {
            q,
            n: M.names[q],
            f: fl(q),
            b: null,
            vald: !!M.kar.boss,
            len: 9,
            name: "",
            an: M.kar.boss ? 1 : q % 3,
            rop: [Caller.name(M, q)],
          }
        : null;
    const n = M.names[q],
      k = key(n),
      far = isFar(M, q),
      v = (!far && (await this.val(n))) || this.vem.get(k) || null,
      s = far || !v?.len ? null : await Store.get("songs", this.id(n));
    let b = null;
    if (s?.clip) b = await Sound.decode(await s.clip.arrayBuffer());
    else if (v?.len) {
      // på väg in? Vänta en liten stund.
      for (let w = 0; w < 25 && this.inc.has(k) && !this.far.has(k); w++) await nap(120);
      const f = this.far.get(k);
      if (f) {
        const x = imaOpen(f.b);
        b = Sound.ctx.createBuffer(1, x.length, PACK);
        b.getChannelData(0).set(x);
      }
    }
    return {
      q,
      n,
      f: fl(q),
      b,
      vald: !!v,
      len: v?.len || UTAN_SEK,
      name: v?.len ? v.name : "",
      an: v?.an ?? q % 3,
      rop: [Caller.name(M, q)],
    };
  },

  // ---------- Före matchen ----------
  // Ska någon ropas upp? Då väntar matchen, och done kallas när det är klart.
  start(M, done) {
    const egna = this.any || this.far.size || this.vem.size || M.names.some((n) => S.an?.[key(n)] != null) || M.kar?.boss;
    if (!(egna || M.net) || !S.music || Net.remote || M.setNo || M.legNo || M.names.length < 2 || started() || !Sound.unlock())
      return false;
    this.run(M).then((ok) => ok && done());
    return true;
  },
  async run(M) {
    const job = (this.job = {}),
      p = starter(M),
      L = [],
      alive = () => this.job === job && S.match === M && !$("play").hidden && !started();
    // online börjar låtarna när alla har ställt upp sin mobil, så att de spelas samtidigt
    while (M.net && alive() && (Net.slow().length || Net.away().length)) await nap(150);
    // alla på rad: den som börjar kasta först, sedan i den ordning de kastar
    for (let i = 0; i < M.names.length; i++) {
      const it = await this.intro(M, (p + i) % M.names.length);
      if (it) L.push(it);
    }
    // har ingen valt något går matchen i gång direkt
    if (!L.some((it) => it.vald)) L.length = 0;
    for (const it of L) it.b ||= await Sound.file("match");
    if (!alive()) return false;
    this.on = L.length > 0;
    for (let i = 0; i < L.length && alive(); i++) await this.one(L[i], L[i + 1], alive);
    if (this.job !== job) return false;
    const ok = alive();
    this.on = false;
    this.göm();
    // kastade någon under låten tystnar den
    if (L.length) Sound.stopTune(ok ? 0.5 : 0.3);
    drive();
    return ok;
  },
  göm() {
    Scen.stopp($("enc"));
    $("entre").hidden = true;
  },
  // Visa ett intro. Utan next är det sista.
  async one(it, next, alive) {
    if (!alive()) return;
    this.now = key(it.n);
    const e = $("entre"),
      len = Math.min(it.len, it.b?.duration || it.len);
    e.className = "f" + it.f;
    $("enn").textContent = it.n;
    $("enk").textContent = S.match?.kar && !$("play").hidden ? ARENOR[MOTST[S.match.kar.i].a].n : "Nu kommer";
    $("ens").textContent = it.name.replace(/\.[a-z0-9]{2,4}$/i, "");
    $("enx").textContent = next ? `Sedan ${next.n}` : "";
    e.hidden = false;
    Scen.spela($("enc"), { n: it.n, f: it.f, an: it.an, len: it.len, takt: takten(it.b, len), base: () => $("enb").offsetTop - 14 });
    if (it.b) Sound.walk(it.b, len);
    // ropet kommer när låten har kommit igång, samtidigt som namnet smäller in
    const t0 = performance.now();
    let called = false;
    await new Promise((ok) => {
      this.skip = ok;
      const t = setInterval(() => {
        const at = performance.now() - t0;
        if (!called && at > ROP * 1000) {
          called = true;
          Sound.say(it.rop, it.n, true);
        }
        if (at > it.len * 1000 || !alive()) ok();
      }, 60);
      this.tick = t;
    });
    clearInterval(this.tick);
    this.now = "";
    if (next && alive()) {
      Sound.stopTune(0.5);
      await nap(250);
    }
  },
  // Se hela introt för ett namn, utan match
  async prova(n, klar) {
    if (!Sound.unlock()) return;
    const job = (this.job = {}),
      i = names().findIndex((x) => key(x) === key(n)),
      it = await this.intro({ names: [n] }, 0);
    Object.assign(it, { f: i < 0 ? it.f : S.fl[i], an: S.an?.[key(n)] ?? Math.max(0, i) % 3 });
    it.b ||= await Sound.file("match");
    $("enh").textContent = "Stäng";
    await this.one(it, null, () => this.job === job && $("play").hidden);
    $("enh").textContent = "Hoppa över";
    if (this.job !== job) return;
    this.göm();
    Sound.stopTune(0.4);
    klar();
  },
};
$("entre").onclick = () => {
  // hoppar en över låten gör alla det
  if (Entre.now && S.match?.net) Tv.pass({ t: "entre", a: "hopp", n: Entre.now });
  Entre.skip?.();
};
const cleanSong = (n) => key(String(n ?? "").slice(0, 16)),
  songName = (n) =>
    String(n ?? "")
      .replace(/[\u0000-\u001f]/g, "")
      .slice(0, 80);
setInterval(() => Entre.share(), 1500);

// ---------- Välja låt: i spelarrutan och under Mer ----------
// Samma rad används på båda ställena och flyttas dit den behövs
let latNamn = ""; // vems låt rutan under Mer gäller
const entreN = () => ($("latd").open ? latNamn : names()[who]);
const pent = { b: null, n: "" }; // den avkodade låten, så länge rutan är öppen
async function drawEntre(err) {
  const n = entreN(),
    bot = !$("latd").open && !!S.bots[who],
    s = bot ? null : await Store.get("songs", Entre.id(n));
  $("pent").hidden = bot || !n;
  $("pens").textContent =
    err || (s ? s.name : $("latd").open ? "Ingen låt vald än" : "Spelas när du ropas upp före matchen, i 25 sekunder");
  $("pens").classList.toggle("fel", !!err);
  drawAn(n);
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
// De tre animationerna, små men levande, i spelarens färg
function drawAn(n) {
  const i = names().findIndex((x) => key(x) === key(n || "")),
    nu = S.an?.[key(n || "")] ?? Math.max(0, i) % 3,
    id = [n, nu, S.fl[Math.max(0, i)]].join();
  if (!n || $("pent").hidden) return;
  if (!$("pena").children.length)
    $("pena").innerHTML = SCENER.map((t, j) => `<button data-an="${j}"><canvas aria-hidden="true"></canvas><b>${t}</b></button>`).join("");
  if (drawAn.id === id && $("pena").querySelector("canvas").raf) return;
  drawAn.id = id;
  [...$("pena").children].forEach((b, j) => {
    b.setAttribute("aria-pressed", j === nu);
    Scen.spela(b.firstChild, { n, f: S.fl[Math.max(0, i)], an: j, len: 13, mini: true });
  });
}
$("pena").onclick = (e) => {
  const b = e.target.closest("[data-an]");
  if (!b) return;
  S.an = { ...S.an, [key(entreN())]: +b.dataset.an };
  save();
  navigator.vibrate?.(8);
  drawAn(entreN());
};
// Rutan stängs medan introt visas i helskärm, och öppnas igen efteråt
$("pense").onclick = () => {
  const n = entreN(),
    mer = $("latd").open,
    i = who;
  Sound.unlock();
  $(mer ? "latd" : "player").close();
  Entre.prova(n, () => {
    if (!$("play").hidden || document.querySelector("dialog[open]")) return;
    if (!mer) return openPlayer(i);
    $("morelat")
      .onclick()
      .then(() => latVem(n));
  });
};
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.round(t) % 60).padStart(2, "0")}`;
async function hearEntre() {
  const s = await Store.get("songs", Entre.id(entreN())),
    b = s?.clip && Sound.unlock() && (await Sound.decode(await s.clip.arrayBuffer()));
  if (b && ($("player").open || $("latd").open)) Sound.walk(b, Math.min(ENTRE_SEK, b.duration));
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
    n = entreN();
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
    n = entreN();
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
  await Store.del("songs", Entre.id(entreN()));
  await Entre.look();
  drawEntre();
};
const shutEntre = () => {
  for (const c of $("pena").querySelectorAll("canvas")) Scen.stopp(c);
  Object.assign(pent, { b: null, n: "" });
  if (Sound.music) Sound.stopTune(0.4);
};
$("player").addEventListener("close", shutEntre);

// Den gula knappen överst under Mer
async function drawLat() {
  const n = jag(),
    s = unnamed(n) ? null : await Store.get("songs", Entre.id(n));
  $("morelat").querySelector("small").textContent = s ? s.name.replace(/\.[a-z0-9]{2,4}$/i, "") : "Spelas när du ropas upp före matchen";
  $("morelat").querySelector("i").textContent = s ? "Lyssna eller byt" : "Välj låt";
}
function latVem(n) {
  Sound.stopTune(0.2);
  Object.assign(pent, { b: null, n: "" });
  latNamn = n;
  for (const b of $("latp").children) b.setAttribute("aria-pressed", key(b.dataset.n) === key(n));
  return drawEntre();
}
$("morelat").onclick = async () => {
  const me = jag(),
    L = [me, ...names().filter((_, i) => !S.bots[i]), ...people().reverse()].filter((n) => !unnamed(n)),
    U = [...new Map(L.reverse().map((n) => [key(n), n])).values()].reverse().slice(0, 8);
  $("latnf").hidden = !unnamed(me);
  $("latn").value = "";
  $("latm").hidden = S.music;
  $("latw").hidden = U.length < 2;
  $("latp").innerHTML = U.map((n) => `<button data-n="${esc(n)}">${esc(n)}</button>`).join("");
  $("lats").append($("pent"));
  $("latd").showModal();
  latVem(unnamed(me) ? "" : me);
};
$("latp").onclick = (e) => e.target.dataset.n && latVem(e.target.dataset.n);
// Låten hör till namnet, så det måste finnas ett
$("latn").oninput = (e) => {
  const n = e.target.value.trim();
  S.names[trainee()] = n;
  save();
  latVem(n);
};
$("latn").onkeydown = (e) => {
  if (e.key === "Enter") e.target.blur();
};
$("latd").addEventListener("close", () => {
  shutEntre();
  $("pents").append($("pent"));
  drawLat();
});
Entre.look();
