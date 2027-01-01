// 실시간 단가 비교 계산기 (A vs B) — 서버/API 없이 브라우저에서 100% 동작
(function () {
  "use strict";

  var root = document.getElementById("calc");
  if (!root) return;

  // 단위 정의: factor는 내부 기준 단위(ml·g·m·매)로 환산하는 값
  var UNITS = {
    count: { family: "count", suffix: "매", factor: 1, placeholder: "예: 30",
      basis: [{ mult: 1, label: "1매당" }] },
    m: { family: "length", suffix: "m", factor: 1, placeholder: "예: 810",
      basis: [{ mult: 10, label: "10m당" }, { mult: 100, label: "100m당" }, { mult: 1000, label: "1km당" }] },
    ml: { family: "volume", suffix: "ml", factor: 1, placeholder: "예: 1000",
      basis: [{ mult: 100, label: "100ml당" }, { mult: 1000, label: "1L당" }] },
    g: { family: "mass", suffix: "g", factor: 1, placeholder: "예: 1000",
      basis: [{ mult: 100, label: "100g당" }, { mult: 1000, label: "1kg당" }] },
    L: { family: "volume", suffix: "L", factor: 1000, placeholder: "예: 2",
      basis: [{ mult: 100, label: "100ml당" }, { mult: 1000, label: "1L당" }] },
    kg: { family: "mass", suffix: "kg", factor: 1000, placeholder: "예: 5",
      basis: [{ mult: 100, label: "100g당" }, { mult: 1000, label: "1kg당" }] }
  };

  var state = { unit: "count" };
  var toastTimer = null;

  function $(id) { return document.getElementById(id); }
  function el(side, field) { return $("calc-" + side + "-" + field); }

  // "21,570" / "1 234" / "2.5L" 같은 입력에서 숫자만 안전하게 읽는다.
  function parseNum(v) {
    var s = String(v == null ? "" : v).replace(/[\s,₩원]/g, "");
    if (s === "") return null;
    if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
    var n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  function fmtNum(n, maxDigits) {
    if (!isFinite(n)) return "-";
    var d = maxDigits == null ? 2 : maxDigits;
    return Number(n).toLocaleString("ko-KR", { maximumFractionDigits: d });
  }

  function fmtWon(n) {
    if (!isFinite(n)) return "-";
    return Math.round(n).toLocaleString("ko-KR") + "원";
  }

  // 단가 표시: 100 이상은 정수, 그 미만은 소수 1자리 (기존 사이트 단가 표기와 동일)
  function fmtUnitValue(v) {
    if (!isFinite(v)) return "-";
    if (v >= 100) return Math.round(v).toLocaleString("ko-KR");
    return (Math.round(v * 10) / 10).toLocaleString("ko-KR", { maximumFractionDigits: 1 });
  }

  // 같은 양 기준(비교 기준 수량)을 보기 좋은 단위로
  function formatQtyBase(base, family) {
    if (family === "volume") {
      return base >= 1000 ? fmtNum(base / 1000, 2) + "L" : fmtNum(base, 2) + "ml";
    }
    if (family === "mass") {
      return base >= 1000 ? fmtNum(base / 1000, 2) + "kg" : fmtNum(base, 2) + "g";
    }
    if (family === "length") {
      return base >= 1000 ? fmtNum(base / 1000, 2) + "km" : fmtNum(base, 2) + "m";
    }
    return fmtNum(base, 2) + "매";
  }

  // 입력 단위에 맞춘 기본 표시 배율에서, 값이 너무 커지면 한 단계 키운다.
  function pickBasis(def, perBase) {
    var b = def.basis;
    var i = 0;
    while (i < b.length - 1 && perBase * b[i].mult >= 5000) i += 1;
    return b[i];
  }

  function readSide(side, def) {
    var price = parseNum(el(side, "price").value);
    var qty = parseNum(el(side, "qty").value);
    var countRaw = parseNum(el(side, "count").value);
    var shipRaw = parseNum(el(side, "ship").value);

    var res = { ok: false, state: "ok", msg: "", price: price, qty: qty, count: 1, ship: 0 };

    if (price === null && qty === null) {
      res.state = "empty";
      res.msg = "가격과 용량/수량을 입력해 주세요.";
      return res;
    }
    if (price === null || qty === null) {
      res.state = "partial";
      res.msg = (price === null ? "가격" : "용량/수량") + "을 입력해 주세요.";
      return res;
    }
    if (isNaN(price) || isNaN(qty)) {
      res.state = "invalid";
      res.msg = "가격과 용량/수량에는 숫자만 입력해 주세요.";
      return res;
    }
    if (price <= 0 || qty <= 0) {
      res.state = "invalid";
      res.msg = "가격과 용량/수량은 0보다 큰 숫자여야 합니다.";
      return res;
    }

    var count = countRaw === null ? 1 : countRaw;
    if (isNaN(count)) {
      res.state = "invalid";
      res.msg = "개수에는 숫자만 입력해 주세요.";
      return res;
    }
    if (count <= 0) {
      res.state = "invalid";
      res.msg = "개수는 0보다 큰 숫자여야 합니다.";
      return res;
    }

    var ship = shipRaw === null ? 0 : shipRaw;
    if (isNaN(ship)) {
      res.state = "invalid";
      res.msg = "배송비에는 숫자만 입력해 주세요.";
      return res;
    }
    if (ship < 0) {
      res.state = "invalid";
      res.msg = "배송비는 0 이상이어야 합니다.";
      return res;
    }

    res.count = count;
    res.ship = ship;
    res.totalQty = qty * count;              // 입력한 단위 기준 총량
    res.totalBase = res.totalQty * def.factor; // 내부 기준 단위(ml·g·m·매)
    res.eff = price + ship;                  // 배송비 포함 실결제가
    res.perBase = res.eff / res.totalBase;   // 기준 1단위당 가격
    res.ok = true;
    return res;
  }

  function setLine(side, r, def) {
    var line = $("calc-line-" + side);
    var unitEl = $("calc-" + side + "-unit");
    var totalEl = $("calc-" + side + "-total");
    line.classList.remove("win");
    if (!r.ok) {
      unitEl.textContent = "—";
      totalEl.textContent = "";
      return;
    }
    var basis = pickBasis(def, r.perBase);
    unitEl.textContent = basis.label + " " + fmtUnitValue(r.perBase * basis.mult) + "원";
    var totalText = "총 " + fmtWon(r.eff);
    if (r.ship > 0) {
      totalText += " (상품 " + fmtWon(r.price) + " + 배송비 " + fmtWon(r.ship) + ")";
    }
    totalText += " · " + fmtNum(r.totalQty, 2) + def.suffix;
    totalEl.textContent = totalText;
  }

  function update() {
    var def = UNITS[state.unit];
    var a = readSide("a", def);
    var b = readSide("b", def);
    var nameA = String(el("a", "name").value || "").trim() || "상품 A";
    var nameB = String(el("b", "name").value || "").trim() || "상품 B";

    $("calc-a-label").textContent = nameA;
    $("calc-b-label").textContent = nameB;
    setLine("a", a, def);
    setLine("b", b, def);

    var result = $("calc-result");
    var badge = $("calc-badge");
    var saveEl = $("calc-save");
    var msgEl = $("calc-msg");
    var lineA = $("calc-line-a");
    var lineB = $("calc-line-b");

    if (a.ok && b.ok) {
      // 같은 양(둘 중 큰 쪽 총량)으로 맞췄을 때의 총액을 비교
      var q = Math.max(a.totalBase, b.totalBase);
      var costA = a.perBase * q;
      var costB = b.perBase * q;
      var diff = costA - costB;

      if (Math.abs(diff) < 0.5) {
        result.setAttribute("data-state", "tie");
        badge.textContent = "동일가";
        saveEl.textContent = "같은 " + formatQtyBase(q, def.family) + " 기준 차이 없음";
        msgEl.textContent = "두 상품의 단위당 가격이 같습니다.";
      } else {
        var aWins = diff < 0;
        var winName = aWins ? nameA : nameB;
        var save = Math.abs(diff);
        var pct = (save / Math.max(costA, costB)) * 100;
        result.setAttribute("data-state", aWins ? "a" : "b");
        badge.textContent = winName + " 승";
        saveEl.textContent = "같은 " + formatQtyBase(q, def.family) + " 기준 " + fmtWon(save) + " (" + pct.toFixed(1) + "%) 절약";
        (aWins ? lineA : lineB).classList.add("win");
        msgEl.textContent = winName + " 쪽이 같은 양 기준 " + fmtWon(save) + " 더 저렴해요.";
      }
      return;
    }

    var aEmpty = !a.ok && a.state === "empty";
    var bEmpty = !b.ok && b.state === "empty";
    result.setAttribute("data-state", "idle");
    saveEl.textContent = "";
    if (aEmpty && bEmpty) {
      badge.textContent = "단가 비교";
      msgEl.textContent = "가격과 용량/수량을 입력하면 버튼 없이 바로 비교합니다. (0보다 큰 숫자)";
      return;
    }
    badge.textContent = "입력 대기";
    var msgs = [];
    if (!a.ok) msgs.push("A · " + nameA + ": " + a.msg);
    if (!b.ok) msgs.push("B · " + nameB + ": " + b.msg);
    msgEl.textContent = msgs.join(" · ");
  }

  function setUnit(unit) {
    if (!UNITS[unit]) return;
    state.unit = unit;
    Array.prototype.forEach.call(root.querySelectorAll(".calc-unit"), function (btn) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-unit") === unit ? "true" : "false");
    });
    el("a", "qty").setAttribute("placeholder", UNITS[unit].placeholder);
    el("b", "qty").setAttribute("placeholder", UNITS[unit].placeholder);
    update();
  }

  function showToast(text) {
    var t = $("toast");
    if (!t) return;
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 3600);
  }

  function scrollToWidget() {
    var widget = $("coupang-search-widget");
    if (!widget) return;
    widget.scrollIntoView({ behavior: "smooth", block: "start" });
    widget.classList.add("is-flash");
    setTimeout(function () { widget.classList.remove("is-flash"); }, 1800);
    var frame = widget.querySelector("iframe");
    if (frame) {
      try { frame.focus({ preventScroll: true }); } catch (e) { try { frame.focus(); } catch (e2) {} }
    }
    showToast("위 쿠팡 공식 검색창에 더 싼 상품을 검색해 보세요");
  }

  // 이벤트 연결
  Array.prototype.forEach.call(root.querySelectorAll(".calc-unit"), function (btn) {
    btn.addEventListener("click", function () {
      setUnit(btn.getAttribute("data-unit"));
    });
  });

  ["a", "b"].forEach(function (side) {
    ["name", "price", "qty", "count", "ship"].forEach(function (field) {
      var input = el(side, field);
      if (!input) return;
      input.addEventListener("input", update);
    });
  });

  var toggle = $("calc-toggle");
  var body = $("calc-body");
  if (toggle && body) {
    toggle.addEventListener("click", function () {
      var hidden = body.hasAttribute("hidden");
      if (hidden) {
        body.removeAttribute("hidden");
        toggle.setAttribute("aria-expanded", "true");
        toggle.textContent = "접기 ▴";
      } else {
        body.setAttribute("hidden", "");
        toggle.setAttribute("aria-expanded", "false");
        toggle.textContent = "펼치기 ▾";
      }
    });
  }

  var exampleBtn = $("calc-example");
  if (exampleBtn) {
    exampleBtn.addEventListener("click", function () {
      // 화장지 30롤 예시: 1롤 27m × 30롤 = 810m
      setUnit("m");
      el("a", "name").value = "쿠팡";
      el("a", "price").value = "21570";
      el("a", "qty").value = "27";
      el("a", "count").value = "30";
      el("a", "ship").value = "0";
      el("b", "name").value = "네이버";
      el("b", "price").value = "18340";
      el("b", "qty").value = "27";
      el("b", "count").value = "30";
      el("b", "ship").value = "0";
      update();
    });
  }

  var resetBtn = $("calc-reset");
  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      setUnit("count");
      ["a", "b"].forEach(function (side) {
        el(side, "name").value = side === "a" ? "쿠팡" : "네이버";
        ["price", "qty", "count", "ship"].forEach(function (field) {
          el(side, field).value = "";
        });
      });
      update();
    });
  }

  var searchBtn = $("calc-search");
  if (searchBtn) searchBtn.addEventListener("click", scrollToWidget);

  update();
})();
