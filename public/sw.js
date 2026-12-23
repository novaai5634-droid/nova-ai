/**
 * Service Worker — نسخة مصلّحة.
 *
 * المشكل القديم: "/" كان فـ PRECACHE وما كانش كيتحدّث، فالنسخة القديمة
 * من HTML تقدر تبقى مخزنة للأبد بعد كل Deploy. زيد عليه: نسخة الكاش
 * كانت ثابتة "nova-static-v1".
 *
 * القاعدة الجديدة:
 *  - التنقل (HTML): network-first، والكاش غير كاحتياط وقت انقطاع الشبكة.
 *  - الأيقونات والخطوط: cache-first.
 *  - /api/*: ما كيتدخلش نهائياً.
 */
const CACHE = "nova-static-v2"; // ← بدّلها (v3, v4...) مع كل إصدار كبير

const PRECACHE = ["/icons/icon-192.png", "/icons/icon-512.png", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  const isAsset = url.pathname.startsWith("/icons/") || /\.(png|jpg|jpeg|svg|webp|woff2?)$/.test(url.pathname);

  if (isAsset) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((c) => c.put(request, copy)).catch(() => undefined);
            }
            return response;
          }),
      ),
    );
    return;
  }

  // صفحات: network-first
  event.respondWith(
    fetch(request)
      .then((response) => response)
      .catch(() => caches.match(request).then((hit) => hit ?? Response.error())),
  );
});
