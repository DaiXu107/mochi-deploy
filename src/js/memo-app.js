// ===== 日记本（原「备忘录」，桌面第三页图标，纯动态注入；独立文件——与 p2-features.js 解耦避免同文件并发改动） =====
// 2026-12-30 改版：待办清单 → 手账式「日记本」。
//   · 我的日记（全局一本，所有桌面互通）：diary-days = { 'YYYY-MM-DD': { mood:'😊', text:'', ts } }，
//     一天一页，可多次编辑；心情 emoji 沿用心情日记那 9 个。
//   · 待办跟着日期走：仍存 memo-app-items（老结构不动，只多一个 day 字段＝属于哪一天，
//     老数据按 ts 的日期推），在书写页里按当天过滤显示；勾选/到期/三种提醒/置顶/分享/删除照旧。
//   · 旧「心情日记」（mood-diary，每个联系人一份的「我」那侧）首次在本桌面打开时并进全局日记
//     （同一日期两边都有取 ts 新的那条，取最新；旧键不删）；日记里改了心情也同步写回 mood-diary，
//     日历那边的心情对照不受影响。
//   · 页面：列表＝一天一张手账卡片（日期/心情/正文预览/待办进度）；点开＝整页书写（手账纸背景）。
// 数据全局共享（参照 fish-log/period 先例）：键在 xy-home-v2 根命名空间——memo-app-items、
// memo-app-send、memo-app-global-migrated、diary-days；store.set 自动 LS+IDB 双写。
(function () {
  const GNS = 'xy-home-v2';
  function gStore() { try { return window.xyStore(GNS); } catch (e) { return null; } }
  function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }
  function editingNow() { return Array.from(document.querySelectorAll('.app-grid')).some(g => g.classList.contains('editing')); }
  function toast(msg) {
    // v3.13.x：修复「字飞出页面」——原创建 id=memo-app-toast，而轻提示样式只定义在
    // #cc-toast（chat-pages.css），备忘录的 toast 完全无样式、以裸文本渲染在
    // body 末尾（手机框外右侧竖排大字）。改用全站共享的 #cc-toast（同 chat.js 等）。
    let t = document.getElementById('cc-toast');
    if (!t) { t = document.createElement('div'); t.id = 'cc-toast'; document.body.appendChild(t); }
    t.textContent = msg; t.className = 'cc-toast'; void t.offsetWidth; t.className = 'cc-toast show';
    clearTimeout(t._timer); t._timer = setTimeout(() => { t.className = 'cc-toast'; }, 1800);
  }
  // 与 p2-features 同频/伸手/喝水页同款开页方式：rAF 后隐藏 tabbar/状态栏并加 .full
  function openPage(pg) {
    document.querySelectorAll('.page').forEach(p => p.hidden = true);
    pg.hidden = false;
    requestAnimationFrame(() => {
      const tabbar = document.querySelector('.tabbar');
      const phone = document.querySelector('.phone');
      if (tabbar) tabbar.hidden = true;
      if (phone) phone.classList.add('no-statusbar');
      pg.classList.add('full');
    });
  }
  function backHome(pg) {
    if (pg) pg.classList.remove('full');
    document.querySelectorAll('.page').forEach(p => p.hidden = true);
    const home = document.getElementById('page-phone');
    if (home) home.hidden = false;
  }

  const DEF_MEMO_ALLDONE = ['都做完啦，真棒', '全部完成，说到做到', '清零啦，奖励一个抱抱'];
  const DEF_MEMO_DONE = ['又完成一件，好棒', '进度 +1，继续呀', '完成啦'];
  const DEF_MEMO_ADD = ['记下来啦，我盯着你完成', '嗯，我记着了', '好的，一件一件来'];
  // FIX 2026-09-07 #237 添加备忘触发聊天提问：新增后 TA 在聊天里回应+追问一条
  //（此前聊天侧仅「勾选完成(开关默认关)/手动分享」两通道，新增零联动=用户报障）。
  // {m} = 备忘内容（发送时 memoClip 截断）
  const DEF_MEMO_ASK = [
    '记好啦：「{m}」，打算什么时候做呀？',
    '「{m}」收到了，我先盯着，做完跟我说一声？',
    '又记下一件：「{m}」，什么时候开始？',
    '「{m}」……记下了，可别让我催你哦'
  ];
  // FIX 2026-09-07 #238 备忘提醒：概率触发 TA 在聊天里催备忘（复刻吃饭提醒模式：
  // 开关+触发概率可调、每 4 分钟一掷、命中后至少隔 2 天、23:00–06:00 静默；
  // 间隔由用户反馈「不用提醒太频繁」从每日一次放宽为 2 天）。
  // 催办对象按紧急度挑：过期 > 今日到期 > 积压(>2天) > 普通待办；{m}=内容截断、{n}=过期天数
  const DEF_MEMO_REMIND = ['{m}——还躺在备忘录里哦，什么时候做呀？', '翻到你的备忘：「{m}」，别忘了它', '「{m}」还没完成呢，我盯着你哦'];
  const DEF_MEMO_REMIND_DUE = ['「{m}」今天到期啦，别忘了', '提醒你：「{m}」就是今天哦', '「{m}」今天截止，来得及，快去吧'];
  const DEF_MEMO_REMIND_OVER = ['「{m}」已经过期 {n} 天了哦，今天补上吧', '「{m}」过期 {n} 天啦，要不清掉或改个日子？', '{n} 天前记的「{m}」还没做呢，补上吧'];
  // 心情 emoji（与 mood-diary.js 的 MOODS 同一套，保持两边口径一致）
  const DIARY_MOODS = [
    { e: '😊', n: '开心' }, { e: '🥰', n: '甜蜜' }, { e: '😄', n: '快乐' },
    { e: '😌', n: '平静' }, { e: '🤒', n: '不舒服' }, { e: '😔', n: '低落' },
    { e: '😢', n: '难过' }, { e: '😡', n: '烦躁' }, { e: '😴', n: '疲惫' }
  ];
  const WEEK_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  // 2026-12-30：日记本自选字体（全局一本，存根键 diary-font；只作用于日记正文/待办文字，UI 字体不动）。
  // 三款都按 GB2312 常用字做了子集（assets/fonts/Mochi*.woff2），@font-face 在 memo.css，按需懒加载。
  const DIARY_FONTS = [
    { id: '', label: '默认', fam: 'inherit', tip: '系统默认字体' },
    { id: 'kai', label: '文楷手账体', fam: '"Mochi Hand Kai", "Mochi Hand Kai"', tip: '霞鹜文楷 · 像手写楷书（OFL）' },
    { id: 'cute', label: '奶酪快乐体', fam: '"Mochi Cute"', tip: '站酷快乐体 · 圆胖可爱（OFL）' },
    { id: 'brush', label: '毛笔书法体', fam: '"Mochi Hand Brush"', tip: '马善政毛笔楷书 · 书法味（OFL）' }
  ];
  function diaryFontId() { const s = gStore(); try { const v = s.get('diary-font') || ''; return DIARY_FONTS.some(f => f.id === v) ? v : ''; } catch (e) { return ''; } }
  function diaryApplyFont() {
    const id = diaryFontId();
    const f = DIARY_FONTS.find(x => x.id === id) || DIARY_FONTS[0];
    try { memoPage.style.setProperty('--diary-font', f.fam); } catch (e) {}
  }


  // ---- 图标注入第三页 ----
  const host = (document.getElementById('page-phone') || {}).parentNode || document.body;
  const memoApp = document.createElement('div');
  memoApp.className = 'app'; memoApp.setAttribute('data-app', 'memo'); memoApp.setAttribute('data-desk-widget', 'app-memo');
  memoApp.innerHTML =
    '<div class="app-ico"><svg viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4.5h8a2 2 0 012 2v11a2 2 0 01-2 2H8a2 2 0 01-2-2v-11a2 2 0 012-2z"/><path d="M9.5 8.5h5M9.5 12h5M9.5 15.5h3"/></svg></div>' +
    '<div class="app-name">日记本</div>';
  // 默认进第三页图标组。注意：全新冷启动时序里 buildDeskPages(DESK_PAGE_MIN 收缩) 会先把
  // 第三页整页（含 p3apps 组）短暂移进隐藏池、稍后由 accounting.js 的 ensureP3 找回归位——
  // 所以这里必须无条件 append 进当前网格节点（哪怕它在池里），随组一起回第三页；
  // 不能做「在池里就跳过」的守卫（那会让图标永远孤儿）。装修布局里若已单独摆放过
  // app-memo，随后的 applyDeskLayout 重应用会把节点挪到配置的位置。
  (function placeMemo() {
    const p3 = document.querySelector('.app-grid.p3-grid');
    if (p3) p3.appendChild(memoApp);
    try { if (window.applyDeskLayout) window.applyDeskLayout(); } catch (e) {}
  })();

  // ---- 日记本页（列表 + 整页书写两层，同一张 page 里切） ----
  const memoPage = document.createElement('div');
  memoPage.className = 'page'; memoPage.id = 'page-memo'; memoPage.hidden = true;
  memoPage.innerHTML =
    '<div class="chat-head"><span class="ch-back" id="memo-back"><svg viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></span><span class="ch-name">日记本</span></div>' +
    '<div class="diary-tabs">' +
      '<button class="diary-tab sel" id="diary-tab-mine" type="button">我的日记</button>' +
      '<button class="diary-tab" id="diary-tab-ta" type="button">TA 的备忘录</button>' +
    '</div>' +
    '<div class="diary-body" id="diary-body">' +
      '<div class="memo-msg glass" id="memo-msg"></div>' +
      '<div class="diary-list" id="memo-list"></div>' +
      '<div class="diary-empty" id="memo-empty" hidden>' +
        '<div class="diary-empty-ico">📔</div>' +
        '<div class="diary-empty-txt">日记本还是空的<br>心情、想到的事、要做的事<br>都可以写进今天这一页</div>' +
        '<button class="diary-empty-add" id="memo-empty-add">写今天这一页</button>' +
      '</div>' +
    '</div>' +
    '<button class="diary-fab" id="diary-fab">✎ 写今天</button>' +
    '<div class="diary-ta" id="diary-ta" hidden>' +
      '<div class="ta-note-hint" id="ta-note-hint"></div>' +
      '<div class="ta-note-list" id="ta-note-list"></div>' +
      '<div class="ta-note-empty" id="ta-note-empty" hidden>' +
        '<img class="ta-note-empty-img" src="./assets/diary/ta-note-1.png" alt="">' +
        '<div class="ta-note-empty-txt">他还没写下什么…</div>' +
        '<div class="ta-note-empty-sub">去「字卡库 → 男朋友备忘录」给他加点素材</div>' +
      '</div>' +
    '</div>' +
    '<div class="diary-write" id="diary-write" hidden>' +
      '<div class="dw-scroll" id="dw-scroll">' +
        '<div class="dw-head">' +
          '<button class="dw-btn" id="dw-close" type="button">‹ 收起</button>' +
          '<span class="dw-date" id="dw-date"></span>' +
          '<span class="dw-head-r">' +
            '<button class="dw-btn" id="dw-font" type="button" title="日记本字体">字</button>' +
            '<button class="dw-btn" id="dw-more" type="button" title="更多设置">⋯</button>' +
          '</span>' +
        '</div>' +
        '<div class="dw-font-menu" id="dw-font-menu" hidden></div>' +
        '<div class="dw-moods" id="dw-moods"></div>' +
        '<textarea class="dw-text" id="memo-inp" placeholder="今天想记点什么…" maxlength="4000"></textarea>' +
        '<div class="dw-todos">' +
          '<div class="dw-todos-head"><span>今天的待办清单</span><span class="dw-todos-count" id="dw-todo-count"></span></div>' +
          '<div class="dw-todo-list" id="dw-todo-list"></div>' +
          '<div class="dw-todo-add"><input class="dw-todo-inp" id="dw-todo-inp" type="text" maxlength="200" placeholder="写一张便利贴…"><button class="dw-todo-btn" id="dw-todo-btn" type="button">贴上去</button></div>' +
          '<div class="dw-more-panel" id="dw-more-panel" hidden>' +
            '<div class="dw-more-tip">新便利贴的提醒方式（点便利贴本体也能单独设）</div>' +
            '<div class="memo-remind-chips" id="memo-remind-chips"><span class="memo-rc" data-r="chat">聊天概率</span><span class="memo-rc" data-r="sysDue">到点弹窗</span><span class="memo-rc" data-r="contact">联系人弹窗</span></div>' +
            '<div class="memo-manage">' +
              '<button class="memo-send-btn" id="memo-send" type="button">完成发到聊天：关</button>' +
              '<button class="memo-send-btn" id="memo-remind" type="button">备忘提醒：开</button>' +
              '<button class="memo-send-btn" id="memo-remind-prob" type="button">提醒概率 2%</button>' +
              '<button class="memo-send-btn" id="memo-cleardone" type="button">清这天已完成</button>' +
              '<button class="memo-send-btn" id="dw-del" type="button">删掉这页</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  host.appendChild(memoPage);

  // ---- 数据层：全局根命名空间（所有桌面联系人互通一份） ----
  function memoItems() { const s = gStore(); if (!s) return []; try { const a = JSON.parse(s.get('memo-app-items') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function memoSave(a) { const s = gStore(); if (s) try { s.set('memo-app-items', JSON.stringify(a)); } catch (e) {} }
  // 单条备忘提醒配置：老备忘无 remind 字段 → {chat:1}（保持现有全局催办行为不回归）；
  // 新备忘按新增时勾选写入。chat=聊天概率催办、sysDue=到点必定系统弹窗、contact=概率联系人弹窗。
  function memoRemindOf(it) {
    const r = it && it.remind;
    if (!r || typeof r !== 'object') return { chat: 1, sysDue: 0, contact: 0 };
    return { chat: r.chat ? 1 : 0, sysDue: r.sysDue ? 1 : 0, contact: r.contact ? 1 : 0 };
  }
  function memoSendOn() { const s = gStore(); try { return s.get('memo-app-send') === '1'; } catch (e) { return false; } }
  // #238 提醒配置存单键 JSON（根命名空间随 memo-app-* 全局共享；键名已登记 contacts.js EXCLUDE
  // 防 migrateLegacy 误迁）。en 默认开、prob 默认 2（同吃饭提醒）、last=上次提醒时刻
  //（v1 的 done='YYYY-MM-DD' 日标记自动迁移为该日 23:59:59 的时间戳，老数据不丢间隔起点）
  function memoRemindCfg() {
    const s = gStore(); let o = {};
    try { o = JSON.parse((s && s.get('memo-app-remind')) || '{}') || {}; } catch (e) { o = {}; }
    const p = parseInt(o.prob, 10);
    let last = Number(o.last) || 0;
    if (!last && typeof o.done === 'string' && o.done) { const d = new Date(o.done + 'T23:59:59'); last = isNaN(d.getTime()) ? 0 : d.getTime(); }
    return { en: o.en !== 0, prob: isNaN(p) ? 2 : Math.max(0, Math.min(100, p)), last: last };
  }
  function memoRemindSetCfg(patch) {
    const s = gStore(); if (!s) return;
    try { s.set('memo-app-remind', JSON.stringify(Object.assign(memoRemindCfg(), patch))); } catch (e) {}
  }
  function memoPick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function memoClip(t, n) { return (t || '').length > n ? (t || '').slice(0, n) + '…' : (t || ''); }
  function memoDayStr(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function todayStr() { return memoDayStr(new Date()); }
  // 临期/过期：due <= 今天（未完成才算）；返回 'overdue' | 'today' | null
  function memoUrgent(it) {
    if (!it || !it.due || it.done) return null;
    const t = memoDayStr(new Date());
    if (it.due < t) return 'overdue';
    if (it.due === t) return 'today';
    return null;
  }
  function memoOverdueDays(due) {
    const d1 = new Date(due + 'T00:00:00'); const d2 = new Date(); d2.setHours(0, 0, 0, 0);
    return Math.max(1, Math.round((d2 - d1) / 86400000));
  }
  function memoFmt(ts) { const d = new Date(ts); const p = (n) => (n < 10 ? '0' + n : '' + n); return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  function memoShowMsg(t) { const el = document.getElementById('memo-msg'); if (el) { el.classList.add('fade'); setTimeout(() => { el.textContent = t; el.classList.remove('fade'); }, 180); } }

  // ---- 2026-12-30：日记数据（全局一本） ----
  // diary-days = { 'YYYY-MM-DD': { mood:'😊', text:'', ts } }；没写正文也没选心情的日期不落盘。
  const DIARY_KEY = 'diary-days';
  function diaryAll() {
    const s = gStore(); if (!s) return {};
    try { const o = JSON.parse(s.get(DIARY_KEY) || '{}'); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; } catch (e) { return {}; }
  }
  function diarySave(o) { const s = gStore(); if (s) try { s.set(DIARY_KEY, JSON.stringify(o)); } catch (e) {} }
  // 待办属于哪一天：新数据有 day；老数据按 ts 的本地日期推（不写回，读时推即可）
  function todoDayOf(it) { if (!it) return todayStr(); return it.day || memoDayStr(new Date(it.ts || Date.now())); }
  // 日记里选/改心情时，同时写回当前桌面的 mood-diary「我」那侧（日历 / 心情对照读它），
  // 免得日记本和日历两边的心情各说各话。清空心情 → 删掉当天记录。
  function moodMirror(day, mood, text) {
    try {
      const s = window.activeStore && window.activeStore(); if (!s) return;
      const md = JSON.parse(s.get('mood-diary') || '{}') || {};
      md.d = md.d || {};
      if (mood) md.d[day] = { m: mood, n: String(text || '').replace(/\s+/g, ' ').trim().slice(0, 40), ts: Date.now() };
      else delete md.d[day];
      s.set('mood-diary', JSON.stringify(md));
    } catch (e) {}
  }
  // 改一页日记：patch 里给 mood / text；写完立即落盘 + 镜像心情
  function diarySet(day, patch) {
    const all = diaryAll();
    const cur = all[day] || { mood: '', text: '', ts: 0 };
    const next = Object.assign({}, cur, patch, { ts: Date.now() });
    if (!next.mood && !String(next.text || '').trim()) delete all[day]; else all[day] = next;
    diarySave(all);
    moodMirror(day, next.mood, next.text);
  }
  // 旧「心情日记」并进全局日记（每个桌面第一次跑一次：每日心情+一句话 → 当天日记；
  // 同一日期全局已有更新的就留全局那条＝取最新；旧键原样不删，留作回退底）
  function diaryMigrateMood() {
    try {
      const s = window.activeStore && window.activeStore(); if (!s) return;
      if (s.get('diary-mood-migrated') === '1') return;
      const md = JSON.parse(s.get('mood-diary') || '{}') || {};
      const d = md.d || {};
      const all = diaryAll(); let touched = false;
      Object.keys(d).forEach(date => {
        const e = d[date] || {}; if (!e.m) return;
        const ts = Number(e.ts) || 0;
        const cur = all[date] || null;
        if (!cur || (Number(cur.ts) || 0) < ts) {
          all[date] = { mood: e.m, text: (e.n || (cur && cur.text) || ''), ts: ts || (cur && cur.ts) || Date.now() };
          touched = true;
        }
      });
      if (touched) diarySave(all);
      s.set('diary-mood-migrated', '1');
    } catch (e) {}
  }
  diaryMigrateMood();

  // ---- 全局共享迁移 + 误迁自愈（全部在本文件完成，不改 contacts.js——对方域） ----
  // ① 存量迁移：把各联系人命名空间（含 default）的 memo-app-* 合并进根键（按 id 去重、
  //    冲突取 ts 新者；发送开关任一桌面开过即全局开），合并后清理各桌面旧键，幂等标记防重跑。
  // ② 误迁自愈：contacts.js migrateLegacy 会把无冒号的根命名空间键当「旧顶层键」拷进
  //    default 桌面并删 LS 根键（memo-app-* 尚未加进其 EXCLUDE 列表）。这里每次启动
  //    检测：根键空而 default 有副本 → 写回根并删副本（与 migrateLegacy 内 bg-keepalive
  //    修复同套路）；根键有值而 default 残留旧副本 → 清掉副本。IDB 根键迁移时保留，
  //    idbRestore 会回填，数据不丢。AI-B 后续把三键加进 EXCLUDE 后自愈逻辑自然闲置。
  function memoMergeById(a, b) {
    const map = {};
    a.forEach(x => { if (x && x.id) map[x.id] = x; });
    b.forEach(x => { if (x && x.id) { const cur = map[x.id]; if (!cur || (x.ts || 0) > (cur.ts || 0)) map[x.id] = x; } });
    return Object.keys(map).map(k => map[k]);
  }
  function memoParseItems(raw) { try { const a = JSON.parse(raw || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function memoGlobalRepair() {
    const root = gStore(); if (!root) return;
    let def = null; try { def = window.xyStore(GNS + ':default'); } catch (e) {}
    if (!def) return;
    // 只做「LS 根键缺失 → 从 default 副本写回」。必须看裸 localStorage 而不是
    // root.get()——migrateLegacy 只删 LS（memoryCache 仍在），root.get 会被
    // memoryCache 掩盖误判「还有值」，导致 LS 根键永远补不回来。
    // default 命名空间的键既可能是 migrateLegacy 误迁副本（根键被吃），也可能是
    // 未迁移的旧版按桌面存量（合并前）——两种情况都不能在根键有值时贸然删
    // default 键，统一交给下方按 id 幂等合并处理，避免误删存量。
    ['memo-app-items', 'memo-app-send', 'memo-app-global-migrated'].forEach(k => {
      try {
        let lsRoot = null; try { lsRoot = localStorage.getItem(GNS + ':' + k); } catch (e) {}
        if (lsRoot === null) {
          const dv = def.get(k);
          if (dv !== null && dv !== undefined && dv !== '') { root.set(k, dv); }
        }
      } catch (e) {}
    });
  }
  function memoMigrateGlobal() {
    const root = gStore(); if (!root) return;
    memoGlobalRepair();
    try {
      if (root.get('memo-app-global-migrated') === '1') return;
      let merged = memoParseItems(root.get('memo-app-items'));
      let sendOn = root.get('memo-app-send') === '1';
      let touched = false;
      let contacts = [];
      try { contacts = (window.getContacts && window.getContacts()) || []; } catch (e) {}
      if (!contacts.length) contacts = [{ id: 'default' }];
      contacts.forEach(c => {
        const cid = c && c.id; if (!cid) return;
        let s = null; try { s = window.storeFor(cid); } catch (e) {}
        if (!s) return;
        try {
          const raw = s.get('memo-app-items');
          if (raw) {
            const arr = memoParseItems(raw);
            if (arr.length) { merged = memoMergeById(merged, arr); touched = true; }
            s.remove('memo-app-items');
          }
          if (s.get('memo-app-send') === '1') { sendOn = true; touched = true; }
          try { s.remove('memo-app-send'); } catch (e) {}
        } catch (e) {}
      });
      if (touched || merged.length) {
        root.set('memo-app-items', JSON.stringify(merged));
        if (sendOn) root.set('memo-app-send', '1');
      }
      root.set('memo-app-global-migrated', '1');
    } catch (e) {}
  }
  memoMigrateGlobal();
  try {
    // IDB 回填完成后重跑一次：根键/各桌面旧键可能只在 IDB 里（大键或 Edge LS 丢失场景）。
    // 另外 migrateLegacy（contacts.js，未把 memo-app-* 加 EXCLUDE 前）会在 restore-done
    // 后按 idbGet promise 异步逐键把根键拷进 default 并删 LS 根键——时序总晚于本文件
    // 的同步修复，所以再补两个延迟修复点把 LS 根键写回（幂等，纯 LS 补写，开销可忽略），
    // 保证备份导出（按 LS 前缀遍历）能直接带上根键。
    document.addEventListener('mochi-restore-done', function h() {
      document.removeEventListener('mochi-restore-done', h);
      memoMigrateGlobal();
      diaryMigrateMood();
      if (!memoPage.hidden) memoRender();
      [600, 2000].forEach(ms => { try { setTimeout(memoMigrateGlobal, ms); } catch (e) {} });
    });
  } catch (e) {}

  // ---- 展示：列表 / 书写 两态 ----
  let diaryOpenDay = ''; // 当前书写中的日期（空＝在列表）
  let diaryDraft = '';   // 当前书写中的正文（防抖落盘的即时值）

  function fmtDayLabel(day) {
    const d = new Date(day + 'T00:00:00');
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEK_CN[d.getDay()];
  }
  function moodName(e) { const m = DIARY_MOODS.find(x => x.e === e); return m ? m.n : ''; }

  function renderDiaryList() {
    const list = document.getElementById('memo-list');
    if (!list) return;
    const items = memoItems();
    const days = diaryAll();
    // #797：IDB 回填未完成时不把空值说成「还没有备忘」（用户读成数据丢了）——
    // 出加载占位；done 后由本文件既有 restore-done 钩子（memoMigrateGlobal + memoRender）补渲
    if (!Object.keys(days).length && !items.length && window.mochiDataPending && window.mochiDataPending()) {
      list.innerHTML = window.mochiLoadingHtml('日记');
      const el = document.getElementById('memo-empty'); if (el) el.hidden = true;
      return;
    }
    const daySet = {};
    Object.keys(days).forEach(k => { daySet[k] = 1; });
    items.forEach(it => { daySet[todoDayOf(it)] = 1; });
    const today = todayStr();
    const ordered = Object.keys(daySet).sort((a, b) => (a < b ? 1 : -1));
    if (!daySet[today]) ordered.unshift(today); // 今天永远有一张（方便直接写）
    const isEmpty = !Object.keys(days).length && !items.length;
    const empty = document.getElementById('memo-empty'); if (empty) empty.hidden = !isEmpty;
    list.innerHTML = '';
    ordered.forEach(day => {
      const en = days[day] || null;
      const todos = items.filter(it => todoDayOf(it) === day);
      const undone = todos.filter(x => !x.done).length;
      const card = document.createElement('div');
      card.className = 'diary-card' + (day === today ? ' diary-card-today' : '');
      const isToday = day === today;
      const mood = en && en.mood ? en.mood : '';
      let html = '<div class="dc-head">' +
        (mood ? '<span class="dc-mood" title="' + moodName(mood) + '">' + mood + '</span>' : '') +
        '<span class="dc-date">' + fmtDayLabel(day) + '</span>' +
        (isToday ? '<span class="dc-today">今天</span>' : '') +
        (mood ? '<span class="dc-mood-name">' + moodName(mood) + '</span>' : '') +
        '</div>';
      const tx = en && en.text ? String(en.text).trim() : '';
      if (tx) html += '<div class="dc-text">' + tx.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</div>';
      else if (todos.length) html += '<div class="dc-hint">这天只记了待办</div>';
      else html += '<div class="dc-hint">' + (isToday ? '今天还没写，点这里写一页…' : '这天没有正文') + '</div>';
      if (todos.length) {
        html += '<div class="dc-todos"><span class="dc-todo-chip">☑ 待办 ' + (todos.length - undone) + '/' + todos.length + '</span>' +
          todos.slice(0, 2).map(t => '<span class="dc-todo-mini">' + (t.done ? '✓ ' : '· ') + String(t.t || '') + '</span>').join('') +
          (todos.length > 2 ? '<span class="dc-todo-mini">…</span>' : '') + '</div>';
      }
      card.innerHTML = html;
      card.addEventListener('click', () => { if (editingNow()) return; diaryOpen(day); });
      list.appendChild(card);
    });
    list.insertAdjacentHTML('afterbegin', '');
  }

  // 书写页：填当天日记 + 当天待办
  function renderWrite() {
    const day = diaryOpenDay; if (!day) return;
    const en = diaryAll()[day] || null;
    const dateEl = document.getElementById('dw-date');
    if (dateEl) dateEl.textContent = fmtDayLabel(day) + (day === todayStr() ? ' · 今天' : '');
    // 心情选择
    const moods = document.getElementById('dw-moods');
    if (moods) {
      const cur = (en && en.mood) || '';
      moods.innerHTML = '';
      DIARY_MOODS.forEach(m => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'dw-mood' + (cur === m.e ? ' on' : ''); b.textContent = m.e; b.title = m.n;
        b.addEventListener('click', () => {
          const all = diaryAll(); const nowMood = (all[day] && all[day].mood) || '';
          const next = nowMood === m.e ? '' : m.e;
          diarySet(day, { mood: next });
          vibrate(5);
          renderWrite();
        });
        moods.appendChild(b);
      });
    }
    // 正文：只有内容不同才写回（避免打字中被覆盖）；自动长高
    const ta = document.getElementById('memo-inp');
    if (ta) {
      const curText = (en && en.text) || '';
      if (ta.value !== diaryDraft && document.activeElement !== ta) ta.value = curText;
      if (ta.value !== curText && !diaryDraft) ta.value = curText;
      autoGrow(ta);
    }
    // 当天待办
    const box = document.getElementById('dw-todo-list');
    if (box) { box.innerHTML = ''; const todos = memoItems().filter(it => todoDayOf(it) === day); renderTodoRows(box, todos, day); }
    const cnt = document.getElementById('dw-todo-count');
    if (cnt) {
      const todos = memoItems().filter(it => todoDayOf(it) === day);
      cnt.textContent = todos.length ? ('已完成 ' + todos.filter(x => x.done).length + '/' + todos.length) : '';
    }
    const delBtn = document.getElementById('dw-del');
    if (delBtn) delBtn.style.display = (diaryAll()[day] ? '' : 'none');
  }
  function autoGrow(ta) {
    try { ta.style.height = 'auto'; ta.style.height = Math.max(210, ta.scrollHeight) + 'px'; } catch (e) {}
    // 安卓输入框会被 mobile-adapt 换成 contenteditable 的 .ce-box（原 textarea 留作 1px 幽灵），
    // 真正看得见的是它 → 横线书写区的最小高度也要给到它，不然只有两行高
    try { const box = document.querySelector('#diary-write .ce-box[data-for="memo-inp"]'); if (box) box.style.minHeight = '210px'; } catch (e) {}
  }
  // 2026-12-30（改）：一张便利贴 = 一张清单纸（素材 note-010/007 正方形便签），里面列多件待办；
  // 一页放 5 条，多了自动续到下一张便利贴。点某一行弹菜单（改字/截止/提醒/置顶/发送/删除），
  // 勾圆圈留在行上直接点。置顶项排前面（不再画图钉 emoji）。
  const SHEET_MAX = 5;
  function renderTodoRows(box, items, day) {
    const rank = (it) => (it.pin ? 8 : 0) + ((memoUrgent(it) && !it.done) ? 4 : 0) + (it.done ? 0 : 2);
    const rows = items.slice().sort((a, b) => rank(b) - rank(a));
    if (!rows.length) {
      const sh = document.createElement('div'); sh.className = 'dw-sheet dw-sheet-empty';
      sh.textContent = '还没有待办，在下面写一件贴上来吧';
      box.appendChild(sh);
      return;
    }
    for (let start = 0; start < rows.length; start += SHEET_MAX) {
      const chunk = rows.slice(start, start + SHEET_MAX);
      const sheet = document.createElement('div');
      sheet.className = 'dw-sheet' + ((start / SHEET_MAX) % 2 ? ' alt' : '');
      chunk.forEach(it => {
        const row = document.createElement('div');
        row.className = 'dw-sheet-row' + (it.done ? ' done' : '') + (memoUrgent(it) ? ' urgent' : '');
        const chk = document.createElement('span');
        chk.className = 'dw-note-chk';
        chk.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
        chk.addEventListener('click', (e) => {
          e.stopPropagation();
          if (editingNow()) return;
          const a = memoItems(); const cur = a.find(x => x.id === it.id); if (!cur) return;
          cur.done = !cur.done; memoSave(a);
          if (cur.done) vibrate(8);
          memoRender();
          if (cur.done) {
            const arr = memoItems();
            if (arr.length && arr.every(x => x.done)) { vibrate([60, 40, 60]); memoShowMsg(memoPick(DEF_MEMO_ALLDONE)); }
            else if (Math.random() < 0.35) memoShowMsg(memoPick(DEF_MEMO_DONE));
            if (memoSendOn() && window.chatAddIn) { try { window.chatAddIn('✓ 完成啦：「' + cur.t + '」'); } catch (e) {} }
          }
        });
        const tx = document.createElement('div'); tx.className = 'dw-sheet-tx';
        const urg = memoUrgent(it);
        tx.textContent = it.t || '';
        if (it.due && !it.done) {
          const due = document.createElement('span'); due.className = 'dw-sheet-due' + (urg ? ' ' + urg : '');
          due.textContent = urg === 'overdue' ? ('过期 ' + memoOverdueDays(it.due) + ' 天') : (urg === 'today' ? '今天截止' : (it.due.slice(5) + ' 截止'));
          tx.appendChild(due);
        }
        row.appendChild(chk); row.appendChild(tx);
        row.addEventListener('click', () => { if (editingNow()) return; openNoteMenu(it); });
        sheet.appendChild(row);
      });
      box.appendChild(sheet);
    }
  }
  // 便利贴菜单：一次只问「要对这张便签做什么」，选完再进对应的小设置
  function openNoteMenu(it) {
    if (!window.openModal) return;
    const r = memoRemindOf(it);
    const remTxt = [r.chat ? '聊天' : '', r.sysDue ? '到点弹窗' : '', r.contact ? '联系人' : ''].filter(Boolean).join('+') || '无';
    window.openModal('这张便利贴', '', (v) => {
      if (!v) return;
      if (v === 'edit') {
        window.openModal('改一下文字', it.t || '', (val) => {
          const nv = (val || '').trim(); if (!nv) return;
          const a = memoItems(); const cur = a.find(x => x.id === it.id); if (!cur) return;
          cur.t = nv.slice(0, 500); cur.ts = Date.now(); memoSave(a); memoRender();
        }, { textarea: true });
      } else if (v === 'due') {
        const d = new Date();
        const fmt = (off) => { const x = new Date(d.getTime() + off * 86400000); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
        const satOff = ((6 - d.getDay()) + 7) % 7 || 7;
        window.openModal('设置截止日期', '', (dv) => {
          if (dv === null || dv === undefined) return;
          const a = memoItems(); const cur = a.find(x => x.id === it.id); if (!cur) return;
          cur.due = dv === 'clear' ? null : dv; memoSave(a); memoRender();
          toast(dv === 'clear' ? '已清除截止' : '已设置截止');
        }, {
          noInput: true,
          staticText: '「' + memoClip(it.t, 14) + '」' + (it.due ? '当前截止：' + it.due : '未设置截止'),
          pills: [
            { label: '今天', value: fmt(0) }, { label: '明天', value: fmt(1) },
            { label: '后天', value: fmt(2) }, { label: '周末', value: fmt(satOff) },
            { label: '清除', value: 'clear' }
          ]
        });
      } else if (v === 'remind') {
        memoEditRemind(it);
      } else if (v === 'pin') {
        const a = memoItems(); const cur = a.find(x => x.id === it.id); if (!cur) return;
        cur.pin = !cur.pin; memoSave(a); vibrate(6); memoRender();
      } else if (v === 'share') {
        if (!window.chatAddIn) { toast('聊天未就绪'); return; }
        const dueTxt = it.due ? '（' + it.due + ' 截止）' : '';
        try { window.chatAddIn('备忘 · ' + (it.t || '') + dueTxt); toast('已发送'); } catch (e) {}
      } else if (v === 'del') {
        window.openModal('删除这张便利贴？', '', () => {
          memoSave(memoItems().filter(x => x.id !== it.id)); memoRender(); toast('已删除');
        }, { noInput: true, staticText: '「' + memoClip(it.t, 18) + '」删除后无法恢复。' });
      }
    }, {
      noInput: true,
      staticText: '「' + memoClip(it.t, 18) + '」  提醒：' + remTxt,
      pillSubmit: true,
      pills: [
        { label: '改文字', value: 'edit' },
        { label: it.due ? ('截止 ' + it.due.slice(5)) : '设截止', value: 'due' },
        { label: '提醒方式', value: 'remind' },
        { label: it.pin ? '取消置顶' : '置顶', value: 'pin' },
        { label: '发给TA', value: 'share' },
        { label: '删除', value: 'del' }
      ]
    });
  }
  // ===== 2026-12-30（期3）：TA 的备忘录 =====
  // 数据：当前联系人的 activeStore → memo-ta-notes = [{id, day, text, ts}]；memo-ta-roll = 当天最后一次掷签的日期。
  // 内容池：字卡库「男朋友备忘录」（系统内置 70 条 + 用户「我的添加」）经 getLibPool('taNote',...) 取（含逐张开关过滤）。
  // 每天按概率（default-cards.js dcfGet('taNote')，默认 60%）写 1 条；当天只掷一次签。
  let diaryTab = 'mine';
  const TA_NOTE_FALLBACK = ['她说过的小事，我都记着。', '今天也想对她好一点。'];
  function taNoteStore() { try { return window.activeStore && window.activeStore(); } catch (e) { return null; } }
  function taPartnerName() { const st = taNoteStore(); return (st && st.get('lbl-partner')) || (window.chatPartnerName ? window.chatPartnerName() : '') || 'TA'; }
  function taNotesLoad() {
    const st = taNoteStore(); if (!st) return [];
    try { const a = JSON.parse(st.get('memo-ta-notes') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function taNotesSave(a) { const st = taNoteStore(); if (st) try { st.set('memo-ta-notes', JSON.stringify(a)); } catch (e) {} }
  function taNotePool() {
    let pool = [];
    try { if (window.getLibPool) pool = window.getLibPool('taNote', '男朋友备忘录', TA_NOTE_FALLBACK) || []; } catch (e) {}
    pool = (pool || []).filter(x => x && String(x).trim());
    return pool.length ? pool : TA_NOTE_FALLBACK;
  }
  function taNoteWrite(day) {
    const pool = taNotePool();
    const notes = taNotesLoad();
    const used = {};
    notes.slice(0, 30).forEach(n => { if (n && n.text) used[n.text] = 1; });
    let cand = pool.filter(x => !used[x]);
    if (!cand.length) cand = pool;
    const text = cand[Math.floor(Math.random() * cand.length)];
    const entry = { id: 'tn_' + Date.now() + '_' + Math.floor(Math.random() * 1000), day: day, text: text, ts: Date.now() };
    notes.unshift(entry);
    taNotesSave(notes);
    return entry;
  }
  function taNoteTick() {
    try {
      const st = taNoteStore(); if (!st) return;
      const day = todayStr();
      if (st.get('memo-ta-roll') === day) return;      // 一天只掷一次签
      const notes = taNotesLoad();
      if (notes.some(n => n && n.day === day)) { st.set('memo-ta-roll', day); return; }
      st.set('memo-ta-roll', day);
      const p = window.dcfGet ? Number(window.dcfGet('taNote')) : 60;
      const pct = isNaN(p) ? 60 : p;
      // 总开关（dcf-enabled）关掉时 dcfGet 返回 0，自然不写
      if (Math.random() * 100 >= pct) return;
      taNoteWrite(day);
      if (diaryTab === 'ta' && !memoPage.hidden) renderTaNotes();
    } catch (e) {}
  }
  function fmtTaDay(day) {
    try { const d = new Date(day + 'T00:00:00'); return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEK_CN[d.getDay()]; } catch (e) { return day; }
  }
  function renderTaNotes() {
    const box = document.getElementById('ta-note-list');
    const empty = document.getElementById('ta-note-empty');
    const hint = document.getElementById('ta-note-hint');
    if (!box) return;
    const nm = taPartnerName();
    if (hint) hint.textContent = nm + ' 每天会从自己的备忘录里抽一条写在这（想加素材：字卡库 → 男朋友备忘录）';
    const notes = taNotesLoad().slice().sort((a, b) => (b.day || '').localeCompare(a.day || '') || (b.ts || 0) - (a.ts || 0));
    box.innerHTML = '';
    if (empty) empty.hidden = notes.length > 0;
    notes.forEach(n => {
      const card = document.createElement('div');
      card.className = 'ta-note-card';
      const d = document.createElement('div'); d.className = 'ta-note-date'; d.textContent = fmtTaDay(n.day || todayStr());
      const t = document.createElement('div'); t.className = 'ta-note-tx'; t.textContent = '「' + (n.text || '') + '」';
      card.appendChild(d); card.appendChild(t);
      card.addEventListener('click', () => {
        if (!window.openModal) return;
        window.openModal(fmtTaDay(n.day || todayStr()) + ' · ' + nm + ' 的备忘录', '', (v) => {
          if (v !== 'del') return;
          taNotesSave(taNotesLoad().filter(x => x.id !== n.id));
          renderTaNotes();
          toast('已删掉这条');
        }, { noInput: true, staticText: n.text || '', pills: [{ label: '删除这条', value: 'del' }], pillSubmit: true });
      });
      box.appendChild(card);
    });
  }
  function switchDiaryTab(tab) {
    if (tab !== 'mine' && tab !== 'ta') tab = 'mine';
    if (diaryOpenDay) diaryClose(); // 书写中先收起来
    diaryTab = tab;
    const tm = document.getElementById('diary-tab-mine'), tt = document.getElementById('diary-tab-ta');
    if (tm) tm.classList.toggle('sel', tab === 'mine');
    if (tt) tt.classList.toggle('sel', tab === 'ta');
    const body = document.getElementById('diary-body'); if (body) body.hidden = tab !== 'mine';
    const fab = document.getElementById('diary-fab'); if (fab) fab.hidden = tab !== 'mine';
    const ta = document.getElementById('diary-ta'); if (ta) ta.hidden = tab !== 'ta';
    if (tab === 'ta') { taNoteTick(); renderTaNotes(); } else renderDiaryList();
  }
  function refreshTaTabLabel() { const b = document.getElementById('diary-tab-ta'); if (b) b.textContent = taPartnerName() + ' 的备忘录'; }

  // 统一切换入口：列表 / 书写，哪个开着刷哪个（提醒引擎改数据后也会调这里）
  function memoRender() {
    if (diaryOpenDay) renderWrite(); else renderDiaryList();
  }
  function diaryOpen(day) {
    diaryOpenDay = day;
    diaryDraft = (diaryAll()[day] && diaryAll()[day].text) || '';
    const w = document.getElementById('diary-write'); if (w) w.hidden = false;
    const ta = document.getElementById('memo-inp'); if (ta) ta.value = diaryDraft;
    renderWrite();
    try { const sc = document.getElementById('dw-scroll'); if (sc) sc.scrollTop = 0; } catch (e) {}
  }
  function diaryClose() {
    // 收起前把没落盘的字补存一次
    if (diaryOpenDay) {
      const ta = document.getElementById('memo-inp');
      const v = ta ? ta.value : diaryDraft;
      const en = diaryAll()[diaryOpenDay] || {};
      if (String(v || '') !== String(en.text || '')) diarySet(diaryOpenDay, { text: v || '' });
    }
    diaryOpenDay = ''; diaryDraft = '';
    const w = document.getElementById('diary-write'); if (w) w.hidden = true;
    renderDiaryList();
  }
  // 正文输入：即时更新草稿 + 防抖落盘（不丢字）
  let diarySaveTimer = 0;
  function bindDiaryTextarea() {
    const ta = document.getElementById('memo-inp');
    if (!ta) return;
    const onInput = () => {
      if (!diaryOpenDay) return;
      diaryDraft = ta.value;
      autoGrow(ta);
      clearTimeout(diarySaveTimer);
      diarySaveTimer = setTimeout(() => {
        if (!diaryOpenDay) return;
        const en = diaryAll()[diaryOpenDay] || {};
        if (String(diaryDraft || '') !== String(en.text || '')) diarySet(diaryOpenDay, { text: diaryDraft || '' });
      }, 350);
    };
    ta.addEventListener('input', onInput);
    // 失焦立即存（安卓键盘收起不给 input 的情况）
    ta.addEventListener('blur', () => { clearTimeout(diarySaveTimer); if (diaryOpenDay && String(diaryDraft || '') !== String((diaryAll()[diaryOpenDay] || {}).text || '')) diarySet(diaryOpenDay, { text: diaryDraft || '' }); });
  }

  // v3.15.x：桌面第三页「备忘录」状态横幅已按用户要求删除（第三页改由
  // 今日备忘/今天的心情 两张整宽卡补齐三档节奏，与第一/二页对齐）；
  // 备忘录入口保留第三页图标 + 聊天更多功能。

  // 往当前书写页（或今天）加一条待办
  function todoAddFromInput() {
    if (editingNow()) return;
    const inp = document.getElementById('dw-todo-inp'); if (!inp) return;
    const v = (inp.value || '').trim(); if (!v) { toast('先写点内容吧'); return; }
    const day = diaryOpenDay || todayStr();
    const a = memoItems();
    a.unshift({ id: Date.now() + '-' + Math.floor(Math.random() * 1000), t: v.slice(0, 500), done: false, pin: false, due: null, ts: Date.now(), day: day, remind: { chat: memoAddRemindState.chat, sysDue: memoAddRemindState.sysDue, contact: memoAddRemindState.contact } });
    memoSave(a); inp.value = ''; memoRender();
    // FIX 2026-09-07 #237 添加备忘触发聊天提问：TA 侧即时回应+追问（带「备忘」来源 chip，
    // chatAddIn 自带未读数+桌面横幅/后台通知联动，不在聊天页也能被提醒；完成/分享通道不变）
    if (window.chatAddIn) { try { window.chatAddIn(memoPick(DEF_MEMO_ASK).replace('{m}', memoClip(v, 16)), { tag: '备忘' }); } catch (e) {} }
    if (Math.random() < 0.25) memoShowMsg(memoPick(DEF_MEMO_ADD));
  }
  // ---- TA 互动：催办（临期/积压）+ 偶尔帮你完成一件 ----
  function memoGreet() {
    const a = memoItems();
    const undone = a.filter(x => !x.done);
    if (!a.length && !Object.keys(diaryAll()).length) { memoShowMsg('把想做的事记下来，我帮你记着'); return; }
    // TA 帮完成：待办 ≥2 时 12% 概率帮你勾掉最旧的一条
    if (undone.length >= 2 && Math.random() < 0.12) {
      const target = undone.slice().sort((x, y) => (x.ts || 0) - (y.ts || 0))[0];
      target.done = true; memoSave(a); vibrate([40, 30, 40]); memoRender();
      memoShowMsg('帮你把「' + memoClip(target.t, 12) + '」打勾啦，剩下的加油');
      if (memoSendOn() && window.chatAddIn) { try { window.chatAddIn('✓ TA 帮你完成：「' + target.t + '」'); } catch (e) {} }
      return;
    }
    // 催办：有临期/过期未完成 → 45% 提醒
    const urgent = undone.filter(x => memoUrgent(x));
    if (urgent.length && Math.random() < 0.45) {
      const u = urgent[0];
      memoShowMsg(memoUrgent(u) === 'overdue'
        ? '「' + memoClip(u.t, 12) + '」已经过期了哦，今天补上吧'
        : '「' + memoClip(u.t, 12) + '」今天到期，别忘了');
      return;
    }
    // 积压：超过 2 天未完成的 → 30% 轻轻提一句
    const stale = undone.filter(x => Date.now() - (x.ts || 0) > 2 * 86400000);
    if (stale.length && Math.random() < 0.3) { memoShowMsg('有 ' + stale.length + ' 件事放了很久啦，先挑一件做掉？'); return; }
    if (undone.length) { if (Math.random() < 0.5) memoShowMsg('还有 ' + undone.length + ' 件没做完呢，慢慢来'); }
    else memoShowMsg(memoPick(DEF_MEMO_ALLDONE));
  }

  if (memoApp) memoApp.addEventListener('click', () => { if (editingNow()) return; openPage(memoPage); diaryOpenDay = ''; const w = document.getElementById('diary-write'); if (w) w.hidden = true; diaryApplyFont(); refreshTaTabLabel(); switchDiaryTab('mine'); memoGreet(); try { taNoteTick(); } catch (e) {} setTimeout(memoSysDueCheck, 400); });
  diaryApplyFont();
  document.getElementById('memo-back').addEventListener('click', () => {
    if (diaryOpenDay) { diaryClose(); return; } // 书写中先收起回列表，再按返回才离开
    backHome(memoPage);
  });
  // 写今天 / 空态写第一页
  ['diary-fab', 'memo-empty-add'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', () => { if (editingNow()) return; diaryOpen(todayStr()); });
  });
  document.getElementById('diary-tab-mine').addEventListener('click', () => { if (editingNow()) return; switchDiaryTab('mine'); });
  document.getElementById('diary-tab-ta').addEventListener('click', () => { if (editingNow()) return; switchDiaryTab('ta'); });
  document.getElementById('dw-close').addEventListener('click', () => { if (editingNow()) return; diaryClose(); });
  // 「⋯」更多设置（新便利贴提醒 chips + 发聊天/提醒开关/概率/清已完成/删这页 都在里面）
  document.getElementById('dw-more').addEventListener('click', () => {
    const p = document.getElementById('dw-more-panel'); if (!p) return;
    p.hidden = !p.hidden;
    document.getElementById('dw-more').classList.toggle('on', !p.hidden);
  });
  // 字体菜单：四款点一下套用（菜单里每行用对应字体预览一句话）
  function renderFontMenu() {
    const m = document.getElementById('dw-font-menu'); if (!m) return;
    const cur = diaryFontId();
    m.innerHTML = '';
    DIARY_FONTS.forEach(f => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'df-opt' + (f.id === cur ? ' on' : '');
      b.style.fontFamily = f.fam;
      b.innerHTML = '<span class="df-lab">' + f.label + '</span><span class="df-prev">今天也想好好记一笔～</span>';
      b.title = f.tip;
      b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const st = gStore(); if (st) try { st.set('diary-font', f.id); } catch (e) {}
        diaryApplyFont(); renderFontMenu();
        m.hidden = true;
        document.getElementById('dw-font').classList.remove('on');
        toast('日记本字体：' + f.label);
      });
      m.appendChild(b);
    });
  }
  const dwFontBtn = document.getElementById('dw-font');
  if (dwFontBtn) dwFontBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const m = document.getElementById('dw-font-menu'); if (!m) return;
    renderFontMenu();
    m.hidden = !m.hidden;
    dwFontBtn.classList.toggle('on', !m.hidden);
  });
  try { document.getElementById('dw-scroll').addEventListener('click', (e) => {
    const m = document.getElementById('dw-font-menu');
    if (m && !m.hidden && !e.target.closest('#dw-font-menu') && !e.target.closest('#dw-font')) { m.hidden = true; dwFontBtn && dwFontBtn.classList.remove('on'); }
  }); } catch (e) {}

  document.getElementById('dw-del').addEventListener('click', () => {
    if (editingNow()) return;
    const day = diaryOpenDay; if (!day) return;
    if (!window.openModal) { diarySet(day, { mood: '', text: '' }); renderWrite(); return; }
    window.openModal('删掉 ' + fmtDayLabel(day) + ' 这一页？', '', () => {
      const all = diaryAll(); delete all[day]; diarySave(all); moodMirror(day, '', '');
      toast('已删掉这页'); diaryClose();
    }, { noInput: true, staticText: '这一页的心情和正文会清空（这天的待办还在）。' });
  });
  document.getElementById('dw-todo-btn').addEventListener('click', todoAddFromInput);
  try { document.getElementById('dw-todo-inp').addEventListener('keydown', (e) => { if (e && (e.key === 'Enter' || e.keyCode === 13)) { e.preventDefault(); todoAddFromInput(); } }); } catch (e) {}
  bindDiaryTextarea();
  document.getElementById('memo-cleardone').addEventListener('click', () => {
    if (editingNow()) return;
    const day = diaryOpenDay;
    const scope = day ? memoItems().filter(x => todoDayOf(x) === day) : memoItems();
    const n = scope.filter(x => x.done).length;
    if (!n) { toast('没有已完成的'); return; }
    if (!window.openModal) { memoSave(memoItems().filter(x => !(x.done && (!day || todoDayOf(x) === day)))); memoRender(); return; }
    window.openModal('清掉已完成的？', '', () => { memoSave(memoItems().filter(x => !(x.done && (!day || todoDayOf(x) === day)))); memoRender(); toast('已清理 ' + n + ' 条'); }, { noInput: true, staticText: '将清除 ' + n + ' 条已完成待办，无法恢复。' });
  });
  const memoSendBtn = document.getElementById('memo-send');
  if (memoSendBtn) {
    memoSendBtn.textContent = '完成发到聊天：' + (memoSendOn() ? '开' : '关');
    memoSendBtn.addEventListener('click', () => {
      const s = gStore(); const on = !memoSendOn();
      if (s) try { s.set('memo-app-send', on ? '1' : '0'); } catch (e) {}
      memoSendBtn.textContent = '完成发到聊天：' + (on ? '开' : '关');
    });
  }
  // ---- #238 备忘提醒（概率催办进聊天）：UI + 引擎 ----
  const memoRemindBtn = document.getElementById('memo-remind');
  const memoRemindProbBtn = document.getElementById('memo-remind-prob');
  function memoRenderRemind() {
    const c = memoRemindCfg();
    if (memoRemindBtn) memoRemindBtn.textContent = '备忘提醒：' + (c.en ? '开' : '关');
    if (memoRemindProbBtn) memoRemindProbBtn.textContent = '提醒概率 ' + c.prob + '%';
  }
  function memoRemindFire() {
    // v3.42.x #422：备忘提醒在自带「备忘提醒」开关/概率之上，追加「其他互动功能字卡」里的
    //   备忘提醒概率门控（dcf-memo，默认 100%＝保持原节奏，0%＝完全不催备忘；随联系人桌面隔离）。
    try { if (Math.random() * 100 >= (window.dcfGet ? window.dcfGet('memo') : 100)) return; } catch (e) {}
    const undone = memoItems().filter(x => !x.done);
    // 只催勾了「聊天概率」或「联系人弹窗」的备忘（老备忘无 remind 视为 chat:1 兼容，行为不回归）
    const cand = undone.filter(x => { const r = memoRemindOf(x); return r.chat || r.contact; });
    if (!cand.length) return;
    const over = cand.filter(x => memoUrgent(x) === 'overdue');
    const due = cand.filter(x => memoUrgent(x) === 'today');
    const stale = cand.filter(x => !memoUrgent(x) && Date.now() - (x.ts || 0) > 2 * 86400000);
    const pool = over.length ? over : (due.length ? due : (stale.length ? stale : cand));
    const it = pool[Math.floor(Math.random() * pool.length)];
    const bank = over.length ? DEF_MEMO_REMIND_OVER : (due.length ? DEF_MEMO_REMIND_DUE : DEF_MEMO_REMIND);
    const text = memoPick(bank).replace('{m}', memoClip(it.t || '', 16)).replace('{n}', String(memoOverdueDays(it.due || memoDayStr(new Date()))));
    // 呈现：只勾 chat→聊天流 chatAddIn；只勾 contact→联系人弹窗；都勾→随机选一种
    const fr = memoRemindOf(it);
    const useContact = fr.contact && (!fr.chat || Math.random() < 0.5);
    if (useContact) memoContactPopup(text);
    else if (window.chatAddIn) { try { window.chatAddIn(text, { tag: '备忘提醒' }); } catch (e) {} }
    vibrate([80, 60, 80]);
    memoRemindSetCfg({ last: Date.now(), done: '' }); // 发出即记录时刻，至少隔 2 天再提醒（#238 用户反馈不用太频繁）
  }
  // ---- 联系人弹窗（区别于 openModal 系统通知样式：居中 + 联系人头像 + 昵称 + 聊天气泡） ----
  function memoContactPopup(text) {
    let old = document.getElementById('memo-contact-mask'); if (old) old.remove();
    const mask = document.createElement('div'); mask.id = 'memo-contact-mask'; mask.className = 'memo-contact-mask';
    const card = document.createElement('div'); card.className = 'memo-contact-card';
    let s = null; try { s = window.activeStore && window.activeStore(); } catch (e) {}
    const name = (s && s.get('lbl-partner')) || (window.taFit ? window.taFit('TA') : 'TA');
    const av = (s && s.get('avatar-partner')) || '';
    const head = document.createElement('div'); head.className = 'mc-head';
    const avEl = document.createElement('div'); avEl.className = 'mc-av' + (av ? '' : ' ph');
    if (av) { avEl.style.backgroundImage = 'url("' + av + '")'; } else avEl.textContent = (name || 'T').slice(0, 1);
    const nm = document.createElement('div'); nm.className = 'mc-name'; nm.textContent = name;
    head.appendChild(avEl); head.appendChild(nm);
    const bubble = document.createElement('div'); bubble.className = 'mc-bubble'; bubble.textContent = text;
    const close = document.createElement('button'); close.className = 'mc-close'; close.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    card.appendChild(close); card.appendChild(head); card.appendChild(bubble);
    mask.appendChild(card); document.body.appendChild(mask);
    try { document.body.classList.add('scroll-lock'); } catch (e) {}
    let timer = 0;
    const dismiss = () => { clearTimeout(timer); mask.remove(); try { document.body.classList.remove('scroll-lock'); } catch (e) {} };
    close.addEventListener('click', dismiss);
    mask.addEventListener('click', (e) => { if (e.target === mask) dismiss(); });
    timer = setTimeout(dismiss, 8000);
  }
  // ---- 到点必定触发系统弹窗（sysDue）：到截止当天、未完成、勾了 sysDue、今天未弹过 → openModal 必弹一次 ----
  function memoSysDueCheck() {
    try {
      if (!window.openModal) return;
      const c = memoRemindCfg();
      if (!c.en) return; // 受全局「备忘提醒」总开关控制（关了全不弹）
      const today = memoDayStr(new Date());
      const a = memoItems();
      const hits = a.filter(x => x && !x.done && x.due === today && memoRemindOf(x).sysDue && x.sysDueShown !== today);
      if (!hits.length) return;
      hits.sort((x, y) => (x.ts || 0) - (y.ts || 0)); // 最早记录的先弹
      const it = hits[0];
      it.sysDueShown = today; memoSave(a);
      window.openModal('备忘到点提醒', '', () => {}, { noInput: true, staticText: '「' + memoClip(it.t, 40) + '」今天截止，别忘了做哦' });
      vibrate([60, 40, 60]);
    } catch (e) {}
  }
  // ---- 行内提醒标志点击：弹设置改该条提醒方式（pills 点一项切换其开关） ----
  function memoEditRemind(it) {
    if (editingNow()) return;
    if (!window.openModal) return;
    const r = memoRemindOf(it);
    const labels = { chat: '聊天概率提醒', sysDue: '到点弹窗提醒', contact: '联系人弹窗提醒' };
    const pills = ['chat', 'sysDue', 'contact'].map(k => ({ label: labels[k] + (r[k] ? ' · 开' : ' · 关'), value: k }));
    window.openModal('提醒方式', '', (v) => {
      if (!v) return;
      const a = memoItems(); const cur = a.find(x => x.id === it.id); if (!cur) return;
      const rr = memoRemindOf(cur); rr[v] = rr[v] ? 0 : 1; cur.remind = rr; memoSave(a); memoRender();
      toast(rr[v] ? '已开启' : '已关闭');
    }, { noInput: true, staticText: '「' + memoClip(it.t, 18) + '」  点一项切换开关', pills: pills, pillSubmit: true });
  }
  function memoRemindTick() {
    try {
      const c = memoRemindCfg();
      if (!c.en || c.prob <= 0) return;
      const h = new Date().getHours(); if (h >= 23 || h < 6) return; // 深夜静默，同吃饭提醒
      if (Date.now() - c.last < 2 * 86400000) return; // 至少隔 2 天，不用太频繁（#238 用户反馈）
      if (Math.random() * 100 >= c.prob) return;
      memoRemindFire();
    } catch (e) {}
  }
  memoRenderRemind();
  if (memoRemindBtn) memoRemindBtn.addEventListener('click', () => {
    if (editingNow()) return;
    const on = !memoRemindCfg().en;
    memoRemindSetCfg({ en: on ? 1 : 0 }); memoRenderRemind();
    toast(on ? '已开启：TA 会偶尔在聊天里提醒你的备忘' : '已关闭：TA 不再提醒备忘');
  });
  if (memoRemindProbBtn) memoRemindProbBtn.addEventListener('click', () => {
    if (editingNow()) return;
    if (!window.openModal) return;
    window.openModal('提醒触发概率（%）', String(memoRemindCfg().prob), (v) => {
      if (v === null || v === '') return;
      const n = parseInt(v, 10);
      if (isNaN(n) || n < 0 || n > 100) { toast('请输入 0-100 的整数'); return; }
      memoRemindSetCfg({ prob: n }); memoRenderRemind();
      toast(n <= 0 ? '已设置：基本不会触发' : '已设置：每 4 分钟掷一次，命中后至少隔 2 天再提醒');
    });
  });
  // ---- 新增备忘提醒勾选 chip（输入框下方常驻三个，勾选状态带入新备忘） ----
  // 默认 chat 开（保持现有体验）、sysDue/contact 关（新功能按需）；状态跨多次添加保留
  const memoAddRemindState = { chat: 1, sysDue: 0, contact: 0 };
  const chipsEl = document.getElementById('memo-remind-chips');
  function memoRenderChips() {
    if (!chipsEl) return;
    Array.prototype.forEach.call(chipsEl.querySelectorAll('.memo-rc'), el => {
      el.classList.toggle('on', !!memoAddRemindState[el.getAttribute('data-r')]);
    });
  }
  if (chipsEl) {
    chipsEl.addEventListener('click', (e) => {
      const el = e.target.closest('.memo-rc'); if (!el) return;
      if (editingNow()) return;
      const k = el.getAttribute('data-r');
      memoAddRemindState[k] = memoAddRemindState[k] ? 0 : 1;
      memoRenderChips(); vibrate(5);
    });
    memoRenderChips();
  }
  window.memoRemindTickNow = memoRemindTick; // 手动/回归验证触发口（同 triggerTaInviteNow 惯例）
  setTimeout(memoRemindTick, 60000);
  setInterval(memoRemindTick, 240000); // 每 4 分钟一掷（同吃饭提醒），命中且当天未提醒过才发
  setTimeout(taNoteTick, 8000);
  setInterval(taNoteTick, 600000); // TA 备忘录：每 10 分钟查一次当天要不要写（一天只掷一次签）
  setInterval(memoSysDueCheck, 300000); // 到点弹窗每 5 分钟检查（必定触发，打开应用/回前台亦检查）
  document.addEventListener('mochi-fg-resume', function () { setTimeout(memoRemindTick, 2000 + Math.floor(Math.random() * 4000)); setTimeout(memoSysDueCheck, 1500); }); // 回前台补触发（同 ta-ask 通道）
  // 2026-12-30：给日历用——直接打开日记本并翻到某一天
  window.memoOpenDiary = function (day) { try { openPage(memoPage); diaryOpenDay = ''; const w = document.getElementById('diary-write'); if (w) w.hidden = true; diaryApplyFont(); refreshTaTabLabel(); switchDiaryTab('mine'); diaryOpen(day || todayStr()); } catch (e) {} };
  // 2026-12-30：给日历用——直接打开日记本的「TA 的备忘录」页签
  window.memoOpenTaNotes = function () { try { openPage(memoPage); diaryOpenDay = ''; const w = document.getElementById('diary-write'); if (w) w.hidden = true; refreshTaTabLabel(); switchDiaryTab('ta'); } catch (e) {} };
  document.addEventListener('contact-switched', () => { diaryMigrateMood(); refreshTaTabLabel(); if (!memoPage.hidden) { if (diaryTab === 'ta') { taNoteTick(); renderTaNotes(); } else memoRender(); } });
})();
