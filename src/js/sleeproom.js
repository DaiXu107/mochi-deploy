/* ===== 睡眠小屋 3D（src/js/sleeproom.js）=====
   · 入口 1：桌面第二页 .app[data-app="sleep3d"]（应用市场自动收录）
   · 入口 2：聊天「更多功能」#more-sleep3d
   · 全屏 iframe 打开 sleeproom/index.html，铺满手机壳（含底部 tabbar）
   · iframe 内返回按钮通过 postMessage({type:'mochi:sleeproom-close'}) 通知本文件关闭
   · 联系人名字从聊天顶栏/桌面昵称带过去；未拿到就用房间默认名
*/
(function () {
  'use strict';

  var shell = null, frame = null, opened = false, frameUrl = '';
  var cardCache = { key: '', at: 0, list: [] };

  function $id(id) { return document.getElementById(id); }

  function editing() {
    try {
      return Array.prototype.some.call(document.querySelectorAll('.app-grid'), function (g) {
        return g.classList.contains('editing');
      });
    } catch (e) { return false; }
  }

  function readName(el) {
    var n = el ? String(el.textContent || '').trim() : '';
    if (!n || n === 'TA' || n === 'ta') return '';
    return n.slice(0, 12);
  }

  function storeSet(key, val) {
    try { var s = window.activeStore && window.activeStore(); if (s) s.set(key, val); } catch (e) {}
  }
  function storeGet(key) {
    try {
      var s = window.activeStore && window.activeStore();
      return s ? s.get(key) : '';
    } catch (e) { return ''; }
  }

  function partnerName() {
    try {
      var n = window.chatPartnerName ? String(window.chatPartnerName() || '').trim() : '';
      if (n && n !== 'TA') return n.slice(0, 12);
    } catch (e) {}
    return storeGet('lbl-partner') || readName($id('chat-partner-name')) || readName($id('lbl-partner'));
  }

  function userName() {
    return storeGet('lbl-user') || readName($id('lbl-user'));
  }

  function roomContactName(c) {
    if (!c) return '';
    try {
      var root = window.xyStore && window.xyStore('xy-home-v2');
      var raw = root && root.get('gc-profiles');
      if (raw) {
        var p = JSON.parse(raw);
        var prof = p && p[c.id];
        var gn = prof && String(prof.name || '').trim();
        if (gn) return gn.slice(0, 12);
      }
    } catch (e) {}
    try {
      var s = window.storeForCid ? window.storeForCid(c.id)
        : (window.xyStore ? window.xyStore('xy-home-v2:' + c.id) : null);
      var n = s && (s.get('cs-lbl-partner') || s.get('lbl-partner'));
      n = n && String(n).trim();
      if (n && n !== 'TA') return n.slice(0, 12);
    } catch (e) {}
    return String(c.name || '').trim().slice(0, 12);
  }

  function otherContact() {
    var active = 'default';
    try { if (window.getActiveContact) active = window.getActiveContact() || 'default'; } catch (e) {}
    var list = [];
    try { if (window.getContacts) list = window.getContacts() || []; } catch (e) {}
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id !== active) return list[i];
    }
    return null;
  }

  function safePx(name) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      var n = parseFloat(v);
      return isFinite(n) && n > 0 ? Math.round(n) : 0;
    } catch (e) { return 0; }
  }

  /* ---- 便签 ↔ 字卡 ----
     房间的便签只从当前联系人的专属文字卡 + 公用文字卡里选，一次只贴一句。
     同一发源里的多句卡只取第一句，媒体卡/功能卡跳过；结果按文本去重。 */
  function oneSentence(raw) {
    var t = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!t) return '';
    var m = t.match(/^[\s\S]*?[。！？!?…]+[”’"'）)】\]]*/);
    if (m) t = m[0].trim();
    if (t.length > 80) t = t.slice(0, 79) + '…';
    return t;
  }

  // 只取 "text" 分类，避免为了几张便签把整库（图片/语音令牌）JSON.parse 一遍。
  // 小库正常解析；大库按字符串扫描出 text 数组的起止位置，只 parse 这一段。
  function textGroups(raw) {
    if (!raw) return null;
    if (typeof raw !== 'string') return Array.isArray(raw) ? raw : (Array.isArray(raw.text) ? raw.text : null);
    var s = raw;
    if (s.length < 2 * 1024 * 1024) {
      try {
        var d = JSON.parse(s);
        return Array.isArray(d) ? d : (d && Array.isArray(d.text) ? d.text : null);
      } catch (e) {}
    }
    var k = s.indexOf('"text"');
    if (k < 0) return null;
    var i = s.indexOf(':', k + 6);
    if (i < 0) return null;
    i++;
    while (i < s.length && /\s/.test(s.charAt(i))) i++;
    if (s.charAt(i) !== '[') return null;
    var start = i, depth = 0, inStr = false, esc = false;
    for (; i < s.length; i++) {
      var ch = s.charAt(i);
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') {
        inStr = true;
      } else if (ch === '[') {
        depth++;
      } else if (ch === ']') {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(s.slice(start, i + 1)); } catch (e2) { return null; }
        }
      }
    }
    return null;
  }

  function collectCards(out, seen, raw, scope, meName, taName) {
    var groups = textGroups(raw);
    if (!groups) return;
    groups.forEach(function (grp) {
      if (!Array.isArray(grp) || !Array.isArray(grp[1])) return;
      var groupName = String(grp[0] || '').trim();
      grp[1].forEach(function (c) {
        if (typeof c !== 'string') return;
        var rawText = c.trim();
        if (!rawText) return;
        if (/^(data:|@@m:|__img__|__voice__)/.test(rawText) || rawText.indexOf('|||') >= 0) return;
        var text = oneSentence(rawText);
        if (meName) text = text.split('{me}').join(meName);
        if (taName) text = text.split('{ta}').join(taName);
        if (!text || seen[text]) return;
        seen[text] = 1;
        out.push({ t: text, g: groupName, scope: scope });
      });
    });
  }

  // 2026-11-17：睡眠日历数据的「权威副本」放在主应用的数据层（xyStore → localStorage + IndexedDB）。
  // 原因：睡眠小屋跑在同源 iframe 里，早前只写 iframe 自己的 localStorage；部分手机/浏览器会给
  // iframe 单独一份存储（或在清理时先清掉不在应用命名空间里的裸键），表现为「日历记录每天被清掉」。
  // 现在 iframe 通过这两个函数读写主应用的 xy-home-v2:sleeproom-log，页面里再保留一份兜底。
  var SLEEP_LOG_KEY = 'sleeproom-log';
  window.mochiSleepRoomLog = {
    get: function () {
      try {
        var s = window.xyStore && window.xyStore('xy-home-v2');
        var v = s ? s.get(SLEEP_LOG_KEY) : null;
        return v == null ? '' : String(v);
      } catch (e) { return ''; }
    },
    set: function (raw) {
      try {
        var s = window.xyStore && window.xyStore('xy-home-v2');
        if (s && typeof raw === 'string' && raw) s.set(SLEEP_LOG_KEY, raw);
        return true;
      } catch (e) { return false; }
    }
  };

  function sleepRoomCards() {
    var cid = 'default';
    try { if (window.getActiveContact) cid = window.getActiveContact() || 'default'; } catch (e) {}
    var now = Date.now();
    if (cardCache.key === cid && now - cardCache.at < 10000) return cardCache.list.slice();
    var out = [], seen = Object.create(null);
    var meName = userName(), taName = partnerName();
    try {
      var s = window.activeStore && window.activeStore();
      if (s) collectCards(out, seen, s.get('cc-groups'), '专属', meName, taName);
    } catch (e) {}
    try {
      var pub = window.xyStore && window.xyStore('xy-home-v2');
      if (pub) collectCards(out, seen, pub.get('cc-groups-public'), '公用', meName, taName);
    } catch (e) {}
    cardCache = { key: cid, at: now, list: out };
    return out.slice();
  }
  window.mochiSleepRoomCards = sleepRoomCards;

  // ===== 2026-12-30：晚上睡觉点的「睡眠邀请」=====
  // 每天 23:00 起的 1 小时内随机挑一个时刻，联系人往聊天发一张睡觉邀请卡（chat.js special:'sleepask'）；
  // 点【一起去睡】→ open()（睡眠小屋）；点【还不想睡】→ 当天的邀请到此为止（卡上状态改掉即可）。
  // ① 每天最多一张：activeStore 的 sleep-invite-day 记着当天日期（发出即记，拒绝/同意都不再发）；
  // ② sleep-invite-plan = { day, at }：当天第一次 tick 时定下随机的 at（23:00 + 0~59 分钟），存起来，
  //    刷新/重开 app 不会重掷；过了当天 23 点这一小时还没发（比如 app 一直没开）就算错过，等明天；
  // ③ 夜间免打扰开启（22:00–7:00 生效）时不发，免得半夜叮一声；
  // ④ 已经在睡眠小屋里 / TA 限流满 / 聊天接口没就绪 → 本分钟跳过，下一分钟再看。
  var SLEEP_INVITE_LINES = [
    '到睡觉的点啦，一起去睡觉吧～',
    '夜深了，别熬了，一起去睡眠小屋躺着吧。',
    '困不困？该睡觉啦，我陪你一起。',
    '已经很晚了，来睡觉吧，明天再聊。',
    '到点啦，去跟被窝约个会——一起睡好不好？'
  ];
  function sleepInviteDayKey(d) {
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function sleepInviteTick() {
    try {
      if (opened) return;
      if (window.nightModeActive && window.nightModeActive()) return;
      if (!window.chatAddGift) return;
      var now = Date.now();
      var d = new Date(now);
      var key = sleepInviteDayKey(d);
      if (storeGet('sleep-invite-day') === key) return;
      var plan = null;
      try { plan = JSON.parse(storeGet('sleep-invite-plan') || 'null'); } catch (e) { plan = null; }
      if (!plan || plan.day !== key) {
        var base = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 0, 0, 0).getTime();
        plan = { day: key, at: base + Math.floor(Math.random() * 60) * 60000 };
        storeSet('sleep-invite-plan', JSON.stringify(plan));
      }
      if (now < plan.at) return;
      if (now > plan.at + 60 * 60000) return; // 错过 23 点这一小时：今天不补
      if (window.chatRateLimitFull && window.chatRateLimitFull()) return;
      var line = SLEEP_INVITE_LINES[Math.floor(Math.random() * SLEEP_INVITE_LINES.length)];
      window.chatAddGift({ side: 'in', special: 'sleepask', text: line, sleepAskStatus: 'pending', ts: now });
      storeSet('sleep-invite-day', key);
    } catch (e) {}
  }
  window.__sleepInviteTick = sleepInviteTick;

  function buildUrl() {
    var p = new URLSearchParams();
    p.set('embed', '1');
    p.set('mode', 'single');
    var me = userName();
    var ta = partnerName();
    var c2 = otherContact();
    var ta2 = roomContactName(c2);
    if (me) p.set('me', me);
    if (ta) p.set('name', ta);
    p.set('group', c2 ? '1' : '0');
    if (ta2) p.set('name2', ta2);
    var st = safePx('--mochi-safe-top');
    var sb = safePx('--mochi-safe-bottom');
    if (st) p.set('safetop', String(st));
    if (sb) p.set('safebot', String(sb));
    return 'sleeproom/index.html?' + p.toString();
  }

  function open() {
    if (!shell || !frame) return;
    cardCache.at = 0; // 每次开房间重新读字卡库（关房期间可能改过卡）
    var mp = $id('chat-more-panel');
    if (mp) mp.hidden = true;
    var url = buildUrl();
    if (!frame.getAttribute('src') || frame.getAttribute('src') === 'about:blank' || frameUrl !== url) {
      frameUrl = url;
      frame.src = url;
    }
    shell.hidden = false;
    opened = true;
    try { document.body.classList.add('sleeproom-open'); } catch (e) {}
  }

  function close() {
    if (!shell || !frame) return;
    shell.hidden = true;
    opened = false;
    frameUrl = '';
    try { frame.src = 'about:blank'; } catch (e) {}
    try { document.body.classList.remove('sleeproom-open'); } catch (e) {}
  }

  function boot() {
    shell = $id('sleeproom-shell');
    frame = $id('sleeproom-frame');
    if (!shell || !frame) return;

    var icon = document.querySelector('.app[data-app="sleep3d"]');
    if (icon) {
      icon.addEventListener('click', function (e) {
        if (editing()) return; // 桌面编辑模式：让个性化菜单接管
        e.stopPropagation();
        open();
      });
    }

    var more = $id('more-sleep3d');
    if (more) {
      more.addEventListener('click', function (e) {
        e.stopPropagation();
        open();
      });
    }

    window.addEventListener('message', function (e) {
      if (e.origin !== location.origin) return;
      if (!e.data || e.data.type !== 'mochi:sleeproom-close') return;
      if (frame && e.source && e.source !== frame.contentWindow) return;
      close();
    });

    document.addEventListener('contact-switched', function () { cardCache.at = 0; });

    document.addEventListener('keydown', function (e) {
      if (opened && e.key === 'Escape') close();
    });

    // 2026-12-30：睡眠邀请的分钟级检查（回前台 / 切联系人时也补查一次）
    try {
      setInterval(sleepInviteTick, 60000);
      setTimeout(sleepInviteTick, 6000);
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') sleepInviteTick(); });
      document.addEventListener('contact-switched', function () { sleepInviteTick(); });
    } catch (e) {}
    window.openSleepRoom = open;
    window.closeSleepRoom = close;
    window.__sleepRoomOpened = function () { return opened; };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
