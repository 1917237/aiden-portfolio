import * as THREE from "three";
import { OrbitControls } from "../vendor/three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "../vendor/three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "../vendor/three/examples/jsm/loaders/DRACOLoader.js";

function escHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function namesFor(map, src) {
  if (!map || typeof map !== "object") return {};
  if (map[src] && typeof map[src] === "object") return map[src];
  var keys = Object.keys(map);
  if (keys.length && typeof map[keys[0]] === "string") return map;
  return {};
}

function niceName(name, index) {
  var n = (name || "")
    .replace(/^occurrence[_ ]of[_ ]/i, "")
    .replace(/_/g, " ")
    .trim();
  if (!n || /^mesh\d+/i.test(n) || n === "Root") n = "Part " + (index + 1);
  return n;
}

function collectMeshes(obj) {
  var meshes = [];
  obj.traverse(function (child) {
    if (child.isMesh) meshes.push(child);
  });
  return meshes;
}

function partRoots(model) {
  var root = model;
  if (root.children.length === 1 && root.children[0].children.length > 1) root = root.children[0];
  if (root.children.length === 1 && root.children[0].children.length > 1) root = root.children[0];
  var nodes = root.children.filter(function (c) { return collectMeshes(c).length; });
  return nodes.length ? nodes : collectMeshes(model);
}

function formatMm(meters) {
  var mm = meters * 1000;
  if (mm >= 100) return mm.toFixed(1) + " mm";
  if (mm >= 10) return mm.toFixed(2) + " mm";
  return mm.toFixed(2) + " mm";
}

function isDarkMode() {
  var site = document.getElementById("site");
  return !!(site && site.getAttribute("data-mode") === "dark");
}

function CadViewer(root) {
  this.root = root;
  this.src = root.getAttribute("data-src");
  this.title = root.getAttribute("data-title") || "CAD model";
  this.showParts = root.getAttribute("data-show-parts") !== "0";
  try { this.partNameMap = JSON.parse(root.getAttribute("data-part-names") || "{}"); }
  catch (e) { this.partNameMap = {}; }
  this.customNames = namesFor(this.partNameMap, this.src);
  this.parts = [];
  this.selected = null;
  this.measureOn = false;
  this.measurePts = [];
  this.explode = 0;
  this.section = 0;
  this.wire = false;
  this.disposed = false;
  this.build();
  this.load();
}

CadViewer.prototype.build = function () {
  this.root.classList.add("cad");
  this.root.classList.toggle("cad-no-parts", !this.showParts);
  this.root.innerHTML =
    (this.showParts
      ? '<aside class="cad-side">' +
          '<div class="cad-side-h"><b>Parts</b><span class="cad-count"></span></div>' +
          '<div class="cad-side-a"><button type="button" data-act="show">Show all</button><button type="button" data-act="isolate">Isolate</button></div>' +
          '<div class="cad-parts"></div>' +
        "</aside>"
      : "") +
    '<div class="cad-main">' +
      '<div class="cad-bar">' +
        '<button type="button" data-act="fit">Fit</button>' +
        '<button type="button" data-act="iso">Iso</button>' +
        '<button type="button" data-act="front">Front</button>' +
        '<button type="button" data-act="top">Top</button>' +
        '<button type="button" data-act="right">Right</button>' +
        '<button type="button" data-act="wire">Wire</button>' +
        '<button type="button" data-act="measure">Measure</button>' +
        '<button type="button" data-act="full">Full</button>' +
        '<label>Explode <input type="range" min="0" max="100" value="0" data-explode></label>' +
        '<label>Section <input type="range" min="0" max="100" value="0" data-section></label>' +
      "</div>" +
      '<div class="cad-stage"><div class="cad-status">Loading ' + this.title + "…</div></div>" +
      '<div class="cad-readout">Drag to orbit · scroll to zoom · right-drag to pan</div>' +
    "</div>";

  this.stage = this.root.querySelector(".cad-stage");
  this.partsEl = this.root.querySelector(".cad-parts");
  this.countEl = this.root.querySelector(".cad-count");
  this.readout = this.root.querySelector(".cad-readout");
  this.status = this.root.querySelector(".cad-status");

  var self = this;
  this.root.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-act]");
    if (!btn) return;
    self.act(btn.getAttribute("data-act"));
  });
  this.root.querySelector("[data-explode]").addEventListener("input", function (e) {
    self.setExplode(Number(e.target.value) / 100);
  });
  this.root.querySelector("[data-section]").addEventListener("input", function (e) {
    self.setSection(Number(e.target.value) / 100);
  });
};

CadViewer.prototype.load = function () {
  var self = this;
  this.scene = new THREE.Scene();
  this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
  this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  this.renderer.localClippingEnabled = true;
  this.renderer.outputColorSpace = THREE.SRGBColorSpace;
  this.stage.appendChild(this.renderer.domElement);

  this.controls = new OrbitControls(this.camera, this.renderer.domElement);
  this.controls.enableDamping = true;
  this.controls.dampingFactor = 0.08;

  this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a9099, 1.15));
  var key = new THREE.DirectionalLight(0xffffff, 1.35);
  key.position.set(4, 8, 6);
  this.scene.add(key);
  var fill = new THREE.DirectionalLight(0xdde6ff, 0.45);
  fill.position.set(-5, 2, -4);
  this.scene.add(fill);
  this.applyTheme();

  this.clipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
  this.measureGroup = new THREE.Group();
  this.scene.add(this.measureGroup);
  this.raycaster = new THREE.Raycaster();
  this.pointer = new THREE.Vector2();

  this._onPointer = function (e) { self.onPointer(e); };
  this._onResize = function () { self.resize(); };
  this.renderer.domElement.addEventListener("pointerdown", this._onPointer);
  window.addEventListener("resize", this._onResize);
  if (window.ResizeObserver) {
    this.resizeObs = new ResizeObserver(function () { self.resize(); });
    this.resizeObs.observe(this.stage);
  }
  var site = document.getElementById("site");
  if (site && window.MutationObserver) {
    this.modeObs = new MutationObserver(function () { self.applyTheme(); });
    this.modeObs.observe(site, { attributes: true, attributeFilter: ["data-mode"] });
  }

  this.draco = new DRACOLoader();
  this.draco.setDecoderPath("vendor/three/examples/jsm/libs/draco/gltf/");
  var loader = new GLTFLoader();
  loader.setDRACOLoader(this.draco);
  loader.load(this.src, function (gltf) {
    if (self.disposed) return;
    self.onLoad(gltf.scene);
  }, undefined, function (err) {
    if (self.disposed || !self.status) return;
    self.status.textContent = "Could not load " + self.title;
    console.error(err);
  });

  this.tick();
};

CadViewer.prototype.applyTheme = function () {
  if (!this.scene) return;
  var dark = isDarkMode();
  this.scene.background = new THREE.Color(dark ? 0x1a1e24 : 0xd9dee6);
  if (this.grid) {
    this.scene.remove(this.grid);
    if (this.grid.geometry) this.grid.geometry.dispose();
    if (this.grid.material) this.grid.material.dispose();
  }
  this.grid = new THREE.GridHelper(2, 20, dark ? 0x3a414c : 0xc5cad1, dark ? 0x2a2f37 : 0xe1e4e8);
  if (this.radius) this.grid.scale.setScalar(this.radius);
  if (this.box) this.grid.position.y = this.box.min.y;
  this.scene.add(this.grid);
};

CadViewer.prototype.onLoad = function (model) {
  this.model = model;
  this.scene.add(model);
  var self = this;
  partRoots(model).forEach(function (obj, index) {
    var meshes = collectMeshes(obj);
    var mats = [];
    meshes.forEach(function (mesh) {
      var list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      list.forEach(function (m) {
        if (!m) return;
        m.clippingPlanes = [];
        m.clipShadows = true;
        m.side = THREE.DoubleSide;
        mats.push(m);
      });
    });
    var box = new THREE.Box3().setFromObject(obj);
    var original = niceName(obj.name, index);
    self.parts.push({
      mesh: obj,
      meshes: meshes,
      original: original,
      name: self.customNames[String(index)] || original,
      visible: true,
      origin: obj.position.clone(),
      center: box.getCenter(new THREE.Vector3()),
      mats: mats
    });
  });

  this.box = new THREE.Box3().setFromObject(model);
  this.center = this.box.getCenter(new THREE.Vector3());
  this.size = this.box.getSize(new THREE.Vector3());
  this.radius = Math.max(this.size.x, this.size.y, this.size.z) || 1;
  this.applyTheme();
  if (this.status) this.status.remove();
  this.status = null;
  this.renderParts();
  this.fit("iso");
  this.resize();
  this.readout.textContent = this.showParts
    ? this.parts.length + " parts · drag to orbit · scroll to zoom"
    : "Drag to orbit · scroll to zoom · right-drag to pan";
  this.root._cadParts = this.parts.map(function (p, i) {
    return { index: i, original: p.original, name: p.name };
  });
  this.root.dispatchEvent(new CustomEvent("cad-loaded", { bubbles: true }));
};

CadViewer.prototype.renderParts = function () {
  if (!this.showParts || !this.partsEl) return;
  var self = this;
  this.countEl.textContent = this.parts.length;
  this.partsEl.innerHTML = this.parts.map(function (p, i) {
    return '<label class="cad-part' + (self.selected === i ? " on" : "") + '">' +
      '<input type="checkbox" data-part="' + i + '"' + (p.visible ? " checked" : "") + ">" +
      '<button type="button" data-pick="' + i + '">' + escHtml(p.name) + "</button></label>";
  }).join("");
  this.partsEl.querySelectorAll("[data-part]").forEach(function (inp) {
    inp.addEventListener("change", function () {
      var i = Number(inp.getAttribute("data-part"));
      self.parts[i].visible = inp.checked;
      self.parts[i].mesh.visible = inp.checked;
    });
  });
  this.partsEl.querySelectorAll("[data-pick]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      self.select(Number(btn.getAttribute("data-pick")));
    });
  });
};

CadViewer.prototype.rename = function (i, name) {
  if (!this.parts[i]) return;
  this.parts[i].name = name || this.parts[i].original;
  this.root._cadParts = this.parts.map(function (p, idx) {
    return { index: idx, original: p.original, name: p.name };
  });
  this.renderParts();
  if (this.selected === i) this.readout.textContent = this.parts[i].name;
};

CadViewer.prototype.select = function (i) {
  var self = this;
  this.selected = i;
  this.parts.forEach(function (p, idx) {
    p.mats.forEach(function (m) {
      if (!m || !m.emissive) return;
      if (!m.userData.baseEmissive) m.userData.baseEmissive = m.emissive.clone();
      m.emissive.copy(idx === i ? new THREE.Color(0x2457d6) : m.userData.baseEmissive);
      m.emissiveIntensity = idx === i ? 0.35 : 0;
    });
  });
  this.renderParts();
  if (this.parts[i]) this.readout.textContent = this.parts[i].name;
};

CadViewer.prototype.act = function (act) {
  var self = this;
  if (act === "fit" || act === "iso" || act === "front" || act === "top" || act === "right") this.fit(act === "fit" ? "iso" : act);
  if (act === "wire") {
    this.wire = !this.wire;
    this.parts.forEach(function (p) {
      p.mats.forEach(function (m) { if (m) m.wireframe = self.wire; });
    });
    this.root.querySelector('[data-act="wire"]').classList.toggle("on", this.wire);
  }
  if (act === "measure") {
    this.measureOn = !this.measureOn;
    this.measurePts = [];
    this.measureGroup.clear();
    this.root.querySelector('[data-act="measure"]').classList.toggle("on", this.measureOn);
    this.readout.textContent = this.measureOn ? "Click two points on the model" : "Measure off";
    this.controls.enabled = !this.measureOn;
  }
  if (act === "full") {
    if (document.fullscreenElement) document.exitFullscreen();
    else this.root.requestFullscreen();
  }
  if (act === "show") {
    this.parts.forEach(function (p) { p.visible = true; p.mesh.visible = true; });
    this.renderParts();
  }
  if (act === "isolate" && this.selected != null) {
    this.parts.forEach(function (p, i) {
      p.visible = i === self.selected;
      p.mesh.visible = p.visible;
    });
    this.renderParts();
  }
};

CadViewer.prototype.fit = function (view) {
  if (!this.center) return;
  var d = this.radius * 1.55;
  var c = this.center;
  if (view === "front") this.camera.position.set(c.x, c.y, c.z + d);
  else if (view === "top") this.camera.position.set(c.x, c.y + d, c.z + 0.001);
  else if (view === "right") this.camera.position.set(c.x + d, c.y, c.z);
  else this.camera.position.set(c.x + d * 0.75, c.y + d * 0.55, c.z + d * 0.75);
  this.controls.target.copy(c);
  this.camera.near = this.radius / 100;
  this.camera.far = this.radius * 40;
  this.camera.updateProjectionMatrix();
  this.controls.update();
};

CadViewer.prototype.setExplode = function (t) {
  this.explode = t;
  var c = this.center;
  this.parts.forEach(function (p) {
    var dir = p.center.clone().sub(c);
    if (dir.lengthSq() < 1e-10) dir.set(0, 1, 0);
    dir.normalize();
    p.mesh.position.copy(p.origin).add(dir.multiplyScalar(t * (c.distanceTo(p.center) + 0.04) * 1.6));
  });
};

CadViewer.prototype.setSection = function (t) {
  this.section = t;
  var min = this.box.min.x;
  var max = this.box.max.x;
  var x = min + (max - min) * t;
  this.clipPlane.constant = x;
  var planes = t <= 0.001 ? [] : [this.clipPlane];
  this.parts.forEach(function (p) {
    p.mats.forEach(function (m) { if (m) m.clippingPlanes = planes; });
  });
};

CadViewer.prototype.onPointer = function (e) {
  if (!this.measureOn || !this.model) return;
  var rect = this.renderer.domElement.getBoundingClientRect();
  this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  this.raycaster.setFromCamera(this.pointer, this.camera);
  var hits = this.raycaster.intersectObjects(this.parts.filter(function (p) { return p.visible; }).reduce(function (all, p) { return all.concat(p.meshes); }, []), false);
  if (!hits.length) return;
  this.measurePts.push(hits[0].point.clone());
  this.drawMeasure();
  if (this.measurePts.length === 2) {
    var dist = this.measurePts[0].distanceTo(this.measurePts[1]);
    this.readout.textContent = "Distance " + formatMm(dist);
    this.measurePts = [];
  } else {
    this.readout.textContent = "Click the second point";
  }
};

CadViewer.prototype.drawMeasure = function () {
  this.measureGroup.clear();
  var mat = new THREE.MeshBasicMaterial({ color: 0xe0389a });
  this.measurePts.forEach(function (pt) {
    var s = new THREE.Mesh(new THREE.SphereGeometry(0.004, 12, 12), mat);
    s.position.copy(pt);
    this.measureGroup.add(s);
  }, this);
  if (this.measurePts.length === 2) {
    var geo = new THREE.BufferGeometry().setFromPoints(this.measurePts);
    this.measureGroup.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xe0389a })));
  }
};

CadViewer.prototype.resize = function () {
  if (this.disposed || !this.renderer || !this.camera || !this.stage) return;
  var w = this.stage.clientWidth || 640;
  var h = this.stage.clientHeight || 480;
  this.camera.aspect = w / h;
  this.camera.updateProjectionMatrix();
  this.renderer.setSize(w, h, false);
};

CadViewer.prototype.tick = function () {
  if (this.disposed) return;
  var self = this;
  this.raf = requestAnimationFrame(function () { self.tick(); });
  this.controls.update();
  this.renderer.render(this.scene, this.camera);
};

CadViewer.prototype.dispose = function () {
  if (this.disposed) return;
  this.disposed = true;
  if (this.raf) cancelAnimationFrame(this.raf);
  if (this._onResize) window.removeEventListener("resize", this._onResize);
  if (this.resizeObs) this.resizeObs.disconnect();
  if (this.modeObs) this.modeObs.disconnect();
  if (this.controls) this.controls.dispose();
  if (this.draco) this.draco.dispose();
  if (this.scene) {
    this.scene.traverse(function (obj) {
      if (obj.geometry) obj.geometry.dispose();
      var mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
      mats.forEach(function (m) { if (m && m.dispose) m.dispose(); });
    });
  }
  if (this.renderer) {
    this.renderer.dispose();
    if (this.renderer.domElement && this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
  this.root._cadViewer = null;
};

export function disposeCad(scope) {
  scope = scope || document;
  scope.querySelectorAll("[data-cad]").forEach(function (el) {
    if (el._cadViewer && el._cadViewer.dispose) el._cadViewer.dispose();
  });
}

export function initCad(scope) {
  scope = scope || document;
  scope.querySelectorAll("[data-cad]").forEach(function (el) {
    if (el.dataset.cadReady) return;
    el.dataset.cadReady = "1";
    el._cadViewer = new CadViewer(el);
  });

  scope.querySelectorAll("[data-cad-switch]").forEach(function (btn) {
    if (btn.dataset.bound) return;
    btn.dataset.bound = "1";
    btn.addEventListener("click", function () {
      var host = document.querySelector(btn.getAttribute("data-cad-switch"));
      if (!host) return;
      scope.querySelectorAll("[data-cad-switch]").forEach(function (b) { b.classList.toggle("on", b === btn); });
      if (host._cadViewer && host._cadViewer.dispose) host._cadViewer.dispose();
      host.setAttribute("data-src", btn.getAttribute("data-src"));
      host.setAttribute("data-title", btn.getAttribute("data-title") || "CAD model");
      host.innerHTML = "";
      host.dataset.cadReady = "1";
      host._cadViewer = new CadViewer(host);
    });
  });
}
