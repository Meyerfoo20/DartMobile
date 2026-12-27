// ===== Vakten: håller kameran igång hela matchen =====
// iPhone stänger av eller fryser kameran ibland: när mobilen blir varm, vid samtal och notiser, eller utan synlig orsak.
// Ibland säger den till (muted, ended), ibland slutar det bara komma bilder. Vakten tittar därför på själva bilderna,
// och startar om kameran med samma zoom och lampa. Poängen och pilarna i tavlan påverkas inte.
const Vakt = {
  last: 0, // när det senast kom en ny bild
  beat: 0, // när slingan som räknar på bilderna senast gick ett varv
  eye: null, // en liten ruta ur bilden. Bruset gör att den aldrig är exakt likadan två gånger om kameran lever.
  px: "",
  no: 0, // höjs när kameran stängs, så att en pågående omstart avbryts
  busy: false,
  fails: 0,
  rebased: false, // räkningen började om med pilar i tavlan
  timer: 0,
  tell(what) {
    const L = (S.camlog ||= []);
    L.push([new Date().toISOString().slice(0, 19), what, Math.round((Date.now() - (this.from || Date.now())) / 1000)]);
    if (L.length > 40) L.shift();
  },
  // Kameran är startad: börja vakta
  start() {
    const no = ++this.no;
    this.from ||= Date.now();
    this.last = this.beat = Date.now();
    this.busy = false;
    this.fails = 0;
    this.follow();
    const seen = () => {
      this.last = Date.now();
      if (no === this.no) vid.requestVideoFrameCallback(seen);
    };
    if (vid.requestVideoFrameCallback) vid.requestVideoFrameCallback(seen);
    clearInterval(this.timer);
    this.timer = setInterval(() => this.look(), 1500);
    document.body.classList.add("filmar");
  },
  follow() {
    track.onended = () => this.look();
    track.onmute = () => setTimeout(() => this.look(), 2600);
  },
  stop() {
    this.no++;
    this.busy = this.rebased = false;
    this.from = 0;
    clearInterval(this.timer);
    document.body.classList.remove("filmar");
    delete S.live;
  },
  look() {
    if (!stream || document.hidden || this.busy || ($("play").hidden && $("calib").hidden)) return;
    const now = Date.now();
    if (now - this.last > 1400 && this.moving()) this.last = now;
    // laddar iPhone om sidan för att minnet tar slut vet vi att en match var igång
    if (!$("play").hidden && now - (S.live || 0) > 15000) {
      S.live = now;
      save();
    }
    if (track.readyState === "ended") return this.revive("stängdes av");
    if (now - this.last > (track.muted ? 2500 : 5000)) return this.revive(track.muted ? "pausades" : "frös");
    if (vid.paused) vid.play().catch(() => {});
    if (!$("play").hidden && crop && now - this.beat > 30000) {
      this.tell("slingan stod still");
      this.beat = now;
      run++;
      loop();
    }
  },
  // Har bilden ändrats sedan sist? Videons egen klocka går vidare även när bilden har frusit, så den säger inget.
  moving() {
    if (!vw()) return false;
    try {
      this.eye ||= newCanvas(48, 48).getContext("2d", { willReadFrequently: true });
      this.eye.drawImage(vid, vw() / 2 - 24, vh() / 2 - 24, 48, 48, 0, 0, 48, 48);
      const d = this.eye.getImageData(0, 0, 48, 48).data;
      let h = 0;
      for (let i = 0; i < d.length; i++) h = (h * 31 + d[i]) | 0;
      const was = this.px;
      this.px = h;
      return was !== h;
    } catch {
      return false;
    }
  },
  // Vänta på en ny bild
  async frame(ms) {
    const t = Date.now();
    this.moving();
    while (Date.now() - t < ms) {
      await nap(150);
      if (vw() && (this.last > t || this.moving())) return true;
    }
    return false;
  },
  async revive(why) {
    if (this.busy) return;
    this.busy = true;
    const no = this.no,
      off = () => no !== this.no || !stream,
      set = track.getSettings?.() || {},
      zoom = +$("zoom").value || set.zoom;
    this.tell(why);
    status("Startar om kameran …", "warn");
    if (!$("calib").hidden) say("Startar om kameran", "Vänta några sekunder.");
    // räcker det att trycka igång videon?
    if (track.readyState === "live") {
      vid.play().catch(() => {});
      if (await this.frame(1500)) return off() || this.back(false);
    }
    while (!off()) {
      // iPhone klarar bara en kamera åt gången, så den gamla måste stängas först
      stream.getTracks().forEach((t) => t.stop());
      vid.srcObject = null;
      await nap(350);
      if (off()) return;
      let fresh = null;
      try {
        if (!document.hidden) fresh = await openLens(set.deviceId);
      } catch (e) {
        Vision.fault(e);
      }
      if (off()) return fresh?.getTracks().forEach((t) => t.stop());
      if (fresh) {
        stream = fresh;
        track = fresh.getVideoTracks()[0];
        vid.srcObject = stream;
        vid.play().catch(() => {});
        if (await this.frame(5000)) {
          if (off()) return;
          if (zoom && track.getCapabilities?.().zoom && Math.abs((track.getSettings().zoom || 1) - zoom) > 0.02) await setZoom(zoom);
          if (torch) track.applyConstraints({ advanced: [{ torch }] }).catch(() => {});
          await nap(900); // låt ljuset ställa in sig
          if (off()) return;
          this.follow();
          return this.back(true);
        }
      }
      if (off()) return;
      this.fails++;
      if (this.fails > 1) status("Kameran svarar inte. Tryck här", "warn");
      await Promise.race([nap(Math.min(12000, 1500 * this.fails)), new Promise((ok) => (this.push = ok))]);
    }
  },
  async back(fresh) {
    const now = Date.now();
    this.last = this.beat = now;
    this.fails = 0;
    this.tell(fresh ? "startades om" : "kom tillbaka");
    if (fresh && crop && !$("play").hidden) {
      reTry = 0;
      await reAim();
    }
    this.busy = false;
    silent = 0;
    if (!$("play").hidden && crop) {
      status(this.rebased ? "Igång igen. Tryck Nästa när pilarna är hämtade" : "Kameran är igång igen", "on");
      run++;
      loop();
    }
  },
  // Bakgrundstråden svarar inte: starta en ny och börja räkna från hur tavlan ser ut nu
  async rethread() {
    if (this.thread) return;
    this.thread = true;
    this.tell("räkningen dog");
    Vision.drop();
    await Vision.init();
    if (stream && crop && pts) {
      const r = await Vision.ask({ t: "start", pts, lens, w: vw(), h: vh() });
      if (r && crop) {
        if (cam.darts > 0) {
          this.rebased = true;
          status("Igång igen. Tryck Nästa när pilarna är hämtade", "on");
        }
        ({ pts, lens } = r);
        aim(r.gen);
      }
    }
    this.thread = false;
  },
};
// Öppna bakkameran. id: samma kamera som förut
function openLens(id) {
  const video = { width: { ideal: 2560 }, height: { ideal: 1440 } };
  // färre bilder i sekunden gör iPhone svalare. Räkningen hinner ändå bara med nio.
  if (IOS) video.frameRate = { ideal: 20 };
  const open = (v) => navigator.mediaDevices.getUserMedia({ audio: false, video: { ...video, ...v } }),
    any = () => open({ facingMode: { ideal: "environment" } });
  return id ? open({ deviceId: { exact: id } }).catch((e) => (e.name === "OverconstrainedError" ? any() : Promise.reject(e))) : any();
}

// ---------- Minnet ----------
// Safari har en gräns för hur mycket canvas som får finnas, och lämnar inte tillbaka minnet förrän storleken är noll.
const KEEP = IOS ? 12 : 45;
const free = (c) => (c.width = c.height = 0);
function dropPhotos(left = 0) {
  for (const [k, p] of photos) {
    if (photos.size <= left) break;
    photos.delete(k);
    if (cross?.ph !== p) free(p.cv);
  }
}
function newCanvas(w, h) {
  let c = null;
  for (const last of [false, true]) {
    c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    if (c.getContext("2d")) return c;
    free(c);
    if (last) throw new Error("Minnet för bilder är slut");
    dropPhotos(2);
  }
}

// ---------- Skärmen ----------
// Släcks skärmen dör kameran. Låset kan släppas av mobilen, så ta tillbaka det direkt.
let wl = null;
async function lock() {
  if (wl && !wl.released) return;
  try {
    wl = await navigator.wakeLock.request("screen");
    wl.addEventListener("release", () => setTimeout(() => awake() && lock(), 500));
  } catch {}
  $("sleep").hidden = !!wl && !(IOS && navigator.standalone && !lockWorks());
}
const awake = () => !document.hidden && (!$("play").hidden || !$("calib").hidden || view === "room" || Net.on);
// Från hemskärmen fungerar låset först från iOS 18.4
const lockWorks = () => {
  const [, a, b] = navigator.userAgent.match(/OS (\d+)_(\d+)/) || [0, 99, 0];
  return +a > 18 || (+a === 18 && +b >= 4);
};
addEventListener("pointerdown", () => awake() && lock());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (awake()) lock();
  if (Sound.ctx) Sound.unlock();
  Vakt.last = Vakt.beat = Date.now();
  if (stream) setTimeout(() => Vakt.look(), 2700);
});
