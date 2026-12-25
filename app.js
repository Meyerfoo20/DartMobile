{
  const $ = (i) => document.getElementById(i),
    esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const KEY = "pilraknaren1";
  let S = {
    game: "501",
    out: "double",
    names: ["Spelare 1", "Spelare 2"],
    voice: true,
    say: { dart: true, left: true },
    eng: "phone",
    match: null,
    adj: 0,
  };
  try {
    Object.assign(S, JSON.parse(localStorage.getItem(KEY) || "{}"));
  } catch {}
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(S));
    } catch {}
  };
  const show = (id) => ["setup", "calib", "play"].forEach((s) => ($(s).hidden = s !== id));

  // ---------- Spelregler ----------
  const val = (d) => d.n * d.m,
    lab = (d) =>
      !d.m ? "Miss" : d.n === 25 ? (d.m === 2 ? "Bull" : "25") : (d.m === 3 ? "T" : d.m === 2 ? "D" : "") + d.n;
  const CN = [20, 19, 18, 17, 16, 15, 25];
  function calc() {
    // räknar om allt från sparade kast, så ångra och rättning alltid blir rätt
    const M = S.match,
      N = M.names.length,
      X = M.game !== "cricket",
      st = +M.game;
    const P = M.names.map(() => ({ rem: st, pts: 0, mk: Object.fromEntries(CN.map((n) => [n, 0])), sc: 0, dn: 0 }));
    let win = -1,
      info = null;
    const rows = [];
    M.turns.forEach((t, ti) => {
      if (win >= 0) return;
      const p = P[t.p],
        from = p.rem;
      let bust = false,
        end = false,
        sum = 0,
        used = 0;
      for (const d of t.d) {
        if (end) break;
        used++;
        if (X) {
          sum += val(d);
          p.rem -= val(d);
          const ok = M.out !== "double" || d.m === 2;
          if (p.rem === 0 && ok) {
            win = t.p;
            end = true;
          } else if (p.rem < 0 || p.rem === 0 || (M.out === "double" && p.rem === 1)) {
            bust = end = true;
          }
        } else if (d.m && CN.includes(d.n)) {
          const a = Math.min(d.m, 3 - p.mk[d.n]);
          p.mk[d.n] += a;
          const ex = d.m - a;
          if (ex && P.some((q, i) => i !== t.p && q.mk[d.n] < 3)) {
            p.pts += ex * d.n;
            sum += ex * d.n;
          }
          if (CN.every((n) => p.mk[n] >= 3) && P.every((q) => q.pts <= p.pts)) {
            win = t.p;
            end = true;
          }
        }
      }
      if (bust) {
        p.rem = from;
        sum = 0;
      }
      p.sc += sum;
      p.dn += used;
      info = { p: t.p, ti, bust, sum, lock: end || t.d.length >= 3, used, rem: p.rem };
      rows.push(info);
    });
    return { P, win, ...info, X, rows };
  }
  const DARTS = [];
  for (let n = 20; n; n--) DARTS.push({ n, m: 3 });
  DARTS.push({ n: 25, m: 2 });
  for (let n = 20; n; n--) DARTS.push({ n, m: 1 });
  DARTS.push({ n: 25, m: 1 });
  for (const n of [20, 16, 18, 12, 10, 8, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1]) DARTS.push({ n, m: 2 });
  const LAST = [20, 16, 18, 12, 10, 8, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1]
      .map((n) => ({ n, m: 2 }))
      .concat({ n: 25, m: 2 }),
    memo = {};
  function checkout(r, k, dbl) {
    const id = r + "/" + k + dbl;
    if (id in memo) return memo[id];
    let res = null;
    const L = dbl ? LAST : [...DARTS.filter((d) => d.m === 1), ...DARTS.filter((d) => d.m > 1)];
    for (let n = 1; n <= k && !res; n++) {
      if (n === 1) {
        const d = L.find((d) => val(d) === r);
        if (d) res = [d];
      } else
        for (const e of L) {
          const q = r - val(e);
          if (q <= 0) continue;
          if (n === 2) {
            const a = [...DARTS.filter((d) => d.m === 1), ...DARTS.filter((d) => d.m > 1)].find((d) => val(d) === q);
            if (a) {
              res = [a, e];
              break;
            }
          } else {
            let f = null;
            for (const a of DARTS) {
              const b = q - val(a);
              if (b <= 0) continue;
              const c = DARTS.find((d) => val(d) === b);
              if (c) {
                f = [a, c, e];
                break;
              }
            }
            if (f) {
              res = f;
              break;
            }
          }
        }
    }
    return (memo[id] = res);
  }
  function newMatch(names, legs, start) {
    S.match = {
      game: S.game,
      out: S.out,
      names,
      legs: legs || names.map(() => 0),
      start: start || 0,
      turns: [{ p: start || 0, d: [] }],
    };
    save();
  }
  const turn = () => S.match.turns.at(-1);
  let skip = false,
    won = false,
    kid = Date.now(),
    hist = [];
  // Varje ändring sparas först, så att Ångra tar tillbaka kast, rättningar och spelarbyten
  const mark = () => {
    hist.push(JSON.stringify(S.match.turns));
    if (hist.length > 80) hist.shift();
  };
  function addDart(d, q) {
    const c = calc();
    if (c.lock || c.win >= 0) return null;
    mark();
    const x = { n: d.n, m: d.m, k: ++kid, ...(q ? { q: 1 } : {}) };
    turn().d.push(x);
    return x;
  }
  function after(d) {
    save();
    const c = calc();
    render();
    if (c.win >= 0) return winner(c);
    const a = [];
    if (d && S.say.dart) {
      const al = d.q ? options(d)[1] : null;
      a.push(al ? `Osäker. ${spoken(d)} eller ${spoken(al).toLowerCase()}?` : spoken(d) + ".");
    }
    if (c.lock) a.push(result(c));
    say(a.join(" "));
  }
  // Så här säger speakern en runda
  function result(r) {
    const c = calc(),
      n = S.match.names[r.p],
      left = c.P[r.p].rem;
    if (r.bust) return `Tjock! ${n} står kvar på ${ord(left)}.`;
    return (
      (!r.sum
        ? c.X
          ? "Inga poäng."
          : "Inga poäng den här rundan."
        : cap(ord(r.sum)) + (r.sum >= 100 ? "!" : c.X ? "." : " poäng.")) +
      (c.X && S.say.left ? ` ${cap(ord(left))} kvar.` : "")
    );
  }
  function next(auto) {
    const M = S.match,
      t = turn();
    if (calc().win >= 0) return;
    if (!auto && tracker && tracker.darts > 0) skip = true;
    mark();
    M.turns.push({ p: (t.p + 1) % M.names.length, d: [] });
    save();
    render();
    const c = calc(),
      r = c.P[c.p].rem,
      co = c.X && S.say.left && r <= 170 ? checkout(r, 3, M.out === "double") : null,
      n = M.names.length > 1 ? M.names[c.p] : "";
    if (co) say(`${n ? n + ", du" : "Du"} behöver ${ord(r)}. ${cap(co.map(spoken).join(", ").toLowerCase())}.`, true);
    else if (n) say(n + ".", true);
  }
  function undo() {
    const M = S.match;
    if (hist.length) M.turns = JSON.parse(hist.pop());
    else {
      if (!turn().d.length && M.turns.length > 1) M.turns.pop();
      turn().d.pop();
    }
    won = false;
    save();
    render();
  }
  function winner(c) {
    if (won) return;
    won = true;
    const n = S.match.names[c.win],
      p = c.P[c.win];
    $("wt").textContent = n + " vinner!";
    $("winner").className = "p" + c.win;
    $("ws").textContent = c.X
      ? `${p.dn} pilar, snitt ${((p.sc / p.dn) * 3).toFixed(1).replace(".", ",")} per tre pilar.`
      : `${p.pts} poäng på ${p.dn} pilar.`;
    $("winner").showModal();
    say(`Game shot! ${n} vinner på ${ord(p.dn)} pilar!`);
  }
  $("again").onclick = () => {
    const M = S.match,
      w = calc().win;
    M.legs[w]++;
    $("winner").close();
    won = false;
    hist = [];
    skip = !!(tracker && tracker.darts);
    newMatch(M.names, M.legs, (M.start + 1) % M.names.length);
    render();
    hello();
  };
  $("wfix").onclick = () => {
    const c = calc();
    $("winner").close();
    won = false;
    openEdit(c.ti, S.match.turns[c.ti].d.length - 1);
  };
  $("wend").onclick = () => {
    $("winner").close();
    won = false;
    quit();
  };
  $("winner").addEventListener("cancel", (e) => e.preventDefault());

  // ---------- Speaker ----------
  const E1 = [
      "noll",
      "ett",
      "två",
      "tre",
      "fyra",
      "fem",
      "sex",
      "sju",
      "åtta",
      "nio",
      "tio",
      "elva",
      "tolv",
      "tretton",
      "fjorton",
      "femton",
      "sexton",
      "sjutton",
      "arton",
      "nitton",
    ],
    E10 = ["", "", "tjugo", "trettio", "fyrtio", "femtio", "sextio", "sjuttio", "åttio", "nittio"];
  function ord(n) {
    if (n < 20) return E1[n];
    if (n < 100) return E10[(n / 10) | 0] + (n % 10 ? E1[n % 10] : "");
    const h = (n / 100) | 0,
      r = n % 100;
    return (h === 1 ? "ett" : E1[h]) + "hundra" + (r ? ord(r) : "");
  }
  const cap = (t) => t[0].toUpperCase() + t.slice(1);
  const spoken = (d) =>
    !d.m
      ? "Miss"
      : d.n === 25
        ? d.m === 2
          ? "Bullseye"
          : "Tjugofem"
        : d.m === 1
          ? cap(ord(d.n))
          : (d.m === 3 ? "Trippel " : "Dubbel ") + ord(d.n);
  let tts = null,
    line = 0,
    phoneBad = false,
    chain = Promise.resolve();
  window.claude
    ?.use?.("tts")
    .then((t) => {
      tts = t;
      speakerUI();
    })
    .catch(() => {});
  const synth = window.speechSynthesis;
  synth?.getVoices();
  const svVoice = () => {
    const v = synth?.getVoices() || [];
    return v
      .filter((v) => /^sv/i.test(v.lang))
      .sort(
        (a, b) => /natural|google|enhanced|premium/i.test(b.name) - /natural|google|enhanced|premium/i.test(a.name),
      )[0];
  };
  // queue: vänta tills det som sägs nu är klart i stället för att avbryta
  function say(t, queue) {
    if (!S.voice || !t) return;
    const id = queue ? line : ++line;
    if (tts && (S.eng === "claude" || phoneBad || !synth || (synth.getVoices().length && !svVoice())))
      return claudeSay(t, id, queue);
    if (!synth) return;
    const go = () => {
      if (id !== line) return;
      const u = new SpeechSynthesisUtterance(t);
      u.lang = "sv-SE";
      u.rate = 1.05;
      const v = svVoice();
      if (v) u.voice = v;
      let ok = false;
      u.onstart = () => (ok = true);
      u.onerror = (e) => {
        if (!/cancel|interrupt/.test(e.error)) bad();
      };
      const bad = () => {
        if (ok || id !== line || (synth.speaking && queue)) return;
        ok = true;
        if (tts) {
          phoneBad = true;
          synth.cancel();
          claudeSay(t, id);
        }
      };
      try {
        synth.resume();
        synth.speak(u);
      } catch {
        bad();
      }
      if (!queue) setTimeout(bad, 2500);
    };
    if (!queue && (synth.speaking || synth.pending)) {
      synth.cancel();
      setTimeout(go, 60);
    } else go();
  }
  function claudeSay(t, id, queue) {
    const run = async () => {
      if (id !== line || !tts) return;
      const t0 = Date.now();
      try {
        await tts.speak(t, { language: "sv", rate: 1.1 });
      } catch (e) {
        const c = e?.code;
        if (c === "not_granted") {
          tts = null;
          speakerUI();
        } else if (id === line && Date.now() - t0 < 400 && !/busy|rate_limited|stopped|replaced/.test(c || ""))
          try {
            await tts.speak(t);
          } catch {}
      }
    };
    chain = queue ? chain.then(run) : run();
  }
  function hush() {
    line++;
    synth?.cancel();
    try {
      tts?.stop();
    } catch {}
  }
  function hello() {
    const M = S.match;
    say(M.names.length > 1 ? `Game on! ${M.names[turn().p]} börjar.` : "Game on!");
  }
  function speakerUI() {
    const o = [
      ["På", "1"],
      ["Av", ""],
    ]
      .map(([t, v]) => `<button data-v="${v}" aria-pressed="${S.voice === !!v}">${t}</button>`)
      .join("");
    $("spon").innerHTML = $("spon2").innerHTML = o;
    $("saydart").checked = S.say.dart;
    $("sayleft").checked = S.say.left;
    $("snd")
      .querySelector("use")
      .setAttribute("href", S.voice ? "#i-sp" : "#i-mu");
    $("snd").setAttribute("aria-label", S.voice ? "Speaker på" : "Speaker av");
    $("eng").hidden = !tts;
    $("eng").innerHTML = [
      ["Mobilens röst", "phone"],
      ["Claudes röst", "claude"],
    ]
      .map(([t, v]) => `<button data-v="${v}" aria-pressed="${S.eng === v}">${t}</button>`)
      .join("");
  }
  $("spon").onclick = $("spon2").onclick = (e) => {
    const v = e.target.dataset.v;
    if (v == null) return;
    S.voice = !!v;
    save();
    speakerUI();
    v ? say("Speakern är på.") : hush();
  };
  $("eng").onclick = (e) => {
    const v = e.target.dataset.v;
    if (!v) return;
    S.eng = v;
    phoneBad = false;
    save();
    speakerUI();
    test();
  };
  const test = () => {
    if (!S.voice) {
      S.voice = true;
      save();
      speakerUI();
    }
    say("Trippel tjugo. Etthundraåttio!");
  };
  $("listen").onclick = $("listen2").onclick = test;
  $("saydart").onchange = (e) => {
    S.say.dart = e.target.checked;
    save();
  };
  $("sayleft").onchange = (e) => {
    S.say.left = e.target.checked;
    save();
  };
  $("snd").onclick = () => {
    speakerUI();
    $("sp").showModal();
  };
  $("spx").onclick = () => $("sp").close();

  // ---------- Rita spelet ----------
  const tile = (d, ti, i, big) =>
    `<button class="dt ${d ? (d.q ? "q" : "") : "e"}" data-t="${ti}" data-i="${i}" aria-label="Pil ${i + 1}: ${d ? lab(d) + (d.q ? ", osäker" : "") + ". Ändra" : "inte kastad. Lägg till"}">${d ? lab(d) + (big ? `<small>${d.q ? "Osäker" : "Ändra"}</small>` : "") : big ? "–" : "+"}</button>`;
  let shown = "";
  function render() {
    const M = S.match;
    if (!M) return;
    const c = calc(),
      t = turn(),
      p = c.P[c.p];
    $("play").className = "p" + c.p + (c.X ? "" : " cr");
    $("who").textContent = M.names[c.p];
    $("rem").hidden = !c.X;
    $("cricket").hidden = c.X;
    if (c.X) {
      const key = c.p + "/" + p.rem;
      if (key !== shown) {
        shown = key;
        const R = $("rem");
        R.textContent = p.rem;
        R.classList.remove("pop");
        void R.offsetWidth;
        R.classList.add("pop");
      }
      const left = 3 - t.d.length,
        co = !c.lock && p.rem <= 170 ? checkout(p.rem, left, M.out === "double") : null;
      $("tip").innerHTML = c.bust
        ? "Tjock! Hämta pilarna"
        : c.lock
          ? c.sum === 180
            ? "180! Hämta pilarna"
            : "Hämta pilarna"
          : co
            ? co.map((d) => `<b>${lab(d)}</b>`).join("")
            : "";
    } else {
      const mk = (k) =>
        [
          "",
          '<svg viewBox="0 0 24 24"><path d="M5 19L19 5"/></svg>',
          '<svg viewBox="0 0 24 24"><path d="M5 19L19 5M5 5l14 14"/></svg>',
          '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M7 17L17 7M7 7l10 10"/></svg>',
        ][k];
      $("cricket").innerHTML =
        "<tr><th></th>" +
        M.names.map((n, i) => `<th class="${i === c.p ? "cur" : ""}">${esc(n)}</th>`).join("") +
        "</tr>" +
        CN.map(
          (n) =>
            `<tr><th>${n === 25 ? "Bull" : n}</th>${c.P.map((q, i) => `<td class="${i === c.p ? "cur" : ""}">${mk(q.mk[n])}</td>`).join("")}</tr>`,
        ).join("") +
        "<tr><th>Poäng</th>" +
        c.P.map((q, i) => `<td class="${i === c.p ? "cur" : ""}">${q.pts}</td>`).join("") +
        "</tr>";
      $("tip").textContent = c.lock ? "Hämta pilarna" : "";
    }
    const T = M.turns.length - 1;
    $("darts").innerHTML =
      [0, 1, 2].map((i) => tile(t.d[i], T, i, true)).join("") + `<div id="sum">${c.sum}<small>rundan</small></div>`;
    // osäker pil: rätta med ett enda tryck
    const qi = t.d.findLastIndex((d) => d.q),
      q = t.d[qi];
    $("quick").hidden = !q;
    if (q) {
      const o = options(q).slice(0, 3);
      $("quick").innerHTML =
        `<span>Pil ${qi + 1}?</span>` +
        o.map((a) => `<button data-i="${qi}" data-n="${a.n}" data-m="${a.m}"><b>${lab(a)}</b></button>`).join("") +
        `<button data-i="${qi}">Annat</button>`;
    }
    const L = M.turns[T - 1],
      R = c.rows[T - 1];
    $("last").hidden = !L;
    if (L)
      $("last").innerHTML =
        `<span>Förra rundan<br>${esc(M.names[L.p])}: ${R.bust ? "tjock" : R.sum}</span>` +
        [0, 1, 2].map((i) => tile(L.d[i], T - 1, i)).join("") +
        '<button class="all">Alla</button>';
    $("list").innerHTML = M.names
      .map((n, i) => {
        const q = c.P[i];
        return `<div class="p${i} ${i === c.p ? "cur" : ""}"><span>${esc(n)}</span><b>${c.X ? q.rem : q.pts}</b><small>${c.X ? "Snitt " + (q.dn ? ((q.sc / q.dn) * 3).toFixed(1).replace(".", ",") : "–") + ", l" : "L"}eg ${M.legs[i]}</small></div>`;
      })
      .join("");
    $("next").textContent = M.names.length > 1 ? "Nästa spelare" : "Nästa runda";
    if ($("hist").open) drawHist();
  }
  function drawHist() {
    const M = S.match,
      c = calc();
    $("hl").innerHTML = c.rows
      .map(
        (r) =>
          `<div class="p${r.p}"><span>${esc(M.names[r.p])}<small>${r.bust ? "Tjock" : r.sum + " poäng"}${c.X ? ", " + r.rem + " kvar" : ""}</small></span>${[0, 1, 2].map((i) => tile(M.turns[r.ti].d[i], r.ti, i)).join("")}</div>`,
      )
      .reverse()
      .join("");
  }

  // ---------- Ändra en pil ----------
  // Förslag: det kameran läste först, sedan de närmaste fälten
  const options = (d) =>
    d?.c ? [d, ...alternatives(d.c[0], d.c[1]).filter((a) => a.n !== d.n || a.m !== d.m)].slice(0, 4) : [];
  const photos = new Map();
  let et = 0,
    ei = 0,
    em = 1,
    cross = null;
  const same = (a, b) => a && b && a.n === b.n && a.m === b.m;
  function pad() {
    $("mult").innerHTML = [
      ["Enkel", 1],
      ["Dubbel", 2],
      ["Trippel", 3],
    ]
      .map(([t, m]) => `<button data-m="${m}" aria-pressed="${m === em}">${t}</button>`)
      .join("");
    $("nums").innerHTML =
      [...Array(20)].map((_, i) => `<button data-n="${i + 1}">${i + 1}</button>`).join("") +
      `<button data-n="0">0</button><button class="w" data-n="25" data-m="1">25</button><button class="w2" data-n="25" data-m="2">Bull 50</button>`;
  }
  function openEdit(ti, i) {
    const t = S.match.turns[ti];
    if (!t) return;
    et = ti;
    ei = Math.min(i, t.d.length);
    const d = t.d[ei];
    if (!d && ti === S.match.turns.length - 1 && calc().lock) return;
    em = 1;
    $("edt").textContent = `${S.match.names[t.p]}, pil ${ei + 1}`;
    $("eddel").hidden = !d;
    const o = options(d),
      ph = d && photos.get(d.k);
    $("fix").hidden = !ph && o.length < 2;
    $("fix").className = ph ? "" : "nop";
    $("alts").innerHTML = o
      .map((a, j) => `<button data-n="${a.n}" data-m="${a.m}">${lab(a)}${j ? "" : "<small>stämmer</small>"}</button>`)
      .join("");
    $("phs").textContent = ph
      ? "Välj rätt poäng, eller dra krysset till pilens spets."
      : o.length > 1
        ? "Välj rätt poäng."
        : "Vad blev det?";
    $("phuse").hidden = true;
    cross = ph ? { ph, x: 0.5 + (ph.tx - ph.cx) / ph.w, y: 0.5 + (ph.ty - ph.cy) / ph.w } : null;
    drawPhoto();
    pad();
    if (!$("edit").open) $("edit").showModal();
  }
  function drawPhoto() {
    if (!cross) return;
    const C = $("phc"),
      x = C.getContext("2d"),
      X = cross.x * 480,
      Y = cross.y * 480;
    x.drawImage(cross.ph.cv, 0, 0, 480, 480);
    for (const [c, w] of [
      ["#000", 7],
      ["#ffd23f", 3],
    ]) {
      x.strokeStyle = c;
      x.lineWidth = w;
      x.beginPath();
      x.arc(X, Y, 26, 0, 7);
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        x.moveTo(X + a * 9, Y + b * 9);
        x.lineTo(X + a * 44, Y + b * 44);
      }
      x.stroke();
    }
  }
  let pd = null;
  $("phc").onpointerdown = (e) => {
    if (!cross) return;
    $("phc").setPointerCapture(e.pointerId);
    pd = { x: e.clientX, y: e.clientY, cx: cross.x, cy: cross.y, t: Date.now(), far: 0 };
  };
  $("phc").onpointermove = (e) => {
    if (!pd) return;
    const b = $("phc").getBoundingClientRect(),
      w = Math.min(b.width, b.height),
      dx = (e.clientX - pd.x) / w,
      dy = (e.clientY - pd.y) / w;
    pd.far = Math.max(pd.far, Math.hypot(dx, dy) * w);
    if (pd.far > 6) aimAt(pd.cx + dx * 0.7, pd.cy + dy * 0.7);
  }; // lite långsammare än fingret, för precision
  $("phc").onpointerup = $("phc").onpointercancel = (e) => {
    if (!pd) return;
    if (pd.far <= 6 && e.type === "pointerup") {
      const b = $("phc").getBoundingClientRect(),
        w = Math.min(b.width, b.height);
      aimAt((e.clientX - b.left - (b.width - w) / 2) / w, (e.clientY - b.top - (b.height - w) / 2) / w);
    }
    pd = null;
  };
  function aimAt(x, y) {
    cross.x = Math.max(0, Math.min(1, x));
    cross.y = Math.max(0, Math.min(1, y));
    drawPhoto();
    const p = cross.ph,
      b = p.board(p.cx + (cross.x - 0.5) * p.w, p.cy + (cross.y - 0.5) * p.w),
      q = scoreAt(...b);
    cross.pick = { ...q, at: b };
    $("phuse").hidden = false;
    $("phuse").textContent = `Använd ${q.m ? lab(q) : "Miss"}`;
  }
  // Rättar du en kamerapil lär sig sidan om spetsarna mäts för kort eller för långt
  function learn(d, nw) {
    if (!d?.c) return;
    const [x, y, ax, ay] = d.c,
      L = RMM * RMM;
    let t = null;
    if (nw.at) {
      const ex = nw.at[0] - x,
        ey = nw.at[1] - y,
        a = (ex * ax + ey * ay) * L,
        pp = Math.abs(ex * ay - ey * ax) * L;
      if (Math.abs(a) < 10 && pp < 6) t = a;
    } else
      for (let k = 0.25; k <= 9 && t === null; k += 0.25)
        for (const s of [1, -1]) if (t === null && same(scoreAt(x + ax * k * s, y + ay * k * s), nw)) t = s * (k + 0.5);
    if (t !== null) {
      S.adj = Math.max(-4, Math.min(4, (S.adj || 0) + 0.3 * t));
      if (tracker) tracker.adj = S.adj;
    }
  }
  function setDart(nw, ti = et, i = ei) {
    const t = S.match.turns[ti];
    if ($("edit").open) $("edit").close();
    if (!t) return;
    const old = t.d[i];
    if (same(old, nw)) {
      if (old.q) {
        mark();
        delete old.q;
        save();
        render();
      }
      return;
    }
    mark();
    learn(old, nw);
    const d = { n: nw.n, m: nw.m, k: old?.k || ++kid };
    if (old?.c) d.c = nw.at ? [nw.at[0], nw.at[1], old.c[2], old.c[3]] : old.c;
    t.d[Math.min(i, t.d.length)] = d;
    won = false;
    if (!old && ti === S.match.turns.length - 1) return after(d);
    save();
    render();
    const c = calc();
    if (c.win >= 0) return winner(c);
    const r = c.rows[ti];
    say(`Rättat till ${spoken(d).toLowerCase()}. ` + (r?.lock ? result(r) : ""));
  }
  const pickTile = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.t != null) openEdit(+b.dataset.t, +b.dataset.i);
    else if (b.className === "all") {
      $("hist").showModal();
      drawHist();
    }
  };
  $("darts").onclick = $("last").onclick = $("hl").onclick = pickTile;
  $("hx").onclick = () => $("hist").close();
  $("quick").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const T = S.match.turns.length - 1,
      i = +b.dataset.i;
    b.dataset.n == null ? openEdit(T, i) : setDart({ n: +b.dataset.n, m: +b.dataset.m }, T, i);
  };
  $("mult").onclick = (e) => {
    const m = e.target.dataset.m;
    if (m) {
      em = +m;
      pad();
    }
  };
  $("nums").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const n = +b.dataset.n;
    setDart(n ? { n, m: +b.dataset.m || em } : { n: 0, m: 0 });
  };
  $("alts").onclick = (e) => {
    const b = e.target.closest("button");
    if (b) setDart({ n: +b.dataset.n, m: +b.dataset.m });
  };
  $("phuse").onclick = () => cross?.pick && setDart(cross.pick);
  $("eddel").onclick = () => {
    mark();
    S.match.turns[et].d.splice(ei, 1);
    won = false;
    $("edit").close();
    save();
    render();
  };
  $("edx").onclick = () => $("edit").close();
  $("edit").addEventListener("close", () => {
    const c = S.match && calc();
    if (c && c.win >= 0) winner(c);
  });
  for (const i of ["edit", "hist", "sp"])
    $(i).addEventListener("click", (e) => {
      if (e.target === $(i)) $(i).close();
    });
  $("miss").onclick = () => {
    const d = addDart({ n: 0, m: 0 });
    if (d) after(d);
  };
  $("undo").onclick = undo;
  $("next").onclick = () => next(false);

  // ---------- Affischen ----------
  {
    const pt = (r, a) => [(r * Math.sin(a)).toFixed(1), (-r * Math.cos(a)).toFixed(1)].join(" "),
      D = Math.PI / 180,
      seg = (r0, r1, i) => {
        const a = (i * 18 - 9) * D,
          b = (i * 18 + 9) * D;
        return `M${pt(r0, a)}L${pt(r1, a)}A${r1} ${r1} 0 0 1 ${pt(r1, b)}L${pt(r0, b)}A${r0} ${r0} 0 0 0 ${pt(r0, a)}Z`;
      };
    let g = "";
    const P = { b: "", s: "", r: "", g: "" };
    for (let i = 0; i < 20; i++) {
      const e = i % 2 === 0;
      P[e ? "b" : "s"] += seg(16, 170, i);
      P[e ? "r" : "g"] += seg(99, 107, i) + seg(162, 170, i);
    }
    g += `<circle r="225" fill="#0f0c0a"/><path d="${P.b}" fill="#1e1a16"/><path d="${P.s}" fill="#e8d2a2"/><path d="${P.r}" fill="#d42a35"/><path d="${P.g}" fill="#0c7a4d"/><circle r="16" fill="#0c7a4d"/><circle r="6.5" fill="#d42a35"/>`;
    g +=
      '<g fill="none" stroke="#cfc8b8" stroke-width="1.2">' +
      [6.5, 16, 99, 107, 162, 170].map((r) => `<circle r="${r}"/>`).join("") +
      `<path d="${[...Array(20)].map((_, i) => `M${pt(16, (i * 18 + 9) * D)}L${pt(170, (i * 18 + 9) * D)}`).join("")}"/></g>`;
    g +=
      '<g fill="#fbf4e4" font-family="Big Shoulders Display,Barlow Condensed,Arial Narrow,sans-serif" font-weight="800" font-size="36" text-anchor="middle">' +
      ORDER.map((n, i) => {
        const a = i * 18 * D;
        return `<text x="${(197 * Math.sin(a)).toFixed(1)}" y="${(12.5 - 197 * Math.cos(a)).toFixed(1)}">${n}</text>`;
      }).join("") +
      '</g><circle r="225" fill="url(#lit)"/>';
    const dart = (x, y, a, k) =>
      `<g transform="translate(${x} ${y}) rotate(${a + 34})" fill="#000" opacity=".35"><path d="M0 0L40-2 42-6 96-6 98-3 126-3 140-17 182-17 172 0 182 17 140 17 126 3 98 3 96 6 42 6 40 2Z"/></g><g transform="translate(${x} ${y}) rotate(${a}) scale(${k})"><path d="M0 0L42-2V2Z" fill="#d9d6cf"/><path d="M40-3Q44-7 52-7H92Q98-7 100-4V4Q98 7 92 7H52Q44 7 40 3Z" fill="#8b8578"/><path d="M42-3Q46-7 52-7H92Q98-7 100-4V-2H41Z" fill="#cfcabc"/><path d="M56-7V7M61-7V7M66-7V7M71-7V7M76-7V7M81-7V7M86-7V7" stroke="#4d483f" stroke-width="1.5"/><path d="M100-3H132V3H100Z" fill="#17130f"/><path d="M124 0L142-20H186L176 0Z" fill="#ffd23f"/><path d="M124 0L142 20H186L176 0Z" fill="#c99a12"/><path d="M124 0H176" stroke="#17130f" stroke-width="1.5"/></g>`;
    $("poster").innerHTML =
      `<defs><radialGradient id="lit" cx="38%" cy="24%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></radialGradient></defs><ellipse cx="218" cy="292" rx="230" ry="230" fill="#8d1019"/><g transform="translate(232 268)">${g}${dart(8, -101, -36, 0.92)}${dart(-8, -104, -98, 0.9)}${dart(1, -104, -64, 0.95)}</g>`;
  }

  // ---------- Start ----------
  const seg = (id, opts, k) => {
    $(id).innerHTML = opts.map(([t, v]) => `<button data-v="${v}" aria-pressed="${S[k] === v}">${t}</button>`).join("");
  };
  function setup() {
    seg(
      "game",
      [
        ["301", "301"],
        ["501", "501"],
        ["701", "701"],
        ["Cricket", "cricket"],
      ],
      "game",
    );
    seg(
      "out",
      [
        ["Dubbel ut", "double"],
        ["Rak ut", "single"],
      ],
      "out",
    );
    $("outf").hidden = S.game === "cricket";
    $("players").innerHTML = S.names
      .map(
        (n, i) =>
          `<div class="pl p${i}"><i style="background:var(--pc)"></i><input id="p${i}" maxlength="16" aria-label="Spelare ${i + 1}" value="${esc(n)}">${S.names.length > 1 ? `<button data-d="${i}" aria-label="Ta bort spelare ${i + 1}">Ta bort</button>` : ""}</div>`,
      )
      .join("");
    $("addp").hidden = S.names.length >= 4;
    speakerUI();
    const open = S.match && S.match.turns.some((t) => t.d.length);
    $("cam").textContent = open ? "Fortsätt med kamera" : "Starta med kamera";
    $("nocam").textContent = open ? "Utan kamera" : "Utan kamera";
    if (open && !$("fresh")) {
      const b = document.createElement("button");
      b.id = "fresh";
      b.textContent = "Kasta pågående spel och börja nytt";
      b.style.gridColumn = "1/-1";
      b.onclick = () => {
        S.match = null;
        save();
        setup();
      };
      $("nocam").after(b);
    } else if (!open) $("fresh")?.remove();
  }
  const pick = (k) => (e) => {
    const v = e.target.dataset.v;
    if (v) {
      S[k] = v;
      S.match = null;
      save();
      setup();
    }
  };
  $("game").onclick = pick("game");
  $("out").onclick = pick("out");
  $("players").oninput = (e) => {
    S.names[+e.target.id.slice(1)] = e.target.value;
    if (S.match && S.match.names.length === S.names.length)
      S.match.names = S.names.map((n, i) => n.trim() || "Spelare " + (i + 1));
    save();
  };
  $("players").onclick = (e) => {
    const d = e.target.dataset.d;
    if (d != null) {
      S.names.splice(+d, 1);
      S.match = null;
      save();
      setup();
    }
  };
  $("addp").onclick = () => {
    S.names.push("Spelare " + (S.names.length + 1));
    S.match = null;
    save();
    setup();
  };
  function begin() {
    if (!S.match) newMatch(S.names.map((n, i) => n.trim() || "Spelare " + (i + 1)));
    show("play");
    render();
    speakerUI();
    lock();
    hello();
  }
  let wl = null;
  async function lock() {
    try {
      wl = await navigator.wakeLock?.request("screen");
    } catch {}
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && (!$("play").hidden || !$("calib").hidden)) lock();
  });
  function quit() {
    stopCam();
    hush();
    S.match = null;
    save();
    setup();
    show("setup");
  }
  $("quit").onclick = () => {
    stopCam();
    hush();
    try {
      wl?.release();
    } catch {}
    setup();
    show("setup");
  };
  $("nocam").onclick = () => {
    stopCam();
    status("Utan kamera", "");
    begin();
  };

  // ---------- Kamera ----------
  const vid = $("vid");
  let stream = null,
    track = null,
    tracker = null,
    crop = null,
    timer = 0,
    pts = null,
    touched = false,
    calTimer = 0,
    shots = [];
  const work = document.createElement("canvas"),
    wx = work.getContext("2d", { willReadFrequently: true });
  function fail(t) {
    $("err").textContent = t;
    $("err").hidden = false;
    stopCam();
    show("setup");
    scrollTo(0, 0);
  }
  function stopCam() {
    clearTimeout(timer);
    clearTimeout(calTimer);
    stream?.getTracks().forEach((t) => t.stop());
    stream = track = tracker = null;
    $("thumb").hidden = true;
  }
  $("cam").onclick = async () => {
    $("err").hidden = true;
    save();
    if (!navigator.mediaDevices?.getUserMedia)
      return fail("Webbläsaren släpper inte fram kameran här. Öppna sidan i Chrome eller Safari via en https-adress.");
    $("cam").disabled = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1440 } },
      });
    } catch (e) {
      $("cam").disabled = false;
      return fail(
        e.name === "NotFoundError"
          ? "Ingen kamera hittades på enheten."
          : e.name === "NotReadableError"
            ? "Kameran används av en annan app. Stäng den och försök igen."
            : "Kameran är inte tillgänglig. Tillåt kameran om du får frågan och tryck en gång till. I Claude-appen går det inte: öppna sidans länk i Chrome eller Safari i stället.",
      );
    }
    $("cam").disabled = false;
    track = stream.getVideoTracks()[0];
    track.onended = () => {
      if (stream) fail("Kameran stängdes av. Spelet är sparat, starta kameran igen.");
    };
    vid.srcObject = stream;
    try {
      await vid.play();
    } catch {}
    const cap = track.getCapabilities?.() || {};
    $("torch").hidden = !cap.torch;
    $("zoomw").hidden = !cap.zoom;
    if (cap.zoom) {
      const z = $("zoom");
      z.min = cap.zoom.min;
      z.max = Math.min(cap.zoom.max, 5);
      z.step = cap.zoom.step || 0.1;
      z.value = track.getSettings().zoom || 1;
    }
    openCal();
  };
  $("zoom").oninput = (e) => {
    track?.applyConstraints({ advanced: [{ zoom: +e.target.value }] }).catch(() => {});
    touched = false;
    pts = null;
    draw();
  };
  let torch = false;
  $("torch").onclick = () => {
    torch = !torch;
    track?.applyConstraints({ advanced: [{ torch }] }).catch(() => {});
    $("torch").textContent = torch ? "Släck lampan" : "Lampa";
  };

  // ---------- Rikta in ----------
  const vw = () => vid.videoWidth,
    vh = () => vid.videoHeight,
    NAMES = ["20|1", "6|10", "3|19", "11|14"];
  let calDim = "";
  function openCal() {
    clearTimeout(timer);
    tracker = null;
    pts = null;
    touched = false;
    dir20 = null;
    full = [];
    show("calib");
    lock();
    msg("Letar efter tavlan …");
    draw();
    seek();
  }
  const msg = (t) => ($("calmsg").textContent = t);
  function detect() {
    const k = 960 / Math.max(vw(), vh()),
      w = Math.round(vw() * k),
      h = Math.round(vh() * k);
    work.width = w;
    work.height = h;
    wx.drawImage(vid, 0, 0, w, h);
    const b = findBoard(wx.getImageData(0, 0, w, h).data, w, h);
    if (b) return b.pts.map((p) => [p[0] / k, p[1] / k]);
    const c = findBoard(fullFrame().at(-1), vw(), vh());
    return c && c.pts; // litet eller mycket snett: sök i full upplösning
  }
  let tries = 0,
    lens = null,
    full = [],
    fine = false,
    dir20 = null,
    sure = true;
  const centre = () => app(homography(CAL, pts), 0, 0);
  // Var sitter 20? Läs siffrorna, eller lita på användarens tryck.
  function orient(f) {
    if (dir20) {
      pts = upright(pts, ...dir20);
      sure = true;
      return;
    }
    const n = readNumbers(f, vw(), vh(), pts);
    sure = n.margin > 0.05 && n.score > 0.35;
    pts = sure ? turn36(pts, n.k) : upright(pts);
  }
  function fullFrame() {
    const W = vw(),
      H = vh();
    work.width = W;
    work.height = H;
    wx.drawImage(vid, 0, 0);
    const f = wx.getImageData(0, 0, W, H).data;
    if (full.length && full[0].length !== f.length) full = [];
    full.push(f);
    if (full.length > 3) full.shift();
    return full;
  }
  // Dra linjerna exakt till trådarna. Ger false om trådarna inte syns tillräckligt.
  function refine() {
    const F = fullFrame(),
      c = calibrate(F.slice(-1), vw(), vh(), pts);
    fine = !!c;
    if (!c) {
      lens = null;
      return false;
    }
    pts = c.pts;
    lens = c.lens;
    return true;
  }
  function seek() {
    clearTimeout(calTimer);
    if ($("calib").hidden) return;
    if (vw() && !drag) {
      const dim = vw() + "x" + vh();
      if (dim !== calDim) {
        calDim = dim;
        pts = null;
        touched = false;
        dir20 = null;
        full = [];
      }
      if (!touched) {
        const f = detect();
        if (f) {
          tries = 0;
          pts = f;
          refine();
          orient(full.at(-1));
          verdict();
        } else if (!pts || ++tries > 3) {
          pts = null;
          msg(
            "Hittar inte tavlan än. Hela tavlan ska synas i bra ljus. Annars: dra punkterna till ytterkanten av dubbelringen vid talen.",
          );
        }
      }
      draw();
    }
    calTimer = setTimeout(seek, touched ? 1500 : 700);
  }
  const geom = () => cropFor(pts, lens, vw(), vh(), 1000);
  function verdict() {
    const g = geom().G;
    msg(
      !sure
        ? "Tavlan hittad, men siffrorna går inte att läsa. Tryck på siffran 20 i bilden."
        : g.s < 1
          ? "Tavlan hittad, men den är liten i bild. Flytta närmare eller zooma in."
          : g.tilt > 76
            ? "Tavlan hittad, men kameran ser den nästan från kanten. Flytta den lite mer framför."
            : fine
              ? "Tavlan hittad och 20 på rätt plats. Ta bort alla pilar. Sitter 20 fel? Tryck på siffran 20 i bilden."
              : "Tavlan hittad, men trådarna syns dåligt. Mer ljus ger säkrare poäng. Kontrollera linjerna och ta bort alla pilar.",
    );
  }
  let drag = null,
    tap = null;
  function draw() {
    const W = vw() || 16,
      H = vh() || 9,
      o = $("ov");
    o.setAttribute("viewBox", `0 0 ${W} ${H}`);
    o.setAttribute("preserveAspectRatio", "xMidYMid meet");
    if (!vw()) {
      o.innerHTML = "";
      return;
    }
    const P = pts || CAL.map(([x, y]) => [W / 2 + x * Math.min(W, H) * 0.36, H / 2 + y * Math.min(W, H) * 0.36]);
    if (!pts && touched) pts = P;
    const h = homography(CAL, P),
      b = $("stage").getBoundingClientRect(),
      u = 1 / Math.min(b.width / W, b.height / H);
    const ring = (r) =>
      "M" +
      [...Array(73)]
        .map((_, i) =>
          app(h, (r / RMM) * Math.sin((i * 5) / 57.2958), (-r / RMM) * Math.cos((i * 5) / 57.2958))
            .map((v) => v.toFixed(1))
            .join(" "),
        )
        .join("L");
    let d = RINGS.map(ring).join("");
    for (let i = 0; i < 20; i++) {
      const a = (i * 18 + 9) / 57.2958;
      d +=
        "M" +
        app(h, (15.9 / RMM) * Math.sin(a), (-15.9 / RMM) * Math.cos(a)).join(" ") +
        "L" +
        app(h, Math.sin(a), -Math.cos(a)).join(" ");
    }
    const t20 = app(h, 0, -1.45);
    o.innerHTML =
      (pts
        ? `<path d="${d}"/><text x="${t20[0]}" y="${t20[1]}" style="font-size:${20 * u}px;stroke-width:${4 * u}px">20</text>`
        : "") +
      P.map(
        (p, i) =>
          `<circle data-i="${i}" cx="${p[0]}" cy="${p[1]}" r="${(drag?.i === i ? 7 : touched || !pts ? 14 : 5) * u}"/>` +
          (pts && !touched
            ? ""
            : `<text x="${p[0]}" y="${p[1] - 22 * u}" style="font-size:${15 * u}px;stroke-width:${4 * u}px">${NAMES[i]}</text>`),
      ).join("");
    o._P = P;
  }
  const toV = (e) => {
    const o = $("ov"),
      p = new DOMPoint(e.clientX, e.clientY).matrixTransform(o.getScreenCTM().inverse());
    return [p.x, p.y];
  };
  $("ov").onpointerdown = (e) => {
    if (!vw()) return;
    tap = {
      x: e.clientX,
      y: e.clientY,
      v: toV(e),
      t: Date.now(),
      had: !!pts,
      old: [pts && pts.map((p) => [...p]), lens, fine, touched],
    };
    const P = $("ov")._P,
      v = toV(e);
    let i = 0,
      b = 1e9;
    P.forEach((p, j) => {
      const q = Math.hypot(p[0] - v[0], p[1] - v[1]);
      if (q < b) {
        b = q;
        i = j;
      }
    });
    touched = true;
    lens = null;
    fine = false;
    pts = P.map((p) => [...p]);
    drag = { i, dx: pts[i][0] - v[0], dy: pts[i][1] - v[1] };
    $("ov").setPointerCapture(e.pointerId);
    $("loupe").hidden = false;
    move(e);
    msg("Dra varje punkt till trådkorset mellan talen, på dubbelringens ytterkant.");
  };
  function move(e) {
    if (!drag) return;
    const v = toV(e),
      p = [v[0] + drag.dx, v[1] + drag.dy],
      o = pts[drag.i];
    pts[drag.i] = p;
    if (!homography(CAL, pts)) pts[drag.i] = o;
    draw();
    const L = $("loupe").getContext("2d"),
      r = Math.min(vw(), vh()) * 0.045;
    L.fillStyle = "#000";
    L.fillRect(0, 0, 132, 132);
    L.drawImage(vid, p[0] - r, p[1] - r, 2 * r, 2 * r, 0, 0, 132, 132);
    L.strokeStyle = "#fff";
    L.beginPath();
    L.moveTo(66, 40);
    L.lineTo(66, 92);
    L.moveTo(40, 66);
    L.lineTo(92, 66);
    L.stroke();
  }
  $("ov").onpointermove = move;
  $("ov").onpointerup = $("ov").onpointercancel = (e) => {
    if (!drag) return;
    drag = null;
    $("loupe").hidden = true;
    // ett kort tryck betyder "här är 20", ett drag flyttar en punkt
    if (tap?.had && Date.now() - tap.t < 450 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 9) {
      [pts, lens, fine, touched] = tap.old;
      const c = centre();
      dir20 = [tap.v[0] - c[0], tap.v[1] - c[1]];
      pts = upright(pts, ...dir20);
      sure = true;
      msg("20 är nu där du tryckte. Kontrollera linjerna och ta bort alla pilar.");
      draw();
      return;
    }
    if (pts)
      msg(
        refine()
          ? "Linjerna drogs in exakt mot trådarna. Ta bort alla pilar."
          : "Dra varje punkt till trådkorset mellan talen, på dubbelringens ytterkant.",
      );
    draw();
  };
  $("auto").onclick = () => {
    touched = false;
    pts = null;
    dir20 = null;
    tries = 0;
    msg("Letar efter tavlan …");
    seek();
  };
  $("calback").onclick = () => {
    stopCam();
    if (S.match && S.match.turns.some((t) => t.d.length)) {
      status("Utan kamera", "");
      show("play");
    } else {
      setup();
      show("setup");
    }
  };
  $("recal").onclick = () => (stream ? openCal() : $("cam").onclick());
  function finalCal() {
    if (full.length > 1) {
      const c = calibrate(full, vw(), vh(), pts);
      if (c) {
        pts = c.pts;
        lens = c.lens;
      }
    }
    full = [];
  }
  function aim() {
    crop = geom();
    crop.dim = vw() + "x" + vh();
    work.width = crop.w;
    work.height = crop.h;
    tracker = new Tracker(crop.G);
    const t = crop.G.tilt;
    if (Math.abs(t - (S.adjT ?? t)) > 12) S.adj = 0;
    S.adjT = t;
    tracker.adj = S.adj || 0;
    shots = [];
    pending = false;
  }
  // Mobilen har knuffats eller vridits: hitta tavlan igen utan att störa spelet
  let reTry = 0,
    pending = false;
  function reAim() {
    if (Date.now() - reTry < 1500) return false;
    reTry = Date.now();
    const old = [pts, lens],
      oh = homography(CAL, pts),
      p = detect();
    let ok = false;
    if (p) {
      full = [];
      const f = fullFrame().at(-1),
        c = calibrate([f], vw(), vh(), p);
      if (c && c.used > 450) {
        pts = c.pts;
        lens = c.lens;
        const n = readNumbers(f, vw(), vh(), pts);
        if (n.margin > 0.05 && n.score > 0.35) pts = turn36(pts, n.k);
        else {
          const a = app(oh, 0, 0),
            b = app(oh, 0, -1);
          pts = upright(pts, b[0] - a[0], b[1] - a[1]);
        }
        crop = { ...geom(), dim: vw() + "x" + vh() };
        if (tracker.darts) {
          tracker.relocate(crop.G);
          pending = true;
        } else aim();
        ok = true;
      } else [pts, lens] = old;
    }
    full = [];
    work.width = crop.w;
    work.height = crop.h;
    return ok;
  }
  $("caldone").onclick = () => {
    if (!pts) return msg("Rikta in tavlan först: vänta tills linjerna dyker upp eller dra ut punkterna själv.");
    clearTimeout(calTimer);
    finalCal();
    aim();
    skip = false;
    begin();
    status("Håll tavlan tom …", "");
    $("thumb").hidden = false;
    loop();
  };

  // ---------- Följ spelet ----------
  function status(t, c) {
    const s = $("stat");
    if (s.textContent !== t) s.textContent = t;
    s.className = c;
  }
  function thumb() {
    const T = $("thumb"),
      x = T.getContext("2d"),
      k = (260 / Math.min(crop.w, crop.h)) * 0.98,
      ox = (260 - crop.w * k) / 2,
      oy = (260 - crop.h * k) / 2;
    x.fillStyle = "#000";
    x.fillRect(0, 0, 260, 260);
    x.drawImage(work, ox, oy, crop.w * k, crop.h * k);
    for (let s of shots) {
      if (tracker?.pre) s = app(tracker.pre, s[0], s[1]);
      x.strokeStyle = "#ffd23f";
      x.lineWidth = 3;
      x.beginPath();
      x.arc(ox + s[0] * k, oy + s[1] * k, 7, 0, 7);
      x.stroke();
    }
  }
  // Spara ett närfoto av pilen, så att den går att rätta i bilden
  function snap(k, img) {
    const T = tracker,
      pre = T.pre,
      back = pre && inv3(pre),
      [tx, ty] = pre ? app(pre, img[0], img[1]) : img,
      w = 76 * T.G.s,
      cx = tx,
      cy = ty,
      cv = document.createElement("canvas");
    cv.width = cv.height = 480;
    const f = crop.cw / crop.w,
      x = cv.getContext("2d");
    x.fillStyle = "#000";
    x.fillRect(0, 0, 480, 480);
    x.drawImage(vid, crop.x0 + (cx - w / 2) * f, crop.y0 + (cy - w / 2) * f, w * f, w * f, 0, 0, 480, 480);
    photos.set(k, {
      cv,
      cx,
      cy,
      w,
      tx,
      ty,
      board: (u, v) => {
        const q = back ? app(back, u, v) : [u, v];
        return T.G.toBoard(q[0], q[1]);
      },
    });
    if (photos.size > 45) photos.delete(photos.keys().next().value);
  }
  let tick = 0,
    lostSaid = 0;
  function loop() {
    clearTimeout(timer);
    if (!tracker || $("play").hidden) return;
    if (vw() && !document.hidden) {
      if (vw() + "x" + vh() !== crop.dim) {
        status("Riktar in kameran igen …", "");
        if (!reAim()) {
          timer = setTimeout(loop, 400);
          return;
        }
      }
      const c = calc();
      tracker.wait = c.lock || c.win >= 0 || skip;
      wx.drawImage(vid, crop.x0, crop.y0, crop.cw, crop.ch, 0, 0, crop.w, crop.h);
      const r = tracker.feed(wx.getImageData(0, 0, crop.w, crop.h).data, crop.w, crop.h);
      if (r.type === "dart" && !r.used) {
        r.used = 1;
        shots.push(r.img);
        const q = r.conf < 0.5 || r.edge,
          D = scoreAt(r.x, r.y);
        const d = addDart(D, q);
        if (d) {
          d.c = [r.x, r.y, r.ax, r.ay];
          snap(d.k, r.img);
          after(d);
        }
        status(q ? "Osäker pil" : "Redo för nästa pil", q ? "warn" : "on");
      } else if (r.type === "cleared" && !r.used) {
        r.used = 1;
        shots = [];
        if (skip) skip = false;
        else if (calc().win < 0 && turn().d.length) next(true);
        status("Tavlan tom, kasta", "on");
      } else if (r.type === "ready") {
        if (!(tracker.darts && turn().d.at(-1)?.q)) status(tracker.darts ? "Redo för nästa pil" : "Redo, kasta", "on");
      } else if (r.type === "wait") status("Hämta pilarna", "");
      else if (r.type === "pull") status("Hämta alla pilar", "");
      else if (r.type === "blocked") status("Något skymmer tavlan", "warn");
      else if (r.type === "moved")
        reAim()
          ? status("Riktar in kameran igen …", "")
          : (status("Ser inte tavlan. Tryck på kameran", "warn"),
            Date.now() - lostSaid > 30000 && ((lostSaid = Date.now()), say("Kameran ser inte tavlan.")));
      // nytt läge och tom tavla: börja om med färsk referens för den nya vinkeln
      if (pending && (r.type === "cleared" || r.type === "ready") && !tracker.darts) aim();
      if (++tick % 4 === 0 || r.type === "dart") thumb();
    }
    timer = setTimeout(loop, 110);
  }
  addEventListener("resize", () => {
    if (!$("calib").hidden) draw();
  });
  setup();
}
