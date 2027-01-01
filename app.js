(function () {
  "use strict";

  var DATA_URL = "data/items.json";
  var state = { data: null, category: "all", sort: "save" };

  var SORT_DEFS = [
    { id: "save", label: "절약액 큰 순" },
    { id: "pct", label: "절약률 높은 순" },
    { id: "cat", label: "카테고리별" }
  ];

  function won(n) {
    return Number(n).toLocaleString("ko-KR") + "원";
  }

  function formatUnit(value) {
    if (!isFinite(value)) return "-";
    if (value >= 100) return Math.round(value).toLocaleString("ko-KR");
    return (Math.round(value * 10) / 10).toLocaleString("ko-KR", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function effective(shop) {
    if (!shop || shop.price == null) return null;
    return shop.price + (shop.shipping || 0);
  }

  // 쿠팡 검색 위젯에 붙여넣을 상품명. 실측 상품명이 없으면 카드 제목에서 정리해 만든다.
  function searchTerm(item) {
    var name = item.coupang && item.coupang.name ? String(item.coupang.name) : "";
    if (!name || /실측 확인 필요|엇갈려|가격 추적/.test(name)) {
      name = String(item.title || "").replace(/\([^)]*\)/g, " ").replace(/×/g, " ");
    }
    return name.replace(/\s*\(로켓[^)]*\)\s*/g, " ").replace(/\s+/g, " ").replace(/[\s,]+$/, "").trim();
  }

  var toastTimer = null;
  function showToast(html) {
    var el = document.getElementById("toast");
    if (!el) return;
    el.innerHTML = html;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 3600);
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () { return true; },
        function () { return legacyCopy(text); }
      );
    }
    return Promise.resolve(legacyCopy(text));
  }

  function unitPrice(item, shop) {
    var eff = effective(shop);
    if (eff == null) return null;
    return (eff / item.total) * item.unit_size;
  }

  function evaluate(item) {
    var c = effective(item.coupang);
    var n = effective(item.naver);
    var cu = unitPrice(item, item.coupang);
    var nu = unitPrice(item, item.naver);

    if (c == null || n == null) {
      return { cheaper: "unknown", c: c, n: n, cu: cu, nu: nu, save: null, pct: null };
    }
    if (c === n) {
      return { cheaper: "tie", c: c, n: n, cu: cu, nu: nu, save: 0, pct: 0 };
    }
    var cheaper = c < n ? "coupang" : "naver";
    var save = Math.abs(c - n);
    var pct = (save / Math.max(c, n)) * 100;
    return { cheaper: cheaper, c: c, n: n, cu: cu, nu: nu, save: save, pct: pct };
  }

  function pctLabel(pct) {
    if (pct >= 10) return String(Math.round(pct));
    return (Math.round(pct * 10) / 10).toLocaleString("ko-KR", { maximumFractionDigits: 1 });
  }

  function shopLabel(key) { return key === "coupang" ? "쿠팡" : "네이버"; }

  function calcLine(item, key, shop) {
    var eff = effective(shop);
    var unit = unitPrice(item, shop);
    if (eff == null) return "가격 미확인";
    var ship = shop.shipping ? "상품 " + won(shop.price) + " + 배송비 " + won(shop.shipping) : "상품 " + won(shop.price) + " + 무료배송";
    return ship + " = " + won(eff) + " · " + item.unit_label + " " + formatUnit(unit) + "원";
  }

  function detailShop(item, key, res) {
    var shop = item[key];
    var eff = effective(shop);
    var isWin = res.cheaper === key;
    var label = shopLabel(key);
    var priceHtml = eff == null
      ? '<span class="d-price na">미확인</span>'
      : '<span class="d-price">' + won(eff) + "</span>";
    var cls = key === "naver" ? "naver" : "coupang";
    var meta = [];
    if (shop.checked_at) meta.push("확인 " + esc(shop.checked_at));
    if (shop.source_url) {
      var linkText = key === "coupang"
        ? (eff == null ? "쿠팡 열기 ↗" : "쿠팡 가격 출처 보기 ↗")
        : "네이버 검색 결과 보기 ↗";
      meta.push('<a href="' + esc(shop.source_url) + '" target="_blank" rel="noopener noreferrer">' + linkText + "</a>");
    }
    return (
      '<div class="d-shop' + (isWin ? " win " + (key === "naver" ? "naver" : "") : "") + '">' +
        '<div class="d-head"><span class="d-name ' + cls + '">' + label + (isWin ? " · 더 싸요" : "") + "</span>" + priceHtml + "</div>" +
        '<p class="d-prod">' + esc(shop.name) + "</p>" +
        '<p class="d-calc">' + esc(calcLine(item, key, shop)) + "</p>" +
        (shop.source_note ? '<p class="d-note">' + esc(shop.source_note) + "</p>" : "") +
        '<p class="d-meta">' + meta.join("") + "</p>" +
      "</div>"
    );
  }

  function detailHtml(item, res, data) {
    var saveLine;
    if (res.cheaper === "coupang" || res.cheaper === "naver") {
      saveLine = '<p class="d-save">같은 양으로 맞추면 ' + won(res.save) + " (" + res.pct.toFixed(1) + "%) 아낍니다 · " + shopLabel(res.cheaper) + " 승</p>";
    } else if (res.cheaper === "tie") {
      saveLine = '<p class="d-save neutral">두 곳 배송비 포함 실결제가가 ' + won(res.c) + "으로 같습니다.</p>";
    } else {
      saveLine = '<p class="d-save neutral">쿠팡 가격을 직접 확인하지 못해 네이버 최저가 기준 단가만 보여 드립니다.</p>';
    }
    var notice = data.meta.image_notice || "상품 이미지는 이해를 돕기 위한 대표(생성) 이미지입니다.";
    return (
      saveLine +
      detailShop(item, "coupang", res) +
      detailShop(item, "naver", res) +
      '<p class="d-rule">' + esc(data.meta.price_rule) + "</p>" +
      '<p class="d-warn">' + esc(data.meta.disclaimer) + "</p>" +
      '<p class="d-img">' + esc(notice) + "</p>"
    );
  }

  function cardHtml(item, data) {
    var res = evaluate(item);
    var sid = esc(item.id);
    var img = item.image ? esc(item.image) : "icons/icon-192.png";

    // 1줄: 승자 배지 + 절약 강조
    var line1 = "";
    var mainPrice, otherHtml;
    if (res.cheaper === "coupang") {
      line1 =
        '<span class="win-badge coupang">쿠팡 승</span>' +
        '<span class="discount">−' + pctLabel(res.pct) + "%</span>" +
        '<span class="save">' + won(res.save) + " 절약</span>";
      mainPrice = won(res.c);
      otherHtml = '<span class="other">네이버 <s>' + won(res.n) + "</s></span>";
    } else if (res.cheaper === "naver") {
      line1 =
        '<span class="win-badge naver">네이버 승</span>' +
        '<span class="discount">−' + pctLabel(res.pct) + "%</span>" +
        '<span class="save">' + won(res.save) + " 절약</span>";
      mainPrice = won(res.n);
      otherHtml = '<span class="other">쿠팡 <s>' + won(res.c) + "</s></span>";
    } else if (res.cheaper === "tie") {
      line1 =
        '<span class="win-badge tie">동일가</span>' +
        '<span class="save neutral">같은 가격</span>';
      mainPrice = won(res.c);
      otherHtml = '<span class="other">쿠팡도 ' + won(res.c) + "</span>";
    } else {
      line1 =
        '<span class="win-badge unknown">쿠팡 미확인</span>' +
        '<span class="save neutral">네이버 최저가 기준</span>';
      mainPrice = res.n != null ? won(res.n) : "확인 필요";
      otherHtml = '<span class="other warn">쿠팡 가격 확인 필요</span>';
    }

    var unitShown = res.cheaper === "naver" ? res.nu : res.cu;
    if (unitShown == null) unitShown = res.nu != null ? res.nu : res.cu;
    var unitHtml = unitShown != null
      ? '<span class="unit-pill">' + esc(item.unit_label) + " " + formatUnit(unitShown) + "원</span>"
      : "";

    var checked = item.coupang.checked_at || item.naver.checked_at || "";
    var micro = "확인 " + esc(checked) + " · 배송비 포함 · 변동 가능";

    return (
      '<article class="item" id="item-' + sid + '" data-category="' + esc(item.category) + '">' +
        '<div class="item-main">' +
          '<div class="thumb"><img src="' + img + '" alt="' + esc(item.title) + ' 대표 이미지" width="88" height="88" loading="lazy" decoding="async"></div>' +
          '<div class="info">' +
            '<div class="line1">' + line1 + "</div>" +
            '<h2 class="title">' + esc(item.title) + "</h2>" +
            '<div class="prices"><span class="now">' + mainPrice + "</span></div>" +
            '<div class="sub">' + unitHtml + otherHtml + "</div>" +
            '<div class="actions">' +
              '<button type="button" class="btn-search" data-search="' + esc(searchTerm(item)) + '">쿠팡 검색</button>' +
              '<button type="button" class="btn-detail" aria-expanded="false" aria-controls="d-' + sid + '">상세 ▾</button>' +
            "</div>" +
          "</div>" +
        "</div>" +
        '<p class="micro">' + micro + "</p>" +
        '<div class="detail" id="d-' + sid + '" hidden>' + detailHtml(item, res, data) + "</div>" +
      "</article>"
    );
  }

  function bestHtml(list) {
    var ranked = list
      .map(function (it) { return { item: it, res: evaluate(it) }; })
      .filter(function (x) { return x.res.save != null && x.res.save > 0; })
      .sort(function (a, b) { return b.res.save - a.res.save; })
      .slice(0, 3);
    if (!ranked.length) return "";
    var cards = ranked.map(function (x, i) {
      var w = x.res.cheaper;
      var wLabel = w === "coupang" ? "쿠팡 승" : w === "naver" ? "네이버 승" : "";
      return (
        '<button type="button" class="best-card" data-goto="item-' + esc(x.item.id) + '">' +
          '<span class="best-rank">' + (i + 1) + "</span>" +
          '<span class="best-name">' + esc(x.item.short || x.item.title) + "</span>" +
          '<span class="best-save">−' + won(x.res.save) + "</span>" +
          '<span class="best-sub"><b class="' + w + '">' + wLabel + "</b> " + pctLabel(x.res.pct) + "% 절약</span>" +
        "</button>"
      );
    }).join("");
    return (
      '<div class="best-head"><h2>오늘의 <em>최대 절약</em></h2><span>TOP ' + ranked.length + " · 탭하면 해당 상품으로</span></div>" +
      '<div class="best-row">' + cards + "</div>"
    );
  }

  function statsHtml(list) {
    var counts = { coupang: 0, naver: 0, tie: 0, unknown: 0 };
    list.forEach(function (it) {
      var r = evaluate(it).cheaper;
      if (counts[r] != null) counts[r] += 1;
    });
    var out = ['<span class="stat">총 <strong>' + list.length + "품목</strong></span>"];
    out.push('<span class="stat coupang">쿠팡 승 <strong>' + counts.coupang + "</strong></span>");
    out.push('<span class="stat naver">네이버 승 <strong>' + counts.naver + "</strong></span>");
    out.push('<span class="stat tie">동일가 <strong>' + counts.tie + "</strong></span>");
    if (counts.unknown) out.push('<span class="stat unknown">쿠팡 미확인 <strong>' + counts.unknown + "</strong></span>");
    return out.join("");
  }

  function flash(el) {
    if (!el) return;
    el.classList.add("is-flash");
    setTimeout(function () { el.classList.remove("is-flash"); }, 1800);
  }

  // 정렬: 절약액 큰 순 / 절약률 높은 순 / 카테고리별(원래 카테고리 순서 유지)
  function sortedList(list, data) {
    var arr = list.slice();
    if (state.sort === "cat") {
      var order = data.categories.map(function (c) { return c.id; });
      arr.sort(function (a, b) {
        return order.indexOf(a.category) - order.indexOf(b.category);
      });
      return arr;
    }
    arr.sort(function (a, b) {
      var ra = evaluate(a);
      var rb = evaluate(b);
      var va = state.sort === "pct" ? ra.pct : ra.save;
      var vb = state.sort === "pct" ? rb.pct : rb.save;
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      return vb - va;
    });
    return arr;
  }

  function render() {
    var data = state.data;
    if (!data) return;

    document.getElementById("updated").textContent = "가격 확인 " + data.meta.updated_label;
    document.getElementById("rule").textContent = data.meta.price_rule;
    document.getElementById("disclosure").textContent = data.meta.disclosure;
    document.getElementById("disclaimer").textContent = data.meta.disclaimer;
    if (data.meta.image_notice) document.getElementById("image-notice").textContent = data.meta.image_notice;

    var chips = document.getElementById("chips");
    chips.innerHTML = data.categories
      .map(function (c) {
        return (
          '<button type="button" class="chip" role="tab" data-cat="' + esc(c.id) + '" aria-selected="' +
          (state.category === c.id ? "true" : "false") + '">' + esc(c.label) + "</button>"
        );
      })
      .join("");

    var list = data.items.filter(function (it) {
      return state.category === "all" || it.category === state.category;
    });

    var sortrow = document.getElementById("sortrow");
    if (sortrow) {
      sortrow.innerHTML =
        '<span class="sort-label">정렬</span>' +
        SORT_DEFS.map(function (s) {
          return (
            '<button type="button" class="sort-chip" data-sort="' + s.id + '" aria-pressed="' +
            (state.sort === s.id ? "true" : "false") + '">' + s.label + "</button>"
          );
        }).join("");
      Array.prototype.forEach.call(sortrow.querySelectorAll(".sort-chip"), function (btn) {
        btn.addEventListener("click", function () {
          state.sort = btn.getAttribute("data-sort");
          render();
        });
      });
    }

    var shown = sortedList(list, data);

    document.getElementById("best").innerHTML = bestHtml(list);
    document.getElementById("stats").innerHTML = statsHtml(list);
    document.getElementById("cards").innerHTML = shown.map(function (it) { return cardHtml(it, data); }).join("");

    Array.prototype.forEach.call(chips.querySelectorAll(".chip"), function (btn) {
      btn.addEventListener("click", function () {
        state.category = btn.getAttribute("data-cat");
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll(".best-card"), function (btn) {
      btn.addEventListener("click", function () {
        var target = document.getElementById(btn.getAttribute("data-goto"));
        if (!target) return;
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        flash(target);
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll(".btn-detail"), function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("aria-controls");
        var box = document.getElementById(id);
        if (!box) return;
        var open = box.hasAttribute("hidden");
        if (open) {
          box.removeAttribute("hidden");
          btn.setAttribute("aria-expanded", "true");
          btn.textContent = "접기 ▴";
        } else {
          box.setAttribute("hidden", "");
          btn.setAttribute("aria-expanded", "false");
          btn.textContent = "상세 ▾";
        }
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll("[data-search]"), function (btn) {
      btn.addEventListener("click", function () {
        var term = btn.getAttribute("data-search") || "";
        var widget = document.getElementById("coupang-search-widget");
        if (widget) {
          widget.scrollIntoView({ behavior: "smooth", block: "start" });
          flash(widget);
        }
        copyText(term).then(function (ok) {
          if (ok) {
            showToast("상품명 복사 완료 · 위 쿠팡 검색창에 붙여넣어 검색하세요<br><strong>“" + esc(term) + "”</strong>");
          } else {
            showToast("위 쿠팡 검색창에 직접 입력하세요<br><strong>“" + esc(term) + "”</strong>");
          }
        });
      });
    });
  }

  fetch(DATA_URL)
    .then(function (r) { return r.json(); })
    .then(function (json) { state.data = json; render(); })
    .catch(function (err) {
      document.getElementById("cards").innerHTML =
        '<p class="d-warn">데이터를 불러오지 못했습니다. (로컬 서버로 열었는지 확인해 주세요) ' + esc(err) + "</p>";
    });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }
})();
