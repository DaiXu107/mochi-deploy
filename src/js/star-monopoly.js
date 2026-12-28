// ===== 功能：星际大富翁（聊天 更多功能 → 小游戏）=====
// 3D 大富翁（React + Vite + three.js）：构建产物在 games/star-monopoly/，源码在 games-src/star-monopoly/。
// 全屏 iframe 层；关闭：游戏内顶栏/标题页的「返回小游戏」按钮 postMessage（mochi:starmono-close）或 Esc。
// 游戏自带存档（localStorage 的 game.* 键），与 mochi 其余数据互不影响；关闭时销毁 iframe 页面释放 3D 内存。
(function () {
  const shell = document.getElementById('starmono-shell');
  const frame = document.getElementById('starmono-frame');
  if (!shell || !frame) return;
  let opened = false;
  const GAME_URL = 'games/star-monopoly/index.html';
  // 2026-12-21：把「我」和联系人的昵称传给游戏（玩家名显示成你们俩，而不是固定的 青穹号/赤霄号）
  function gameUrl() {
    let me = '', ta = '';
    try { me = (window.activeStore ? window.activeStore().get('lbl-user') : '') || ''; } catch (e) {}
    try { ta = (window.chatPartnerName ? window.chatPartnerName() : '') || ''; } catch (e) {}
    const q = [];
    if (me) q.push('me=' + encodeURIComponent(me));
    if (ta) q.push('ta=' + encodeURIComponent(ta));
    return GAME_URL + (q.length ? '?' + q.join('&') : '');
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
