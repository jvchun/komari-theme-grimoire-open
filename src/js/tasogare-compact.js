/* Tasogare 紧凑布局：把「三网线路」的检测按钮挪到标题行，省掉底部一行。ES5。 */
(function () {
  "use strict";
  if (window.__TSG_COMPACT) return;
  window.__TSG_COMPACT = 1;
  function fix() {
    var ps = document.querySelectorAll(".card .bt-panel");
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i], head = p.querySelector(".bt-head"), act = p.querySelector(".bt-foot .bt-act");
      if (!head || !act) continue;
      head.appendChild(act);
      p.classList.add("tsg-cpt");
    }
  }
  function boot() {
    fix();
    if (window.__TSG && window.__TSG.onDomChange) {
      window.__TSG.onDomChange(fix, 200);
    } else if (window.MutationObserver) {
      var t = 0;
      new MutationObserver(function () { if (!t) t = setTimeout(function () { t = 0; fix(); }, 200); })
        .observe(document.getElementById("root") || document.body, { childList: true, subtree: true });
    } else setInterval(fix, 1500);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
