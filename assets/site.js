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
    return String(s).replace(/Tennis ID/g, "Tennis" + NBSP + "ID").replace(/(^|[\s(«])([А-Яа-яЁёA-Za-z]{1,2}|для|без|над|под|при|про|ул\.)\s/g, "$1$2" + NBSP)
      .replace(/(^|[\s(«])([А-Яа-яЁёA-Za-z]{1,2})\s/g, "$1$2" + NBSP)
      .replace(/\s—/g, NBSP + "—");
  }
  function get(obj, path) {
    return path.split(".").reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj);
  }

  // ---------- Выпадающий список в стиле сайта ----------
  // Надстройка над настоящим <select>: он остаётся в форме скрытым и хранит значение, так что заявка уходит
  // с теми же значениями. Шаблон ARIA «combobox только для выбора»: стрелки, Home/End, PageUp/PageDown,
  // Enter и пробел выбирают, Esc закрывает без выбора, Tab выбирает и уходит дальше, буквы ищут пункт.
  // Пункт списка может нести вторую строку (data-sub у <option>). <select data-placeholder>: первый пункт — подсказка.
  var CHECK_SVG = '<svg class="lb__check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  var CHEV_SVG = '<svg class="lb__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  // Где курсор был при прошлом событии мыши (обновляется после обработчиков списков: всплытие до document — последнее)
  var pointerAt = { x: -1, y: -1 };
  document.addEventListener("pointermove", function (e) { pointerAt.x = e.clientX; pointerAt.y = e.clientY; }, { passive: true });
  function listbox(select) {
    var id = select.id;
    var label = document.querySelector('label[for="' + id + '"]');
    var hasPlaceholder = select.hasAttribute("data-placeholder");
    var wrap = document.createElement("div");
    var box = document.createElement("div");
    var shown = document.createElement("span");
    var list = document.createElement("ul");
    var opts = [];
    var active = -1;
    var typed = "", typedTimer = 0;

    wrap.className = "lb";
    box.className = "input lb__box";
    box.id = id + "-box";
    box.setAttribute("role", "combobox");
    box.setAttribute("aria-haspopup", "listbox");
    box.setAttribute("aria-expanded", "false");
    box.setAttribute("aria-controls", id + "-list");
    if (select.getAttribute("aria-describedby")) box.setAttribute("aria-describedby", select.getAttribute("aria-describedby"));
    shown.className = "lb__value";
    box.appendChild(shown);
    box.insertAdjacentHTML("beforeend", CHEV_SVG);
    list.className = "lb__list";
    list.id = id + "-list";
    list.tabIndex = -1;
    list.setAttribute("role", "listbox");
    if (label) {
      label.id = id + "-label";
      label.removeAttribute("for");
      box.setAttribute("aria-labelledby", label.id);
      list.setAttribute("aria-labelledby", label.id);
      label.addEventListener("click", function () { if (!select.disabled) box.focus(); });
    }
    Array.prototype.forEach.call(select.options, function (o, i) {
      if (hasPlaceholder && i === 0) return;
      var li = document.createElement("li");
      var sub = o.getAttribute("data-sub");
      li.id = id + "-opt-" + i;
      li.className = "lb__opt";
      li.setAttribute("role", "option");
      li.innerHTML = '<span class="lb__name">' + escapeHtml(o.textContent) + "</span>" + (sub ? ' <span class="lb__sub">' + escapeHtml(sub) + "</span>" : "") + CHECK_SVG;
      li._value = o.value;
      opts.push(li);
      list.appendChild(li);
    });
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    wrap.appendChild(box);
    wrap.appendChild(list);
    select.className = "lb__native";
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");
    select.inert = true;

    function isOpen() { return wrap.classList.contains("is-open"); }
    function selectedIndex() {
      for (var i = 0; i < opts.length; i++) if (opts[i]._value === select.value) return i;
      return -1;
    }
    function sync() {
      var i = selectedIndex();
      opts.forEach(function (li, k) { li.setAttribute("aria-selected", k === i ? "true" : "false"); });
      var o = select.options[select.selectedIndex];
      var empty = !o || (hasPlaceholder && select.selectedIndex === 0);
      box.classList.toggle("is-placeholder", empty);
      // В поле — только название: адрес целиком виден в списке, а в узком поле он обрезался бы
      shown.textContent = o ? o.textContent : "";
      box.tabIndex = select.disabled ? -1 : 0;
      if (select.disabled) { box.setAttribute("aria-disabled", "true"); close(); } else box.removeAttribute("aria-disabled");
      if (select.required) box.setAttribute("aria-required", "true"); else box.removeAttribute("aria-required");
    }
    function setActive(i, scroll) {
      if (i < 0 || i >= opts.length) return;
      if (opts[active]) opts[active].classList.remove("is-active");
      active = i;
      opts[i].classList.add("is-active");
      box.setAttribute("aria-activedescendant", opts[i].id);
      if (scroll) {
        var li = opts[i], top = li.offsetTop - 6, bottom = li.offsetTop + li.offsetHeight + 6;
        if (top < list.scrollTop) list.scrollTop = top;
        else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
      }
    }
    // Список открывается вниз, а вверх — только если снизу совсем тесно; высота — сколько помещается на экране
    function place() {
      var r = box.getBoundingClientRect();
      var below = window.innerHeight - r.bottom - 16;
      var above = r.top - (nav ? nav.offsetHeight : 0) - 16;
      list.style.maxHeight = "";
      var need = Math.min(list.scrollHeight, 340);
      var up = below < Math.min(need, 220) && above > below;
      wrap.classList.toggle("lb--up", up);
      list.style.maxHeight = Math.max(150, Math.min(340, up ? above : below)) + "px";
    }
    function open(at) {
      if (select.disabled || isOpen()) return;
      place();
      wrap.classList.add("is-open");
      box.setAttribute("aria-expanded", "true");
      var i = selectedIndex();
      setActive(at != null ? at : (i < 0 ? 0 : i), true);
      document.addEventListener("pointerdown", onOutside, true);
    }
    function close() {
      if (!isOpen()) return;
      wrap.classList.remove("is-open");
      box.setAttribute("aria-expanded", "false");
      box.removeAttribute("aria-activedescendant");
      document.removeEventListener("pointerdown", onOutside, true);
    }
    function choose(i) {
      if (!opts[i] || opts[i]._value === select.value) return;
      select.value = opts[i]._value;
      sync();
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    function onOutside(e) { if (!wrap.contains(e.target)) close(); }
    function find(ch) {
      clearTimeout(typedTimer);
      typedTimer = setTimeout(function () { typed = ""; }, 600);
      typed += ch.toLowerCase();
      // Одна и та же буква подряд листает пункты на неё, иначе ищем по набранному началу
      var same = typed.split("").every(function (c) { return c === typed[0]; });
      var q = same ? typed[0] : typed;
      var start = same ? active + 1 : active;
      for (var k = 0; k < opts.length; k++) {
        var i = (start + k) % opts.length;
        if (opts[i].querySelector(".lb__name").textContent.toLowerCase().indexOf(q) === 0) return i;
      }
      return -1;
    }

    box.addEventListener("click", function () { if (isOpen()) close(); else open(); });
    box.addEventListener("keydown", function (e) {
      if (select.disabled) return;
      var k = e.key;
      var printable = k.length === 1 && k !== " " && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (!isOpen()) {
        if (k === "ArrowDown" || k === "ArrowUp" || k === "Enter" || k === " ") { e.preventDefault(); open(); }
        else if (k === "Home") { e.preventDefault(); open(0); }
        else if (k === "End") { e.preventDefault(); open(opts.length - 1); }
        else if (printable) { var j = find(k); open(j < 0 ? null : j); }
        return;
      }
      switch (k) {
        case "ArrowDown": e.preventDefault(); if (e.altKey) { choose(active); close(); } else setActive(Math.min(opts.length - 1, active + 1), true); break;
        case "ArrowUp": e.preventDefault(); if (e.altKey) { choose(active); close(); } else setActive(Math.max(0, active - 1), true); break;
        case "Home": e.preventDefault(); setActive(0, true); break;
        case "End": e.preventDefault(); setActive(opts.length - 1, true); break;
        case "PageDown": e.preventDefault(); setActive(Math.min(opts.length - 1, active + 10), true); break;
        case "PageUp": e.preventDefault(); setActive(Math.max(0, active - 10), true); break;
        case " ":
          if (typed) { e.preventDefault(); var s = find(" "); if (s >= 0) setActive(s, true); break; }
          e.preventDefault(); choose(active); close(); break;
        case "Enter": e.preventDefault(); choose(active); close(); break;
        case "Escape": e.preventDefault(); e.stopPropagation(); close(); break;
        case "Tab": choose(active); close(); break;
        default: if (printable) { var t = find(k); if (t >= 0) setActive(t, true); }
      }
    });
    // Только настоящее движение мыши: Safari шлёт pointermove и когда список прокручивается под неподвижным курсором
    // (стрелки, Home/End) — и пункт под курсором перебивал выбранный с клавиатуры
    list.addEventListener("pointermove", function (e) {
      if (e.clientX === pointerAt.x && e.clientY === pointerAt.y) return;
      var li = e.target.closest(".lb__opt");
      if (li && e.pointerType === "mouse") setActive(opts.indexOf(li), false);
    });
    list.addEventListener("click", function (e) {
      var li = e.target.closest(".lb__opt");
      if (!li) return;
      choose(opts.indexOf(li));
      close();
      box.focus({ preventScroll: true });
    });
    // Фокус ушёл из списка (Tab, касание другого поля) — закрываем без выбора
    wrap.addEventListener("focusout", function (e) { if (!e.relatedTarget || !wrap.contains(e.relatedTarget)) setTimeout(function () { if (!wrap.contains(document.activeElement)) close(); }, 0); });
    window.addEventListener("resize", function () { if (isOpen()) place(); });
    select.addEventListener("change", sync);

    sync();
    return { el: box, sync: sync };
  }

  // ---------- Шапка и меню ----------
  var nav = $("#nav");
  // Плавная прокрутка включается после загрузки: переход по ссылке вида /#prices с другой страницы — сразу на месте
  function ready() { requestAnimationFrame(function () { document.documentElement.classList.add("is-ready"); }); }
  if (document.readyState === "complete") ready(); else window.addEventListener("load", ready);
  var menuBtn = $(".menu-btn");
  var menu = $("#menu");
  function onScrollNav() { if (nav) nav.classList.toggle("is-scrolled", window.scrollY > 24); }
  // Первая проверка — в следующем кадре: чтение scrollY сразу после правок DOM заставило бы браузер пересчитать раскладку
  requestAnimationFrame(onScrollNav);
  window.addEventListener("scroll", onScrollNav, { passive: true });

  // Меню: шапка сразу непрозрачная, панель разворачивается шторкой (CSS), остальная страница на это время inert.
  // При закрытии панель скрывается только после анимации, а шапка остаётся тёмной до её конца.
  var menuOpen = false;
  var menuTimer = 0;
  var outside = $all("body > *:not(header):not(script)");
  function setMenuState(open) {
    menuOpen = open;
    menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    menuBtn.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
    document.documentElement.classList.toggle("menu-open", open);
    outside.forEach(function (el) { el.inert = open; });
  }
  function openMenu() {
    clearTimeout(menuTimer);
    nav.classList.add("is-open");
    menu.hidden = false;
    menu.scrollTop = 0;
    void menu.offsetHeight; // кадр с закрытой шторкой, чтобы переход сработал
    menu.classList.add("is-open");
    setMenuState(true);
    var first = menu.querySelector("a");
    if (first) first.focus({ preventScroll: true });
  }
  function closeMenu(focusBtn) {
    if (!menu || !menuOpen) return;
    setMenuState(false);
    menu.classList.remove("is-open");
    clearTimeout(menuTimer);
    menuTimer = setTimeout(function () { menu.hidden = true; nav.classList.remove("is-open"); }, reduceMotion ? 0 : 280);
    if (focusBtn) menuBtn.focus();
  }
  if (menuBtn && menu) {
    $all(".menu__links a, .menu__foot > *", menu).forEach(function (el, i) { el.style.setProperty("--i", i); });
    menuBtn.addEventListener("click", function () { if (menuOpen) closeMenu(false); else openMenu(); });
    nav.addEventListener("click", function (e) { if (e.target.closest("a")) closeMenu(false); });
    document.addEventListener("keydown", function (e) {
      if (!menuOpen) return;
      if (e.key === "Escape") { closeMenu(true); return; }
      // Фокус не уходит за пределы шапки с открытым меню. Tab ведём сами по всем ссылкам и кнопкам: Safari
      // по умолчанию пропускает ссылки, и без этого фокус с первой ссылки меню уходил из страницы.
      if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var items = $all("a, button", nav).filter(function (el) { return el.getClientRects().length && getComputedStyle(el).visibility !== "hidden" && !el.closest("[hidden]"); });
        if (!items.length) return;
        e.preventDefault();
        var i = items.indexOf(document.activeElement);
        var next = i < 0 ? (e.shiftKey ? items.length - 1 : 0) : (i + (e.shiftKey ? -1 : 1) + items.length) % items.length;
        items[next].focus();
      }
    });
    // Меню есть только на узких экранах: если окно расширили — закрываем
    window.matchMedia("(min-width: 1001px)").addEventListener("change", function (m) { if (m.matches) closeMenu(false); });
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
        '<a href="' + url + '" target="_blank" rel="noopener" aria-label="' + escapeHtml("Яндекс Карты: площадка " + b.title + ", откроется в новой вкладке") + '">Яндекс' + NBSP + "Карты" + extSvg + "</a>" +
        "</article>";
    }).join("");
  }

  // ---------- Тренеры: лента на касании ----------
  // На телефоне и планшете тренеры листаются пальцем. С клавиатуры (iPad с клавиатурой) ленту тоже надо прокрутить:
  // пока она шире экрана, она получает фокус и стрелки её листают; на компьютере, где все четверо видны, — нет.
  var coaches = $(".coaches");
  if (coaches) {
    var coachesFocus = function () {
      if (coaches.scrollWidth > coaches.clientWidth + 1) {
        coaches.setAttribute("tabindex", "0");
        coaches.setAttribute("role", "region");
        coaches.setAttribute("aria-label", "Тренеры, листается");
      } else {
        coaches.removeAttribute("tabindex");
        coaches.removeAttribute("role");
        coaches.removeAttribute("aria-label");
      }
    };
    coachesFocus();
    window.addEventListener("resize", coachesFocus);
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
  // Первый экран появляется анимацией CSS (.hero .reveal), без наблюдателя
  observeReveal($all(".reveal, .fade, .line-reveal, .img-reveal").filter(function (el) { return !el.closest(".hero"); }));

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
    var show = function (row) {
      var key = row.getAttribute("data-screen");
      rows.forEach(function (r) { var on = r === row; r.classList.toggle("is-active", on); r.setAttribute("aria-pressed", on ? "true" : "false"); });
      screens.forEach(function (img) { img.classList.toggle("is-active", img.getAttribute("data-key") === key); });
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
    // Не чаще раза за кадр: мышь шлёт события чаще, чем экран обновляется
    $all(".prog-row").forEach(function (row) {
      var x = 0, y = 0, queued = false;
      row.addEventListener("mousemove", function (e) {
        x = e.clientX; y = e.clientY;
        if (queued) return;
        queued = true;
        requestAnimationFrame(function () {
          queued = false;
          var r = row.getBoundingClientRect();
          row.style.setProperty("--mx", (x - r.left + 130) + "px");
          row.style.setProperty("--my", (y - r.top) + "px");
        });
      });
    });
  }

  // ---------- Бесконечные анимации (бегущая строка, парящие карточки) — только пока они на экране ----------
  if ("IntersectionObserver" in window) {
    var loopIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { en.target.classList.toggle("is-paused", !en.isIntersecting); });
    });
    $all(".marquee, .float-y").forEach(function (el) { el.classList.add("is-paused"); loopIO.observe(el); });
  }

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

  // На узких экранах форма стоит под заголовком и шагами раздела: ссылки на «#trial» и адрес /#trial
  // ведут прямо к форме (её верх — под шапкой), иначе на экране оказывается только начало раздела.
  var trialNarrow = window.matchMedia("(max-width: 1000px)");
  function trialTop() {
    // Место в раскладке без учёта transform: форма в этот момент может ещё «подниматься» анимацией появления
    var el = form.hidden ? success : form, y = 0;
    for (var n = el; n; n = n.offsetParent) y += n.offsetTop;
    return Math.max(0, y - (nav ? nav.offsetHeight : 0) - 16);
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest('a[href="#trial"]');
    if (!a || !trialNarrow.matches || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    // Сначала запись в истории (с текущей позицией — «Назад» вернёт сюда), потом прокрутка
    if (location.hash !== "#trial") history.pushState(null, "", "#trial");
    window.scrollTo({ top: trialTop(), behavior: reduceMotion ? "auto" : "smooth" });
  });
  // Открыли /#trial: ставим форму на место сразу и ещё раз после загрузки картинок и шрифтов — если человек сам не листал
  var touched = false;
  ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (ev) { window.addEventListener(ev, function () { touched = true; }, { once: true, passive: true }); });
  function landOnTrial() {
    if (touched || location.hash !== "#trial" || !trialNarrow.matches) return;
    window.scrollTo({ top: trialTop(), behavior: "instant" });
  }
  landOnTrial();
  if (document.readyState !== "complete") window.addEventListener("load", function () { landOnTrial(); requestAnimationFrame(landOnTrial); });
  // Safari при первом заходе (без кеша) сам ещё раз прокручивает к якорю уже после load — к заголовку раздела,
  // а не к форме. Полторы секунды возвращаем форму на место после такой прокрутки, пока человек сам не листал.
  if (location.hash === "#trial") {
    var reland = function () { if (!touched) requestAnimationFrame(landOnTrial); };
    window.addEventListener("scroll", reland, { passive: true });
    window.addEventListener("load", function () { setTimeout(function () { window.removeEventListener("scroll", reland); }, 1500); });
  }

  // Возраст 4–17 и список площадок. Значения те же, что уходят в заявку: «4»…«17» и «Название — адрес».
  for (var a = 4; a <= 17; a++) {
    var o = document.createElement("option");
    o.value = String(a);
    o.textContent = a + NBSP + plural(a, "год", "года", "лет");
    f.age.appendChild(o);
  }
  bases.forEach(function (b) {
    var o = document.createElement("option");
    o.value = b.title + " — " + b.address;
    o.textContent = b.title;
    o.setAttribute("data-sub", typo(b.address));
    f.base.appendChild(o);
  });
  var ageBox = listbox(f.age);
  listbox(f.base);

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
  // Без проверки на blur: ввод и так проверяет поле на каждом символе, а blur стёр бы ошибку от сервера
  // («invalid_phone») при нажатии «Отправить» — строка ошибки исчезала, кнопка подпрыгивала, и нажатие терялось.
  f.phone.addEventListener("blur", function () {
    if (!phoneDigits(f.phone.value)) f.phone.value = "";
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
    } else if (e.inputType === "deleteContentForward" && d === prevDigits && before < d.length) {
      // Delete перед скобкой или дефисом — стираем цифру после них
      d = d.slice(0, before) + d.slice(before + 1);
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
      ageBox.sync();
      if (tried) validateField("for");
    });
  });

  // Ошибки у полей
  var targets = {
    name: { input: function () { return f.name; }, box: "#e-name" },
    phone: { input: function () { return f.phone; }, box: "#e-phone" },
    "for": { input: function () { return form.querySelector('input[name="for"]'); }, box: "#e-for", group: forGroup },
    age: { input: function () { return ageBox.el; }, box: "#e-age" },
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
        // Форма выше карточки «Заявка принята»: без прокрутки кнопка, на которую только что нажали, исчезла бы,
        // а на экране осталась бы пустота под карточкой. Сразу ставим карточку в центр экрана, без плавного проезда.
        form.hidden = true;
        success.hidden = false;
        success.scrollIntoView({ block: "center", behavior: "instant" });
        success.focus({ preventScroll: true });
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


// Заставка, как холодный запуск приложения: уходит, когда страница загрузилась (не дольше 3 с) и полоса света
// прошла по мячу до конца. Пока она видна, первый экран стоит; он поднимается, пока заставка гаснет.
(function () {
  var splash = document.getElementById("splash");
  var root = document.documentElement;
  if (!splash) return;
  if (!root.classList.contains("splash-on")) { splash.remove(); return; }
  var released = false;
  function release() {
    if (released) return;
    released = true;
    var runs = splash.getAnimations ? splash.getAnimations({ subtree: true }).filter(function (a) { return a.animationName === "splash-sweep"; }) : [];
    Promise.all(runs.map(function (a) { return a.finished.catch(function () {}); })).then(function () {
      splash.classList.add("is-leaving");
      root.classList.remove("splash-on");
      setTimeout(function () { splash.remove(); }, 1000);
    });
  }
  if (document.readyState === "complete") release();
  else window.addEventListener("load", release);
  setTimeout(release, 3000);
})();
