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
    g = host ? S.game : R?.game || "501";
  $("codet").textContent = !host
    ? far
      ? `Du är med i matchen hos ${far.name}`
      : "Ansluter …"
    : far
      ? `${R?.names[1] || far.name} är med. Kod ${Net.code}`
      : "Ge den här koden till den du ska möta";
  const wt = waitText();
  if (wt) $("codet").textContent = wt;
  $("codeb").hidden = !!far || !host || !!wt;
  $("codeb").textContent = Net.code;
  $("codes").hidden = !!far || !host || Moln.wait?.kind === "open";
  Moln.post();
  $("gpic").innerHTML = gamePic(g, 1);
  $("gamet").textContent = gname(g);
  $("gsub").textContent = gameOf(g).about;
  $("game").textContent = "Byt spel";
  $("game").hidden = !host;
  const row = (n, i) => `<button data-v="${i}" aria-pressed="${(Net.first || 0) === i}">${esc(n)}</button>`;
  $("lrules").innerHTML = host
    ? rules(g, false, true) +
      (far
        ? `<div class="seg" id="first" role="group" aria-label="Kastar först">${R.names.map(row).join("")}</div><p>${esc(R.names[R.start])} kastar först.</p>`
        : "")
    : R
      ? `<p>${far ? esc(far.name) : "Den andra"} bestämmer: ${[isX01(g) && outText(R.out).toLowerCase(), R.needS > 1 ? `först till ${R.needS} set med ${R.needL} leg` : R.needL > 1 ? `först till ${R.needL} leg` : "ett leg", esc(R.names[R.start]) + " kastar först"].filter(Boolean).join(", ")}.</p>`
      : "";
  // spelarna, i samma ordning på båda mobilerna
  const me = Net.mine(),
    i = trainee(),
    P = R ? R.names.map((n, j) => ({ n, f: R.fl[j] })) : host ? [{ n: me.name, f: me.f }, null] : [null, { n: me.name, f: me.f }];
  $("whoh").hidden = false;
  $("whoh").innerHTML = "Spelare";
  $("whot").hidden = $("addrow").hidden = true;
  $("players").className = "n2";
  $("players").innerHTML = P.map((p, j) =>
    p
      ? `<button class="pc f${p.f}" data-i="${i}" ${j === Net.me ? "" : "disabled"}><b>${esc(p.n)}</b><small>${j === Net.me ? '<svg><use href="#i-pe"/></svg>Du' : far?.ready ? "Redo vid tavlan" : Net.live ? "Är med" : "Tappade kontakten"}</small>${flight(p.f)}</button>`
      : `<div class="pc empty"><b>Väntar</b><small>${host ? "Ingen har gått med än" : "Ansluter"}</small></div>`,
  ).join("");
  const ok = Net.live && far && (host || R);
  $("need").hidden = true;
  $("nocam").innerHTML = manual(g);
  $("camw").textContent = "Starta med kamera";
  $("cam").disabled = $("nocam").disabled = !ok;
  $("fresh").hidden = true;
}
$("codes").onclick = () => shareCode($("codes"));
async function shareCode(b) {
  const url = `${location.origin}${location.pathname}?kod=${Net.code}`,
    text = `${Net.local ? "Följ och ändra poängen i Treble" : "Möt mig i Treble"}. Koden är ${Net.code}.`;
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
    n = M?.net ? M.names[1 - M.net.me] : "",
    t = Net.remote
      ? Net.live
        ? ""
        : `Ingen kontakt med ${Net.far?.name}. Försöker igen …`
      : !M?.net
        ? ""
        : Net.live
          ? waiting()
            ? `Väntar på att ${n} ställer upp sin mobil`
            : ""
          : Net.bye
            ? `${n} har lämnat. Matchen är sparad.`
            : `Ingen kontakt med ${n}. Försöker igen …`;
  if ($("netbar").textContent !== t) $("netbar").textContent = t;
  $("netbar").hidden = !t;
}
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
