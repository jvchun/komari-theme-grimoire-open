(function() {
  "use strict"; var KEY_OPEN = "tsg-ipq-open"; var nodes = {}; var data = null; var fam = {}; var open = {}; var msg = {}; var busy = false; var timer = 0; try {
    open = JSON.parse(localStorage.getItem(KEY_OPEN) || "{}") || {};
  } catch (e) {
    open = {};
  }
  var SRC = [["IPinfo", "IPinfo"], ["ipregistry", "ipregistry"], ["ipapi", "ipapi"], ["IP2LOCATION", "IP2Location", "IP2Loc"], ["AbuseIPDB", "AbuseIPDB", "Abuse"]]; var SCORE = [["IP2LOCATION", "IP2Loc"], ["SCAMALYTICS", "Scam"], ["ipapi", "ipapi"], ["AbuseIPDB", "Abuse"]]; function q(u, opt) {
    return fetch(u, opt).then(function(r) {
      return r.json().then(function(j) {
        return {
          status: r.status, body: j};
      }, function() {
        return {
          status: r.status, body: {} };
      });
    });
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag); if (cls)e.className = cls; if (text != null)e.textContent = text; return e;
  }
  function ago(ts) {
    if (!ts)return"未检测"; var s = Math.max(0, Date.now()/1000-ts); if (s<90)return"刚刚检测"; if (s<3600)return Math.round(s/60)+" 分钟前检测"; if (s<86400)return Math.round(s/3600)+" 小时前检测"; return Math.round(s/86400)+" 天前检测";
  }
  function typeKind(v) {
    if (!v)return"na"; if (/家宽|住宅|家庭|移动|手机/.test(v))return"ok"; if (/机房|托管|数据中心|主机/.test(v))return"bad"; return"mid";
  }
  function riskOf(k, v) {
    if (v == null || v === "")return null; var n = parseFloat(String(v).replace("%", "")); if (isNaN(n))return null; var lv; if (k === "ipapi")lv = n<0.05?0: n<1?1: n<5?2: 3; else if (k === "SCAMALYTICS")lv = n<25?1: n<50?2: 3; else if (k === "IP2LOCATION")lv = n<34?1: n<67?2: 3; else lv = n<25?1: n<75?2: 3; return {
      lv: lv, label: ["极低风险", "低风险", "中风险", "高风险"][lv], kind: lv <= 1?"ok": lv === 2?"mid": "bad"};
  }
  function mediaKind(s) {
    if (!s)return"na"; if (s === "解锁")return"ok"; if (/仅|APP|待|Web|网页/.test(s))return"mid"; return"bad";
  }
  function bus() {
    return window.__TSG || null;
  }
  function applyNodes(j) {
    var d = (j && (j.data || j)) || []; if (!d.forEach)return; nodes = {}; d.forEach(function(n) {
      nodes[n.name] = n.uuid;
    });
  }
  function applyIpq(j) {
    if (j && j.nodes)data = j;
  }
  function loadNodes(force) {
    var B = bus(); if (B)return B.get("nodes", force).then(applyNodes); return q("/api/nodes").then(function(r) {
      applyNodes(r.body);
    }).catch (function() {});
  }
  function loadData(force) {
    var B = bus(); if (B)return B.get("ipq", force).then(applyIpq); return q("/grimoire-ops/ipq", {
      cache: "no-store"}).then(function(r) {
      if (r.status === 200)applyIpq(r.body);
    }).catch (function() {});
  }
  function summary(d, famKey) {
    var parts = []; if (!d)return parts; if (d.native)parts.push([d.native, /原生/.test(d.native)?"ok": "mid"]); var cnt = {}, tot = 0, top = null; SRC.forEach(function(s) {
      var v = d.usage && d.usage[s[0]]; if (v) {
        tot++; cnt[v] = (cnt[v] || 0)+1; if (!top || cnt[v]>cnt[top])top = v;
      } }); if (tot)parts.push([top+" "+cnt[top]+"/"+tot, typeKind(top)]); var worst = -1; SCORE.forEach(function(s) {
      var r = riskOf(s[0], d.score && d.score[s[0]]); if (r && r.lv>worst)worst = r.lv;
    }); if (worst >= 0)parts.push([["极低风险", "低风险", "中风险", "高风险"][worst], worst <= 1?"ok": worst === 2?"mid": "bad"]); var un = 0, mt = 0; (d.media || []).forEach(function(m) {
      if (m.status) {
        mt++; if (m.status === "解锁")un++;
      } }); if (mt)parts.push([(famKey === "v6"?"v6 解锁 ": "解锁 ")+un+"/"+mt, un === mt?"ok": un*2 >= mt?"mid": "bad"]); return parts;
  }
  function chip(text, kind, cls) {
    return el("span", "ipq-chip ipq-"+(kind || "na")+(cls?" "+cls: ""), text);
  }
  function buildPanel(uuid) {
    var p = el("div", "ipq-panel num"); p.setAttribute("data-uuid", uuid); p.addEventListener("click", function(e) {
      e.stopPropagation();
    }); p.addEventListener("pointerdown", function(e) {
      e.stopPropagation();
    }); var head = el("div", "ipq-head"); head.setAttribute("role", "button"); head.setAttribute("tabindex", "0"); var bodyId = "tsg-ipq-body-"+uuid; head.setAttribute("aria-controls", bodyId); var ttl = el("span", "ipq-title"); ttl.appendChild(el("i", "ipq-gem")); ttl.appendChild(el("span", null, "IP 能力")); head.appendChild(ttl); head.appendChild(el("span", "ipq-sum")); head.appendChild(el("span", "ipq-chev")); function toggle(e) {
      e.stopPropagation(); var isOpen = !open[uuid]; var card = p.closest(".card"); var B = bus(); if (isOpen && B)B.emit("diagnostic:opening", card); open[uuid] = isOpen; try {
        localStorage.setItem(KEY_OPEN, JSON.stringify(open));
      } catch (x) {}
      renderAll(); if (B)B.emit("diagnostic:toggle", {
        card: card, panel: p, open: isOpen});
    }
    head.addEventListener("click", toggle); head.addEventListener("keydown", function(e) {
      if (e.key !== "Enter" && e.key !== " ")return; e.preventDefault(); toggle(e);
    }); p.appendChild(head); var body = el("div", "ipq-body"); body.id = bodyId; p.appendChild(body); p.appendChild(el("div", "ipq-msg")); return p;
  }
  function row(label, cells, cls) {
    var r = el("div", "ipq-row"+(cls?" "+cls: "")); r.appendChild(el("span", "ipq-lbl", label)); var w = el("span", "ipq-cells"); cells.forEach(function(c) {
      w.appendChild(c);
    }); r.appendChild(w); return r;
  }
  function cell(src, node, cls) {
    var c = el("span", "ipq-cell"+(cls?" "+cls: "")); c.appendChild(el("span", "ipq-src", src)); c.appendChild(node); return c;
  }
  function fillBody(b, uuid, e) {
    b.textContent = ""; var has6 = !!e.v6; var f = fam[uuid] === "v6" && has6?"v6": "v4"; if (!e.v4 && has6)f = "v6"; var d = e[f]; var bar = el("div", "ipq-bar"); var tabs = el("span", "ipq-tabs"); [["v4", "IPv4"], ["v6", "IPv6"]].forEach(function(t) {
      var x = el("button", "ipq-tab"+(t[0] === f?" on": ""), t[1]); x.type = "button"; if (!e[t[0]]) {
        x.disabled = true; x.title = t[0] === "v6"?"这台没有可用的 IPv6": "无 IPv4 结果";
      }
      x.addEventListener("click", function(ev) {
        ev.stopPropagation(); fam[uuid] = t[0]; renderAll();
      }); tabs.appendChild(x);
    }); bar.appendChild(tabs); var meta = []; if (d && d.asn)meta.push("AS"+d.asn); if (d && d.org)meta.push(d.org); if (d && d.region)meta.push(d.region+(d.reg_region && d.reg_region !== d.region?"（注册 "+d.reg_region+"）": "")); bar.appendChild(el("span", "ipq-meta", meta.join(" · "))); b.appendChild(bar); if (!d) {
      b.appendChild(el("div", "ipq-empty", "还没有检测结果")); return;
    }
    var head = el("div", "ipq-row ipq-hrow"); head.appendChild(el("span", "ipq-lbl", "")); var hw = el("span", "ipq-cells"); SRC.forEach(function(s) {
      hw.appendChild(el("span", "ipq-cell ipq-h5", s[2] || s[1]));
    }); head.appendChild(hw); b.appendChild(head); b.appendChild(row("使用类型", SRC.map(function(s) {
      var v = d.usage && d.usage[s[0]]; var c = el("span", "ipq-cell ipq-c5"); c.appendChild(chip(v || "—", typeKind(v))); return c;
    }))); b.appendChild(row("公司类型", SRC.map(function(s) {
      var v = d.company && d.company[s[0]]; var c = el("span", "ipq-cell ipq-c5"); c.appendChild(chip(v || "—", typeKind(v))); return c;
    }))); b.appendChild(row("风险评分", SCORE.map(function(s) {
      var v = d.score && d.score[s[0]]; var r = riskOf(s[0], v); var box = el("span", "ipq-score ipq-"+(r?r.kind: "na")); box.appendChild(el("b", null, v == null?"—": String(v))); box.appendChild(el("small", null, r?r.label: "无数据")); return cell(s[1], box, "ipq-c4");
    }), "ipq-srow")); var mw = el("div", "ipq-media"); (d.media || []).forEach(function(m) {
      var c = el("span", "ipq-m"); c.appendChild(el("span", "ipq-src", m.name)); c.appendChild(chip(m.status || "—", mediaKind(m.status), "ipq-mst")); var sub = el("span", "ipq-msub"); if (m.region)sub.appendChild(el("i", "ipq-rg", m.region)); if (m.type)sub.appendChild(el("i", "ipq-ty"+(m.type === "原生"?" ok": ""), m.type)); c.appendChild(sub); mw.appendChild(c);
    }); b.appendChild(mw); var foot = el("div", "ipq-foot"); var extra = []; if (d.dnsbl && d.dnsbl.Total)extra.push("黑名单 "+(d.dnsbl.Blacklisted || 0)+"/"+d.dnsbl.Total); if (d.port25 != null)extra.push("25 端口"+(d.port25?"可用": "封锁")); foot.appendChild(el("span", "ipq-x", extra.join(" · "))); var act = el("span", "ipq-act"); var running = data.running && (data.running_nodes || []).indexOf(uuid) >= 0; act.appendChild(el("span", "ipq-when", running?"检测中…": ago(e.at)+(e.error?"（上次失败）": ""))); var btn = el("button", "ipq-btn", "检测 IP"); btn.type = "button"; btn.disabled = !!running; btn.addEventListener("click", function(ev) {
      ev.stopPropagation(); trigger(uuid);
    }); act.appendChild(btn); foot.appendChild(act); b.appendChild(foot);
  }
  function fill(p, uuid) {
    var e = data.nodes[uuid]; var isOpen = !!open[uuid]; p.className = "ipq-panel num"+(isOpen?" open": ""); p.querySelector(".ipq-head").setAttribute("aria-expanded", isOpen?"true": "false"); var f = fam[uuid] === "v6" && e.v6?"v6": (e.v4?"v4": "v6"); var s = p.querySelector(".ipq-sum"); s.textContent = ""; var parts = summary(e[f], f); if (!parts.length)s.appendChild(chip(e.error?"检测失败": "未检测", "na")); parts.forEach(function(x) {
      s.appendChild(chip(x[0], x[1]));
    }); var b = p.querySelector(".ipq-body"); if (isOpen)fillBody(b, uuid, e); else b.textContent = ""; var m = p.querySelector(".ipq-msg"); var mm = msg[uuid]; if (mm && mm.until>Date.now()) {
      m.textContent = mm.text; m.className = "ipq-msg show "+mm.kind;
    }
    else {
      m.textContent = ""; m.className = "ipq-msg";
    }
  }
  function renderAll() {
    if (!data)return; var cards = document.querySelectorAll(".card"); for (var i = 0; i<cards.length; i++) {
      var card = cards[i]; var nmEl = card.querySelector(".card-name"); var uuid = nmEl && nodes[(nmEl.textContent || "").trim()]; var p = card.querySelector(":scope > .ipq-panel"); if (!uuid || !data.nodes[uuid] || card.classList.contains("is-offline")) {
        if (p)p.remove(); continue;
      }
      if (p && p.getAttribute("data-uuid") !== uuid) {
        p.remove(); p = null;
      }
      if (!p)p = buildPanel(uuid); if (card.lastElementChild !== p)card.appendChild(p); fill(p, uuid);
    }
  }
  function say(uuid, text, kind) {
    msg[uuid] = {
      text: text, kind: kind || "info", until: Date.now()+9000}; renderAll(); setTimeout(renderAll, 9100);
  }
  function trigger(uuid) {
    if (busy)return; busy = true; var before = data && data.nodes[uuid] && data.nodes[uuid].at || 0; q("/grimoire-ops/api/ipq", {
      method: "POST", credentials: "same-origin", headers: {
        "Content-Type": "application/json"}, body: JSON.stringify( {
        node: uuid})
    }).then(function(r) {
      busy = false; if (r.status === 202) {
        say(uuid, "已开始检测，约 3 分钟出结果。", "info"); data.running = true; data.running_nodes = [uuid]; renderAll(); var n = 0; (function poll() {
          setTimeout(function() {
            loadData(true).then(function() {
              var nd = data.nodes[uuid]; if ((nd && nd.at>before && !data.running) || (!data.running && n>2) || ++n>60) {
                var ok = nd && nd.at>before; say(uuid, ok?"IP 检测完成，结果已更新。": "这次检测没拿到新结果，稍后再试。", ok?"ok": "warn");
              } else {
                renderAll(); poll();
              }
            });
          }, 8000);
        })();
      } else if (r.status === 401) {
        say(uuid, "需要先登录 Komari 后台才能发起检测。", "warn");
      } else {
        say(uuid, (r.body && r.body.error) || "检测没有启动（"+r.status+"）", "warn");
      }
    }).catch (function() {
      busy = false; say(uuid, "连接检测服务失败，请稍后再试。", "warn");
    });
  }
  function schedule() {
    clearTimeout(timer); timer = setTimeout(renderAll, 180);
  }
  function boot() {
    var root = document.getElementById("root"); if (!root)return; var B = bus(); if (B) {
      B.onDomChange(renderAll, 180); B.on("data:nodes", function(j) {
        applyNodes(j); renderAll();
      }); B.on("data:ipq", function(j) {
        applyIpq(j); renderAll();
      });
    } else if (window.MutationObserver) {
      new MutationObserver(function(list) {
        for (var i = 0; i<list.length; i++) {
          var t = list[i].target; if (t.closest && (t.closest(".ipq-panel") || t.closest(".bt-panel")))continue; return schedule();
        }
      }).observe(root, {
        childList: true, subtree: true}); setInterval(function() {
        loadData().then(renderAll);
      }, 600000); setInterval(loadNodes, 600000);
    }
    Promise.all([loadNodes(), loadData()]).then(renderAll);
  }
  if (document.readyState === "loading")document.addEventListener("DOMContentLoaded", boot); else boot();
})();
