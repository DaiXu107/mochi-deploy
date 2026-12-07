(function () { try {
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
if (window.__mochiLoaded) window.__mochiLoaded.push("settings-detail.js");
} catch (__e) { if (window.__mochiErrLoaded) window.__mochiErrLoaded.push("settings-detail.js"); try { console.error("[JS] settings-detail.js", __e && __e.message || __e); } catch (x) {} if (window.__jsErrors) window.__jsErrors.push("[settings-detail.js] " + String(__e && __e.message || __e)); } })();