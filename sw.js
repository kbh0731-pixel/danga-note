// 오프라인에서도 마지막으로 받은 데이터를 보여 주기 위한 최소 서비스워커
var CACHE = "unit-price-v2";
var ASSETS = ["./", "./index.html", "./style.css", "./app.js", "./manifest.json", "./data/items.json"];

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) { return cache.addAll(ASSETS); }));
});

self.addEventListener("fetch", function (event) {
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
