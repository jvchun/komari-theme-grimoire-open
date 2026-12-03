/* Tasogare 2.7 — observer rank watermark.
   Reads the uptime already rendered in each card foot and exposes it as a
   CSS variable, so no React tree surgery is needed. */
(function () {
  var zh = (navigator.language || "").toLowerCase().indexOf("zh") === 0;
  var colors = { S: "#b48a3c", A: "#9aa7b8", B: "#b07a4a", C: "#8a8178" };
  var timer = 0;

  function rankOf(days) {
    if (days >= 30) return "S";
    if (days >= 7) return "A";
    if (days >= 1) return "B";
    return "C";
  }

  function scan() {
    var cards = document.querySelectorAll(".card");
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var foot = card.querySelector(".card-foot");
      var head = card.querySelector(".card-head");
      if (!foot) continue;

      if (card.classList.contains("is-offline")) {
        if (head) head.removeAttribute("data-rank");
        card.style.removeProperty("--rank-color");
        card.title = zh ? "观测员休眠中 · 魔力供给停止" : "Observer dormant · mana supply offline";
        continue;
      }

      var text = foot.textContent || "";
      var m = text.match(/(\d+)\s*(?:天|d)(?![a-z0-9])/i);
      var days = m ? parseInt(m[1], 10) : 0;
      var rank = rankOf(days);
      if (head) head.setAttribute("data-rank", rank);
      card.style.setProperty("--rank-color", colors[rank]);
      card.title = zh
        ? rank + " 级观测员 · 在籍 " + days + " 天"
        : rank + "-rank observer · " + days + "d on station";
    }
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(scan, 120);
  }

  function boot() {
    var root = document.getElementById("root");
    if (!root) return;
    if (window.__TSG && window.__TSG.onDomChange) {
      window.__TSG.onDomChange(scan, 120);
    } else if (window.MutationObserver) {
      new MutationObserver(schedule).observe(root, { childList: true, subtree: true });
    }
    scan();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
