(function () {
  window.SITE_DRAFT_KEY = "aiden-site-draft";

  function allowDraft() {
    if (window.BUILDER) return true;
    try {
      return new URLSearchParams(location.search).get("preview") === "1";
    } catch (e) {
      return false;
    }
  }

  window.loadSite = async function () {
    var res = await fetch("data/site.json", { cache: "no-store" });
    if (!res.ok) throw new Error("Could not load site data");
    var site = await res.json();
    if (!allowDraft()) return site;
    try {
      var raw = localStorage.getItem(window.SITE_DRAFT_KEY);
      if (raw) {
        var draft = JSON.parse(raw);
        if (draft && draft.pages && Number(draft.updatedAt || 0) >= Number(site.updatedAt || 0)) {
          site = draft;
        }
      }
    } catch (e) {}
    return site;
  };

  window.saveSiteDraft = function (site) {
    site.updatedAt = Date.now();
    try { localStorage.setItem(window.SITE_DRAFT_KEY, JSON.stringify(site)); } catch (e) {}
    return site;
  };
})();
