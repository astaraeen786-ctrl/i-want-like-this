const CACHE_NAME = "pearly-v7";
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/pearly-icon.svg",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/pdf.worker.min.mjs",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      caches
        .open(CACHE_NAME)
        .then((cache) =>
          Promise.allSettled(APP_SHELL.map((path) => cache.add(path))),
        ),
      self.skipWaiting(),
    ]),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key !== CACHE_NAME)
              .map((key) => caches.delete(key)),
          ),
        ),
      self.clients.claim(),
    ]),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith("/api/")) return;
  if (event.request.method === "POST") {
    if (url.origin === self.location.origin && url.pathname === "/") {
      event.respondWith(
        event.request
          .formData()
          .then(async (form) => {
            const file = form.get("invoice");
            if (file instanceof File) {
              const cache = await caches.open(CACHE_NAME);
              await cache.put(
                "/__pearly-share-target",
                new Response(file, {
                  headers: {
                    "Content-Type": file.type || "application/octet-stream",
                  },
                }),
              );
            }
            return Response.redirect("/", 303);
          })
          .catch(() => Response.redirect("/", 303)),
      );
      return;
    }
  }
  if (event.request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          void caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === "navigate") {
          return (await caches.match("/index.html")) ?? Response.error();
        }
        return Response.error();
      }),
  );
});
