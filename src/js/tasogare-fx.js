/* Tasogare Sakuga button FX (strict ES5): single 240x200 floating canvas + click squash/pop */
(function () {
  "use strict";
  if (window.__TSG_FX) return;
  window.__TSG_FX = 1;

  var canvas = null, ctx = null, parts = [], running = false, dpr = 1, lastT = 0;
  var CW = 240, CH = 200, OX = 0, OY = 0;
  var rAF = window.requestAnimationFrame || window.webkitRequestAnimationFrame || function (cb) {
    return setTimeout(function () { cb(Date.now()); }, 16);
  };

  function isFxDisabled() {
    try {
      if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch (e) {}
    try {
      if (window.localStorage && localStorage.getItem("tsg-wx-perf") === "off") return true;
    } catch (e2) {}
    return false;
  }

  function hasCls(el, cls) {
    return !!(el && el.className && typeof el.className === "string" &&
      (" " + el.className + " ").indexOf(" " + cls + " ") >= 0);
  }

  function closestBtn(el, cls) {
    while (el) {
      if (hasCls(el, cls)) return el;
      el = el.parentNode;
    }
    return null;
  }

  function inToolbar(el) {
    return !!closestBtn(el, "toolbar");
  }

  function ensureCanvas(x, y) {
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.id = "tsg-fx-canvas";
      document.body.appendChild(canvas);
      ctx = canvas.getContext("2d");
      dpr = window.devicePixelRatio || 1;
      if (dpr > 1.5) dpr = 1.5;
      canvas.width = Math.floor(CW * dpr);
      canvas.height = Math.floor(CH * dpr);
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    OX = x - CW / 2;
    OY = y - CH / 2;
    canvas.style.left = OX + "px";
    canvas.style.top = OY + "px";
    return { x: x - OX, y: y - OY };
  }

  function stopCanvas() {
    parts.length = 0;
    running = false;
    if (ctx) ctx.clearRect(0, 0, CW, CH);
  }

  function burst(x, y, mode) {
    var i, a, sp, n;
    if (!ctx) return;
    parts.push({ kind: "ring", x: x, y: y, r0: 6, r1: mode === "small" ? 30 : 48, life: 0, max: 0.9 });
    if (mode !== "small") {
      parts.push({ kind: "ring", x: x, y: y, r0: 4, r1: 30, life: -0.08, max: 0.9 });
    }
    n = mode === "small" ? 6 : 16;
    for (i = 0; i < n; i++) {
      a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
      sp = 2.5 + Math.random() * 4;
      parts.push({
        kind: "spark",
        x: x,
        y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 0.8,
        life: 0,
        max: 0.8 + Math.random() * 0.3
      });
    }
    if (mode === "small") {
      if (!running) { running = true; lastT = 0; rAF(tick); }
      return;
    }
    for (i = 0; i < 8; i++) {
      a = (Math.PI * 2 * i) / 8 + Math.random() * 0.3;
      parts.push({
        kind: "line",
        x: x + Math.cos(a) * 16,
        y: y + Math.sin(a) * 12,
        a: a,
        len: 14 + Math.random() * 10,
        life: 0,
        max: 0.35 + Math.random() * 0.15
      });
    }
    for (i = 0; i < 6; i++) {
      a = Math.random() * Math.PI * 2;
      parts.push({
        kind: "puff",
        x: x + Math.cos(a) * 12,
        y: y + Math.sin(a) * 9,
        r: 3,
        vr: 0.5 + Math.random() * 0.5,
        life: 0,
        max: 1.0 + Math.random() * 0.2
      });
    }
    parts.push({ kind: "word", x: x, y: y - 26, life: 0, max: 0.95 });
    if (!running) { running = true; lastT = 0; rAF(tick); }
  }

  function tick(now) {
    var i, p, t, alpha, dt, lx, ly, sc, walpha;
    if (isFxDisabled()) { stopCanvas(); return; }
    if (!lastT) lastT = now;
    dt = (now - lastT) / 16.7;
    if (dt > 2) dt = 2;
    if (dt <= 0) dt = 1;
    lastT = now;
    ctx.clearRect(0, 0, CW, CH);
    for (i = parts.length - 1; i >= 0; i--) {
      p = parts[i];
      p.life += dt / 60;
      t = p.life / p.max;
      if (t >= 1) { parts.splice(i, 1); continue; }
      alpha = 1 - t;
      if (p.kind === "ring") {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r0 + (p.r1 - p.r0) * Math.max(0, t), 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(214,178,106," + (alpha * 0.9).toFixed(3) + ")";
        ctx.lineWidth = 2.5 * (1 - t) + 0.5;
        ctx.stroke();
      } else if (p.kind === "spark") {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.12;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2);
        ctx.strokeStyle = "rgba(243,219,162," + alpha.toFixed(3) + ")";
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (p.kind === "line") {
        lx = Math.cos(p.a);
        ly = Math.sin(p.a);
        ctx.beginPath();
        ctx.moveTo(p.x + lx * p.len * t, p.y + ly * p.len * t);
        ctx.lineTo(p.x + lx * (p.len * t + 10), p.y + ly * (p.len * t + 10));
        ctx.strokeStyle = "rgba(214,178,106," + (alpha * 0.85).toFixed(3) + ")";
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (p.kind === "word") {
        sc = t < 0.25 ? 0.6 + (t / 0.25) * 0.55 : 1.15 - ((t - 0.25) / 0.75) * 0.15;
        walpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(-0.1);
        ctx.scale(sc, sc);
        ctx.font = "900 26px serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = 5;
        ctx.strokeStyle = "rgba(26,20,38," + walpha.toFixed(3) + ")";
        ctx.strokeText("\u30c9\u30f3!", 0, 0);
        ctx.fillStyle = "rgba(243,219,162," + walpha.toFixed(3) + ")";
        ctx.fillText("\u30c9\u30f3!", 0, 0);
        ctx.restore();
      } else {
        p.r += p.vr;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(214,178,106," + (alpha * 0.22).toFixed(3) + ")";
        ctx.fill();
      }
    }
    if (parts.length) { rAF(tick); }
    else { stopCanvas(); }
  }

  function pop(el) {
    if (!el || !el.classList) return;
    el.classList.remove("tsg-fx-pop");
    void el.offsetWidth;
    el.classList.add("tsg-fx-pop");
    setTimeout(function () { if (el.classList) el.classList.remove("tsg-fx-pop"); }, 500);
  }

  function fireAt(el, mode) {
    var r = el.getBoundingClientRect();
    parts.length = 0;
    var c = ensureCanvas(r.left + r.width / 2, r.top + r.height / 2);
    burst(c.x, c.y, mode);
  }

  /* Capture phase so button handlers calling stopPropagation do not swallow clicks */
  document.addEventListener("click", function (e) {
    if (isFxDisabled()) {
      if (running) stopCanvas();
      return;
    }
    var t = e.target || e.srcElement;
    var b = closestBtn(t, "bt-btn");
    if (b && !b.disabled && !hasCls(b, "is-busy")) {
      fireAt(b, "full");
      pop(b);
      if (b.classList) {
        b.classList.add("tsg-fx-hit");
        setTimeout(function () { if (b.classList) b.classList.remove("tsg-fx-hit"); }, 2000);
      }
      return;
    }
    var m = closestBtn(t, "mode-btn");
    if (m && !m.disabled) {
      fireAt(m, "small");
      return;
    }
    var f = closestBtn(t, "bt-city") || (closestBtn(t, "chip") && inToolbar(t) ? closestBtn(t, "chip") : null);
    if (f && !f.disabled) {
      pop(f);
    }
  }, true);
})();
