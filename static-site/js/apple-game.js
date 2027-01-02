(function () {
  var W = 640;
  var H = 480;
  var FRAME_MS = 1000 / 60;
  var HOMES = [
    [175, 133], [255, 133], [335, 133], [415, 133],
    [215, 233], [295, 233], [375, 233], [455, 233]
  ];
  var SEG = {
    0: 0x3F, 1: 0x06, 2: 0x5B, 3: 0x4F, 4: 0x66,
    5: 0x6D, 6: 0x7D, 7: 0x07, 8: 0x7F, 9: 0x6F
  };

  function rgb12(c) {
    function ch(n) { return (n & 15) * 17; }
    return "rgb(" + ch(c >> 8) + "," + ch(c >> 4) + "," + ch(c) + ")";
  }

  function freshApple(i) {
    return { homeX: HOMES[i][0], homeY: HOMES[i][1], st: 0, ripe: 0, fc: 0, y: 0 };
  }

  function freshState() {
    var apples = [];
    for (var i = 0; i < 8; i++) apples.push(freshApple(i));
    return {
      pause: true,
      play: false,
      over: false,
      playerX: 315,
      ones: 0,
      tens: 0,
      lives: 0xF,
      dc: 0,
      pend: false,
      lfsr: 1,
      apples: apples
    };
  }

  function appleColor(a) {
    if (a.st === 2) return 0x0F0;
    var red = a.ripe >= 240 ? 0xF : (a.ripe >> 4);
    var grn = a.ripe >= 240 ? 0x0 : (0xF - (a.ripe >> 4));
    return (red << 8) | (grn << 4);
  }

  function appleVisible(a) {
    if (a.st === 0 || a.st === 1) return true;
    return a.st === 2 && !(a.fc & 8);
  }

  function appleY(a) {
    return a.st === 1 ? a.y : a.homeY;
  }

  function stepLfsr(s) {
    var fb = (s.lfsr & 1) ^ ((s.lfsr >> 5) & 1) ^ ((s.lfsr >> 6) & 1) ^ ((s.lfsr >> 7) & 1);
    s.lfsr = ((s.lfsr >> 1) | (fb << 7)) & 0xFF;
  }

  function stepGame(s, input) {
    var i;
    if (input.reset) {
      var reset = freshState();
      s.pause = reset.pause;
      s.play = reset.play;
      s.over = reset.over;
      s.playerX = reset.playerX;
      s.ones = reset.ones;
      s.tens = reset.tens;
      s.lives = reset.lives;
      s.dc = reset.dc;
      s.pend = reset.pend;
      s.lfsr = reset.lfsr;
      s.apples = reset.apples;
      return;
    }

    stepLfsr(s);

    if (s.pause && input.go) {
      s.pause = false;
      s.play = true;
    }

    var run = s.play;
    var manual = !!input.manual;
    var which = input.which & 7;
    var drop = !!input.drop;
    var fire = manual && run && (s.pend || drop);
    if (drop || fire) s.pend = drop && !fire;

    var dcHit = s.dc === 239;
    if (run && !manual) s.dc = dcHit ? 0 : s.dc + 1;
    var tick = run && !manual && dcHit;
    var pick = s.lfsr & 7;
    var catchAny = false;
    var missAny = false;

    for (i = 0; i < 8; i++) {
      var apple = s.apples[i];
      var sel = (tick && pick === i) || (fire && which === i);
      var stRipen = apple.st === 0;
      var stFall = apple.st === 1;
      var stBlink = apple.st === 2;
      var ripening = stRipen && apple.ripe < 240 && !(sel && manual);
      var ripeEdge = ripening ? apple.ripe + 1 : apple.ripe;
      var ready = ripeEdge >= 240;
      var start = run && sel && stRipen && (manual || ready);
      var xOv = (apple.homeX + 10) > s.playerX && apple.homeX < (s.playerX + 10);
      var yOv = (apple.y + 10) > 422 && apple.y < 432;
      var hitPlayer = stFall && xOv && yOv;
      var hitGround = stFall && (apple.y + 10) > 432 && !hitPlayer;
      var enterFlash = hitPlayer || hitGround;
      var flashDone = stBlink && apple.fc === 119;

      if (run) {
        if (ripening || (stBlink && flashDone)) {
          apple.ripe = (stBlink && flashDone) ? 0 : ripeEdge;
        }
        if (enterFlash || stBlink) {
          apple.fc = (enterFlash || flashDone) ? 0 : apple.fc + 1;
        }
        if (start || stFall) {
          apple.y = (start || enterFlash) ? apple.homeY : apple.y + 1;
        }
        if (stRipen && start) apple.st = 1;
        else if (stFall && enterFlash) apple.st = 2;
        else if (stBlink && flashDone) apple.st = 0;
      }

      if (run && hitPlayer) catchAny = true;
      if (run && hitGround) missAny = true;
    }

    if (!s.over) {
      if (input.left && !input.right && s.playerX > 8) s.playerX -= 1;
      else if (input.right && !input.left && s.playerX < 622) s.playerX += 1;
    }

    if (missAny) {
      var lastLife = s.lives === 1;
      s.lives = s.lives >> 1;
      if (lastLife && s.play) {
        s.play = false;
        s.over = true;
      }
    }

    if (catchAny && !(s.tens === 9 && s.ones === 9)) {
      if (s.ones === 9) {
        s.ones = 0;
        s.tens += 1;
      } else {
        s.ones += 1;
      }
    }
  }

  function drawScene(ctx, s) {
    var i, a;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = rgb12(0x040);
    ctx.fillRect(140, 90, 360, 211);
    ctx.fillStyle = rgb12(0xA40);
    ctx.fillRect(288, 300, 64, 132);
    ctx.fillStyle = rgb12(0x2C2);
    ctx.fillRect(0, 432, W, 40);
    ctx.fillStyle = rgb12(0xFF0);
    ctx.fillRect(s.playerX, 422, 10, 10);
    for (i = 0; i < 8; i++) {
      a = s.apples[i];
      if (!appleVisible(a)) continue;
      ctx.fillStyle = rgb12(appleColor(a));
      ctx.fillRect(a.homeX, appleY(a), 10, 10);
    }
    ctx.fillStyle = rgb12(0xF00);
    ctx.fillRect(0, 0, W, 8);
    ctx.fillRect(0, 472, W, 8);
    ctx.fillRect(0, 0, 8, H);
    ctx.fillRect(632, 0, 8, H);
  }

  function digitHtml(id) {
    return '<span class="b3-digit" data-digit="' + id + '">' +
      '<i data-seg="1"></i><i data-seg="2"></i><i data-seg="4"></i><i data-seg="8"></i>' +
      '<i data-seg="16"></i><i data-seg="32"></i><i data-seg="64"></i><b data-dp></b></span>';
  }

  function paintDigit(el, n, on, dp) {
    var bits = on ? (SEG[n] || 0) : 0;
    el.classList.toggle("lit", !!on || !!dp);
    el.querySelectorAll("[data-seg]").forEach(function (seg) {
      seg.classList.toggle("on", !!(bits & Number(seg.getAttribute("data-seg"))));
    });
    el.querySelector("[data-dp]").classList.toggle("on", !!dp);
  }

  function boardHtml() {
    var leds = "";
    var sw = "";
    var i;
    for (i = 15; i >= 0; i--) leds += '<i class="b3-led" data-led="' + i + '" title="LD' + i + '"></i>';
    for (i = 15; i >= 0; i--) {
      sw += '<button type="button" class="b3-sw" data-sw="' + i + '" aria-pressed="false" title="SW' + i + '"><span></span><em>' + i + "</em></button>";
    }
    return (
      '<div class="b3" aria-label="Fake Basys 3 board">' +
        '<div class="b3-top">' +
          '<span class="b3-pwr" title="Power switch">PWR</span>' +
          '<span class="b3-usb" title="USB">USB</span>' +
          '<span class="b3-jack" title="Power jack"></span>' +
          '<span class="b3-vga" title="VGA">VGA</span>' +
        "</div>" +
        '<div class="b3-body">' +
          '<div class="b3-pmod" aria-hidden="true"><i></i><i></i><b>JA</b><b>JB</b></div>' +
          '<div class="b3-core">' +
            '<div class="b3-chip"><span>XC7A35T</span><small>ARTIX-7</small></div>' +
            '<div class="b3-io">' +
              '<div class="b3-disp">' + digitHtml(3) + digitHtml(2) + digitHtml(1) + digitHtml(0) + "</div>" +
              '<div class="b3-pad">' +
                '<button type="button" class="b3-btn u" data-press="reset" title="BTNU reset">U</button>' +
                '<button type="button" class="b3-btn l" data-hold="left" title="BTNL left">L</button>' +
                '<button type="button" class="b3-btn c" data-press="go" title="BTNC start">C</button>' +
                '<button type="button" class="b3-btn r" data-hold="right" title="BTNR right">R</button>' +
                '<button type="button" class="b3-btn d" data-press="drop" title="BTND drop">D</button>' +
              "</div>" +
            "</div>" +
          "</div>" +
          '<div class="b3-pmod r" aria-hidden="true"><i></i><b>JC</b></div>' +
        "</div>" +
        '<div class="b3-leds">' + leds + "</div>" +
        '<div class="b3-switches">' + sw + "</div>" +
        '<div class="b3-brand"><span>DIGILENT</span><span>BASYS 3</span></div>' +
      "</div>"
    );
  }

  function mount(host) {
    if (!host || host.dataset.bound) return;
    host.dataset.bound = "1";

    host.innerHTML =
      '<div class="ag">' +
        '<div class="ag-setup">' +
          '<div class="ag-monitor">' +
            '<div class="ag-bezel">' +
              '<canvas class="ag-screen" width="640" height="480" tabindex="0" aria-label="Apple game VGA screen"></canvas>' +
            "</div>" +
            '<div class="ag-neck"></div><div class="ag-foot"></div>' +
          "</div>" +
          boardHtml() +
        "</div>" +
        '<p class="ag-help">On the board: BTNC starts, BTNL/BTNR move, BTND drops, BTNU resets. SW14 is manual mode. SW2–SW0 pick the apple. The right two 7-seg digits are the score. LD3–LD0 are lives.</p>' +
      "</div>";

    var canvas = host.querySelector(".ag-screen");
    var ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;

    var state = freshState();
    var sw = [];
    for (var s = 0; s < 16; s++) sw[s] = false;
    var keys = { left: false, right: false };
    var pulse = { go: false, drop: false, reset: false };
    var last = 0;
    var acc = 0;
    var raf = 0;
    var alive = true;

    function which() {
      return (sw[2] ? 4 : 0) + (sw[1] ? 2 : 0) + (sw[0] ? 1 : 0);
    }

    function paintBoard() {
      var i;
      paintDigit(host.querySelector('[data-digit="3"]'), 0, false, state.over);
      paintDigit(host.querySelector('[data-digit="2"]'), 0, false, state.over);
      paintDigit(host.querySelector('[data-digit="1"]'), state.tens, true, state.over);
      paintDigit(host.querySelector('[data-digit="0"]'), state.ones, true, state.over);
      for (i = 0; i < 16; i++) {
        host.querySelector('[data-led="' + i + '"]').classList.toggle("on", i < 4 && !!((state.lives >> i) & 1));
        var btn = host.querySelector('[data-sw="' + i + '"]');
        btn.classList.toggle("on", sw[i]);
        btn.setAttribute("aria-pressed", sw[i] ? "true" : "false");
      }
    }

    function frame() {
      stepGame(state, {
        left: keys.left,
        right: keys.right,
        go: pulse.go,
        drop: pulse.drop,
        reset: pulse.reset,
        manual: sw[14],
        which: which()
      });
      pulse.go = false;
      pulse.drop = false;
      pulse.reset = false;
      drawScene(ctx, state);
      paintBoard();
    }

    function loop(now) {
      if (!alive) return;
      if (!last) last = now;
      acc += now - last;
      last = now;
      if (acc > 250) acc = 250;
      while (acc >= FRAME_MS) {
        frame();
        acc -= FRAME_MS;
      }
      raf = requestAnimationFrame(loop);
    }

    host.querySelectorAll("[data-hold]").forEach(function (btn) {
      var name = btn.getAttribute("data-hold");
      function down(e) { e.preventDefault(); keys[name] = true; btn.classList.add("press"); }
      function up() { keys[name] = false; btn.classList.remove("press"); }
      btn.addEventListener("pointerdown", down);
      btn.addEventListener("pointerup", up);
      btn.addEventListener("pointerleave", up);
      btn.addEventListener("pointercancel", up);
    });
    host.querySelectorAll("[data-press]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        pulse[btn.getAttribute("data-press")] = true;
      });
    });
    host.querySelectorAll("[data-sw]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var i = Number(btn.getAttribute("data-sw"));
        sw[i] = !sw[i];
        paintBoard();
      });
    });

    function typing(el) {
      if (!el) return false;
      var tag = (el.tagName || "").toLowerCase();
      return tag === "input" || tag === "select" || tag === "textarea" || el.isContentEditable;
    }

    function onKey(e, down) {
      if (typing(e.target)) return;
      var k = e.key;
      var used = true;
      if (k === "ArrowLeft" || k === "a" || k === "A") keys.left = down;
      else if (k === "ArrowRight" || k === "d" || k === "D") keys.right = down;
      else if (down && (k === " " || k === "c" || k === "C" || k === "Enter")) pulse.go = true;
      else if (down && (k === "ArrowDown" || k === "s" || k === "S")) pulse.drop = true;
      else if (down && (k === "r" || k === "R" || k === "u" || k === "U")) pulse.reset = true;
      else if (down && (k === "m" || k === "M")) sw[14] = !sw[14];
      else if (down && k >= "0" && k <= "7") {
        var n = Number(k);
        sw[0] = !!(n & 1);
        sw[1] = !!(n & 2);
        sw[2] = !!(n & 4);
      } else used = false;
      if (used) e.preventDefault();
    }

    function keyDown(e) { onKey(e, true); }
    function keyUp(e) { onKey(e, false); }
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);

    drawScene(ctx, state);
    paintBoard();
    raf = requestAnimationFrame(loop);

    host._appleGameStop = function () {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
    };
  }

  window.initAppleGame = function (scope) {
    (scope || document).querySelectorAll("[data-apple-game]").forEach(mount);
  };

  window.disposeAppleGame = function (scope) {
    (scope || document).querySelectorAll("[data-apple-game]").forEach(function (host) {
      if (host._appleGameStop) host._appleGameStop();
    });
  };
})();
