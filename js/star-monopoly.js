(function () { try {
(function () {
const shell = document.getElementById('starmono-shell');
const frame = document.getElementById('starmono-frame');
if (!shell || !frame) return;
let opened = false;
const GAME_URL = 'games/star-monopoly/index.html';
function gameUrl() {
let me = '', ta = '', p3 = '';
const inGroup = !!(window.gcIsVisible && window.gcIsVisible());
if (inGroup) {
try {
const g = window.gcActiveMembers && window.gcActiveMembers();
const ms = (g && g.members) || [];
ta = (ms[0] && ms[0].name) || ''; p3 = (ms[1] && ms[1].name) || '';
} catch (e) {}
try { const pr = JSON.parse(window.xyStore('xy-home-v2').get('gc-profiles') || '{}'); if (pr && pr.me && pr.me.name) me = pr.me.name; } catch (e) {}
} else {
try { ta = (window.chatPartnerName ? window.chatPartnerName() : '') || ''; } catch (e) {}
}
if (!me) { try { me = (window.activeStore ? window.activeStore().get('lbl-user') : '') || ''; } catch (e) {} }
const q = [];
if (me) q.push('me=' + encodeURIComponent(me));
if (ta) q.push('ta=' + encodeURIComponent(ta));
if (p3) q.push('p3=' + encodeURIComponent(p3));
q.push('players=' + (inGroup ? '3' : '2'));
return GAME_URL + '?' + q.join('&');
}
function open() {
if (opened) return;
opened = true;
frame.src = gameUrl(); // 每次打开都重取昵称（可能切了联系人/改了名）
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