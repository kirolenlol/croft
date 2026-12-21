// Cache only the application shell and static same-origin assets.
const version = "croft-v1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(["/", "/icon.svg", "/manifest.webmanifest"])),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (
    u.origin !== self.location.origin ||
    e.request.method !== "GET" ||
    !(
      u.pathname === "/" ||
      u.pathname.startsWith("/assets/") ||
      u.pathname.startsWith("/icon")
    )
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) {
          const copy = r.clone();
          caches.open(version).then((c) => c.put(e.request, copy));
        }
        return r;
      })
      .catch(() => caches.match(e.request)),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((list) => {
        const open = list[0];
        if (open) {
          open.postMessage({ croft: "inbox" });
          return open.focus();
        }
        return self.clients.openWindow("/?panel=inbox");
      }),
  );
});
