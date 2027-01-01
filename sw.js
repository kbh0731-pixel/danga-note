// 오프라인에서도 마지막으로 받은 데이터를 보여 주기 위한 최소 서비스워커 (v8)
var CACHE = "unit-price-v8";
var ASSETS = [
  "./", "./index.html", "./style.css", "./calc.js", "./app.js", "./manifest.json", "./data/items.json",
  "./images/water.webp", "./images/cider.webp", "./images/wipes.webp", "./images/tissue.webp",
  "./images/dishsoap.webp", "./images/rice.webp", "./images/ramen.webp", "./images/coffee.webp",
  "./images/cola.webp", "./images/barley.webp", "./images/kanu.webp", "./images/almond.webp",
  "./images/pocari.webp", "./images/downy.webp", "./images/rique.webp", "./images/perio.webp",
  "./images/kitchentowel.webp", "./images/bidetwipes.webp", "./images/scrubber.webp", "./images/spam.webp",
  "./images/tuna.webp", "./images/canolaoil.webp", "./images/zipperbag.webp", "./images/jinramen.webp",
  "./images/shampoo.webp", "./images/bodywash.webp", "./images/handwash.webp", "./images/toothbrush.webp",
  "./images/battery.webp", "./images/febreeze.webp", "./images/milk.webp", "./images/sesameoil.webp"
];

self.addEventListener("install", function (event) {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then(function (cache) { return cache.addAll(ASSETS); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  if (event.request.method !== "GET") return;
  var url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(
    caches.match(event.request).then(function (hit) {
      return hit || fetch(event.request).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
        return res;
      }).catch(function () { return hit; });
    })
  );
});
