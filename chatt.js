// ===== Chatt: med vännerna, och en i varje match =====
// Vännernas meddelanden ligger på kontot (Firebase). Matchens chatt går två vägar som möts i mobilerna som spelar:
// direkt mellan dem (net.js), och via databasen till vännerna som kollar (titta.js). Varje mobil skickar vidare det den får,
// och känner igen meddelandet på dess id. Speakern läser upp det som andra skriver (Sound.read i audio.js).
const PER_VAN = 100, // så många meddelanden sparas mellan två vänner
  FARSK = 60000; // äldre än så läses inte upp
const Chatt = {
  ok: false, // reglerna i databasen tillåter det
  nya: new Map(), // vän -> {x, t}: det senaste jag inte har läst
  last: new Set(), // de som redan har visats och lästs upp
  id: "", // vännen jag skriver med
  L: null,
  rum: [], // matchens chatt: {k, n, a, x, jag}
  olast: 0,

  // Id i tidsordning. Alla mobiler räknar med databasens klocka, om den är känd.
  key: (t = Moln.now()) =>
    "c" + Math.round(t).toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(5)), (v) => (v % 36).toString(36)).join(""),
  clean: (x, max) =>
    String(x ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, max)
      .replace(/[\uD800-\uDBFF]$/, ""),

  // ---------- Vänner ----------
  listen() {
    Moln.watch("inbox/" + Moln.uid, (v) => {
      this.ok = true;
      this.take(v || {});
      Moln.draw();
    });
  },
  reset() {
    this.close();
    this.nya.clear();
    this.ok = false;
  },
  take(v) {
    this.nya = new Map(Object.entries(v).filter(([id, q]) => !Moln.blocks[id] && q?.x));
    for (const [id, q] of this.nya) this.news(id, q);
  },
  news(id, q, again) {
    const k = id + q.t;
    if (this.last.has(k)) return;
    const n = Moln.friends.get(id)?.name;
    if (!n) return again || setTimeout(() => this.news(id, q, true), 1500); // vännerna är inte hämtade än
    this.last.add(k);
    const here = view === "chatt" && this.id === id && !$("setup").hidden;
    if (here) this.read(id);
    if (Moln.now() - q.t > FARSK) return;
    Sound.read(n, String(q.x));
    if (!here) this.show(n, q.x, () => $("play").hidden && $("calib").hidden && this.open(id));
  },
  read(id) {
    this.nya.delete(id);
    Moln.del(`inbox/${Moln.uid}/${id}`).catch(() => {});
  },
  open(id) {
    this.close();
    this.id = id;
    this.L = null;
    $("cherr").hidden = true;
    $("chx").value = "";
    go("chatt");
    Sound.prime();
    this.off = Moln.watch(
      "chat/" + Duell.pair(id),
      (v) => {
        const L = Object.entries(v || {}).map(([k, q]) => ({ ...q, k, x: String(q.x), jag: q.f === Moln.uid }));
        this.L = L.slice(-PER_VAN);
        for (const q of L.slice(0, -PER_VAN)) Moln.del(`chat/${Duell.pair(id)}/${q.k}`).catch(() => {});
        if (view === "chatt") drawChatt();
      },
      FB.query(Moln.at("chat/" + Duell.pair(id)), FB.limitToLast(PER_VAN + 10)),
    );
    if (this.nya.has(id)) this.read(id);
  },
  close() {
    if (!this.off) return;
    this.off();
    Moln.subs = Moln.subs.filter((f) => f !== this.off);
    this.off = this.L = null;
    this.id = "";
  },
  send(x) {
    const { id } = this,
      t = FB.serverTimestamp();
    const sent = FB.update(FB.ref(Moln.db), {
      [`chat/${Duell.pair(id)}/${this.key()}`]: { f: Moln.uid, x, t },
      [`inbox/${id}/${Moln.uid}`]: { x, t },
    });
    sent.then(
      () => Notis.send(id, "chatt", x),
      () => {},
    );
    return sent;
  },
  // Allt vi har skrivit till varandra, när vänskapen tar slut
  drop: (id) =>
    Promise.allSettled([`chat/${Duell.pair(id)}`, `inbox/${id}/${Moln.uid}`, `inbox/${Moln.uid}/${id}`].map((p) => Moln.del(p))),

  // ---------- Matchen ----------
  // Finns det någon att skriva med? Andra mobiler i matchen, eller vänner som kan kolla på den.
  can: () => !!S.match && !$("play").hidden && ((Net.on && !!Net.far) || (Chatt.ok && Titta.may(S.match))),
  say(x) {
    const m = { k: this.key(), n: Moln.me?.name || Net.mine()?.name || "Spelare", a: Moln.uid, x };
    this.add({ ...m, jag: 1 });
    this.spread(m);
  },
  // Ny i matchens chatt. quiet: fanns redan när man kom
  add(m, quiet) {
    // en reaktion visas direkt och hamnar inte i chatten
    const r = Reaktion.take(m, quiet);
    if (r !== null) {
      if (r) this.t = Date.now();
      return r;
    }
    if (this.rum.some((q) => q.k === m.k)) return false;
    this.rum = [...this.rum, m].slice(-60);
    if (!m.jag && !quiet) {
      this.t = Date.now();
      Sound.read(m.n, m.x);
      if (view !== "titta" && !$("mchat").open) {
        this.olast++;
        this.show(m.n, m.x, openMchat);
      }
    } else if (m.jag) this.t = Date.now();
    drawRum();
    return true;
  },
  spread(m, from) {
    const q = { k: m.k, n: m.n, a: m.a || "", x: m.x };
    if (Net.on) for (const l of Net.links) if (l !== from && l.live) Net.send({ t: "chatt", m: q }, l);
    if (from !== "molnet" && this.ok && Titta.lit)
      this.rest(`matchchat/${Moln.uid}/${m.k}`, {
        method: "PUT",
        body: JSON.stringify({ f: q.a, n: q.n, x: q.x, t: { ".sv": "timestamp" } }),
      }).catch(() => {});
  },
  // Från en annan mobil i matchen
  hear(L, m) {
    const now = Date.now(),
      x = this.clean(m?.x, 120),
      q = { k: String(m?.k), n: cleanName(m?.n), a: cleanAcc(m?.a), x };
    L.prat = (L.prat || []).filter((t) => now - t < 10000);
    if (!x || !/^c[a-z0-9]{8,20}$/.test(q.k) || L.prat.length > 9 || Moln.blocks[q.a]) return;
    L.prat.push(now);
    if (this.add(q)) this.spread(q, L);
  },
  // Mobilen som spelar är nedkopplad från databasen, så den frågar efter nya meddelanden. Oftare när någon skriver.
  tick() {
    if (this.busy || this.due) return;
    this.due = setTimeout(
      async () => {
        this.due = 0;
        if ($("play").hidden || Moln.state !== "inne" || !this.ok || Net.remote) return;
        this.busy = true;
        if (!document.hidden) await this.poll().catch(() => {});
        this.busy = false;
        this.tick();
      },
      Date.now() - (this.t || 0) < 3 * 60000 ? 2500 : 6000,
    );
  },
  async poll() {
    const u = Moln.uid;
    if ((this.n = !this.n) && Moln.friends.size) {
      const v = await this.rest("inbox/" + u);
      this.take(v || {});
    }
    if (!Titta.lit) return;
    // klockorna kan gå lite olika, så frågan börjar en stund före det senaste
    const v = await this.rest(
      "matchchat/" + u,
      {},
      `orderBy="$key"&startAt="${this.key((this.sist || Moln.now()) - 30000).slice(0, 9)}"&limitToLast=20&`,
    );
    if ($("play").hidden || u !== Moln.uid) return;
    this.sist = Moln.now();
    for (const [k, q] of Object.entries(v || {})) {
      const m = { k, n: cleanName(q.n), a: cleanAcc(q.f), x: this.clean(q.x, 120), jag: q.f === u };
      if (m.x && !Moln.blocks[m.a] && this.add(m)) this.spread(m, "molnet");
    }
  },
  async rest(p, o, q = "") {
    const { emulator, databaseURL } = FIREBASE,
      r = await fetch(`${emulator ? "http://localhost:" + emulator.db : databaseURL}/${p}.json?${q}auth=${await Moln.user.getIdToken()}`, {
        signal: AbortSignal.timeout?.(9000),
        ...o,
      });
    if (r.status === 401 || r.status === 403) this.ok = false;
    if (!r.ok) throw new Error("rest");
    return o?.method ? null : r.json();
  },
  // Matchen lämnades: chatten tas bort
  end() {
    clearTimeout(this.due);
    this.due = this.sist = this.olast = this.t = 0;
    if (this.rum.length && this.ok && Titta.lit && Moln.user) this.rest("matchchat/" + Moln.uid, { method: "DELETE" }).catch(() => {});
    this.rum = [];
    if ($("mchat").open) $("mchat").close();
    this.hush();
  },

  // ---------- Vännen som kollar ----------
  join(id) {
    this.rum = [];
    let first = true;
    this.offRum = Moln.watch(
      "matchchat/" + id,
      (v) => {
        this.rumOk = true;
        for (const [k, q] of Object.entries(v || {}))
          this.add({ k, n: cleanName(q.n), a: cleanAcc(q.f), x: this.clean(q.x, 120), jag: q.f === Moln.uid }, first);
        first = false;
        drawRum();
      },
      FB.query(Moln.at("matchchat/" + id), FB.limitToLast(40)),
    );
  },
  part() {
    if (!this.offRum) return;
    this.offRum();
    Moln.subs = Moln.subs.filter((f) => f !== this.offRum);
    this.offRum = null;
    this.rumOk = false;
    this.rum = [];
  },
  shout(x) {
    return Moln.put(`matchchat/${Titta.id}/${this.key()}`, { f: Moln.uid, n: Moln.me.name, x, t: FB.serverTimestamp() });
  },

  // ---------- Raden som dyker upp överst ----------
  show(n, x, f) {
    const e = $("nytt");
    e.innerHTML = `<b>${esc(n)}</b><span>${esc(x)}</span>`;
    e.onclick = () => {
      this.hush();
      f();
    };
    e.hidden = false;
    e.classList.remove("in");
    void e.offsetWidth;
    e.classList.add("in");
    navigator.vibrate?.(40);
    clearTimeout(this.away);
    this.away = setTimeout(() => this.hush(), 7000);
    drawRum();
  },
  hush() {
    clearTimeout(this.away);
    $("nytt").hidden = true;
  },
};

// ---------- Sidorna ----------
const dag = (t) => {
  const d = new Date(t),
    kl = d.toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" }),
    n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5);
  return n < 1 ? kl : n === 1 ? `I går ${kl}` : `${d.toLocaleDateString("sv-SE", { day: "numeric", month: "long" })} ${kl}`;
};
// Meddelandena. Namnet står bara när det byter person, och tiden när det har gått en stund.
const bubblor = (L, name) =>
  L.map((m, i) => {
    const p = L[i - 1],
      time = m.t && !(m.t - p?.t < 30 * 60000) ? `<time>${dag(m.t)}</time>` : "",
      who = name && !m.jag && (p?.n !== m.n || p.jag) ? `<b>${esc(m.n)}</b>` : "";
    return `${time}<div class="${m.jag ? "jag" : ""}">${who}<p>${esc(m.x)}</p></div>`;
  }).join("");
// Byt innehåll, och följ med längst ner om man redan var där
function fyll(e, html) {
  if (e.sist === html) return;
  const down = !e.sist || e.scrollHeight - e.scrollTop - e.clientHeight < 80;
  e.innerHTML = e.sist = html;
  if (down) e.scrollTop = e.scrollHeight;
}
function drawChatt() {
  const f = Moln.friends.get(Chatt.id),
    L = Chatt.L;
  if (!f) return go("vanner");
  $("chh").textContent = f.name;
  $("chl").className = "prat f" + cleanInt(f.f, 0, 5);
  fyll($("chl"), !L ? "" : L.length ? bubblor(L) : `<p class="tom">Skriv något till ${esc(f.name)}.</p>`);
}
// Matchens chatt: rutan i matchen, eller under matchen man kollar på
function drawRum() {
  const L = Chatt.rum;
  if (view === "titta") {
    $("tvf").hidden = !Chatt.rumOk || !!Titta.end || !Titta.M;
    $("tvrea").hidden = $("tvf").hidden;
    $("tvl").hidden = $("tvf").hidden || !L.length;
    return fyll($("tvl"), bubblor(L, true));
  }
  if ($("mchat").open) {
    Chatt.olast = 0;
    fyll(
      $("mcl"),
      L.length
        ? bubblor(L, true)
        : `<p class="tom">${
            Net.on && Net.far && !Net.local
              ? "Skriv till dem du möter. Vänner som kollar på matchen ser det också."
              : Net.on && Net.far
                ? "Skriv till den andra mobilen. Vänner som kollar på matchen ser det också."
                : "Vänner som kollar på matchen kan skriva här, och ser det du skriver."
          }</p>`,
    );
  }
  const on = Chatt.can();
  $("chb").hidden = !on;
  $("chb").classList.toggle("ny", Chatt.olast > 0);
  $("chb").setAttribute("aria-label", Chatt.olast ? `Matchchatt, ${Chatt.olast} nya` : "Matchchatt");
}
function openMchat() {
  if (!Chatt.can() || $("mchat").open) return;
  stopAuto();
  Chatt.hush();
  Sound.prime();
  $("mchat").showModal();
  $("mcl").sist = "";
  drawRum();
}
$("chb").onclick = openMchat;
$("mchat").addEventListener("close", () => {
  document.activeElement?.blur?.();
  if (S.match && !$("play").hidden) armAuto(calc(S.match));
});
// Ett fält för varje chatt: skicka, töm och vänta en kort stund så att det inte blir spam
function skriv(form, max, f) {
  const inp = form.querySelector("input"),
    err = form.querySelector(".err");
  let last = 0;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const x = Chatt.clean(inp.value, max);
    if (!x || Date.now() - last < 700) return;
    last = Date.now();
    inp.value = "";
    if (err) err.hidden = true;
    try {
      await f(x);
    } catch {
      if (!inp.value) inp.value = x;
      if (!err) return;
      err.textContent = "Meddelandet kom inte fram. Försök igen.";
      err.hidden = false;
    }
  };
}
skriv($("chf"), 300, (x) => Chatt.send(x));
skriv($("mcf"), 120, (x) => Chatt.say(x));
skriv($("tvf"), 120, (x) => Chatt.shout(x));
