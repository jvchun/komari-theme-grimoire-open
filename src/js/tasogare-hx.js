(function() {
  "use strict"; var CITIES = ["山东", "北京", "上海", "广州"]; var CARS = ["电信", "联通", "移动"]; var TASKNAME = {
    山东: {
      电信: "山东电信", 联通: "青岛联通", 移动: "山东移动"} }; var RANK = {
    精品: 3, 优质: 2, 普通: 1}; var CHANGE_DAYS = 7; var FILTER_KEY = "tsg-hx-filter"; var nodes = {}, groups = {}, nodeMeta = {}, routes = null, ipq = null, health = null, upstream = null, ping = {}; var isAdmin = false, editModal = null, fmenuOpen = false; var mainFilter = (function() {
    try {
      var f = localStorage.getItem(FILTER_KEY); return["all", "tierS", "ipGood", "unlock", "lowSteal"].indexOf(f) >= 0?f: "all";
    } catch (e) {
      return"all";
    }
  })(); var timer = 0, open = {}, modal = null, chgModal = null, sortKey = "lat", sortDir = 1, tblCity = null, tblFilter = "all", bubbleIdx = 0; var errDismissKey = "", errBusy = false, lastErrSig = ""; var OPS_LABELS = {
    routes: "三网线路", ipq: "IP 能力", health: "宿主体检", upstream: "BGP 上游"}; var COST_FX = {
    "￥": 1, "¥": 1, "CNY": 1, "€": 7.30, "EUR": 7.30, "$": 6.67, "USD": 6.67}; var costTotal = null, costTip = "", statObs = null; function bus() {
    return window.__TSG || null;
  }
  function q(u, opt) {
    return fetch(u, opt).then(function(r) {
      return r.json();
    }).catch (function() {
      return null;
    });
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag); if (cls)e.className = cls; if (text != null)e.textContent = text; return e;
  }
  function curCity() {
    if (bus())return bus().curCity(); try {
      var c = localStorage.getItem("tsg-bt-city"); return CITIES.indexOf(c) >= 0?c: "山东";
    } catch (e) {
      return"山东";
    }
  }
  function tname(c, car) {
    return(TASKNAME[c] && TASKNAME[c][car]) || c+car;
  }
  function ago(ts) {
    var s = Math.max(0, Date.now()/1000-ts); if (s<3600)return Math.max(1, Math.round(s/60))+" 分钟前"; if (s<86400)return Math.round(s/3600)+" 小时前"; return Math.round(s/86400)+" 天前";
  }
  function fmt(v, d) {
    return v == null?"—": (Math.round(v*Math.pow(10, d || 0))/Math.pow(10, d || 0)).toString();
  }
  function fmtMoney(n) {
    var s = (Math.round(n*10)/10).toFixed(1); var ps = s.split("."); ps[0] = ps[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return"¥"+ps.join(".");
  }
  function recalcCost() {
    var uuids = Object.keys(nodeMeta); if (!uuids.length)return; var total = 0, paid = [], unknown = [], free = []; uuids.forEach(function(u) {
      var m = nodeMeta[u]; if (!m)return; if (m.price>0 && m.billing_cycle>0) {
        var rate = COST_FX[m.currency]; if (rate === undefined)rate = 1; var monthly = m.price*rate*30/m.billing_cycle; total += monthly; paid.push((m.name || u)+" "+fmtMoney(monthly));
      } else if (m.price>0) {
        unknown.push((m.name || u)+" "+(m.currency || "$")+fmt(m.price, 2)+" 周期未知");
      } else {
        free.push(m.name || u);
      }
    }); costTotal = Math.round(total*10)/10; var tip = "按各节点价格折算 30 天（€1≈¥7.30，$1≈¥6.67）："+(paid.length?paid.join(" · "): "暂无计费节点"); if (unknown.length)tip += "；未计入："+unknown.join("、"); if (free.length)tip += "；免费："+free.join("、"); costTip = tip;
  }
  function replaceRegionStat() {
    if (costTotal === null)return; var stats = document.querySelectorAll(".stats .stat"); var valTxt = fmtMoney(costTotal); for (var i = 0; i<stats.length; i++) {
      var st = stats[i]; var lbl = st.querySelector(".stat-label"); var val = st.querySelector(".stat-value"); if (!lbl || !val)continue; var lt = (lbl.textContent || "").trim(); var isTarget = st.getAttribute("data-tsg-cost") === "1" || lt.indexOf("地区") >= 0 || lt.indexOf("Region") >= 0 || lt === "每月消费"; if (!isTarget)continue; st.setAttribute("data-tsg-cost", "1"); if (lt !== "每月消费")lbl.textContent = "每月消费"; if ((val.textContent || "").trim() !== valTxt)val.textContent = valTxt; if (st.getAttribute("title") !== costTip)st.setAttribute("title", costTip);
    }
  }
  var statTimer = 0; function watchStats() {
    if (statObs || typeof MutationObserver === "undefined")return; var stats = document.querySelector(".stats"); if (!stats)return; statObs = new MutationObserver(function() {
      clearTimeout(statTimer); statTimer = setTimeout(replaceRegionStat, 120);
    }); statObs.observe(stats, {
      childList: true, subtree: true, characterData: true});
  }
  function applyMe(j) {
    isAdmin = !!(j && j.logged_in);
  }
  function applyNodes(j) {
    var d = (j && (j.data || j)) || []; if (!d.forEach)return; nodes = {}; groups = {}; nodeMeta = {}; d.forEach(function(n) {
      nodes[n.name] = n.uuid; groups[n.uuid] = n.group || ""; nodeMeta[n.uuid] = {
        name: n.name || "", group: n.group || "", tags: n.tags || "", traffic_limit: Number(n.traffic_limit || 0), traffic_limit_type: n.traffic_limit_type || "sum", expired_at: n.expired_at || "", price: n.price != null?Number(n.price): 0, currency: n.currency || "$", billing_cycle: n.billing_cycle != null?Number(n.billing_cycle): 30
      };
    }); recalcCost(); replaceRegionStat();
  }
  function applyRoutes(j) {
    if (j && j.nodes)routes = j;
  }
  function applyIpq(j) {
    if (j && j.nodes)ipq = j;
  }
  function applyUp(j) {
    if (j && j.nodes)upstream = j;
  }
  function applyHealth(j) {
    if (j && j.nodes)health = j;
  }
  function applyPing(j) {
    var res = (j && j.result) || {}; ping = {}; Object.keys(res).forEach(function(u) {
      var p = (res[u] && res[u].ping) || {}, o = {}; Object.keys(p).forEach(function(k) {
        var e = p[k]; if (e)o[e.name || k] = e;
      }); ping[u] = o;
    });
  }
  function checkAdmin(force) {
    if (bus())return bus().get("me", force).then(applyMe); return q("/api/me", {
      credentials: "same-origin", cache: "no-store"}).then(applyMe);
  }
  function loadNodes(force) {
    if (bus())return bus().get("nodes", force).then(applyNodes); return q("/api/nodes").then(applyNodes);
  }
  function daysLeft(uuid) {
    var m = nodeMeta[uuid]; if (!m || !m.expired_at)return null; var ts = Date.parse(m.expired_at); if (isNaN(ts))return null; var y = new Date(ts).getFullYear(); if (y<2020 || y>2090)return null; return Math.ceil((ts-Date.now())/86400000);
  }
  function loadRoutes(force) {
    return bus()?bus().get("routes", force).then(applyRoutes): q("/grimoire-ops/routes", {
      cache: "no-store"}).then(applyRoutes);
  }
  function loadIpq(force) {
    return bus()?bus().get("ipq", force).then(applyIpq): q("/grimoire-ops/ipq", {
      cache: "no-store"}).then(applyIpq);
  }
  function loadUp(force) {
    return bus()?bus().get("upstream", force).then(applyUp): q("/grimoire-ops/upstream", {
      cache: "no-store"}).then(applyUp);
  }
  function loadHealth(force) {
    return bus()?bus().get("health", force).then(applyHealth): q("/grimoire-ops/health", {
      cache: "no-store"}).then(applyHealth);
  }
  function loadPing(force) {
    if (bus())return bus().get("ping", force).then(applyPing); return q("/api/rpc2", {
      method: "POST", headers: {
        "Content-Type": "application/json"}, body: JSON.stringify( {
        jsonrpc: "2.0", id: 1, method: "common:getNodesLatestStatus"})
    }).then(applyPing);
  }
  function healthInfo(uuid) {
    var h = health && health.nodes && health.nodes[uuid]; if (!h || !h.latest)return null; var s = h.sum || {}, lv = s.level || {}, L = h.latest; var st = s.steal_load || {}, fs = s.fsync_ms || {}, io = s.iowait || {}; var bbr = L.cc === "bbr", bm = s.bench_ms || {}, ref = h.bench_ref || {}; return {
      spLv: lv.speed || "na", slow: bm.slow_pct, bench: bm.med != null?bm.med: L.bench_ms, benchMax: bm.max, benchRef: ref.ms, awk: L.bench_awk || "awk", cpuLv: lv.cpu || "na", ioLv: lv.io || "na", bbr: bbr, steal: st.med != null?st.med: L.steal_load, stealMax: st.max, fsync: fs.med != null?fs.med: L.fsync_ms, fsyncMax: fs.max, ioMax: io.max, cc: L.cc || "?", qdisc: L.qdisc || "?", virt: L.virt, n: st.n || 1, hist: (h.hist || []).slice(-43), at: h.updated
    };
  }
  var LVTXT = {
    ok: "正常", mild: "轻度", warn: "偏高", bad: "严重", na: "—"}; var CPUTXT = {
    ok: "干净", mild: "轻度争抢，共享核常态", warn: "明显争抢", bad: "重度争抢", na: "—"}; function healthRow(uuid) {
    var i = healthInfo(uuid); if (!i)return null; var r = el("div", "hx-health num"); r.appendChild(el("span", "hx-cap", "宿主")); var a = el("span", "hx-item hx-"+i.cpuLv); a.appendChild(el("i", "hx-dot")); a.appendChild(document.createTextNode("CPU 争抢 "+fmt(i.steal, 1)+"%")); r.appendChild(a); var b = el("span", "hx-item hx-"+i.ioLv); b.appendChild(el("i", "hx-dot")); b.appendChild(document.createTextNode("磁盘 "+fmt(i.fsync, 1)+"ms")); r.appendChild(b); var c = el("span", "hx-item hx-"+(i.bbr?"ok": "warn")); c.appendChild(el("i", "hx-dot")); c.appendChild(document.createTextNode(i.bbr?"BBR": i.cc)); r.appendChild(c); if (i.spLv === "warn" || i.spLv === "bad") {
      var d = el("span", "hx-item hx-"+i.spLv); d.appendChild(el("i", "hx-dot")); d.appendChild(document.createTextNode("变慢 +"+fmt(i.slow, 0)+"%")); r.appendChild(d);
    }
    r.appendChild(el("span", "hx-more", open["h"+uuid]?"收起": "详情")); r.title = "宿主体检（近 24 小时 "+i.n+" 次采样）\n"+"CPU 争抢：满载时被宿主机抢占的 CPU 比例（CPU Steal；<2% 干净、2–5% 常态、5–10% 明显、≥10% 重度），中位 "+fmt(i.steal, 1)+"%、峰值 "+fmt(i.stealMax, 1)+"%（"+CPUTXT[i.cpuLv]+"）\n"+"磁盘：4K 同步写延迟，中位 "+fmt(i.fsync, 1)+" ms、峰值 "+fmt(i.fsyncMax, 1)+" ms；iowait 峰值 "+fmt(i.ioMax, 1)+"%（"+LVTXT[i.ioLv]+"）\n"+benchTxt(i)+"\n"+"拥塞控制 "+i.cc+" · 队列 "+i.qdisc+(i.virt?" · "+i.virt: "")+"\n"+ago(i.at)+"采样"; return expandable(r, "h"+uuid, function() {
      return healthDet(i);
    });
  }
  function dchip(cls, text) {
    return el("span", "hx-m hx-"+cls, text);
  }
  function dkv(k, bodyFn) {
    var row = el("div", "hx-dr"); row.appendChild(el("span", "hx-dk", k)); var v = el("div", "hx-dv"); bodyFn(v); row.appendChild(v); return row;
  }
  function healthDet(i) {
    var d = el("div", "hx-det"); var hd = el("div", "hx-dh"); var hl = el("span", "hx-dhl"); hl.appendChild(el("b", null, "宿主体检")); hl.appendChild(el("span", "hx-dpill", "近 24h · "+i.n+" 次")); hd.appendChild(hl); hd.appendChild(el("span", "hx-dhr", ago(i.at)+"采样")); d.appendChild(hd); var rows = el("div", "hx-drows"); rows.appendChild(dkv("CPU 争抢", function(v) {
      var top = el("div", "hx-dline"); top.appendChild(dchip(i.cpuLv, CPUTXT[i.cpuLv] || "—")); top.appendChild(el("span", "hx-dnum", "中位 "+fmt(i.steal, 1)+"% · 峰值 "+fmt(i.stealMax, 1)+"%")); v.appendChild(top); v.appendChild(el("div", "hx-dsub", "满载时被宿主机抢占的 CPU 比例（<2% 干净 · 2–5% 常态 · 5–10% 明显 · ≥10% 重度）"));
    })); rows.appendChild(dkv("磁盘", function(v) {
      var top = el("div", "hx-dline"); top.appendChild(dchip(i.ioLv, LVTXT[i.ioLv] || "—")); top.appendChild(el("span", "hx-dnum", "4K 同步写 中位 "+fmt(i.fsync, 1)+" ms · 峰值 "+fmt(i.fsyncMax, 1)+" ms")); v.appendChild(top); v.appendChild(el("div", "hx-dsub", "iowait 峰值 "+fmt(i.ioMax, 1)+"%"));
    })); rows.appendChild(dkv("单核", function(v) {
      var top = el("div", "hx-dline"); if (i.bench == null) {
        top.appendChild(el("span", "hx-dsub", "暂无数据"));
      } else if (i.slow == null) {
        top.appendChild(el("span", "hx-dnum", "固定计算 "+fmt(i.bench, 0)+" ms")); v.appendChild(top); v.appendChild(el("div", "hx-dsub", "基线采集中（满 4 次后开始比较）")); return;
      } else {
        top.appendChild(dchip(i.spLv, LVTXT[i.spLv] || "—")); top.appendChild(el("span", "hx-dnum", "中位 "+fmt(i.bench, 0)+" ms · 较最佳 "+fmt(i.benchRef, 0)+" ms "+(i.slow>0?"慢 "+fmt(i.slow, 0)+"%": "持平")));
      }
      v.appendChild(top);
    })); d.appendChild(rows); if (i.hist && i.hist.length>1) {
      d.appendChild(healthSparkRow(i.hist));
    }
    var chips = el("div", "hx-dchips"); chips.appendChild(el("span", "hx-dpill", "拥塞 "+i.cc)); chips.appendChild(el("span", "hx-dpill", "队列 "+i.qdisc)); if (i.virt)chips.appendChild(el("span", "hx-dpill", i.virt)); d.appendChild(chips); return d;
  }
  function hhmm(ts) {
    if (!ts)return""; var dt = new Date(ts*1000); var h = dt.getHours(), m = dt.getMinutes(); return(h<10?"0": "")+h+":"+(m<10?"0": "")+m;
  }
  function sparkCol(key, v) {
    if (key === "steal_load")return v<2?"var(--ok)": v<5?"#b58d3d": v<10?"var(--warn)": "var(--bad)"; return v <= 5?"var(--ok)": v <= 20?"var(--warn)": "var(--bad)";
  }
  function makeSpark(hist, key, label, unit, floorMax) {
    var box = el("div", "hx-spbox"); var cap = el("div", "hx-spcap"); cap.appendChild(el("span", null, label)); var max = floorMax; hist.forEach(function(x) {
      var v = Number(x[key] || 0); if (v>max)max = v;
    }); var latest = hist[hist.length-1]; cap.appendChild(el("b", null, fmt(latest && latest[key], 1)+unit)); box.appendChild(cap); var bars = el("div", "hx-spark"); hist.forEach(function(x) {
      var v = Number(x[key] || 0); var pct = Math.max(12, Math.min(100, Math.round(v/max*100))); var bar = document.createElement("i"); bar.style.height = pct+"%"; bar.style.backgroundColor = sparkCol(key, v); bar.title = hhmm(x.at)+" · "+label+" "+fmt(v, 1)+unit; bars.appendChild(bar);
    }); box.appendChild(bars); if (hist.length>1) {
      var axis = el("div", "hx-spaxis"); axis.appendChild(el("span", null, hhmm(hist[0].at) || "-24h")); axis.appendChild(el("span", null, hhmm(hist[hist.length-1].at) || "现在")); box.appendChild(axis);
    }
    return box;
  }
  function healthSparkRow(hist) {
    var w = el("div", "hx-dhist"); w.appendChild(makeSpark(hist, "steal_load", "24h CPU 争抢波动", "%", 5)); w.appendChild(makeSpark(hist, "fsync_ms", "24h 磁盘延迟", "ms", 10)); return w;
  }
  function benchTxt(i) {
    if (i.bench == null)return"单核：暂无数据"; if (i.slow == null)return"单核：固定计算 "+fmt(i.bench, 0)+" ms（基线采集中，满 4 次后开始比较）"; return"单核：固定计算中位 "+fmt(i.bench, 0)+" ms，比这台机器最好时的 "+fmt(i.benchRef, 0)+" ms "+(i.slow>0?"慢 "+fmt(i.slow, 0)+"%": "持平")+"（"+LVTXT[i.spLv]+"）";
  }
  function benchCell(i) {
    if (!i || i.bench == null)return"—"; if (i.slow == null)return"采集中"; return i.slow<5?"正常": "+"+fmt(i.slow, 0)+"%";
  }
  function changes(uuid) {
    var nd = routes && routes.nodes && routes.nodes[uuid]; var out = []; if (!nd || !nd.cities)return out; var now = Date.now()/1000; CITIES.forEach(function(c) {
      CARS.forEach(function(car) {
        var x = nd.cities[c] && nd.cities[c][car]; if (!x)return; if (x.change && now-x.change.at<CHANGE_DAYS*86400) {
          out.push( {
            city: c, car: car, from: x.change.from, to: x.change.to, at: x.change.at, dir: x.change.dir || "side"});
        } else if (x.pending && x.stable) {
          out.push( {
            city: c, car: car, from: x.stable, to: x.pending.to, at: x.pending.since, dir: "pending"});
        }
      });
    }); var w = {
      down: 0, side: 1, pending: 2, up: 3}; out.sort(function(a, b) {
      return(w[a.dir]-w[b.dir]) || (b.at-a.at);
    }); return out;
  }
  var KINDTXT = {
    "优化": "优化线路商", "回国": "国内运营商国际网", "国际": "国际骨干", "云": "云厂商", "未知": "未收录"}; var KINDCLS = {
    "优化": "s", "回国": "a", "国际": "b", "云": "b", "未知": "na"}; function asTxt(x) {
    return"AS"+x.asn+" "+(x.holder || x.name)+"（"+(KINDTXT[x.kind] || x.kind)+"）";
  }
  function upChip(r, x, tail) {
    var s = el("span", "hx-item hx-k"+(KINDCLS[x.kind] || "na")); s.appendChild(el("i", "hx-dot")); var full = x.name+(tail || ""); var t = el("span", "hx-txt", full); t.title = full; s.appendChild(t); r.appendChild(s);
  }
  function upRow(uuid) {
    var u = upstream && upstream.nodes && upstream.nodes[uuid]; if (!u || !u.origin)return null; var r = el("div", "hx-up"); r.appendChild(el("span", "hx-cap", "上游")); var lines = ["BGP 上游（RIPE RIS 全球 "+(u.paths || 0)+" 条路由"+(u.prefix_len?"，前缀 /"+u.prefix_len: "")+"）"]; var o = u.origin, ups = u.upstreams || []; if (u.direct) {
      upChip(r, o, " 直连"); lines.push("这个 IP 由 "+asTxt(o)+" 直接宣告。它本身就是骨干网或云厂商，再往上只是对等互联，不算上游。");
    } else {
      var main = ups.filter(function(x) {
        return x.share >= 10;
      }); if (!main.length && ups.length)main = [ups[0]]; if (o.known && (o.kind === "优化" || o.kind === "回国")) {
        upChip(r, o); r.appendChild(el("span", "hx-arr", "←"));
      }
      main.slice(0, 2).forEach(function(x) {
        upChip(r, x, main.length>1?" "+fmt(x.share, 0)+"%": "");
      }); if (main.length>2)r.appendChild(el("span", "hx-arr", "+"+(main.length-2))); lines.push("IP 归属："+asTxt(o)); ups.forEach(function(x) {
        lines.push("上游："+asTxt(x)+" 占 "+fmt(x.share, 1)+"%");
      });
    }
    var ch = (u.changes || []); if (ch.length) {
      var c = ch[ch.length-1]; var w = el("span", "hx-item hx-warn"); w.appendChild(el("i", "hx-dot")); w.appendChild(document.createTextNode("上游变动")); r.appendChild(w); ch.forEach(function(c) {
        lines.push("上游变动："+(c.from || []).join("、")+" → "+(c.to || []).join("、")+" · "+ago(c.at));
      });
    }
    r.appendChild(el("span", "hx-more", open["u"+uuid]?"收起": "详情")); lines.push(""); lines.push("只看全球 BGP 路由。商家如果只对回国方向做优化，以卡片里的回程线路为准。"); lines.push(u.error?u.error: ago(u.at)+"更新，每天一次"); r.title = lines.join("\n"); return expandable(r, "u"+uuid, function() {
      return upDet(u);
    });
  }
  function asKindBadge(x) {
    var k = KINDCLS[x.kind] || "na"; var cls = k === "s"?"hx-ts": k === "a"?"hx-ta": k === "b"?"hx-tb": "hx-tna"; var b = el("span", "hx-dpill hx-dkind "+cls, KINDTXT[x.kind] || x.kind); return b;
  }
  function upDet(u) {
    var d = el("div", "hx-det"); var hd = el("div", "hx-dh"); var hl = el("span", "hx-dhl"); hl.appendChild(el("b", null, "BGP 上游")); hl.appendChild(el("span", "hx-dpill", "RIPE RIS 全球 "+(u.paths || 0)+" 条"+(u.prefix_len?" · /"+u.prefix_len: ""))); hd.appendChild(hl); hd.appendChild(el("span", "hx-dhr", u.error?"异常": ago(u.at)+" · 每日")); d.appendChild(hd); var rows = el("div", "hx-drows"); var o = u.origin; rows.appendChild(dkv("归属", function(v) {
      var top = el("div", "hx-dline"); top.appendChild(el("span", "hx-das", "AS"+o.asn)); top.appendChild(el("span", "hx-dname", o.holder || o.name)); top.appendChild(asKindBadge(o)); v.appendChild(top); if (u.direct)v.appendChild(el("div", "hx-dsub", "本身为骨干网或云厂商直接宣告，再往上为对等互联（无上游）"));
    })); if (!u.direct) {
      (u.upstreams || []).forEach(function(x) {
        rows.appendChild(dkv("上游", function(v) {
          var top = el("div", "hx-dline"); top.appendChild(el("span", "hx-das", "AS"+x.asn)); top.appendChild(el("span", "hx-dname", x.holder || x.name)); top.appendChild(asKindBadge(x)); top.appendChild(el("span", "hx-dpct", fmt(x.share, 1)+"%")); v.appendChild(top);
        }));
      });
    }
    (u.changes || []).forEach(function(c) {
      rows.appendChild(dkv("变动", function(v) {
        var top = el("div", "hx-dline"); top.appendChild(dchip("warn", (c.from || []).join("、")+" → "+(c.to || []).join("、"))); top.appendChild(el("span", "hx-dsub", ago(c.at))); v.appendChild(top);
      }));
    }); d.appendChild(rows); d.appendChild(el("div", "hx-dfoot"+(u.error?" hx-warn": ""), u.error || "仅看全球 BGP 路由；若商家对回国方向单独优化，以三网回程为准")); return d;
  }
  var DIRTXT = {
    down: "线路劣化", up: "线路升级", side: "线路变动", pending: "疑似变动"}; function alertRow(uuid) {
    var cs = changes(uuid); if (!cs.length)return null; var top = cs[0]; var r = el("div", "hx-alert hx-"+top.dir); var hd = el("div", "hx-alert-hd"); var tx = el("span", "hx-alert-txt"); tx.appendChild(el("b", null, DIRTXT[top.dir])); tx.appendChild(document.createTextNode(" "+top.city+top.car+" 回程 "+top.from+" → "+top.to+(top.dir === "pending"?"（待复核）": " · "+ago(top.at))+(cs.length>1?" 等 "+cs.length+" 项": ""))); hd.appendChild(tx); hd.appendChild(el("span", "hx-more", open["a"+uuid]?"收起": "详情")); r.appendChild(hd); r.title = cs.map(function(c) {
      return DIRTXT[c.dir]+"："+c.city+c.car+" 回程 "+c.from+" → "+c.to+" · "+ago(c.at);
    }).join("\n")+"\n\n跳变需连续两次测绘确认；只出现一次的记为「疑似变动」，下次测绘复核。记录保留 "+CHANGE_DAYS+" 天。"; return expandable(r, "a"+uuid, function() {
      return alertDet(cs);
    });
  }
  function alertDet(cs) {
    var d = el("div", "hx-det"); var rows = el("div", "hx-drows"); cs.forEach(function(c) {
      var row = el("div", "hx-dr"); var badgeCls = c.dir === "down"?"bad": c.dir === "up"?"ok": "warn"; row.appendChild(dchip(badgeCls, DIRTXT[c.dir])); row.appendChild(el("span", "hx-dnum", c.city+c.car+" 回程 "+c.from+" → "+c.to)); row.appendChild(el("span", "hx-dhr", ago(c.at))); rows.appendChild(row);
    }); d.appendChild(rows); d.appendChild(el("div", "hx-dfoot", "跳变需连续两次测绘确认；单次记为「疑似变动」，记录保留 "+CHANGE_DAYS+" 天。")); return d;
  }
  function expandable(r, key, buildDet) {
    r.classList.add("hx-tap"); r.setAttribute("role", "button"); r.setAttribute("tabindex", "0"); r.setAttribute("aria-expanded", open[key]?"true": "false"); r.setAttribute("data-k", key); if (open[key]) {
      r.classList.add("is-open"); if (buildDet) {
        r.appendChild(buildDet());
      } else {
        var d = el("div", "hx-det"); r.title.split("\n").forEach(function(ln) {
          d.appendChild(ln?el("div", null, ln): el("div", "hx-sp"));
        }); r.appendChild(d);
      }
    }
    return r;
  }
  function onTap(e) {
    var t = e.target && e.target.closest && e.target.closest(".hx-tap"); if (!t || e.type === "keydown" && e.key !== "Enter" && e.key !== " ")return; if (e.target.closest(".hx-det"))return; var card = t.closest(".card"); e.preventDefault(); e.stopPropagation(); var k = t.getAttribute("data-k"); var next = !open[k]; var B = bus(); if (next && B)B.emit("diagnostic:opening", card); open = {}; if (next)open[k] = true; renderCards(); if (B)B.emit("diagnostic:toggle", {
      card: card, panel: t, open: next});
  }
  function same(a, b) {
    if (!a && !b)return true; if (!a || !b)return false; return a.className === b.className && a.textContent === b.textContent && a.title === b.title;
  }
  function anchorFor(card, cls) {
    var tail = card.querySelector(":scope > .bt-panel") || card.querySelector(":scope > .ipq-panel"); if (cls === "hx-up")return tail; if (cls === "hx-health")return card.querySelector(":scope > .hx-up") || tail; if (cls === "hx-alert")return card.querySelector(":scope > .hx-health") || card.querySelector(":scope > .hx-up") || tail; return tail;
  }
  function place(card, cls, fresh) {
    var old = card.querySelector(":scope > ."+cls); var anchor = anchorFor(card, cls); var inPlace = old && (anchor?old.nextElementSibling === anchor: card.lastElementChild === old); if (same(old, fresh) && (!old || inPlace))return; if (old)old.parentNode.removeChild(old); if (!fresh)return; if (anchor)card.insertBefore(fresh, anchor); else card.appendChild(fresh);
  }
  function ensureUnlimBar(card) {
    var br = card.querySelector(".bar-row"); if (!br)return; var items = []; for (var j = 0; j<br.children.length; j++) {
      if (br.children[j].tagName === "DIV")items.push(br.children[j]);
    }
    if (items.length === 3 && !br.querySelector(".hx-bar-unlim")) {
      var slot = el("div", "hx-bar-unlim"); var lb = el("div", "bar-label"); lb.appendChild(el("span", null, "流量")); lb.appendChild(el("span", "bar-value", "不限")); slot.appendChild(lb); var trk = el("div", "bar-track"); trk.appendChild(el("div", "bar-fill")); slot.appendChild(trk); br.appendChild(slot);
    }
  }
  function expText(d) {
    return d<0?"已到期": "剩 "+d+" 天";
  }
  function ensureExpBadge(card, uuid) {
    var d = daysLeft(uuid); var old = card.querySelector(".hx-exp-tag"); var tags = card.querySelector(".card-tags"); var nativeExp = null; if (tags) {
      var ts = tags.querySelectorAll(".tag"); for (var k = 0; k<ts.length; k++) {
        if (!ts[k].classList.contains("hx-exp-tag") && /剩\s*\d+\s*天|已到期/.test(ts[k].textContent || "")) {
          nativeExp = ts[k]; break;
        }
      }
    }
    if (d == null || d>30) {
      if (old && old.parentNode)old.parentNode.removeChild(old); if (nativeExp) {
        nativeExp.classList.remove("hx-exp-warn"); nativeExp.classList.remove("hx-exp-urgent");
      }
      return;
    }
    if (nativeExp) {
      if (old && old.parentNode)old.parentNode.removeChild(old); nativeExp.classList.toggle("hx-exp-urgent", d <= 7); nativeExp.classList.toggle("hx-exp-warn", d>7); nativeExp.title = "到期日："+(nodeMeta[uuid].expired_at || "").slice(0, 10); return;
    }
    var txt = expText(d); var cls = "tag tag-warn hx-exp-tag "+(d <= 7?"hx-exp-urgent": "hx-exp-warn"); if (old && old.textContent === txt && old.className === cls)return; if (old && old.parentNode)old.parentNode.removeChild(old); if (!tags) {
      var foot = card.querySelector(".card-foot"); tags = el("div", "card-tags"); if (foot && foot.parentNode === card)card.insertBefore(tags, foot.nextSibling); else card.appendChild(tags);
    }
    var b = el("span", cls, txt); b.title = "到期日："+(nodeMeta[uuid].expired_at || "").slice(0, 10); tags.insertBefore(b, tags.firstChild);
  }
  function matchMainCard(name, uuid) {
    if (mainFilter === "all")return true; var r = rowData(name, uuid, curCity()); return matchFilter(r, mainFilter);
  }
  function ensureEditBtn(card, uuid) {
    var old = card.querySelector(".hx-edit-btn"); if (!isAdmin || !uuid) {
      if (old && old.parentNode)old.parentNode.removeChild(old); return;
    }
    if (old && old.getAttribute("data-u") === uuid && old.parentNode && old.parentNode.classList.contains("card-head"))return; if (old && old.parentNode)old.parentNode.removeChild(old); var host = card.querySelector(".card-head") || card.querySelector(".card-tags"); if (!host)return; var b = el("button", "hx-edit-btn", "✎"); b.type = "button"; b.setAttribute("data-u", uuid); b.setAttribute("aria-label", "编辑节点"); b.title = "编辑节点（名称、每月流量、到期时间等）"; b.addEventListener("click", function(e) {
      e.preventDefault(); e.stopPropagation(); openEditModal(uuid, b);
    }); host.appendChild(b);
  }
  function closeEditModal() {
    if (!editModal)return; if (bus())bus().modalLock.close("edit"); else {
      document.removeEventListener("keydown", onEditKey); if (!modal && !chgModal)document.documentElement.classList.remove("hx-lock");
    }
    if (editModal.parentNode)editModal.parentNode.removeChild(editModal); editModal = null;
  }
  function onEditKey(e) {
    if (e.key === "Escape" || e.keyCode === 27)closeEditModal();
  }
  function fInput(label, sub, type, val, ph, cls) {
    var col = el("div", "hx-fcol"+(cls?" "+cls: "")); var lb = el("label", "hx-flbl", label); if (sub)lb.appendChild(el("small", null, sub)); col.appendChild(lb); var inp = document.createElement("input"); inp.className = "hx-inp"; inp.type = type || "text"; inp.value = val != null?String(val): ""; if (ph)inp.placeholder = ph; col.appendChild(inp); return {
      col: col, inp: inp};
  }
  function fSelect(label, opts, val, cls) {
    var col = el("div", "hx-fcol"+(cls?" "+cls: "")); col.appendChild(el("label", "hx-flbl", label)); var sel = document.createElement("select"); sel.className = "hx-inp"; opts.forEach(function(o) {
      var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; if (o[0] === val)op.selected = true; sel.appendChild(op);
    }); col.appendChild(sel); return {
      col: col, inp: sel};
  }
  function openEditModal(uuid, origin) {
    if (editModal)closeEditModal(); var m = nodeMeta[uuid]; if (!m)return; editModal = el("div", "hx-back"); var p = el("div", "hx-panel"); p.style.maxWidth = "520px"; var head = el("div", "hx-head"); var title = "编辑节点 · "+m.name; head.appendChild(el("span", "hx-ttl", title)); p.setAttribute("aria-label", title); var x = el("button", "hx-x", "×"); x.type = "button"; x.setAttribute("aria-label", "关闭"); x.addEventListener("click", closeEditModal); head.appendChild(x); p.appendChild(head); var form = el("form", "hx-form"); var r1 = el("div", "hx-frow"); var iName = fInput("VPS 名称", "", "text", m.name, "例如 HK-Node"); var iGroup = fInput("分组", "", "text", m.group, "例如 亚太", "is-sm"); r1.appendChild(iName.col); r1.appendChild(iGroup.col); form.appendChild(r1); var r2 = el("div", "hx-frow"); var iTags = fInput("标签", "多个用分号 ; 分隔", "text", m.tags, "例如 香港;CN2 GIA"); r2.appendChild(iTags.col); form.appendChild(r2); var r3 = el("div", "hx-frow"); var gb = m.traffic_limit>0?Math.round((m.traffic_limit/1073741824)*100)/100: 0; var iTraffic = fInput("每月流量上限 (GB)", "填 0 为不限", "number", gb, "0"); iTraffic.inp.step = "any"; iTraffic.inp.min = "0"; var iTType = fSelect("统计方式", [["sum", "双向总计 (上行+下行)"], ["max", "取较大值 (max)"], ["up", "仅计上行"], ["down", "仅计下行"]], m.traffic_limit_type || "sum", "is-sm"); r3.appendChild(iTraffic.col); r3.appendChild(iTType.col); form.appendChild(r3); var r4 = el("div", "hx-frow"); var expDate = ""; if (m.expired_at) {
      var ts = Date.parse(m.expired_at); if (!isNaN(ts)) {
        var yr = new Date(ts).getFullYear(); if (yr >= 2020 && yr <= 2090)expDate = m.expired_at.slice(0, 10);
      }
    }
    var iExp = fInput("到期时间", "留空为不限期", "date", expDate, ""); var iCycle = fInput("续费周期 (天)", "30月/90季/365年", "number", m.billing_cycle, "30", "is-sm"); r4.appendChild(iExp.col); r4.appendChild(iCycle.col); form.appendChild(r4); var r5 = el("div", "hx-frow"); var iPrice = fInput("价格", "填 0 为免费", "number", m.price, "0", "is-sm"); iPrice.inp.step = "any"; iPrice.inp.min = "0"; var iCur = fSelect("币种", [["$", "$ 美元"], ["￥", "￥ 人民币"], ["€", "€ 欧元"], ["£", "£ 英镑"]], m.currency || "$", "is-sm"); r5.appendChild(iPrice.col); r5.appendChild(iCur.col); form.appendChild(r5); var act = el("div", "hx-fact"); var msg = el("span", "hx-fmsg", ""); var btnCancel = el("button", "hx-fbtn", "取消"); btnCancel.type = "button"; btnCancel.addEventListener("click", closeEditModal); var btnSave = el("button", "hx-fbtn is-pri", "保存修改"); btnSave.type = "submit"; act.appendChild(msg); act.appendChild(btnCancel); act.appendChild(btnSave); form.appendChild(act); form.addEventListener("submit", function(e) {
      e.preventDefault(); var nm = (iName.inp.value || "").trim(); if (!nm) {
        msg.className = "hx-fmsg is-err"; msg.textContent = "名称不能为空"; return;
      }
      var tgb = parseFloat(iTraffic.inp.value || "0"); if (isNaN(tgb) || tgb<0)tgb = 0; var payload = {
        name: nm, group: (iGroup.inp.value || "").trim(), tags: (iTags.inp.value || "").trim(), traffic_limit: Math.round(tgb*1073741824), traffic_limit_type: iTType.inp.value || "sum", expired_at: iExp.inp.value?(iExp.inp.value+"T00:00:00Z"): "0001-01-01T00:00:00Z", price: parseFloat(iPrice.inp.value || "0") || 0, currency: iCur.inp.value || "$", billing_cycle: parseInt(iCycle.inp.value || "30", 10) || 0
      }; btnSave.disabled = true; msg.className = "hx-fmsg"; msg.textContent = "保存中…"; fetch("/api/admin/client/"+encodeURIComponent(uuid)+"/edit", {
        method: "POST", credentials: "same-origin", headers: {
          "Content-Type": "application/json"}, body: JSON.stringify(payload)
      }).then(function(r) {
        return r.json().catch (function() {
          return {};
        }).then(function(j) {
          if (!r.ok || j.status === "error")throw new Error(j.message || ("HTTP "+r.status)); msg.className = "hx-fmsg is-ok"; msg.textContent = "已保存，正在刷新…"; setTimeout(function() {
            window.location.reload();
          }, 450);
        });
      }).catch (function(err) {
        btnSave.disabled = false; msg.className = "hx-fmsg is-err"; msg.textContent = "保存失败："+(err && err.message?err.message: "请确认已登录后台");
      });
    }); p.appendChild(form); editModal.appendChild(p); editModal.addEventListener("click", function(e) {
      if (e.target === editModal)closeEditModal();
    }); document.body.appendChild(editModal); if (bus())bus().modalLock.open("edit", closeEditModal, "hx-lock", p, origin); else {
      document.documentElement.classList.add("hx-lock"); document.addEventListener("keydown", onEditKey);
    }
  }
  function syncEmptyState(cards, vis, tot) {
    var existing = document.querySelectorAll(".hx-empty-state"); var need = tot>0 && vis === 0 && mainFilter !== "all"; if (!need) {
      for (var ei = 0; ei<existing.length; ei++) {
        if (existing[ei].parentNode)existing[ei].parentNode.removeChild(existing[ei]);
      }
      return;
    }
    var container = cards.length && cards[0].parentNode; var mountParent = container && container.parentNode; if (!container || !mountParent)return; var label = "当前筛选"; for (var fi = 0; fi<FILTERS.length; fi++) {
      if (FILTERS[fi][0] === mainFilter)label = FILTERS[fi][1];
    }
    var box = existing[0] || el("div", "hx-empty-state"); box.textContent = ""; box.appendChild(el("span", null, "「"+label+"」下暂无匹配节点（当前分组共 "+tot+" 台）")); var rst = el("button", "hx-empty-reset", "重置筛选"); rst.type = "button"; rst.addEventListener("click", function() {
      mainFilter = "all"; try {
        localStorage.setItem(FILTER_KEY, "all");
      } catch (x) {}
      renderCards();
    }); box.appendChild(rst); if (box.parentNode !== mountParent || box.previousElementSibling !== container) {
      mountParent.insertBefore(box, container.nextSibling);
    }
  }
  function renderCards() {
    var cards = document.querySelectorAll(".card"); var vis = 0, tot = 0, domNodes = []; for (var i = 0; i<cards.length; i++) {
      var card = cards[i]; var nm = card.querySelector(".card-name"); var name = (nm && nm.textContent || "").trim(); var uuid = name && nodes[name]; if (uuid)domNodes.push( {
        name: name, uuid: uuid}); var off = !uuid || card.classList.contains("is-offline"); place(card, "hx-health", off?null: healthRow(uuid)); place(card, "hx-up", off?null: upRow(uuid)); place(card, "hx-alert", off?null: alertRow(uuid)); if (!off) {
        ensureUnlimBar(card); ensureExpBadge(card, uuid); ensureEditBtn(card, uuid);
      }
      tot++; var ok = !uuid || matchMainCard(name, uuid); card.classList.toggle("hx-card-hidden", !ok); if (ok)vis++;
    }
    syncEmptyState(cards, vis, tot); dockButton(); dockQuickBar(vis, tot, domNodes); renderOpsStatus(); watchStats(); replaceRegionStat();
  }
  function renderOpsStatus(st) {
    var B = bus(); var info = st || (B && B.getStatus?B.getStatus(): null); var bar = document.querySelector(".toolbar"); var existing = document.querySelector(".hx-err-bar"); var failed = (info && info.opsFailed)?info.opsFailed: []; if (!failed.length) {
      errDismissKey = ""; errBusy = false; lastErrSig = ""; if (existing && existing.parentNode)existing.parentNode.removeChild(existing); return;
    }
    var sig = failed.join(","); if (errDismissKey === sig) {
      if (existing && existing.parentNode)existing.parentNode.removeChild(existing); return;
    }
    if (!bar || !bar.parentNode)return; var stateSig = sig+"|"+(errBusy?"1": "0"); if (existing && lastErrSig === stateSig)return; lastErrSig = stateSig; var names = failed.map(function(k) {
      return OPS_LABELS[k] || k;
    }).join("、"); if (!existing) {
      existing = el("div", "hx-err-bar"); existing.setAttribute("role", "status"); bar.parentNode.insertBefore(existing, bar.nextSibling);
    }
    var txtEl = existing.querySelector(".hx-err-txt"); var rbtn = existing.querySelector(".hx-err-retry"); if (txtEl && rbtn) {
      txtEl.textContent = "观测接口暂未响应（"+names+"），当前展示可能非最新数据"; rbtn.disabled = errBusy; rbtn.textContent = errBusy?"刷新中…": "重试"; return;
    }
    existing.textContent = ""; existing.appendChild(el("span", "hx-err-txt", "观测接口暂未响应（"+names+"），当前展示可能非最新数据")); var act = el("span", "hx-err-act"); rbtn = el("button", "hx-err-retry", errBusy?"刷新中…": "重试"); rbtn.type = "button"; rbtn.disabled = errBusy; rbtn.addEventListener("click", function() {
      if (errBusy)return; errBusy = true; errDismissKey = ""; lastErrSig = ""; renderOpsStatus(); if (B && B.refreshOps) {
        B.refreshOps().then(function() {
          errBusy = false; lastErrSig = ""; renderCards();
        }, function() {
          errBusy = false; lastErrSig = ""; renderOpsStatus();
        });
      }
    }); var cbtn = el("button", "hx-err-close", "×"); cbtn.type = "button"; cbtn.setAttribute("aria-label", "暂不提示"); cbtn.addEventListener("click", function() {
      errDismissKey = sig; lastErrSig = ""; if (existing && existing.parentNode)existing.parentNode.removeChild(existing);
    }); act.appendChild(rbtn); act.appendChild(cbtn); existing.appendChild(act);
  }
  function allChanges() {
    var list = []; Object.keys(nodes).forEach(function(nm) {
      var u = nodes[nm]; changes(u).forEach(function(c) {
        list.push( {
          name: nm, uuid: u, city: c.city, car: c.car, from: c.from, to: c.to, at: c.at, dir: c.dir});
      });
    }); var w = {
      down: 0, side: 1, pending: 2, up: 3}; list.sort(function(a, b) {
      return(w[a.dir]-w[b.dir]) || (b.at-a.at);
    }); return list;
  }
  function closeChgModal() {
    if (!chgModal)return; if (bus())bus().modalLock.close("chg"); else {
      document.removeEventListener("keydown", onChgKey); if (!modal && !editModal)document.documentElement.classList.remove("hx-lock");
    }
    if (chgModal.parentNode)chgModal.parentNode.removeChild(chgModal); chgModal = null;
  }
  function onChgKey(e) {
    if (e.key === "Escape" || e.keyCode === 27)closeChgModal();
  }
  function openChangesModal(origin) {
    if (chgModal)return; var list = allChanges(); chgModal = el("div", "hx-back"); var p = el("div", "hx-panel"); p.style.maxWidth = "640px"; var head = el("div", "hx-head"); var title = "近期线路跳变（"+list.length+"）"; head.appendChild(el("span", "hx-ttl", title)); p.setAttribute("aria-label", title); var x = el("button", "hx-x", "×"); x.type = "button"; x.setAttribute("aria-label", "关闭"); x.addEventListener("click", closeChgModal); head.appendChild(x); p.appendChild(head); var body = el("div", "hx-tbl-wrap"); body.style.padding = ".6em .8em"; if (!list.length) {
      body.appendChild(el("div", "hx-fempty", "近 "+CHANGE_DAYS+" 天全站线路稳定，无跳变记录"));
    } else {
      var rows = el("div", "hx-drows"); list.forEach(function(c) {
        var row = el("div", "hx-dr"); var badgeCls = c.dir === "down"?"bad": c.dir === "up"?"ok": "warn"; row.appendChild(dchip(badgeCls, DIRTXT[c.dir])); var dv = el("div", "hx-dv"); dv.style.marginLeft = ".5em"; var ln = el("div", "hx-dline"); var nb = el("button", "hx-name-btn", c.name); nb.type = "button"; nb.title = "定位到「"+c.name+"」卡片"; nb.addEventListener("click", function() {
          closeChgModal(); if (bus())bus().focusCard(c.name);
        }); ln.appendChild(nb); var nd = routes && routes.nodes && routes.nodes[c.uuid]; var rt = nd && nd.cities && nd.cities[c.city] && nd.cities[c.city][c.car]; var canOpenTrace = rt && bus(); var txtEl = el(canOpenTrace?"button": "span", "hx-dnum"+(canOpenTrace?" hx-chg-link": ""), c.city+c.car+" 回程 "+c.from+" → "+c.to); if (canOpenTrace) {
          txtEl.type = "button"; txtEl.title = "点击查看当前逐跳路由"; txtEl.addEventListener("click", function() {
            bus().openTrace(rt, "back", c.car, "", {
              nodeName: c.name, updated: nd && nd.updated, city: c.city}, txtEl);
          });
        }
        ln.appendChild(txtEl); dv.appendChild(ln); row.appendChild(dv); row.appendChild(el("span", "hx-dhr", ago(c.at))); rows.appendChild(row);
      }); body.appendChild(rows);
    }
    p.appendChild(body); p.appendChild(el("div", "hx-dfoot", "跳变需连续两次测绘确认；单次出现记为「疑似变动」，记录保留 "+CHANGE_DAYS+" 天。")); chgModal.appendChild(p); chgModal.addEventListener("click", function(e) {
      if (e.target === chgModal)closeChgModal();
    }); document.body.appendChild(chgModal); if (bus())bus().modalLock.open("chg", closeChgModal, "hx-lock", p, origin); else {
      document.documentElement.classList.add("hx-lock"); document.addEventListener("keydown", onChgKey);
    }
  }
  function dockButton() {
    var bar = document.querySelector(".toolbar"); if (!bar)return; var b = bar.querySelector(".hx-cmp-btn"); if (!b) {
      b = el("button", "chip hx-cmp-btn", "⇄ 对比"); b.type = "button"; b.title = "全站节点 延迟 × 线路 × IP × 解锁 × 宿主体检 对比"; b.addEventListener("click", function(e) {
        e.preventDefault(); e.stopPropagation(); openModal(b);
      }); var wx = bar.querySelector(".tsg-wx"); var cnt = bar.querySelector(".ml-auto"); if (cnt)bar.insertBefore(b, cnt); else if (wx)bar.insertBefore(b, wx); else bar.appendChild(b);
    }
    var list = allChanges(); var cb = bar.querySelector(".hx-chg-btn"); if (list.length>0) {
      var hasDown = list.some(function(x) {
        return x.dir === "down";
      }); var txt = "⚡ 跳变 "+list.length; if (!cb) {
        cb = el("button", "chip hx-chg-btn"+(hasDown?" is-bad": ""), txt); cb.type = "button"; cb.title = "查看近 "+CHANGE_DAYS+" 天全站线路跳变汇总"; cb.addEventListener("click", function(e) {
          e.preventDefault(); e.stopPropagation(); openChangesModal(cb);
        }); bar.insertBefore(cb, b.nextSibling);
      } else {
        cb.textContent = txt; cb.classList.toggle("is-bad", hasDown);
      }
    } else if (cb && cb.parentNode) {
      cb.parentNode.removeChild(cb);
    }
  }
  function setFilterMenu(drop, open) {
    fmenuOpen = open; drop.classList.toggle("is-open", open); drop.querySelector(".hx-fdrop-btn").setAttribute("aria-expanded", open?"true": "false");
  }
  function dockQuickBar(vis, tot, domNodes) {
    var bar = document.querySelector(".toolbar"); if (!bar)return; var oldQb = bar.parentNode && bar.parentNode.querySelector(".hx-qbar"); if (oldQb && oldQb.parentNode)oldQb.parentNode.removeChild(oldQb); var cntEl = bar.querySelector(".ml-auto"); if (cntEl && tot>0) {
      var count = mainFilter === "all"?(tot+" 个节点"): (vis+" / "+tot+" 个节点"); if (cntEl.textContent !== count)cntEl.textContent = count;
    }
    var drop = bar.querySelector(".hx-fdrop"); if (!drop) {
      drop = el("div", "hx-fdrop"); var btn = el("button", "chip hx-fdrop-btn", "筛选 ▾"); btn.type = "button"; btn.title = "按线路、原生/家宽、解锁或 CPU 争抢快速筛选节点"; btn.addEventListener("click", function(e) {
        e.preventDefault(); e.stopPropagation(); setFilterMenu(drop, !fmenuOpen); if (fmenuOpen) {
          var rect = drop.getBoundingClientRect(); var vw = window.innerWidth || document.documentElement.clientWidth; menu.classList.toggle("is-right", rect.left+175>vw);
        }
      }); var menu = el("div", "hx-fmenu"); menu.id = "tsg-node-filters"; btn.setAttribute("aria-controls", menu.id); drop.addEventListener("keydown", function(e) {
        if (!fmenuOpen || (e.key !== "Escape" && e.keyCode !== 27))return; e.preventDefault(); e.stopPropagation(); setFilterMenu(drop, false); btn.focus();
      }); drop.appendChild(btn); drop.appendChild(menu); var cmp = bar.querySelector(".hx-cmp-btn"); if (cmp)bar.insertBefore(drop, cmp); else bar.appendChild(drop);
    }
    var curLabel = "筛选"; for (var i = 0; i<FILTERS.length; i++) {
      if (FILTERS[i][0] === mainFilter && mainFilter !== "all")curLabel = FILTERS[i][1];
    }
    var btnEl = drop.querySelector(".hx-fdrop-btn"); btnEl.textContent = (mainFilter === "all"?"筛选 ▾": curLabel+" ("+vis+") ▾"); btnEl.classList.toggle("is-on", mainFilter !== "all"); setFilterMenu(drop, fmenuOpen); var menuEl = drop.querySelector(".hx-fmenu"); var menuFocus = menuEl.children && Array.prototype.indexOf.call(menuEl.children, document.activeElement); menuEl.textContent = ""; var c = curCity(); var allRows = []; if (domNodes && domNodes.length) {
      domNodes.forEach(function(dn) {
        allRows.push(rowData(dn.name, dn.uuid, c));
      });
    } else if (tot === 0) {
      Object.keys(nodes).forEach(function(nm) {
        allRows.push(rowData(nm, nodes[nm], c));
      });
    }
    FILTERS.forEach(function(f) {
      var cnt = f[0] === "all"?allRows.length: allRows.filter(function(r) {
        return matchFilter(r, f[0]);
      }).length; var opt = el("button", "hx-fopt"+(mainFilter === f[0]?" is-on": "")); opt.type = "button"; opt.setAttribute("aria-pressed", mainFilter === f[0]?"true": "false"); opt.appendChild(el("span", null, f[1])); opt.appendChild(el("small", null, String(cnt))); opt.addEventListener("click", function(e) {
        e.preventDefault(); e.stopPropagation(); mainFilter = f[0]; try {
          localStorage.setItem(FILTER_KEY, f[0]);
        } catch (x) {}
        setFilterMenu(drop, false); btnEl.focus(); renderCards();
      }); menuEl.appendChild(opt);
    }); if (fmenuOpen && menuFocus >= 0)menuEl.children[menuFocus].focus();
  }
  function rowData(name, uuid, c) {
    var pg = ping[uuid] || {}; var nd = routes && routes.nodes && routes.nodes[uuid]; var gnd = routes && routes.go && routes.go[uuid]; var cr = (nd && nd.cities && nd.cities[c]) || {}; var cg = (gnd && gnd.cities && gnd.cities[c]) || {}; var iq = ipq && ipq.nodes && ipq.nodes[uuid]; var v4 = iq && iq.v4; var hi = healthInfo(uuid); var lat = [], tier = 0, tn = 0, back = [], go = []; CARS.forEach(function(car) {
      var e = pg[tname(c, car)]; lat.push(e?(e.avg>0? {
        ms: Math.round(e.avg), loss: Math.round(e.loss || 0)} : {
        ms: 0, loss: 100}): null); var rt = cr[car], gt = cg[car]; back.push(rt || null); go.push(gt || null); if (rt && RANK[rt.tier]) {
        tier += RANK[rt.tier]; tn++;
      }
      if (gt && RANK[gt.tier]) {
        tier += RANK[gt.tier]; tn++;
      }
    }); var ok = lat.filter(function(x) {
      return x && x.ms>0;
    }); var avg = ok.length?ok.reduce(function(s, x) {
      return s+x.ms;
    }, 0)/ok.length: null; var media = {}; ((v4 && v4.media) || []).forEach(function(m) {
      media[m.name] = m;
    }); var usage = null; if (v4 && v4.usage) {
      var cnt = {}, top = null, tot = 0; Object.keys(v4.usage).forEach(function(k) {
        var v = v4.usage[k]; if (v) {
          tot++; cnt[v] = (cnt[v] || 0)+1; if (!top || cnt[v]>cnt[top])top = v;
        } }); if (top)usage = top+" "+cnt[top]+"/"+tot;
    }
    return {
      name: name, uuid: uuid, group: groups[uuid] || "", lat: lat, avg: avg, back: back, go: go, tier: tn?tier/tn: -1, native: v4?v4.native || "": "", usage: usage, gpt: media.ChatGPT || null, nf: media.Netflix || null, hi: hi, probe: name === "GY-CN" || groups[uuid] === "探针"
    };
  }
  var COLS = [["name", "节点"], ["lat", "三网延迟"], ["tier", "去程 / 回程"], ["ip", "IP"], ["gpt", "ChatGPT"], ["nf", "Netflix"], ["steal", "CPU 争抢"], ["disk", "磁盘"], ["sp", "单核"], ["bbr", "BBR"]]; function sortVal(r, k) {
    switch (k) {
      case"name": return r.name.toLowerCase(); case"lat": return r.avg == null?1e9: r.avg; case"lat_ct": return(r.lat[0] && r.lat[0].ms>0)?r.lat[0].ms: 1e9; case"lat_cu": return(r.lat[1] && r.lat[1].ms>0)?r.lat[1].ms: 1e9; case"lat_cm": return(r.lat[2] && r.lat[2].ms>0)?r.lat[2].ms: 1e9; case"tier": return-r.tier; case"ip": return(/原生/.test(r.native)?0: 1)+(r.usage && /家宽/.test(r.usage)?0: 0.5); case"gpt": return r.gpt?(r.gpt.status === "解锁"?0: 1): 2; case"nf": return r.nf?(r.nf.status === "解锁"?(r.nf.type === "原生"?0: 0.5): r.nf.status === "仅自制"?1: 1.5): 2; case"steal": return r.hi && r.hi.steal != null?r.hi.steal: 1e9; case"disk": return r.hi && r.hi.fsync != null?r.hi.fsync: 1e9; case"sp": return r.hi && r.hi.slow != null?r.hi.slow: 1e9; case"bbr": return r.hi?(r.hi.bbr?0: 1): 2;
    }
    return 0;
  }
  function msCls(x) {
    if (!x)return"na"; if (!(x.ms>0) || x.loss >= 20)return"bad"; if (x.ms <= 100 && x.loss<5)return"ok"; return x.ms <= 250?"warn": "bad";
  }
  function tierCls(t) {
    return t === "精品"?"s": t === "优质"?"a": t === "普通"?"b": "na";
  }
  function lineTxt(rt) {
    return rt.line === "未识别" && rt.status !== "ok"?"待确认": rt.line+(rt.status !== "ok"?"?": "");
  }
  function cellLat(td, r) {
    r.lat.forEach(function(x, i) {
      var loss = x?Math.round(x.ms>0?(x.loss || 0): 100): -1; var cls = "hx-ms hx-"+msCls(x)+(loss >= 10?" tsg-loss-bad": loss >= 5?" tsg-loss-warn": ""); var s = el("span", cls, x?(x.ms>0?x.ms: "超时"): "—"); s.title = CARS[i]+(x?(x.ms>0?" "+x.ms+" ms · 丢包 "+x.loss+"%": " 超时"): " 无数据"); td.appendChild(s);
    });
  }
  function wireTraceBadge(elNode, rt, dir, car, r, c) {
    if (!rt || !bus())return; elNode.classList.add("is-tap"); elNode.setAttribute("role", "button"); elNode.setAttribute("tabindex", "0"); function open(e) {
      if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ")return; e.preventDefault(); e.stopPropagation(); var gnd = routes && routes.go && routes.go[r.uuid]; var bnd = routes && routes.nodes && routes.nodes[r.uuid]; var upd = dir === "go"?(gnd && gnd.updated): (bnd && bnd.updated); bus().openTrace(rt, dir, car, "", {
        nodeName: r.name, updated: upd, city: c}, elNode);
    }
    elNode.addEventListener("click", open); elNode.addEventListener("keydown", open);
  }
  function cellLine(td, r, c) {
    for (var i = 0; i<3; i++) {
      var w = el("span", "hx-lpair"); var g = r.go[i], b = r.back[i]; w.appendChild(el("small", "hx-car", ["电", "联", "移"][i])); var gs = el("span", "hx-ln hx-t"+(g?tierCls(g.tier): "na"), g?lineTxt(g): "—"); var bs = el("span", "hx-ln hx-t"+(b?tierCls(b.tier): "na"), b?lineTxt(b): "—"); wireTraceBadge(gs, g, "go", CARS[i], r, c); wireTraceBadge(bs, b, "back", CARS[i], r, c); w.appendChild(gs); w.appendChild(el("i", null, "/")); w.appendChild(bs); w.title = CARS[i]+"  去程 "+(g?lineTxt(g): "未测")+"  回程 "+(b?lineTxt(b): "未测")+(bus() && (g || b)?"（点击线路查看逐跳）": ""); td.appendChild(w);
    }
  }
  function mediaCell(td, m) {
    if (!m) {
      td.appendChild(el("span", "hx-m hx-na", "—")); return;
    }
    var ok = m.status === "解锁", part = m.status === "仅自制" || m.status === "中国"; var t = ok?(m.region || "解锁")+(m.type && m.type !== "原生"?" "+m.type: ""): m.status; var s = el("span", "hx-m hx-"+(ok?"ok": part?"warn": "bad"), t); s.title = m.name+"："+m.status+(m.region?" · "+m.region: "")+(m.type?" · "+m.type: ""); td.appendChild(s);
  }
  function buildTable(rows, c) {
    var t = el("table", "hx-tbl num"); var th = el("thead"), tr = el("tr"); COLS.forEach(function(col) {
      var h = el("th", sortKey === col[0]?"is-on": null); h.appendChild(document.createTextNode(col[1])); if (col[0] === "lat")h.appendChild(el("small", "hx-th-sub", "电/联/移")); if (sortKey === col[0])h.appendChild(document.createTextNode(sortDir>0?" ▲": " ▼")); h.setAttribute("data-k", col[0]); h.addEventListener("click", function() {
        if (sortKey === col[0])sortDir = -sortDir; else {
          sortKey = col[0]; sortDir = 1;
        }
        renderModal();
      }); tr.appendChild(h);
    }); th.appendChild(tr); t.appendChild(th); var tb = el("tbody"); rows.forEach(function(r) {
      var row = el("tr", r.probe?"is-probe": null); var n = el("td", "hx-name"); var nb = el("button", "hx-name-btn", r.name); nb.type = "button"; nb.title = "点击定位到主面板「"+r.name+"」卡片"; nb.addEventListener("click", function() {
        closeModal(); if (bus())bus().focusCard(r.name);
      }); n.appendChild(nb); if (r.probe)n.appendChild(el("span", "hx-probe-tag", "国内探针")); var dl = daysLeft(r.uuid); var m = nodeMeta[r.uuid]; var subParts = []; if (r.group)subParts.push(r.group); if (m && m.price>0 && m.billing_cycle>0)subParts.push((m.currency || "$")+fmt(m.price, 2)+"/"+m.billing_cycle+"d"); if (dl != null && dl <= 90)subParts.push(expText(dl)); if (subParts.length)n.appendChild(el("small", null, subParts.join(" · "))); row.appendChild(n); var l = el("td", "hx-lat"); cellLat(l, r); row.appendChild(l); var ln = el("td", "hx-line"); cellLine(ln, r, c); row.appendChild(ln); var ip = el("td", "hx-ip"); if (r.native)ip.appendChild(el("span", "hx-m hx-"+(/原生/.test(r.native)?"ok": "warn"), r.native)); if (r.usage)ip.appendChild(el("small", null, r.usage)); if (!r.native && !r.usage)ip.appendChild(el("span", "hx-m hx-na", "—")); row.appendChild(ip); var g = el("td"); mediaCell(g, r.gpt); row.appendChild(g); var f = el("td"); mediaCell(f, r.nf); row.appendChild(f); var hi = r.hi; var s = el("td"); s.appendChild(el("span", "hx-m hx-"+(hi?hi.cpuLv: "na"), hi?fmt(hi.steal, 1)+"%": "—")); if (hi)s.title = "满载时被宿主机拿走的 CPU：中位 "+fmt(hi.steal, 1)+"%、峰值 "+fmt(hi.stealMax, 1)+"%（"+CPUTXT[hi.cpuLv]+"）"; row.appendChild(s); var d = el("td"); d.appendChild(el("span", "hx-m hx-"+(hi?hi.ioLv: "na"), hi?fmt(hi.fsync, 1)+"ms": "—")); if (hi)d.title = "4K 同步写延迟：中位 "+fmt(hi.fsync, 1)+" ms、峰值 "+fmt(hi.fsyncMax, 1)+" ms；iowait 峰值 "+fmt(hi.ioMax, 1)+"%"; row.appendChild(d); var sp = el("td"); sp.appendChild(el("span", "hx-m hx-"+(hi && hi.slow != null?(hi.slow<5?"ok": hi.spLv === "ok"?"ok": hi.spLv): "na"), benchCell(hi))); if (hi)sp.title = benchTxt(hi)+"\n只跟这台机器自己的历史比，不同机器之间不可比。"; row.appendChild(sp); var bb = el("td"); bb.appendChild(el("span", "hx-m hx-"+(hi?(hi.bbr?"ok": "warn"): "na"), hi?(hi.bbr?"BBR": hi.cc): "—")); if (hi)bb.title = "拥塞控制 "+hi.cc+" · 队列 "+hi.qdisc; row.appendChild(bb); tb.appendChild(row);
    }); t.appendChild(tb); return t;
  }
  function narrow() {
    return(window.innerWidth || document.documentElement.clientWidth)<640;
  }
  function nBadge(cls, dotCls, txt) {
    var s = el("span", "hx-npill "+cls); var d = el("i", "hx-ndot "+dotCls); s.appendChild(d); s.appendChild(document.createTextNode(txt)); return s;
  }
  function nDef(k, v) {
    var s = el("span", "hx-ndef"); s.appendChild(el("b", null, k)); s.appendChild(document.createTextNode(v)); return s;
  }
  function costSummary(rows) {
    var sums = {}, expSoon = 0; rows.forEach(function(r) {
      var m = nodeMeta[r.uuid]; if (m && m.price>0 && m.billing_cycle>0) {
        var cur = m.currency || "$"; sums[cur] = (sums[cur] || 0)+(m.price*30/m.billing_cycle);
      }
      var dl = daysLeft(r.uuid); if (dl != null && dl <= 30)expSoon++;
    }); var parts = []; Object.keys(sums).forEach(function(cur) {
      parts.push(cur+fmt(sums[cur], 1)+"/月");
    }); if (expSoon>0)parts.push("30天内到期 "+expSoon+" 台"); return parts.join(" · ");
  }
  function renderNote(note, nw, rows) {
    if (!note)return; note.textContent = ""; var r1 = el("div", "hx-nrow"); r1.appendChild(el("span", "hx-ncap", nw?"点线路看逐跳": "点表头排序 · 点线路看逐跳")); r1.appendChild(nBadge("hx-ts", "is-s", "金 · 精品")); r1.appendChild(nBadge("hx-ta", "is-a", "铜 · 优质")); r1.appendChild(nBadge("hx-tb", "is-b", "灰 · 普通")); var cs = costSummary(rows || []); if (cs)r1.appendChild(el("span", "hx-cost", "折算 "+cs)); r1.appendChild(el("span", "hx-nmeta", (nw?"探针置底": "延迟为当前城市三网（电/联/移） · 探针置底"))); note.appendChild(r1); var r2 = el("div", "hx-nrow hx-nrow-sub"); r2.appendChild(nDef("CPU 争抢", "满载被宿主机抢占 CPU 比例（24h 中位；<2% 干净 · 2–5% 常态 · 5–10% 明显 · ≥10% 重度）")); r2.appendChild(nDef("磁盘", "4K 同步写延迟中位")); r2.appendChild(nDef("单核", nw?"较最佳慢 ≥5% 时显示": "较本机最佳耗时增幅（仅同比）")); note.appendChild(r2);
  }
  var SORTS = [["lat", "综合延迟"], ["lat_ct", "电信最快"], ["lat_cu", "联通最快"], ["lat_cm", "移动最快"], ["tier", "线路"], ["steal", "CPU 争抢"], ["disk", "磁盘"], ["gpt", "ChatGPT"], ["name", "名称"]]; var FILTERS = [["all", "全部"], ["tierS", "含精品线路"], ["ipGood", "原生/家宽"], ["unlock", "GPT+NF解锁"], ["lowSteal", "CPU 争抢<2%"]]; function matchFilter(r, fk) {
    if (fk === "tierS") {
      return r.go.concat(r.back).some(function(x) {
        return x && x.tier === "精品";
      });
    }
    if (fk === "ipGood") {
      return/原生/.test(r.native) || /家宽|住宅/.test(r.usage || "");
    }
    if (fk === "unlock") {
      return!!(r.gpt && r.gpt.status === "解锁" && r.nf && r.nf.status === "解锁");
    }
    if (fk === "lowSteal") {
      return!!(r.hi && r.hi.steal != null && r.hi.steal<2);
    }
    return true;
  }
  function sorted(c) {
    var rows = []; Object.keys(nodes).forEach(function(name) {
      rows.push(rowData(name, nodes[name], c));
    }); rows.sort(function(a, b) {
      if (a.probe !== b.probe)return a.probe?1: -1; var x = sortVal(a, sortKey), y = sortVal(b, sortKey); if (x<y)return-sortDir; if (x>y)return sortDir; return a.name<b.name?-1: 1;
    }); return rows;
  }
  function copyText(txt, btn) {
    var baseLabel = btn.getAttribute("data-label") || "复制摘要"; btn.setAttribute("data-label", baseLabel); function flashBtn(label, ok) {
      btn.textContent = label; btn.classList.toggle("is-ok", !!ok); clearTimeout(btn._t); btn._t = setTimeout(function() {
        btn.textContent = baseLabel; btn.classList.remove("is-ok");
      }, 2000);
    }
    function showManualBox() {
      var note = modal && modal.querySelector(".hx-note"); if (!note)return; var old = note.querySelector(".hx-copy-box"); if (old && old.parentNode)old.parentNode.removeChild(old); var box = el("textarea", "hx-copy-box"); box.readOnly = true; box.value = txt; note.appendChild(box); box.focus(); box.select();
    }
    function fallback() {
      var ta = document.createElement("textarea"); ta.value = txt; ta.style.position = "fixed"; ta.style.top = "0"; ta.style.left = "-9999px"; document.body.appendChild(ta); ta.focus(); ta.select(); var ok = false; try {
        ok = !!document.execCommand("copy");
      } catch (e) {}
      document.body.removeChild(ta); if (ok)flashBtn("已复制 ✓", true); else {
        flashBtn("请按 Ctrl+C 复制", false); showManualBox();
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function() {
        flashBtn("已复制 ✓", true);
      }).catch (fallback);
    } else fallback();
  }
  function formatSummary(rows, c) {
    var lines = ["【"+c+"】节点对比（"+rows.length+" 台）"]; rows.forEach(function(r) {
      var ls = r.lat.map(function(x, i) {
        return["电", "联", "移"][i]+(x && x.ms>0?x.ms+"ms": "—");
      }).join("/"); var rt = CARS.map(function(car, i) {
        var g = r.go[i]?lineTxt(r.go[i]): "—"; var b = r.back[i]?lineTxt(r.back[i]): "—"; return car.charAt(0)+":"+g+"/"+b;
      }).join(" "); var extras = []; if (r.native)extras.push(r.native); if (r.gpt)extras.push("GPT:"+r.gpt.status); if (r.nf)extras.push("NF:"+(r.nf.status === "解锁"?(r.nf.region || "解锁"): r.nf.status)); if (r.hi)extras.push("CPU争抢"+fmt(r.hi.steal, 1)+"% 盘"+fmt(r.hi.fsync, 1)+"ms"); lines.push("- "+r.name+" | "+ls+" | "+rt+(extras.length?" | "+extras.join(" · "): ""));
    }); return lines.join("\n");
  }
  function chip(box, cls, text, title) {
    var s = el("span", "hx-m hx-"+cls, text); if (title)s.title = title; box.appendChild(s); return s;
  }
  function buildList(rows, c) {
    var box = el("div", "hx-list num"); var bar = el("div", "hx-sorts"); bar.appendChild(el("span", "hx-cap", "排序")); SORTS.forEach(function(o) {
      var b = el("button", "hx-sort"+(sortKey === o[0]?" is-on": ""), o[1]+(sortKey === o[0]?(sortDir>0?" ↑": " ↓"): "")); b.type = "button"; b.addEventListener("click", function() {
        if (sortKey === o[0])sortDir = -sortDir; else {
          sortKey = o[0]; sortDir = 1;
        }
        renderModal();
      }); bar.appendChild(b);
    }); box.appendChild(bar); rows.forEach(function(r) {
      var it = el("div", "hx-it"+(r.probe?" is-probe": "")); var h = el("div", "hx-it-h"); var nm = el("span", "hx-it-n"); var nb = el("button", "hx-name-btn", r.name); nb.type = "button"; nb.addEventListener("click", function() {
        closeModal(); if (bus())bus().focusCard(r.name);
      }); nm.appendChild(nb); var mdl = daysLeft(r.uuid); var msub = []; if (r.group)msub.push(r.group); if (mdl != null && mdl <= 90)msub.push(expText(mdl)); if (msub.length)nm.appendChild(el("small", null, msub.join(" · "))); h.appendChild(nm); var lat = el("span", "hx-it-lat"); r.lat.forEach(function(x, i) {
        var w = el("span", "hx-lv"); w.appendChild(el("small", "hx-car", ["电", "联", "移"][i])); w.appendChild(el("span", "hx-ms hx-"+msCls(x), x?(x.ms>0?String(x.ms): "超时"): "—")); lat.appendChild(w);
      }); h.appendChild(lat); it.appendChild(h); var ln = el("div", "hx-it-ln"); ln.appendChild(el("span", "hx-k", "去/回")); cellLine(ln, r, c); it.appendChild(ln); var tg = el("div", "hx-it-tags"); if (r.native)chip(tg, /原生/.test(r.native)?"ok": "warn", r.native+(r.usage?" · "+r.usage: "")); var gp = r.gpt, nf = r.nf; if (gp)chip(tg, gp.status === "解锁"?"ok": "bad", "GPT "+(gp.status === "解锁"?(gp.region || "✓"): gp.status)); if (nf)chip(tg, nf.status === "解锁"?"ok": nf.status === "仅自制"?"warn": "bad", "NF "+(nf.status === "解锁"?(nf.region || "✓"): nf.status)); var hi = r.hi; if (hi) {
        chip(tg, hi.cpuLv, "CPU 争抢 "+fmt(hi.steal, 1)+"%", CPUTXT[hi.cpuLv]); chip(tg, hi.ioLv, "磁盘 "+fmt(hi.fsync, 1)+"ms"); if (hi.slow != null && hi.slow >= 5)chip(tg, hi.spLv, "单核 +"+fmt(hi.slow, 0)+"%"); chip(tg, hi.bbr?"ok": "warn", hi.bbr?"BBR": hi.cc);
      }
      it.appendChild(tg); box.appendChild(it);
    }); return box;
  }
  function renderModal(resetScroll) {
    if (!modal)return; var c = tblCity || curCity(); var allRows = sorted(c); var rows = allRows.filter(function(r) {
      return matchFilter(r, tblFilter);
    }); var fbar = modal.querySelector(".hx-fbar"); if (fbar) {
      var buttons = fbar.querySelectorAll("button"); var focusedButton = Array.prototype.indexOf.call(buttons, document.activeElement); fbar.textContent = ""; var pills = el("div", "hx-fpills"); FILTERS.forEach(function(f) {
        var cnt = f[0] === "all"?allRows.length: allRows.filter(function(r) {
          return matchFilter(r, f[0]);
        }).length; var b = el("button", "hx-fpill"+(tblFilter === f[0]?" is-on": ""), f[1]+" "+cnt); b.type = "button"; b.addEventListener("click", function() {
          tblFilter = f[0]; renderModal(true);
        }); pills.appendChild(b);
      }); [["lat_ct", "电信最快"], ["lat_cu", "联通最快"], ["lat_cm", "移动最快"]].forEach(function(cs) {
        var sb = el("button", "hx-fpill"+(sortKey === cs[0]?" is-on": ""), cs[1]); sb.type = "button"; sb.addEventListener("click", function() {
          sortKey = cs[0]; sortDir = 1; renderModal(true);
        }); pills.appendChild(sb);
      }); fbar.appendChild(pills); var cp = el("button", "hx-copy", "复制摘要"); cp.type = "button"; cp.title = "复制当前筛选结果的文本汇总"; cp.addEventListener("click", function() {
        copyText(formatSummary(rows, c), cp);
      }); fbar.appendChild(cp); if (focusedButton >= 0)fbar.querySelectorAll("button")[focusedButton].focus();
    }
    var wrap = modal.querySelector(".hx-tbl-wrap"); var x = wrap.scrollLeft, y = resetScroll === true?0: wrap.scrollTop, nw = narrow(); wrap.textContent = ""; wrap.className = "hx-tbl-wrap"+(nw?" is-list": ""); if (!rows.length) {
      wrap.appendChild(el("div", "hx-fempty", "没有符合当前筛选条件的节点"));
    } else {
      wrap.appendChild(nw?buildList(rows, c): buildTable(rows, c));
    }
    wrap.scrollLeft = x; wrap.scrollTop = y; var note = modal.querySelector(".hx-note"); renderNote(note, nw, rows); var bs = modal.querySelectorAll(".hx-city"); for (var i = 0; i<bs.length; i++)bs[i].classList.toggle("is-on", bs[i].getAttribute("data-city") === c);
  }
  function closeModal() {
    if (!modal)return; if (bus())bus().modalLock.close("cmp"); else {
      document.removeEventListener("keydown", onKey); if (!editModal && !chgModal)document.documentElement.classList.remove("hx-lock");
    }
    if (modal.parentNode)modal.parentNode.removeChild(modal); modal = null;
  }
  function onKey(e) {
    if (e.key === "Escape" || e.keyCode === 27)closeModal();
  }
  function openModal(origin) {
    if (modal)return; modal = el("div", "hx-back"); var p = el("div", "hx-panel"); var head = el("div", "hx-head"); head.appendChild(el("span", "hx-ttl", "节点对比")); p.setAttribute("aria-label", "节点对比"); var cities = el("span", "hx-cities"); CITIES.forEach(function(c) {
      var b = el("button", "hx-city", c); b.type = "button"; b.setAttribute("data-city", c); b.addEventListener("click", function() {
        tblCity = c; renderModal(true);
      }); cities.appendChild(b);
    }); head.appendChild(cities); var x = el("button", "hx-x", "×"); x.type = "button"; x.setAttribute("aria-label", "关闭"); x.addEventListener("click", closeModal); head.appendChild(x); p.appendChild(head); p.appendChild(el("div", "hx-fbar")); p.appendChild(el("div", "hx-tbl-wrap")); p.appendChild(el("div", "hx-note", "")); modal.appendChild(p); modal.addEventListener("click", function(e) {
      if (e.target === modal)closeModal();
    }); document.body.appendChild(modal); if (bus())bus().modalLock.open("cmp", closeModal, "hx-lock", p, origin); else {
      document.documentElement.classList.add("hx-lock"); document.addEventListener("keydown", onKey);
    }
    renderModal(); Promise.all([loadPing(), loadRoutes(), loadIpq(), loadHealth()]).then(renderModal);
  }
  function liveLines() {
    var cards = document.querySelectorAll(".card"); var total = cards.length; var offMap = {}; var off = 0; for (var ci = 0; ci<cards.length; ci++) {
      if (cards[ci].classList.contains("is-offline")) {
        off++; var cnm = cards[ci].querySelector(".card-name"); if (cnm)offMap[(cnm.textContent || "").trim()] = true;
      }
    }
    var online = Math.max(0, total-off); var chg = 0, busyN = 0; Object.keys(nodes).forEach(function(nm) {
      if (offMap[nm])return; var u = nodes[nm]; chg += changes(u).length; var hi = healthInfo(u); if (hi && (hi.cpuLv === "warn" || hi.cpuLv === "bad" || hi.ioLv === "warn" || hi.ioLv === "bad"))busyN++;
    }); var wxTxt = ""; try {
      var wc = JSON.parse(localStorage.getItem("tsg-wx-cache") || "null"); if (wc && wc.d && !wc.d.error)wxTxt = wc.d.city+wc.d.label+" "+Math.round(wc.d.temp)+"°";
    } catch (e) {}
    var night = document.documentElement.dataset.mode === "night"; var list = []; if (total>0) {
      var s1 = off>0?online+"/"+total+" 台在线，"+off+" 台休眠中": "全部 "+total+" 台节点魔力充盈"; if (wxTxt)s1 += " · "+wxTxt; list.push(s1+"。");
    }
    if (chg>0)list.push("近 "+CHANGE_DAYS+" 天有 "+chg+" 条回程变动，点开可看。"); else if (busyN>0)list.push("有 "+busyN+" 台宿主波动偏高，点「宿主」看曲线。"); else list.push("三网回程很稳，点去/回徽章可看逐跳路由~"); list.push(night?"星夜观测中，点「⇄ 对比」可筛选汇总~": "点「⇄ 对比」可筛选节点与复制汇总~"); return list;
  }
  function updateBubble(advance) {
    var b = document.querySelector(".hero .bubble"); if (!b)return; var lines = liveLines(); if (!lines.length)return; if (advance)bubbleIdx = (bubbleIdx+1)%lines.length; b.textContent = lines[bubbleIdx%lines.length];
  }
  function schedule() {
    clearTimeout(timer); timer = setTimeout(renderCards, 300);
  }
  function boot() {
    var root = document.getElementById("root"); if (!root)return; document.addEventListener("click", onTap, true); document.addEventListener("keydown", onTap, true); document.addEventListener("click", function(e) {
      if (fmenuOpen && !(e.target && e.target.closest && e.target.closest(".hx-fdrop"))) {
        var dr = document.querySelector(".hx-fdrop"); if (dr)setFilterMenu(dr, false); else fmenuOpen = false;
      }
      if (e.target && e.target.closest && e.target.closest(".mascot")) {
        setTimeout(function() {
          updateBubble(true);
        }, 45);
      }
    }, true); var B = bus(); if (B) {
      B.onDomChange(renderCards, 100); B.on("data:me", function(j) {
        applyMe(j); renderCards();
      }); B.on("data:nodes", function(j) {
        applyNodes(j); renderCards();
      }); B.on("data:routes", function(j) {
        applyRoutes(j); renderCards(); if (modal)renderModal();
      }); B.on("data:ipq", function(j) {
        applyIpq(j); renderCards(); if (modal)renderModal();
      }); B.on("data:health", function(j) {
        applyHealth(j); renderCards(); if (modal)renderModal();
      }); B.on("data:upstream", function(j) {
        applyUp(j); renderCards();
      }); B.on("data:ping", function(j) {
        applyPing(j); if (modal)renderModal();
      }); B.on("status", function(st) {
        renderOpsStatus(st);
      }); B.on("city", function() {
        renderCards(); if (modal && !tblCity)renderModal();
      });
    } else {
      if (window.MutationObserver) {
        new MutationObserver(function(list) {
          for (var i = 0; i<list.length; i++) {
            var t = list[i].target; if (t.closest && (t.closest(".bt-panel") || t.closest(".ipq-panel") || t.closest(".hx-health") || t.closest(".hx-up") || t.closest(".hx-alert") || t.closest(".hx-fdrop") || t.closest(".hx-bar-unlim") || t.closest(".hx-exp-tag") || t.closest(".hx-edit-btn") || t.closest(".tsg-wx") || t.closest(".bubble")))continue; return schedule();
          }
        }).observe(root, {
          childList: true, subtree: true});
      }
      setInterval(function() {
        if (!document.hidden)loadUp().then(renderCards);
      }, 3600000); setInterval(function() {
        if (!document.hidden)Promise.all([loadRoutes(), loadHealth()]).then(renderCards);
      }, 300000); setInterval(function() {
        if (!document.hidden)loadNodes();
      }, 600000); setInterval(function() {
        if (!document.hidden && modal)loadPing().then(renderModal);
      }, 30000);
    }
    Promise.all([checkAdmin(), loadNodes(), loadRoutes(), loadIpq(), loadHealth(), loadUp()]).then(function() {
      renderCards(); setTimeout(function() {
        updateBubble(false);
      }, 350);
    }); var wasN = narrow(); window.addEventListener("resize", function() {
      var n = narrow(); if (n !== wasN) {
        wasN = n; renderModal();
      } });
  }
  if (document.readyState === "loading")document.addEventListener("DOMContentLoaded", boot); else boot();
})();
