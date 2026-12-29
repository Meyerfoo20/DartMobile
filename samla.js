// ===== Alla pilar sparas med bild =====
// Varje pil kameran läst sparas på mobilen när rundan är klar: utsnittet före och efter, vad den läste och vad det blev.
// Både de som var rätt och de som rättades behövs för att lära appen hitta spetsen. Inget lämnar mobilen förrän man delar det.
const Samla = {
  most: 3000,
  batch: 17e6, // så stort får ett paket bli, annars tar inte mejlen emot det
  line: Promise.resolve(), // en ändring i taget, så att en rättning aldrig skrivs över av en äldre uppgift
  pack: null,
  queue(f) {
    return (this.line = this.line.then(f).catch((e) => Vision.fault(e)));
  },
  // En runda är klar, matchen är vunnen eller kameran stängs
  round(t) {
    if (!t) return;
    for (const d of t.d) if (d.r) this.keep(d, d, d.at);
    // pilar som skrevs in för hand medan kameran var igång har den missat
    if (stream && crop) S.missade = (S.missade || 0) + t.d.filter((d) => !d.r && !d.v).length;
  },
  // right: vad pilen var, eller null om det inte var någon pil
  keep(d, right, at) {
    if (S.samla === false || !d.r) return;
    const p = photos.get(d.k),
      c = checks.get(d.k),
      v = {
        right: right ? lab(right) : "ingen pil",
        ok: !!right && right.n === d.r[0] && right.m === d.r[1],
        ...(at ? { tip: at } : {}),
        // svarade någon på frågan, eller rättade, vet vi säkert vad det blev
        ...(c?.ok || !right || right.n !== d.r[0] || right.m !== d.r[1] ? { sure: true } : {}),
      },
      base = { id: d.k, date: d.k, read: lab({ n: d.r[0], m: d.r[1] }), ...p?.meta };
    return this.queue(async () => {
      const old = await Store.get("darts", d.k);
      if (!old && !p) return;
      const [cur, ref] = old ? [old.cur, old.ref] : await p.jpg;
      await Store.put("darts", { ...base, ...old, igen: p?.meta.igen || old.igen, ...v, cur, ref });
      // rättas en pil som redan har delats ska den med igen
      if (old && old.right !== v.right && d.k <= (S.delat || 0)) S.igen = [...new Set([...(S.igen || []), d.k])].slice(-300);
      if (!old && ++this.n % 40 === 0) await this.trim();
    });
  },
  n: 0,
  async trim() {
    const n = await this.count();
    if (n > this.most)
      await Store.walk("darts", null, (c, i) => {
        if (i >= n - this.most) return false;
        c.delete();
      });
  },
  count: (from) =>
    Store.run("darts", "readonly", (o) => o.count(from ? IDBKeyRange.lowerBound(from, true) : undefined)).then((n) => n || 0),
  // Hur många det finns, och hur många som inte har delats
  async tally() {
    await this.line;
    this.all = await this.count();
    this.fresh = this.all ? (await this.count(S.delat || 0)) + (S.igen?.length || 0) : 0;
  },
  // Lägg ihop det som inte har delats, högst ett paket åt gången. again: ta allt från början
  async build(again) {
    await this.line;
    if (again) ((S.delat = 0), (S.igen = []));
    const L = [],
      late = (S.igen || []).filter((k) => k <= (S.delat || 0));
    let size = 0;
    const take = (v) => {
      L.push(v);
      size += (v.cur?.data || v.cur)?.byteLength || v.cur?.size || 0;
      size += (v.ref?.data || v.ref)?.byteLength || v.ref?.size || 0;
    };
    for (const k of late) {
      const v = await Store.get("darts", k);
      if (v) take(v);
    }
    let last = S.delat || 0;
    await Store.walk("darts", IDBKeyRange.lowerBound(last, true), (c) => {
      if (size > this.batch) return false;
      take(c.value);
      last = c.key;
    });
    if (!L.length) return null;
    const F = [],
      info = [];
    L.forEach((f, i) => {
      const n = `pil-${String(i + 1).padStart(4, "0")}`,
        { cur, ref, ...rest } = fromData(f);
      if (cur) F.push([`${n}-efter.jpg`, cur]);
      if (ref) F.push([`${n}-fore.jpg`, ref]);
      info.push({ bild: n, ...rest });
    });
    F.push([
      "pilar.json",
      JSON.stringify({
        version: VERSION,
        mobil: navigator.userAgent,
        missade: S.missade || 0,
        justering: S.adj,
        vinkel: S.adjT,
        kamera: S.camlog || [],
        senaste: S.tips || [],
        pilar: info,
      }),
    ]);
    const blob = await makeZip(F),
      day = new Date().toISOString().slice(0, 10);
    return (this.pack = { blob, n: L.length, last, late, name: `treble-pilar-${day}-${L.length}.zip` });
  },
  async send() {
    const p = this.pack;
    if (!p || (await saveFile(p.name, p.blob)) === false) return false; // avbröt delningen
    S.delat = Math.max(S.delat || 0, p.last);
    S.igen = (S.igen || []).filter((k) => !p.late.includes(k));
    this.pack = null;
    save();
    return true;
  },
  async wipe() {
    await this.queue(() => Store.clear("darts"));
    Object.assign(S, { delat: 0, igen: [], missade: 0 });
    this.pack = null;
    save();
  },
  // Felbilderna från äldre versioner flyttas hit
  async move() {
    const L = await Store.all("fails");
    if (!L.length) return;
    for (const f of L) if (!(await Store.get("darts", f.id))) await Store.put("darts", { ...f, ok: false, sure: true });
    await Store.clear("fails");
  },
  html() {
    if (!this.all) return "";
    const p = this.pack,
      n = this.fresh,
      word = (k) => `${k} ${k === 1 ? "pil" : "pilar"}`;
    return `<p class="cam">${word(this.all)} med bild på mobilen. Dela dem, så kan appen lära sig hitta spetsen bättre. Rätta alla fel, annars lär den sig fel sak.</p>
      <div class="two">${
        p
          ? `<button class="go" data-act="send">Skicka ${word(p.n)} (${Math.max(1, Math.round(p.blob.size / 1e6))} MB)</button>`
          : `<button class="go" data-act="pack">${n ? `Dela ${n === this.all ? "" : "nya: "}${word(n)}` : "Dela alla igen"}</button>`
      }<button data-act="wipe">Rensa</button></div>
      <label class="sw">Spara bilder på pilarna<input type="checkbox" data-act="samla"${S.samla === false ? "" : " checked"}></label>${
        IOS ? '<p class="cam">Välj Mail eller Spara i Filer när du delar. Kopiera skickar bara filens adress.</p>' : ""
      }`;
  },
};
// Be mobilen att inte städa bort bilderna när utrymmet börjar ta slut
navigator.storage?.persist?.().catch(() => {});
Samla.queue(() => Samla.move());
$("stb").addEventListener("change", (e) => {
  if (e.target.dataset.act !== "samla") return;
  S.samla = e.target.checked;
  save();
});
