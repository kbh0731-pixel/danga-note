(function () {
  "use strict";

  var DATA_URL = "data/items.json";
  var state = { data: null, category: "all" };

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
      return { cheaper: "unknown", cu: cu, nu: nu, save: null, pct: null };
    }
    if (c === n) {
      return { cheaper: "tie", cu: cu, nu: nu, save: 0, pct: 0 };
    }
    var cheaper = c < n ? "coupang" : "naver";
    var save = Math.abs(c - n);
    var pct = (save / Math.max(c, n)) * 100;
    return { cheaper: cheaper, cu: cu, nu: nu, save: save, pct: pct };
  }

  function shopBlock(item, key, res) {
    var shop = item[key];
    var label = key === "coupang" ? "쿠팡" : "네이버";
    var eff = effective(shop);
    var unit = key === "coupang" ? res.cu : res.nu;
    var isWin = res.cheaper === key;
    var priceHtml;
    if (eff == null) {
      priceHtml = '<div class="price na">실측 확인 필요</div>';
    } else {
      priceHtml =
        '<div class="price">' + won(eff) + "</div>" +
        '<div class="ship">' +
        (shop.shipping ? "상품 " + won(shop.price) + " + 배송비 " + won(shop.shipping) : "무료배송") +
        "</div>";
    }
    return (
      '<div class="shop' + (isWin ? " win" : "") + '">' +
        '<div class="shop-name">' + label + (isWin ? '<span class="win-tag">더 싸요</span>' : "") + "</div>" +
        priceHtml +
        (unit != null ? '<div class="unit-small">' + esc(item.unit_label) + " " + formatUnit(unit) + "원</div>" : "") +
        '<div class="prod">' + esc(shop.name) + "</div>" +
        (key === "coupang"
          ? '<a class="btn btn-search" href="#coupang-search-widget" data-search="' + esc(searchTerm(item)) + '">쿠팡 검색창으로 이동</a>' +
            '<p class="pending search-hint">상품명 복사 후 위 검색창에 붙여넣기</p>'
          : '<a class="btn na disabled" href="#" aria-disabled="true" data-affiliate="' + key + '">' + label + "에서 보기</a>" +
            '<p class="pending">제휴 링크 아님 · 직접 검색</p>') +
      "</div>"
    );
  }

  function cardHtml(item, data) {
    var res = evaluate(item);
    var catLabel = (data.categories.filter(function (c) { return c.id === item.category; })[0] || {}).label || "";
    var checked = item.coupang.checked_at
      ? "확인 " + item.coupang.checked_at
      : "쿠팡 확인 " + item.naver.checked_at;

    var unitShown = res.cheaper === "naver" ? res.nu : res.cu;
    if (unitShown == null) unitShown = res.nu != null ? res.nu : res.cu;

    var badge;
    var saveLine = "";
    if (res.cheaper === "coupang") {
      badge = '<span class="badge">쿠팡이 더 싸요</span>';
      saveLine = '<span class="save">같은 양이면 ' + won(res.save) + " 아껴요 (" + res.pct.toFixed(1) + "%)</span>";
    } else if (res.cheaper === "naver") {
      badge = '<span class="badge">네이버가 더 싸요</span>';
      saveLine = '<span class="save">같은 양이면 ' + won(res.save) + " 아껴요 (" + res.pct.toFixed(1) + "%)</span>";
    } else if (res.cheaper === "tie") {
      badge = '<span class="badge tie">두 곳이 같은 가격</span>';
      saveLine = '<span class="save">실결제가(배송비 포함) 기준</span>';
    } else {
      badge = '<span class="badge unknown">쿠팡 가격 실측 확인 필요</span>';
      saveLine = '<span class="save">네이버 최저가 기준 단가입니다</span>';
    }

    var notes = [];
    if (item.coupang.source_note) notes.push("쿠팡: " + item.coupang.source_note);
    if (item.naver.source_note) notes.push("네이버: " + item.naver.source_note);

    return (
      '<article class="card" data-category="' + esc(item.category) + '">' +
        '<div class="card-head">' +
          '<span class="cat">' + esc(catLabel) + "</span>" +
          '<span class="checked">' + esc(checked) + "</span>" +
        "</div>" +
        "<h2>" + esc(item.title) + "</h2>" +
        '<div class="unit-wrap">' +
          '<p class="unit-label">같은 양으로 맞춘 단가 (' + esc(item.unit_label) + ")</p>" +
          '<p class="unit-value">' + formatUnit(unitShown) + "<small>원</small></p>" +
          '<div class="badge-row">' + badge + saveLine + "</div>" +
        "</div>" +
        '<div class="compare">' + shopBlock(item, "coupang", res) + shopBlock(item, "naver", res) + "</div>" +
        '<p class="card-note">' + notes.map(esc).join("<br>") + "</p>" +
        '<p class="card-warning">가격·배송비는 확인 시점 기준이며 변동될 수 있습니다. 쿠폰·카드할인·회원가는 반영하지 않았습니다.</p>' +
      "</article>"
    );
  }

  function render() {
    var data = state.data;
    if (!data) return;

    document.getElementById("updated").textContent = "가격 확인 " + data.meta.updated_label;
    document.getElementById("rule").textContent = data.meta.price_rule;
    document.getElementById("disclosure").textContent = data.meta.disclosure;
    document.getElementById("disclaimer").textContent = data.meta.disclaimer;

    var chips = document.getElementById("chips");
    chips.innerHTML = data.categories
      .map(function (c) {
        return (
          '<button class="chip" role="tab" data-cat="' + esc(c.id) + '" aria-selected="' +
          (state.category === c.id ? "true" : "false") + '">' + esc(c.label) + "</button>"
        );
      })
      .join("");

    var list = data.items.filter(function (it) {
      return state.category === "all" || it.category === state.category;
    });

    var verified = list.filter(function (it) {
      return effective(it.coupang) != null && effective(it.naver) != null;
    });
    var counts = { coupang: 0, naver: 0, tie: 0 };
    verified.forEach(function (it) {
      var r = evaluate(it).cheaper;
      if (counts[r] != null) counts[r] += 1;
    });

    document.getElementById("summary").innerHTML =
      "이번에 공개 웹에서 확인한 품목 <strong>" + list.length + "개</strong> · " +
      "쿠팡이 싼 품목 <strong>" + counts.coupang + "개</strong>, 네이버가 싼 품목 <strong>" + counts.naver + "개</strong>, " +
      "같은 가격 <strong>" + counts.tie + "개</strong>" +
      (list.length !== verified.length ? " (쿠팡 가격 미확인 " + (list.length - verified.length) + "개)" : "") +
      "<br>모든 가격은 배송비 포함 실결제가를 총량으로 나눈 단가로 비교했습니다.";

    document.getElementById("cards").innerHTML = list.map(function (it) { return cardHtml(it, data); }).join("");

    Array.prototype.forEach.call(chips.querySelectorAll(".chip"), function (btn) {
      btn.addEventListener("click", function () {
        state.category = btn.getAttribute("data-cat");
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll('[data-affiliate]'), function (a) {
      a.addEventListener("click", function (e) { e.preventDefault(); });
    });

    Array.prototype.forEach.call(document.querySelectorAll("[data-search]"), function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        var term = a.getAttribute("data-search") || "";
        var widget = document.getElementById("coupang-search-widget");
        if (widget) {
          widget.scrollIntoView({ behavior: "smooth", block: "start" });
          widget.classList.add("is-flash");
          setTimeout(function () { widget.classList.remove("is-flash"); }, 1800);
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
        '<p class="card-warning">데이터를 불러오지 못했습니다. (로컬 서버로 열었는지 확인해 주세요) ' + esc(err) + "</p>";
    });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }
})();
