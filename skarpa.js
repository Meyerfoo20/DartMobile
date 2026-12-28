// ===== Skarpare bild när den behövs =====
// Är tavlan för liten i bilden även efter zoomen begärs kamerans 4K-läge. Pilarna läses då med upp till en och en halv
// gånger fler bildpunkter. Det drar mer batteri och värmer mobilen, så en bra ställd mobil får ligga kvar i det vanliga läget.
// Klarar mobilen det inte går kameran tillbaka av sig själv, och försöker inte igen på två veckor.
const HD = {
  on: false,
  tried: false, // en gång per inriktning räcker
  below: 1.15, // bildpunkter per mm. Över det läses pilarna lika bra utan 4K, enligt mätning på 90 kast.
  slow: 0,
  size: () => (HD.on ? { width: { ideal: 3840 }, height: { ideal: 2160 } } : { width: { ideal: 2560 }, height: { ideal: 1440 } }),
  // färre bilder i sekunden håller mobilen sval. Räkningen hinner ändå bara med nio.
  rate: () => (HD.on ? { ideal: 15 } : IOS ? { ideal: 20 } : undefined),
  big: () => Math.max(vid.videoWidth, vid.videoHeight) > 3000,
  can() {
    if (this.on || this.tried || !track || Date.now() - (S.hdno?.t || 0) < 12096e5) return false;
    const c = track.getCapabilities?.() || {},
      most = Math.max(c.width?.max || 0, c.height?.max || 0);
    return !most || most > 3000;
  },
  no(why) {
    S.hdno = { t: Date.now(), why };
    S.hdfel = 0;
    delete S.hdlive;
    Vakt.tell("4K: " + why);
    save();
  },
  want() {
    const v = this.size(),
      r = this.rate();
    return r ? { ...v, frameRate: r } : v;
  },
  async until(ok, ms) {
    for (const t = Date.now(); Date.now() - t < ms; await nap(100)) if (ok()) return true;
    return ok();
  },
  // Byt till 4K. Svarar true om bilden blev större.
  async up() {
    if (!this.can()) return false;
    this.tried = this.on = true;
    const z = zoomNow(),
      id = track.getSettings?.().deviceId,
      no = Vakt.no;
    Vakt.busy = true; // vakten ska inte tro att kameran har frusit
    try {
      await track.applyConstraints(this.want()).catch(() => {});
      if (!(await this.until(this.big, 2500)) && no === Vakt.no) {
        // en del mobiler byter inte läge på en öppen kamera: öppna den på nytt
        stream.getTracks().forEach((t) => t.stop());
        await nap(IOS ? 350 : 100);
        let fresh = null;
        for (const again of [false, true]) {
          if (again) this.on = false;
          fresh = await openLens(id).catch(() => null);
          if (fresh || no !== Vakt.no) break;
        }
        if (no !== Vakt.no || !fresh) {
          fresh?.getTracks().forEach((t) => t.stop());
          this.on = false;
          return false; // stängd under tiden, eller så öppnar vakten den igen
        }
        stream = fresh;
        track = fresh.getVideoTracks()[0];
        vid.srcObject = stream;
        await vid.play().catch(() => {});
        await this.until(this.big, 2500);
        Vakt.follow();
        if (torch) track.applyConstraints({ advanced: [{ torch }] }).catch(() => {});
      }
      if (no !== Vakt.no) return false;
      if (z > 1 && Math.abs(zoomNow() - z) > 0.02) await setZoom(z);
      await nap(500); // låt ljuset och skärpan ställa in sig
      if (!this.big()) {
        this.on = false;
        this.no("ger inte större bild");
        return false;
      }
      await Vision.trust();
      await Vision.ask({ t: "fresh" });
      this.slow = 0;
      Vakt.tell("4K på");
      return true;
    } finally {
      if (no === Vakt.no) {
        Vakt.busy = false;
        Vakt.last = Vakt.beat = Date.now();
      }
    }
  },
  // Tillbaka till det vanliga läget. Matchen hittar tavlan igen eftersom bildens mått ändras.
  async down(why) {
    if (!this.on) return;
    this.on = false;
    this.no(why);
    await track?.applyConstraints(this.want()).catch(() => {});
  },
  // Hur lång tid en bild tar. Hinner mobilen inte med är fler bilder bättre än skarpa.
  time(ms) {
    if (!this.on) return;
    this.slow = this.slow ? this.slow * 0.92 + ms * 0.08 : Math.min(ms, 200);
    if (this.slow > 330) this.down("för långsamt");
  },
  // Kameran stannade, eller sidan laddades om, medan 4K var på: fortsätt i vanligt läge. Andra gången får det räcka med 4K.
  broke(why = "kameran stannade") {
    this.on = false;
    S.hdfel = (S.hdfel || 0) + 1;
    if (S.hdfel > 1) this.no(why);
  },
  reset() {
    this.on = this.tried = false;
    this.slow = 0;
  },
};
// Laddas sidan om mitt i en match med 4K kan minnet ha tagit slut
if (S.live && S.hdlive && Date.now() - S.live < 12e4) HD.broke("sidan laddades om");
delete S.hdlive;

// Tavlan är hittad men liten: skärp bilden. Svarar true om läget behöver hittas igen.
async function sharpen() {
  if (touched || drag || geom().G.s >= HD.below || !HD.can()) return false;
  const W = vw(),
    id = run;
  say("Tavlan är hittad", "Skärper bilden, så att spetsarna syns tydligare.");
  $("caldone").disabled = true;
  $("caldone").textContent = "Skärper bilden …";
  const old = pts,
    ok = await HD.up();
  if (id !== run || $("calib").hidden) return false;
  if (!ok || touched || drag) return false;
  // samma plats i bilden, men måtten kan ha ändrats
  const k = vw() / W,
    r = await Vision.ask({ t: "follow", pts: old.map((p) => p.map((v) => v * k)), zoomed: true }, wholeFrame());
  if (id !== run || $("calib").hidden || touched || drag) return false;
  if (r) ({ pts, lens, fine } = r);
  else pts = null; // leta från början nästa varv
  return true;
}
