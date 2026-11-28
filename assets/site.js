// Tennis ID — интерактив сайта.
(function () {
  "use strict";

  var CFG = window.TENNIS_CONFIG || {};
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var NBSP = " ";

  // ---------- Утилиты ----------
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function rub(n) { return Number(n).toLocaleString("ru-RU").replace(/\s/g, NBSP) + NBSP + "₽"; }
  function plural(n, one, few, many) {
    var m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  // Неразрывный пробел после коротких слов, чтобы предлоги не висели в конце строки
  function typo(s) {
    return String(s).replace(/Tennis ID/g, "Tennis" + NBSP + "ID").replace(/App Store/g, "App" + NBSP + "Store").replace(/(^|[\s(«])([А-Яа-яЁёA-Za-z]{1,2}|для|без|над|под|при|про|ул\.)\s/g, "$1$2" + NBSP)
      .replace(/(^|[\s(«])([А-Яа-яЁёA-Za-z]{1,2})\s/g, "$1$2" + NBSP)
      .replace(/\s—/g, NBSP + "—");
  }
  function get(obj, path) {
    return path.split(".").reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj);
  }

  // ---------- Шапка и меню ----------
  var nav = $("#nav");
  var menuBtn = $(".menu-btn");
  var menu = $("#menu");
  function onScrollNav() { if (nav) nav.classList.toggle("is-scrolled", window.scrollY > 24); }
  onScrollNav();
  window.addEventListener("scroll", onScrollNav, { passive: true });

  function closeMenu(focusBtn) {
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    nav.classList.remove("is-open");
    document.documentElement.classList.remove("menu-open");
    menuBtn.setAttribute("aria-expanded", "false");
    menuBtn.setAttribute("aria-label", "Открыть меню");
    if (focusBtn) menuBtn.focus();
  }
  if (menuBtn && menu) {
    menuBtn.addEventListener("click", function () {
      var open = menu.hidden;
      menu.hidden = !open;
      nav.classList.toggle("is-open", open);
      document.documentElement.classList.toggle("menu-open", open);
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
      menuBtn.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
      if (open) { var first = menu.querySelector("a"); if (first) first.focus(); }
    });
    menu.addEventListener("click", function (e) { if (e.target.closest("a")) closeMenu(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenu(true); });
    document.addEventListener("click", function (e) {
      if (!menu.hidden && !menu.contains(e.target) && !menuBtn.contains(e.target)) closeMenu(false);
    });
  }

  // ---------- Цены из настроек ----------
  $all("[data-price]").forEach(function (el) {
    var v = get(CFG.prices, el.getAttribute("data-price"));
    if (v == null) return;
    var f = el.getAttribute("data-format");
    if (f === "count") el.textContent = v + NBSP + plural(v, "тренировка", "тренировки", "тренировок");
    else if (f === "percent") el.textContent = v + "%";
    else el.textContent = rub(v);
  });

  // ---------- Площадки из настроек ----------
  var bases = CFG.bases || [];
  var basesList = $("#bases-list");
  var pinSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
  var extSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';
  if (basesList) {
    basesList.innerHTML = bases.map(function (b, i) {
      var url = "https://yandex.ru/maps/?text=" + encodeURIComponent("Москва, " + b.address);
      return '<article class="venue reveal" style="--d:' + (i * 0.06) + 's">' +
        '<span class="venue__n mono">0' + (i + 1) + "</span>" +
        "<h3>" + escapeHtml(b.short || b.title) + "</h3>" +
        "<p>" + escapeHtml(typo(b.address)) + (b.note ? "<br>" + escapeHtml(typo(b.note)) : "") + "</p>" +
        '<a href="' + url + '" target="_blank" rel="noopener" aria-label="' + escapeHtml("Площадка " + b.title + ": открыть в Яндекс Картах, в новой вкладке") + '">Яндекс' + NBSP + "Карты" + extSvg + "</a>" +
        "</article>";
    }).join("");
  }

  // ---------- Появление при прокрутке ----------
  var revealIO = null;
  function observeReveal(els) {
    if (reduceMotion || !("IntersectionObserver" in window)) { els.forEach(function (el) { el.classList.add("is-in"); }); return; }
    if (!revealIO) {
      revealIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { e.target.classList.add("is-in"); revealIO.unobserve(e.target); }
        });
      }, { rootMargin: "0px 0px -6% 0px", threshold: 0.06 });
    }
    els.forEach(function (el) { revealIO.observe(el); });
  }
  // Первый экран появляется сразу, не дожидаясь прокрутки (иначе нижняя строка героя на невысоких экранах не видна)
  var heroEl = $(".hero");
  var heroEls = heroEl ? $all(".reveal, .line-reveal", heroEl) : [];
  observeReveal($all(".reveal, .fade, .line-reveal, .img-reveal").filter(function (el) { return heroEls.indexOf(el) < 0; }));
  if (heroEl) requestAnimationFrame(function () {
    heroEl.classList.add("is-ready");
    heroEls.forEach(function (el) { el.classList.add("is-in"); });
  });

  // Кнопка «Пробное занятие» в шапке не нужна, когда форма записи уже на экране
  var trialSection = $("#trial");
  if (nav && trialSection && "IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      nav.classList.toggle("is-at-trial", entries[0].isIntersecting);
    }, { rootMargin: "-30% 0px -30% 0px" }).observe(trialSection);
  }

  // ---------- Сезон: строки переключают экран телефона (клик и прокрутка) ----------
  var season = $("[data-season]");
  if (season) {
    var rows = $all(".srow", season);
    var screens = $all(".phone__screen > img", season);
    var notif = $(".notif", season);
    var show = function (row) {
      var key = row.getAttribute("data-screen");
      rows.forEach(function (r) { var on = r === row; r.classList.toggle("is-active", on); r.setAttribute("aria-pressed", on ? "true" : "false"); });
      screens.forEach(function (img) { img.classList.toggle("is-active", img.getAttribute("data-key") === key); });
      if (notif) notif.classList.toggle("is-on", row.hasAttribute("data-notif"));
    };
    rows.forEach(function (r) { r.addEventListener("click", function () { show(r); }); });
    if ("IntersectionObserver" in window) {
      var rowIO = new IntersectionObserver(function (entries) {
        if (window.innerWidth <= 960) return;
        entries.forEach(function (e) { if (e.isIntersecting) show(e.target); });
      }, { rootMargin: "-48% 0px -48% 0px" });
      rows.forEach(function (r) { rowIO.observe(r); });
    }
  }

  // ---------- Программы: фото следует за курсором ----------
  if (window.matchMedia("(hover: hover)").matches) {
    $all(".prog-row").forEach(function (row) {
      row.addEventListener("mousemove", function (e) {
        var r = row.getBoundingClientRect();
        row.style.setProperty("--mx", (e.clientX - r.left + 130) + "px");
        row.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
    });
  }

  // ---------- «Скоро в App Store» ----------
  var toast;
  function showToast(text) {
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "toast";
      toast.setAttribute("role", "status");
      document.body.appendChild(toast);
    }
    toast.textContent = text;
    toast.classList.add("is-on");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toast.classList.remove("is-on"); }, 2800);
  }
  $all("[data-soon]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      showToast(typo("Tennis ID скоро появится в App Store"));
    });
  });

  // ---------- Форма записи на пробное ----------
  var form = $("#trial-form");
  if (!form) return;

  var f = {
    name: $("#f-name"), phone: $("#f-phone"), age: $("#f-age"), base: $("#f-base"),
    time: $("#f-time"), comment: $("#f-comment"), consent: $("#f-consent"), submit: $("#f-submit")
  };
  var forGroup = $("#for-group");
  var ageWrap = $("#age-wrap");
  var alertBox = $("#form-alert");
  var success = $("#trial-success");
  var submitText = $(".form__submit-text", form);
  var submitLabel = submitText.textContent;
  var phoneText = (CFG.contacts && CFG.contacts.phoneText) || "+7 (909) 943-88-88";
  var tried = false;
  var sending = false;

  // Возраст 4–17 и список площадок
  for (var a = 4; a <= 17; a++) {
    var o = document.createElement("option");
    o.value = String(a);
    o.textContent = a + NBSP + plural(a, "год", "года", "лет");
    f.age.appendChild(o);
  }
  bases.forEach(function (b) {
    var o = document.createElement("option");
    o.value = b.title + " — " + b.address;
    o.textContent = b.title + " (" + b.address + ")";
    f.base.appendChild(o);
  });

  // Счётчики символов
  $all(".counter", form).forEach(function (c) {
    var input = document.getElementById(c.getAttribute("data-for"));
    var max = input.getAttribute("maxlength");
    var upd = function () { c.textContent = input.value.length + " / " + max; };
    input.addEventListener("input", upd);
    upd();
  });

  // Маска телефона +7 (XXX) XXX-XX-XX
  function phoneDigits(v) {
    var s = String(v).trim();
    if (s.indexOf("+7") === 0) s = s.slice(2);
    var d = s.replace(/\D/g, "");
    if (d.length === 11 && (d[0] === "7" || d[0] === "8")) d = d.slice(1);
    return d.slice(0, 10);
  }
  function formatPhone(d) {
    var out = "+7 (" + d.slice(0, 3);
    if (d.length >= 3) out += ") " + d.slice(3, 6);
    if (d.length >= 6) out += "-" + d.slice(6, 8);
    if (d.length >= 8) out += "-" + d.slice(8, 10);
    return out;
  }
  function caretAfterDigits(str, n) {
    if (n <= 0) return Math.min(str.length, 4);
    var count = 0;
    for (var i = 2; i < str.length; i++) {
      if (/\d/.test(str[i])) { count++; if (count === n) return i + 1; }
    }
    return str.length;
  }
  var prevDigits = "";
  f.phone.addEventListener("focus", function () {
    if (!f.phone.value) { f.phone.value = "+7 ("; prevDigits = ""; }
    setTimeout(function () { if (document.activeElement === f.phone && f.phone.value === "+7 (") f.phone.setSelectionRange(4, 4); }, 0);
  });
  f.phone.addEventListener("blur", function () {
    if (!phoneDigits(f.phone.value)) f.phone.value = "";
    if (tried) validateField("phone");
  });
  f.phone.addEventListener("input", function (e) {
    var v = f.phone.value;
    var caret = f.phone.selectionStart == null ? v.length : f.phone.selectionStart;
    var before = phoneDigits(v.slice(0, caret)).length;
    var d = phoneDigits(v);
    // Стёрли скобку или дефис — стираем и цифру перед ними
    if (e.inputType === "deleteContentBackward" && d === prevDigits && before > 0) {
      d = d.slice(0, before - 1) + d.slice(before);
      before -= 1;
    }
    prevDigits = d;
    var formatted = d.length ? formatPhone(d) : "+7 (";
    f.phone.value = formatted;
    var pos = caret >= v.length ? formatted.length : caretAfterDigits(formatted, before);
    try { f.phone.setSelectionRange(pos, pos); } catch (err) { /* поле без фокуса */ }
    if (tried) validateField("phone");
  });

  // Для кого: показываем возраст для ребёнка
  function selectedFor() { var r = form.querySelector('input[name="for"]:checked'); return r ? r.value : ""; }
  function selectedLevel() { var r = form.querySelector('input[name="level"]:checked'); return r ? r.value : null; }
  $all('input[name="for"]', form).forEach(function (r) {
    r.addEventListener("change", function () {
      var child = selectedFor() === "child";
      ageWrap.classList.toggle("is-hidden", !child);
      f.age.disabled = !child;
      f.age.required = child;
      if (!child) { f.age.value = ""; setError("age", ""); }
      if (tried) validateField("for");
    });
  });

  // Ошибки у полей
  var targets = {
    name: { input: function () { return f.name; }, box: "#e-name" },
    phone: { input: function () { return f.phone; }, box: "#e-phone" },
    "for": { input: function () { return form.querySelector('input[name="for"]'); }, box: "#e-for", group: forGroup },
    age: { input: function () { return f.age; }, box: "#e-age" },
    consent: { input: function () { return f.consent; }, box: "#e-consent" }
  };
  function setError(key, msg) {
    var t = targets[key];
    $(t.box).textContent = msg ? typo(msg) : "";
    if (t.group) {
      t.group.classList.toggle("is-invalid", !!msg);
      $all("input", t.group).forEach(function (i) { if (msg) i.setAttribute("aria-invalid", "true"); else i.removeAttribute("aria-invalid"); });
    } else {
      var input = t.input();
      if (msg) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
    }
  }
  var MSG = {
    nameEmpty: "Напишите, как к вам обращаться.",
    nameBad: "Проверьте имя: оно должно быть написано буквами.",
    phoneEmpty: "Укажите телефон — администратор позвонит, чтобы подобрать время.",
    phoneShort: "Номер неполный: нужно 10 цифр после +7.",
    phoneBad: "Проверьте номер телефона: нужно 10 цифр после +7.",
    forEmpty: "Выберите, для кого занятие: для взрослого или для ребёнка.",
    ageEmpty: "Выберите возраст ребёнка.",
    ageBad: "Возраст ребёнка — от 4 до 17 лет.",
    consent: "Чтобы отправить заявку, нужно согласие на обработку персональных данных.",
    tooMany: "Слишком много заявок с этого устройства. Попробуйте через час или позвоните " + phoneText + ".",
    network: "Проверьте подключение к интернету.",
    timeout: "Сервер не ответил. Попробуйте ещё раз или позвоните " + phoneText + ".",
    unknown: "Не получилось отправить заявку. Попробуйте ещё раз или позвоните " + phoneText + "."
  };
  function validateField(key) {
    var msg = "";
    if (key === "name") {
      var n = f.name.value.trim();
      if (!n) msg = MSG.nameEmpty;
      else if (n.length < 2 || !/[A-Za-zА-Яа-яЁё]/.test(n)) msg = MSG.nameBad;
    } else if (key === "phone") {
      var d = phoneDigits(f.phone.value);
      if (!d) msg = MSG.phoneEmpty;
      else if (d.length < 10) msg = MSG.phoneShort;
    } else if (key === "for") {
      if (!selectedFor()) msg = MSG.forEmpty;
    } else if (key === "age") {
      if (selectedFor() === "child" && !f.age.value) msg = MSG.ageEmpty;
    } else if (key === "consent") {
      if (!f.consent.checked) msg = MSG.consent;
    }
    setError(key, msg);
    return !msg;
  }
  var order = ["name", "phone", "for", "age", "consent"];
  function validateAll() {
    var firstBad = null;
    order.forEach(function (k) { if (!validateField(k) && !firstBad) firstBad = k; });
    return firstBad;
  }
  f.name.addEventListener("input", function () { if (tried) validateField("name"); });
  f.name.addEventListener("blur", function () { if (tried) validateField("name"); });
  f.age.addEventListener("change", function () { if (tried) validateField("age"); });
  f.consent.addEventListener("change", function () { if (tried) validateField("consent"); });

  function focusField(key) {
    var el = key === "for" ? form.querySelector('input[name="for"]') : targets[key].input();
    if (el) el.focus({ preventScroll: true });
    var box = key === "for" ? forGroup : el;
    if (box) box.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  }

  function setSending(on) {
    sending = on;
    form.classList.toggle("is-sending", on);
    f.submit.classList.toggle("is-sending", on);
    f.submit.setAttribute("aria-disabled", on ? "true" : "false");
    form.setAttribute("aria-busy", on ? "true" : "false");
    submitText.textContent = on ? "Отправка" : submitLabel;
  }
  function showAlert(msg) {
    alertBox.textContent = "";
    if (msg) setTimeout(function () { alertBox.textContent = typo(msg); }, 30);
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (sending) return;
    tried = true;
    showAlert("");
    var bad = validateAll();
    if (bad) { focusField(bad); return; }

    var child = selectedFor() === "child";
    var body = {
      p_name: f.name.value.trim(),
      p_phone: "+7" + phoneDigits(f.phone.value),
      p_for: child ? "child" : "adult",
      p_child_age: child ? parseInt(f.age.value, 10) : null,
      p_level: selectedLevel(),
      p_base: f.base.value || null,
      p_preferred: f.time.value.trim() || null,
      p_comment: f.comment.value.trim() || null,
      p_consent: true
    };

    setSending(true);
    var ctrl = "AbortController" in window ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 20000);

    fetch(CFG.trialApi.url, {
      method: "POST",
      headers: { "apikey": CFG.trialApi.key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (err) { data = null; }
        return { ok: res.ok, status: res.status, data: data };
      });
    }).then(function (r) {
      clearTimeout(timer);
      setSending(false);
      if (r.ok) {
        form.hidden = true;
        success.hidden = false;
        success.focus();
        return;
      }
      var m = (r.data && (r.data.message || r.data.hint || r.data.code)) || "";
      if (/too_many_requests/.test(m) || r.status === 429) showAlert(MSG.tooMany);
      else if (/invalid_name/.test(m)) { setError("name", MSG.nameBad); focusField("name"); }
      else if (/invalid_phone/.test(m)) { setError("phone", MSG.phoneBad); focusField("phone"); }
      else if (/invalid_age/.test(m)) { setError("age", MSG.ageBad); focusField(child ? "age" : "for"); }
      else if (/consent_required/.test(m)) { setError("consent", MSG.consent); focusField("consent"); }
      else showAlert(MSG.unknown);
    }).catch(function (err) {
      clearTimeout(timer);
      setSending(false);
      showAlert(err && err.name === "AbortError" && navigator.onLine !== false ? MSG.timeout : MSG.network);
    });
  });
})();
