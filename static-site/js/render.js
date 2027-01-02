(function () {
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function uid() {
    return "b" + Math.random().toString(36).slice(2, 10);
  }

  window.newBlockId = uid;

  function wrap(block, html, extraClass) {
    if (!window.BUILDER) return html;
    var cls = "ed-b" + (extraClass ? " " + extraClass : "");
    return '<div class="' + cls + '" data-block="' + esc(block.id) + '" data-type="' + esc(block.type) + '">' +
      '<div class="ed-tools"><button type="button" data-move="-1" title="Move up">↑</button><button type="button" data-move="1" title="Move down">↓</button><button type="button" data-dup title="Duplicate">⧉</button><button type="button" data-del title="Delete">×</button></div>' +
      '<div class="ed-inner">' + html + "</div></div>";
  }

  function heading(block) {
    var level = Math.min(3, Math.max(1, Number(block.level) || 2));
    var html = "<h" + level + ' class="pf-h pf-h' + level + '">' + (block.html || "") + "</h" + level + ">";
    return wrap(block, html);
  }

  function text(block) {
    return wrap(block, '<div class="pf-text">' + (block.html || "") + "</div>");
  }

  function callout(block) {
    return wrap(block, '<div class="pf-callout">' + (block.html || "") + "</div>");
  }

  function image(block) {
    var contain = block.contain ? " pf-contain" : "";
    var html =
      '<figure class="pf-fig">' +
        '<div class="pf-frame media-frame has-img' + contain + '">' +
          '<img src="' + esc(block.src) + '" alt="' + esc(block.alt || "") + '" data-zoom="' + esc(block.src) + '" data-cap="' + esc(block.cap || block.alt || "") + '">' +
        "</div>" +
        (block.cap ? '<figcaption class="pf-cap">' + esc(block.cap) + "</figcaption>" : "") +
      "</figure>";
    return wrap(block, html);
  }

  function carousel(block) {
    var slides = (block.slides || []).map(function (s) {
      var contain = s.contain ? " pf-contain" : "";
      return '<div class="pf-slide"><div class="pf-slide-img' + contain + '"><img src="' + esc(s.src) + '" alt="' + esc(s.alt || "") + '" data-zoom="' + esc(s.src) + '" data-cap="' + esc(s.cap || s.alt || "") + '"></div>' +
        (s.cap ? '<div class="pf-slide-cap">' + esc(s.cap) + "</div>" : "") + "</div>";
    }).join("");
    var html =
      '<div class="pf-car media-frame" data-carousel>' +
        '<div class="pf-track">' + slides + "</div>" +
        '<div class="pf-car-nav">' +
          '<button class="pf-car-btn" type="button" data-prev aria-label="Previous image">‹</button>' +
          '<span class="pf-car-count">1/' + Math.max(1, (block.slides || []).length) + "</span>" +
          '<button class="pf-car-btn" type="button" data-next aria-label="Next image">›</button>' +
        "</div>" +
      "</div>";
    return wrap(block, html);
  }

  function cards(block) {
    var items = (block.items || []).map(function (c) {
      var contain = c.contain ? " pf-contain" : "";
      return '<a class="pf-card" href="' + esc(c.href || "#") + '">' +
        '<div class="pf-card-img' + contain + (c.src ? " has-img" : "") + '">' +
          (c.src ? '<img src="' + esc(c.src) + '" alt="' + esc(c.alt || c.title || "") + '">' : esc(c.title || "Project")) +
        "</div>" +
        '<div class="pf-card-b"><h3>' + esc(c.title || "") + "</h3><p>" + esc(c.text || "") + "</p></div>" +
      "</a>";
    }).join("");
    return wrap(block, '<div class="pf-cards" style="--cols:' + (block.cols || 2) + '">' + items + "</div>");
  }

  function fileBlock(block) {
    var html =
      '<a class="pf-file" href="' + esc(block.href || "#") + '" target="_blank" rel="noopener">' +
        '<span class="pf-file-ic">' + esc(block.kind || "FILE") + "</span>" +
        '<span class="pf-file-t"><b>' + esc(block.label || "File") + "</b><small>" + esc(block.meta || block.href || "") + "</small></span>" +
        '<span class="pf-file-go">Open</span>' +
      "</a>";
    return wrap(block, html);
  }

  function video(block) {
    var html =
      '<div><div class="pf-video"><iframe src="' + esc(block.src || "") + '" title="' + esc(block.title || "Video") + '" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>' +
      (block.cap ? '<div class="pf-vcap">' + esc(block.cap) + "</div>" : "") +
      "</div>";
    return wrap(block, html);
  }

  function appleGame(block) {
    var html =
      (block.heading ? '<h2 class="pf-h pf-h2">' + esc(block.heading) + "</h2>" : "") +
      (block.intro ? '<div class="pf-text"><p>' + esc(block.intro) + "</p></div>" : "") +
      '<div data-apple-game></div>';
    return wrap(block, '<section class="section ag-wrap">' + html + "</section>");
  }

  function cad(block) {
    var models = block.models && block.models.length ? block.models : [{ src: block.src, title: block.title, label: block.title }];
    var first = models[0] || {};
    var hostId = "cad-" + block.id;
    var switcher = "";
    if (models.length > 1) {
      switcher = '<div class="cad-switch">' + models.map(function (m, i) {
        return '<button type="button" class="' + (i === 0 ? "on" : "") + '" data-cad-switch="#' + hostId + '" data-src="' + esc(m.src) + '" data-title="' + esc(m.title || m.label || "CAD model") + '">' + esc(m.label || m.title || "Model") + "</button>";
      }).join("") + "</div>";
    }
    var html =
      (block.heading ? '<h2 class="pf-h pf-h2">' + esc(block.heading) + "</h2>" : "") +
      (block.intro ? '<div class="pf-text"><p>' + esc(block.intro) + "</p></div>" : "") +
      switcher +
      '<div id="' + hostId + '" data-cad data-src="' + esc(first.src || "") + '" data-title="' + esc(first.title || "CAD model") + '" data-show-parts="' + (block.showParts === false ? "0" : "1") + '" data-part-names="' + esc(JSON.stringify(block.partNames || {})) + '"></div>';
    return wrap(block, '<section class="section">' + html + "</section>");
  }

  function divider(block) {
    return wrap(block, '<div class="pf-div" style="margin-top:36px"><hr></div>');
  }

  function button(block) {
    var style = block.style === "outline" ? "pf-btn-outline" : block.style === "text" ? "pf-btn-text" : "pf-btn-solid";
    return wrap(block, '<div class="pf-btnrow"><a class="pf-btn ' + style + '" href="' + esc(block.href || "#") + '">' + esc(block.label || "Button") + "</a></div>");
  }

  function stack(block) {
    var cls = block.className ? " " + block.className : " stack";
    return wrap(block, '<div class="' + cls.trim() + '">' + renderBlocks(block.blocks || []) + "</div>");
  }

  function group(block) {
    return wrap(block, "<section>" + renderBlocks(block.blocks || []) + "</section>");
  }

  function section(block) {
    return wrap(block, '<section class="section">' + renderBlocks(block.blocks || []) + "</section>");
  }

  function split(block) {
    var cls = block.className || "proj-hero";
    return wrap(block, '<div class="' + esc(cls) + '"><div class="stack">' + renderBlocks(block.left || []) + '</div><div class="stack">' + renderBlocks(block.right || []) + "</div></div>");
  }

  function pnav(block, site, page) {
    var projects = (site.pages || []).filter(function (p) { return p.project; });
    var idx = projects.findIndex(function (p) { return p.id === page.id; });
    var prev = idx > 0 ? projects[idx - 1] : null;
    var next = idx >= 0 && idx < projects.length - 1 ? projects[idx + 1] : null;
    function card(p, dir) {
      if (!p) return "<div></div>";
      var nextCls = dir === "next" ? " pf-pn-next" : "";
      var lbl = dir === "next" ? "Next →" : "← Previous";
      return '<a class="pf-pn-card' + nextCls + '" href="' + esc(p.href) + '">' +
        '<div class="pf-pn-lbl">' + lbl + "</div>" +
        '<div class="pf-pn-img" style="aspect-ratio:4/3">' + (p.cover ? '<img src="' + esc(p.cover) + '" alt="">' : "") + "</div>" +
        '<div class="pf-pn-t">' + esc(p.label) + "</div></a>";
    }
    var html = '<nav class="pf-pn" style="margin-top:28px">' + card(prev, "prev") +
      '<div class="pf-pn-mid"><a href="index.html">Back to Home</a></div>' + card(next, "next") + "</nav>";
    return wrap(block, html);
  }

  function renderBlock(block, site, page) {
    if (!block || !block.type) return "";
    switch (block.type) {
      case "heading": return heading(block);
      case "text": return text(block);
      case "callout": return callout(block);
      case "image": return image(block);
      case "carousel": return carousel(block);
      case "cards": return cards(block);
      case "file": return fileBlock(block);
      case "video": return video(block);
      case "cad": return cad(block);
      case "game": return appleGame(block);
      case "divider": return divider(block);
      case "button": return button(block);
      case "stack": return stack(block);
      case "group": return group(block);
      case "section": return section(block);
      case "split": return split(block);
      case "pnav": return pnav(block, site, page);
      default: return "";
    }
  }

  function renderBlocks(blocks, site, page) {
    site = site || window.SITE;
    page = page || window.PAGE;
    return (blocks || []).map(function (b) { return renderBlock(b, site, page); }).join("");
  }

  window.renderPage = function (page, site) {
    window.SITE = site;
    window.PAGE = page;
    return renderBlocks(page.blocks || [], site, page);
  };

  window.renderBlocks = renderBlocks;

  window.blankBlock = function (type) {
    var id = uid();
    switch (type) {
      case "heading": return { id: id, type: "heading", level: 2, html: "New heading" };
      case "text": return { id: id, type: "text", html: "<p>New paragraph.</p>" };
      case "callout": return { id: id, type: "callout", html: "<p>Callout text.</p>" };
      case "image": return { id: id, type: "image", src: "img/fog-collector.png", alt: "", cap: "", contain: false };
      case "carousel": return { id: id, type: "carousel", slides: [{ src: "img/fog-collector.png", alt: "", cap: "Slide 1", contain: false }] };
      case "cards": return { id: id, type: "cards", cols: 2, items: [{ href: "index.html", src: "img/fog-collector.png", alt: "", title: "Project", text: "Short description", contain: false }] };
      case "file": return { id: id, type: "file", href: "files/Aiden-Luo-resume.pdf", label: "File", meta: "", kind: "PDF" };
      case "video": return { id: id, type: "video", src: "https://www.youtube.com/embed/tu23g2kht-A", title: "Video", cap: "" };
      case "cad": return { id: id, type: "cad", heading: "CAD assembly", intro: "Orbit, isolate, explode, section, and measure.", showParts: true, partNames: {}, models: [{ src: "models/fog-collector.glb", title: "CAD model", label: "CAD model" }] };
      case "game": return { id: id, type: "game", heading: "Play the game", intro: "A browser recreation of the Basys 3 VGA apple game." };
      case "divider": return { id: id, type: "divider" };
      case "button": return { id: id, type: "button", label: "Open", href: "index.html", style: "solid" };
      case "split": return { id: id, type: "split", className: "proj-hero", left: [window.blankBlock("heading"), window.blankBlock("text")], right: [window.blankBlock("heading"), window.blankBlock("text")] };
      case "section": return { id: id, type: "section", blocks: [window.blankBlock("heading"), window.blankBlock("text")] };
      case "stack": return { id: id, type: "stack", className: "stack", blocks: [window.blankBlock("heading"), window.blankBlock("text")] };
      case "group": return { id: id, type: "group", blocks: [window.blankBlock("heading"), window.blankBlock("text")] };
      case "pnav": return { id: id, type: "pnav" };
      default: return { id: id, type: "text", html: "<p>New block.</p>" };
    }
  };
})();
