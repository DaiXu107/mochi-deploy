// ===== 吧台（Bar）：原料调制 → 摇晃 → TA 挑冰度（延迟）→ 送出/自饮 → 聊天 =====
// 与花园同级、独立全屏页 #page-bar（页面容器由本文件创建，入口为桌面静态图标 .app[data-app="bar"]）。
// 存储：
//   · 全局 xyStore('xy-home-v2')：bar-ingredients / bar-presets-version / bar-skip-shake /
//     bar-named-recent / bar-my-likes（我喜欢的原料与饮品）
//   · 按联系人 activeStore()：bar-log（调制记录）/ bar-ta-likes（TA 的偏好）
// 联动：经期窗口（window.periodColdWindow）→ 少喝冰建议 + 冷饮概率压到 15%；
//       季节（与花园同口径）+ 今日心情（仅在用户传过心情时生效）→ 常规冷饮概率。
// 一律走 xyStore / activeStore，不裸调 localStorage。
(function () {
  'use strict';
  var G = window.xyStore('xy-home-v2');
  if (!G) return;

  var K_ING = 'bar-ingredients', K_VER = 'bar-presets-version', K_SKIP = 'bar-skip-shake';
  var K_RECENT = 'bar-named-recent', K_LOG = 'bar-log';
  var K_MY_LIKES = 'bar-my-likes', K_TA_LIKES = 'bar-ta-likes';
  var K_MY_DRINK_FAVS = 'bar-my-drink-favs';
  var K_ADVICE = 'period-cold-advice-last', K_TAGIFT = 'bar-ta-gift-last';
  var MAX_SLOT = 4;
  var ICE_OPTIONS = ['去冰', '少冰', '正常冰', '多冰', '冰沙', '温热', '常温'];
  var COLD_ICE = { '去冰': 1, '少冰': 1, '正常冰': 1, '多冰': 1, '冰沙': 1 };
  // 甜度分级（仿冰度）：全糖 / 少糖 / 半糖 / 微糖 / 无糖
  var SWEET_OPTIONS = ['全糖', '少糖', '半糖', '多糖', '无糖'];

  function toast(t) { try { if (window.toast) window.toast(t); } catch (e) {} }

  // ---- 按联系人 store ----
  function activeS() { try { return window.activeStore(); } catch (e) { return null; } }
  function partnerName() {
    try { var s = activeS(); var v = s && s.get('lbl-partner'); return (v && String(v).trim()) || 'TA'; }
    catch (e) { return 'TA'; }
  }
  function readLog() {
    try { var s = activeS(); if (!s) return []; var v = JSON.parse(s.get(K_LOG) || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function writeLog(list) { try { var s = activeS(); if (s) s.set(K_LOG, JSON.stringify(list)); } catch (e) {} }
  // ================= 饮品账本（按联系人）=================
  // 仿心意柜：卡片的【领取态 / 追加回复】只能存外部账本——聊天大包表达不出「改已有记录」的
  // 增量（写回聊天记录会被基线合并盖回去），故卡片只带 drinkBoxId 指针。
  var K_BOX = 'bar-drink-box';
  function boxRead() {
    try { var s = activeS(); if (!s) return []; var v = JSON.parse(s.get(K_BOX) || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function boxWrite(list) { try { var s = activeS(); if (s) s.set(K_BOX, JSON.stringify((list || []).slice(0, 300))); } catch (e) {} }
  function boxAdd(entry) { var l = boxRead(); l.unshift(entry); boxWrite(l); return entry.id; }
  window.drinkBoxMeta = function (id) {
    if (!id) return null;
    var l = boxRead();
    for (var i = 0; i < l.length; i++) if (l[i] && l[i].id === id) return l[i];
    return null;
  };
  window.drinkBoxMarkClaimed = function (id, st) {
    var l = boxRead();
    for (var i = 0; i < l.length; i++) if (l[i] && l[i].id === id) { l[i].claimed = st; boxWrite(l); return true; }
    return false;
  };
  window.drinkBoxAttachReply = function (id, who, text) {
    if (!text) return false;
    var l = boxRead();
    for (var i = 0; i < l.length; i++) if (l[i] && l[i].id === id) {
      if (!Array.isArray(l[i].replies)) l[i].replies = [];
      l[i].replies.push({ who: who === 'me' ? 'me' : 'ta', text: String(text).slice(0, 60) });
      boxWrite(l); return true;
    }
    return false;
  };
  // 通知聊天就地补卡（不整窗重建）
  function notifyDrinkBox() { try { document.dispatchEvent(new CustomEvent('drink-box-updated')); } catch (e) {} }

  // ================= 冷饮概率：经期 > 季节 + 心情 =================
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  // 季节（与花园同口径）：Math.floor(month/3)%4 → 0春 1夏 2秋 3冬
  function seasonIdx() { try { return Math.floor(new Date().getMonth() / 3) % 4; } catch (e) { return 1; } }
  var SEASON_COLD = [0.55, 0.75, 0.50, 0.30]; // 春/夏/秋/冬 冷饮基准概率
  var SEASON_NAME = ['春季', '夏季', '秋季', '冬季'];
  // 今日心情（仅当用户今天上传过心情才生效；s=1~5）
  var MOOD_SCORE = { '😊': 5, '🥰': 5, '😄': 5, '😌': 4, '🤒': 2, '😔': 2, '😢': 1, '😡': 1, '😴': 2 };
  function moodScore() {
    try {
      var t = window.moodDiaryToday ? window.moodDiaryToday() : null;
      if (!t || !t.mine) return null;
      return MOOD_SCORE[t.mine.e] != null ? MOOD_SCORE[t.mine.e] : 3;
    } catch (e) { return null; }
  }
  function moodColdAdj() {
    var s = moodScore();
    if (s == null) return 0;
    if (s >= 5) return 0.12;   // 开心/甜蜜/快乐 → 更想喝冰的
    if (s === 4) return 0.04;  // 平静
    if (s === 2) return -0.10; // 不舒服/低落/疲惫
    return -0.18;              // 难过/烦躁
  }
  function coldWindow() { try { return window.periodColdWindow ? window.periodColdWindow() : null; } catch (e) { return null; } }
  // 设置 → 聊天 → 回复设置 → 其他 →「吧台 · 冷饮概率」两枚旋钮（按桌面独立保存，缺省走 DEFAULTS）
  function barKnob(key, dflt) {
    try {
      var c = window.replyCfg ? window.replyCfg() : null;
      var v = c && c[key];
      if (v === null || v === undefined || v === '') return dflt;
      v = Number(v);
      return isNaN(v) ? dflt : Math.max(0, Math.min(200, v));
    } catch (e) { return dflt; }
  }
  // 春夏秋冬各一枚旋钮，直接就是那一季的冷饮概率（设置页默认 55/75/50/30）
  var K_SEASON = ['bar-cold-spring', 'bar-cold-summer', 'bar-cold-autumn', 'bar-cold-winter'];
  function seasonCold() {
    var i = seasonIdx();
    return barKnob(K_SEASON[i], Math.round(SEASON_COLD[i] * 100)) / 100;
  }
  function periodCold() { return barKnob('bar-cold-period', 15) / 100; }  // 经期窗口内的上限
  function normalColdProb() {
    // 当季设定值 + 当日心情修正（没传心情＝不加不减），下限 0、上限 90%
    return Math.max(0, Math.min(0.90, seasonCold() + moodColdAdj()));
  }
  // 经期窗口内＝取「经期档」与「季节档」的较小值（经期档是上限：调 100＝不额外压制，回到季节那份）
  function coldProb() {
    var w = coldWindow();
    if (w && w.active) return Math.min(periodCold(), normalColdProb());
    return normalColdProb();
  }
  // 按概率抽一个冰度（经期窗口冷饮仅 15%）
  function pickIce() {
    if (Math.random() >= coldProb()) return Math.random() < 0.5 ? '温热' : '常温';
    var r = Math.random();
    if (r < 0.36) return '正常冰';
    if (r < 0.58) return '少冰';
    if (r < 0.74) return '去冰';
    if (r < 0.94) return '多冰';
    return '冰沙';
  }
  // 甜度随机（半糖最常见）
  function pickSweet() {
    var r = Math.random();
    if (r < 0.34) return '半糖';
    if (r < 0.58) return '少糖';
    if (r < 0.78) return '多糖';
    if (r < 0.92) return '全糖';
    return '无糖';
  }
  function coldReasonText() {
    var w = coldWindow();
    if (w && w.active) return '🧣 ' + (w.kind === 'period' ? '经期中' : (w.kind === 'pre' ? '经期前' : '经期刚结束')) + ' · 这几天少喝冰';
    var mc = moodScore();
    if (mc != null && mc <= 2) return '🌧 今天心情不太好 · 给你调温一点';
    return '☀ ' + SEASON_NAME[seasonIdx()] + ' · 按天气给你配的冰度';
  }

  // ================= 喜欢机制（我 / TA）=================
  function likesS(which) { return which === 'ta' ? activeS() : G; }
  function likesK(which) { return which === 'ta' ? K_TA_LIKES : K_MY_LIKES; }
  function readLikes(which) {
    try { var s = likesS(which); if (!s) return { ing: [], drinks: [] }; var v = JSON.parse(s.get(likesK(which)) || '{}'); return { ing: v.ing || [], drinks: v.drinks || [] }; }
    catch (e) { return { ing: [], drinks: [] }; }
  }
  function writeLikes(which, obj) { try { var s = likesS(which); if (s) s.set(likesK(which), JSON.stringify({ ing: obj.ing || [], drinks: obj.drinks || [] })); } catch (e) {} }
  function toggleLike(which, id) {
    var cur = readLikes(which);
    var i = cur.ing.indexOf(id);
    if (i >= 0) cur.ing.splice(i, 1); else cur.ing.push(id);
    writeLikes(which, cur);
    return i < 0;
  }

  // ===== 饮品收藏（我收藏 TA 送的 / TA 收藏我送的）=====
  // 我的饮品收藏按联系人存；TA 的收藏沿用 bar-ta-likes.drinks（旧存档里是名称字符串，兼容）。
  function drinkFavEntry(e) {
    if (typeof e === 'string') return { name: e, emoji: '🍸', ingredients: '', ice: '', sweet: '', ts: 0 };
    e = e || {};
    return {
      id: e.id || '', name: String(e.name || e.drinkName || ''), emoji: e.emoji || '🍸',
      ingredients: String(e.ingredients || ''), ice: e.ice || e.drinkIce || '', sweet: e.sweet || e.drinkSweet || '',
      mode: e.mode || '', ts: Number(e.ts) || 0, from: e.from || ''
    };
  }
  function drinkFavKey(e) {
    var x = drinkFavEntry(e);
    return [x.name, x.ingredients, x.ice, x.sweet].join('|');
  }
  function readDrinkFavs(which) {
    if (which === 'ta') return (readLikes('ta').drinks || []).slice();
    try { var s = activeS(); if (!s) return []; var v = JSON.parse(s.get(K_MY_DRINK_FAVS) || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function writeDrinkFavs(which, list) {
    if (which === 'ta'){ var cur = readLikes('ta'); cur.drinks = (list || []).slice(0, 200); writeLikes('ta', cur); return; }
    try { var s = activeS(); if (s) s.set(K_MY_DRINK_FAVS, JSON.stringify((list || []).slice(0, 200))); } catch (e) {}
  }
  function isDrinkFav(which, e) {
    var k = drinkFavKey(e);
    return readDrinkFavs(which).some(function (x){ return drinkFavKey(x) === k; });
  }
  function toggleDrinkFav(which, e) {
    var list = readDrinkFavs(which).slice(), k = drinkFavKey(e);
    var i = -1;
    for (var n = 0; n < list.length; n++) if (drinkFavKey(list[n]) === k){ i = n; break; }
    if (i >= 0) list.splice(i, 1);
    else list.unshift(drinkFavEntry(e));
    writeDrinkFavs(which, list);
    return i < 0;
  }
  function taFavProb() { return barKnob('bar-ta-fav-prob', 55) / 100; }
  function maybeTaFav(d, mode, sweet, logId) {
    if (mode !== 'gift' && mode !== 'together') return;
    if (Math.random() >= taFavProb()) return;
    var added = toggleDrinkFav('ta', {
      id: logId || '', name: d.name, emoji: d.emoji, ingredients: d.ingredients,
      ice: d.ice, sweet: sweet || '', mode: mode, ts: Date.now(), from: 'me'
    });
    if (added) setTimeout(function(){ toast('TA 收藏了你的「' + d.name + '」'); }, 900);
  }
  window.barIsDrinkFav = isDrinkFav;
  window.barToggleDrinkFav = toggleDrinkFav;
  // TA 偏好：首次按联系人稳定生成（不随刷新改变）
  function ensureTaLikes() {
    var cur = readLikes('ta');
    if (cur.ing.length) return cur;
    var pool = ING.filter(function (i) { return i.role === 'base' || i.role === 'main'; });
    var ids = [], g = 0;
    while (ids.length < 5 && g++ < 80 && pool.length) {
      var c = pool[Math.floor(Math.random() * pool.length)];
      if (ids.indexOf(c.id) < 0) ids.push(c.id);
    }
    var names = (window.BarFusions || []).map(function (f) { return f.result.name; });
    var dr = [], g2 = 0;
    while (dr.length < 3 && g2++ < 60 && names.length) {
      var n = names[Math.floor(Math.random() * names.length)];
      if (dr.indexOf(n) < 0) dr.push(n);
    }
    // 已经由「TA 收藏用户送的饮品」写入过 drinks 时保留它，别被首次偏好生成顶掉
    var hadDrinks = Array.isArray(cur.drinks) && cur.drinks.length;
    cur = { ing: ids, drinks: hadDrinks ? cur.drinks : dr };
    writeLikes('ta', cur);
    return cur;
  }
  function likedIngSet() {
    var my = readLikes('my'), ta = ensureTaLikes();
    var set = {};
    my.ing.concat(ta.ing).forEach(function (id) { set[id] = 1; });
    return set;
  }
  // 加权抽样（喜欢的权重 ×3）
  function weightedPick(pool, liked) {
    if (!pool.length) return null;
    var w = pool.map(function (i) { return liked[i.id] ? 3 : 1; });
    var tot = w.reduce(function (a, b) { return a + b; }, 0);
    var r = Math.random() * tot;
    for (var i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; }
    return pool[pool.length - 1];
  }

  // ================= 原料柜：加载 / 幂等初始化 =================
  function readIngredients() { try { var v = JSON.parse(G.get(K_ING) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function writeIngredients(list) { try { G.set(K_ING, JSON.stringify(list)); } catch (e) {} }
  var ING = readIngredients();

  (function initPresets() {
    var preset = window.BarPresets;
    if (!preset || !preset.ingredients) return;
    var savedVer = parseInt(G.get(K_VER) || '0', 10);
    var have = {};
    ING.forEach(function (i) { if (i && i.id) have[i.id] = true; });
    var added = 0;
    preset.ingredients.forEach(function (p) { if (!have[p.id]) { ING.push(clone(p)); added++; } });
    if (added || savedVer !== preset.version) {
      writeIngredients(ING);
      try { G.set(K_VER, String(preset.version)); } catch (e) {}
    }
  })();

  function escAttr(x) { return String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
  // 原料图标：自定义原料可传图片，未传回退 emoji
  function ingIconHtml(it, cls) {
    if (it && it.img) return '<img class="' + cls + '-img" src="' + escAttr(it.img) + '" alt="">';
    return (it && it.emoji) || '🍹';
  }
  function clone(o) { try { return JSON.parse(JSON.stringify(o)); } catch (e) { return o; } }
  function findIng(id) { for (var i = 0; i < ING.length; i++) if (ING[i].id === id) return ING[i]; return null; }
  var CUSTOM_SEQ = 0;

  // ================= 槽位 / 合成 =================
  var slots = [];
  var familiesSeen = {};
  var fusedLock = false;
  var manualName = '';
  var currentName = '';
  var specialKind = '';
  var iceChoice = '常温';
  var sweetChoice = '半糖';
  var drinkMode = 'gift';   // gift | together | self | ta_gift

  function distinctIds() {
    var arr = [];
    slots.forEach(function (s) { if (s.ing && arr.indexOf(s.ing.id) < 0) arr.push(s.ing.id); });
    return arr;
  }
  function anyFused() { return slots.some(function (s) { return s.ing && s.ing.fusion; }); }

  function matchFusion() {
    var fusions = (window.BarFusions || []).slice().sort(function (a, b) { return b.requires.length - a.requires.length; });
    var guard = 0;
    while (guard++ < 12) {
      var ids = distinctIds();
      var hit = null;
      for (var i = 0; i < fusions.length; i++) {
        var f = fusions[i];
        if (f.requires.every(function (r) { return ids.indexOf(r) >= 0; })) { hit = f; break; }
      }
      if (!hit) break;
      var need = hit.requires.slice();
      slots = slots.filter(function (s) {
        var idx = need.indexOf(s.ing.id);
        if (idx >= 0) { need.splice(idx, 1); return false; }
        return true;
      });
      var res = clone(hit.result);
      res.fusion = true; res.temporary = true; res.removable = false;
      slots.push({ ing: res, count: 1 });
      return true;
    }
    return false;
  }

  // ================= 命名 =================
  function pickAbstract(style) {
    var names = window.BarNames;
    if (!names) return '特调';
    var pool;
    if (style && style !== 'auto' && names.pools[style]) pool = names.pools[style];
    else { pool = []; names.order.forEach(function (k) { pool = pool.concat(names.pools[k] || []); }); }
    // 字卡库【饮品名】分组优先（用户可在「字卡 → 饮品名」增删）。
    // 不依赖 getLibPool（其内部 LOCKED 判据对本场景恒返回空）：自建 + 内置（逐条可关）+ 卡锁语义自己拼。
    try {
      var lib = [];
      // 自建名：直接读字卡库同一个存储键（cc-groups 专属 / cc-groups-public 公用），
      // 与「字卡 → 饮品名」编辑的是同一份数据 —— 用户增删即时生效，不依赖内部缓存。
      (function () {
        var keys = ['cc-groups', 'cc-groups-public'];
        keys.forEach(function (k) {
          try {
            var st = k === 'cc-groups' ? window.activeStore() : window.xyStore('xy-home-v2');
            var g = JSON.parse((st && st.get(k)) || '{}');
            (g['drinkname'] || []).forEach(function (grp) {
              (grp && grp[1] || []).forEach(function (c) { if (typeof c === 'string' && c.trim()) lib.push(c.trim()); });
            });
          } catch (e1) {}
        });
      })();
      var locked = false; try { locked = !!(window.cardLockOpen && window.cardLockOpen()); } catch (e0) {}
      if (!locked) {
        var dg = (window.DEFAULT_CARD_DATA || {}).drinkname || [];
        var off = window.isDefaultCardOff;
        dg.forEach(function (g) { (g[1] || []).forEach(function (c) { if (!(off && off('drinkname', c))) lib.push(c); }); });
      }
      if (lib.length) pool = lib;
    } catch (e) {}
    var recent = [];
    try { recent = JSON.parse(G.get(K_RECENT) || '[]'); } catch (e) {}
    var pick = '', tries = 0;
    do { pick = pool[Math.floor(Math.random() * pool.length)] || '特调'; tries++; }
    while (recent.indexOf(pick) >= 0 && tries < 20 && pool.length > 3);
    recent.unshift(pick); recent = recent.slice(0, 3);
    try { G.set(K_RECENT, JSON.stringify(recent)); } catch (e) {}
    return pick;
  }
  var style = 'auto';
  function nameFromSim(sim) {
    var mods = [], main = null, base = null;
    sim.forEach(function (s) {
      var it = s.ing; if (!it) return;
      if (it.role === 'modifier') mods.push(it.name);
      else if (it.role === 'main' && !main) main = it;
      else if (it.role === 'base' && !base) base = it;
    });
    var pre = mods.join('');
    if (main && base) return pre + main.name + (base.suffix || '');
    if (main) return pre + main.name;
    if (base) return pre + (base.suffix || '');
    return pre;
  }
  function composedName() {
    if (manualName) return manualName;
    var nm = nameFromSim(slots);
    return nm || pickAbstract(style);
  }
  function refreshName(forceAbstract) {
    fusedLock = anyFused();
    currentName = forceAbstract ? pickAbstract(style) : composedName();
    if (!currentName) currentName = pickAbstract(style);
    if (manualName) currentName = manualName;
  }

  // ================= 渲染 =================
  var stage = null, canvasEl = null;
  function ensureStage() {
    if (stage || !canvasEl) return;
    try { stage = window.BarRender.createStage(canvasEl); } catch (e) { stage = null; }
  }
  // 视觉排布：非基底从第 1 格起往后排，基底从最后一格起往前排
  // → 「最后一格」永远是基底格（只放基底），其余格随便放
  function isBaseIng(ing) { return !!(ing && (ing.role === 'base' || ing.family)); }
  function layoutSlots() {
    var arr = [], i;
    for (i = 0; i < MAX_SLOT; i++) arr.push(null);
    var bases = [], others = [];
    slots.forEach(function (s) { if (!s || !s.ing) return; (isBaseIng(s.ing) ? bases : others).push(s); });
    var nBase = Math.min(bases.length, MAX_SLOT);
    for (i = 0; i < nBase; i++) arr[MAX_SLOT - nBase + i] = bases[i];
    for (i = 0; i < others.length && i < MAX_SLOT - nBase; i++) arr[i] = others[i];
    return arr;
  }
  function renderSlots() {
    var box = document.getElementById('bar-slots');
    if (!box) return;
    box.innerHTML = '';
    var view = layoutSlots();
    for (var i = 0; i < MAX_SLOT; i++) {
      var s = view[i];
      var isBase = (i === MAX_SLOT - 1);
      var d = document.createElement('div');
      d.className = 'bar-slot' + (s ? ' filled' : '') + (isBase ? ' base-slot' : '');
      if (s && s.ing) {
        d.innerHTML = '<span class="bs-emoji">' + ingIconHtml(s.ing, 'bs') + '</span>' +
          (s.count > 1 ? '<span class="bs-count">×' + s.count + '</span>' : '') +
          '<button class="bs-del" title="移除">✕</button>';
        (function (sl) {
          var del = d.querySelector('.bs-del');
          if (del) del.addEventListener('click', function (ev) {
            ev.stopPropagation();
            var k = slots.indexOf(sl);
            if (k >= 0) removeSlot(k);
          });
        })(s);
      } else {
        d.innerHTML = '<button class="bs-plus" title="' + (isBase ? '选择基底' : '添加原料') + '">+</button>' +
          (isBase ? '<span class="bs-tag">基底</span>' : '');
        (function (idx) {
          d.addEventListener('click', function () { openSlotPicker(idx); });
        })(i);
      }
      box.appendChild(d);
    }
  }
  // 当前配方名：实时从槽位推导（融合槽展开回它的原始构成，链式递归到真原料）
  // —— 原来存 recipeLog 账本，删除原料时忘了同步 → 灰字会残留已删掉的原料；改为推导后永不漂移
  function fusionById(id) {
    var list = window.BarFusions || [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].result && list[i].result.id === id) return list[i];
    return null;
  }
  function expandNames(id, depth) {
    var it = findIng(id);
    if (it) return [it.name];
    if ((depth || 0) > 4) return [id];
    var f = fusionById(id);
    if (!f) return [id];
    var out = [];
    f.requires.forEach(function (r) { out = out.concat(expandNames(r, (depth || 0) + 1)); });
    return out;
  }
  function recipeList() {
    var view = layoutSlots(), out = [];
    view.forEach(function (s) {
      if (!s || !s.ing) return;
      var n = s.count || 1;
      expandNames(s.ing.id, 0).forEach(function (nm) { for (var k = 0; k < n; k++) out.push(nm); });
    });
    return out;
  }
  function recipeText() {
    var order = [], cnt = {};
    recipeList().forEach(function (nm) {
      if (cnt[nm] === undefined) { cnt[nm] = 0; order.push(nm); }
      cnt[nm]++;
    });
    return order.map(function (nm) { return cnt[nm] > 1 ? nm + ' ×' + cnt[nm] : nm; });
  }
  function renderHint() {
    var el = document.getElementById('bar-ing-hint');
    if (!el) return;
    var parts = recipeText();
    if (!parts.length) { el.textContent = ''; el.hidden = true; return; }
    el.hidden = false;
    el.textContent = '原料：' + parts.join(' · ');
  }
  function pushStage() {
    ensureStage();
    if (!stage) return;
    var list = [];
    slots.forEach(function (s) { if (s.ing) for (var k = 0; k < (s.count || 1); k++) list.push(s.ing); });
    stage.setIngredients(list, Object.keys(familiesSeen));
  }
  function renderName() {
    var el = document.getElementById('bar-name');
    if (el) el.textContent = currentName || '—';
    // 固定搭配成品名锁死：按钮常驻（此前是直接 hidden，用户看到按钮「凭空消失」＝以为点不动），
    // 改为置灰 + 点击给明确提示。
    // 编辑（手动改名）永久可用——固定搭配也允许自己起名；
    // 换一个（随机抽抽象名）仍随 fusedLock 置灰，避免把配方名冲成随机名。
    var editBtn = document.getElementById('bar-edit');
    if (editBtn) { editBtn.hidden = false; editBtn.classList.remove('locked'); }
    var reroll = document.getElementById('bar-reroll');
    if (reroll) { reroll.hidden = false; reroll.classList.remove('locked'); }
  }
  function syncLabels() {
    var nick = partnerName();
    var rand = document.getElementById('bar-random');
    if (rand) rand.textContent = '❤️ ' + nick + '帮你调制';
    var reroll = document.getElementById('bar-reroll');
    if (reroll) reroll.textContent = '✨ ' + nick + '取名';
  }
  // 经期/季节/心情提示条
  function renderColdHint() {
    var box = document.getElementById('bar-cold-hint');
    if (!box) return;
    var w = coldWindow();
    if (w && w.active) {
      box.hidden = false;
      box.innerHTML = '<span class="bch-ico">🧣</span><span class="bch-t">' + w.label + ' · 这几天少喝冰，' + partnerName() + '会替你留意</span>' +
        '<button class="bch-btn" id="bch-warm">切到温热</button>';
      var b = box.querySelector('#bch-warm');
      if (b) b.addEventListener('click', function () { iceChoice = '温热'; toast('已把冰度设为温热'); });
    } else { box.hidden = true; box.innerHTML = ''; }
  }
  function renderThinking(on, text) {
    var el = document.getElementById('bar-thinking');
    if (!el) return;
    el.hidden = !on;
    if (on) el.textContent = text || '';
  }
  function renderAll() {
    renderSlots(); renderHint(); pushStage(); renderName(); syncLabels(); renderColdHint();
  }

  // ================= 加料 =================
  var busy = false;
  function addIngredient(ing) {
    if (busy) return;
    if (!ing) return;
    if (ing.family) familiesSeen[ing.family] = 1;
    var existing = null;
    for (var i = 0; i < slots.length; i++) if (slots[i].ing && slots[i].ing.id === ing.id) existing = slots[i];
    if (existing) { existing.count = (existing.count || 1) + 1; }
    else {
      if (slots.length >= MAX_SLOT) { toast('槽位满了（最多 ' + MAX_SLOT + ' 份），先移除一份再加'); return; }
      slots.push({ ing: clone(ing), count: 1 });
    }
    slots.forEach(function (s) { if (s.ing) s.ing.count = s.count; });
    afterAdd();
  }
  function removeSlot(idx) {
    if (busy) return;
    var s = slots[idx];
    if (!s) return;
    if ((s.count || 1) > 1) { s.count--; } else slots.splice(idx, 1);
    slots.forEach(function (x) { if (x.ing) x.ing.count = x.count; });
    refreshName(); renderAll();
  }
  function afterAdd() {
    refreshName(); renderSlots(); renderHint(); pushStage(); renderName(); syncLabels();
    if (hasFusionHit()) brew();
  }
  function hasFusionHit() {
    var ids = distinctIds();
    return (window.BarFusions || []).some(function (f) { return f.requires.every(function (r) { return ids.indexOf(r) >= 0; }); });
  }
  function brew() {
    ensureStage();
    var rounds = 0;
    function step() {
      if (rounds++ > 12 || !matchFusion()) return Promise.resolve();
      // matchFusion 已同步合并 → 立即刷新文字态（名称/槽位/灰字），吸附动画只作视觉叠加，
      // 避免「点发送很快时弹窗/卡片读到合并前的旧名」的竞态。
      refreshName(); renderSlots(); renderHint(); pushStage(); renderName();
      return (stage ? stage.playAbsorb() : Promise.resolve()).then(step);
    }
    return step();
  }
  function shakeIfNeeded() {
    ensureStage();
    if (!stage) return Promise.resolve();
    if (skipShake()) { stage.setLid(1); return Promise.resolve(); }
    var vessel = stage.getVessel();
    if (vessel === 'glass') return stage.playPour();
    busy = true;
    stage.setLid(0);
    return stage.playShake(vessel).then(function () {
      if (vessel === 'shaker') stage.setLid(1);
      return stage.playPour();
    }).then(function () { busy = false; }, function () { busy = false; });
  }
  function skipShake() { try { return G.get(K_SKIP) === '1'; } catch (e) { return false; } }

  // ================= 冰度 / 温度 选择 =================
  function openIceModal(opts) {
    opts = opts || {};
    var mode = opts.mode || 'gift';
    var allowSelf = !!opts.allowSelf && mode === 'gift';
    var choices = opts.choices || (allowSelf
      ? [['gift', '送给' + partnerName()], ['self', '自己喝']]
      : null);
    var taPick = opts.taPick || '';
    var taSweet = opts.taSweet || '';
    if (taPick) iceChoice = taPick;
    if (taSweet) sweetChoice = taSweet;
    var mask = document.createElement('div');
    mask.className = 'mg-mask'; mask.id = 'bar-ice-mask';
    var hint = taPick
      ? partnerName() + '想了想，替你选了「' + taPick + ' · ' + sweetChoice + '」'
      : '给「' + (currentName || '特调') + '」选个冰度';
    mask.innerHTML =
      '<div class="mg-panel bar-ice-panel">' +
        '<div class="mg-head"><span>冰度 / 甜度</span><button class="mg-close">✕</button></div>' +
        '<div class="bar-ice-hint">' + hint + '</div>' +
        (taPick ? '<div class="bar-ice-note">' + coldReasonText() + '</div>' : '') +
        '<div class="bar-ice-label">冰度 / 温度</div>' +
        '<div class="bar-ice-row">' + ICE_OPTIONS.map(function (o) {
          return '<button class="bar-ice-pill' + (o === iceChoice ? ' sel' : '') + '" data-ice="' + o + '">' + o + '</button>';
        }).join('') + '</div>' +
        '<div class="bar-ice-label">甜度</div>' +
        '<div class="bar-ice-row">' + SWEET_OPTIONS.map(function (o) {
          return '<button class="bar-sweet-pill' + (o === sweetChoice ? ' sel' : '') + '" data-sweet="' + o + '">' + o + '</button>';
        }).join('') + '</div>' +
        (choices
          ? '<div class="bar-ice-mode">' + choices.map(function (c) {
              return '<button class="bar-ice-mode-btn' + (c[0] === mode ? ' sel' : '') + '" data-mode="' + c[0] + '">' + c[1] + '</button>';
            }).join('') + '</div>'
          : '') +
        '<textarea class="bar-wish" id="bar-ice-wish" maxlength="60" placeholder="写一句心意（可留空）"></textarea>' +
        '<div class="bar-add-foot"><button class="bar-add-cancel">取消</button>' +
        '<button class="bar-add-ok" id="bar-ice-ok">' + (choices ? '确认' : '就这杯') + '</button></div>' +
      '</div>';
    document.body.appendChild(mask);
    var close = function () { try { mask.remove(); } catch (e) {} };
    mask.querySelector('.mg-close').addEventListener('click', close);
    mask.querySelector('.bar-add-cancel').addEventListener('click', close);
    mask.addEventListener('click', function (e) { if (e.target === mask) close(); });
    mask.querySelectorAll('.bar-ice-pill').forEach(function (b) {
      b.addEventListener('click', function () {
        iceChoice = b.getAttribute('data-ice');
        mask.querySelectorAll('.bar-ice-pill').forEach(function (x) { x.classList.toggle('sel', x === b); });
      });
    });
    mask.querySelectorAll('.bar-sweet-pill').forEach(function (b) {
      b.addEventListener('click', function () {
        sweetChoice = b.getAttribute('data-sweet');
        mask.querySelectorAll('.bar-sweet-pill').forEach(function (x) { x.classList.toggle('sel', x === b); });
      });
    });
    mask.querySelectorAll('.bar-ice-mode-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        mode = b.getAttribute('data-mode');
        mask.querySelectorAll('.bar-ice-mode-btn').forEach(function (x) { x.classList.toggle('sel', x === b); });
      });
    });
    mask.querySelector('#bar-ice-ok').addEventListener('click', function () {
      var wEl = mask.querySelector('#bar-ice-wish');
      var wish = (wEl && wEl.value || '').trim();
      close();
      sendToChat(iceChoice, mode, wish, sweetChoice);
    });
  }

  // 手动：调制 → 摇晃 → 冰度选择（可自饮）
  function brewThenAsk() {
    if (!slots.length) { toast('先加至少一份原料'); return; }
    if (!hasBase()) { toast('最后一格放一份基底（茶 / 奶 / 咖啡…）才能调制'); return; }
    if (busy) return;
    brew().then(function () { return shakeIfNeeded(); }).then(function () {
      renderAll();
      openIceModal({ mode: 'gift', allowSelf: true });
    });
  }

  // ================= 发送到聊天 =================
  function canSend() { return slots.length > 0 && hasBase() && !busy; }
  function drinkPayload(ice) {
    var list = recipeList();
    var color = stage && stage.getLiquid ? stage.getLiquid() : { r: 232, g: 232, b: 232 };
    return {
      name: currentName,
      emoji: (slots[0] && slots[0].ing && slots[0].ing.emoji) || '🍸',
      color: window.BarRender ? window.BarRender.rgbCss(color) : 'rgb(232,232,232)',
      ingredients: list.join(' + '),
      ice: ice || iceChoice,
      fused: fusedLock, manual: !!manualName
    };
  }
  function buildRec(d, mode, side, wish, sweet) {
    return {
      side: side || 'out', special: 'drink',
      text: '吧台特调：' + d.name,
      drinkName: d.name, drinkEmoji: d.emoji, drinkColor: d.color,
      drinkIngredients: d.ingredients, drinkIce: d.ice, drinkSweet: sweet || '',
      drinkMode: mode, drinkWish: wish || '', drinkFused: d.fused, drinkManual: d.manual,
      ts: Date.now()
    };
  }
  function pushLog(d, mode, wish, sweet) {
    var log = readLog();
    var entry = {
      id: 'bl_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36),
      name: d.name, emoji: d.emoji, color: d.color, ingredients: d.ingredients, ice: d.ice,
      sweet: sweet || '', mode: mode, wish: wish || '', fused: d.fused, manual: d.manual,
      side: mode === 'ta_gift' ? 'in' : 'out', from: mode === 'ta_gift' ? 'ta' : 'me', ts: Date.now()
    };
    log.push(entry);
    writeLog(log);
    return entry;
  }
  function sendToChat(ice, mode, wish, sweet) {
    if (!canSend()) { toast('先加至少一份原料'); return; }
    mode = mode || 'gift';
    wish = wish || '';
    sweet = sweet || sweetChoice;
    var d = drinkPayload(ice);
    try {
      var rec = buildRec(d, mode, 'out', wish, sweet);
      var needBox = (mode === 'gift' || mode === 'together');
      var boxId = '';
      if (needBox) {
        boxId = 'db_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36);
        rec.drinkBoxId = boxId;
      }
      if (window.chatAddGift) window.chatAddGift(rec);
      else if (window.chatAddIn) window.chatAddIn(rec.text, {});
      var logEntry = pushLog(d, mode, wish, sweet);
      maybeTaFav(d, mode, sweet, logEntry && logEntry.id);
      // 入账 + TA 稍后「领取 + 回话」（仿礼物：收礼后有概率领取并随机回一句）
      if (needBox && boxId) {
        boxAdd({ id: boxId, name: d.name, emoji: d.emoji, ingredients: d.ingredients, ice: d.ice, sweet: sweet, mode: mode, wish: wish, side: 'out', ts: Date.now(), claimed: 0, replies: [] });
        taReactToDrink(boxId);
      }
      toast('已把「' + d.name + '（' + d.ice + '）」' + (mode === 'self' ? '留给自己' : '送到聊天框'));
      window.__barFrom = 'bar';
      if (specialKind) { try { if (window.mochiAnnivFire) window.mochiAnnivFire(); } catch (e) {} }
      // 送出即清空操作台（槽位 / 灰字 / 杯名 / 液体全部归零），下次进来是干净的空杯
      resetCup();
      renderAll();
      try { window.__barLastSent = d.name; } catch (e) {}
    } catch (e) { toast('发送失败，请重试'); }
  }

  // TA 收到饮品后的反应：大概率领取 + 随机回一句（仿礼物 #848 的自动回话）
  var TA_DRINK_REPLIES = [
    '这杯好喝，谢谢你。', '刚好有点渴，收下了。', '你调的我都喜欢喝。', '温度刚刚好。',
    '下次换我给你调一杯。', '喝到了，很甜。', '这杯我记住了。', '谢谢，暖到心里了。'
  ];
  function taReactToDrink(boxId) {
    var wait = 1500 + Math.floor(Math.random() * 2500);
    setTimeout(function () {
      try {
        if (Math.random() < 0.85) window.drinkBoxMarkClaimed(boxId, 1);
        var pool = TA_DRINK_REPLIES;
        window.drinkBoxAttachReply(boxId, 'ta', pool[Math.floor(Math.random() * pool.length)]);
        notifyDrinkBox();
      } catch (e) {}
    }, wait);
  }

  // ================= TA 帮调（延迟择冰 + 喜欢的原料加权）=================
  function randomCup() {
    if (busy) return;
    var pool = ING.filter(function (i) { return i && i.unlocked !== false; });
    if (!pool.length) return;
    // 二改：基底是硬条件——连一份可用基底都没有时宁可不调，也不生成无基底饮品
    var basePool = pool.filter(function (i) { return i.role === 'base'; });
    if (!basePool.length) { toast('没有可用的基底，先解锁一份基底原料'); return; }
    resetCup();
    var liked = likedIngSet();
    // 先定基底（必须有），再随机补 1~3 份别的
    var picked = [], guard = 0;
    var b = weightedPick(basePool, liked);
    if (b) picked.push(b);
    var n = picked.length + 1 + Math.floor(Math.random() * 3);
    while (picked.length < n && guard++ < 60) {
      var c = weightedPick(pool, liked);
      if (c && picked.indexOf(c) < 0) picked.push(c);
    }
    picked.forEach(function (p) {
      if (p.family) familiesSeen[p.family] = 1;
      slots.push({ ing: clone(p), count: 1 });
    });
    slots.forEach(function (s) { if (s.ing) s.ing.count = s.count; });
    refreshName(true);
    renderAll();
    var nick = partnerName();
    brew().then(function () { return shakeIfNeeded(); }).then(function () {
      renderAll();
      // 不让 TA 一瞬间选好：先「正在挑…」2~4 秒，再给选择（更有真人感）
      renderThinking(true, nick + ' 正在挑冰度…');
      var wait = 2000 + Math.floor(Math.random() * 2000);
      setTimeout(function () {
        renderThinking(false);
        var pick = pickIce(); var sw = pickSweet();
        renderThinking(true, nick + '：「' + pick + ' · ' + sw + '，就这个」');
        setTimeout(function () {
          renderThinking(false);
          openIceModal({
            mode: 'together', taPick: pick, taSweet: sw,
            choices: [['together', '送给' + nick], ['self', '这杯我喝']]
          });
        }, 700);
      }, wait);
    });
  }

  // 取名：四档抽象名池合并抽取（原「风格档」已并入此键）
  function randomName() {
    if (manualName) {
      if (window.openModal) {
        window.openModal('用随机的名字替换「' + manualName + '」？', '', function () {
          manualName = ''; currentName = pickAbstract('auto'); renderName();
        }, { noInput: true, okText: '换一个' });
      }
      return;
    }
    currentName = pickAbstract('auto');
    renderName();
  }
  function resetCup() {
    slots = []; familiesSeen = {}; fusedLock = false; manualName = ''; currentName = ''; specialKind = '';
    try { if (stage) stage.setLid(1); } catch (e) {}
  }

  // ================= TA 概率自行送出（聊天页）=================
  // 纯计算一杯（不动当前槽位）：用于 TA 主动送饮
  function simulateCup(ingList) {
    var sim = ingList.map(function (it) { return { ing: clone(it), count: 1 }; });
    var fusions = (window.BarFusions || []).slice().sort(function (a, b) { return b.requires.length - a.requires.length; });
    var guard = 0;
    while (guard++ < 12) {
      var ids = sim.map(function (s) { return s.ing.id; });
      var hit = null;
      for (var i = 0; i < fusions.length; i++) { var f = fusions[i]; if (f.requires.every(function (r) { return ids.indexOf(r) >= 0; })) { hit = f; break; } }
      if (!hit) break;
      var need = hit.requires.slice();
      sim = sim.filter(function (s) { var k = need.indexOf(s.ing.id); if (k >= 0) { need.splice(k, 1); return false; } return true; });
      var res = clone(hit.result); res.fusion = true;
      sim.push({ ing: res, count: 1 });
    }
    var nm = nameFromSim(sim) || pickAbstract('auto');
    var liquid = window.BarRender ? window.BarRender.mixLiquidColor(sim.map(function (s) { return s.ing; })) : { r: 232, g: 232, b: 232 };
    return {
      name: nm,
      emoji: (sim[0] && sim[0].ing.emoji) || '🍸',
      color: window.BarRender ? window.BarRender.rgbCss(liquid) : 'rgb(232,232,232)',
      ingredients: ingList.map(function (i) { return i.name; }).join(' + '),
      fused: sim.some(function (s) { return s.ing.fusion; }),
      manual: false
    };
  }
  function taSpontaneousGift() {
    try {
      var h = new Date().getHours();
      if (h >= 23 || h < 6) return;                       // 深夜不打扰
      if (G.get(K_TAGIFT) === todayStr()) return;         // 全局每天最多一次
      if (Math.random() >= 0.10) return;                  // 低概率
      // 二改：不再只从「TA 喜欢的原料」里选，改为全部未锁定原料可参与，
      // 喜欢过的原料权重 ×3（weightedPick 同一口径）；基底仍然必须有。
      var liked = likedIngSet();
      var pool = ING.filter(function (i) { return i && i.unlocked !== false; });
      if (!pool.length) return;
      var basePool = pool.filter(function (i) { return i.role === 'base'; });
      if (!basePool.length) return;
      var picked = [];
      var b = weightedPick(basePool, liked);
      if (b) picked.push(b);
      var extra = Math.floor(Math.random() * Math.min(3, pool.length)); // 基底 + 0~2 份别的
      var guard = 0;
      while (extra > 0 && guard++ < 60) {
        var c = weightedPick(pool, liked);
        if (c && picked.indexOf(c) < 0) { picked.push(c); extra--; }
      }
      if (!picked.length) return;
      var d = simulateCup(picked);
      d.ice = pickIce();
      var sw = pickSweet();
      var rec = buildRec(d, 'ta_gift', 'in', '', sw);
      var tbId = 'db_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36);
      rec.drinkBoxId = tbId;
      boxAdd({ id: tbId, name: d.name, emoji: d.emoji, ingredients: d.ingredients, ice: d.ice, sweet: sw, mode: 'ta_gift', wish: '', side: 'in', ts: Date.now(), claimed: 0, replies: [] });
      pushLog(d, 'ta_gift', '', sw);
      if (window.chatAddGift) window.chatAddGift(rec);
      try { G.set(K_TAGIFT, todayStr()); } catch (e) {}
    } catch (e) {}
  }
  window.barCheckTaGift = taSpontaneousGift;

  // ================= 「少喝冰」建议（进吧台时，每天一次）=================
  var ADVICE_LINES = {
    period: ['肚子不舒服就别喝冰的了，我给你温一杯。', '这几天凉的先放一放，常温的我也能调得好喝。', '冰的今天免谈，乖，喝点温的。'],
    pre: ['快到时候了，这两天少喝点冰的。', '提前跟你打个招呼：冰饮这几天先缓缓。', '过几天要难受了，现在开始少碰凉的。'],
    post: ['刚结束也别急着喝冰的，再缓两天。', '这几天先接着喝温的，别急着贪凉。']
  };
  function maybeColdAdvice() {
    try {
      var w = coldWindow();
      if (!w || !w.active) return;
      if (window.mochiDataPending && window.mochiDataPending()) return;
      if (window.dcfGet && window.dcfGet('care') <= 0) return;   // 尊重「梦角关心」总开关
      if (G.get(K_ADVICE) === todayStr()) return;                // 每天一次
      var pool = ADVICE_LINES[w.kind] || ADVICE_LINES.period;
      var line = pool[Math.floor(Math.random() * pool.length)];
      if (window.chatAddIn) window.chatAddIn(line, { tag: '经期关心', nightAllow: true });
      G.set(K_ADVICE, todayStr());
    } catch (e) {}
  }

  // ================= 2026-12-18：经期特调（经期中每天随机时段发一张特调推荐卡）=================
  // 只在 coldWindow().kind === 'period'（经期中）时触发；每天最多一张；到达当日随机时段后掷一次概率。
  // 概率旋钮：设置 → 回复设置 → 其他 →「吧台 · 冷饮概率」旁边「经期特调概率」（默认 100%）。
  var PERIOD_DRINKS = [
    { name: '红糖姜茶', img: 'assets/period-drinks/red-ginger-tea.svg', emoji: '🍵', color: '#c9824a',
      ing: '生姜 · 红糖 · 红枣', line: '姜片切薄一点和红糖小火煮十分钟，趁热喝，肚子会暖起来。' },
    { name: '五红汤', img: 'assets/period-drinks/wuhong-soup.svg', emoji: '🥣', color: '#b04a3a',
      ing: '红豆 · 红皮花生 · 红枣 · 枸杞 · 红糖', line: '红豆花生先泡一小时，和红枣炖到酥软，最后放枸杞红糖——补气的，慢慢喝。' },
    { name: '桂圆红枣茶', img: 'assets/period-drinks/longan-tea.svg', emoji: '🫖', color: '#b3703a',
      ing: '桂圆干 · 红枣 · 枸杞', line: '桂圆和红枣掰开煮出味，出锅前丢一把枸杞，喝完手脚就不凉了。' },
    { name: '黑糖姜母茶', img: 'assets/period-drinks/brown-sugar-ginger.svg', emoji: '🧋', color: '#7a4b2a',
      ing: '黑糖 · 老姜 · 桂花', line: '老姜拍散跟黑糖一起煮，起锅撒点桂花，暖着小腹就没那么坠了。' },
    { name: '玫瑰红枣茶', img: 'assets/period-drinks/rose-tea.svg', emoji: '🌹', color: '#c2536a',
      ing: '玫瑰花 · 红枣 · 红糖', line: '红枣先煮，玫瑰花最后放焖两分钟，别久煮——疏肝解郁，心情会顺一点。' },
    { name: '当归红糖鸡蛋', img: 'assets/period-drinks/angelica-egg.svg', emoji: '🥚', color: '#b0573d',
      ing: '当归 · 红糖 · 鸡蛋 · 红枣', line: '当归先煮二十分钟，再打蛋放红糖，补血调经的老方子。' },
    { name: '酒酿蛋花汤', img: 'assets/period-drinks/jiuniang-soup.svg', emoji: '🍶', color: '#c9974d',
      ing: '酒酿 · 鸡蛋 · 枸杞 · 红糖', line: '酒酿煮开打个蛋花，加勺红糖和枸杞，暖胃也解馋。' },
    { name: '姜汁热牛奶', img: 'assets/period-drinks/ginger-milk.svg', emoji: '🥛', color: '#d8b98a',
      ing: '生姜汁 · 牛奶 · 蜂蜜', line: '姜汁现榨，热牛奶冲下去焖三分钟，睡前喝暖胃又好睡。' }
  ];
  function periodSpecialProb() { return barKnob('bar-period-special', 100) / 100; }
  function periodSpecialAt() {
    // 每天在 08:00–22:00 里定一个随机分钟数（当天不变，存在联系人 store）
    try {
      var s = activeS(); if (!s) return -1;
      var cur = null;
      try { cur = JSON.parse(s.get('bar-period-special-at') || 'null'); } catch (e0) { cur = null; }
      if (cur && cur.d === todayStr() && typeof cur.m === 'number') return cur.m;
      var m = 480 + Math.floor(Math.random() * (1320 - 480));
      try { s.set('bar-period-special-at', JSON.stringify({ d: todayStr(), m: m })); } catch (e1) {}
      return m;
    } catch (e) { return -1; }
  }
  function periodSpecialTick() {
    try {
      var w = coldWindow();
      if (!w || !w.active || w.kind !== 'period') return;   // 只在经期中
      if (window.mochiDataPending && window.mochiDataPending()) return;
      var s = activeS(); if (!s) return;
      if (s.get('bar-period-special-done') === todayStr()) return;   // 一天最多送一次
      var at = periodSpecialAt();
      if (at < 0) return;
      var now = new Date(); var mins = now.getHours() * 60 + now.getMinutes();
      if (mins < at) return;
      // 到点：掷一次概率（不论是否命中，今天都不再掷）
      try { s.set('bar-period-special-done', todayStr()); } catch (e2) {}
      if (Math.random() >= periodSpecialProb()) return;
      var d = PERIOD_DRINKS[Math.floor(Math.random() * PERIOD_DRINKS.length)];
      var rec = {
        side: 'in', special: 'drink', periodSpecial: 1,
        text: '经期特调：' + d.name,
        drinkName: d.name, drinkEmoji: d.emoji, drinkColor: d.color,
        drinkIngredients: d.ing, drinkPeriodLine: d.line, drinkPeriodImg: d.img,
        drinkMode: 'ta_gift', drinkIce: '温热', drinkSweet: '', ts: Date.now()
      };
      var tbId = 'db_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e6).toString(36);
      rec.drinkBoxId = tbId;
      boxAdd({ id: tbId, name: d.name, emoji: d.emoji, ingredients: d.ing, ice: '温热', sweet: '', mode: 'ta_gift', wish: '', side: 'in', ts: Date.now(), claimed: 0, replies: [] });
      if (window.chatAddGift) window.chatAddGift(rec);
    } catch (e) {}
  }
  window.barPeriodSpecialTick = periodSpecialTick;

  // ================= 调制记录 =================
  var MODE_LABEL = { gift: '送出', together: '一起', self: '自饮', ta_gift: 'TA 为你调' };
  function openLogModal() {
    var log = readLog().slice().reverse();
    var mask = document.createElement('div');
    mask.className = 'mg-mask'; mask.id = 'bar-log-mask';
    var body = log.length
      ? log.map(function (e, i) {
        var t = new Date(e.ts);
        var tm = (t.getMonth() + 1) + '/' + t.getDate() + ' ' + t.getHours() + ':' + (t.getMinutes() < 10 ? '0' : '') + t.getMinutes();
        var incoming = e.side === 'in' || e.mode === 'ta_gift';
        var mineFav = incoming && isDrinkFav('my', e);
        var taFav = !incoming && isDrinkFav('ta', e);
        return '<div class="bar-log-item"><span class="bl-emoji">' + (e.emoji || '🍸') + '</span>' +
          '<div class="bl-main"><div class="bl-name">' + e.name +
          '<span class="bl-ice">' + (e.ice || '常温') + '</span>' +
          (e.mode && e.mode !== 'gift' ? '<span class="bl-mode">' + (MODE_LABEL[e.mode] || '') + '</span>' : '') +
          (taFav ? '<span class="bl-fav-ta">TA ♥</span>' : '') +
          '</div><div class="bl-ing">' + (e.ingredients || '') + '</div></div>' +
          (incoming ? '<button class="bl-fav' + (mineFav ? ' on' : '') + '" data-logfav="' + i + '" title="收藏这杯">' + (mineFav ? '♥' : '♡') + '</button>' : '') +
          '<span class="bl-time">' + tm + '</span></div>';
      }).join('')
      : '<div class="bar-log-empty">' + partnerName() + '还没有调制记录，先去调一杯吧</div>';
    mask.innerHTML = '<div class="mg-panel bar-log-panel">' +
      '<div class="mg-head"><span>' + partnerName() + '的调制记录（' + log.length + '）</span><button class="mg-close">✕</button></div>' +
      '<div class="bar-log-list">' + body + '</div></div>';
    document.body.appendChild(mask);
    var close = function () { try { mask.remove(); } catch (e) {} };
    mask.querySelector('.mg-close').addEventListener('click', close);
    mask.addEventListener('click', function (e) { if (e.target === mask) close(); });
    mask.querySelectorAll('[data-logfav]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var e0 = log[Number(b.dataset.logfav)];
        if (!e0) return;
        toggleDrinkFav('my', e0);
        close(); openLogModal();
      });
    });
  }

  // ===== 饮品收藏面板：我收藏 TA 送的 / TA 收藏我送的 =====
  function openDrinkFavModal() {
    var old = document.getElementById('bar-fav-mask');
    if (old) old.remove();
    var my = readDrinkFavs('my'), ta = readDrinkFavs('ta').filter(function (x){ return x && typeof x === 'object'; });
    function rows(list, which) {
      if (!list.length) return '<div class="bar-fav-empty">还没有收藏</div>';
      return list.map(function (e, i) {
        var x = drinkFavEntry(e);
        var t = x.ts ? new Date(x.ts) : null;
        var tm = t ? ((t.getMonth() + 1) + '/' + t.getDate() + ' ' + t.getHours() + ':' + (t.getMinutes() < 10 ? '0' : '') + t.getMinutes()) : '';
        return '<div class="bar-fav-item"><span class="bl-emoji">' + (x.emoji || '🍸') + '</span>' +
          '<div class="bl-main"><div class="bl-name">' + (x.name || '未命名') +
          (x.ice ? '<span class="bl-ice">' + x.ice + '</span>' : '') +
          (x.sweet ? '<span class="bl-mode">' + x.sweet + '</span>' : '') +
          '</div><div class="bl-ing">' + (x.ingredients || '') + '</div></div>' +
          (tm ? '<span class="bl-time">' + tm + '</span>' : '') +
          '<button class="bl-fav on" data-favdel="' + which + ':' + i + '">♥</button></div>';
      }).join('');
    }
    var mask = document.createElement('div');
    mask.className = 'mg-mask'; mask.id = 'bar-fav-mask';
    mask.innerHTML = '<div class="mg-panel bar-fav-panel">' +
      '<div class="mg-head"><span>饮品收藏</span><button class="mg-close">✕</button></div>' +
      '<div class="bar-fav-body">' +
      '<div class="bar-fav-sec">我收藏的 · ' + partnerName() + '送的</div>' + rows(my, 'my') +
      '<div class="bar-fav-sec">' + partnerName() + '收藏的 · 我送的</div>' + rows(ta, 'ta') +
      '</div></div>';
    document.body.appendChild(mask);
    var close = function () { try { mask.remove(); } catch (e) {} };
    mask.querySelector('.mg-close').addEventListener('click', close);
    mask.addEventListener('click', function (e) { if (e.target === mask) close(); });
    mask.querySelectorAll('[data-favdel]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        var pair = String(b.dataset.favdel).split(':');
        var list = readDrinkFavs(pair[0]);
        var item = list[Number(pair[1])];
        if (item) toggleDrinkFav(pair[0], item);
        openDrinkFavModal();
      });
    });
  }

  // ================= 原料柜面板 =================
  function openCabinet() {
    var mask = document.getElementById('bar-cab-mask');
    if (!mask) mask = buildCabinet();
    mask.hidden = false;
    renderCabinetList();
  }
  function buildCabinet() {
    var mask = document.createElement('div');
    mask.id = 'bar-cab-mask'; mask.className = 'mg-mask'; mask.hidden = true;
    mask.innerHTML = '<div class="mg-panel bar-cab-panel">' +
      '<div class="mg-head"><span>原料柜</span><button class="mg-close">✕</button></div>' +
      '<div class="bar-cab-list" id="bar-cab-list"></div>' +
      '<div class="bar-cab-foot"><button class="bar-cab-add" id="bar-cab-add">＋ 添加自定义原料</button></div></div>';
    document.body.appendChild(mask);
    mask.querySelector('.mg-close').addEventListener('click', function () { mask.hidden = true; });
    mask.addEventListener('click', function (e) { if (e.target === mask) mask.hidden = true; });
    mask.querySelector('#bar-cab-add').addEventListener('click', function () { openAddIngredientForm(); });
    return mask;
  }
  function renderCabinetList() {
    var box = document.getElementById('bar-cab-list');
    if (!box) return;
    box.innerHTML = '';
    var my = readLikes('my'), ta = ensureTaLikes();
    var mySet = {}, taSet = {};
    my.ing.forEach(function (id) { mySet[id] = 1; });
    ta.ing.forEach(function (id) { taSet[id] = 1; });
    var groups = [['base', '基底'], ['main', '主料'], ['modifier', '修饰'], ['addon', '小料']];
    groups.forEach(function (g) {
      var items = ING.filter(function (i) { return i && i.role === g[0]; });
      if (!items.length) return;
      var sec = document.createElement('div');
      sec.className = 'bar-cab-sec';
      sec.innerHTML = '<div class="bar-cab-sec-t">' + g[1] + '（' + items.length + '）</div>';
      var grid = document.createElement('div');
      grid.className = 'bar-cab-grid';
      items.forEach(function (it) {
        var b = document.createElement('button');
        var marks = (mySet[it.id] ? '<span class="bci-like me">♥</span>' : '') + (taSet[it.id] ? '<span class="bci-like ta">♥</span>' : '');
        b.className = 'bar-cab-item' + (it.removable ? ' custom' : '') + (mySet[it.id] || taSet[it.id] ? ' liked' : '');
        b.title = it.name + '（长按编辑）';
        b.innerHTML = '<span class="bci-emoji">' + ingIconHtml(it, 'bci') + '</span><span class="bci-name">' + it.name + '</span>' + marks +
          '<span class="bci-fav" title="我喜欢">♡</span>' +
          (it.removable ? '<span class="bci-del" title="删除">✕</span>' : '');
        // 长按 550ms = 编辑该原料（沿用添加自定义原料的弹窗设计）
        var lpTimer = null, lpFired = false;
        var lpCancel = function () { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } };
        b.addEventListener('pointerdown', function () {
          lpFired = false;
          lpCancel();
          lpTimer = setTimeout(function () { lpFired = true; openAddIngredientForm(it.id); }, 550);
        });
        b.addEventListener('pointerup', lpCancel);
        b.addEventListener('pointerleave', lpCancel);
        b.addEventListener('pointercancel', lpCancel);
        b.addEventListener('contextmenu', function (ev) { ev.preventDefault(); lpCancel(); openAddIngredientForm(it.id); });
        b.addEventListener('click', function (e) {
          var t = e.target;
          if (lpFired) { lpFired = false; lpCancel(); return; }
          lpCancel();
          if (t && t.classList && t.classList.contains('bci-del')) { delCustomIngredient(it.id); return; }
          if (t && t.classList && t.classList.contains('bci-fav')) { toggleLike('my', it.id); renderCabinetList(); return; }
          addIngredient(it);
          var m = document.getElementById('bar-cab-mask'); if (m) m.hidden = true;
        });
        grid.appendChild(b);
      });
      sec.appendChild(grid);
      box.appendChild(sec);
    });
  }
  function delCustomIngredient(id) {
    var it = findIng(id);
    if (!it || !it.removable) { toast('预设原料不可删除'); return; }
    ING = ING.filter(function (x) { return x.id !== id; });
    writeIngredients(ING);
    renderCabinetList();
    toast('已删除');
  }
  // ---- 自定义原料图片（沿用送礼系统的 mochiImgIngest 范式；未传回退 emoji）----
  var ingImg = '';
  var ingImgInput = null;
  function ensureIngImgInput() {
    if (ingImgInput) return ingImgInput;
    ingImgInput = document.createElement('input');
    ingImgInput.type = 'file'; ingImgInput.accept = 'image/*';
    ingImgInput.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:1;margin:0;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;';
    try { document.body.appendChild(ingImgInput); } catch (e) {}
    ingImgInput.onchange = function () {
      var f = ingImgInput.files && ingImgInput.files[0];
      ingImgInput.value = '';
      if (!f) return;
      if (String(f.type || '').indexOf('image/') !== 0) { toast('请选择图片文件'); return; }
      if (!window.mochiImgIngest) { toast('图片处理组件没加载上，请刷新页面再试'); return; }
      window.mochiImgIngest(f, { maxSide: 480, quality: 0.85, mime: 'image/jpeg', opaque: true, tag: 'bar-ing-img' }).then(function (r) {
        if (!r || r.st !== 'ok' || !r.data) { toast(window.mochiImgIngestMiss ? window.mochiImgIngestMiss(r, '原料图片') : '图片处理失败'); return; }
        ingImg = r.data;
        renderIngImgRow();
      });
    };
    return ingImgInput;
  }
  function renderIngImgRow() {
    var row = document.getElementById('ba-img-row');
    if (!row) return;
    row.innerHTML = '<div class="bar-img-prev" id="ba-img-prev">' + (ingImg ? '<img src="' + escAttr(ingImg) + '" alt="">' : '🖼️') + '</div>' +
      '<button class="bar-img-btn" id="ba-img-pick" type="button">' + (ingImg ? '换一张' : '上传图片') + '</button>' +
      (ingImg ? '<button class="bar-img-btn" id="ba-img-clear" type="button">清除</button>' : '');
    var pick = document.getElementById('ba-img-pick');
    if (pick) pick.addEventListener('click', function () {
      var inp = ensureIngImgInput();
      if (window.mochiFilePickFire) window.mochiFilePickFire(inp, { onFail: function () { toast('无法打开相册，请重试'); } });
      else inp.click();
    });
    var clr = document.getElementById('ba-img-clear');
    if (clr) clr.addEventListener('click', function () { ingImg = ''; renderIngImgRow(); });
  }
  function openAddIngredientForm(editId) {
    var edit = editId ? findIng(editId) : null;
    var mask = document.createElement('div');
    mask.className = 'mg-mask'; mask.id = 'bar-add-mask';
    var roleOpts = ['main|主料', 'base|基底', 'modifier|修饰', 'addon|小料'].map(function (p) {
      var kv = p.split('|');
      var cur = edit ? edit.role : 'main';
      return '<option value="' + kv[0] + '"' + (cur === kv[0] ? ' selected' : '') + '>' + kv[1] + '</option>';
    }).join('');
    var famOpts = [['', '（仅基底需要）'], ['tea', '茶'], ['milk', '奶'], ['coffee', '咖啡'], ['juice', '果汁'], ['soda', '气泡'], ['alcohol', '酒']].map(function (kv) {
      var cur = edit && edit.family ? edit.family : '';
      return '<option value="' + kv[0] + '"' + (cur === kv[0] ? ' selected' : '') + '>' + kv[1] + '</option>';
    }).join('');
    mask.innerHTML = '<div class="mg-panel bar-add-panel">' +
      '<div class="mg-head"><span>' + (edit ? '编辑原料' : '添加自定义原料') + '</span><button class="mg-close">✕</button></div>' +
      '<div class="bar-add-form">' +
        '<label>名称<input id="ba-name" maxlength="12" placeholder="如：柠檬" value="' + (edit ? escAttr(edit.name) : '') + '"></label>' +
        '<label>图标 emoji<input id="ba-emoji" maxlength="4" placeholder="如：🍋" value="' + (edit ? escAttr(edit.emoji || '') : '') + '"></label>' +
        '<div class="bar-img-row" id="ba-img-row"></div>' +
        '<label>颜色<input id="ba-color" type="color" value="' + (edit && edit.color ? escAttr(edit.color) : '#f7d54a') + '"></label>' +
        '<label>角色<select id="ba-role">' + roleOpts + '</select></label>' +
        '<label>基底类型<select id="ba-family">' + famOpts + '</select></label>' +
        '<label>命名后缀<input id="ba-suffix" maxlength="4" placeholder="仅基底需要，如：茶" value="' + (edit && edit.suffix ? escAttr(edit.suffix) : '') + '"></label>' +
      '</div>' +
      '<div class="bar-add-foot"><button class="bar-add-cancel">取消</button><button class="bar-add-ok">保存</button></div></div>';
    document.body.appendChild(mask);
    var close = function () { try { mask.remove(); } catch (e) {} };
    mask.querySelector('.mg-close').addEventListener('click', close);
    mask.querySelector('.bar-add-cancel').addEventListener('click', close);
    mask.addEventListener('click', function (e) { if (e.target === mask) close(); });
    ingImg = edit ? (edit.img || '') : ''; renderIngImgRow();
    mask.querySelector('.bar-add-ok').addEventListener('click', function () {
      var name = (mask.querySelector('#ba-name').value || '').trim();
      var emoji = (mask.querySelector('#ba-emoji').value || '').trim() || '🍹';
      var color = (mask.querySelector('#ba-color').value || '#cccccc').trim();
      var role = mask.querySelector('#ba-role').value;
      var family = mask.querySelector('#ba-family').value || null;
      var suffix = (mask.querySelector('#ba-suffix').value || '').trim() || null;
      if (!name) { toast('请填写名称'); return; }
      if (role === 'base' && !family) { toast('基底需要选择类型'); return; }
      if (edit) {
        edit.name = name; edit.emoji = emoji; edit.color = color; edit.role = role;
        edit.family = (role === 'base') ? family : null;
        edit.suffix = (role === 'base') ? suffix : null;
        edit.img = ingImg || '';
        // 已在槽位里的同一原料同步换新外观
        slots.forEach(function (s) { if (s.ing && s.ing.id === edit.id) { s.ing.name = name; s.ing.emoji = emoji; s.ing.color = color; s.ing.img = edit.img; } });
      } else {
        CUSTOM_SEQ++;
        ING.push({
          id: 'cus_' + Date.now().toString(36) + '_' + CUSTOM_SEQ, name: name, role: role,
          family: role === 'base' ? family : null, suffix: role === 'base' ? suffix : null,
          emoji: emoji, color: color, img: ingImg || '', unlocked: true, removable: true, temporary: false
        });
      }
      writeIngredients(ING);
      close();
      renderCabinetList();
      renderAll();
      toast(edit ? ('已保存「' + name + '」') : ('已添加原料「' + name + '」'));
    });
  }

  // ================= 选料面板（点击槽位「+」弹出；★最后一格只放基底）=================
  function hasBase() { return Object.keys(familiesSeen).length > 0; }
  function openSlotPicker(idx) {
    if (busy) return;
    var onlyBase = (idx === MAX_SLOT - 1);
    var liked = likedIngSet();
    var mask = document.createElement('div');
    mask.className = 'mg-mask'; mask.id = 'bar-pick-mask';
    var groups = onlyBase ? [['base', '基底']] : [['base', '基底'], ['main', '主料'], ['modifier', '修饰'], ['addon', '小料']];
    var html = '';
    groups.forEach(function (g) {
      var items = ING.filter(function (i) { return i && i.role === g[0] && i.unlocked !== false; });
      if (!items.length) return;
      items.sort(function (a, b) { return (liked[b.id] ? 1 : 0) - (liked[a.id] ? 1 : 0); });
      html += '<div class="bar-pick-sec"><div class="bar-pick-t">' + g[1] + '（' + items.length + '）</div><div class="bar-pick-grid">';
      items.forEach(function (it) {
        html += '<button class="bar-pick-item' + (liked[it.id] ? ' liked' : '') + '" data-id="' + escAttr(it.id) + '">' +
          '<span class="bpi-ico">' + ingIconHtml(it, 'bpi') + '</span>' +
          '<span class="bpi-name">' + (liked[it.id] ? '♥' : '') + escAttr(it.name) + '</span></button>';
      });
      html += '</div></div>';
    });
    mask.innerHTML = '<div class="mg-panel bar-pick-panel">' +
      '<div class="mg-head"><span>' + (onlyBase ? '选择基底' : '添加原料') + '</span><button class="mg-close">✕</button></div>' +
      (onlyBase ? '<div class="bar-pick-note">最后一格固定放基底（茶 / 奶 / 咖啡 / 果汁 / 气泡 / 酒），饮品必须有基底才能调制。</div>'
                : '<div class="bar-pick-note">想放什么放什么，同一种原料连点会叠成 ×N。</div>') +
      '<div class="bar-pick-list">' + html + '</div></div>';
    document.body.appendChild(mask);
    var close = function () { try { mask.remove(); } catch (e) {} };
    mask.querySelector('.mg-close').addEventListener('click', close);
    mask.addEventListener('click', function (e) { if (e.target === mask) close(); });
    Array.prototype.forEach.call(mask.querySelectorAll('.bar-pick-item'), function (b) {
      b.addEventListener('click', function () {
        var it = findIng(b.getAttribute('data-id'));
        close();
        if (it) addIngredient(it);
      });
    });
  }
  function bindPicker() { /* 旧下拉已废弃，保留空实现兜底 */ }

  // ================= 纪念日特调 =================
  function annivToday() { try { return window.mochiAnnivToday ? window.mochiAnnivToday() : null; } catch (e) { return null; } }
  function renderSpecial() {
    var box = document.getElementById('bar-special');
    if (!box) return;
    var kind = annivToday();
    if (!kind) { box.hidden = true; return; }
    var label = kind === 'heart' ? '今日特调 · 纪念日' : '今日特调 · 节日';
    box.hidden = false;
    box.innerHTML = '<span class="bar-sp-ico">' + (kind === 'heart' ? '❤️' : '🎉') + '</span>' +
      '<span class="bar-sp-t">' + label + '</span><button class="bar-sp-btn" id="bar-sp-btn">调制今日特调</button>';
    var btn = box.querySelector('#bar-sp-btn');
    if (btn) btn.addEventListener('click', function () { specialCup(kind); });
  }
  function specialCup(kind) {
    resetCup();
    var recipe = kind === 'heart' ? ['rose', 'black_tea', 'lychee'] : ['osmanthus', 'black_tea', 'honey'];
    recipe.forEach(function (id) {
      var it = findIng(id);
      if (it) { if (it.family) familiesSeen[it.family] = 1; slots.push({ ing: clone(it), count: 1 }); }
    });
    slots.forEach(function (s) { if (s.ing) s.ing.count = s.count; });
    specialKind = kind;
    refreshName(); renderAll();
    brew().then(function () { renderAll(); });
  }

  // ================= 页面创建与挂载 =================
  var page = null;
  function buildPage() {
    if (page) return page;
    page = document.createElement('div');
    page.className = 'page'; page.id = 'page-bar'; page.hidden = true;
    page.innerHTML =
      '<div class="chat-head">' +
        '<span class="ch-back" id="bar-back"><svg viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></span>' +
        '<span class="ch-name">吧台</span>' +
        '<span class="bar-cab-btn" id="bar-log-btn">📋 调制记录</span>' +
        '<span class="bar-cab-btn" id="bar-fav-btn">❤️ 收藏</span>' +
        '<span class="bar-cab-btn" id="bar-cab-btn">🧺 原料柜</span>' +
      '</div>' +
      '<div class="bar-scroll">' +
        '<div class="bar-special" id="bar-special" hidden></div>' +
        '<div class="bar-cold-hint" id="bar-cold-hint" hidden></div>' +
        '<div class="bar-stage"><canvas id="bar-canvas"></canvas></div>' +
        '<div class="bar-thinking" id="bar-thinking" hidden></div>' +
        '<div class="bar-name-row">' +
          '<div class="bar-name" id="bar-name">—</div>' +
          '<div class="bar-name-btns">' +
            '<button class="bar-mini" id="bar-reroll">✨ 取名</button>' +
            '<button class="bar-mini" id="bar-edit">编辑</button>' +
          '</div>' +
        '</div>' +
        '<div class="bar-slots" id="bar-slots"></div>' +
        '<div class="bar-ing-hint" id="bar-ing-hint" hidden></div>' +
        '<div class="bar-actions">' +
          '<button class="bar-btn ghost" id="bar-random">❤️ 帮你调制</button>' +
          '<button class="bar-btn solid" id="bar-send">🍸 调制并发送</button>' +
        '</div>' +
      '</div>';
    // 插到花园页之后（与其它 .page 同组、位于 .tabbar 之前）。
    // 注意：appendChild 到 .phone 末尾会落在 .tabbar 之后，底部导航会被顶到页面顶部（实测 top 44px）。
    var home = document.getElementById('page-garden');
    if (home && home.parentNode) home.parentNode.insertBefore(page, home.nextSibling);
    else document.body.appendChild(page);
    canvasEl = page.querySelector('#bar-canvas');
    bindPage();
    bindPicker();
    return page;
  }
  function bindPage() {
    var back = page.querySelector('#bar-back'); if (back) back.addEventListener('click', closeBar);
    var cab = page.querySelector('#bar-cab-btn'); if (cab) cab.addEventListener('click', openCabinet);
    var logBtn = page.querySelector('#bar-log-btn'); if (logBtn) logBtn.addEventListener('click', openLogModal);
    var favBtn = page.querySelector('#bar-fav-btn');
    if (favBtn) favBtn.addEventListener('click', function () {
      // 总收藏里的「调制」分类；未加载收藏模块时退回吧台自己的小面板。
      if (typeof window.openFavDrinks === 'function') window.openFavDrinks('my');
      else openDrinkFavModal();
    });
    var reroll = page.querySelector('#bar-reroll');
    if (reroll) reroll.addEventListener('click', function () { randomName(); });
    var edit = page.querySelector('#bar-edit'); if (edit) edit.addEventListener('click', renameDrink);
    var rand = page.querySelector('#bar-random'); if (rand) rand.addEventListener('click', randomCup);
    var send = page.querySelector('#bar-send'); if (send) send.addEventListener('click', brewThenAsk);
  }
  function buildStyleRow() {
    var row = document.getElementById('bar-style-row');
    if (!row || !window.BarNames) return;
    var items = [['auto', '抽象池']].concat(window.BarNames.order.map(function (k) { return [k, window.BarNames.labels[k]]; }));
    row.innerHTML = '';
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.className = 'bar-style-pill' + (it[0] === style ? ' sel' : '');
      b.textContent = it[1];
      b.addEventListener('click', function () {
        if (fusedLock) { toast('固定搭配的名字已锁死'); return; }
        style = it[0];
        row.querySelectorAll('.bar-style-pill').forEach(function (x) { x.classList.remove('sel'); });
        b.classList.add('sel');
        if (manualName) return;
        currentName = pickAbstract(style); renderName();
      });
      row.appendChild(b);
    });
  }
  function renameDrink() {
    if (!window.openModal) return;
    var ctl = window.openModal('给这杯起个名字', currentName, function (v) {
      var s = (v || '').trim();
      if (!s) { if (ctl && ctl.hint) ctl.hint('名字不能为空'); return; }
      manualName = s.slice(0, 16); currentName = manualName; renderName();
    }, { maxlength: 16 });
    if (ctl && ctl.hint) ctl.hint('手动命名后，「换一个」不再自动覆盖');
  }

  function openBar() {
    buildPage();
    bindPicker();
    document.querySelectorAll('.page').forEach(function (p) { p.hidden = true; });
    page.hidden = false;
    renderSpecial();
    ensureStage();
    if (stage && stage.resize) { try { stage.resize(); } catch (e) {} }
    renderAll();
    window.__barOpen = true;
    maybeColdAdvice();   // 经期窗口 → TA 提醒少喝冰（每天一次）
  }
  function closeBar() {
    document.querySelectorAll('.page').forEach(function (p) { p.hidden = true; });
    var home = document.getElementById('page-phone');
    if (home) home.hidden = false;
    window.__barOpen = false;
  }

  function mount() {
    var icon = document.querySelector('.app[data-app="bar"]');
    if (icon) icon.addEventListener('click', function () {
      var editing = Array.from(document.querySelectorAll('.app-grid')).some(function (g) { return g.classList.contains('editing'); });
      if (editing) return;
      openBar();
    });
    try { window.addEventListener('resize', function () { if (window.__barOpen && stage && stage.resize) stage.resize(); }); } catch (e) {}
    try { document.addEventListener('mochi-fg-resume', function () { if (window.__barOpen && stage && stage.resize) { try { stage.resize(); } catch (e) {} } }); } catch (e) {}
    try {
      document.addEventListener('contact-switched', function () { try { renderAll(); } catch (e) {} });
      document.addEventListener('contact-renamed', function () { try { renderAll(); } catch (e) {} });
    } catch (e) {}
    // TA 概率自行送饮
    try { document.addEventListener('mochi-fg-resume', function () { try { taSpontaneousGift(); } catch (e) {} }); } catch (e) {}
    try { setInterval(function () { try { taSpontaneousGift(); } catch (e) {} }, 300000); } catch (e) {}
    try { setTimeout(function () { try { taSpontaneousGift(); } catch (e) {} }, 6000); } catch (e) {}
    // 2026-12-18：经期特调（经期中每天随机时段掷一次概率）
    try { document.addEventListener('mochi-fg-resume', function () { try { periodSpecialTick(); } catch (e) {} }); } catch (e) {}
    try { document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { try { periodSpecialTick(); } catch (e) {} } }); } catch (e) {}
    try { setInterval(function () { try { periodSpecialTick(); } catch (e) {} }, 60000); } catch (e) {}
    try { setTimeout(function () { try { periodSpecialTick(); } catch (e) {} }, 8000); } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();

  // 调试出口
  window.__bar = {
    open: openBar, close: closeBar, add: addIngredient, reset: resetCup,
    random: randomCup, send: sendToChat, brew: brew, slots: function () { return slots; },
    refreshName: refreshName, cabinet: openCabinet, log: openLogModal, logData: readLog,
    ask: brewThenAsk, ice: function (v) { if (v) iceChoice = v; return iceChoice; },
    hint: function () { var e = document.getElementById('bar-ing-hint'); return e ? e.textContent : ''; },
    pick: openSlotPicker, hasBase: hasBase,
    recipe: recipeText, recipeList: recipeList,
    coldProb: coldProb, coldWindow: coldWindow, pickIce: pickIce, season: function () { return SEASON_NAME[seasonIdx()]; },
    moodScore: moodScore, likes: readLikes, toggleLike: toggleLike, taLikes: ensureTaLikes,
    drinkFavs: readDrinkFavs, toggleDrinkFav: toggleDrinkFav, favPanel: openDrinkFavModal, taFavProb: taFavProb,
    seasonCold: seasonCold, periodCold: periodCold,
    taGift: taSpontaneousGift, advice: maybeColdAdvice, simulate: simulateCup,
    box: function () { return boxRead(); }, boxMeta: window.drinkBoxMeta, boxClaim: window.drinkBoxMarkClaimed, boxReply: window.drinkBoxAttachReply
  };
})();
