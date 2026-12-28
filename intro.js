// ===== Introt: tre pilar i trippel 20 medan sidan laddas =====
// Spelas en gång när appen öppnas, 3,5 sekunder. Ett tryck hoppar över. Laddas först av alla filer, så att den syns direkt.
(() => {
  const root = document.documentElement;
  let seen = false;
  try {
    seen = sessionStorage.intro;
    sessionStorage.intro = 1;
  } catch {}
  // Inte om mobilen vill ha lite rörelse, och inte för den som öppnar en inbjudan till en match
  if (seen || matchMedia("(prefers-reduced-motion: reduce)").matches || new URLSearchParams(location.search).get("kod") || !root.animate)
    return;

  const OUT = 3000, // här börjar introt lämna plats åt startsidan
    END = 3550,
    box = document.createElement("div");
  box.id = "intro";
  box.setAttribute("aria-hidden", "true");
  box.innerHTML = `<i class="natt"></i>
    <div class="flod f0"><b>60</b></div><div class="flod f3"><b>120</b></div><div class="flod f4"><b>180</b></div><div class="flod svart"></div>
    <div class="imask"><div class="ihopp"><svg class="ipil" viewBox="0 0 200 200"><g transform="translate(-2 20) scale(1.02)"><g transform="translate(66 56) rotate(-30) scale(.5)"><g class="pil p1"><path d="M0 24V-62" stroke="#fff" stroke-width="7" stroke-linecap="round"/><rect fill="#fff" x="-7" y="-58" width="14" height="34" rx="4"/><path d="M0-62-28-84V-122L0-104Z" fill="#1f3dff"/><path d="M0-62 28-84V-122L0-104Z" fill="#fff"/></g></g></g></svg><svg class="ipil" viewBox="0 0 200 200"><g transform="translate(-2 20) scale(1.02)"><g transform="translate(100 46) rotate(0) scale(.5)"><g class="pil p2"><path d="M0 24V-62" stroke="#fff" stroke-width="7" stroke-linecap="round"/><rect fill="#fff" x="-7" y="-58" width="14" height="34" rx="4"/><path d="M0-62-28-84V-122L0-104Z" fill="#e4002b"/><path d="M0-62 28-84V-122L0-104Z" fill="#fff"/></g></g></g></svg><svg class="ipil" viewBox="0 0 200 200"><g transform="translate(-2 20) scale(1.02)"><g transform="translate(134 56) rotate(30) scale(.5)"><g class="pil p3"><path d="M0 24V-62" stroke="#fff" stroke-width="7" stroke-linecap="round"/><rect fill="#fff" x="-7" y="-58" width="14" height="34" rx="4"/><path d="M0-62-28-84V-122L0-104Z" fill="#00824a"/><path d="M0-62 28-84V-122L0-104Z" fill="#fff"/></g></g></g></svg><svg class="ikropp" viewBox="0 0 200 200"><g transform="translate(-2 20) scale(1.02)"><circle cx="100" cy="112" r="69"/><circle cx="100" cy="112" r="64" fill="#00824a"/><path d="M90.0 48.8A64 64 0 0 1 110.0 48.8L107.8 62.6A50 50 0 0 0 92.2 62.6ZM129.1 55.0A64 64 0 0 1 145.3 66.7L135.4 76.6A50 50 0 0 0 122.7 67.4ZM157.0 82.9A64 64 0 0 1 163.2 102.0L149.4 104.2A50 50 0 0 0 144.6 89.3ZM163.2 122.0A64 64 0 0 1 157.0 141.1L144.6 134.7A50 50 0 0 0 149.4 119.8ZM145.3 157.3A64 64 0 0 1 129.1 169.0L122.7 156.6A50 50 0 0 0 135.4 147.4ZM110.0 175.2A64 64 0 0 1 90.0 175.2L92.2 161.4A50 50 0 0 0 107.8 161.4ZM70.9 169.0A64 64 0 0 1 54.7 157.3L64.6 147.4A50 50 0 0 0 77.3 156.6ZM43.0 141.1A64 64 0 0 1 36.8 122.0L50.6 119.8A50 50 0 0 0 55.4 134.7ZM36.8 102.0A64 64 0 0 1 43.0 82.9L55.4 89.3A50 50 0 0 0 50.6 104.2ZM54.7 66.7A64 64 0 0 1 70.9 55.0L77.3 67.4A50 50 0 0 0 64.6 76.6Z" fill="#e4002b"/><circle cx="100" cy="112" r="50" fill="#fff3d6"/><g class="iogon"><circle cx="80" cy="103" r="9.5"/><circle cx="120" cy="103" r="9.5"/><circle cx="83.5" cy="99.5" r="3.2" fill="#fff"/><circle cx="123.5" cy="99.5" r="3.2" fill="#fff"/></g><path class="iglad" d="M70 106q10-14 20 0M110 106q10-14 20 0" fill="none" stroke="#000" stroke-width="6" stroke-linecap="round"/><ellipse cx="66" cy="119" rx="8.5" ry="5.5" fill="#ff86bf"/><ellipse cx="134" cy="119" rx="8.5" ry="5.5" fill="#ff86bf"/><path d="M88 114q12 14 24 0" fill="none" stroke="#000" stroke-width="5.5" stroke-linecap="round"/></g></svg></div></div>
    <div class="flod hav f1"><p>${[..."Treble"].map((c) => `<span>${c}</span>`).join("")}</p></div>`;
  document.body.append(box);
  root.classList.add("introt");

  const q = (s) => box.querySelector(s),
    qa = (s) => [...box.querySelectorAll(s)],
    all = [],
    // from och to är millisekunder från start
    play = (el, frames, from, to, easing = "linear", more) => {
      const a = el.animate(frames, { delay: from, duration: to - from, easing, fill: "both", ...more });
      a.pause();
      all.push(a);
      return a;
    },
    up = "cubic-bezier(.2,.9,.3,1)",
    spring = "cubic-bezier(.3,1.5,.5,1)",
    y = (v) => ({ transform: `translateY(${v})` }),
    HIT = [520, 920, 1320],
    face = q(".imask"),
    [red, green, pink, black] = qa(".flod");

  play(face, [y("75vh"), y("0")], 0, 420, "cubic-bezier(.25,1.35,.5,1)");
  HIT.forEach((t, i) => {
    // Pilen kommer längs sitt eget skaft
    const dart = qa(".ipil")[i],
      [dx, dy] = [
        [-62, -108],
        [0, -125],
        [62, -108],
      ][i];
    play(dart, [{ transform: `translate(${dx * 2}%,${dy * 2}%)` }, y("0")], t - 170, t, "cubic-bezier(.4,0,.9,.7)");
    play(dart, [{ opacity: 0 }, { opacity: 1 }], t - 171, t - 170);
    play(
      q(".ihopp"),
      [
        { transform: "none" },
        { transform: "scale(1.13,.84)", offset: 0.22 },
        { transform: "scale(.95,1.07)", offset: 0.55 },
        { transform: "none" },
      ],
      t,
      t + 300,
      "ease-out",
      { fill: "none" },
    );
    const flood = [red, green, pink][i];
    play(flood, [y("108%"), y("0")], t, t + 260, up);
    play(flood.firstChild, [{ transform: "translateY(40%) scale(.7)" }, { transform: "none" }], t + 20, t + 330, spring);
  });
  // 180: han skrattar och hoppar
  play(q(".iogon"), [{ opacity: 1 }, { opacity: 0 }], 1320, 1321);
  play(q(".iglad"), [{ opacity: 0 }, { opacity: 1 }], 1320, 1321);
  play(
    q(".ihopp"),
    [
      { transform: "none" },
      { transform: "translateY(-13%) rotate(-7deg)" },
      { transform: "none" },
      { transform: "translateY(-7%) rotate(5deg)" },
      { transform: "none" },
    ],
    1620,
    2140,
    "ease-in-out",
    { fill: "none" },
  );
  // Vattnet kommer, och namnet flyter upp
  play(black, [y("108%"), y("0")], 1960, 2280, up);
  play(q(".hav"), [y("70%"), y("0")], 2020, 2520, "cubic-bezier(.3,1.25,.5,1)");
  qa(".hav span").forEach((e, i) => play(e, [y("260%"), y("0")], 2120 + i * 45, 2500 + i * 45, "cubic-bezier(.3,1.4,.5,1)"));
  play(
    face,
    [y("0"), { transform: "translateY(3%) rotate(-4deg)" }, { transform: "translateY(-1%) rotate(3deg)" }, y("0")],
    2280,
    OUT,
    "ease-in-out",
    { fill: "none" },
  );
  // När svart täcker allt behövs inte färgerna under
  for (const e of [q(".natt"), red, green, pink]) play(e, [{ opacity: 1 }, { opacity: 0 }], 2300, 2301);

  // Till sist flyger han och namnet upp till sina platser på startsidan, och vattnet rinner undan
  function leave() {
    const to = (el, target) => {
        const a = el.getBoundingClientRect(),
          b = target?.getBoundingClientRect();
        if (!b?.width) return [y("0"), y("120vh")];
        const s = b.height / a.height;
        return [{ transform: "none" }, { transform: `translate(${b.left - a.left}px,${b.top - a.top}px) scale(${s})` }];
      },
      logo = document.getElementById("logo"),
      name = document.querySelector("#head h1"),
      fly = "cubic-bezier(.6,0,.2,1)",
      word = q(".hav p");
    if (logo?.offsetWidth) {
      const copy = logo.firstElementChild.cloneNode(true),
        bowl = document.createElement("div");
      bowl.className = "iskal";
      bowl.append(copy);
      face.append(bowl);
      play(bowl, [{ opacity: 0 }, { opacity: 1 }], OUT + 260, OUT + 430);
    }
    // Namnet ligger i vattnet. Lyft ut det, så att det inte rinner med.
    const r = word.getBoundingClientRect();
    word.classList.add("fri");
    Object.assign(word.style, { left: r.left + "px", top: r.top + "px" });
    box.append(word);
    play(face, to(face, logo), OUT, END - 150, fly);
    play(word, to(word, name), OUT + 70, END - 90, fly);
    play(black, [y("0"), y("108%")], OUT + 210, END, "cubic-bezier(.5,0,.4,1)");
    play(q(".hav"), [y("0"), y("110%")], OUT, OUT + 330, "cubic-bezier(.5,0,.8,.7)");
  }

  let done = false,
    left = false;
  const run = (from) => {
      // play() börjar om från början på det som redan är klart, så det får stå kvar i sitt slutläge
      for (const a of all)
        if (a.effect.getComputedTiming().endTime <= from) a.finish();
        else {
          a.currentTime = Math.max(from, a.currentTime || 0);
          a.play();
        }
    },
    close = () => {
      if (done) return;
      done = true;
      box.remove();
      root.classList.remove("introt");
    },
    exit = () => {
      if (left) return;
      left = true;
      run(OUT);
      leave();
      run(OUT);
      setTimeout(close, END - OUT);
    },
    start = () => {
      run(0);
      setTimeout(exit, OUT);
      box.onpointerdown = exit;
    };
  // Vänta kort på typsnittet, men aldrig länge
  Promise.race([document.fonts?.load("900 40px Anybody"), new Promise((r) => setTimeout(r, 500))]).then(start, start);
  setTimeout(close, 6000); // skyddsnät
})();
