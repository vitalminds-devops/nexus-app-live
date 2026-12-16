// Nexus's offline service worker (decision 0013 §§ 19-20). Registered once per offline area, with that area's path as
// its scope: /verifi (VeriFi, M12) and /today (technicians' Today page and SAR, M12A). No other Nexus page is ever
// controlled. It keeps the area's pages and Next's static files for starts without signal. It never stores API responses
// or photos: those come from the API's origin, and only the area's page loads and /_next/static files are handled.
// shortcut: static files from older builds stay cached until the version is bumped; bump it when the cache grows too big.
const START = new URL(self.registration.scope).pathname.replace(/\/$/, "");
const CACHE = `shell${START.replaceAll("/", "-")}-v1`;
// VeriFi's barcode reader (owner, M15): precached so a scan works without signal, refreshed network-first so it always
// matches the app's version of the library.
const SCANNER = "/verifi/zxing/zxing_reader.wasm";
const PRECACHE = START === "/verifi" ? [START, SCANNER] : [START];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Only this area's older versions: the other area's worker keeps its own cache.
      const AREA = CACHE.replace(/v1$/, "");
      for (const key of await caches.keys()) if (key.startsWith(AREA) && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

const inArea = (url) => url.origin === self.location.origin && (url.pathname === START || url.pathname.startsWith(`${START}/`));
const isPage = (url, request) => request.mode === "navigate" && inArea(url);
// A dynamic page's server-component payload (fetched on load and on in-app navigation). It holds no user data: the
// area reads that in the browser. Its `_rsc` value changes per request, so it is kept by path.
const isRsc = (url, request) => request.mode !== "navigate" && inArea(url) && (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc"));
const isStatic = (url) => url.origin === self.location.origin && url.pathname.startsWith("/_next/static/");

// The page sends the files it loaded before this worker controlled it.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "offline-cache" || !Array.isArray(event.data.urls)) return;
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        event.data.urls
          .map((href) => new URL(href, self.location.origin))
          .filter(isStatic)
          .map((url) => cache.match(url.href).then((hit) => hit ?? cache.add(url.href).catch(() => undefined))),
      ),
    ),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET") return;
  if (isPage(url, request) || (url.origin === self.location.origin && url.pathname === SCANNER && PRECACHE.includes(SCANNER)))
    event.respondWith(page(request, url));
  else if (isRsc(url, request)) event.respondWith(payload(request, url));
  else if (isStatic(url)) event.respondWith(asset(request));
});

/** Network first, so an online start always gets the current build; the last copy without signal. */
async function page(request, url) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok && !response.redirected) await cache.put(url.pathname, response.clone());
    return response;
  } catch {
    return (await cache.match(url.pathname)) ?? (await cache.match(START)) ?? Response.error();
  }
}

/** Network first, like pages; without signal the last payload for that path. */
async function payload(request, url) {
  const cache = await caches.open(CACHE);
  const key = `${url.pathname}?__rsc`;
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(key, response.clone());
    return response;
  } catch {
    return (await cache.match(key)) ?? Response.error();
  }
}

/** Build files never change under the same name, so a cached copy is always right. */
async function asset(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}
