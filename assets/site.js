// Tennis ID — немного интерактива: появление блоков, переключение скриншотов, «скоро в App Store».
(function () {
  document.documentElement.classList.remove("no-js");

  // Появление при прокрутке
  var items = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    items.forEach(function (el) { io.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add("is-in"); });
  }

  // Витрины: карточка возможности переключает экран в телефоне
  document.querySelectorAll("[data-showcase]").forEach(function (root) {
    var buttons = root.querySelectorAll("[data-screen]");
    var screens = root.querySelectorAll(".screens img");
    buttons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var key = btn.getAttribute("data-screen");
        buttons.forEach(function (b) {
          var on = b === btn;
          b.classList.toggle("is-active", on);
          b.setAttribute("aria-pressed", on ? "true" : "false");
        });
        screens.forEach(function (img) {
          img.classList.toggle("is-active", img.getAttribute("data-key") === key);
        });
        // На телефоне экран стоит над списком — показываем его, если он ушёл из виду
        var stage = root.querySelector(".showcase__stage");
        var r = stage.getBoundingClientRect();
        if (window.innerWidth < 980 && (r.bottom < 80 || r.top > window.innerHeight - 120)) {
          stage.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
    });
  });

  // Лента скриншотов: стрелки
  document.querySelectorAll("[data-strip]").forEach(function (root) {
    var strip = root.querySelector(".strip");
    root.querySelectorAll("[data-dir]").forEach(function (b) {
      b.addEventListener("click", function () {
        var dir = Number(b.getAttribute("data-dir"));
        strip.scrollBy({ left: dir * Math.min(strip.clientWidth * 0.8, 520), behavior: "smooth" });
      });
    });
  });

  // Кнопка App Store пока ведёт в никуда — показываем подсказку
  var toast;
  document.querySelectorAll("[data-soon]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      if (!toast) {
        toast = document.createElement("div");
        toast.className = "toast";
        toast.setAttribute("role", "status");
        toast.textContent = "Скоро в App Store — следите за новостями клуба";
        document.body.appendChild(toast);
      }
      toast.classList.add("is-on");
      clearTimeout(toast._t);
      toast._t = setTimeout(function () { toast.classList.remove("is-on"); }, 2600);
    });
  });
})();
