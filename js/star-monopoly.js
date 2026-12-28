(function () { try {
(function () {
const shell = document.getElementById('starmono-shell');
const frame = document.getElementById('starmono-frame');
if (!shell || !frame) return;
let opened = false;
const GAME_URL = 'games/star-monopoly/index.html';
function open() {
if (opened) return;
opened = true;
if (!frame.getAttribute('src') || frame.getAttribute('src') === 'about:blank') frame.src = GAME_URL;
shell.hidden = false;
}
function close() {
if (!opened) return;
opened = false;
shell.hidden = true;
try { frame.src = 'about:blank'; } catch (e) {}
}
window.openStarMonopoly = open;
window.closeStarMonopoly = close;
window.__starMonopolyOpened = function () { return opened; };
const btn = document.getElementById('more-starmono');
if (btn) {
btn.addEventListener('click', (e) => {
e.stopPropagation();
const mp = document.getElementById('chat-more-panel');
if (mp) mp.hidden = true;
try { if (window.closeAvlib) window.closeAvlib(); } catch (err) {}
try { open(); } catch (err) { try { shell.hidden = false; } catch (e2) {} }
});
}
window.addEventListener('message', (e) => {
if (e.origin !== location.origin) return;
if (!e.data || e.data.type !== 'mochi:starmono-close') return;
if (e.source && e.source !== frame.contentWindow) return;
close();
});
document.addEventListener('keydown', (e) => { if (opened && e.key === 'Escape') close(); });
})();
if (window.__mochiLoaded) window.__mochiLoaded.push("star-monopoly.js");
} catch (__e) { if (window.__mochiErrLoaded) window.__mochiErrLoaded.push("star-monopoly.js"); try { console.error("[JS] star-monopoly.js", __e && __e.message || __e); } catch (x) {} if (window.__jsErrors) window.__jsErrors.push("[star-monopoly.js] " + String(__e && __e.message || __e)); } })();