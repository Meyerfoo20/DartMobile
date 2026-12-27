// ===== Samma rum: en mobil filmar tavlan, den andra visar och ändrar poängen =====
// Mobilen som skapade rummet äger matchen. Den andra visar en kopia och ber om ändringar, så att allt räknas på ett ställe.
// Kopplingen är samma som online (net.js), men hela matchen följer med: alla spel, datorn och upp till fyra spelare.
const HOURS = 36e5;
Object.assign(Net, {
  stat: [HAND, ""], // vad kameramobilen säger just nu
  // ---------- Mobilen vid tavlan ----------
  async openRoom(code) {
    await this.host(code, true);
    if (!this.on) return;
    S.room = { code: this.code, t: Date.now() };
    save();
  },
  // Rummet hör till uppställningen eller matchen som visas. Går man någon annanstans stängs det.
  hosting: () => Net.local && !Net.remote && Net.me === 0,
  legKey: (M) => [M.id, M.setNo, M.legNo, M.names.join("|")].join("."),
  cast(force) {
    if (!this.live || !this.hosting()) return;
    const M = view === "play" ? S.match : null,
      m = { t: "rum", v: M ? "play" : "lobby", s: this.now() };
    if (M) {
      m.key = this.legKey(M);
      m.cam = !!stream;
      m.h = hist.length > 0 || M.turns.some((t) => t.d.length && !isBot(M, t.p));
      m.turns = M.turns.map((t) => ({
        p: t.p,
        d: t.d.map(({ n, m, k, q, c, r, v, a }) => ({
          n,
          m,
          k,
          ...(v ? { v, a } : {}),
          ...(q ? { q: 1 } : {}),
          ...(c ? { c: [+c[0].toFixed(3), +c[1].toFixed(3)] } : {}),
          ...(r ? { r } : {}),
        })),
      }));
    } else {
      const g = curGame(),
        L = lineup(),
        [needL, needS] = matchLen(g);
      Object.assign(m, { g, out: S.out, needL, needS, names: L.map((i) => names()[i]), fl: L.map((i) => S.fl[i]) });
    }
    const s = JSON.stringify(m);
    if (!force && s === this.sent) return;
    this.sent = s;
    // det som bara ändras mellan legen skickas en gång per leg
    if (M && (force || this.told !== m.key)) {
      const { turns, lu, team, cup, net, ...rest } = M;
      m.M = { ...rest, fl: M.names.map((_, i) => fl(i)), cup: cup != null };
      this.told = m.key;
    }
    this.send(m);
    if (force && M) for (const d of turn().d) this.closeup(d.k);
  },
  // Vad kameran säger, till exempel att pilarna ska hämtas
  now: () => ($("calib").hidden ? [$("stat").textContent, $("stat").className] : ["Kameran riktas in", ""]),
  tell() {
    if (!this.live || !this.hosting() || this.soon) return;
    this.soon = setTimeout(() => {
      this.soon = 0;
      const s = this.now();
      if (String(s) !== String(this.said2)) this.send({ t: "stat", s: (this.said2 = s) });
    }, 400);
  },
  // Närbilden av en pil, så att krysset går att dra till spetsen på den andra mobilen. Hörnens plats på tavlan följer med.
  async closeup(k) {
    const p = photos.get(k);
    if (!p || !this.live || !this.hosting() || this.conn.relay) return; // bilder går bara direkt mellan mobilerna
    const q = SQUARE.map(([a, b]) => p.board(p.cx + (a - 0.5) * p.w, p.cy + (b - 0.5) * p.w)),
      b = await new Promise((ok) => p.cv.toBlob(ok, "image/jpeg", 0.8));
    if (b) this.send({ t: "narbild", k, q, b: await b.arrayBuffer() });
  },
  // Den andra kom in: skriv dit namnet om det finns en tom plats
  meet() {
    const n = this.far.name,
      i = S.names.findIndex((_, j) => j !== trainee() && !S.bots[j] && unnamed(names()[j]));
    if (view !== "lobby" || S.tab !== "match" || i < 0 || unnamed(n) || S.names.some((q) => key(q) === key(n))) return;
    S.names[i] = n;
    save();
  },
  // Den andra mobilen tryckte på något
  obey(m) {
    const M = S.match,
      num = Number.isFinite;
    if (!this.hosting()) return;
    if (view !== "play" || !M || m.leg !== this.legKey(M)) return this.cast(true);
    if (m.a === "vrid") {
      if (!$("twist").open) return;
      return m.ja ? $("twyes").onclick() : $("twist").close();
    }
    if (m.a === "vidare") return goOn();
    if (m.a === "nasta") return next(false, !!(stream && calc(M).lock));
    // en rättning kan ta tillbaka en vinst
    if ($("winner").open) {
      $("winner").close();
      Sound.stopTune();
    }
    won = false;
    const at = Array.isArray(m.at) && m.at.length === 2 && m.at.every(num) ? m.at : null,
      s = at ? scoreAt(...at) : cleanDart({ ...m, a: m.b }),
      D = { ...(at ? { n: s.n, m: s.m, at } : s) };
    let ti = m.k ? M.turns.findIndex((t) => t.d.some((d) => d.k === m.k)) : cleanInt(m.ti, 0, M.turns.length - 1),
      i = m.k ? M.turns[ti]?.d.findIndex((d) => d.k === m.k) : cleanInt(m.i, 0, 2);
    const t = M.turns[ti],
      mine = t && !isBot(M, t.p);
    if (m.a === "summa") {
      const c = calc(M);
      if (!D.v || stream || c.lock || c.win >= 0 || notMe()) return this.cast(true);
      if (D.m && judge(D.n, c.P[c.p].rem, dblOut(M)) === "no") return this.cast(true);
      putSum(D);
    } else if (m.a === "kast" && !D.v) throwAt(D);
    else if (m.a === "angra") undo();
    else if (m.a === "satt" && mine && (m.k || t.d.length < 3)) setDart(D, ti, i);
    else if (m.a === "bort" && mine && m.k) dropDart(ti, i);
    const c = calc(S.match);
    if (c.win >= 0) winner(c);
    this.cast();
  },

  // ---------- Mobilen man har i handen ----------
  // Den egna pausade matchen läggs undan så länge
  borrow() {
    this.remote = true;
    this.kept = S.match;
    this.lob = null;
    S.match = null;
    S.join = { code: this.code, t: Date.now() };
    save();
    lock();
  },
  giveBack() {
    for (const i of ["winner", "ask", "sume", "edit", "hist", "twist", "menu"]) if ($(i).open) $(i).close();
    this.remote = false;
    S.match = this.kept;
    this.kept = null;
    photos.clear();
    won = false;
    if (!$("play").hidden) {
      view = "online";
      show("setup");
    }
  },
  // Lämna rummet, själv eller för att den andra avslutade
  part(why) {
    this.leave();
    this.why = why || "";
    show("setup");
    go("online");
  },
  ask(a, x) {
    if (!this.live) return navigator.vibrate?.([30, 40, 30]);
    navigator.vibrate?.(12);
    this.send({ t: "gor", a, leg: this.key, ...x });
  },
  mirror(m) {
    if (Array.isArray(m.s)) this.stat = cleanStat(m.s);
    if (m.v !== "play") {
      this.lob = cleanLobby(m);
      this.key = "";
      S.match = null;
      if (!$("play").hidden) {
        for (const i of ["winner", "ask", "sume", "edit", "hist", "twist", "menu"]) if ($(i).open) $(i).close();
        won = false;
        show("setup");
      }
      view = "room";
      return setup();
    }
    const fresh = this.key !== m.key;
    if (m.M) {
      const M = cleanRoom(m.M);
      if (!M) return;
      S.match = M;
    } else if (fresh || !S.match) return this.send({ t: "synka" });
    const T = roomTurns(m.turns, S.match.names.length);
    if (!T) return;
    const old = fresh ? 0 : S.match.turns.at(-1).d.at(-1)?.k;
    if (fresh) {
      photos.clear();
      won = false;
      if ($("edit").open) $("edit").close();
    }
    S.match.turns = T;
    this.key = m.key;
    this.cam = !!m.cam;
    this.h = !!m.h;
    const k = T.at(-1).d.at(-1)?.k;
    if (k && k !== old) newest = k;
    // pilen som ändras kan ha försvunnit
    if ($("edit").open && (et >= T.length || ei > T[et].d.length)) $("edit").close();
    view = "play";
    if ($("play").hidden) {
      show("play");
      guard();
      lock();
    }
    const c = calc(S.match);
    if (c.win < 0 && $("winner").open) {
      $("winner").close();
      won = false;
    }
    render();
    if (c.win >= 0 && !$("edit").open) winner(c);
  },
  photoOf(m) {
    if (!(m.b?.byteLength < 4e5) || !Array.isArray(m.q) || m.q.length !== 4 || !m.q.flat().every(Number.isFinite)) return;
    const im = new Image(),
      url = URL.createObjectURL(new Blob([m.b], { type: "image/jpeg" })),
      k = +m.k;
    im.onload = () => {
      const cv = Object.assign(document.createElement("canvas"), { width: 480, height: 480 }),
        to = homography(SQUARE, m.q),
        from = homography(m.q, SQUARE);
      cv.getContext("2d").drawImage(im, 0, 0, 480, 480);
      URL.revokeObjectURL(url);
      photos.set(k, { cv, cx: 0.5, cy: 0.5, w: 1, board: (u, v) => app(to, u, v), at: (u, v) => app(from, u, v) });
      if (photos.size > 45) photos.delete(photos.keys().next().value);
    };
    im.onerror = () => URL.revokeObjectURL(url);
    im.src = url;
  },
  question(m) {
    if (typeof m.q !== "string" || $("play").hidden) return;
    $("tw1").textContent = m.q.slice(0, 200);
    this.asked = true;
    if (!$("twist").open) $("twist").showModal();
  },
  // Kontakten kom eller försvann, eller någon gick med
  face() {
    if (this.remote) return $("play").hidden ? setup() : netBar();
    if ($("pair").open) this.live ? $("pair").close() : drawPair();
    if ($("play").hidden && $("calib").hidden && view === "lobby") setup();
  },
});
const SQUARE = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
// Är kameran igång, här eller på mobilen vid tavlan?
const hasCam = () => !!stream || (Net.remote && Net.cam);
$("twist").addEventListener("close", () => {
  if (Net.remote && Net.asked) Net.ask("vrid", { ja: 0 });
  Net.asked = false;
});

// ---------- Lita inte på det som kommer utifrån ----------
function cleanDart(d) {
  if (d?.v) return cleanSum(d);
  const n = +d?.n === 25 ? 25 : cleanInt(d?.n, 0, 20),
    m = n ? cleanInt(d.m, 0, n === 25 ? 2 : 3) : 0;
  return { n: m ? n : 0, m };
}
const cleanStat = (s) => [String(s[0] ?? "").slice(0, 80), ["on", "warn", "call"].includes(s[1]) ? s[1] : ""];
function roomTurns(T, many) {
  if (!Array.isArray(T) || !T.length || T.length > 2000) return null;
  return T.map((t) => ({
    p: cleanInt(t?.p, 0, many - 1),
    d: (Array.isArray(t?.d) ? t.d : []).slice(0, 3).map((d) => ({
      ...cleanDart(d),
      k: cleanInt(d?.k, 0, 9e15),
      ...(d?.q ? { q: 1 } : {}),
      ...(Array.isArray(d?.c) && d.c.slice(0, 2).every(Number.isFinite) ? { c: [d.c[0], d.c[1]] } : {}),
      ...(Array.isArray(d?.r) ? { r: ((q) => [q.n, q.m])(cleanDart({ n: d.r[0], m: d.r[1] })) } : {}),
    })),
  }));
}
const cleanNames = (L) =>
  (Array.isArray(L) ? L : []).slice(0, 4).map((n, i) => (String(n ?? "").trim() ? cleanName(n) : "Spelare " + (i + 1)));
function cleanLobby(m) {
  const N = cleanNames(m.names);
  if (!N.length || (!CLASSIC[m.g] && !MODES[m.g])) return null;
  return {
    game: String(m.g),
    out: m.out === "single" ? "single" : "double",
    needL: cleanInt(m.needL, 1, 11),
    needS: cleanInt(m.needS, 1, 7),
    names: N,
    fl: N.map((_, i) => cleanInt(m.fl?.[i], 0, 5)),
  };
}
function cleanRoom(R) {
  const L = R && cleanLobby({ ...R, g: R.game });
  if (!L) return null;
  const many = L.names.length,
    list = (v, hi) => L.names.map((_, i) => cleanInt(v?.[i], 0, hi)),
    M = newMatch({ ...L, start: cleanInt(R.start, 0, many - 1), bots: list(R.bots, 200), focus: cleanInt(R.focus, 0, 25) });
  return Object.assign(M, {
    id: cleanInt(R.id, 1, 9e15),
    date: cleanInt(R.date, 1, 9e15),
    setNo: cleanInt(R.setNo, 0, 99),
    legNo: cleanInt(R.legNo, 0, 99),
    sets: list(R.sets, 99),
    legs: list(R.legs, 99),
    inCup: !!R.cup,
    done: (Array.isArray(R.done) ? R.done : []).slice(0, 200).map((l) => {
      let t = [];
      try {
        t = pack(roomTurns(unpack(l.t), many) || []);
      } catch {}
      return { s: cleanInt(l?.s, 0, 99), l: cleanInt(l?.l, 0, 99), w: cleanInt(l?.w, -1, many - 1), t };
    }),
  });
}

// ---------- Sidorna ----------
$("onroom").onclick = () =>
  connect(async () => {
    useTeam("match");
    await Net.openRoom();
  }, $("onroom"));
// Koden ovanför uppställningen, på mobilen som ska stå vid tavlan
function drawCode() {
  const far = Net.live && Net.far;
  $("codet").textContent = far
    ? `${far.name} är med och kan ändra poängen från sin mobil`
    : "Tryck på Online på den andra mobilen och skriv koden. Du kan starta redan nu.";
  $("codeb").hidden = $("codes").hidden = !!far;
  $("codeb").textContent = Net.code;
}
// Medan mobilen vid tavlan ställs upp
function drawFollow() {
  const R = Net.lob,
    n = Net.far?.name || "";
  $("codet").textContent = !Net.live ? (n ? `Ingen kontakt med ${n}. Försöker igen …` : "Ansluter …") : `Du är med hos ${n}`;
  $("codeb").hidden = $("codes").hidden = $("game").hidden = true;
  $("startbar").hidden = true;
  const g = R?.game || "501";
  $("gpic").innerHTML = gamePic(g);
  $("gamet").textContent = gname(g);
  $("gsub").textContent = gameOf(g).about;
  $("lrules").innerHTML =
    `<p>Poängen dyker upp här så fort ${esc(n || "den andra")} har startat. Då kan du rätta pilar, lägga till, ångra och gå vidare härifrån.</p>`;
  $("whoh").hidden = false;
  $("whoh").innerHTML = "Spelare";
  $("whot").hidden = $("addrow").hidden = true;
  $("players").className = "n" + (R?.names.length || 1);
  $("players").innerHTML = (R?.names || [])
    .map(
      (q, i) =>
        `<button class="pc f${R.fl[i]}" disabled><b>${esc(q)}</b><small>${i || R.names.length < 2 ? "" : "Kastar först"}</small>${dartPic(R.fl[i])}</button>`,
    )
    .join("");
}
// Koppla en mobil mitt i en match, från menyn
function drawPair(err) {
  const far = Net.live && Net.far;
  $("paircode").textContent = Net.code && !err ? Net.code : "";
  $("paircode").hidden = !Net.code || !!err || !!far;
  $("pairt").textContent =
    err ||
    (far
      ? `${far.name} är med och kan ändra poängen från sin mobil.`
      : Net.code
        ? "Öppna Pilräknaren på den andra mobilen, tryck på Online och skriv koden. Sedan syns poängen där, och den går att ändra därifrån."
        : "Skapar en kod …");
  $("pairs").hidden = !Net.code || !!err || !!far;
  if (!$("paircode").hidden) fit($("paircode"), Math.min(innerWidth, 560) - 48, 84, 150, 74);
}
$("mpair").onclick = async () => {
  $("menu").close();
  $("pair").showModal();
  drawPair();
  if (Net.on) return;
  try {
    await Net.openRoom();
    drawPair();
  } catch (e) {
    Net.reset();
    drawPair(WHY[e.message] || "Kom inte fram till servern som kopplar ihop mobilerna. Försök igen om en stund.");
  }
};
$("pair").addEventListener("close", () => S.match && !$("play").hidden && armAuto(calc(S.match)));
$("pairs").onclick = () => shareCode($("pairs"));
