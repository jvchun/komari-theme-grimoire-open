(function() {
  "use strict"; var CITIES = ["山东", "北京", "上海", "广州"]; var CARRIERS = [["电信", "电"], ["联通", "联"], ["移动", "移"]]; var TASKNAME = {
    山东: {
      电信: "山东电信", 联通: "青岛联通", 移动: "山东移动"} }; var TIER = {
    精品: {
      cls: "s", label: "精品"}, 优质: {
      cls: "a", label: "优质"}, 普通: {
      cls: "b", label: "普通"}
  }; var SAMPLES = 12; var KEY = "tsg-bt-city"; var city = (function() {
    try {
      var c = localStorage.getItem(KEY); return CITIES.indexOf(c) >= 0?c: "山东";
    } catch (e) {
      return"山东";
    }
  })(); var nodes = {}; var ping = {}; var samples = {}; var sampleTimer = 0; var taskId = {}; var routes = null; var msg = {}; var busy = false; var timer = 0; function q(u, opt) {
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
  function tname(c, car) {
    return(TASKNAME[c] && TASKNAME[c][car]) || c+car;
  }
  function msColor(ms, loss) {
    if (!(ms>0))return"var(--bad)"; if (loss >= 20)return"var(--bad)"; if (ms <= 100 && loss<5)return"var(--ok)"; if (ms <= 250)return"var(--warn)"; return"var(--bad)";
  }
  function ago(ts) {
    if (!ts)return"未测绘"; var s = Math.max(0, Date.now()/1000-ts); if (s<90)return"刚刚测绘"; if (s<3600)return Math.round(s/60)+" 分钟前测绘"; if (s<86400)return Math.round(s/3600)+" 小时前测绘"; return Math.round(s/86400)+" 天前测绘";
  }
  function agoShort(ts) {
    if (!ts)return"未测"; var s = Math.max(0, Date.now()/1000-ts); if (s<90)return"刚刚"; if (s<3600)return Math.round(s/60)+"m前"; if (s<86400)return Math.round(s/3600)+"h前"; return Math.round(s/86400)+"d前";
  }
  function bus() {
    return window.__TSG || null;
  }
  function applyNodes(j) {
    var d = (j && (j.data || j)) || []; if (!d.forEach)return; nodes = {}; d.forEach(function(n) {
      nodes[n.name] = n.uuid;
    });
  }
  function applyTasks(j) {
    var d = (j && (j.data || j)) || []; if (!d.forEach)return; taskId = {}; d.forEach(function(t) {
      taskId[t.name] = t.id;
    });
  }
  function applyPing(j) {
    var res = (j && j.result) || {}; ping = {}; Object.keys(res).forEach(function(u) {
      var p = (res[u] && res[u].ping) || {}, o = {}; Object.keys(p).forEach(function(k) {
        var e = p[k]; if (e)o[e.name || k] = e;
      }); ping[u] = o;
    });
  }
  function applyRoutes(j) {
    if (j && j.nodes)routes = j;
  }
  function loadNodes(force) {
    var B = bus(); if (B)return B.get("nodes", force).then(applyNodes); return q("/api/nodes").then(function(r) {
      applyNodes(r.body);
    }).catch (function() {});
  }
  function loadTasks(force) {
    var B = bus(); if (B)return B.get("tasks", force).then(applyTasks); return q("/api/task/ping").then(function(r) {
      applyTasks(r.body);
    }).catch (function() {});
  }
  function loadPing(force) {
    var B = bus(); if (B)return B.get("ping", force).then(applyPing); return q("/api/rpc2", {
      method: "POST", headers: {
        "Content-Type": "application/json"}, body: JSON.stringify( {
        jsonrpc: "2.0", id: 1, method: "common:getNodesLatestStatus"})
    }).then(function(r) {
      applyPing(r.body);
    }).catch (function() {});
  }
  function loadSamples(panel) {
    var uuid = panel.getAttribute("data-uuid"); var entry = samples[uuid]; if (!entry)entry = samples[uuid] = {
      values: {}, readyAt: 0, loading: false}; if (Date.now()<entry.readyAt)return; entry.panel = panel; if (entry.loading)return; entry.loading = true; q("/api/records/ping?uuid="+encodeURIComponent(uuid)+"&hours=1").then(function(r) {
      var recs = ((r.body && (r.body.data || r.body)) || {}).records; if (r.status !== 200 || !Array.isArray(recs))return; recs.sort(function(a, b) {
        return new Date(a.time)-new Date(b.time);
      }); var by = {}; recs.forEach(function(x) {
        (by[x.task_id] = by[x.task_id] || []).push(x.value);
      }); Object.keys(by).forEach(function(k) {
        by[k] = by[k].slice(-SAMPLES);
      }); entry.values = by; entry.readyAt = Date.now()+120000; fillSamples(entry.panel, uuid);
    }).catch (function() {}).then(function() {
      entry.loading = false; if (entry.readyAt <= Date.now())entry.readyAt = Date.now()+15000; entry.panel = null;
    });
  }
  function loadVisibleSamples() {
    sampleTimer = 0; if (document.hidden)return; var panels = document.querySelectorAll(".bt-panel"); var bottom = (window.innerHeight || document.documentElement.clientHeight)+72; for (var i = 0; i<panels.length; i++) {
      var rect = panels[i].getBoundingClientRect(); if (rect.height && rect.bottom>0 && rect.top<bottom)loadSamples(panels[i]);
    }
  }
  function scheduleSamples() {
    if (!sampleTimer && !document.hidden)sampleTimer = setTimeout(loadVisibleSamples, 100);
  }
  function loadRoutes(force) {
    var B = bus(); if (B)return B.get("routes", force).then(applyRoutes); return q("/grimoire-ops/routes", {
      cache: "no-store"}).then(function(r) {
      if (r.status === 200)applyRoutes(r.body);
    }).catch (function() {});
  }
  function lineText(rt) {
    var pending = rt.status !== "ok"; return rt.line === "未识别" && pending?"待确认": rt.line+(pending?"?": "");
  }
  function voteText(rt) {
    var v = rt.vote, xs = (rt.samples || []).map(function(x) {
      return((x.probe && (x.probe.city_cn || x.probe.city)) || "?")+" "+x.line+(x.gap?"?": "");
    }); return v.n+" 台探针投票，"+v.agree+" 台一致"+(xs.length?"："+xs.join(" · "): "");
  }
  function probeName(pr, car) {
    if (!pr)return""; return(pr.city_cn || pr.city || "")+car+(pr.asn?"（AS"+pr.asn+"）": "");
  }
  function badge(rt, dir, car, extra, ctx) {
    var dn = dir === "go"?"去": "回"; var full = dir === "go"?"去程": "回程"; var b, t, pending; if (!rt) {
      b = el("span", "bt-line is-pending is-"+dir); b.appendChild(el("span", "bt-dir", dn)); b.appendChild(el("span", "bt-line-t", "待测绘")); b.title = full+"尚未测绘"; return b;
    }
    t = TIER[rt.tier]; pending = rt.status !== "ok"; b = el("span", "bt-line is-"+dir+(t?" tier-"+t.cls: " tier-x")+(pending || rt.stale?" is-pending": "")+" is-tap"); b.setAttribute("role", "button"); b.setAttribute("tabindex", "0"); b.appendChild(el("span", "bt-dir", dn)); b.appendChild(el("i", "bt-gem")); b.appendChild(el("span", "bt-line-t", lineText(rt))); if (dir === "go" && rt.vote && rt.vote.n>1)b.appendChild(el("span", "bt-vote"+(rt.vote.agree >= 2?"": " is-weak"), rt.vote.agree+"/"+rt.vote.n)); var path = (rt.as_path || []).map(function(a) {
      return"AS"+a;
    }).join(" → "); var tip = full+" "+rt.line+(t?" · "+t.label: "")+(pending?" · 待确认": ""); if (dir === "go" && rt.probe)tip += "\n实测自 "+probeName(rt.probe, car)+(rt.probe.city_cn && rt.probe.city_cn !== city && city !== "山东"?"（"+city+"暂无该运营商探针，取最近城市）": ""); if (dir === "go" && city === "山东" && rt.probe)tip += "\n（山东暂无公开探针，取最近城市）"; if (dir === "go" && rt.vote && rt.vote.n>1)tip += "\n"+voteText(rt); if (dir === "go" && rt.note)tip += "\n"+rt.note; else if (dir === "go" && rt.gap)tip += "\n出境口有路由器不回应，可能藏着精品段，暂不下定论"; tip += (path?"\n"+path: "")+(rt.rtt?"\n终点 "+rt.rtt+" ms": rt.reached === false?"\n终点未回应": ""); if (rt.stale)tip += "\n本次测量失败（"+(rt.error || "未知")+"），显示上次结果"; if (dir === "go" && rt.at)tip += "\n"+ago(rt.at); if (extra)tip += "\n"+extra; tip += "\n点击查看逐跳路由明细"; b.title = tip; function open(e) {
      if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ")return; e.preventDefault(); e.stopPropagation(); openTrace(rt, dir, car, extra, ctx, b);
    }
    b.addEventListener("click", open); b.addEventListener("keydown", open); return b;
  }
  var traceModal = null; function closeTrace() {
    if (!traceModal)return; if (bus())bus().modalLock.close("trace"); else {
      document.removeEventListener("keydown", onTraceKey); document.documentElement.classList.remove("bt-lock");
    }
    if (traceModal.parentNode)traceModal.parentNode.removeChild(traceModal); traceModal = null;
  }
  function onTraceKey(e) {
    if (e.key === "Escape" || e.keyCode === 27)closeTrace();
  }
  function openTrace(rt, dir, car, extra, ctx, origin) {
    closeTrace(); var cName = (ctx && ctx.city) || city; var full = dir === "go"?"去程": "回程"; var t = TIER[rt.tier]; traceModal = el("div", "bt-pop-back"); var pop = el("div", "bt-pop num"); pop.setAttribute("aria-label", ((ctx && ctx.nodeName) || "节点")+" · "+cName+car+" "+full+"逐跳详情"); var head = el("div", "bt-pop-head"); var titleWrap = el("div", "bt-pop-ttl"); titleWrap.appendChild(el("b", null, (ctx && ctx.nodeName) || "节点")); titleWrap.appendChild(el("span", "bt-pop-sub", cName+car+" · "+full)); var tag = el("span", "bt-line is-"+dir+(t?" tier-"+t.cls: " tier-x")); tag.appendChild(el("span", "bt-dir", dir === "go"?"去": "回")); tag.appendChild(el("span", "bt-line-t", lineText(rt)+(t?" · "+t.label: ""))); titleWrap.appendChild(tag); head.appendChild(titleWrap); var x = el("button", "bt-pop-x", "×"); x.type = "button"; x.setAttribute("aria-label", "关闭"); x.addEventListener("click", closeTrace); head.appendChild(x); pop.appendChild(head); var meta = el("div", "bt-pop-meta"); if (dir === "go" && rt.probe)meta.appendChild(el("span", "bt-pop-kv", "探针 "+probeName(rt.probe, car)+(rt.probe.network?" · "+rt.probe.network: ""))); if (dir === "go" && rt.vote && rt.vote.n>1)meta.appendChild(el("span", "bt-pop-kv", voteText(rt))); if (dir === "go" && (rt.note || rt.gap))meta.appendChild(el("span", "bt-pop-kv", rt.note || "出境口有路由器不回应（已换 UDP/TCP 重测），可能藏着精品段，暂不下定论")); if (rt.target)meta.appendChild(el("span", "bt-pop-kv", "目标 "+rt.target)); meta.appendChild(el("span", "bt-pop-kv", rt.rtt?"终点 "+rt.rtt+" ms": (rt.reached === false?"终点未回应": "终点 —"))); var ts = rt.at || (ctx && ctx.updated); if (ts)meta.appendChild(el("span", "bt-pop-kv", ago(ts))); pop.appendChild(meta); if (rt.as_path && rt.as_path.length) {
      var asBar = el("div", "bt-pop-as"); asBar.appendChild(el("span", "bt-pop-ask", "AS 路径")); rt.as_path.forEach(function(a, idx) {
        if (idx>0)asBar.appendChild(el("span", "bt-pop-arr", "→")); asBar.appendChild(el("span", "bt-pop-asn", "AS"+a));
      }); pop.appendChild(asBar);
    }
    var body = el("div", "bt-pop-body"); var hops = rt.hops || []; if (hops.length) {
      var maxMs = 10; hops.forEach(function(h) {
        if (h.avg>maxMs)maxMs = h.avg;
      }); for (var i = 0; i<hops.length; i++) {
        var h = hops[i]; if (!h.ip && h.loss >= 99.9) {
          var j = i; while (j+1<hops.length && !hops[j+1].ip && hops[j+1].loss >= 99.9)j++; var silent = el("div", "bt-hop is-silent"); silent.appendChild(el("span", "bt-hop-n", "#"+h.n+(j>i?"–"+hops[j].n: ""))); silent.appendChild(el("span", "bt-hop-ip", "* * *")); silent.appendChild(el("span", "bt-hop-org", "ICMP 无回应"+(j>i?"（连续 "+(j-i+1)+" 跳）": ""))); body.appendChild(silent); i = j; continue;
        }
        var row = el("div", "bt-hop"); row.appendChild(el("span", "bt-hop-n", "#"+h.n)); row.appendChild(el("span", "bt-hop-ip", h.ip || "*")); var info = el("span", "bt-hop-org"); if (h.asn)info.appendChild(el("span", "bt-hop-asn", "AS"+h.asn)); info.appendChild(document.createTextNode(h.org || (h.ip === "private"?"内网 / 网关跳": "—"))); row.appendChild(info); if (h.loss>0)row.appendChild(el("span", "bt-hop-loss"+(h.loss >= 20?" is-bad": " is-warn"), Math.round(h.loss)+"% 丢包")); var rttWrap = el("span", "bt-hop-rtt"); var pct = h.avg>0?Math.max(6, Math.min(100, Math.round(h.avg/maxMs*100))): 0; var bar = el("span", "bt-hop-bar"); var fillEl = el("i"); fillEl.style.width = pct+"%"; fillEl.style.backgroundColor = h.avg>0?msColor(h.avg, h.loss): "var(--text-mute)"; bar.appendChild(fillEl); rttWrap.appendChild(bar); rttWrap.appendChild(el("b", null, h.avg>0?fmtMs(h.avg)+" ms": "—")); row.appendChild(rttWrap); body.appendChild(row);
      }
    } else if (rt.as_path && rt.as_path.length) {
      var empty = el("div", "bt-pop-empty", "当前去程数据由全球探针采集，仅含 AS 自治域路径与终点耗时（无中间路由器逐跳 IP）。"); body.appendChild(empty);
    } else {
      body.appendChild(el("div", "bt-pop-empty", "暂无逐跳路径明细。"));
    }
    if (extra)body.appendChild(el("div", "bt-pop-extra", extra)); if (rt.stale)body.appendChild(el("div", "bt-pop-extra is-warn", "本次测量失败（"+(rt.error || "未知")+"），当前显示上次有效结果。")); pop.appendChild(body); traceModal.appendChild(pop); traceModal.addEventListener("click", function(e) {
      if (e.target === traceModal)closeTrace();
    }); document.body.appendChild(traceModal); if (bus()) {
      bus().modalLock.open("trace", closeTrace, "bt-lock", pop, origin);
    } else {
      document.documentElement.classList.add("bt-lock"); document.addEventListener("keydown", onTraceKey);
    }
  }
  function fmtMs(v) {
    return(Math.round(v*10)/10).toString();
  }
  function buildPanel(uuid) {
    var p = el("div", "bt-panel num tsg-cpt"); p.setAttribute("data-uuid", uuid); p.addEventListener("click", function(e) {
      e.stopPropagation();
    }); p.addEventListener("pointerdown", function(e) {
      e.stopPropagation();
    }); var head = el("div", "bt-head"); var ttl = el("span", "bt-title"); ttl.appendChild(el("i", "bt-crystal")); ttl.appendChild(el("span", null, "三网线路")); head.appendChild(ttl); var sw = el("div", "bt-cities"); sw.setAttribute("role", "tablist"); sw.setAttribute("aria-label", "探测城市"); var tabsId = "tsg-lines-"+uuid; CITIES.forEach(function(c, i) {
      var b = el("button", "bt-city", c); b.type = "button"; b.setAttribute("data-city", c); b.setAttribute("role", "tab"); b.id = tabsId+"-tab-"+i; b.setAttribute("aria-controls", tabsId); b.addEventListener("click", function(e) {
        e.stopPropagation(); city = c; if (bus())bus().setCity(c); else {
          try {
            localStorage.setItem(KEY, c);
          } catch (x) {} }
        renderAll();
      }); sw.appendChild(b);
    }); sw.addEventListener("keydown", function(e) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)return; var buttons = sw.querySelectorAll(".bt-city"); var current = Array.prototype.indexOf.call(buttons, e.target); if (current<0)return; var next; if (e.key === "ArrowLeft")next = (current+buttons.length-1)%buttons.length; else if (e.key === "ArrowRight")next = (current+1)%buttons.length; else if (e.key === "Home")next = 0; else if (e.key === "End")next = buttons.length-1; else return; e.preventDefault(); e.stopPropagation(); buttons[next].click(); buttons[next].focus();
    }); head.appendChild(sw); var right = el("span", "bt-act"); right.appendChild(el("span", "bt-when")); var btn = el("button", "bt-btn", "检测线路"); btn.type = "button"; btn.addEventListener("click", function(e) {
      e.stopPropagation(); trigger(uuid);
    }); right.appendChild(btn); head.appendChild(right); p.appendChild(head); var rows = el("div", "bt-rows"); rows.id = tabsId; rows.setAttribute("role", "tabpanel"); CARRIERS.forEach(function(cr) {
      var r = el("div", "bt-row"); r.setAttribute("data-car", cr[0]); var left = el("div", "bt-left"); var meta = el("div", "bt-meta"); var n = el("span", "bt-isp"); n.appendChild(el("i", "bt-dot")); n.appendChild(el("span", null, cr[0])); meta.appendChild(n); meta.appendChild(el("span", "bt-ms")); meta.appendChild(el("span", "bt-loss")); left.appendChild(meta); left.appendChild(el("span", "bt-sq")); r.appendChild(left); r.appendChild(el("span", "bt-badge")); rows.appendChild(r);
    }); p.appendChild(rows); var foot = el("div", "bt-foot"); foot.appendChild(el("span", "bt-sum")); p.appendChild(foot); p.appendChild(el("div", "bt-msg")); return p;
  }
  function fill(p, uuid) {
    var nd = routes && routes.nodes && routes.nodes[uuid]; var cityRoutes = (nd && nd.cities && nd.cities[city]) || {}; var gnd = routes && routes.go && routes.go[uuid]; var cityGo = (gnd && gnd.cities && gnd.cities[city]) || {}; var pg = ping[uuid] || {}; var btns = p.querySelectorAll(".bt-city"); var tabPanel = p.querySelector(".bt-rows"); for (var i = 0; i<btns.length; i++) {
      var on = btns[i].getAttribute("data-city") === city; btns[i].classList.toggle("is-on", on); btns[i].setAttribute("aria-selected", on?"true": "false"); btns[i].setAttribute("tabindex", on?"0": "-1"); if (on)tabPanel.setAttribute("aria-labelledby", btns[i].id);
    }
    var sum = [], gsum = []; CARRIERS.forEach(function(cr) {
      var row = p.querySelector('.bt-row[data-car="'+cr[0]+'"]'); var nm = tname(city, cr[0]); var e = pg[nm]; var ms = e && e.avg>0?Math.round(e.avg): 0; var loss = e?Math.round(e.avg>0?e.loss: 100): -1; var msEl = row.querySelector(".bt-ms"); msEl.textContent = ""; if (!e) {
        msEl.textContent = "—"; msEl.style.color = "var(--text-mute)";
      }
      else if (ms>0) {
        msEl.appendChild(document.createTextNode(ms)); msEl.appendChild(el("small", null, "ms")); msEl.style.color = msColor(ms, loss);
      }
      else {
        msEl.textContent = "超时"; msEl.style.color = "var(--bad)";
      }
      var lEl = row.querySelector(".bt-loss"); lEl.textContent = loss >= 0?loss+"%": ""; lEl.title = "丢包率"; lEl.style.color = loss >= 20?"var(--bad)": loss >= 5?"var(--warn)": "var(--text-mute)"; lEl.classList.toggle("tsg-loss-bad", loss >= 10); lEl.classList.toggle("tsg-loss-warn", loss >= 5 && loss<10); row.querySelector(".bt-dot").style.background = e?msColor(ms, loss): "var(--text-mute)"; var bd = row.querySelector(".bt-badge"); var rt = cityRoutes[cr[0]]; var gt = cityGo[cr[0]]; var gextra = ""; if (cr[0] === "联通" && gnd && gnd.gy) {
        gextra = "补充：贵阳联通自有探针（GY-CN）测得 "+lineText(gnd.gy)+(gnd.gy.rtt?" · "+gnd.gy.rtt+" ms": ""); if (!gt)gt = gnd.gy;
      }
      var label = (nd && nd.name) || ""; var goUpdated = gnd && gnd.updated; var backUpdated = nd && nd.updated; var badgeState = [city, gt, rt, gextra, label, goUpdated, backUpdated]; var previousBadgeState = bd.tsgRouteState; if (!previousBadgeState || badgeState.some(function(value, i) {
        return value !== previousBadgeState[i];
      })) {
        var activeLine = document.activeElement; var focusLine = activeLine && bd.contains(activeLine) && (activeLine.classList.contains("is-go")?".is-go": ".is-back"); bd.textContent = ""; bd.appendChild(badge(gt, "go", cr[0], gextra, {
          nodeName: label, updated: goUpdated})); bd.appendChild(badge(rt, "back", cr[0], "", {
          nodeName: label, updated: backUpdated})); bd.tsgRouteState = badgeState; if (focusLine) {
          var nextLine = bd.querySelector(focusLine+".is-tap"); if (nextLine)nextLine.focus();
        }
      }
      if (rt)sum.push(lineText(rt)); if (gt)gsum.push(lineText(gt));
    }); fillSamples(p, uuid); var sumEl = p.querySelector(".bt-sum"); sumEl.textContent = ""; sumEl.appendChild(el("span", "bt-sum-l", gsum.length?"去 "+gsum.join(" · "): "去程待测绘")); sumEl.appendChild(el("span", "bt-sum-l", sum.length?"回 "+sum.join(" · "): nd && nd.error?"回程测绘失败："+nd.error: "回程待测绘")); sumEl.title = city+"三网线路（电信 · 联通 · 移动）\n去程：大陆探针 → 节点（Globalping）\n回程：节点 → 大陆"; var running = routes && routes.running && (routes.running_nodes || []).indexOf(uuid) >= 0; var wEl = p.querySelector(".bt-when"); wEl.textContent = running?"测绘中": agoShort(nd && nd.updated); wEl.title = "回程："+ago(nd && nd.updated)+"\n去程："+ago(gnd && gnd.updated)+"（每 12 小时自动，手动检测每节点 30 分钟一次）"; var btn = p.querySelector(".bt-btn"); btn.disabled = !!running; btn.classList.toggle("is-busy", !!running); var m = msg[uuid], mEl = p.querySelector(".bt-msg"); if (m && m.until>Date.now()) {
      mEl.textContent = m.text; mEl.className = "bt-msg is-"+m.kind;
    }
    else {
      mEl.textContent = ""; mEl.className = "bt-msg";
    }
  }
  function fillSamples(panel, uuid) {
    var entry = samples[uuid]; CARRIERS.forEach(function(cr) {
      var row = panel.querySelector('.bt-row[data-car="'+cr[0]+'"]'); var sq = row.querySelector(".bt-sq"); var vals = (entry && entry.values[taskId[tname(city, cr[0])]]) || []; var frag = document.createDocumentFragment(); for (var k = 0; k<SAMPLES; k++) {
        var v = vals[vals.length-SAMPLES+k]; var dot = document.createElement("i"); if (v === undefined)dot.className = "is-none"; else if (!(v>0)) {
          dot.className = "is-lost"; dot.title = "丢包";
        }
        else {
          dot.style.backgroundColor = msColor(v, 0); dot.title = v+" ms";
        }
        frag.appendChild(dot);
      }
      sq.textContent = ""; sq.appendChild(frag); sq.title = "最近 "+SAMPLES+" 次采样（每分钟一次）";
    });
  }
  function syncLegend(p, show) {
    var old = p.querySelector(".tsg-sq-legend"); if (!show) {
      if (old && old.parentNode)old.parentNode.removeChild(old); return;
    }
    if (old)return; var foot = p.querySelector(".bt-foot"); if (!foot)return; var legend = el("div", "tsg-sq-legend"); var cap = el("span", null, "延迟条·每格1分钟"); legend.appendChild(cap); var items = [["tsg-sw-low", "低延迟"], ["tsg-sw-high", "偏高"], ["tsg-sw-lost", "红框=丢包"], ["tsg-sw-none", "无数据"]]; for (var j = 0; j<items.length; j++) {
      var sp = document.createElement("span"); var sw = document.createElement("i"); sw.className = "tsg-sw "+items[j][0]; sp.appendChild(sw); sp.appendChild(document.createTextNode(items[j][1])); legend.appendChild(sp);
    }
    p.insertBefore(legend, foot);
  }
  function renderAll() {
    if (!routes)return; var cards = document.querySelectorAll(".card"); var availabilityChanged = false; for (var i = 0; i<cards.length; i++) {
      var card = cards[i]; var nmEl = card.querySelector(".card-name"); var uuid = nmEl && nodes[(nmEl.textContent || "").trim()]; var p = card.querySelector(":scope > .bt-panel"); if (!uuid || !routes.nodes[uuid] || card.classList.contains("is-offline")) {
        if (p) {
          p.remove(); availabilityChanged = true;
        }
        continue;
      }
      if (p && p.getAttribute("data-uuid") !== uuid) {
        p.remove(); p = null;
      }
      if (!p) {
        p = buildPanel(uuid); availabilityChanged = true;
      }
      var nx = p.parentNode === card?p.nextElementSibling: null; if (p.parentNode !== card || (nx && !(nx.classList && nx.classList.contains("ipq-panel")))) {
        var ipq = card.querySelector(":scope > .ipq-panel"); if (ipq)card.insertBefore(p, ipq); else card.appendChild(p);
      }
      fill(p, uuid); syncLegend(p, true);
    }
    if (availabilityChanged && bus())bus().emit("lines:availability"); scheduleSamples();
  }
  function say(uuid, text, kind) {
    msg[uuid] = {
      text: text, kind: kind || "info", until: Date.now()+9000}; renderAll(); setTimeout(renderAll, 9100);
  }
  function trigger(uuid) {
    if (busy)return; busy = true; var before = routes && routes.nodes[uuid] && routes.nodes[uuid].updated || 0; q("/grimoire-ops/api/backtrace", {
      method: "POST", credentials: "same-origin", headers: {
        "Content-Type": "application/json"}, body: JSON.stringify( {
        node: uuid})
    }).then(function(r) {
      busy = false; if (r.status === 202) {
        say(uuid, "观测仪已启动，约 1 分钟后呈上去程与回程测绘报告。", "info"); if (routes) {
          routes.running = true; routes.running_nodes = [uuid];
        }
        renderAll(); var n = 0; (function poll() {
          setTimeout(function() {
            loadRoutes(true).then(function() {
              var nd = routes && routes.nodes[uuid]; if ((nd && nd.updated>before && !routes.running) || ++n>36) {
                say(uuid, nd && nd.updated>before?"测绘完成，去程与回程线路已更新。": "测绘超时，稍后再看看。", nd && nd.updated>before?"ok": "warn"); loadSamples().then(renderAll);
              } else {
                renderAll(); poll();
              }
            });
          }, 5000);
        })();
      } else if (r.status === 401) {
        say(uuid, "需要先登录观测公会后台（Komari 管理员）才能发起检测。", "warn");
      } else {
        say(uuid, (r.body && r.body.error) || "检测没有启动（"+r.status+"）", "warn");
      }
    }).catch (function() {
      busy = false; say(uuid, "联络观测仪失败，请稍后再试。", "warn");
    });
  }
  function schedule() {
    clearTimeout(timer); timer = setTimeout(renderAll, 150);
  }
  function boot() {
    var root = document.getElementById("root"); if (!root)return; var B = bus(); if (B) {
      B.setTraceOpener(openTrace); B.lineReadings = function(uuid) {
        var readings = ping[uuid] || {}; return CARRIERS.map(function(carrier) {
          return readings[tname(city, carrier[0])];
        });
      }; B.onDomChange(renderAll, 150); B.on("book:node", scheduleSamples); B.on("data:nodes", function(j) {
        applyNodes(j); renderAll();
      }); B.on("data:tasks", function(j) {
        applyTasks(j); renderAll();
      }); B.on("data:ping", function(j) {
        applyPing(j); renderAll();
      }); B.on("data:routes", function(j) {
        applyRoutes(j); renderAll();
      }); B.on("city", function(c) {
        if (CITIES.indexOf(c) >= 0 && c !== city) {
          city = c; renderAll();
        }
      });
    } else if (window.MutationObserver) {
      new MutationObserver(function(list) {
        for (var i = 0; i<list.length; i++) {
          var t = list[i].target; if (t.closest && (t.closest(".bt-panel") || t.closest(".ipq-panel")))continue; return schedule();
        }
      }).observe(root, {
        childList: true, subtree: true}); setInterval(function() {
        if (!document.hidden)loadPing().then(renderAll);
      }, 30000); setInterval(function() {
        if (!document.hidden)loadRoutes().then(renderAll);
      }, 300000); setInterval(function() {
        if (!document.hidden) {
          loadNodes(); loadTasks();
        } }, 600000);
    }
    Promise.all([loadNodes(), loadTasks(), loadRoutes(), loadPing()]).then(renderAll); window.addEventListener("scroll", scheduleSamples); window.addEventListener("resize", scheduleSamples); document.addEventListener("visibilitychange", scheduleSamples); setInterval(scheduleSamples, 30000);
  }
  if (document.readyState === "loading")document.addEventListener("DOMContentLoaded", boot); else boot();
})();
