// ===== Så ställer du mobilen: fyra steg, med en övning där man drar mobilen och ser vad kameran ser =====
const Guide = (() => {
  const box = $("guide"),
    LAST = 3;
  let at = 0,
    then = null; // körs när guiden är klar, t.ex. starta kameran
  const HOLD = {
    stativ: ["Mobilstativ", "Säkrast. Höj det tills mobilen är i höjd med bullen, eller lite högre."],
    hylla: ["Hylla", "Bra om mobilen kan stå kvar. Luta den mot något tungt och vrid den mot tavlan."],
    bord: [
      "Bord och mugg",
      "Om du inte har något annat. Luta mobilen mot en mugg och bygg upp så högt du kan. Står den lågt kan skuggan förväxlas med pilen.",
    ],
  };

  // ---------- Bläddra ----------
  function step(n) {
    at = Math.max(0, Math.min(LAST, n));
    box.querySelectorAll(".gu").forEach((e, i) => (e.hidden = i !== at));
    $("gup").innerHTML = [0, 1, 2, 3].map((i) => `<i class="${i <= at ? "on" : ""}"></i>`).join("");
    $("gup").setAttribute("aria-label", `Steg ${at + 1} av ${LAST + 1}`);
    $("gub").hidden = !at;
    $("gun").textContent = at < LAST ? "Nästa" : then ? "Starta kameran" : "Klart";
    const v = $("guv");
    if (!at) {
      if (!v.src) v.src = v.dataset.src; // filmen hämtas först när guiden öppnas
      calm.matches ? v.pause() : v.play().catch(() => {}); // utan film syns stillbilden
    } else v.pause();
    if (at === 2) place();
    if (at === 3) demo();
    box.querySelector(".gu:not([hidden]) h2").focus({ preventScroll: true });
  }
  function open(go) {
    then = go || null;
    $("guq").innerHTML = then ? "Hoppa över" : '<svg><use href="#i-x"/></svg>';
    $("guq").className = then ? "" : "ic";
    $("guq").setAttribute("aria-label", then ? "Hoppa över" : "Stäng");
    stopAuto();
    if (!box.open) box.showModal();
    step(0);
  }
  function done() {
    const go = then;
    then = null;
    S.guide = 1;
    save();
    box.close();
    go?.();
  }
  // Första gången kameran ska startas visas guiden först. Den som redan har riktat in en kamera slipper.
  function first(go) {
    if (S.guide || S.adjT != null) return false;
    open(go);
    return true;
  }
  $("gun").onclick = () => (at < LAST ? step(at + 1) : done());
  $("gub").onclick = () => step(at - 1);
  $("guq").onclick = () => (then ? done() : box.close());
  box.addEventListener("close", () => {
    $("guv").pause();
    then = null;
    const c = S.match && !$("play").hidden && calc(S.match);
    if (c) armAuto(c);
  });
  // svep i sidled, men inte i övningen där man drar mobilen
  let sx = null;
  box.addEventListener("pointerdown", (e) => (sx = e.target.closest("#gux, button") ? null : [e.clientX, e.clientY]));
  box.addEventListener("pointerup", (e) => {
    if (!sx) return;
    const x = e.clientX - sx[0];
    if (Math.abs(x) > 50 && Math.abs(x) > 1.5 * Math.abs(e.clientY - sx[1]) && (x < 0 ? at < LAST : at)) step(at + (x < 0 ? 1 : -1));
    sx = null;
  });
  addEventListener("keydown", (e) => {
    if (!box.open || e.target.closest?.("#gum, #guh")) return;
    if (e.key === "ArrowRight" && at < LAST) step(at + 1);
    if (e.key === "ArrowLeft") step(at - 1);
  });

  // ---------- Tre sätt att sätta fast den ----------
  function hold(k) {
    $("guh").innerHTML = Object.keys(HOLD)
      .map((h) => `<button data-h="${h}" aria-pressed="${h === k}">${HOLD[h][0]}</button>`)
      .join("");
    $("guhp").textContent = HOLD[k][1];
    for (const i of $("guhi").children) i.classList.toggle("on", i.dataset.h === k);
  }
  $("guh").onclick = (e) => {
    const h = e.target.closest("button")?.dataset.h;
    if (h) hold(h);
  };
  hold("stativ");

  // ---------- Så ser det ut när allt stämmer ----------
  // rutnätet som appen lägger över tavlan
  document.querySelector("#gubo2 svg").innerHTML =
    [170, 107, 16].map((r) => `<circle r="${r}"/>`).join("") +
    ORDER.map((_, i) => {
      const a = (i * 18 + 9) * RAD;
      return `<path d="M${16 * Math.sin(a)} ${-16 * Math.cos(a)}L${170 * Math.sin(a)} ${-170 * Math.cos(a)}"/>`;
    }).join("");

  // ---------- Övningen: rummet uppifrån, i centimeter ----------
  // Tavlan sitter i origo. Kamerabilden räknas med samma bildvinkel som en vanlig bakkamera (26 mm).
  let az = 0,
    far = 150;
  const F = 26 / 36, // brännvidd delat med bildens bredd
    SIZE = 45.1; // tavlans bredd
  function verdict() {
    const a = Math.abs(az),
      side = Math.abs(far * Math.sin(az * RAD));
    if (far < 62) return ["no", "För nära", "Hela tavlan med siffrorna måste få plats."];
    if (a > 65) return ["no", "För snett", "Tavlan blir för smal i bild. Dra mobilen längre fram."];
    if (side < 38) return ["no", "I vägen för pilarna", "Härifrån skymmer dessutom vingarna spetsen. Dra mobilen åt sidan."];
    if (far > 150) return ["mid", "Lite långt bort", "Tavlan blir liten i bild. En meter räcker."];
    if (a < 20) return ["mid", "Nästan", "Lite mer åt sidan, så syns spetsarna bättre."];
    return ["ok", "Perfekt", "Hela tavlan syns, spetsarna också, och mobilen står inte i vägen."];
  }
  function place() {
    const [k, h, t] = verdict(),
      x = far * Math.sin(az * RAD),
      y = far * Math.cos(az * RAD);
    $("gux").setAttribute("class", k);
    $("gum").setAttribute("transform", `translate(${x} ${y}) rotate(${-az})`);
    $("gum").setAttribute(
      "aria-valuetext",
      `${Math.round(Math.abs(az))} grader åt ${az < 0 ? "vänster" : "höger"}, ${Math.round(far)} centimeter bort. ${h}`,
    );
    $("guk").setAttribute("d", `M${x} ${y}L${-SIZE / 2} 0H${SIZE / 2}Z`);
    $("gutb").textContent = h;
    $("gutt").textContent = t;
    $("gur").className = k;
    camera($("gubo"), az, far);
  }
  // Ställ in tavlan i kamerabilden med riktig perspektiv
  function camera(el, az, far) {
    const { clientWidth: w, clientHeight: h } = el.parentElement,
      f = Math.min(w, (h * 16) / 9) * F, // bilden är 16:9, även när rutan är lägre
      k = (SIZE * f) / far / el.offsetWidth;
    el.style.transform = `translate(-50%, -50%) perspective(${f}px) scale3d(${k}, ${k}, ${k}) rotateY(${az}deg)`;
  }
  const demo = () => {
    const e = $("gubo2").parentElement;
    camera(
      $("gubo2"),
      35,
      (Math.min(e.clientWidth, (e.clientHeight * 16) / 9) * F * SIZE) / (0.7 * Math.min(e.clientHeight, e.clientWidth)),
    );
  };
  const drag = (e) => {
    const r = $("gux").getBoundingClientRect(),
      v = $("gux").viewBox.baseVal,
      k = Math.max(v.width / r.width, v.height / r.height),
      x = (e.clientX - r.left - r.width / 2) * k + v.x + v.width / 2,
      y = (e.clientY - r.top - r.height / 2) * k + v.y + v.height / 2;
    far = Math.max(45, Math.min(200, Math.hypot(x, Math.max(1, y))));
    az = Math.max(-80, Math.min(80, Math.atan2(x, Math.max(1, y)) / RAD));
    place();
  };
  $("gux").addEventListener("pointerdown", (e) => {
    $("gux").setPointerCapture(e.pointerId);
    $("gux").classList.add("har");
    drag(e);
  });
  $("gux").addEventListener("pointermove", (e) => $("gux").hasPointerCapture(e.pointerId) && drag(e));
  $("gum").addEventListener("keydown", (e) => {
    const d = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
    if (!d) return;
    e.preventDefault();
    az = Math.max(-80, Math.min(80, az + d[0]));
    far = Math.max(45, Math.min(200, far + d[1]));
    place();
  });
  addEventListener("resize", () => box.open && (at === 2 ? place() : at === 3 && demo()));

  $("guios").hidden = !/iP(hone|ad|od)/.test(navigator.userAgent) && !(navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  $("calhelp").onclick = () => open();
  $("mguide").onclick = () => {
    $("menu").close();
    open();
  };
  return { open, first, step, place: (a, f) => ((az = a), (far = f), place()), verdict };
})();
