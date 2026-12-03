import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import vm from "node:vm";
import test from "node:test";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runThemeChecks } from "./check-theme.mjs";
import { minifyCss, minifyEs5 } from "./minify.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST_DIR = path.join(ROOT, "tasogare", "dist");
const ASSETS_DIR = path.join(DIST_DIR, "assets");
const SRC_DIR = path.join(ROOT, "src");

test("static theme checks pass cleanly", () => {
  const res = runThemeChecks();
  assert.deepEqual(res.errors, [], `Check errors: ${res.errors.join("; ")}`);
});

test("dist/index.html loads single hashed CSS & JS bundles and lightweight mobile wallpapers exist", () => {
  const html = fs.readFileSync(path.join(DIST_DIR, "index.html"), "utf8");
  const cssMatches = html.match(/\/assets\/tasogare-ext\.[a-f0-9]{8}\.min\.css/g) || [];
  const jsMatches = html.match(/\/assets\/tasogare-ext\.[a-f0-9]{8}\.min\.js/g) || [];
  assert.equal(cssMatches.length, 1, "Expected exactly 1 hashed ext CSS bundle");
  assert.equal(jsMatches.length, 1, "Expected exactly 1 hashed ext JS bundle");

  const cssFiles = fs.readdirSync(ASSETS_DIR).filter((f) => /^tasogare-.*\.css$/i.test(f));
  const jsFiles = fs.readdirSync(ASSETS_DIR).filter((f) => /^tasogare-.*\.js$/i.test(f));
  assert.equal(cssFiles.length, 1, `Expected 1 custom CSS file in dist/assets, found: ${cssFiles.join(",")}`);
  assert.equal(jsFiles.length, 1, `Expected 1 custom JS file in dist/assets, found: ${jsFiles.join(",")}`);

  const dayDesk = fs.statSync(path.join(DIST_DIR, "wallpaper-day.webp")).size;
  const dayMob = fs.statSync(path.join(DIST_DIR, "wallpaper-day-m.webp")).size;
  const nightDesk = fs.statSync(path.join(DIST_DIR, "wallpaper-night.webp")).size;
  const nightMob = fs.statSync(path.join(DIST_DIR, "wallpaper-night-m.webp")).size;
  assert.ok(dayMob < dayDesk, "Mobile day wallpaper should be smaller than desktop");
  assert.ok(nightMob < nightDesk, "Mobile night wallpaper should be smaller than desktop");

  const jsCode = fs.readFileSync(path.join(ASSETS_DIR, jsFiles[0]), "utf8");
  assert.ok(jsCode.includes("CPU 争抢"), "Bundled JS should display CPU 争抢");
  assert.ok(!jsCode.includes("超售"), "Bundled JS should no longer expose misleading 超售 label");
  assert.ok(jsCode.includes("__TSG_FX"), "Bundled JS should include Sakuga FX module");
  assert.ok(jsCode.includes("tsg-sq-legend"), "Bundled JS should include latency square legend");
  assert.ok(jsCode.includes("每月消费"), "Bundled JS should include dynamic monthly cost formatter");

  const cssCode = fs.readFileSync(path.join(ASSETS_DIR, cssFiles[0]), "utf8");
  assert.ok(cssCode.includes("#tsg-fx-canvas"), "Bundled CSS should style #tsg-fx-canvas");
  assert.ok(cssCode.includes(".tsg-sq-legend"), "Bundled CSS should style .tsg-sq-legend");
  assert.ok(cssCode.includes(".tsg-loss-bad"), "Bundled CSS should style .tsg-loss-bad");
  assert.ok(cssCode.includes(".tsg-card-pet"), "Bundled CSS should style .tsg-card-pet");
  assert.ok(!/tsg-wx-canvas[^}]*tsg-wx-perf/.test(cssCode), "Bundled CSS must not couple canvas with .tsg-wx-perf");

  assert.ok(!fs.existsSync(path.join(DIST_DIR, "mascot.webp")), "Open Edition must not ship mascot.webp");
  assert.ok(!fs.existsSync(path.join(DIST_DIR, "mascots")), "Open Edition must not ship mascots/ folder");
  for (const asset of [
    "magic-circle-v2.svg",
    "cursor-default.svg",
    "cursor-pointer.svg",
    "cursor-text.svg",
    "journal-cover-day.webp",
    "journal-cover-night.webp",
    "journal-spread.webp",
  ]) {
    const fp = path.join(DIST_DIR, asset);
    assert.ok(fs.existsSync(fp), `Missing required Open Edition asset ${asset}`);
  }
});

test("CSS & ES5 minifiers preserve critical tokens and syntax", () => {
  const sampleCss = `
    /* comment */
    .a :first-child { width: calc(100% - 230px); content: " \\2713"; background: url("data:image/svg+xml,%3Csvg/%3E"); }
    .card { color: #111; }
  `;
  const minCss = minifyCss(sampleCss);
  assert.ok(minCss.includes(".a :first-child{"), "Must keep descendant space before :first-child");
  assert.ok(minCss.includes("calc(100% - 230px)"), "Must keep spacing inside calc()");
  assert.ok(minCss.includes('content:" \\2713"'), "Must keep string literal verbatim");
  assert.ok(minCss.includes('url("data:image/svg+xml,%3Csvg/%3E")'), "Must keep data URI verbatim");

  const sampleJs = `
    /* header */
    function f(a, b) {
      var re = /(\\d+)\\s*(?:天|d)/i;
      var ratio = a / b;
      return re.test("3天") ? ratio + 1 : 0; // inline
    }
  `;
  const minJs = minifyEs5(sampleJs);
  assert.doesNotThrow(() => new vm.Script(minJs));
  assert.ok(minJs.includes("/(\\d+)\\s*(?:天|d)/i"), "Must preserve regex literal");
  assert.ok(minJs.includes("a/b"), "Must handle division cleanly");
});

function createMockDomEnv(fetchImpl) {
  const storage = new Map();
  const listeners = { dom: {}, doc: {}, win: {} };

  function makeClassList(elObj) {
    const getList = () => (elObj.className || "").trim().split(/\s+/).filter(Boolean);
    const setList = (arr) => { elObj.className = arr.join(" "); };
    return {
      add(...cls) {
        const s = new Set(getList());
        cls.forEach((c) => c && s.add(c));
        setList([...s]);
      },
      remove(...cls) {
        const s = new Set(getList());
        cls.forEach((c) => s.delete(c));
        setList([...s]);
      },
      contains(c) { return getList().includes(c); },
      toggle(c, force) {
        const has = this.contains(c);
        const on = force === undefined ? !has : !!force;
        if (on) this.add(c); else this.remove(c);
        return on;
      }
    };
  }

  function makeEl(tag) {
    const elObj = {
      tagName: String(tag || "div").toUpperCase(),
      nodeType: 1,
      id: "",
      _className: "",
      _textContent: "",
      nodeValue: "",
      attrs: {},
      style: { setProperty() {}, removeProperty() {} },
      children: [],
      parentNode: null,
      listeners: {},
      dataset: {},
      set className(v) { this._className = String(v || ""); },
      get className() { return this._className; },
      set textContent(v) {
        this._textContent = String(v ?? "");
        this.children = [];
      },
      get textContent() {
        if (this.children.length) return this.children.map((c) => c.textContent ?? c.nodeValue ?? "").join("");
        return this._textContent;
      },
      setAttribute(k, v) {
        this.attrs[k] = String(v);
        if (k === "data-mode") this.dataset.mode = String(v);
      },
      getAttribute(k) { return this.attrs[k] ?? null; },
      removeAttribute(k) { delete this.attrs[k]; },
      appendChild(ch) {
        ch.parentNode = this;
        this.children.push(ch);
        return ch;
      },
      insertBefore(ch, ref) {
        ch.parentNode = this;
        const idx = ref ? this.children.indexOf(ref) : -1;
        if (idx >= 0) this.children.splice(idx, 0, ch);
        else this.children.push(ch);
        return ch;
      },
      removeChild(ch) {
        const idx = this.children.indexOf(ch);
        if (idx >= 0) this.children.splice(idx, 1);
        ch.parentNode = null;
        return ch;
      },
      remove() {
        if (this.parentNode) this.parentNode.removeChild(this);
      },
      addEventListener(evt, fn) {
        (this.listeners[evt] = this.listeners[evt] || []).push(fn);
      },
      removeEventListener() {},
      dispatchEvent(evt) {
        if (evt.type === "click") {
          (listeners.doc.click || []).forEach((fn) => fn(evt));
        }
        const list = this.listeners[evt.type] || [];
        list.forEach((fn) => fn(evt));
      },
      click() {
        const e = { type: "click", target: this, preventDefault() {}, stopPropagation() {} };
        if (typeof this.onclick === "function") this.onclick(e);
        this.dispatchEvent(e);
      },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const matchOne = (node) => {
          if (!sel) return false;
          if (sel.startsWith(".")) {
            const cls = sel.slice(1).split(".")[0];
            return node.classList.contains(cls);
          }
          if (sel.startsWith("#")) return node.id === sel.slice(1);
          return node.tagName.toLowerCase() === sel.toLowerCase();
        };
        const walk = (node) => {
          for (const ch of node.children || []) {
            if (ch.nodeType === 1) {
              if (matchOne(ch)) out.push(ch);
              walk(ch);
            }
          }
        };
        const parts = sel.replace(":scope > ", "").trim().split(/\s+/);
        if (parts.length === 1) {
          sel = parts[0];
          walk(this);
          return out;
        }
        // Handle simple 2-part `.a .b`
        const roots = this.querySelectorAll(parts[0]);
        roots.forEach((r) => out.push(...r.querySelectorAll(parts[1])));
        return out;
      },
      getElementsByTagName(t) { return this.querySelectorAll(t); },
      closest(sel) {
        let cur = this;
        const cls = sel.startsWith(".") ? sel.slice(1) : null;
        while (cur && cur.nodeType === 1) {
          if (cls ? cur.classList.contains(cls) : cur.tagName.toLowerCase() === sel) return cur;
          cur = cur.parentNode;
        }
        return null;
      },
      get nextSibling() {
        if (!this.parentNode) return null;
        const idx = this.parentNode.children.indexOf(this);
        return this.parentNode.children[idx + 1] || null;
      },
      get firstChild() { return this.children[0] || null; },
      offsetWidth: 80,
      getContext() {
        return {
          setTransform() {}, clearRect() {}, fillRect() {}, strokeRect() {},
          beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
          bezierCurveTo() {}, closePath() {}, arc() {}, stroke() {}, fill() {},
          save() {}, restore() {}, translate() {}, rotate() {}, scale() {},
          drawImage() {}, strokeText() {}, fillText() {},
          createRadialGradient() { return { addColorStop() {} }; }
        };
      },
      getBoundingClientRect() { return { left: 10, top: 10, width: 100, height: 30 }; }
    };
    elObj.classList = makeClassList(elObj);
    return elObj;
  }

  const htmlEl = makeEl("html");
  htmlEl.setAttribute("data-mode", "day");
  const bodyEl = makeEl("body");
  const rootEl = makeEl("div");
  rootEl.id = "root";
  const toolbarEl = makeEl("div");
  toolbarEl.className = "toolbar";
  const regionChip = makeEl("button");
  regionChip.className = "chip chip-on";
  regionChip.textContent = "全部";
  toolbarEl.appendChild(regionChip);
  rootEl.appendChild(toolbarEl);

  const statsEl = makeEl("div");
  statsEl.className = "stats";
  const regionStat = makeEl("div");
  regionStat.className = "stat";
  const regionLbl = makeEl("div");
  regionLbl.className = "stat-label";
  regionLbl.textContent = "地区";
  const regionVal = makeEl("div");
  regionVal.className = "stat-value";
  regionVal.textContent = "2";
  regionStat.appendChild(regionLbl);
  regionStat.appendChild(regionVal);
  statsEl.appendChild(regionStat);
  rootEl.appendChild(statsEl);

  const btBtn = makeEl("button");
  btBtn.className = "bt-btn";
  btBtn.textContent = "检测线路";
  rootEl.appendChild(btBtn);

  const mascotEl = makeEl("button");
  mascotEl.className = "mascot";
  const mascotImg = makeEl("img");
  mascotEl.appendChild(mascotImg);
  rootEl.appendChild(mascotEl);
  bodyEl.appendChild(rootEl);
  htmlEl.appendChild(bodyEl);

  const document = {
    readyState: "complete",
    hidden: false,
    documentElement: htmlEl,
    body: bodyEl,
    createElement: (t) => makeEl(t),
    createTextNode: (txt) => ({
      nodeType: 3,
      nodeValue: String(txt ?? ""),
      get textContent() { return this.nodeValue; },
      set textContent(v) { this.nodeValue = String(v ?? ""); }
    }),
    createDocumentFragment: () => makeEl("fragment"),
    getElementById: (id) => (id === "root" ? rootEl : htmlEl.querySelector("#" + id)),
    querySelector: (s) => htmlEl.querySelector(s),
    querySelectorAll: (s) => htmlEl.querySelectorAll(s),
    addEventListener(e, fn) { (listeners.doc[e] = listeners.doc[e] || []).push(fn); }
  };

  let rafId = 1;
  const timers = [];
  const win = {
    document,
    navigator: { language: "zh-CN" },
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
    location: { search: "", pathname: "/", origin: "http://127.0.0.1:4173" },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v))
    },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: () => ++rafId,
    cancelAnimationFrame: () => {},
    addEventListener(e, fn) { (listeners.win[e] = listeners.win[e] || []).push(fn); },
    setTimeout(fn, ms) {
      const id = timers.length + 1;
      timers.push(globalThis.setTimeout(fn, ms));
      return id;
    },
    clearTimeout() {},
    setInterval() { return 0; },
    fetch: fetchImpl,
    XMLHttpRequest: class {
      open() {}
      send() {
        this.responseText = JSON.stringify({ city: "示例城市", label: "晴", temp: 16, kind: "clear", level: 1 });
        if (this.onload) this.onload();
      }
    },
    Promise, Date, Math, JSON, Object, Array, String, Number, parseInt, parseFloat, isNaN, encodeURIComponent, console
  };
  win.window = win;
  return { win, htmlEl, rootEl, document, storage, regionStat, regionLbl, regionVal, regionChip, btBtn, cleanup: () => timers.forEach(globalThis.clearTimeout) };
}

test("bundled ES5 script runs in sandbox: motion presets + weather + FX + cost + ops retry", async () => {
  const jsFiles = fs.readdirSync(ASSETS_DIR).filter((f) => /^tasogare-ext\.[a-f0-9]{8}\.min\.js$/i.test(f));
  assert.equal(jsFiles.length, 1);
  const bundleCode = fs.readFileSync(path.join(ASSETS_DIR, jsFiles[0]), "utf8");

  let failOps = true;
  let nodesFetches = 0;
  const mockNodes = [
    { uuid: "n1", name: "HK-Edge", price: 10, currency: "$", billing_cycle: 30 },
    { uuid: "n2", name: "JP-Edge", price: 120, currency: "￥", billing_cycle: 365 }
  ];
  const mockFetch = async (url) => {
    if (failOps && url.startsWith("/grimoire-ops/")) {
      return { ok: false, status: 503, json: async () => ({ error: "unavailable" }) };
    }
    if (url === "/api/me") return { ok: true, status: 200, json: async () => ({ logged_in: false }) };
    if (url === "/api/nodes") {
      nodesFetches += 1;
      return { ok: true, status: 200, json: async () => ({ status: "success", data: mockNodes }) };
    }
    if (url === "/api/task/ping") return { ok: true, status: 200, json: async () => ({ status: "success", data: [] }) };
    if (url === "/api/rpc2") return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: 1, result: {} }) };
    return { ok: true, status: 200, json: async () => ({ nodes: {} }) };
  };

  const env = createMockDomEnv(mockFetch);
  try {
    vm.runInNewContext(bundleCode, env.win, { filename: jsFiles[0] });
    assert.ok(env.win.__TSG, "__TSG bus should be initialized");
    assert.ok(env.win.__TSG_WX_API, "__TSG_WX_API should be initialized");
    assert.ok(env.win.__TSG_FX, "__TSG_FX should be initialized");
    assert.equal(env.win.__TSG_PETS, undefined, "Open Edition disables card mascot sprites");
    assert.equal(env.win.__TSG_WARDROBE, undefined, "Open Edition disables character wardrobe");

    // Motion preset & weather chip text switching (no redundant mode suffix in chip)
    env.win.__TSG_WX_API.setMode("storm");
    const wxChip = env.document.querySelector(".tsg-wx-chip");
    assert.ok(wxChip, "Weather chip should be created");
    assert.ok(!wxChip.textContent.includes(" · 雷雨"), "Weather chip should omit mode name suffix");
    assert.equal(typeof env.win.__TSG_WX_API.strike, "function", "Storm strike() helper must exist");
    env.win.__TSG_WX_API.strike();

    env.win.__TSG_WX_API.setPerf("eco");
    assert.ok(env.htmlEl.classList.contains("tsg-wx-eco"), "eco preset sets html.tsg-wx-eco");
    assert.equal(env.storage.get("tsg-wx-perf"), "eco");
    assert.ok(wxChip.textContent.includes(" · 省电"), "Weather chip retains perf suffix in eco mode");

    env.win.__TSG_WX_API.setPerf("off");
    assert.ok(env.htmlEl.classList.contains("tsg-wx-noanim"), "off preset sets html.tsg-wx-noanim");
    assert.equal(env.storage.get("tsg-wx-perf"), "off");
    assert.ok(wxChip.textContent.includes(" · 无动效"), "Weather chip retains noanim suffix in off mode");

    // Disabled FX when perf === "off"
    env.btBtn.click();
    assert.ok(!env.btBtn.classList.contains("tsg-fx-hit"), "Sakuga FX must stay inactive when perf is off");

    env.win.__TSG_WX_API.setPerf("full");
    assert.ok(!env.htmlEl.classList.contains("tsg-wx-eco"));
    assert.ok(!env.htmlEl.classList.contains("tsg-wx-noanim"));

    // Enabled FX on .bt-btn and .toolbar .chip
    env.btBtn.click();
    assert.ok(env.document.querySelector("#tsg-fx-canvas"), "Sakuga canvas #tsg-fx-canvas should mount on click");
    assert.ok(env.btBtn.classList.contains("tsg-fx-hit"), ".bt-btn should receive .tsg-fx-hit");
    assert.ok(env.btBtn.classList.contains("tsg-fx-pop"), ".bt-btn should receive .tsg-fx-pop");
    env.regionChip.click();
    assert.ok(env.regionChip.classList.contains("tsg-fx-pop"), ".toolbar .chip should receive .tsg-fx-pop");

    // Wait for initial boot fetches to settle under failing /grimoire-ops/*
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(env.regionLbl.textContent, "每月消费", "Region stat should dynamically become 每月消费");
    assert.ok(/^¥[\d,]+\.\d$/.test(env.regionVal.textContent), `Dynamic monthly cost should format ¥x.x (saw ${env.regionVal.textContent})`);
    assert.ok((env.regionStat.getAttribute("title") || "").includes("HK-Edge"), "Dynamic cost tooltip should include node names");
    assert.ok(nodesFetches <= 1, `Should not trigger repeated /api/nodes fetches (saw ${nodesFetches})`);

    const errBar = env.document.querySelector(".hx-err-bar");
    assert.ok(errBar, "Ops failure banner .hx-err-bar should appear when /grimoire-ops/* fails");
    assert.ok(errBar.textContent.includes("重试"), "Failure banner should include retry button");

    // Recover ops endpoints & trigger Retry
    failOps = false;
    const retryBtn = errBar.querySelector(".hx-err-retry");
    retryBtn.click();
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(env.document.querySelector(".hx-err-bar"), null, "Error banner should clear once ops endpoints recover");
  } finally {
    env.cleanup();
  }
});

function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString("utf8") });
      });
    });
    req.on("error", reject);
  });
}

test("preview-server serves dist assets (200 OK) and simulates fail-ops (503 -> 200)", async () => {
  const port = 4198;
  const proc = spawn("python3", [path.join(ROOT, "preview-server.py"), String(port)], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"]
  });

  try {
    // Wait until server accepts connections
    let ready = false;
    for (let i = 0; i < 30; i++) {
      try {
        const r = await httpGet(`http://127.0.0.1:${port}/`);
        if (r.status === 200) {
          ready = true;
          const html = r.text;
          const refs = [...html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)=["'](\/[^"'?#]+)(?:\?[^"']*)?["']/gi)].map((m) => m[1]);
          for (const rel of refs) {
            const ar = await httpGet(`http://127.0.0.1:${port}${rel}`);
            assert.equal(ar.status, 200, `Asset ${rel} must return 200`);
          }
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(ready, "preview-server.py did not start in time");

    for (const ep of ["/grimoire-ops/routes", "/grimoire-ops/ipq", "/grimoire-ops/health", "/grimoire-ops/upstream", "/grimoire-ops/weather"]) {
      const r = await httpGet(`http://127.0.0.1:${port}${ep}`);
      assert.equal(r.status, 200, `${ep} should return 200`);
    }

    await httpGet(`http://127.0.0.1:${port}/_mock/fail-ops?ops=routes,health`);
    const rFail = await httpGet(`http://127.0.0.1:${port}/grimoire-ops/routes`);
    assert.equal(rFail.status, 503, "/grimoire-ops/routes should return 503 during fail-ops simulation");

    await httpGet(`http://127.0.0.1:${port}/_mock/fail-ops?ops=`);
    const rOk = await httpGet(`http://127.0.0.1:${port}/grimoire-ops/routes`);
    assert.equal(rOk.status, 200, "/grimoire-ops/routes should return 200 after clearing fail-ops");
  } finally {
    proc.kill("SIGTERM");
  }
});
