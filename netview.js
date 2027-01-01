// ===== Sidorna för att spela online =====
function drawOnline() {
  drawMolnRader();
  const i = trainee(),
    n = names()[i],
    f = S.fl[i];
  $("onme").innerHTML =
    `<button class="pc f${f}" data-i="${i}" aria-label="${esc(n)}. Ändra namn och flight"><b>${esc(n)}</b><small><svg><use href="#i-pe"/></svg>${unnamed(n) ? "Tryck för att skriva ditt namn" : "Du spelar som " + esc(n)}</small>${flight(f)}</button>`;
  $("onerr").hidden = !Net.why;
  $("onerr").textContent = Net.why || "";
}
$("onme").onclick = (e) => e.target.closest("button") && openPlayer(trainee());
const WHY = {
  "peer-unavailable": "Det finns ingen öppen match med den koden. Kolla siffrorna, och att den andra har sidan uppe.",
  "browser-incompatible": "Webbläsaren klarar inte onlinespel. Prova Chrome eller Safari.",
  lib: "Onlinespelet gick inte att ladda. Kolla att du har internet.",
  timeout: "Mobilerna fick ingen kontakt. Kolla att den andra har sidan uppe, och försök igen.",
};
async function connect(f, b) {
  if (b.disabled) return;
  const t = b.innerHTML;
  Net.why = "";
  $("onerr").hidden = true;
  b.disabled = true;
  b.textContent = "Ansluter …";
  Sound.unlock();
  S.tab = "match";
  try {
    await f();
    if (Net.on) {
      go(Net.hosting() ? "lobby" : "room");
      lock(); // skärmen ska inte släckas medan man väntar
    }
  } catch (e) {
    Net.reset();
    if (S.team === "net") useTeam("match");
    Net.why = WHY[e.message] || "Kom inte fram till servern som kopplar ihop mobilerna. Försök igen om en stund.";
    S.join = null;
    drawOnline();
    fitNames();
  }
  b.disabled = false;
  b.innerHTML = t;
}
$("onnew").onclick = () => connect(() => Net.host(), $("onnew"));
$("onjoin").onsubmit = (e) => {
  e.preventDefault();
  const c = $("oncode").value.replace(/\D/g, "");
  if (c.length !== 5) {
    Net.why = "Koden har fem siffror.";
    return drawOnline();
  }
  connect(() => Net.join(c), $("onjoin").querySelector("button"));
};
$("oncode").oninput = (e) => (e.target.value = e.target.value.replace(/\D/g, "").slice(0, 5));

// ---------- Rummet: koden, spelet och vilka som är med ----------
function drawRoom() {
  if (Net.remote) return drawFollow();
  Net.hello();
  const host = Net.me === 0,
    far = Net.far,
    R = far ? Net.set : null,
    g = host ? S.game : R?.game || "501",
    free = SEATS - (R?.names.length || Net.seats().length),
    open = Moln.waits.some((w) => w.kind === "open");
  // koden ligger framme så länge fler får plats
  $("codet").textContent =
    Net.note ||
    waitText() ||
    (!host
      ? far
        ? `Du är med i matchen hos ${far.name}`
        : "Ansluter …"
      : !far
        ? "Ge koden till dem du ska möta. Ni kan vara upp till fyra."
        : free
          ? `Det finns plats för ${free} till. Koden är ${Net.code}`
          : "Matchen är full");
  $("codeb").hidden = !!far || !host || open || Moln.waits.length > 0;
  $("codeb").textContent = Net.code;
  $("codes").hidden = !host || !free || open || (!far && Moln.waits.length > 0);
  $("codes").textContent = "Dela koden";
  Moln.post();
  $("gpic").innerHTML = gamePic(g, 1);
  $("gamet").textContent = gname(g);
  $("gsub").textContent = gameOf(g).about;
  $("game").textContent = "Byt spel";
  $("game").hidden = !host;
  const row = (n, i) => `<button data-v="${i}" aria-pressed="${R.start === i}">${esc(n)}</button>`;
  $("lrules").innerHTML = host
    ? rules(g, false, true) +
      (far
        ? `<div class="seg" id="first" role="group" aria-label="Kastar först">${R.names.map(row).join("")}</div><p>${esc(R.names[R.start])} kastar först.</p>`
        : "")
    : R
      ? `<p>${far ? esc(far.name) : "Den andra"} bestämmer: ${[isX01(g) && outText(R.out).toLowerCase(), R.needS > 1 ? `först till ${R.needS} set med ${R.needL} leg` : R.needL > 1 ? `först till ${R.needL} leg` : "ett leg", R.lag && esc(`${lagNamn(R, 0)} mot ${lagNamn(R, 1)}`), esc(R.names[R.start]) + " kastar först"].filter(Boolean).join(", ")}.</p>`
      : "";
  // spelarna, i samma ordning på alla mobiler
  const mine = Net.seats(),
    idx = S.names.flatMap((_, i) => (S.bots[i] ? [] : [i])),
    my = host ? 0 : Net.you,
    P = R
      ? R.names.map((n, j) => ({ n, f: R.fl[R.lag ? j % 2 : j], s: R.st[j] }))
      : host
        ? [...mine.map((p) => ({ n: p.name, f: p.f, s: 0 })), null]
        : [null, ...mine.map((p) => ({ n: p.name, f: p.f, s: my }))],
    pen = '<svg><use href="#i-pe"/></svg>',
    how = (p, j) => {
      const q = P.find((x) => x?.s === p.s);
      if (p !== q) return p.s === my ? pen + "Vid din tavla" : `Vid samma tavla som ${esc(q.n)}`;
      if (p.s === my) return pen + "Du";
      const st = Net.st[p.s];
      return st?.ready ? "Redo vid tavlan" : st?.on ? (p.s ? "Är med" : "Skapade matchen") : "Tappade kontakten";
    };
  let k = 0;
  $("whoh").hidden = false;
  $("whoh").innerHTML = `Spelare <small>${P.filter(Boolean).length} av ${SEATS}</small>`;
  $("whot").hidden = true;
  $("players").className = "n" + P.length;
  $("players").innerHTML = P.map((p, j) =>
    p
      ? `<button class="pc f${p.f}" ${p.s === my ? `data-i="${idx[k++]}"` : "disabled"}><b>${esc(p.n)}</b><small>${how(p, j)}</small>${flight(p.f)}</button>`
      : `<div class="pc empty"><b>Väntar</b><small>${host ? "Ingen har gått med än" : "Ansluter"}</small></div>`,
  ).join("");
  // fler kan stå vid samma tavla
  $("addrow").hidden = !Net.on || free < 1 || mine.length >= SEATS - 1 || (!host && !R);
  drawAsk(host && free > 0 && Net.on);
  const ok = Net.live && far && (host || R);
  $("need").hidden = true;
  $("nocam").innerHTML = manual(g);
  $("camw").textContent = "Starta med kamera";
  $("cam").disabled = $("nocam").disabled = !ok;
  $("fresh").hidden = true;
}
// Vänner som är online går att bjuda in till rummet
function drawAsk(on) {
  const L =
    on && Moln.state === "inne"
      ? [...Moln.friends].filter(([id, f]) => f.name && f.on && !Net.links.some((l) => l.P?.some((p) => p.acc === id)))
      : [];
  $("rbjud").hidden = !L.length;
  $("rbjud").innerHTML = `<h3>Bjud in</h3><div class="games">${L.map(([id, f]) => {
    const w = Moln.waits.some((q) => q.id === id);
    return `<button data-id="${id}" ${w ? "disabled" : ""}>${flightTile(f, "on1")}<span><b>${esc(f.name)}</b><small>${w ? "Väntar på svar" : esc(friendInfo(f))}</small></span>${w ? "" : "<i>Bjud in</i>"}</button>`;
  }).join("")}</div>`;
}
$("rbjud").onclick = (e) => {
  const id = e.target.closest("button")?.dataset.id;
  if (id) Moln.invite(id);
};
$("codes").onclick = () => shareCode($("codes"));
async function shareCode(b) {
  const url = `${location.origin}${location.pathname}?kod=${Net.code}`,
    text = `${Net.local ? "Följ och ändra poängen i Treble" : "Spela med mig i Treble"}. Koden är ${Net.code}.`;
  try {
    if (navigator.share) return await navigator.share({ title: "Treble", text, url });
    await navigator.clipboard.writeText(`${text} ${url}`);
    b.textContent = "Kopierad";
    setTimeout(() => (b.textContent = "Dela koden"), 2000);
  } catch {}
}
// ---------- Under matchen ----------
// Raden som säger om kontakten är borta eller om den andra inte är redo än
function netBar() {
  const M = S.match,
    away = Net.away(),
    slow = waiting() ? Net.slow() : [],
    left = away.filter(([, l]) => l),
    who = (L) => listed(L.flatMap((i) => Net.P(i).map((p) => p.name)));
  let t = "";
  if (Net.remote) t = Net.live ? "" : `Ingen kontakt med ${Net.far?.name}. Försöker igen …`;
  else if (!M?.net) t = "";
  else if (left.length) t = `${who(left.map(([i]) => i))} har lämnat. ${Net.canSkip() || Net.st.length > 2 ? "" : "Matchen är sparad."}`;
  else if (away.length) t = `Ingen kontakt med ${who(away.map(([i]) => i))}. Försöker igen …`;
  else if (slow.length) t = `Väntar på att ${who(slow)} ställer upp ${slow.length > 1 ? "sina mobiler" : "sin mobil"}`;
  const skip = !!M?.net && away.length > 0 && Net.canSkip(),
    html = `<span>${esc(t.trim())}</span>${skip ? "<button>Spela vidare</button>" : ""}`;
  if (netBar.now !== html) $("netbar").innerHTML = netBar.now = html;
  $("netbar").hidden = !t;
}
$("netbar").onclick = (e) => e.target.closest("button") && Net.skip();
// Bilden på motståndarens tavla: stor en stund, sedan liten uppe till vänster
function showFar(url) {
  if ($("play").hidden || !isFar()) return;
  const b = $("farpic");
  b.firstElementChild.src = url;
  b.hidden = false;
  b.classList.add("big");
  clearTimeout(showFar.t);
  showFar.t = setTimeout(() => b.classList.remove("big"), 3200);
}
$("farpic").onclick = () => {
  clearTimeout(showFar.t);
  $("farpic").classList.toggle("big");
};
