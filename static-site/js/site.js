(function () {
  var sun = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/></svg>';
  var moon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z"/></svg>';
  var menuIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
  var closeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function pages() {
    return ((window.SITE && window.SITE.pages) || []).filter(function (p) { return p.nav !== false; });
  }

  function navLinks(current) {
    return pages().map(function (p) {
      var cur = p.id === current ? ' aria-current="page"' : "";
      return '<a href="' + p.href + '"' + cur + ">" + p.label + "</a>";
    }).join("");
  }

  window.initSiteChrome = function (opts) {
    opts = opts || {};
    var root = document.getElementById("site");
    if (!root) return;
    var current = document.body.getAttribute("data-page") || "home";
    var pick = null;
    try { pick = localStorage.getItem("pf-mode"); } catch (e) {}

    function mode() {
      if (pick === "dark" || pick === "light") return pick;
      return "light";
    }

    function applyMode() {
      var m = mode();
      root.setAttribute("data-mode", m);
      document.body.style.background = getComputedStyle(root).backgroundColor;
      var btn = document.querySelector(".pf-mode");
      if (btn) btn.setAttribute("aria-label", m === "dark" ? "Switch to light colors" : "Switch to dark colors");
    }

    var oldHead = root.querySelector(".pf-head");
    var oldFoot = root.querySelector(".pf-foot");
    if (oldHead) oldHead.remove();
    if (oldFoot) oldFoot.remove();

    var brand = (window.SITE && window.SITE.name) || "Aiden Luo";
    var header = document.createElement("header");
    header.className = "pf-head has-menu";
    header.innerHTML =
      '<div class="pf-wrap pf-head-in">' +
        '<div class="pf-head-l">' +
          '<button class="pf-menu-btn" type="button" aria-label="Open the menu" aria-expanded="false">' + menuIcon + "</button>" +
          '<a class="pf-brand" href="index.html">' + brand + "</a>" +
        "</div>" +
        '<nav class="pf-nav">' + navLinks(current) +
          '<button class="pf-mode" type="button" aria-label="Switch between light and dark colors"></button>' +
        "</nav>" +
      "</div>" +
      '<div class="pf-scrim" hidden></div>' +
      '<aside class="pf-drawer" hidden>' +
        '<div class="pf-drawer-h"><span>' + brand + '</span><button class="pf-menu-x" type="button" aria-label="Close the menu">' + closeIcon + "</button></div>" +
        '<nav class="pf-dl">' + navLinks(current) + "</nav>" +
      "</aside>";

    var footer = document.createElement("footer");
    footer.className = "pf-foot";
    footer.innerHTML = '<div class="pf-wrap pf-foot-in"><span>' + ((window.SITE && window.SITE.footerLeft) || "") + "</span><span>" + ((window.SITE && window.SITE.footerRight) || "") + "</span></div>";

    root.insertBefore(header, root.firstChild);
    root.appendChild(footer);

    function setMenu(open) {
      header.classList.toggle("open", open);
      var btn = header.querySelector(".pf-menu-btn");
      var scrim = header.querySelector(".pf-scrim");
      var drawer = header.querySelector(".pf-drawer");
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      scrim.hidden = !open;
      drawer.hidden = !open;
    }

    header.querySelector(".pf-menu-btn").addEventListener("click", function () { setMenu(true); });
    header.querySelector(".pf-menu-x").addEventListener("click", function () { setMenu(false); });
    header.querySelector(".pf-scrim").addEventListener("click", function () { setMenu(false); });

    function paintModeBtn() {
      header.querySelector(".pf-mode").innerHTML = mode() === "dark" ? sun : moon;
    }

    header.querySelector(".pf-mode").addEventListener("click", function () {
      pick = mode() === "dark" ? "light" : "dark";
      try { localStorage.setItem("pf-mode", pick); } catch (e) {}
      applyMode();
      paintModeBtn();
    });

    applyMode();
    paintModeBtn();

    if (opts.builder) {
      header.querySelectorAll("a").forEach(function (a) {
        a.addEventListener("click", function (e) { e.preventDefault(); });
      });
    }
  };

  window.initPageWidgets = function (scope, opts) {
    scope = scope || document;
    opts = opts || {};

    scope.querySelectorAll("[data-carousel]").forEach(function (car) {
      if (car.dataset.bound) return;
      car.dataset.bound = "1";
      var track = car.querySelector(".pf-track");
      var slides = Array.prototype.slice.call(car.querySelectorAll(".pf-slide"));
      var count = car.querySelector(".pf-car-count");
      var i = 0;
      function show(n) {
        i = (n + slides.length) % slides.length;
        track.scrollTo({ left: slides[i].offsetLeft, behavior: "smooth" });
        if (count) count.textContent = (i + 1) + "/" + slides.length;
      }
      var prev = car.querySelector("[data-prev]");
      var next = car.querySelector("[data-next]");
      if (prev) prev.addEventListener("click", function (e) { e.stopPropagation(); show(i - 1); });
      if (next) next.addEventListener("click", function (e) { e.stopPropagation(); show(i + 1); });
      track.addEventListener("scroll", function () {
        var mid = track.scrollLeft + track.clientWidth / 2;
        slides.forEach(function (s, idx) {
          if (s.offsetLeft <= mid && mid < s.offsetLeft + s.offsetWidth) i = idx;
        });
        if (count) count.textContent = (i + 1) + "/" + slides.length;
      });
    });

    if (opts.builder) return;

    var gallery = Array.prototype.slice.call(scope.querySelectorAll("[data-zoom]"));
    function openLb(start) {
      var idx = start;
      var lb = document.createElement("div");
      lb.className = "pf-lb pf-iv";
      lb.innerHTML =
        '<div class="pf-lb-cnt"></div>' +
        '<button class="pf-lb-x" type="button" aria-label="Close">×</button>' +
        '<button class="pf-lb-p" type="button" aria-label="Previous image">‹</button>' +
        '<button class="pf-lb-n" type="button" aria-label="Next image">›</button>' +
        '<div class="pf-iv-stage"><img alt=""></div>' +
        '<div class="pf-iv-cap"></div>';
      document.body.appendChild(lb);
      var img = lb.querySelector("img");
      var cap = lb.querySelector(".pf-iv-cap");
      var cnt = lb.querySelector(".pf-lb-cnt");
      function paint() {
        var el = gallery[idx];
        img.src = el.getAttribute("data-zoom") || el.currentSrc || el.src;
        img.alt = el.alt || "";
        cap.textContent = el.getAttribute("data-cap") || el.alt || "";
        cnt.textContent = (idx + 1) + " / " + gallery.length;
      }
      function close() { lb.remove(); document.removeEventListener("keydown", onKey); }
      function onKey(e) {
        if (e.key === "Escape") close();
        if (e.key === "ArrowLeft") { idx = (idx - 1 + gallery.length) % gallery.length; paint(); }
        if (e.key === "ArrowRight") { idx = (idx + 1) % gallery.length; paint(); }
      }
      lb.querySelector(".pf-lb-x").addEventListener("click", close);
      lb.querySelector(".pf-lb-p").addEventListener("click", function () { idx = (idx - 1 + gallery.length) % gallery.length; paint(); });
      lb.querySelector(".pf-lb-n").addEventListener("click", function () { idx = (idx + 1) % gallery.length; paint(); });
      lb.querySelector(".pf-iv-stage").addEventListener("click", close);
      document.addEventListener("keydown", onKey);
      paint();
    }
    gallery.forEach(function (el, idx) {
      el.addEventListener("click", function (e) {
        e.preventDefault();
        openLb(idx);
      });
    });
  };
})();
