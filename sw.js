// ===== Tar emot notiser när appen är stängd =====
// Sparar inga filer, så sidan hämtas alltid färsk från nätet.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try {
    d = e.data.json();
  } catch {}
  const k = String(d.k || "treble"),
    u = String(d.u || "");
  e.waitUntil(
    (async () => {
      // samma notis skickad två gånger visas en gång
      if (d.i && (await self.registration.getNotifications({ tag: k + u })).some((n) => n.data?.i === d.i)) return;
      // appen är redan framme och visar det själv. iPhone kräver att varje notis visas.
      const L = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (k !== "test" && L.some((c) => c.visibilityState === "visible") && !/iP(hone|ad|od)|Macintosh/.test(navigator.userAgent)) return;
      await self.registration.showNotification(String(d.t || "Treble").slice(0, 80), {
        body: String(d.b || "Något har hänt i Treble.").slice(0, 200),
        icon: "icon-192.png",
        badge: "badge.png",
        tag: k + u, // en ny notis från samma person ersätter den gamla
        renotify: true,
        lang: "sv",
        data: { k, u, i: d.i },
      });
    })(),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const { k, u } = e.notification.data || {};
  e.waitUntil(
    (async () => {
      const L = await self.clients.matchAll({ type: "window", includeUncontrolled: true }),
        c = L.find((w) => new URL(w.url).origin === location.origin);
      if (c) {
        c.postMessage({ treble: k, u });
        return c.focus();
      }
      return self.clients.openWindow(`./?oppna=${encodeURIComponent(k || "")}&fran=${encodeURIComponent(u || "")}`);
    })(),
  );
});
