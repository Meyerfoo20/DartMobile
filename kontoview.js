// ===== Sidorna för konto, vänner och öppna matcher =====
const flightTile = (p, dot) => `<span class="fb f${cleanInt(p.f, 0, 5)}${dot ? " " + dot : ""}">${flight(cleanInt(p.f, 0, 5))}</span>`;
const snitt = (p) => (p.avg > 0 ? `snitt ${nr(+p.avg)}` : "");
const molnFel = {
  "auth/invalid-email": "E-postadressen ser inte rätt ut.",
  "auth/missing-password": "Skriv ett lösenord också.",
  "auth/missing-email": "Skriv din e-postadress först.",
  "auth/weak-password": "Lösenordet behöver minst sex tecken.",
  "auth/email-already-in-use": "Det finns redan ett konto med den adressen. Välj Logga in i stället.",
  "auth/invalid-credential": "Fel e-post eller lösenord.",
  "auth/invalid-login-credentials": "Fel e-post eller lösenord.",
  "auth/wrong-password": "Fel e-post eller lösenord.",
  "auth/user-not-found": "Fel e-post eller lösenord.",
  "auth/too-many-requests": "För många försök. Vänta en stund och prova igen.",
  "auth/network-request-failed": "Ingen kontakt. Kolla att du har internet.",
  "auth/popup-blocked": "Webbläsaren stoppade fönstret från Google. Tillåt popup-fönster, eller använd e-post.",
  "auth/operation-not-supported-in-this-environment": "Google går inte att använda här. Använd e-post i stället.",
  "auth/operation-not-allowed": "Den inloggningen är inte påslagen i Firebase än.",
  "auth/unauthorized-domain": "Sidans adress är inte godkänd i Firebase än.",
  "auth/user-mismatch": "Välj samma Google-konto som du är inloggad med.",
  lib: "Kontot gick inte att ladda. Kolla att du har internet.",
  namn: "Namnet ska ha 3 till 14 bokstäver, siffror eller understreck. Inga mellanslag.",
  upptaget: "Namnet är upptaget. Prova ett annat.",
  borta: "Någon hann före, eller så är matchen inte öppen längre.",
};
const quietErr = ["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"];
const whyNot = (e) =>
  quietErr.includes(e?.code) ? "" : molnFel[e?.code] || molnFel[e?.message] || "Något gick fel. Kolla att du har internet och försök igen.";
// Kör något som tar en stund: knappen väntar, och felet visas på sidan
async function busy(b, err, f) {
  if (b.disabled) return;
  const t = b.innerHTML;
  err.hidden = true;
  b.disabled = true;
  b.textContent = "Vänta …";
  let why = "";
  try {
    why = (await f()) || "";
  } catch (e) {
    why = whyNot(e);
  }
  b.disabled = false;
  b.innerHTML = t;
  err.textContent = why;
  err.hidden = !why;
  return !why;
}
// Sidor som kräver konto skickar till inloggningen först, och sedan tillbaka
function goMoln(v) {
  if (Moln.state === "inne") return go(v);
  Moln.next = v;
  go("konto");
}

// ---------- Konto ----------
let kontoFran = "more"; // dit bakåtknappen går
function openKonto(from) {
  kontoFran = from;
  Moln.next = null;
  go("konto");
}
let nyttKonto = false;
function drawKonto() {
  const st = Moln.state,
    me = Moln.me;
  if (!Moln.lib) {
    Moln.state = "laddar";
    Moln.load().catch(() => {
      Moln.state = "ute";
      $("kerr").textContent = molnFel.lib;
      $("kerr").hidden = false;
      drawKonto();
    });
  }
  $("klogin").hidden = st !== "ute";
  $("knamn").hidden = !(st === "namn" || (st === "inne" && Moln.byt));
  $("kinne").hidden = st !== "inne" || !!Moln.byt;
  $("kvan").hidden = !(st === "laddar" && !me);
  $("kny").innerHTML = segs(
    [
      ["Logga in", 0],
      ["Skapa konto", 1],
    ],
    +nyttKonto,
  );
  $("kgo").textContent = nyttKonto ? "Skapa konto" : "Logga in";
  $("kglomt").hidden = nyttKonto;
  $("kpass").autocomplete = nyttKonto ? "new-password" : "current-password";
  $("klt").textContent = S.van
    ? `Logga in för att bli vän med ${S.van}.`
    : "Med ett konto har du dina vänner i appen, hittar motståndare och får med statistiken till en ny mobil. Det går lika bra att spela utan.";
  if (!$("knamn").hidden && !$("kname").value) {
    const n = me?.name || names()[trainee()];
    $("kname").value = unnamed(n) ? "" : n.replace(/[^\p{L}\d_]/gu, "").slice(0, 14);
  }
  $("knavbryt").hidden = !me;
  if (st !== "inne") return;
  const B = Object.entries(Moln.blocks);
  $("kme").className = "pc f" + cleanInt(me.f, 0, 5);
  $("kme").innerHTML = `<b>${esc(me.name)}</b><small>${
    me.n ? `${me.n} ${me.n === 1 ? "match sparad" : "matcher sparade"}` : "Inga matcher sparade än"
  }</small>${flight(cleanInt(me.f, 0, 5))}`;
  $("ksiff").innerHTML = siffror(me.name);
  $("kmark").innerHTML = Marken.strip();
  $("kdold").textContent = `Vänner kan kolla på mina matcher: ${S.dold ? "Nej" : "Ja"}`;
  drawVbox("kvanner");
  drawNotis();
  $("kblock").innerHTML = B.length
    ? `<h3>Blockerade</h3>${B.map(([id, n]) => `<div class="rad2"><b>${esc(n)}</b><button data-un="${id}">Ta bort</button></div>`).join("")}`
    : "";
}
$("kny").onclick = (e) => {
  if (!e.target.dataset.v) return;
  nyttKonto = !!+e.target.dataset.v;
  $("kerr").hidden = true;
  drawKonto();
};
$("kgoogle").onclick = () => busy($("kgoogle"), $("kerr"), () => Moln.google());
$("kmail").onsubmit = (e) => {
  e.preventDefault();
  busy($("kgo"), $("kerr"), () => Moln.mail(nyttKonto, $("kepost").value, $("kpass").value)).then((ok) => ok && ($("kpass").value = ""));
};
$("kglomt").onclick = () =>
  busy($("kglomt"), $("kerr"), async () => {
    await Moln.forgot($("kepost").value);
    return "Om adressen har ett konto får du snart ett mejl där du kan välja ett nytt lösenord.";
  });
$("knamn").onsubmit = (e) => {
  e.preventDefault();
  busy($("knklar"), $("kerr"), () => Moln.setName($("kname").value)).then((ok) => {
    if (!ok) return;
    Moln.byt = false;
    $("kname").value = "";
    drawKonto();
  });
};
$("knavbryt").onclick = () => {
  Moln.byt = false;
  $("kname").value = "";
  $("kerr").hidden = true;
  drawKonto();
};
$("kbyt").onclick = () => {
  Moln.byt = true;
  $("kname").value = Moln.me.name;
  drawKonto();
};
$("kut").onclick = () => {
  nyttKonto = false;
  busy($("kut"), $("kerr"), () => Moln.logout());
};
$("kdold").onclick = () => {
  S.dold = !S.dold;
  save();
  drawKonto();
};
$("kpriv").onclick = $("kpriv2").onclick = () => $("priv").showModal();
$("kblock").onclick = (e) => e.target.dataset.un && Moln.unblock(e.target.dataset.un);
$("krad").onclick = () => {
  $("rapass").value = "";
  $("raerr").hidden = true;
  $("rapassf").hidden = !Moln.user?.providerData.some((p) => p.providerId === "password");
  $("radera").showModal();
};
$("raja").onclick = () =>
  busy($("raja"), $("raerr"), () => Moln.erase($("rapass").value)).then((ok) => {
    if (!ok) return;
    $("radera").close();
    go("konto");
  });

// ---------- Vänner ----------
// Vänner som har skrivit något jag inte har läst
const olasta = () => [...Chatt.nya.keys()].filter((id) => Moln.friends.get(id)?.name).length;
const pratknapp = (id) => (Chatt.ok ? `<i data-chatt class="chi${Chatt.nya.has(id) ? " ny" : ""}"><svg><use href="#i-ch"/></svg></i>` : "");
const friendInfo = (f) =>
  (liveOf(f) && liveText(liveOf(f))) ||
  [f.gone ? "" : f.on ? "Online" : f.play ? "Spelar en match" : "Offline", snitt(f)].filter(Boolean).join(", ") ||
  "Kontot finns inte längre";
function drawVanner() {
  if (Moln.state !== "inne") return goMoln("vanner");
  drawVbox("v-vanner");
  drawNotis();
}
// Vännerna visas på två ställen: under Online och på kontot. Rutan flyttas dit man är.
function drawVbox(id) {
  if ($("vbox").parentElement.id !== id) $(id).append($("vbox"));
  const rank = (f) => (liveOf(f) ? 0 : f.on ? 1 : f.play ? 2 : 3),
    F = [...Moln.friends].filter(([, f]) => f.name).sort((a, b) => rank(a[1]) - rank(b[1]) || a[1].name.localeCompare(b[1].name, "sv")),
    A = [...Moln.asks];
  $("vask").innerHTML = A.length
    ? `<h3>Vill bli din vän</h3>${A.map(([id, p]) => `<div class="rad2">${flightTile(p)}<span><b>${esc(p.name)}</b><small>${snitt(p) || "Inga matcher än"}</small></span><button class="ja" data-ja="${id}">Ja</button><button data-nej="${id}">Nej</button></div>`).join("")}`
    : "";
  $("vlist").innerHTML = F.length
    ? `<h3>Dina vänner <small>${F.length}</small></h3><div class="games">${F.map(
        ([id, f]) =>
          `<button data-id="${id}" class="${f.on ? "pa" : ""}">${flightTile(f, f.on ? "on1" : f.play ? "on2" : "")}<span><b>${esc(f.name)}</b><small>${
            Chatt.nya.has(id) ? `<em>${esc(Chatt.nya.get(id).x)}</em>` : esc(friendInfo(f))
          }</small></span>${liveOf(f) ? "<i data-titta>Kolla</i>" : f.on && !Chatt.ok ? "<i>Utmana</i>" : ""}${f.gone ? "" : pratknapp(id)}</button>`,
      ).join("")}</div>`
    : `<p class="none">Inga vänner än. Skriv ett användarnamn, eller dela din länk så hittar de dig direkt.</p>`;
  if (S.van && !$("vname").value) {
    $("vname").value = S.van;
    delete S.van;
    save();
  }
}
$("vadd").onsubmit = (e) => {
  e.preventDefault();
  const n = $("vname").value;
  $("vok").hidden = true;
  busy($("vgo"), $("verr"), () => Moln.ask(n)).then((ok) => {
    if (!ok) return;
    $("vname").value = "";
    $("vok").textContent = Moln.direct
      ? `Klart. Du och ${n.trim()} är vänner.`
      : `Förfrågan är skickad. ${n.trim()} hamnar i listan så fort du får ett ja.`;
    $("vok").hidden = false;
    clearTimeout(drawVbox.t);
    drawVbox.t = setTimeout(() => ($("vok").hidden = true), 7000);
  });
};
$("vask").onclick = (e) => {
  const { ja, nej } = e.target.dataset;
  if (ja) Moln.accept(ja).catch(() => {});
  if (nej) Moln.deny(nej).catch(() => {});
};
$("vdela").onclick = async () => {
  const url = `${location.origin}${location.pathname}?van=${Moln.me.key}`,
    text = `Bli vän med mig i Treble. Jag heter ${Moln.me.name}.`;
  try {
    if (navigator.share) return await navigator.share({ title: "Treble", text, url });
    await navigator.clipboard.writeText(`${text} ${url}`);
    $("vdela").textContent = "Kopierad";
    setTimeout(() => ($("vdela").textContent = "Dela min länk"), 2000);
  } catch {}
};
let vem = null; // personen i rutan: {id, name}
$("vlist").onclick = (e) => {
  const id = e.target.closest("button")?.dataset.id,
    f = Moln.friends.get(id);
  if (!f) return;
  if (e.target.closest("[data-titta]")) return Titta.open(id);
  if (e.target.closest("[data-chatt]")) return Chatt.open(id);
  vem = { id, name: f.name };
  $("fr").className = "f" + cleanInt(f.f, 0, 5);
  drawFriend();
  $("fr").showModal();
};
function drawFriend() {
  const f = Moln.friends.get(vem?.id);
  if (!f) return $("fr").open && $("fr").close();
  $("frn").textContent = f.name;
  $("frt").textContent = friendInfo(f) + (f.n ? `, ${f.n} matcher` : "") + ".";
  const mk = Marken.of(f.m);
  $("frm").hidden = !mk.length;
  $("frm").innerHTML = mk.length ? `<small>${mk.length} av ${MARKEN.length} märken</small>${mk.map((m) => Marken.art(m)).join("")}` : "";
  const live = liveOf(f);
  Notis.reach(vem.id);
  const call = f.on || (f.push && !f.play && !f.gone); // med notiser når utmaningen fram fast appen är stängd
  $("frgo").disabled = !call && !live;
  if (call && !f.on && !live) $("frt").textContent += " Får en notis när du utmanar.";
  $("frdu").hidden = !Topp.ok || !!f.gone;
  $("frch").hidden = !Chatt.ok || !!f.gone;
  $("frgo").textContent = live
    ? "Kolla på matchen"
    : call
      ? `Utmana ${f.name}`
      : f.play
        ? "Spelar just nu"
        : "Går att utmana när hen är online";
}
$("frgo").onclick = () => {
  const w = { kind: "vän", ...vem };
  $("fr").close();
  if (liveOf(Moln.friends.get(vem.id))) return Titta.open(vem.id);
  spela(() => Moln.host(w));
};
$("frch").onclick = () => {
  $("fr").close();
  Chatt.open(vem.id);
};
$("frdu").onclick = () => {
  $("fr").close();
  openDuel(vem.id);
};
$("frbort").onclick = () => {
  if ($("frbort").textContent !== "Säker?") {
    $("frbort").textContent = "Säker?";
    return setTimeout(() => ($("frbort").textContent = "Ta bort som vän"), 3000);
  }
  Moln.unfriend(vem.id).catch(() => {});
  $("fr").close();
};
$("franm").onclick = () => {
  $("fr").close();
  openReport(vem.id, vem.name);
};
// Rapportera eller blockera, från vänlistan eller under en match
function openReport(id, name) {
  vem = { id, name };
  $("ant").textContent = name;
  $("anerr").hidden = true;
  $("anm").showModal();
}
$("anm").onclick = (e) => {
  const b = e.target.closest("[data-why]");
  if (!b) return;
  const { why } = b.dataset;
  busy(b, $("anerr"), async () => {
    if (why !== "blockera") await Moln.report(vem.id, vem.name, why);
    await Moln.block(vem.id, vem.name);
  }).then((ok) => ok && $("anm").close());
};

// ---------- Öppna matcher ----------
const lenText = (q) => (q.S > 1 ? `först till ${cleanInt(q.S, 1, 9)} set` : q.L > 1 ? `först till ${cleanInt(q.L, 1, 11)} leg` : "ett leg");
function drawOppna() {
  if (Moln.state !== "inne") return goMoln("oppna");
  Moln.look(true);
  $("olist").innerHTML = Moln.lobby.length
    ? `<h3>Väntar på spelare</h3><div class="games">${Moln.lobby.map((q) => `<button data-id="${q.id}">${gamePic(q.g)}<span><b>${esc(q.name)}</b><small>${[gname(q.g), lenText(q), q.n > 1 ? `${q.n} av ${SEATS} är med` : snitt(q)].filter(Boolean).join(", ")}</small></span></button>`).join("")}</div>`
    : `<p class="none">${Moln.seen ? "Ingen väntar just nu. Skapa en match, så syns den här för alla som letar." : "Letar …"}</p>`;
}
$("onyo").onclick = () => spela(() => Moln.host({ kind: "open" }), $("onyo"));
$("olist").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) spela(() => Moln.enterOpen(b.dataset.id), null, "oppna");
};
// Som connect() i netview.js, men felet visas där man stod
async function spela(f, b, stay) {
  const from = view;
  if (isTraining(S.game)) S.game = "501";
  $("osok").hidden = !stay;
  await connect(
    () => Promise.resolve(f()).catch((e) => Promise.reject(molnFel[e.message] ? new Error(e.message) : e)),
    b || { innerHTML: "" },
  );
  $("osok").hidden = true;
  if (!Net.on && Net.why && from !== "online") {
    const e = $(from === "oppna" ? "oerr" : "verr");
    e.textContent = Net.why;
    e.hidden = false;
    setTimeout(() => (e.hidden = true), 6000);
    Net.why = "";
  }
}
WHY.borta = molnFel.borta;

// ---------- Någon utmanar ----------
function askInvite() {
  const [id, q] = [...Moln.invites].at(-1) || [];
  if (!q) {
    if ($("inv").open) {
      $("inv").kvar = false;
      $("inv").close();
    }
    return Moln.draw();
  }
  if ($("setup").hidden || (Net.on && Net.far)) return;
  $("invn").textContent = q.name;
  $("invt").textContent = `${q.name} vill möta dig i ${gname(CLASSIC[q.g] || MODES[q.g] ? q.g : "501")}, ${lenText(q)}.`;
  $("inv").kvar = id;
  if ($("inv").open) return;
  $("inv").showModal();
  navigator.vibrate?.([60, 60, 60]);
}
$("invja").onclick = () => {
  const id = $("inv").kvar;
  $("inv").kvar = false;
  $("inv").close();
  spela(() => Moln.answerInvite(id, true));
};
$("inv").addEventListener("close", () => {
  if ($("inv").kvar) Moln.answerInvite($("inv").kvar, false);
  $("inv").kvar = false;
});

// ---------- Rummet och menyn i matchen ----------
// Vad som står över uppställningen medan man väntar på en vän eller en öppen match
function waitText() {
  const W = Moln.waits,
    V = W.filter((w) => w.id);
  if (Net.me || !W.length) return "";
  if (V.length) return `Väntar på att ${listed(V.map((w) => w.name))} svarar.`;
  return Net.far
    ? "Matchen är öppen tills du startar eller den är full."
    : "Matchen är öppen. Ha appen framme, så går någon med så fort de hittar den.";
}
// De jag möter som har konto: [{id, n}]
const farAccs = () => {
  const N = S.match?.net;
  if (!Moln.on || Moln.state !== "inne" || !N) return [];
  return S.match.names.map((n, p) => ({ id: N.acc?.[p], n, st: N.st[p] })).filter((q) => q.id && q.id !== Moln.uid && q.st !== N.me);
};
const canAsk = ({ id }) => !Moln.friends.has(id) && !Moln.blocks[id];
function molnMenu() {
  const F = farAccs();
  $("mmoln").innerHTML =
    F.filter(canAsk)
      .map((q) => `<button data-van="${q.id}">Bli vän med ${esc(q.n)}</button>`)
      .join("") + F.map((q) => `<button data-anm="${q.id}">Rapportera ${esc(q.n)}</button>`).join("");
}
// Under matchen är Firebase nedkopplat. Slå på det en kort stund för att skicka.
const medan = async (f) => {
  FB.goOnline(Moln.db);
  Moln.off = false;
  try {
    await f();
  } finally {
    Moln.mode();
  }
};
const askFar = (b) => {
  const id = b.dataset.van;
  b.disabled = true;
  b.textContent = "Förfrågan skickad";
  medan(() => (Moln.asks.has(id) ? Moln.accept(id) : Moln.askId(id)));
};
$("mmoln").onclick = (e) => {
  const b = e.target.closest("button"),
    { van, anm } = b?.dataset || {};
  if (van) askFar(b);
  if (!anm) return;
  const q = farAccs().find((x) => x.id === anm);
  $("menu").close();
  medan(async () => {});
  if (q) openReport(q.id, q.n);
};

// Efter en vunnen eller förlorad match: bli vän med den man mötte
function molnWin(over) {
  $("wvan").innerHTML = over
    ? farAccs()
        .filter(canAsk)
        .map((q) => `<button data-van="${q.id}">Bli vän med ${esc(q.n)}</button>`)
        .join("")
    : "";
}
$("wvan").onclick = (e) => e.target.closest("button") && askFar(e.target.closest("button"));

// ---------- Startsidan, Online och Mer ----------
const molnSub = () => {
  if (Moln.state !== "inne") return "";
  if (Moln.asks.size) return `${[...Moln.asks.values()][0].name} vill bli vän`;
  const N = [...Chatt.nya].find(([id]) => Moln.friends.get(id)?.name);
  if (N) return `${Moln.friends.get(N[0]).name}: ${N[1].x}`;
  const D = Duell.mine();
  if (D.length) return `Duell: ${D[0].name} väntar`;
  const L = [...Moln.friends.values()].filter(liveOf);
  if (L.length) return L.length > 1 ? `${L.length} vänner spelar nu` : `Kolla live: ${L[0].name}`;
  const on = [...Moln.friends.values()].filter((f) => f.on);
  return on.length > 1 ? `${on.length} vänner är online` : on.length ? `${on[0].name} är online` : "";
};
function drawMolnRader() {
  $("moln").hidden = !Moln.on;
  if (!Moln.on) return;
  $("onvan").querySelector("small").textContent =
    molnSub() || (Moln.friends.size ? "Ingen är online just nu" : "Se vem som är online och utmana");
  $("onvan").classList.toggle("ny", Moln.asks.size + olasta() > 0);
  const D = Moln.state === "inne" ? Duell.mine() : [],
    L = Moln.state === "inne" ? [...Moln.friends].filter(([, f]) => liveOf(f)) : [];
  $("ontopp").hidden = Moln.state === "inne" && !Topp.ok; // databasens regler är inte uppdaterade än
  $("ontopp").classList.toggle("ny", D.length > 0);
  $("ontopp").querySelector("small").textContent = D.length
    ? `${D[0].name} väntar på dig i ${gname(D[0].g)}`
    : Moln.state === "inne" && Topp.mine
      ? Topp.sub()
      : "Vem är bäst den här veckan?";
  $("onlive").innerHTML = L.map(
    ([id, f]) =>
      `<button data-id="${id}">${flightTile(f, "on2")}<span><b>${esc(f.name)}</b><small>${esc(liveText(liveOf(f)))}</small></span><i>Kolla</i></button>`,
  ).join("");
}
$("onvan").onclick = () => goMoln("vanner");
$("onopp").onclick = () => goMoln("oppna");
$("ontopp").onclick = () => goMoln("topp");
$("onlive").onclick = (e) => e.target.closest("button") && Titta.open(e.target.closest("button").dataset.id);
$("morekonto").onclick = () => openKonto("more");
$("kmark").onclick = () => Marken.open("konto");
$("ksiff").onclick = () => Stats.open(jag());
// Något ändrades i molnet: rita om det som syns
function molnDraw() {
  if ($("setup").hidden) return;
  if (view !== "oppna") Moln.look(false);
  if ($("fr").open) drawFriend();
  if (view === "konto") drawKonto();
  else if (view === "vanner") drawVanner();
  else if (view === "oppna") drawOppna();
  else if (view === "topp") drawTopp();
  else if (view === "liga" && !document.querySelector("#lib .sure")) drawLiga();
  else if (view === "titta") drawTitta();
  else if (view === "chatt") drawChatt();
  else if (view === "online") drawOnline();
  else if (view === "more") drawMore();
  else if (view === "room") setup();
  else if (view === "home") {
    drawHej();
    const s = $("tiles").querySelector('[data-id="net"] small');
    if (s) s.textContent = molnSub() || "Eller i samma rum";
  }
  fitNames();
}
// Körs när sidan startar, från lobby.js
function molnStart() {
  if (!Moln.on) return;
  // Länk från en vän
  const v = new URLSearchParams(location.search).get("van");
  if (v && /^[a-z0-9_]{3,14}$/.test(v)) {
    S.van = v;
    save();
    view = "vanner";
    Moln.next = "vanner";
    try {
      history.replaceState(null, "", location.pathname);
      history.pushState("sida", "");
    } catch {}
  }
  // Den som är inloggad kopplas upp direkt. Andra laddar inget förrän de öppnar Konto.
  if (S.acc) {
    Moln.state = "laddar";
    setTimeout(() => Moln.load().catch(() => (Moln.state = "ute")), view === "vanner" ? 0 : 900);
  }
}
