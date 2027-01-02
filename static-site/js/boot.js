(async function () {
  var pageEl = document.getElementById("page");
  var params = new URLSearchParams(location.search);
  var pageId = params.get("id") || document.body.getAttribute("data-page") || "home";
  try {
    var site = await loadSite();
    window.SITE = site;
    var page = (site.pages || []).find(function (p) { return p.id === pageId; });
    if (!page) {
      document.title = "Page not found · " + (site.name || "Aiden Luo");
      pageEl.innerHTML = '<p class="pf-text">This page is not on the site.</p>';
      initSiteChrome();
      return;
    }
    document.body.setAttribute("data-page", page.id);
    document.title = page.title || site.name || "Aiden Luo";
    if (page.description) {
      var meta = document.querySelector('meta[name="description"]');
      if (!meta) {
        meta = document.createElement("meta");
        meta.setAttribute("name", "description");
        document.head.appendChild(meta);
      }
      meta.setAttribute("content", page.description);
    }
    pageEl.innerHTML = renderPage(page, site);
    initSiteChrome();
    initPageWidgets(document);
    if (pageEl.querySelector("[data-apple-game]")) {
      try {
        await import("./apple-game.js?v=ag2");
        initAppleGame(document);
      } catch (gameErr) {
        console.error(gameErr);
      }
    }
    if (pageEl.querySelector("[data-cad]")) {
      try {
        var cad = await import("./cad-viewer.js");
        cad.initCad(document);
      } catch (cadErr) {
        console.error(cadErr);
      }
    }
  } catch (err) {
    pageEl.innerHTML = '<p class="pf-text">Could not load this page.</p>';
    console.error(err);
  }
})();
