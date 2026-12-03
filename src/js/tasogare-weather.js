/* Tasogare 天气动效 v3：本地实时天气 + 季节/节日 → 雨 / 雷雨 / 雪 / 雾 / 樱花 / 落叶 / 萤火虫 / 流星 / 烟花。ES5，无依赖。 */
(function () {
  "use strict";
  if (window.__TSG_WX) return;
  window.__TSG_WX = 1;

  var MODES = [
    ["auto", "跟随天气"],
    ["sakura", "樱花"],
    ["leaves", "落叶"],
    ["rain", "下雨"],
    ["storm", "雷雨"],
    ["snow", "下雪"],
    ["fog", "起雾"],
    ["fireflies", "萤火虫"],
    ["meteors", "流星"],
    ["fireworks", "烟花"],
    ["magic", "魔法阵"],
    ["mana", "魔力"],
    ["heal", "治愈术"],
    ["teleport", "转移事件"],
    ["off", "关闭"]
  ];
  // 烟花日（除夕/春节/元旦，上海日期 MM-DD 或 YYYY-MM-DD）
  var FIREWORK_DAYS = ["12-31", "01-01", "2027-02-05", "2027-02-06", "2028-01-25", "2028-01-26", "2029-02-12", "2029-02-13"];
  var KEY_MODE = "tsg-wx-mode", KEY_PERF = "tsg-wx-perf", KEY_CACHE = "tsg-wx-cache";
  var PERF_OPTS = [["full", "60帧"], ["eco", "省电"], ["off", "关闭"]];
  var mobile = Math.min(window.innerWidth, window.innerHeight) < 768;
  var reduce = false;
  try { reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}

  var mode = "auto";
  try { mode = localStorage.getItem(KEY_MODE) || "auto"; } catch (e) {}
  var valid = false;
  for (var vi = 0; vi < MODES.length; vi++) if (MODES[vi][0] === mode) valid = true;
  if (!valid) mode = "auto";

  var perf = "full";
  try {
    var savedPerf = localStorage.getItem(KEY_PERF);
    if (savedPerf === "full" || savedPerf === "eco" || savedPerf === "off") perf = savedPerf;
    else if (reduce) perf = "off";
  } catch (e) {}

  var wx = null;
  var scene = { kind: "none", level: 0 };
  var cv, ctx, W = 0, H = 0, dpr = 1, parts = [], fx = [], flash = 0, nextEvt = 0, running = false, last = 0, raf = 0;
  var wind = 0, bolt = null, strikeGlow = null, tumbleSprites = {};
  var BASE_S = 16, SPRITE_SZ = 64;

  function night() { return document.documentElement.getAttribute("data-mode") === "night"; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }

  // 上海日期（不依赖访客时区）
  function shDate() {
    var d = new Date(Date.now() + (new Date().getTimezoneOffset() + 480) * 60000);
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours() };
  }
  function fireworkDay() {
    var t = shDate(), md = pad(t.m) + "-" + pad(t.d), ymd = t.y + "-" + md;
    for (var i = 0; i < FIREWORK_DAYS.length; i++) if (FIREWORK_DAYS[i] === md || FIREWORK_DAYS[i] === ymd) return true;
    return false;
  }

  function setup() {
    cv = document.createElement("canvas");
    cv.className = "tsg-wx-canvas";
    cv.setAttribute("aria-hidden", "true");
    document.body.appendChild(cv);
    ctx = cv.getContext("2d");
    resize();
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stop(); else start();
    });
  }

  function resize() {
    if (!cv || !ctx) return;
    mobile = Math.min(window.innerWidth, window.innerHeight) < 768;
    dpr = (mobile || perf === "eco") ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + "px"; cv.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* ---------- 场景选择 ---------- */
  function autoScene() {
    if (!wx || wx.error) return ["none", 0];
    var k = wx.kind, lvl = wx.level || 1;
    if (k !== "clear") return [k, lvl];
    var t = shDate(), nt = night();
    if (nt && fireworkDay()) return ["fireworks", 1];
    if (t.m >= 3 && t.m <= 5) return ["sakura", 1];
    if (t.m >= 6 && t.m <= 8) return nt ? ["fireflies", 1] : ["none", 0];
    if (t.m >= 9 && t.m <= 11) return nt ? ["meteors", 1] : ["leaves", 1];
    return nt ? ["meteors", 1] : ["mana", 1];
  }

  function resolve() {
    var k = "none", lvl = 0;
    if (perf === "off" || mode === "off") k = "none";
    else if (mode === "auto") { var a = autoScene(); k = a[0]; lvl = a[1]; if (reduce) k = "none"; }
    else { k = mode; lvl = 2; }
    wind = 0;
    if (mode === "auto" && wx && !wx.error && wx.wind) {
      var rad = (wx.wind_dir || 0) * Math.PI / 180;
      wind = Math.max(-3, Math.min(3, -Math.sin(rad) * wx.wind / 12));
    }
    var sig = k + ":" + lvl + ":" + perf;
    if (k !== scene.kind || lvl !== scene.level || sig !== scene.sig) { scene = { kind: k, level: lvl, sig: sig }; resize(); build(); }
    var root = document.documentElement;
    var hide = (k !== "none" && k !== "meteors");   // 有自己的粒子时，隐藏主题光尘避免叠加
    var cls = (" " + root.className + " ")
      .replace(" tsg-wx-on ", " ")
      .replace(" tsg-wx-eco ", " ")
      .replace(" tsg-wx-noanim ", " ")
      .replace(/^\s+|\s+$/g, "");
    if (hide) cls = (cls ? cls + " " : "") + "tsg-wx-on";
    if (perf === "eco") cls = (cls ? cls + " " : "") + "tsg-wx-eco";
    if (perf === "off") cls = (cls ? cls + " " : "") + "tsg-wx-noanim";
    root.className = cls;
    paintChip();
    if (k === "none") { stop(); clear(); } else start();
  }

  /* ---------- 粒子 ---------- */
  function count() {
    var k = scene.kind, l = scene.level || 1, n = 0;
    if (k === "rain") n = [0, 72, 110, 145][l];
    else if (k === "storm") n = 125;
    else if (k === "snow") n = [0, 64, 96, 128][l];
    else if (k === "sakura") n = 42;
    else if (k === "leaves") n = 34;
    else if (k === "fireflies") n = 36;
    else if (k === "mana" || k === "magic") n = k === "magic" ? 30 : 42;
    else if (k === "heal") n = 55;
    else if (k === "teleport") n = 48;
    else if (k === "fog") n = 7;
    if (mobile) n = Math.round(n * 0.55);
    if (perf === "eco") n = Math.max(1, Math.round(n * 0.5));
    return n;
  }

  // 无职转生风：魔力（青蓝）、治愈（绿金）、转移事件（粉白）
  var MANA_C = {
    mana: ["126,214,255", "160,190,255", "200,236,255"],
    magic: ["126,214,255", "190,170,255"],
    heal: ["150,240,160", "245,225,140", "200,255,190"],
    teleport: ["255,190,220", "255,255,255", "255,215,170"]
  };
  var LEAF_C = ["#d9822b", "#c4552d", "#e0a83a", "#b5462a", "#cf9a3c"];

  function spawn(p, init) {
    var k = scene.kind;
    p.x = rnd(-60, W + 60);
    p.y = init ? rnd(-H * 0.1, H) : rnd(-80, -10);
    if (k === "rain" || k === "storm") {
      p.len = rnd(14, 28); p.v = rnd(11, 18) * (k === "storm" ? 1.2 : 1); p.a = rnd(0.45, 0.8); p.w = rnd(0.9, 1.6);
    } else if (k === "snow") {
      p.r = rnd(0.9, scene.level >= 3 ? 3.8 : 3); p.v = p.r * 0.35 + rnd(0.2, 0.6); p.a = rnd(0.55, 0.95);
      p.ph = rnd(0, 6.28); p.sw = rnd(0.4, 1.2);
    } else if (k === "sakura") {
      p.s = rnd(5, 10); p.v = rnd(0.5, 1.2); p.a = rnd(0.55, 0.9); p.ph = rnd(0, 6.28); p.sw = rnd(0.6, 1.6);
      p.rot = rnd(0, 6.28); p.vr = rnd(-0.04, 0.04); p.flip = rnd(0, 6.28); p.vf = rnd(0.02, 0.06);
      p.c = Math.random() < 0.5 ? "#f7b6c8" : "#fbd3de";
    } else if (k === "leaves") {
      p.s = rnd(9, 16); p.v = rnd(0.6, 1.3); p.a = rnd(0.7, 0.95); p.ph = rnd(0, 6.28); p.sw = rnd(0.8, 2);
      p.rot = rnd(0, 6.28); p.vr = rnd(-0.03, 0.03); p.flip = rnd(0, 6.28); p.vf = rnd(0.015, 0.04);
      p.c = LEAF_C[Math.floor(Math.random() * LEAF_C.length)];
    } else if (k === "fireflies") {
      p.x = rnd(0, W); p.y = rnd(H * 0.25, H); p.vx = rnd(-0.3, 0.3); p.vy = rnd(-0.3, 0.3);
      p.ph = rnd(0, 6.28); p.pv = rnd(0.02, 0.05); p.r = rnd(1.8, 3);
    } else if (k === "mana" || k === "magic" || k === "heal" || k === "teleport") {
      p.x = rnd(0, W); p.y = init ? rnd(0, H) : H + rnd(5, 40);
      p.v = rnd(0.35, 1.1) * (k === "heal" ? 1.2 : 1); p.r = rnd(1.2, 3.2); p.ph = rnd(0, 6.28); p.sw = rnd(0.3, 1.1);
      p.tw = rnd(0.03, 0.08); p.star = k === "heal" ? Math.random() < 0.35 : Math.random() < 0.12;
      p.c = MANA_C[k][Math.floor(Math.random() * MANA_C[k].length)];
    } else if (k === "fog") {
      p.x = rnd(-W * 0.3, W); p.y = rnd(H * 0.1, H * 0.95); p.r = rnd(W * 0.25, W * 0.5); p.v = rnd(0.08, 0.25); p.a = rnd(0.05, 0.11);
    }
    return p;
  }

  function build() {
    parts = []; fx = [];
    var n = count();
    for (var i = 0; i < n; i++) parts.push(spawn({}, true));
    flash = 0; bolt = null;
    nextEvt = Date.now() + (scene.kind === "storm" ? rnd(800, 2000) : rnd(600, 2000));
  }

  function clear() { if (ctx) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); } }

  function leafPath(g, s) {
    // 枫叶简形：五个尖角 + 叶柄
    g.beginPath();
    g.moveTo(0, -s * 0.55);
    g.lineTo(s * 0.14, -s * 0.22); g.lineTo(s * 0.5, -s * 0.32); g.lineTo(s * 0.3, -s * 0.02);
    g.lineTo(s * 0.48, s * 0.2); g.lineTo(s * 0.12, s * 0.16); g.lineTo(0, s * 0.36);
    g.lineTo(-s * 0.12, s * 0.16); g.lineTo(-s * 0.48, s * 0.2); g.lineTo(-s * 0.3, -s * 0.02);
    g.lineTo(-s * 0.5, -s * 0.32); g.lineTo(-s * 0.14, -s * 0.22);
    g.closePath(); g.fill();
    g.beginPath(); g.moveTo(0, s * 0.3); g.lineTo(0, s * 0.6); g.stroke();
  }

  function petalPath(g, s) {
    g.beginPath();
    g.moveTo(0, -s * 0.5);
    g.bezierCurveTo(s * 0.55, -s * 0.45, s * 0.5, s * 0.35, 0.12 * s, s * 0.5);
    g.lineTo(0, s * 0.36); g.lineTo(-0.12 * s, s * 0.5);
    g.bezierCurveTo(-s * 0.5, s * 0.35, -s * 0.55, -s * 0.45, 0, -s * 0.5);
    g.fill();
  }

  function getTumbleSprite(color, isLeaf) {
    var key = (isLeaf ? "L" : "P") + color;
    if (tumbleSprites[key]) return tumbleSprites[key];
    var c = document.createElement("canvas");
    c.width = SPRITE_SZ; c.height = SPRITE_SZ;
    var g = c.getContext("2d");
    if (!g) return null;
    g.translate(SPRITE_SZ / 2, SPRITE_SZ / 2);
    g.fillStyle = color;
    if (isLeaf) { g.strokeStyle = color; g.lineWidth = 1.6; leafPath(g, BASE_S); }
    else petalPath(g, BASE_S);
    tumbleSprites[key] = c;
    return c;
  }

  function tumble(dt, nt, isLeaf) {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      p.ph += 0.015 * dt; p.rot += p.vr * dt; p.flip += p.vf * dt;
      p.y += p.v * dt; p.x += (Math.sin(p.ph) * p.sw + 0.35 + wind * 0.3) * dt;
      if (p.y > H + 20 || p.x > W + 40) spawn(p, false);
      var sp = getTumbleSprite(p.c, isLeaf);
      if (!sp) continue;
      var sy = 0.3 + 0.7 * Math.abs(Math.cos(p.flip));
      var co = Math.cos(p.rot), si = Math.sin(p.rot);
      ctx.setTransform(dpr * co, dpr * si, -dpr * si * sy, dpr * co * sy, dpr * p.x, dpr * p.y);
      ctx.globalAlpha = Math.min(1, p.a * (nt ? 0.85 : 1.1));
      var s2 = p.s * 2;
      ctx.drawImage(sp, -s2, -s2, s2 * 2, s2 * 2);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
  }

  function getStrikeGlow() {
    if (strikeGlow) return strikeGlow;
    var c = document.createElement("canvas");
    c.width = 64; c.height = 64;
    var g = c.getContext("2d");
    if (!g) return null;
    var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.3, "rgba(200,220,255,0.45)");
    gr.addColorStop(1, "rgba(190,210,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    strikeGlow = c;
    return c;
  }

  function makeBolt() {
    var x0 = rnd(W * 0.12, W * 0.88), y0 = -10;
    var yEnd = H * rnd(0.55, 0.85);
    var segs = 14 + ((Math.random() * 5) | 0);
    var pts = [{ x: x0, y: y0 }], x = x0, i;
    var stepY = (yEnd - y0) / segs;
    for (i = 1; i <= segs; i++) {
      x += rnd(-W * 0.045, W * 0.045);
      pts.push({ x: x, y: y0 + stepY * i });
    }
    var branches = [];
    var nb = Math.random() < 0.5 ? 1 : 2, b, j;
    for (b = 0; b < nb; b++) {
      var bi = 4 + ((Math.random() * (segs - 8)) | 0);
      var bp = pts[bi];
      var dir = Math.random() < 0.5 ? -1 : 1;
      var bpts = [{ x: bp.x, y: bp.y }], bx = bp.x, by = bp.y;
      var bsegs = 4 + ((Math.random() * 4) | 0);
      for (j = 1; j <= bsegs; j++) {
        bx += dir * rnd(W * 0.01, W * 0.035) + rnd(-4, 4);
        by += rnd(H * 0.02, H * 0.045);
        bpts.push({ x: bx, y: by });
      }
      branches.push(bpts);
    }
    return { pts: pts, branches: branches, endX: x, endY: yEnd };
  }

  function strokePath(pts, width, style) {
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  }

  function drawBolt(b, f) {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    strokePath(b.pts, 5, "rgba(150,180,255," + (0.16 * f) + ")");
    strokePath(b.pts, 2.5, "rgba(200,220,255," + (0.45 * f) + ")");
    strokePath(b.pts, 1.2, "rgba(255,255,255," + (0.95 * f) + ")");
    for (var i = 0; i < b.branches.length; i++) {
      strokePath(b.branches[i], 3, "rgba(150,180,255," + (0.12 * f) + ")");
      strokePath(b.branches[i], 1, "rgba(255,255,255," + (0.8 * f) + ")");
    }
    var gs = getStrikeGlow();
    if (gs) {
      var s = H * 0.2;
      ctx.globalAlpha = f * 0.85;
      ctx.drawImage(gs, b.endX - s / 2, b.endY - s / 2, s, s);
      ctx.globalAlpha = 1;
    }
  }

  var glowCache = {}, fogCache = {};
  function getGlowSprite(rgb) {
    if (glowCache[rgb]) return glowCache[rgb];
    var sz = 64, half = 32;
    var c = document.createElement("canvas");
    c.width = sz; c.height = sz;
    var gctx = c.getContext("2d");
    var g = gctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0, "rgba(" + rgb + ",1)");
    g.addColorStop(0.3, "rgba(" + rgb + ",0.4)");
    g.addColorStop(1, "rgba(" + rgb + ",0)");
    gctx.fillStyle = g;
    gctx.fillRect(0, 0, sz, sz);
    glowCache[rgb] = c;
    return c;
  }
  function getFogSprite(nt) {
    var key = nt ? "n" : "d";
    if (fogCache[key]) return fogCache[key];
    var sz = 256, half = 128;
    var c = document.createElement("canvas");
    c.width = sz; c.height = sz;
    var gctx = c.getContext("2d");
    var col = nt ? "200,210,230" : "245,242,236";
    var g = gctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0, "rgba(" + col + ",1)");
    g.addColorStop(1, "rgba(" + col + ",0)");
    gctx.fillStyle = g;
    gctx.fillRect(0, 0, sz, sz);
    fogCache[key] = c;
    return c;
  }
  function glowDot(x, y, r, c, a) {
    var R2 = r * 4;
    ctx.globalAlpha = a;
    ctx.drawImage(getGlowSprite(c), x - R2, y - R2, R2 * 2, R2 * 2);
  }
  function sparkle(x, y, s, c, a) {
    ctx.globalAlpha = a;
    ctx.fillStyle = "rgb(" + c + ")";
    ctx.beginPath();
    ctx.moveTo(x, y - s); ctx.quadraticCurveTo(x, y, x + s, y); ctx.quadraticCurveTo(x, y, x, y + s);
    ctx.quadraticCurveTo(x, y, x - s, y); ctx.quadraticCurveTo(x, y, x, y - s); ctx.fill();
  }
  function motes(dt, nt) {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      p.ph += p.tw * dt;
      p.y -= p.v * dt; p.x += Math.sin(p.ph * 0.5) * p.sw * 0.5 * dt;
      if (p.y < -20) spawn(p, false);
      var a = (0.45 + 0.55 * Math.abs(Math.sin(p.ph))) * (nt ? 1 : 0.85);
      if (p.star) sparkle(p.x, p.y, p.r * 2.6, p.c, a);
      else glowDot(p.x, p.y, p.r, p.c, a);
    }
    ctx.globalAlpha = 1;
  }

  /* 魔法阵：双环 + 符文刻度 + 六芒星 + 内环，两层反向旋转 */
  function magicCircle(m, nt) {
    var t = m.age, a;
    if (t < 1) a = t; else if (t < m.hold + 1) a = 1; else a = Math.max(0, 1 - (t - m.hold - 1) / 1.5);
    var sc = 0.7 + 0.3 * Math.min(1, t), R0 = m.r * sc;
    var col = nt ? "126,214,255" : "196,140,40";
    ctx.save();
    ctx.translate(m.x, m.y); ctx.scale(1, m.tilt);
    ctx.globalAlpha = a * (nt ? 0.9 : 0.75);
    ctx.strokeStyle = "rgba(" + col + ",1)";
    ctx.shadowColor = "rgba(" + col + ",0.9)"; ctx.shadowBlur = (mobile || perf === "eco") ? 0 : (nt ? 6 : 3);
    // 底光
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, R0);
    g.addColorStop(0, "rgba(" + col + ",0.22)"); g.addColorStop(1, "rgba(" + col + ",0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R0, 0, 6.283); ctx.fill();
    ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, R0, 0, 6.283); ctx.stroke();
    ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, R0 * 0.88, 0, 6.283); ctx.stroke();
    // 外圈符文刻度
    ctx.save(); ctx.rotate(m.rot);
    var i, n = 24;
    for (i = 0; i < n; i++) {
      var an = i / n * 6.283;
      ctx.save(); ctx.rotate(an); ctx.translate(0, -R0 * 0.94);
      ctx.lineWidth = 1.2; ctx.beginPath();
      if (i % 3 === 0) { ctx.moveTo(-3, -2); ctx.lineTo(0, 3); ctx.lineTo(3, -2); }
      else if (i % 3 === 1) { ctx.moveTo(-3, 0); ctx.lineTo(3, 0); ctx.moveTo(0, -3); ctx.lineTo(0, 3); }
      else { ctx.arc(0, 0, 2.2, 0, 6.283); }
      ctx.stroke(); ctx.restore();
    }
    ctx.restore();
    // 六芒星（反向旋转）
    ctx.save(); ctx.rotate(-m.rot * 1.5); ctx.lineWidth = 1.4;
    for (var k = 0; k < 2; k++) {
      ctx.beginPath();
      for (i = 0; i < 3; i++) {
        var aa = k * 3.1416 / 3 + i * 2.0944 - 1.5708;
        var px = Math.cos(aa) * R0 * 0.86, py = Math.sin(aa) * R0 * 0.86;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, R0 * 0.43, 0, 6.283); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, R0 * 0.36, 0, 6.283); ctx.stroke();
    for (i = 0; i < 8; i++) {
      var b = i * 0.7854;
      ctx.beginPath(); ctx.moveTo(Math.cos(b) * R0 * 0.36, Math.sin(b) * R0 * 0.36);
      ctx.lineTo(Math.cos(b) * R0 * 0.12, Math.sin(b) * R0 * 0.12); ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
    ctx.shadowBlur = 0;
    // 从阵中升起的光点
    if (a > 0.5 && Math.random() < 0.25 && parts.length < 90) {
      var q = spawn({}, false); q.x = m.x + rnd(-R0, R0) * 0.8; q.y = m.y + rnd(-R0, R0) * m.tilt * 0.8; q.v = rnd(0.8, 1.8); parts.push(q);
    }
    return t < m.hold + 2.5;
  }

  /* 流星 */
  function meteor() {
    var ang = rnd(0.45, 0.75);                         // 向左下
    fx.push({ t: "m", x: rnd(W * 0.3, W * 1.1), y: rnd(-20, H * 0.35), vx: -Math.cos(ang) * rnd(9, 14),
      vy: Math.sin(ang) * rnd(9, 14), life: 1, len: rnd(80, 160) });
  }
  /* 烟花：先升空，再炸开 */
  function rocket() {
    fx.push({ t: "r", x: rnd(W * 0.15, W * 0.85), y: H + 10, vy: -rnd(7.5, 10.5), ty: rnd(H * 0.12, H * 0.45), hue: Math.floor(rnd(0, 360)) });
  }
  function burst(x, y, hue) {
    var n = mobile ? 48 : 72, two = Math.random() < 0.4;
    for (var i = 0; i < n; i++) {
      var a = (i / n) * 6.283 + rnd(-0.05, 0.05), sp = rnd(2.2, 5.6);
      var h = two && i % 2 ? (hue + 140) % 360 : hue;
      fx.push({ t: "s", x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, dec: rnd(0.009, 0.015), c: "hsl(" + h + ",95%,68%)" });
    }
    flash = 0.25;
  }

  var snowCache = {};
  function getSnowSprite(nt) {
    var key = nt ? "n" : "d";
    if (snowCache[key]) return snowCache[key];
    var sz = 24, half = 12;
    var c = document.createElement("canvas");
    c.width = sz; c.height = sz;
    var gctx = c.getContext("2d");
    gctx.fillStyle = "#fff";
    gctx.beginPath();
    gctx.arc(half, half, 7, 0, 6.283);
    gctx.fill();
    if (!nt) {
      gctx.lineWidth = 1.6;
      gctx.strokeStyle = "rgba(120,138,172,0.55)";
      gctx.stroke();
    }
    snowCache[key] = c;
    return c;
  }
  function frame(t) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (last && (t - last) < (perf === "eco" ? 48 : 28)) return;
    var dt = last ? Math.min((t - last) / 16.67, 3) : 1; last = t;
    var k = scene.kind, nt = night(), i, p, now = Date.now();
    ctx.clearRect(0, 0, W, H);

    if (k === "rain" || k === "storm") {
      ctx.lineCap = "round";
      ctx.strokeStyle = nt ? "rgba(200,215,255,1)" : "rgba(80,100,140,1)";
      var slant = wind + (k === "storm" ? 2.2 : 0.8);
      var mul = nt ? 0.7 : 0.8;
      ctx.lineWidth = 1.05;
      ctx.globalAlpha = 0.52 * mul;
      ctx.beginPath();
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.y += p.v * dt; p.x += slant * dt;
        if (p.y > H + 20 || p.x > W + 80 || p.x < -80) spawn(p, false);
        if (p.a < 0.63) {
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - slant * p.len / p.v, p.y - p.len);
        }
      }
      ctx.stroke();
      ctx.lineWidth = 1.45;
      ctx.globalAlpha = 0.75 * mul;
      ctx.beginPath();
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        if (p.a >= 0.63) {
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - slant * p.len / p.v, p.y - p.len);
        }
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (k === "storm") {
        if (now > nextEvt) { bolt = makeBolt(); flash = 1; nextEvt = now + rnd(5000, 12000); }
        if (flash > 0) {
          ctx.globalAlpha = flash * (nt ? 0.2 : 0.12);
          ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
          ctx.globalAlpha = 1;
          if (bolt) drawBolt(bolt, flash);
          flash -= 0.06 * dt; if (flash > 0.55 && flash < 0.62) flash = 0.9;
          if (flash <= 0) { flash = 0; bolt = null; }
        }
      }
    } else if (k === "snow") {
      var snSprite = getSnowSprite(nt);
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.ph += 0.02 * dt;
        p.y += p.v * dt; p.x += (Math.sin(p.ph) * p.sw * 0.5 + wind * 0.4) * dt;
        if (p.y > H + 10) spawn(p, false);
        if (p.x > W + 20) p.x = -10; else if (p.x < -20) p.x = W + 10;
        ctx.globalAlpha = p.a * (nt ? 0.85 : 0.95);
        var sr = p.r * 1.7;
        ctx.drawImage(snSprite, p.x - sr, p.y - sr, sr * 2, sr * 2);
      }
    } else if (k === "sakura") {
      tumble(dt, nt, false);
    } else if (k === "leaves") {
      tumble(dt, nt, true);
    } else if (k === "fireflies") {
      var ffSprite = getGlowSprite(nt ? "224,255,135" : "170,160,40");
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.ph += p.pv * dt;
        p.vx += rnd(-0.04, 0.04); p.vy += rnd(-0.04, 0.04);
        p.vx = Math.max(-0.6, Math.min(0.6, p.vx)); p.vy = Math.max(-0.5, Math.min(0.5, p.vy));
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.x < -10) p.x = W + 10; else if (p.x > W + 10) p.x = -10;
        if (p.y < H * 0.15) p.vy = Math.abs(p.vy); else if (p.y > H + 5) p.vy = -Math.abs(p.vy);
        var glow = 0.25 + 0.75 * Math.pow(Math.max(0, Math.sin(p.ph)), 2);
        var R = p.r * 5;
        ctx.globalAlpha = glow * (nt ? 0.92 : 0.72);
        ctx.drawImage(ffSprite, p.x - R, p.y - R, R * 2, R * 2);
      }
    } else if (k === "fog") {
      var fgSprite = getFogSprite(nt);
      for (i = 0; i < parts.length; i++) {
        p = parts[i];
        p.x += p.v * dt; if (p.x - p.r > W) { p.x = -p.r; }
        ctx.globalAlpha = p.a;
        ctx.drawImage(fgSprite, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
      }
    } else if (k === "meteors") {
      if (now > nextEvt) { meteor(); if (Math.random() < 0.2) meteor(); nextEvt = now + rnd(1200, 4000); }
      ctx.lineCap = "round";
      for (i = fx.length - 1; i >= 0; i--) {
        p = fx[i];
        p.x += p.vx * dt; p.y += p.vy * dt; p.life -= 0.012 * dt;
        if (p.life <= 0 || p.x < -200 || p.y > H + 200) { fx.splice(i, 1); continue; }
        var sp = Math.sqrt(p.vx * p.vx + p.vy * p.vy), tx = p.x - p.vx / sp * p.len, ty = p.y - p.vy / sp * p.len;
        var mg = ctx.createLinearGradient(p.x, p.y, tx, ty);
        mg.addColorStop(0, nt ? "rgba(255,255,255,1)" : "rgba(255,250,235,1)");
        mg.addColorStop(0.3, nt ? "rgba(190,210,255,0.5)" : "rgba(255,220,170,0.45)");
        mg.addColorStop(1, "rgba(190,210,255,0)");
        ctx.globalAlpha = Math.min(1, p.life * 1.6) * (nt ? 1 : 0.85);
        ctx.strokeStyle = mg; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(p.x, p.y, 1.6, 0, 6.283); ctx.fill();
      }
    } else if (k === "mana" || k === "heal") {
      motes(dt, nt);
      if (k === "heal" && now > nextEvt) {   // 偶尔一道治愈光柱
        fx.push({ x: rnd(W * 0.1, W * 0.9), age: 0 }); nextEvt = now + rnd(2500, 5000);
      }
      for (i = fx.length - 1; i >= 0; i--) {
        p = fx[i]; p.age += dt / 60;
        if (p.age > 2.2) { fx.splice(i, 1); continue; }
        var ha = p.age < 0.6 ? p.age / 0.6 : 1 - (p.age - 0.6) / 1.6;
        var hg = ctx.createLinearGradient(p.x - 30, 0, p.x + 30, 0);
        hg.addColorStop(0, "rgba(170,255,170,0)"); hg.addColorStop(0.5, "rgba(210,255,190," + (0.28 * ha) + ")"); hg.addColorStop(1, "rgba(170,255,170,0)");
        ctx.fillStyle = hg; ctx.fillRect(p.x - 30, 0, 60, H);
      }
    } else if (k === "magic") {
      motes(dt, nt);
      if (now > nextEvt && fx.length < (mobile ? 2 : 3)) {
        var mr = mobile ? rnd(55, 105) : rnd(80, 150);
        fx.push({ x: rnd(mr * 0.6, W - mr * 0.6), y: rnd(H * 0.15, H * 0.9), r: mr, rot: rnd(0, 6.28),
          vr: rnd(0.004, 0.01) * (Math.random() < 0.5 ? -1 : 1), age: 0, hold: rnd(3, 5), tilt: Math.random() < 0.5 ? 1 : rnd(0.45, 0.7) });
        nextEvt = now + rnd(1800, 4000);
      }
      for (i = fx.length - 1; i >= 0; i--) {
        p = fx[i]; p.age += dt / 60; p.rot += p.vr * dt;
        if (!magicCircle(p, nt)) fx.splice(i, 1);
      }
      if (parts.length > count() + 40) parts.splice(0, parts.length - count() - 40);
    } else if (k === "teleport") {
      motes(dt, nt);
      if (now > nextEvt) { fx.push({ x: rnd(W * 0.3, W * 0.7), y: rnd(H * 0.35, H * 0.7), age: 0 }); nextEvt = now + rnd(9000, 15000); }
      for (i = fx.length - 1; i >= 0; i--) {
        p = fx[i]; p.age += dt / 60;
        if (p.age > 4) { fx.splice(i, 1); continue; }
        var e = p.age / 4, rr = Math.max(W, H) * (0.15 + 1.1 * e), ta = e < 0.25 ? e / 0.25 : 1 - (e - 0.25) / 0.75;
        var tg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr);
        tg.addColorStop(0, "rgba(255,255,255," + (0.36 * ta) + ")");
        tg.addColorStop(0.35, "rgba(255,200,225," + (0.2 * ta) + ")");
        tg.addColorStop(1, "rgba(255,200,225,0)");
        ctx.globalAlpha = nt ? 0.85 : 0.7; ctx.fillStyle = tg; ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = "rgba(255,230,245," + (0.6 * ta) + ")"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(p.x, p.y, rr * 0.55, 0, 6.283); ctx.stroke();
        ctx.globalAlpha = 1;
      }
    } else if (k === "fireworks") {
      if (now > nextEvt) { rocket(); nextEvt = now + rnd(900, 2400); }
      for (i = fx.length - 1; i >= 0; i--) {
        p = fx[i];
        if (p.t === "r") {
          p.y += p.vy * dt; p.vy *= Math.pow(0.985, dt);
          ctx.globalAlpha = 0.9; ctx.fillStyle = "hsl(" + p.hue + ",90%,80%)";
          ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, 6.283); ctx.fill();
          ctx.globalAlpha = 0.35; ctx.fillRect(p.x - 0.8, p.y, 1.6, 14);
          if (p.y <= p.ty || p.vy > -1.5) { fx.splice(i, 1); burst(p.x, p.y, p.hue); }
          continue;
        }
        p.vx *= Math.pow(0.975, dt); p.vy = p.vy * Math.pow(0.975, dt) + 0.045 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.life -= p.dec * dt;
        if (p.life <= 0) { fx.splice(i, 1); continue; }
        ctx.globalAlpha = Math.max(0, p.life) * (Math.random() < 0.08 ? 0.4 : 1);
        ctx.strokeStyle = p.c; ctx.lineWidth = 2.2; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(p.x - p.vx * 3.5, p.y - p.vy * 3.5); ctx.lineTo(p.x, p.y); ctx.stroke();
      }
      if (flash > 0) {
        ctx.globalAlpha = flash * (nt ? 0.12 : 0.06); ctx.fillStyle = "#fff6e0"; ctx.fillRect(0, 0, W, H);
        flash -= 0.03 * dt;
      }
    }
    ctx.globalAlpha = 1;
  }

  function start() {
    if (running || scene.kind === "none" || document.hidden) return;
    running = true; last = 0; raf = requestAnimationFrame(frame);
  }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }

  /* ---------- 天气小签 ---------- */
  var box, chip, menu, docked = false;
  function label(m) { for (var i = 0; i < MODES.length; i++) if (MODES[i][0] === m) return MODES[i][1]; return ""; }
  function syncBox(isOpen) {
    if (!box) return;
    box.className = "tsg-wx" + (docked ? " tsg-wx-docked" : "") + (isOpen ? " open" : "");
  }
  function dockChip() {
    if (!box) return;
    var tb = document.querySelector(".toolbar");
    if (tb) {
      docked = true;
      if (box.parentNode !== tb) tb.appendChild(box);
      syncBox(box.className.indexOf("open") >= 0);
    } else if (docked) {
      docked = false;
      if (box.parentNode !== document.body) document.body.appendChild(box);
      syncBox(box.className.indexOf("open") >= 0);
    }
  }

  function paintChip() {
    if (!chip) return;
    var t = (wx && !wx.error) ? wx.city + " " + wx.label + " " + Math.round(wx.temp) + "°" : "天气";
    if (perf === "off") t += " · 无动效";
    else if (perf === "eco") t += " · 省电";
    chip.firstChild.nodeValue = t;
    var bs = menu.getElementsByTagName("button");
    for (var i = 0; i < bs.length; i++) {
      var dm = bs[i].getAttribute("data-m");
      var dp = bs[i].getAttribute("data-p");
      if (dm) bs[i].className = dm === mode ? "on" : "";
      else if (dp) bs[i].className = dp === perf ? "on" : "";
    }
  }

  function makeChip() {
    box = document.createElement("div");
    box.className = "tsg-wx";
    chip = document.createElement("button");
    chip.type = "button"; chip.className = "tsg-wx-chip";
    chip.appendChild(document.createTextNode("天气"));
    chip.setAttribute("aria-label", "天气动效");
    menu = document.createElement("div");
    menu.className = "tsg-wx-menu";
    for (var i = 0; i < MODES.length; i++) {
      var b = document.createElement("button");
      b.type = "button"; b.setAttribute("data-m", MODES[i][0]);
      b.appendChild(document.createTextNode(MODES[i][1]));
      menu.appendChild(b);
    }
    var prow = document.createElement("div");
    prow.className = "tsg-wx-perf";
    var plbl = document.createElement("span");
    plbl.className = "tsg-wx-perf-lbl";
    plbl.appendChild(document.createTextNode("动效"));
    prow.appendChild(plbl);
    var pbtns = document.createElement("span");
    pbtns.className = "tsg-wx-perf-btns";
    for (var pi = 0; pi < PERF_OPTS.length; pi++) {
      var pb = document.createElement("button");
      pb.type = "button"; pb.setAttribute("data-p", PERF_OPTS[pi][0]);
      pb.appendChild(document.createTextNode(PERF_OPTS[pi][1]));
      pbtns.appendChild(pb);
    }
    prow.appendChild(pbtns);
    menu.appendChild(prow);
    box.appendChild(menu); box.appendChild(chip);
    document.body.appendChild(box);
    dockChip();
    if (window.__TSG && window.__TSG.onDomChange) {
      window.__TSG.onDomChange(dockChip, 120);
    } else if (window.MutationObserver) {
      var dockTimer = 0;
      new MutationObserver(function () {
        if (!dockTimer) dockTimer = setTimeout(function () { dockTimer = 0; dockChip(); }, 120);
      }).observe(document.getElementById("root") || document.body, { childList: true, subtree: true });
    } else {
      setInterval(dockChip, 1000);
    }
    chip.onclick = function (e) {
      e.stopPropagation();
      syncBox(box.className.indexOf("open") < 0);
    };
    menu.onclick = function (e) {
      e.stopPropagation();
      var tg = e.target || e.srcElement;
      while (tg && tg !== menu && tg.tagName !== "BUTTON") tg = tg.parentNode;
      if (!tg || tg === menu) return;
      var pVal = tg.getAttribute && tg.getAttribute("data-p");
      if (pVal) {
        perf = pVal;
        try { localStorage.setItem(KEY_PERF, pVal); } catch (er) {}
        resolve();
        return;
      }
      var m = tg.getAttribute && tg.getAttribute("data-m");
      if (!m) return;
      mode = m;
      try { localStorage.setItem(KEY_MODE, m); } catch (er) {}
      if (m !== "off" && perf === "off") {
        perf = "full";
        try { localStorage.setItem(KEY_PERF, "full"); } catch (er) {}
      }
      syncBox(false);
      resolve();
    };
    document.addEventListener("click", function () { syncBox(false); });
  }

  /* ---------- 拉天气 ---------- */
  function load() {
    try {
      var c = JSON.parse(localStorage.getItem(KEY_CACHE) || "null");
      if (c && c.t > Date.now() - 20 * 60000 && c.d) { wx = c.d; resolve(); return; }
    } catch (e) {}
    var x = new XMLHttpRequest();
    x.open("GET", "/grimoire-ops/weather", true);
    x.timeout = 10000;
    x.onload = function () {
      try {
        var d = JSON.parse(x.responseText);
        if (d && !d.error) {
          wx = d;
          try { localStorage.setItem(KEY_CACHE, JSON.stringify({ t: Date.now(), d: d })); } catch (e) {}
        }
      } catch (e) {}
      resolve();
    };
    x.onerror = x.ontimeout = function () { resolve(); };
    x.send();
  }

  // 主题切换日夜时（data-mode 变化）重新判定，比如夜里换流星
  var lastNight = null;
  function watchMode() {
    var n = night();
    if (n !== lastNight) { lastNight = n; resolve(); }
  }

  function init() {
    setup(); makeChip(); lastNight = night(); resolve(); load();
    setInterval(function () { if (!document.hidden) load(); }, 30 * 60000);
    if (window.MutationObserver) {
      new MutationObserver(watchMode).observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
    } else {
      setInterval(watchMode, 3000);
    }
  }

  window.__TSG_WX_API = {
    getPerf: function () { return perf; },
    setPerf: function (p) {
      if (p !== "full" && p !== "eco" && p !== "off") return;
      perf = p;
      try { localStorage.setItem(KEY_PERF, p); } catch (er) {}
      resolve();
    },
    getMode: function () { return mode; },
    setMode: function (m) {
      mode = m;
      try { localStorage.setItem(KEY_MODE, m); } catch (er) {}
      resolve();
    },
    strike: function () {
      if (scene.kind === "storm") { bolt = makeBolt(); flash = 1; }
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
