// ===== Notiser när appen är stängd =====
// Mobilen får en adress hos sin notistjänst (Google, Apple eller Mozilla) som sparas på kontot. Bara vänner kan läsa den.
// När en vän skriver eller utmanar ber deras app notisservern (server/notiser.js, ligger inte här) att skicka.
// Utan adress till servern i nycklar.js är allt det här dolt.
const Notis = {
  ok: false, // reglerna i databasen tillåter det
  get on() {
    return typeof NOTIS === "object" && !!NOTIS.server && Moln.on;
  },
  // Kan den här mobilen? "hem": iPhone måste ha appen på hemskärmen först
  can() {
    if (!this.on || !("serviceWorker" in navigator)) return "";
    if ("PushManager" in window && "Notification" in window) return Notification.permission === "denied" ? "nekad" : "ja";
    return IOS && !navigator.standalone ? "hem" : "";
  },
  active: () => !!S.push && S.push === Moln.uid && Notification?.permission === "granted",
  path: () => `push/${Moln.uid}/${(S.dev ||= Math.random().toString(36).slice(2, 12))}`,
  // Kontot är inloggat: håll adressen färsk
  async start() {
    if (!this.on) return;
    this.ok = await Moln.get("push/" + Moln.uid).then(
      () => true,
      () => false,
    );
    if (this.ok && "Notification" in window && this.active()) await this.save().catch(() => {});
    Moln.draw();
    this.land();
  },
  async save() {
    const r = await navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
    await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(NOTIS.nyckel.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    let s = await r.pushManager.getSubscription();
    const had = s?.options?.applicationServerKey;
    if (had && String(new Uint8Array(had)) !== String(key)) {
      await s.unsubscribe();
      s = null;
    }
    s ||= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const { endpoint: e, keys } = s.toJSON();
    await Moln.put(this.path(), { e, p: keys.p256dh, a: keys.auth, t: FB.serverTimestamp() });
    S.push = Moln.uid;
    save();
  },
  // Måste komma från ett tryck
  async enable() {
    if ((await Notification.requestPermission()) !== "granted") throw new Error("notisnej");
    await this.save();
  },
  async disable() {
    const p = this.path();
    delete S.push;
    save();
    await Promise.race([Moln.del(p), nap(2500)]).catch(() => {});
    const r = await navigator.serviceWorker?.getRegistration?.().catch(() => null);
    await (await r?.pushManager?.getSubscription?.())?.unsubscribe?.().catch(() => {});
  },
  // Säg till en vän. Är hen redan i appen behövs ingen notis.
  async send(to, sort, text) {
    if (!this.on || !this.ok || Moln.friends.get(to)?.on) return 0;
    try {
      const r = await fetch(NOTIS.server, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + (await Moln.user.getIdToken()) },
        body: JSON.stringify({ to, sort, text }),
        keepalive: true,
      });
      return r.ok ? (await r.json()).n : 0;
    } catch {
      return 0;
    }
  },
  // Går vännen att nå fast appen är stängd?
  async reach(id) {
    const f = Moln.friends.get(id);
    if (!this.on || !this.ok || !f || f.push != null) return;
    f.push = false;
    f.push = !!(await Moln.get("push/" + id).catch(() => null));
    if (f.push) Moln.draw();
  },
  // Någon tryckte på en notis: gå till rätt sida när kontot är inne
  go(k, u) {
    this.todo = { k, u, t: Date.now() };
    this.land();
  },
  land() {
    const q = this.todo;
    if (!q || Date.now() - q.t > 30000) return void (this.todo = null);
    if (Moln.state !== "inne" || $("setup").hidden) return;
    if (q.k === "chatt" && !Moln.friends.get(q.u)?.name) return void setTimeout(() => this.land(), 400);
    this.todo = null;
    if (q.k === "chatt") Chatt.open(q.u);
    else if (q.k === "duell") go("topp");
    else if (q.k === "van") go("vanner");
    // en utmaning visas av sig själv (askInvite)
  },
  text() {
    return { "": "", ja: this.active() ? "På" : "Av", nekad: "Avstängt i mobilen", hem: "Av" }[this.can()];
  },
};
function drawNotis() {
  const t = Notis.ok ? Notis.text() : "";
  $("knotis").hidden = !t;
  $("knotis").textContent = `Notiser: ${t}`;
  $("vnotis").hidden = !t || t !== "Av" || !!S.notisnej || view !== "vanner" || !Moln.friends.size;
}
async function vaxlaNotis(b, err) {
  const c = Notis.can();
  if (c === "hem" || c === "nekad") {
    $("nht").textContent = c === "hem" ? "Lägg Treble på hemskärmen" : "Notiser är avstängda";
    $("nhl").innerHTML = (
      c === "hem"
        ? [
            "Tryck på Dela i Safari, rutan med en pil uppåt.",
            "Välj Lägg till på hemskärmen.",
            "Öppna Treble från hemskärmen, logga in och slå på notiser här.",
          ]
        : IOS
          ? ["Öppna Inställningar i mobilen och välj Notiser.", "Välj Treble och slå på Tillåt notiser."]
          : [
              "Tryck på ikonen till vänster om adressen, eller håll in Treble på hemskärmen och välj appinfo.",
              "Välj Notiser och tillåt dem.",
            ]
    )
      .map((s) => `<li>${s}</li>`)
      .join("");
    return $("nhem").showModal();
  }
  await busy(b, err, () => (Notis.active() ? Notis.disable() : Notis.enable()));
  Moln.draw();
}
$("knotis").onclick = () => vaxlaNotis($("knotis"), $("kerr"));
$("vnja").onclick = () => vaxlaNotis($("vnja"), $("verr"));
$("vnnej").onclick = () => {
  S.notisnej = 1;
  save();
  drawNotis();
};
molnFel.notisnej = "Mobilen sa nej till notiser. Du kan ändra det i mobilens inställningar.";
navigator.serviceWorker?.addEventListener?.("message", (e) => e.data?.treble && Notis.go(String(e.data.treble), String(e.data.u || "")));
{
  const q = new URLSearchParams(location.search);
  if (q.get("oppna")) {
    Notis.todo = { k: q.get("oppna"), u: q.get("fran") || "", t: Date.now() };
    try {
      history.replaceState(null, "", location.pathname);
    } catch {}
  }
}
