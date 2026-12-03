(function() {
  "use strict"; if (window.__TSG)return; var CITIES = ["\u5c71\u4e1c", "\u5317\u4eac", "\u4e0a\u6d77", "\u5e7f\u5dde"]; var CITY_KEY = "tsg-bt-city"; var DEFS = {
    me: {
      url: "/api/me", opt: {
        credentials: "same-origin", cache: "no-store"}, ttl: 60000}, nodes: {
      url: "/api/nodes", opt: null, ttl: 300000}, tasks: {
      url: "/api/task/ping", opt: null, ttl: 300000}, ping: {
      url: "/api/rpc2", opt: {
        method: "POST", headers: {
          "Content-Type": "application/json"}, body: JSON.stringify( {
          jsonrpc: "2.0", id: 1, method: "common:getNodesLatestStatus"})
      }, ttl: 15000
    }, routes: {
      url: "/grimoire-ops/routes", opt: {
        cache: "no-store"}, ttl: 60000}, ipq: {
      url: "/grimoire-ops/ipq", opt: {
        cache: "no-store"}, ttl: 60000}, health: {
      url: "/grimoire-ops/health", opt: {
        cache: "no-store"}, ttl: 60000}, upstream: {
      url: "/grimoire-ops/upstream", opt: {
        cache: "no-store"}, ttl: 300000}
  }; var cache = {}; var inflight = {}; var statusMap = {}; var OPS_KEYS = ["routes", "ipq", "health", "upstream"]; var listeners = {}; var domSubs = []; var modalStack = []; var observerBooted = false; var pollingBooted = false; var traceOpener = null; function on(evt, fn) {
    if (!evt || typeof fn !== "function")return; if (!listeners[evt])listeners[evt] = []; if (listeners[evt].indexOf(fn)<0)listeners[evt].push(fn);
  }
  function emit(evt, payload) {
    var list = listeners[evt]; if (!list || !list.length)return; for (var i = 0; i<list.length; i++) {
      try {
        list[i](payload);
      } catch (e) {}
    }
  }
  function fetchJson(u, opt) {
    return fetch(u, opt || undefined).then(function(r) {
      return r.json().then(function(j) {
        return {
          status: r.status, ok: r.ok, body: j};
      }, function() {
        return {
          status: r.status, ok: r.ok, body: null};
      });
    }).catch (function() {
      return {
        status: 0, ok: false, body: null};
    });
  }
  function validPayload(key, res) {
    if (!res || !res.ok || !res.body)return false; if (key === "routes" || key === "ipq" || key === "health" || key === "upstream") {
      return!!res.body.nodes;
    }
    return true;
  }
  function getStatus() {
    var failed = [], mapCopy = {}, i, k, s; for (k in statusMap) {
      if (Object.prototype.hasOwnProperty.call(statusMap, k)) {
        s = statusMap[k]; mapCopy[k] = {
          ok: s.ok, status: s.status, at: s.at, fails: s.fails};
      }
    }
    for (i = 0; i<OPS_KEYS.length; i++) {
      k = OPS_KEYS[i]; if (statusMap[k] && !statusMap[k].ok)failed.push(k);
    }
    return {
      opsFailed: failed, map: mapCopy};
  }
  function get(key, force) {
    var def = DEFS[key]; if (!def)return Promise.resolve(null); var hit = cache[key]; if (!force && hit && (Date.now()-hit.ts)<def.ttl) {
      return Promise.resolve(hit.data);
    }
    if (!force && inflight[key])return inflight[key]; var p = fetchJson(def.url, def.opt).then(function(res) {
      delete inflight[key]; var prev = statusMap[key] || {
        ok: true, fails: 0}; if (validPayload(key, res)) {
        cache[key] = {
          ts: Date.now(), data: res.body}; statusMap[key] = {
          ok: true, status: res.status || 200, at: Date.now(), fails: 0}; if (!prev.ok)emit("status", getStatus()); emit("data:"+key, res.body); return res.body;
      }
      statusMap[key] = {
        ok: false, status: res && res.status?res.status: 0, at: Date.now(), fails: (prev.fails || 0)+1
      }; emit("status", getStatus()); return hit?hit.data: null;
    }); inflight[key] = p; return p;
  }
  function refreshOps() {
    var arr = []; for (var i = 0; i<OPS_KEYS.length; i++)arr.push(get(OPS_KEYS[i], true)); arr.push(get("nodes", true)); arr.push(get("ping", true)); return Promise.all(arr);
  }
  function peek(key) {
    return cache[key]?cache[key].data: null;
  }
  var OWN_RE = /\b(bt-panel|ipq-panel|hx-health|hx-up|hx-alert|hx-fdrop|hx-err-bar|hx-empty-state|hx-bar-unlim|hx-exp-tag|hx-edit-btn|hx-cmp-btn|hx-chg-btn|tsg-wx|tsg-sq-legend|tsg-card-pet|tsg-wd-back|bubble|bt-act|hx-back|bt-pop-back|tsg-book-ui)\b/; function isOwnNode(node) {
    if (!node || node.nodeType !== 1)return false; return OWN_RE.test(node.className || "");
  }
  function isOwnMutation(mut) {
    var t = mut.target; if (t && t.closest && (t.closest(".bt-panel") || t.closest(".ipq-panel") || t.closest(".hx-health") || t.closest(".hx-up") || t.closest(".hx-alert") || t.closest(".hx-fdrop") || t.closest(".hx-err-bar") || t.closest(".hx-empty-state") || t.closest(".hx-bar-unlim") || t.closest(".hx-exp-tag") || t.closest(".hx-edit-btn") || t.closest(".hx-cmp-btn") || t.closest(".hx-chg-btn") || t.closest(".tsg-wx") || t.closest(".tsg-sq-legend") || t.closest(".tsg-card-pet") || t.closest(".tsg-wd-back") || t.closest(".tsg-book-ui") || t.closest(".bubble")))return true; if (mut.type === "childList") {
      var a = mut.addedNodes, r = mut.removedNodes, i, anyOwn = false; for (i = 0; i<a.length; i++) {
        if (!isOwnNode(a[i]))return false; anyOwn = true;
      }
      for (i = 0; i<r.length; i++) {
        if (!isOwnNode(r[i]))return false; anyOwn = true;
      }
      if (anyOwn)return true;
    }
    return false;
  }
  function triggerDomSubs() {
    if (document.hidden)return; for (var i = 0; i<domSubs.length; i++) {
      (function(sub) {
        clearTimeout(sub.timer); sub.timer = setTimeout(function() {
          try {
            sub.fn();
          } catch (e) {}
        }, sub.delay);
      })(domSubs[i]);
    }
  }
  function ensureObserver() {
    if (observerBooted)return; var root = document.getElementById("root"); if (!root)return; observerBooted = true; if (window.MutationObserver) {
      new MutationObserver(function(list) {
        for (var i = 0; i<list.length; i++) {
          if (isOwnMutation(list[i]))continue; triggerDomSubs(); return;
        }
      }).observe(root, {
        childList: true, subtree: true});
    }
  }
  function onDomChange(fn, delayMs) {
    if (typeof fn !== "function")return; var d = delayMs != null?Math.max(delayMs, 120): 160; domSubs.push( {
      fn: fn, delay: d, timer: 0}); ensureObserver();
  }
  function syncBodyLocks() {
    var root = document.documentElement; var active = {}; for (var i = 0; i<modalStack.length; i++) {
      if (modalStack[i].cls)active[modalStack[i].cls] = true;
    }
    var known = ["hx-lock", "bt-lock", "tsg-wd-lock"]; for (var k = 0; k<known.length; k++) {
      root.classList.toggle(known[k], !!active[known[k]]);
    }
  }
  function modalKey(e) {
    var top = modalStack[modalStack.length-1]; if (!top || e.defaultPrevented)return; if (e.key === "Escape" || e.keyCode === 27) {
      e.preventDefault(); top.closeFn(); return;
    }
    if (e.key !== "Tab" && e.keyCode !== 9)return; var panel = top.panel; var controls = panel.querySelectorAll("button, [href], input, select, textarea, [tabindex]"); var first = null, last = null; for (var i = 0; i<controls.length; i++) {
      var control = controls[i]; if (control.disabled || control.tabIndex<0 || !control.getClientRects().length)continue; if (!first)first = control; last = control;
    }
    var active = document.activeElement; if (!first || active === panel || !panel.contains(active) || active === (e.shiftKey?first: last)) {
      e.preventDefault(); (e.shiftKey?last || panel: first || panel).focus();
    }
  }
  document.addEventListener("keydown", modalKey); var modalLock = {
    open: function(id, closeFn, lockCls, panel, origin) {
      this.close(id); var previous = modalStack[modalStack.length-1]; if (previous)previous.panel.removeAttribute("aria-modal"); panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true"); panel.setAttribute("tabindex", "-1"); modalStack.push( {
        id: id, closeFn: closeFn, cls: lockCls, panel: panel, origin: origin || document.activeElement
      }); syncBodyLocks(); if (panel.focus)panel.focus();
    }, close: function(id) {
      for (var i = modalStack.length-1; i >= 0; i--) {
        var modal = modalStack[i]; if (modal.id !== id)continue; var wasTop = i === modalStack.length-1; modalStack.splice(i, 1); syncBodyLocks(); if (!wasTop)return; var top = modalStack[modalStack.length-1]; if (top)top.panel.setAttribute("aria-modal", "true"); var origin = modal.origin; if (origin && origin.focus && origin.getClientRects && origin.getClientRects().length && (!top || top.panel.contains(origin)))origin.focus(); else if (top && top.panel.focus)top.panel.focus(); return;
      }
    }, has: function(id) {
      for (var i = 0; i<modalStack.length; i++) {
        if (modalStack[i].id === id)return true;
      }
      return false;
    }
  }; function curCity() {
    try {
      var c = localStorage.getItem(CITY_KEY); return CITIES.indexOf(c) >= 0?c: CITIES[0];
    } catch (e) {
      return CITIES[0];
    }
  }
  function setCity(c) {
    if (CITIES.indexOf(c)<0)return; try {
      localStorage.setItem(CITY_KEY, c);
    } catch (e) {}
    emit("city", c);
  }
  function startPolling() {
    if (pollingBooted)return; pollingBooted = true; var JOBS = [ {
      keys: ["ping"], interval: 30000}, {
      keys: ["routes", "health"], interval: 300000}, {
      keys: ["nodes", "tasks", "ipq"], interval: 600000}, {
      keys: ["upstream"], interval: 3600000}]; JOBS.forEach(function(job) {
      setInterval(function() {
        if (document.hidden)return; for (var i = 0; i<job.keys.length; i++)get(job.keys[i], true);
      }, job.interval);
    }); document.addEventListener("visibilitychange", function() {
      if (document.hidden)return; triggerDomSubs(); var now = Date.now(); for (var i = 0; i<JOBS.length; i++) {
        var job = JOBS[i]; for (var k = 0; k<job.keys.length; k++) {
          var key = job.keys[k]; var hit = cache[key]; if (!hit || (now-hit.ts) >= job.interval)get(key, true);
        }
      }
    });
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag); if (cls)e.className = cls; if (text != null)e.textContent = text; return e;
  }
  function focusCard(name) {
    if (!name)return; if (window.__TSG_BOOK && window.__TSG_BOOK.showNode(name))return; var cards = document.querySelectorAll(".card"); for (var i = 0; i<cards.length; i++) {
      var nm = cards[i].querySelector(".card-name"); if (nm && (nm.textContent || "").trim() === name) {
        cards[i].classList.remove("hx-card-hidden"); if (cards[i].scrollIntoView) {
          cards[i].scrollIntoView( {
            behavior: "smooth", block: "center"});
        }
        cards[i].classList.remove("hx-card-flash"); void cards[i].offsetWidth; cards[i].classList.add("hx-card-flash"); setTimeout((function(card) {
          return function() {
            card.classList.remove("hx-card-flash");
          };
        })(cards[i]), 1600); return;
      }
    }
  }
  function boot() {
    ensureObserver(); startPolling();
  }
  if (document.readyState === "loading")document.addEventListener("DOMContentLoaded", boot); else boot(); window.__TSG = {
    CITIES: CITIES, el: el, fetchJson: fetchJson, get: get, peek: peek, getStatus: getStatus, refreshOps: refreshOps, on: on, emit: emit, onDomChange: onDomChange, modalLock: modalLock, curCity: curCity, setCity: setCity, focusCard: focusCard, setTraceOpener: function(fn) {
      traceOpener = fn;
    }, openTrace: function(rt, dir, car, extra, ctx, origin) {
      if (typeof traceOpener === "function")traceOpener(rt, dir, car, extra, ctx, origin);
    }
  };
})();
