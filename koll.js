// ===== Koll på kamerans pilar =====
// Varje pil läses igen med nya bilder. Säger läsningarna olika, eller avgör pilen något viktigt och sitter nära en
// tråd, så frågar appen innan poängen räknas: vid utgång, tjock och 180.
const NEARMM = 2.6, // så nära en tråd räcker för att fråga när det är viktigt
  checks = new Map(); // pilens k -> { no, conf, gap, wait, ok, alt }
let onhold = false; // vinst, tjock eller 180 som väntar på svar

// Pilen är ny: håll reda på den tills den lästs igen
function watchDart(d, r) {
  if (checks.size > 30) checks.clear();
  const c = { no: r.no, conf: r.conf, gap: r.gap, wait: true, near: r.alt };
  checks.set(d.k, c);
  setTimeout(() => {
    c.wait = false;
    settle();
  }, 4000); // kommer ingen andra läsning får det räcka med den första
}
// Vad rundan leder till just nu
const stake = (c) => (c.win >= 0 ? "ut" : c.bust ? "tjock" : c.lock && c.sum === 180 && (c.X || MODES[S.match.game]) ? "180" : "");
// Är någon av rundans pilar värd att fråga om, för att ett grannfält skulle ändra vem som vinner eller blir tjock?
function matters() {
  const now = stake(calc(S.match)),
    tilt = Math.min(2, Math.cos((G0.tilt * Math.PI) / 180) ** -0.6);
  let best = null;
  for (const d of turn().d) {
    const k = checks.get(d.k);
    if (!k || k.ok || d.q || !d.c || !same(d, { n: d.r[0], m: d.r[1] })) continue;
    const was = [d.n, d.m],
      turns = (a) => {
        [d.n, d.m] = [a.n, a.m];
        const s = stake(calc(S.match));
        [d.n, d.m] = was;
        return s !== now;
      };
    if (
      (now && k.conf < 0.8) ||
      (k.gap < NEARMM && alternatives(d.c[0], d.c[1]).some((a) => gap(d.c, a) <= NEARMM * tilt + 0.5 && turns(a)))
    )
      if (!best || k.gap < best.gap) best = { d, gap: k.gap };
  }
  return best?.d;
}
// Väntar rundan på ett svar, eller på att pilen ska läsas en gång till?
const unsure = () => !!S.match && !padOn() && turn().d.some((d) => d.q || (stream && checks.get(d.k)?.wait));
// Svaret har kommit: nu får vinsten, tjockan eller 180 räknas
function settle() {
  if (!onhold || !S.match || $("play").hidden || unsure()) return;
  onhold = false;
  const c = calc(S.match),
    s = stake(c);
  if (s === "ut") winner(c);
  else if (s) tellRound(c);
}
// Kameran har läst en pil igen
function twice(list) {
  if (notMe()) return;
  let ask = false;
  for (const b of list) {
    const d = turn().d.findLast((q) => checks.get(q.k)?.no === b.no),
      k = d && checks.get(d.k);
    if (!k) continue;
    photos.get(d.k)?.meta.igen.push(b.x == null ? null : [b.x, b.y, b.conf].map((v) => +v.toFixed(4)));
    const D = b.x != null && b.conf >= 0.4 && scoreAt(b.x, b.y);
    // rör inte en pil som någon redan svarat om eller rättat
    if (D && !k.ok && d.r && same(d, { n: d.r[0], m: d.r[1] }) && !same(D, d)) {
      k.alt = { n: D.n, m: D.m };
      if (!d.q) ask = d.q = 1;
    }
    if (b.done || d.q) k.wait = false;
  }
  if (ask) {
    save();
    render();
    status("Osäker pil", "warn");
    navigator.vibrate?.([30, 50, 30]);
    Sound.say(["check"], "Check that dart, please.", true);
  }
  settle();
}
// Pilarna hämtades utan att någon svarade: det kameran läste gäller
function accept() {
  for (const d of turn().d) {
    delete d.q;
    if (checks.has(d.k)) Object.assign(checks.get(d.k), { ok: true, wait: false });
  }
  onhold = true;
  save();
  render();
  settle();
}

// ---------- Zooma under matchen ----------
// Flyttas mobilen under matchen kan tavlan bli liten i bilden, och då syns inte spetsarna. När pilarna just har
// hämtats är tavlan tom och ingen kastar: passa på att zooma in igen.
const Nara = { fails: 0, lost: 0, moves: 0, tip: 0, due: 0 };
const zoomNow = () => track?.getSettings?.().zoom || 1;
async function rezoom() {
  const c = track?.getCapabilities?.().zoom;
  if (!crop || !pts) return;
  if (!c || zoomer.own || Nara.fails > 2) return sharpenNow();
  const now = zoomNow(),
    // lite marginal åt sidorna, så att en liten knuff inte flyttar tavlan ur bild
    z = Math.max(c.min, Math.min(c.max, now * Math.min(1200 / Math.max(crop.cw, crop.ch) / dens(), room() * 0.9, 3.5))),
    f = z / now;
  if (f < 1.3) return sharpenNow();
  const id = run,
    mid = [vw() / 2, vh() / 2],
    goal = pts.map((p) => p.map((v, i) => mid[i] + (v - mid[i]) * f));
  status("Zoomar in, vänta …", "warn");
  if (await setZoom(z)) {
    const t0 = Date.now();
    while (Date.now() - t0 < 3000) {
      await nap(300);
      if (id !== run) return;
      const r = await Vision.ask({ t: "follow", pts: goal, zoomed: true }, wholeFrame());
      if (id !== run) return;
      if (!r) continue;
      const g = await Vision.ask({ t: "start", pts: r.pts, lens: r.lens, w: vw(), h: vh(), dens: dens() });
      if (id !== run) return;
      ({ pts, lens } = g || r);
      aim(g?.gen);
      return;
    }
    await setZoom(now);
    await nap(500);
    if (id !== run) return;
  }
  Nara.fails++;
  await Vision.ask({ t: "fresh" });
  reTry = 0;
  await reAim();
}
// Går det inte att zooma mer men tavlan är liten: ta till 4K. Måtten ändras, så slingan riktar in sig själv igen.
async function sharpenNow() {
  if (crop.G.s >= HD.below || !HD.can()) return;
  status("Skärper bilden, vänta …", "warn");
  await HD.up();
  reTry = 0;
}
// Tavlan syns inte längre: zooma ut och leta där
async function zoomOut(now) {
  if (zoomer.own || zoomNow() < zoomer.start * 1.05 || (!now && ++Nara.lost < 2)) return false;
  Nara.lost = 0;
  const id = run;
  if (!(await setZoom(zoomer.start))) return false;
  await nap(500);
  if (id !== run) return false;
  await Vision.ask({ t: "fresh" });
  reTry = 0;
  return reAim();
}
// Ligger en bit av tavlan utanför kamerabilden? Då syns inte pilarna där.
function cutOff() {
  if (!pts) return false;
  const H = homography(CAL, pts);
  let n = 0;
  for (let a = 0; a < 36; a++) {
    const [x, y] = app(H, Math.sin(a / 5.73), Math.cos(a / 5.73));
    if (x < 0 || y < 0 || x > vw() || y > vh()) n++;
  }
  return n > 2;
}
// Har tavlan hoppat i bilden flera gånger sitter mobilen löst
function jumped(a, b) {
  if (!a || a.dim !== b.dim || a.zoom !== b.zoom) return;
  if (Math.hypot(a.x0 + a.cw / 2 - b.x0 - b.cw / 2, a.y0 + a.ch / 2 - b.y0 - b.ch / 2) < 0.06 * vw()) return;
  if (++Nara.moves % 3 === 0) Nara.tip = Date.now() + 12000;
}
// Vad som står överst när kameran är redo
function readyText(darts) {
  if (Date.now() < Nara.tip) return ["Mobilen rör sig. Sätt fast den", "warn"];
  if (cutOff()) return ["Hela tavlan syns inte. Vrid mobilen", "warn"];
  if (!darts && G0?.s < 0.95) return ["Redo, men flytta mobilen närmare", "warn"];
  return [darts ? "Redo för nästa pil" : "Redo, kasta", "on"];
}
