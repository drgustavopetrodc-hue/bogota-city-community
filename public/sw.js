const CACHE_NAME = "bogota-rp-static-v1";
const APP_SHELL = [
  "/manifest.webmanifest",
  "/offline.html",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
];
const STATIC_PATHS = ["/icons/", "/_next/static/"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith("bogota-rp-") && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

function isAppShellAsset(pathname) {
  return APP_SHELL.includes(pathname) ||
    STATIC_PATHS.some((prefix) => pathname.startsWith(prefix));
}

function localNotificationUrl(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) {
    return new URL("/", self.location.origin).href;
  }
  try {
    const url = new URL(value, self.location.origin);
    return url.origin === self.location.origin
      ? url.href
      : new URL("/", self.location.origin).href;
  } catch {
    return new URL("/", self.location.origin).href;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () =>
        (await (await caches.open(CACHE_NAME)).match("/offline.html")) || Response.error(),
      ),
    );
    return;
  }

  if (!isAppShellAsset(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok && response.type === "basic") {
      await cache.put(request, response.clone());
    }
    return response;
  })());
});

self.addEventListener("push", (event) => {
  let notice = {};
  try {
    const parsed = event.data ? event.data.json() : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) notice = parsed;
  } catch (error) {
    console.error("El payload push de BOGOTÁ RP no es JSON válido:", error);
  }
  const title = typeof notice.title === "string" ? notice.title : "BOGOTÁ RP";
  const body = typeof notice.body === "string" ? notice.body : "Tienes una notificación nueva.";
  const url = localNotificationUrl(notice.url);
  event.waitUntil(self.registration.showNotification(title, {
    body,
    tag: typeof notice.tag === "string" ? notice.tag : "bogota-rp",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    data: { url },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = localNotificationUrl(event.notification.data?.url);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      const sameOriginClient = clients.find((client) => {
        try {
          return new URL(client.url).origin === self.location.origin;
        } catch {
          return false;
        }
      });
      if (sameOriginClient) {
        await sameOriginClient.navigate(target);
        return sameOriginClient.focus();
      }
      return self.clients.openWindow(target);
    }),
  );
});
