(function() {
  "use strict"; var bus = window.__TSG; var SORT_KEY = "tsg-book-sort"; var SORT_OPTIONS = [["default", "默认"], ["status", "异常优先"], ["latency", "按延迟"], ["group", "按分组"]]; var VALID_SORTS = {
    default: 1, status: 1, latency: 1, group: 1}; var sortMode = "default"; try {
    var savedSort = window.localStorage?window.localStorage.getItem(SORT_KEY): ""; if (savedSort && VALID_SORTS[savedSort])sortMode = savedSort;
  } catch (e) {}
  var root, toolbar, cardsHost, ui, timer = 0; var state, navKey = "", indexKey = "", entryKey = "", coverKey = ""; var pendingFocus = null; var turnTimer = 0; var sampledCard = null; var lastDirectoryNode = ""; var bypassCardClick = false; var lastSortedVisible = []; var wideBook; var measuredCard = null; var diagnostics = [ {
    key: "health", title: "宿主体检", panel: ".hx-health", open: "is-open"}, {
    key: "upstream", title: "上游网络", panel: ".hx-up", open: "is-open"}, {
    key: "alert", title: "线路变动", panel: ".hx-alert", open: "is-open"}, {
    key: "ip", title: "IP 能力", panel: ".ipq-panel", open: "open", trigger: ".ipq-head"}]; function el(tag, cls, text) {
    return bus.el(tag, cls, text);
  }
  function text(node, selector) {
    var match = node && node.querySelector(selector); return match?match.textContent.trim().replace(/\s+/g, " "): "";
  }
  function replaceText(node, value) {
    if (node && node.textContent !== value)node.textContent = value;
  }
  function clear(node) {
    node.textContent = "";
  }
  function queryParts() {
    return window.location.search.slice(1).split("&").filter(Boolean);
  }
  function readState() {
    var params = {}; queryParts().forEach(function(part) {
      var offset = part.indexOf("="); if (offset<0)return; var key = part.slice(0, offset); if (key !== "view" && key !== "node")return; try {
        params[key] = decodeURIComponent(part.slice(offset+1));
      } catch (e) {}
    }); if (params.view === "cards")return {
      view: "", name: ""}; if (params.view === "book") {
      return {
        view: params.node?"node": "directory", name: params.node || ""};
    }
    return {
      view: "cover", name: ""};
  }
  function url(view, name) {
    var parts = queryParts().filter(function(part) {
      return!/^(?:view|node)=/.test(part);
    }); if (!view) {
      parts.push("view=cards");
    } else if (view !== "cover") {
      parts.push("view=book"); if (view === "node")parts.push("node="+encodeURIComponent(name));
    }
    return window.location.pathname+(parts.length?"?"+parts.join("&"): "")+window.location.hash;
  }
  function focus(node, preserveScroll) {
    if (!node)return; if (node.tagName !== "A" && node.tagName !== "BUTTON") {
      node.setAttribute("tabindex", "-1");
    }
    if (preserveScroll) {
      try {
        node.focus( {
          preventScroll: true}); return;
      } catch (e) {}
    }
    node.focus();
  }
  function motionAllowed() {
    return(!document.documentElement.classList.contains("tsg-wx-noanim") && !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches));
  }
  function turnLeaf() {
    if (!cardsHost || !motionAllowed())return; var host = cardsHost; window.clearTimeout(turnTimer); host.classList.remove("tsg-book-turning"); void host.offsetWidth; host.classList.add("tsg-book-turning"); turnTimer = window.setTimeout(function() {
      host.classList.remove("tsg-book-turning");
    }, 220);
  }
  function navigate(view, name, restore) {
    var turning = state.view === "node" && view === "node" && state.name !== name; if (turning && sampledCard && sampledCard.hasAttribute("data-tsg-book-detail")) {
      closeDiagnosticPage(sampledCard);
    }
    if (view === "node")lastDirectoryNode = name; var next = url(view, name); if (!window.history.pushState) {
      window.location.href = next; return;
    }
    if (next !== window.location.pathname+window.location.search+window.location.hash) {
      window.history.pushState(null, "", next);
    }
    state = readState(); pendingFocus = {
      restore: restore}; window.scrollTo(0, 0); sync(); if (turning)turnLeaf();
  }
  function link(label, cls, view, name, restore) {
    var a = el("a", cls, label); a.href = url(view, name); a.addEventListener("click", function(e) {
      if (e.button>0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)return; e.preventDefault(); navigate(view, name, restore);
    }); return a;
  }
  function number(n) {
    return n<10?"0"+n: String(n);
  }
  function nodeCatalog() {
    var cached = bus.peek("nodes"); return cached && Array.isArray(cached.data)?cached.data: [];
  }
  function measurements(metadata, card, latest) {
    var hasOnlineStatus = latest && typeof latest.online === "boolean"; var offline = hasOnlineStatus?!latest.online: card && card.classList.contains("is-offline"); if (offline)return {
      status: "offline", median: 0}; if (!card && !hasOnlineStatus)return {
      status: "unknown", median: 0}; var readings = metadata && bus.lineReadings?bus.lineReadings(metadata.uuid): []; var values = []; var warning = !!(card && card.querySelector(".hx-alert.is-bad")); readings.forEach(function(reading) {
      if (!reading)return; var value = Number(reading.avg); if (value>0)values.push(value); if (value <= 0 || reading.loss >= 10)warning = true;
    }); values.sort(function(a, b) {
      return a-b;
    }); var median = values.length
    ?Math.round((values[(values.length-1)>>1]+values[values.length>>1])/2)
    : 0; return {
      status: warning?"warn": "online", median: median};
  }
  function models(catalog, statuses) {
    var byName = Object.create(null); catalog.forEach(function(node) {
      byName[node.name] = node;
    }); var all = []; if (!cardsHost || !root.contains(cardsHost))return all; var cards = cardsHost.querySelectorAll(".card"); for (var i = 0; i<cards.length; i++) {
      var card = cards[i]; var name = text(card, ".card-name"); if (!name)continue; var metadata = byName[name]; var observed = measurements(metadata, card, statuses && metadata && statuses[metadata.uuid]); var expiry = text(card, ".hx-exp-tag, .hx-exp-urgent, .hx-exp-warn"); var flag = card.querySelector(".flag-chip img"); var pet = card.querySelector(".tsg-card-pet img"); all.push( {
        card: card, index: all.length, name: name, group: (metadata && metadata.group) || "", cores: (metadata && Number(metadata.cpu_cores)) || 0, system: text(card, ".card-sub"), status: observed.status, expiry: expiry, median: observed.median, flag: flag && flag.getAttribute("src"), pet: pet && pet.getAttribute("src"), hidden: card.classList.contains("hx-card-hidden")
      });
    }
    return all;
  }
  function coverModels(catalog, cardModels, statuses) {
    var byName = Object.create(null); cardModels.forEach(function(node) {
      byName[node.name] = node;
    }); var result = catalog.map(function(node) {
      var cardModel = byName[node.name]; delete byName[node.name]; if (cardModel)return cardModel; var observed = measurements(node, null, statuses && statuses[node.uuid]); return {
        name: node.name, status: observed.status};
    }); return result.concat(Object.keys(byName).map(function(name) {
      return byName[name];
    }));
  }
  function sortModels(list) {
    var out = list.slice(); if (sortMode === "default")return out; var statusRank = {
      offline: 0, warn: 1, online: 2}; out.sort(function(a, b) {
      if (sortMode === "status") {
        var ra = statusRank[a.status]; var rb = statusRank[b.status]; if (ra !== rb)return ra-rb; var la = a.median>0?a.median: 999999; var lb = b.median>0?b.median: 999999; if (la !== lb)return la-lb; return a.index-b.index;
      }
      if (sortMode === "latency") {
        var oa = a.status === "offline"?2: a.median>0?0: 1; var ob = b.status === "offline"?2: b.median>0?0: 1; if (oa !== ob)return oa-ob; if (oa === 0 && a.median !== b.median)return a.median-b.median; return a.index-b.index;
      }
      if (sortMode === "group") {
        var pa = !a.group || a.group === "探针"; var pb = !b.group || b.group === "探针"; if (pa !== pb)return pa?1: -1; if (a.group !== b.group)return a.group<b.group?-1: 1; if (a.name !== b.name)return a.name<b.name?-1: 1; return a.index-b.index;
      }
      return a.index-b.index;
    }); return out;
  }
  function preferredNodeName(sortedVisible) {
    if (!sortedVisible || !sortedVisible.length)return""; if (lastDirectoryNode) {
      for (var i = 0; i<sortedVisible.length; i++) {
        if (sortedVisible[i].name === lastDirectoryNode)return lastDirectoryNode;
      }
    }
    return sortedVisible[0].name;
  }
  function indicator(model) {
    var label = {
      online: "在线", warn: "线路告警", offline: "离线"}; var badge = el("span", "tsg-book-status is-"+model.status); badge.appendChild(el("i", null)); badge.appendChild(el("span", null, label[model.status])); return badge;
  }
  function clearModeParam() {
    var hadMode = false; var parts = queryParts().filter(function(part) {
      if (/^mode=/.test(part)) {
        hadMode = true; return false;
      }
      return true;
    }); if (hadMode && window.history.replaceState) {
      var next = window.location.pathname+(parts.length?"?"+parts.join("&"): "")+window.location.hash; window.history.replaceState(null, "", next);
    }
    navKey = ""; coverKey = ""; if (ui) {
      var mark = ui.header && ui.header.querySelector(".tsg-book-brand"); if (mark)mark.href = url("cover"); if (ui.exitBtn)ui.exitBtn.href = url(""); if (ui.footer)ui.footer.bookStateKey = "";
    }
    var sw = root && root.querySelector(".tsg-book-switch"); if (sw)sw.href = url("cover"); var tsw = toolbar && toolbar.querySelector(".tsg-book-toolbar-switch"); if (tsw)tsw.href = url("cover"); if (hadMode && state.view)sync();
  }
  function syncModeButton() {
    if (!ui || !ui.modeBtn)return; var night = document.documentElement.dataset.mode === "night"; replaceText(ui.modeBtn, night?"\u2600": "\u263E"); var tip = night?"切换为日间模式": "切换为夜间模式"; ui.modeBtn.title = tip; ui.modeBtn.setAttribute("aria-pressed", night?"true": "false");
  }
  function toggleMode() {
    var nativeButton = root.querySelector(".hero .mode-btn"); if (!nativeButton)return; nativeButton.click(); window.setTimeout(function() {
      clearModeParam(); syncModeButton();
    }, 0);
  }
  function buildUi() {
    var header = el("header", "tsg-book-ui tsg-book-header"); var mark = link("", "tsg-book-brand", "cover"); mark.setAttribute("aria-label", "魔法观测手册封面"); mark.appendChild(el("span", "tsg-book-mark", "✦")); mark.appendChild(el("span", null, "魔法观测手册")); header.appendChild(mark); var actions = el("div", "tsg-book-header-actions"); var nav = el("nav", "tsg-book-tabs"); nav.setAttribute("aria-label", "观测手册章节"); actions.appendChild(nav); var exitBtn = link("卡片视图", "tsg-book-exit-btn", ""); actions.appendChild(exitBtn); var modeBtn = el("button", "tsg-book-mode-btn", "\u263E"); modeBtn.type = "button"; modeBtn.setAttribute("aria-label", "切换日间/夜间模式"); modeBtn.addEventListener("click", toggleMode); actions.appendChild(modeBtn); header.appendChild(actions); toolbar.parentNode.insertBefore(header, toolbar); var cover = el("section", "tsg-book-ui tsg-book-cover"); var spine = el("i", "tsg-book-cover-spine"); spine.setAttribute("aria-hidden", "true"); cover.appendChild(spine); var coverCopy = el("div", "tsg-book-cover-copy"); coverCopy.appendChild(el("p", "tsg-book-cover-label", "拉诺亚魔法大学 · 观测公会")); var coverTitle = el("h1", null, "魔法观测手册"); coverCopy.appendChild(coverTitle); var coverStats = el("p", "tsg-book-cover-stats"); coverStats.setAttribute("aria-live", "polite"); coverCopy.appendChild(coverStats); var coverActions = el("div", "tsg-book-cover-actions"); coverCopy.appendChild(coverActions); cover.appendChild(coverCopy); var illustration = el("div", "tsg-book-cover-art"); illustration.setAttribute("aria-hidden", "true"); illustration.appendChild(el("i", "tsg-book-cover-sigil")); var picture = el("picture", null); var mobileArt = el("source", null); mobileArt.media = "(max-width: 700px)"; mobileArt.type = "image/webp"; picture.appendChild(mobileArt); var art = el("img", null); art.alt = ""; picture.appendChild(art); illustration.appendChild(picture); cover.appendChild(illustration); var directory = el("section", "tsg-book-ui tsg-book-paper tsg-book-directory"); var summary = el("section", "tsg-book-ui tsg-book-leaf tsg-book-summary"); var footer = el("nav", "tsg-book-ui tsg-book-reader-nav"); footer.setAttribute("aria-label", "手册翻页"); var anchor = cardsHost.nextSibling; toolbar.parentNode.insertBefore(cover, anchor); toolbar.parentNode.insertBefore(directory, anchor); toolbar.parentNode.insertBefore(footer, anchor); ui = {
      header: header, nav: nav, exitBtn: exitBtn, modeBtn: modeBtn, cover: cover, coverTitle: coverTitle, coverStats: coverStats, coverActions: coverActions, mobileArt: mobileArt, art: art, directory: directory, summary: summary, footer: footer
    }; navKey = indexKey = entryKey = coverKey = "";
  }
  function mount() {
    var bar = root.querySelector(".toolbar"); if (!bar)return false; var currentHost = null; var siblings = bar.parentNode.children; for (var i = 0; i<siblings.length; i++) {
      if (siblings[i].classList.contains("grid")) {
        currentHost = siblings[i]; break;
      }
    }
    if (toolbar !== bar) {
      if (ui) {
        [ui.header, ui.cover, ui.directory, ui.summary, ui.footer].forEach(function(node) {
          if (node.parentNode)node.parentNode.removeChild(node);
        }); ui = null;
      }
      toolbar = bar; if (!toolbar.querySelector(".tsg-book-toolbar-switch")) {
        toolbar.appendChild(link("✦ 观测手册", "tsg-book-ui tsg-book-toolbar-switch", "cover"));
      }
      var launch = toolbar.parentNode.querySelector(".footer") || toolbar; if (!launch.querySelector(".tsg-book-switch")) {
        launch.appendChild(link("魔法观测手册 →", "tsg-book-ui tsg-book-switch", "cover"));
      }
    }
    if (currentHost && currentHost !== cardsHost) {
      cardsHost = currentHost; cardsHost.classList.add("tsg-book-host"); if (!cardsHost.__tsgBookClickGuard) {
        cardsHost.__tsgBookClickGuard = 1; cardsHost.addEventListener("click", function(e) {
          if (state.view === "node" && !bypassCardClick && e.target && e.target.closest) {
            if (e.target.closest(".card.tsg-book-selected")) {
              e.stopPropagation();
            }
          }
        }, false);
      }
    }
    if (!cardsHost)return false; if (state.view && !ui) {
      var hero = root.querySelector(".hero"); var stats = root.querySelector(".stats"); if (hero)hero.parentNode.classList.add("tsg-book-hide"); if (stats)stats.parentNode.classList.add("tsg-book-hide"); toolbar.parentNode.classList.add("tsg-book-mount"); buildUi();
    }
    return true;
  }
  function renderNav(sortedVisible) {
    var targetNode = state.view === "node" && state.name?state.name: preferredNodeName(sortedVisible); var key = state.view+"|"+targetNode; if (key === navKey)return; navKey = key; clear(ui.nav); var coverTab = link("封面", "tsg-book-tab", "cover"); if (state.view === "cover")coverTab.setAttribute("aria-current", "page"); ui.nav.appendChild(coverTab); var dirTab = link("目录", "tsg-book-tab", "directory"); if (state.view === "directory")dirTab.setAttribute("aria-current", "page"); ui.nav.appendChild(dirTab); if (targetNode) {
      var nodeTab = link("档案", "tsg-book-tab", "node", targetNode); if (state.view === "node")nodeTab.setAttribute("aria-current", "page"); ui.nav.appendChild(nodeTab);
    } else {
      ui.nav.appendChild(el("span", "tsg-book-tab is-disabled", "档案"));
    }
  }
  function coverMascotSrc() {
    return"/magic-circle-v2.svg";
  }
  function renderCover(allModels, sortedVisible) {
    var total = allModels.length; var onlineCount = 0; var offlineCount = 0; var warnCount = 0; var unknownCount = 0; var firstOffline = null; var firstWarning = null; for (var i = 0; i<total; i++) {
      var item = allModels[i]; if (item.status === "offline") {
        offlineCount++; if (!firstOffline)firstOffline = item;
      } else if (item.status === "warn") {
        onlineCount++; warnCount++; if (!firstWarning)firstWarning = item;
      } else if (item.status === "unknown") {
        unknownCount++;
      } else {
        onlineCount++;
      }
    }
    var statsText = ""; if (total>0) {
      var notes = []; if (offlineCount)notes.push(offlineCount+" 台离线"); if (warnCount)notes.push(warnCount+" 台告警"); if (unknownCount)notes.push(unknownCount+" 台状态待更新"); statsText = "在线 "+onlineCount+" / "+total+" 台 · "+(notes.length?notes.join(" · "): "全部正常");
    } else {
      var fallback = text(root, ".stats .stat-value"); var validFallback = fallback && !/^0\s*\/\s*0$/.test(fallback); statsText = validFallback?"当前在线  "+fallback: "魔力回路接入中…";
    }
    var secLabel = ""; var secTarget = ""; var issueNode = firstOffline || firstWarning; var needsReload = false; if (issueNode) {
      secLabel = "查看异常节点 →"; secTarget = issueNode.name; needsReload = !issueNode.card;
    } else if (sortedVisible.length>0) {
      secLabel = "从第 01 页阅读 →"; secTarget = sortedVisible[0].name;
    }
    var src = coverMascotSrc(); if (ui.art.getAttribute("src") !== src)ui.art.src = src; var key = JSON.stringify([statsText, secLabel, secTarget, needsReload]); if (key === coverKey)return; coverKey = key; replaceText(ui.coverStats, statsText); ui.coverStats.classList.toggle("has-issue", !!issueNode); ui.coverStats.classList.toggle("is-waiting", !issueNode && (!total || unknownCount>0)); var focused = ui.coverActions.contains(document.activeElement); var secondaryFocused = focused && document.activeElement.classList.contains("tsg-book-cover-sublink"); clear(ui.coverActions); var primary = link("翻开目录 →", "tsg-book-cover-link", "directory"); ui.coverActions.appendChild(primary); var secondary; if (secTarget) {
      if (needsReload) {
        secondary = el("a", "tsg-book-cover-sublink", secLabel); secondary.href = url("node", secTarget);
      } else {
        secondary = link(secLabel, "tsg-book-cover-sublink", "node", secTarget);
      }
      ui.coverActions.appendChild(secondary);
    }
    if (focused)focus((secondaryFocused && secondary) || primary, true);
  }
  function row(model, index) {
    var item = el("li", "tsg-book-index-item is-"+model.status); var go = link("", "tsg-book-index-link", "node", model.name); go.setAttribute("data-book-name", model.name); go.appendChild(el("span", "tsg-book-index-number", number(index+1))); if (model.flag) {
      var flag = el("img", "tsg-book-index-flag"); flag.src = model.flag; flag.alt = ""; go.appendChild(flag);
    }
    var identity = el("span", "tsg-book-index-identity"); identity.appendChild(el("strong", null, model.name)); if (model.group || model.expiry) {
      identity.appendChild(el("small", null, [model.group, model.expiry].filter(Boolean).join(" · ")));
    }
    go.appendChild(identity); go.appendChild(indicator(model)); var value = el("span", "tsg-book-index-latency", model.median?model.median+" ms": "—"); value.title = "三网延迟中位数"; go.appendChild(value); go.appendChild(el("span", "tsg-book-index-arrow", "›")); item.appendChild(go); return item;
  }
  function directoryLink(name) {
    var links = ui.directory.querySelectorAll(".tsg-book-index-link"); for (var i = 0; i<links.length; i++) {
      if (links[i].getAttribute("data-book-name") === name)return links[i];
    }
    return null;
  }
  function sortButton(mode) {
    return ui.directory.querySelector('.tsg-book-sort-btn[data-sort="'+mode+'"]');
  }
  function buildSortBar() {
    var bar = el("div", "tsg-book-sort-bar"); bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "目录排序"); SORT_OPTIONS.forEach(function(opt) {
      var btn = el("button", "tsg-book-sort-btn"+(sortMode === opt[0]?" is-on": ""), opt[1]); btn.type = "button"; btn.setAttribute("data-sort", opt[0]); btn.setAttribute("aria-pressed", sortMode === opt[0]?"true": "false"); btn.addEventListener("click", function() {
        if (sortMode === opt[0])return; sortMode = opt[0]; try {
          if (window.localStorage)window.localStorage.setItem(SORT_KEY, sortMode);
        } catch (e) {}
        sync();
      }); bar.appendChild(btn);
    }); return bar;
  }
  function renderDirectoryFooter(sortedVisible) {
    var readTarget = preferredNodeName(sortedVisible); var navKeyVal = "dir|"+sortedVisible.length+"|"+readTarget; if (ui.footer.bookStateKey !== navKeyVal) {
      ui.footer.bookStateKey = navKeyVal; ui.footer.bookIndex = -1; ui.footer.bookNodes = ""; clear(ui.footer); ui.footer.appendChild(link("← 返回封面", "tsg-book-turn is-previous", "cover", "")); ui.footer.appendChild(el("span", "tsg-book-turn is-directory is-status", "目录 · 共 "+sortedVisible.length+" 台")); if (readTarget) {
        ui.footer.appendChild(link("开始阅读 →", "tsg-book-turn is-next", "node", readTarget));
      } else {
        ui.footer.appendChild(el("span", "tsg-book-turn is-next is-empty", "暂无节点 →"));
      }
    }
  }
  function renderDirectory(sortedVisible) {
    var key = JSON.stringify([sortMode, sortedVisible.map(function(node) {
      return[node.name, node.group, node.status, node.expiry, node.median, node.flag];
    })]); if (key !== indexKey) {
      indexKey = key; var active = document.activeElement; var restoreNode = active && ui.directory.contains(active) && active.getAttribute("data-book-name"); var restoreSort = active && ui.directory.contains(active) && active.getAttribute("data-sort"); clear(ui.directory); var split = Math.ceil(sortedVisible.length/2); var spread = el("div", "tsg-book-spread"); var halves = [sortedVisible.slice(0, split), sortedVisible.slice(split)]; halves.forEach(function(nodes, page) {
        if (page>0 && !nodes.length && !sortedVisible.length)return; var isFiller = page>0 && !nodes.length; var leaf = el("div", "tsg-book-leaf tsg-book-index-page"+(page === 0 && halves[1].length?" has-continuation": "")+(isFiller?" is-filler": "")); var head = el("div", "tsg-book-index-head"); if (page === 0) {
          var titleRow = el("div", "tsg-book-index-title-row"); titleRow.appendChild(el("h1", null, "节点目录")); titleRow.appendChild(el("span", "tsg-book-count", sortedVisible.length+" 台")); head.appendChild(titleRow); head.appendChild(buildSortBar());
        } else if (isFiller) {
          head.appendChild(el("span", "tsg-book-continuation", "观测便签")); head.appendChild(el("span", "tsg-book-index-caption", "单台筛选"));
        } else {
          head.appendChild(el("span", "tsg-book-continuation", "节点目录 · 续")); head.appendChild(el("span", "tsg-book-index-caption", "三网中位"));
        }
        leaf.appendChild(head); if (isFiller) {
          leaf.appendChild(el("p", "tsg-book-blank-note", "当前筛选共 "+sortedVisible.length+" 台节点 · 按 → 可直接翻开首台档案，按 ← 返回封面。"));
        } else {
          if (!nodes.length && !root.querySelector(".hx-empty-state")) {
            leaf.appendChild(el("p", "tsg-book-empty", "没有符合条件的节点。"));
          }
          var list = el("ol", "tsg-book-index"); nodes.forEach(function(node, i) {
            list.appendChild(row(node, i+(page?split: 0)));
          }); if (nodes.length)leaf.appendChild(list);
        }
        leaf.appendChild(el("p", "tsg-book-folio", number(page+1))); spread.appendChild(leaf);
      }); ui.directory.appendChild(spread); if (restoreNode)focus(directoryLink(restoreNode), true); else if (restoreSort)focus(sortButton(restoreSort), true);
    }
    renderDirectoryFooter(sortedVisible);
  }
  function levels(node) {
    var data = []; var bars = node.card.querySelectorAll(".bar-label"); for (var i = 0; i<bars.length; i++) {
      var label = bars[i].firstElementChild; var value = text(bars[i], ".bar-value"); var parts = value.split(/\s*·\s*/); var filled = /(\d+(?:\.\d+)?)%/.exec(parts[0]); var extra = parts.slice(1).join(" · "); if (!extra && i === 0 && node.cores>0)extra = node.cores+" 核"; data.push( {
        label: label?label.textContent.trim(): "", value: parts[0], extra: extra, percent: filled?+filled[1]: 0
      });
    }
    return data;
  }
  function vitalsList(connection, uptime) {
    var upload = /↑\s*([^·↓]+)/.exec(connection); var download = /↓\s*(.+)$/.exec(connection); var entries = []; if (upload)entries.push(["实时上行", upload[1].trim()]); if (download)entries.push(["实时下行", download[1].trim()]); if (connection && !entries.length)entries.push(["实时网速", connection]); if (uptime)entries.push(["在线时长", uptime.replace(/^在线\s*/, "")]); return entries;
  }
  function pageOutline(card) {
    if (!card.querySelector(".tsg-book-network-heading")) {
      card.insertBefore(el("h2", "tsg-book-ui tsg-book-network-heading", "线路观测"), card.firstChild);
    }
    var notes = card.querySelector(".tsg-book-diagnostic-heading"); if (!notes) {
      notes = el("h3", "tsg-book-ui tsg-book-diagnostic-heading", "宿主与网络诊断"); card.appendChild(notes);
    }
    notes.classList.toggle("is-empty", !card.querySelector(".hx-alert, .hx-health, .hx-up, .ipq-panel")); if (!card.querySelector(".tsg-book-detail-toolbar")) {
      var bar = el("header", "tsg-book-ui tsg-book-detail-toolbar"); bar.appendChild(el("h2", "tsg-book-detail-title")); var back = el("button", "tsg-book-detail-back", "← 返回观测"); back.type = "button"; back.addEventListener("click", function() {
        closeDiagnosticPage(card);
      }); bar.appendChild(back); card.appendChild(bar);
    }
    syncDiagnosticPage(card);
  }
  function openDiagnostic(card, preferred) {
    var first = null; for (var i = 0; i<diagnostics.length; i++) {
      var entry = diagnostics[i]; var panel = card.querySelector(entry.panel); if (!panel || !panel.classList.contains(entry.open))continue; if (entry.key === preferred)return entry; if (!first)first = entry;
    }
    return first;
  }
  function diagnosticTrigger(card, entry) {
    return card.querySelector(entry.panel+(entry.trigger?" "+entry.trigger: ""));
  }
  function isWideNode(card) {
    return wideBook && wideBook.matches && state.view === "node" && card && card.classList.contains("tsg-book-selected");
  }
  function clearDiagnosticHeight() {
    if (!measuredCard)return; measuredCard.style.removeProperty("--detail-overview-height"); measuredCard = null;
  }
  function rememberDiagnosticHeight(card) {
    if (!isWideNode(card) || card.hasAttribute("data-tsg-book-detail"))return; clearDiagnosticHeight(); measuredCard = card; card.style.setProperty("--detail-overview-height", card.getBoundingClientRect().height+"px");
  }
  function syncDiagnosticPage(card, preferred) {
    var attr = "data-tsg-book-detail"; var current = card.getAttribute(attr); var entry = wideBook && wideBook.matches && openDiagnostic(card, preferred || current); if (entry) {
      if (entry.key !== current)card.setAttribute(attr, entry.key); replaceText(card.querySelector(".tsg-book-detail-title"), entry.title);
    } else if (current) {
      card.removeAttribute(attr); if (measuredCard === card)clearDiagnosticHeight();
    }
    return entry;
  }
  function closeDiagnosticPage(card) {
    var selected = openDiagnostic(card, card.getAttribute("data-tsg-book-detail")); diagnostics.forEach(function(entry) {
      var panel = card.querySelector(entry.panel); if (!panel || !panel.classList.contains(entry.open))return; var trigger = diagnosticTrigger(card, entry); if (trigger)trigger.click();
    }); syncDiagnosticPage(card); if (selected)focus(diagnosticTrigger(card, selected), true);
  }
  function onDiagnosticToggle(change) {
    var card = change.card; if (!isWideNode(card))return; var entry = diagnostics.filter(function(item) {
      return change.panel.classList.contains(item.panel.slice(1));
    })[0]; if (!entry)return; var next = syncDiagnosticPage(card, change.open?entry.key: ""); if (change.open && next)focus(card.querySelector(".tsg-book-detail-title"), true); else if (!next)focus(diagnosticTrigger(card, entry), true);
  }
  function sectionLinks(card) {
    var nav = el("nav", "tsg-book-section-links"); nav.setAttribute("aria-label", "快速定位"); [["资源观测", "resources-link", ui.summary, ".tsg-book-resource-title"], ["线路观测", "network-link", card, ".tsg-book-network-heading"]].forEach(function(item) {
      var button = el("button", "tsg-book-section-link", item[0]); button.type = "button"; button.setAttribute("data-book-focus", item[1]); button.addEventListener("click", function() {
        var target = item[2].querySelector(item[3]); if (!target)return; focus(target, true); if (target.scrollIntoView) {
          try {
            target.scrollIntoView( {
              block: "start", behavior: motionAllowed()?"smooth": "auto"});
          } catch (e) {
            target.scrollIntoView(true);
          }
        }
      }); nav.appendChild(button);
    }); return nav;
  }
  function renderResources(readings, card) {
    var section = el("section", "tsg-book-record-section"); var head = el("div", "tsg-book-record-rule"); var heading = el("h2", "tsg-book-resource-title", "资源观测"); heading.setAttribute("data-book-focus", "resources"); head.appendChild(heading); var history = el("button", "tsg-book-history", "历史图表 ↗"); history.type = "button"; history.setAttribute("data-book-focus", "history"); history.addEventListener("click", function() {
      bypassCardClick = true; try {
        card.click();
      } finally {
        bypassCardClick = false;
      }
    }); head.appendChild(history); section.appendChild(head); var meters = el("dl", "tsg-book-meters"); readings.forEach(function(reading, i) {
      var cell = el("div", "tsg-book-meter is-meter-"+i); var label = el("dt", null, reading.label); if (reading.extra)label.appendChild(el("small", null, reading.extra)); cell.appendChild(label); var readingBox = el("dd", null); var rail = el("span", "tsg-book-meter-rail"); rail.setAttribute("aria-hidden", "true"); var fill = el("i", null); fill.style.width = Math.max(0, Math.min(100, reading.percent))+"%"; rail.appendChild(fill); if (reading.value.indexOf("%") >= 0)readingBox.appendChild(rail); readingBox.appendChild(el("strong", null, reading.value || "—")); cell.appendChild(readingBox); meters.appendChild(cell);
    }); section.appendChild(meters); return section;
  }
  function renderTransmission(entries) {
    var section = el("section", "tsg-book-record-section tsg-book-transmission"); var header = el("div", "tsg-book-record-rule"); header.appendChild(el("h2", null, "运行与传输")); section.appendChild(header); var details = el("dl", "tsg-book-vitals"); entries.forEach(function(entry) {
      var item = el("div", "tsg-book-vital"); item.appendChild(el("dt", null, entry[0])); item.appendChild(el("dd", null, entry[1])); details.appendChild(item);
    }); section.appendChild(details); return section;
  }
  function patchNodeMetrics(readings, entries) {
    var meterEls = ui.summary.querySelectorAll(".tsg-book-meter"); for (var i = 0; i<readings.length && i<meterEls.length; i++) {
      var r = readings[i]; var cell = meterEls[i]; var small = cell.querySelector("dt small"); if (small)replaceText(small, r.extra || ""); var fill = cell.querySelector(".tsg-book-meter-rail i"); if (fill) {
        var nextW = Math.max(0, Math.min(100, r.percent))+"%"; if (fill.style.width !== nextW)fill.style.width = nextW;
      }
      var strong = cell.querySelector("dd strong"); if (strong)replaceText(strong, r.value || "—");
    }
    var vitalEls = ui.summary.querySelectorAll(".tsg-book-vital dd"); for (var j = 0; j<entries.length && j<vitalEls.length; j++) {
      replaceText(vitalEls[j], entries[j][1]);
    }
  }
  function renderNode(node, index, visible) {
    var readings = node?levels(node): []; var connection = node?text(node.card, ".card-foot > span:first-child"): ""; var uptime = node?text(node.card, ".card-foot > span:last-child"): ""; var entries = node && (connection || uptime)?vitalsList(connection, uptime): []; var tags = node
    ?Array.prototype.map
    .call(node.card.querySelectorAll(".card-tags .tag"), function(tag) {
      return tag.textContent.trim();
    })
    .filter(function(tag) {
      return tag !== node.expiry;
    })
    : []; var names = visible.map(function(item) {
      return item.name;
    }); var navSignature = JSON.stringify(names); var nodeStateKey = "node|"+index+"|"+navSignature; var refreshNav = nodeStateKey !== ui.footer.bookStateKey; var structKey = JSON.stringify([state.name, node && [node.name, node.system, node.group, node.status, node.expiry, node.pet, node.flag], index, names, tags, readings.map(function(r) {
      return[r.label, r.extra?1: 0, r.value.indexOf("%") >= 0?1: 0];
    }), entries.map(function(e) {
      return e[0];
    })]); if (structKey === entryKey && ui.summary.parentNode === cardsHost) {
      patchNodeMetrics(readings, entries);
    } else {
      var active = document.activeElement; var focusKey = active && ui.summary.contains(active) && active.getAttribute("data-book-focus"); clear(ui.summary); var identity = el("header", "tsg-book-entry-head"); var eyebrow = el("p", "tsg-book-chapter", "节点档案"); if (index >= 0)
      eyebrow.appendChild(el("span", null, number(index+1)+" / "+number(visible.length))); identity.appendChild(eyebrow); var identityBody = el("div", "tsg-book-entry-body"); var identityCopy = el("div", "tsg-book-entry-copy"); var title = el("h1", null, state.name); title.setAttribute("data-book-focus", "title"); identityCopy.appendChild(title); identityBody.appendChild(identityCopy); identity.appendChild(identityBody); ui.summary.appendChild(identity); if (node) {
        var meta = el("div", "tsg-book-node-meta"); meta.appendChild(indicator(node)); if (node.flag) {
          var flag = el("img", "tsg-book-node-flag"); flag.src = node.flag; flag.alt = ""; meta.appendChild(flag);
        }
        if (node.group || node.system) {
          meta.appendChild(el("span", null, [node.group, node.system].filter(Boolean).join(" · ")));
        }
        identityCopy.appendChild(meta); if (node.expiry || tags.length) {
          var tagList = el("p", "tsg-book-node-tags"); if (node.expiry)tagList.appendChild(el("span", "tsg-book-expiry", node.expiry)); tags.forEach(function(tag) {
            tagList.appendChild(el("span", null, tag));
          }); identityCopy.appendChild(tagList);
        }
        var seal = el("div", "tsg-book-reader-seal"); seal.setAttribute("aria-hidden", "true"); identityBody.appendChild(seal);
        ui.summary.appendChild(sectionLinks(node.card)); ui.summary.appendChild(renderResources(readings, node.card)); if (entries.length)ui.summary.appendChild(renderTransmission(entries));
      } else {
        ui.summary.appendChild(el("p", "tsg-book-empty", "当前目录里没有找到这台节点。"));
      }
      if (focusKey)focus(ui.summary.querySelector('[data-book-focus="'+focusKey+'"]'), true); if (ui.summary.parentNode !== cardsHost)cardsHost.insertBefore(ui.summary, cardsHost.firstChild); entryKey = structKey;
    }
    if (refreshNav) {
      ui.footer.bookStateKey = nodeStateKey; ui.footer.bookIndex = index; ui.footer.bookNodes = navSignature; clear(ui.footer); var left = index>0 && visible[index-1]; var right = index >= 0 && visible[index+1]; ui.footer.appendChild(turnLink(left, "previous")); var directory = link("返回目录", "tsg-book-turn is-directory", "directory", "", true); if (index >= 0) {
        var folio = number(index+1)+"/"+number(visible.length); directory.setAttribute("aria-label", "返回目录 · "+folio); directory.appendChild(el("span", "tsg-book-turn-folio", folio));
      }
      ui.footer.appendChild(directory); ui.footer.appendChild(turnLink(right, "next"));
    }
  }
  function turnLink(node, direction) {
    var previous = direction === "previous"; var cls = "tsg-book-turn is-"+direction; var label = previous?"上一台": "下一台"; var name = node?node.name: previous?"已是首台": "已是末台"; var action = node?link("", cls, "node", node.name): el("span", cls+" is-empty"); var caption = el("span", "tsg-book-turn-caption", previous?"← "+label: label+" →"); caption.setAttribute("aria-hidden", "true"); action.appendChild(caption); action.appendChild(el("span", "tsg-book-turn-name", name)); if (node) {
      action.setAttribute("aria-label", label+" "+name); action.setAttribute("aria-keyshortcuts", previous?"ArrowLeft": "ArrowRight"); action.title = label+" · "+(previous?"←": "→");
    }
    return action;
  }
  function readerKeys(e) {
    if (!state.view || !ui || e.defaultPrevented || e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) {
      return;
    }
    if (document.querySelector('[aria-modal="true"], .modal-panel, .hx-back, .tsg-wd-back, .tsg-wx.open')) {
      return;
    }
    var target = e.target; if (state.view === "node" && (e.key === "Escape" || e.keyCode === 27)) {
      if (target && target.closest && target.closest("input, textarea, select, [contenteditable]")) {
        return;
      }
      e.preventDefault(); var detail = cardsHost && cardsHost.querySelector(".tsg-book-selected[data-tsg-book-detail]"); if (detail && wideBook && wideBook.matches) {
        closeDiagnosticPage(detail); return;
      }
      navigate("directory", "", true); return;
    }
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight")return; if (target && target.closest && target.closest("input, textarea, select, [contenteditable], [role=tab], [role=tablist], [role=slider], [role=spinbutton], [role=dialog]")) {
      return;
    }
    if (state.view === "cover") {
      if (e.key === "ArrowRight") {
        e.preventDefault(); navigate("directory", "");
      }
      return;
    }
    if (state.view === "directory") {
      if (e.key === "ArrowLeft") {
        e.preventDefault(); navigate("cover", "");
      } else {
        var firstTarget = preferredNodeName(lastSortedVisible); if (firstTarget) {
          e.preventDefault(); navigate("node", firstTarget);
        }
      }
      return;
    }
    if (state.view === "node") {
      var turn = ui.footer.querySelector(e.key === "ArrowLeft"?"a.is-previous": "a.is-next"); if (!turn)return; e.preventDefault(); turn.click();
    }
  }
  function setCardInteractive(card, allow) {
    if (!card)return; if (!allow) {
      if (!card.hasAttribute("data-tsg-orig-role")) {
        card.setAttribute("data-tsg-orig-role", card.getAttribute("role") || "__none__");
      }
      if (!card.hasAttribute("data-tsg-orig-tabindex")) {
        card.setAttribute("data-tsg-orig-tabindex", card.hasAttribute("tabindex")?card.getAttribute("tabindex"): "__none__");
      }
      if (card.getAttribute("role") !== "region")card.setAttribute("role", "region"); if (card.getAttribute("aria-label") !== "线路与诊断")card.setAttribute("aria-label", "线路与诊断"); if (card.getAttribute("tabindex") !== "-1")card.setAttribute("tabindex", "-1");
    } else {
      if (card.hasAttribute("data-tsg-orig-role")) {
        var origRole = card.getAttribute("data-tsg-orig-role"); if (origRole === "__none__")card.removeAttribute("role"); else card.setAttribute("role", origRole); card.removeAttribute("data-tsg-orig-role"); card.removeAttribute("aria-label");
      }
      if (card.hasAttribute("data-tsg-orig-tabindex")) {
        var origTab = card.getAttribute("data-tsg-orig-tabindex"); if (origTab === "__none__")card.removeAttribute("tabindex"); else card.setAttribute("tabindex", origTab); card.removeAttribute("data-tsg-orig-tabindex");
      }
    }
  }
  function restoreCards() {
    if (!cardsHost)return; var cards = cardsHost.querySelectorAll(".card"); for (var i = 0; i<cards.length; i++) {
      cards[i].classList.remove("tsg-book-selected"); setCardInteractive(cards[i], true);
    }
  }
  function sync() {
    timer = 0; if (!mount())return; var html = document.documentElement; if (state.view !== "node")sampledCard = null; if (!state.view) {
      restoreCards(); html.removeAttribute("data-tsg-book"); if (pendingFocus)focus(root.querySelector(".tsg-book-toolbar-switch"), true); pendingFocus = null; return;
    }
    html.setAttribute("data-tsg-book", state.view); var catalog = nodeCatalog(); var snapshot = state.view === "cover" && bus.peek("ping"); var statuses = snapshot && snapshot.result; var all = models(catalog, statuses); var visible = all.filter(function(node) {
      return!node.hidden;
    }); var sortedVisible = sortModels(visible); lastSortedVisible = sortedVisible; renderNav(sortedVisible); syncModeButton(); if (state.view === "cover") {
      restoreCards(); renderCover(coverModels(catalog, all, statuses), sortedVisible); if (pendingFocus)focus(ui.coverTitle);
    } else {
      var active = null; all.forEach(function(node) {
        var selected = state.view === "node" && node.name === state.name; node.card.classList.toggle("tsg-book-selected", selected); setCardInteractive(node.card, !selected); if (selected) {
          active = node; pageOutline(node.card); node.card.classList.toggle("tsg-book-no-routes", !node.card.querySelector(".bt-panel"));
        }
      }); if (state.view === "directory") {
        renderDirectory(sortedVisible); if (pendingFocus) {
          focus((pendingFocus.restore && directoryLink(lastDirectoryNode)) || ui.directory.querySelector("h1"));
        }
      } else {
        renderNode(active, sortedVisible.indexOf(active), sortedVisible); if (active && sampledCard !== active.card) {
          sampledCard = active.card; bus.emit("book:node");
        }
        if (pendingFocus)focus(ui.summary.querySelector("h1"));
      }
    }
    pendingFocus = null;
  }
  function schedule() {
    if (!timer)timer = window.setTimeout(sync, 130);
  }
  function boot() {
    root = document.getElementById("root"); if (!root || !bus)return; state = readState(); if (window.matchMedia) {
      wideBook = window.matchMedia("(min-width: 701px)"); if (wideBook.addEventListener)wideBook.addEventListener("change", schedule); else if (wideBook.addListener)wideBook.addListener(schedule); window.addEventListener("resize", clearDiagnosticHeight);
    }
    bus.onDomChange(schedule, 120); bus.on("city", schedule); bus.on("lines:availability", schedule); bus.on("diagnostic:opening", rememberDiagnosticHeight); bus.on("diagnostic:toggle", onDiagnosticToggle); document.addEventListener("keydown", readerKeys); ["nodes", "ping", "routes", "health", "tasks", "ipq"].forEach(function(key) {
      bus.on("data:"+key, schedule);
    }); root.addEventListener("click", function(e) {
      if (e.target.closest && e.target.closest(".hero .mode-btn")) {
        window.setTimeout(function() {
          clearModeParam(); syncModeButton();
        }, 0);
      }
      if (state.view && e.target.closest && (e.target.closest(".toolbar") || e.target.closest(".hx-empty-reset"))) {
        schedule();
      }
    }, true); root.addEventListener("input", function(e) {
      if (state.view && e.target.closest && e.target.closest(".toolbar"))schedule();
    }); window.addEventListener("popstate", function() {
      state = readState(); pendingFocus = {
        restore: state.view === "directory"}; sync();
    }); window.__TSG_BOOK = {
      showNode: function(name) {
        if (state.view !== "directory" || !models(nodeCatalog()).some(function(node) {
          return node.name === name;
        })) {
          return false;
        }
        navigate("node", name); return true;
      }
    }; sync();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
