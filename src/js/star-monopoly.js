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
