// ===== Betyg på hur mobilen står =====
// Gränserna kommer från mätningar: samma kast lästa från 14 platser och fem avstånd, och 198 felpilar från riktiga
// matcher. Störst betydelse har hur stor tavlan är i bilden. Rakt framifrån göms spetsen bakom pilen, och underifrån
// hänger pilen i vägen.
const Plats = { last: null, move: null, now: 100, level: "" };
// Rät linje mellan punkterna [x, y]
const along = (P, v) => {
  if (v <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++)
    if (v <= P[i][0]) {
      const [a, b] = P[i - 1],
        [c, d] = P[i];
      return b + ((d - b) * (v - a)) / (c - a);
    }
  return P.at(-1)[1];
};
// prettier-ignore
const P_SIZE = [[0.6, 0], [0.75, 0.25], [0.85, 0.42], [1, 0.62], [1.3, 0.88], [1.5, 1]],
  P_TILT = [[0, 0.32], [8, 0.45], [15, 0.72], [22, 1], [55, 1], [64, 0.62], [72, 0.35], [78, 0.05]],
  P_UNDER = [[12, 1], [20, 0.78], [33, 0.4], [45, 0.25]],
  P_MOVE = [[0.006, 1], [0.012, 0.75], [0.03, 0.4]];
// Hur många grader under tavlans mitt kameran sitter. En pil som sticker ut pekar i bilden bort från kameran.
function below(G) {
  const o = G.toImage(0, 0),
    d = G.out(0, 0, 40),
    [x, y] = G.toBoard(o[0] + d[0], o[1] + d[1]);
  return (-y / (Math.hypot(x, y) || 1)) * G.tilt;
}
// Hur mycket tavlan har rört sig i bilden sedan förra gången, jämfört med sin egen storlek
function sway() {
  const z = zoomNow(),
    dim = dimNow(),
    a = Plats.last;
  Plats.last = { pts: pts.map((p) => [...p]), z, dim, t: Date.now() };
  if (!a || a.z !== z || a.dim !== dim || Date.now() - a.t > 4000) return;
  const d = Math.max(...pts.map((p, i) => Math.hypot(p[0] - a.pts[i][0], p[1] - a.pts[i][1]))) / S0(pts);
  // en knuff ska synas direkt men klinga av när mobilen står still
  Plats.move = Math.max(d, (Plats.move ?? 0) * 0.6);
}
// Delarna från 0 till 1, betyget från 0 till 100 och det som är mest värt att ändra
function place() {
  const G = geom().G,
    safe = !(how === "guess" || ask20), // vet vi var 20 sitter vet vi också vad som är ned
    under = safe ? along(P_UNDER, below(G)) : 1,
    // bildpunkterna i 4K är lite mjukare än i den vanliga bilden
    size = along(P_SIZE, G.s / dens() ** 0.3),
    cut = cutOff();
  sway();
  const parts = {
      size: cut ? Math.min(size, 0.2) : size,
      tilt: Math.min(along(P_TILT, G.tilt), under),
      light: fine ? 1 : 0.5,
      still: touched || Plats.move == null ? 1 : along(P_MOVE, Plats.move),
    },
    low = Math.min(...Object.values(parts)),
    mean = 0.4 * parts.size + 0.3 * parts.tilt + 0.15 * parts.light + 0.15 * parts.still,
    raw = 100 * (0.55 * low + 0.45 * mean);
  // mjukt mellan mätningarna, och lite tröghet vid gränserna så att betyget inte hoppar fram och tillbaka
  Plats.now = Plats.level ? Plats.now * 0.4 + raw * 0.6 : raw;
  const was = Plats.level,
    edge = (at, up) => Plats.now >= at + (was && !up.includes(was) ? 2 : -2);
  Plats.level = edge(78, ["bra"]) ? "bra" : edge(50, ["bra", "hyfsad"]) ? "hyfsad" : "dålig";
  const worst = parts.size < low + 0.1 ? "size" : Object.keys(parts).find((k) => parts[k] === low),
    wide = track?.getCapabilities?.().zoom && room(true) / room() > 1.25;
  Plats.parts = parts;
  Plats.tip = cut
    ? "Hela tavlan syns inte. Vrid mobilen."
    : low >= 0.9
      ? ""
      : worst === "size"
        ? wide
          ? "Vrid mobilen så att tavlan står mitt i bilden. Då kan den zooma in mer."
          : "Ställ mobilen närmare, ungefär en meter bort."
        : worst === "light"
          ? "Tänd mer ljus på tavlan."
          : worst === "still"
            ? "Mobilen rör sig. Ställ den stadigt."
            : under < along(P_TILT, G.tilt)
              ? "Höj mobilen till bullens höjd eller lite över."
              : G.tilt < 30
                ? "Flytta mobilen åt sidan. Rakt framifrån göms spetsarna bakom pilarna."
                : "Flytta mobilen lite mer framför tavlan.";
  return Plats;
}
function placeReset() {
  Object.assign(Plats, { last: null, move: null, now: 100, level: "", parts: null, tip: "" });
}
