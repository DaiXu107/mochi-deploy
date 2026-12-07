(function () {
  'use strict';
  function decorate() {
    document.querySelectorAll('.gs-title').forEach(function (t) {
      if (t.dataset.sgChip) return;
      t.dataset.sgChip = '1';
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'gs-detail-chip';
      b.textContent = '详情';
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var g = t.closest('.set-group') || t.parentElement;
        if (!g) return;
        var on = g.classList.toggle('sg-open');
        b.textContent = on ? '收起' : '详情';
      });
      t.appendChild(b);
    });
  }
  var t = setInterval(decorate, 1200);
  setTimeout(function () { clearInterval(t); }, 60000);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', decorate);
  else decorate();
})();
