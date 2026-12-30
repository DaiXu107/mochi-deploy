/* ===== 冰箱（fridge.js）=====
   · 视觉：fridge/index.html（三维对开门冰箱，程序化建模，无外部资产）
   · 玩法：加号＝预计补货 → 「去补货」出清单 → 发给 TA 补 / 我自己补（清单都进聊天）
   · 联系人也可能自己列清单补货，或邀你一起去
   · 数据按联系人桌面隔离；与三维页用 postMessage 同步
*/
(function () {
  'use strict';
  var DAY = 86400000;

  // 与 fridge/src/food.js 的 id / 上限 / 单位一致
  var ITEMS = [
    { id: 'milk', n: '鲜牛奶', u: '瓶', max: 4, shelf: 7 },
    { id: 'water', n: '矿泉水', u: '瓶', max: 6, shelf: 180 },
    { id: 'juice', n: '橙汁', u: '盒', max: 4, shelf: 10 },
    { id: 'soda', n: '气泡水', u: '罐', max: 6, shelf: 60 },
    { id: 'yogurt', n: '原味酸奶', u: '杯', max: 6, shelf: 14 },
    { id: 'eggs', n: '鲜鸡蛋', u: '盒', max: 2, shelf: 21 },
    { id: 'butter', n: '淡味黄油', u: '块', max: 3, shelf: 30 },
    { id: 'cheese', n: '高达芝士', u: '块', max: 3, shelf: 30 },
    { id: 'leftovers', n: '保鲜餐盒', u: '盒', max: 4, shelf: 3 },
    { id: 'bread', n: '全麦面包', u: '袋', max: 2, shelf: 4 },
    { id: 'watermelon', n: '小西瓜', u: '个', max: 1, shelf: 7 },
    { id: 'banana', n: '香蕉', u: '把', max: 3, shelf: 5 },
    { id: 'cucumber', n: '黄瓜', u: '份', max: 4, shelf: 5 },
    { id: 'apple', n: '红苹果', u: '个', max: 6, shelf: 14 },
    { id: 'tomato', n: '小番茄', u: '份', max: 8, shelf: 7 },
    { id: 'broccoli', n: '西兰花', u: '颗', max: 3, shelf: 5 },
    { id: 'carrot', n: '胡萝卜', u: '把', max: 4, shelf: 14 },
    { id: 'blueberry', n: '蓝莓', u: '盒', max: 4, shelf: 5 },
    { id: 'dumplings', n: '速冻饺子', u: '盒', max: 3, shelf: 90 },
    { id: 'icecream', n: '香草冰淇淋', u: '桶', max: 2, shelf: 120 },
    { id: 'pizza', n: '速冻披萨', u: '盒', max: 3, shelf: 90 },
    { id: 'fries', n: '冷冻薯条', u: '袋', max: 3, shelf: 120 },
    { id: 'buns', n: '小笼包', u: '盒', max: 3, shelf: 90 },
    { id: 'salmon', n: '三文鱼排', u: '块', max: 2, shelf: 45 },
    { id: 'shrimp', n: '鲜冻虾仁', u: '盒', max: 3, shelf: 60 },
    // 2026-12-18：同步 3D 页 37 类食材——新增 9 类（薯片/奶酪棒/哈密瓜/草莓/樱桃/杨桃/火锅底料/肉排/炸虾球）
    // 以及之前只存在于 3D 页的 3 类（鸡翅/青豆/玉米粒）
    { id: 'chips', n: '原味薯片', u: '袋', max: 3, shelf: 90 },
    { id: 'cheeseSticks', n: '奶酪棒', u: '袋', max: 3, shelf: 21 },
    { id: 'cantaloupe', n: '哈密瓜', u: '个', max: 1, shelf: 7 },
    { id: 'strawberry', n: '草莓', u: '盒', max: 3, shelf: 3 },
    { id: 'cherry', n: '樱桃', u: '盒', max: 3, shelf: 4 },
    { id: 'starfruit', n: '杨桃', u: '个', max: 3, shelf: 5 },
    { id: 'hotpot', n: '火锅底料', u: '袋', max: 3, shelf: 120 },
    { id: 'meat', n: '冷鲜肉排', u: '盘', max: 3, shelf: 30 },
    { id: 'friedShrimp', n: '炸虾球', u: '盒', max: 3, shelf: 90 },
    { id: 'chicken', n: '冷冻鸡翅', u: '袋', max: 3, shelf: 90 },
    { id: 'peas', n: '速冻青豆', u: '袋', max: 3, shelf: 120 },
    { id: 'corn', n: '甜玉米粒', u: '袋', max: 3, shelf: 120 }
  ];
  var byId = {};
  ITEMS.forEach(function (it) { byId[it.id] = it; });
  function customs() { try { var raw = rd('fridge-custom', null) || []; return Array.isArray(raw) ? raw : []; } catch (e) { return []; } }
  function syncCustom() {
    customs().forEach(function (c) {
      var b = ITEMS.filter(function (x) { return x.id === c.base; })[0];
      if (!b || !c.id) return;
      byId[c.id] = { id: c.id, n: c.name || '自定义', u: c.unit || b.u, max: Math.max(1, Math.min(9, c.max || 3)), shelf: 7 };
    });
  }
  function allItems() { syncCustom(); var out = ITEMS.slice(); customs().forEach(function (c) { if (byId[c.id]) out.push(byId[c.id]); }); return out; }

  function $(id) { return document.getElementById(id); }
  function store() { try { return (window.activeStore && window.activeStore()) || null; } catch (e) { return null; } }
  function rd(k, d) { try { var s = store(); var v = s && s.get(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function wr(k, v) { try { var s = store(); s && s.set(k, JSON.stringify(v)); } catch (e) {} }
  function partner() {
    try { var s = store(); var n = s && (s.get('lbl-partner') || s.get('cs-lbl-partner')); if (n) return String(n).slice(0, 12); } catch (e) {}
    return 'TA';
  }
  function cid() { return window.__activeCid || 'default'; }
  function say(text) {
    try {
      if (window.chatAppendDeskTextTo) { window.chatAppendDeskTextTo(cid(), text); return; }
      if (window.chatAppendToDeskMsg) { window.chatAppendToDeskMsg(cid(), text, { side: 'in' }); }
    } catch (e) {}
  }
  function toast(msg) {
    var el = $('fr-toast');
    if (!el) { el = document.createElement('div'); el.id = 'fr-toast'; el.className = 'fr-toast'; document.body.appendChild(el); }
    el.textContent = msg;
    requestAnimationFrame(function () { el.classList.add('show'); });
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  // ---------- 库存 ----------
  function stock() {
    var raw = rd('fridge-stock', null) || {};
    var out = {};
    allItems().forEach(function (it) {
      var v = raw[it.id];
      var q = v && typeof v.q === 'number' ? v.q : 0;
      out[it.id] = { q: Math.max(0, Math.min(it.max, Math.round(q))), t: (v && v.t) || 0 };
    });
    return out;
  }
  function saveStock(s) { wr('fridge-stock', s); }
  function seed() {
    var s = stock();
    if (!ITEMS.every(function (it) { return s[it.id].q === 0; })) return s;
    var init = { milk: 3, water: 4, juice: 2, soda: 4, yogurt: 4, eggs: 1, cheese: 2, bread: 1, apple: 4, tomato: 5, blueberry: 2, carrot: 3, cucumber: 2, dumplings: 2, icecream: 1, buns: 2, shrimp: 2, salmon: 1, fries: 1 };
    Object.keys(init).forEach(function (k) { if (byId[k]) s[k] = { q: init[k], t: Date.now() - Math.random() * 3 * DAY }; });
    saveStock(s);
    return s;
  }
  // 2026-12-18：新增 12 类食材一次性上架——给默认初始库存（沿用 3D 页 FOOD_TYPES 的 initial 值），
  // 让新建模打开冰箱就能看到；写了 fridge-seed-v2 标记，只跑一次（老库里这些项都是 0 才补）
  function seedNewItems() {
    try {
      var s = store(); if (!s) return;
      if (s.get('fridge-seed-v2') === '1') return;
      var st = stock();
      var init = { chips: 2, cheeseSticks: 2, cantaloupe: 1, strawberry: 2, cherry: 2, starfruit: 2, hotpot: 2, meat: 2, friedShrimp: 2, chicken: 2, peas: 2, corn: 2 };
      Object.keys(init).forEach(function (k) { if (byId[k] && st[k] && st[k].q === 0) st[k] = { q: init[k], t: Date.now() }; });
      saveStock(st);
      s.set('fridge-seed-v2', '1');
    } catch (e) {}
  }
  function daysLeft(it, st) {
    if (!st.q || !st.t) return null;
    return it.shelf - Math.floor((Date.now() - st.t) / DAY);
  }
  function planGet() {
    var raw = rd('fridge-plan', null) || {};
    var out = {};
    Object.keys(raw).forEach(function (k) { if (byId[k] && raw[k] > 0) out[k] = Math.min(raw[k], byId[k].max); });
    return out;
  }
  function planSave(p) { wr('fridge-plan', p); }
  function tripGet() { var t = rd('fridge-trip', null); return t && t.by === 'ta' && t.items && t.items.length ? t : null; }
  function tripSave(t) { wr('fridge-trip', t); }

  // 让 TA 补货：当天随机时间点再去，不一发清单就出小票
  var ASK_LINES = [
    '记得给冰箱补货哦',
    '冰箱清单发你啦，今天记得补上',
    '有空帮我补下冰箱～清单在上面',
    '别忘了冰箱补货这件事',
    '冰箱空了一半，清单给你了，记得买',
    '今天记得按清单补一下冰箱'
  ];
  var BACK_LINES = [
    '我补货回来啦，看看还有没有缺什么。',
    '补货回来啦，冰箱塞好了，你检查一下～',
    '买回来了，照清单放好了，看看还缺不缺。',
    '补货回来咯，东西都进冰箱了。',
    '回来啦，清单上的都买齐了，你看看还差什么。',
    '这趟补货完成，冰箱满了一点，还要不要再加点？'
  ];
  function pendingGet() { var p = rd('fridge-pending', null); return p && p.items && p.items.length ? p : null; }
  function pendingSave(p) { wr('fridge-pending', p); }
  function scheduleAt() {
    var now = new Date();
    var dayEnd = new Date(now); dayEnd.setHours(22, 55, 0, 0);
    var min = now.getTime() + 20 * 60000;
    if (min > dayEnd.getTime() - 10 * 60000) return now.getTime() + 10 * 60000;
    var t = min + Math.random() * (dayEnd.getTime() - min);
    return Math.floor(t);
  }
  function saySilent(text) {
    try { if (window.chatAppendDeskRec) window.chatAppendDeskRec(cid(), { side: 'in', text: text, silent: true, ts: Date.now() }); else say(text); } catch (e) {}
  }
  function sayOut(text) {
    try { if (window.chatAppendDeskRec) window.chatAppendDeskRec(cid(), { side: 'out', text: text, ts: Date.now() }); } catch (e) {}
  }
  function flushPending() {
    var p = pendingGet();
    if (!p || Date.now() < p.at) return false;
    pendingSave(null);
    applyItems(p.items);
    say(partner() + BACK_LINES[Math.floor(Math.random() * BACK_LINES.length)]);
    setTimeout(function () { sendReceipt(p.items, 'in'); }, 600);
    push(); syncBadge();
    return true;
  }


  function payload() {
    var s = stock();
    var out = {};
    allItems().forEach(function (it) {
      var st = s[it.id];
      var dl = daysLeft(it, st);
      out[it.id] = { q: st.q, dl: dl == null ? null : dl, shelf: it.shelf };
    });
    var r = rd('fridge-req', null);
    var t = tripGet();
    return {
      type: 'mochi:fridge-stock',
      stock: out,
      plan: planGet(),
      trip: t ? { by: 'ta', items: t.items.map(function (x) { return { id: x.id, q: x.q, name: byId[x.id] ? byId[x.id].n : x.name, unit: byId[x.id] ? byId[x.id].u : x.unit }; }) } : null,
      req: (r && byId[r.id]) ? { id: r.id, name: byId[r.id].n, emoji: emojiOf(r.id), who: partner() } : null
    };
  }
  function emojiOf(id) {
    var m = { milk: '🥛', water: '💧', juice: '🧃', soda: '🥤', eggs: '🥚', cheese: '🧀', apple: '🍎', tomato: '🍅', blueberry: '🫐', carrot: '🥕', dumplings: '🥟', buns: '🧆', icecream: '🍦', shrimp: '🍤', salmon: '🐟', bread: '🍞', banana: '🍌', cucumber: '🥒', watermelon: '🍉', broccoli: '🥦', butter: '🧈', pizza: '🍕', fries: '🍟', yogurt: '🥣', leftovers: '🍱', chips: '🥔', cheeseSticks: '🧀', cantaloupe: '🍈', strawberry: '🍓', cherry: '🍒', starfruit: '⭐', hotpot: '🍲', meat: '🥩', friedShrimp: '🍤', chicken: '🍗', peas: '🟢', corn: '🌽' };
    return m[id] || '🧺';
  }
  function push() { try { if (frame && frame.contentWindow) frame.contentWindow.postMessage(payload(), '*'); } catch (e) {} }

  function change(id, delta) {
    var it = byId[id]; if (!it) return;
    var s = stock();
    var before = s[id].q;
    s[id].q = Math.max(0, Math.min(it.max, before + delta));
    if (delta > 0 && before === 0) s[id].t = Date.now();
    saveStock(s);
    var log = rd('fridge-log', []);
    log.unshift({ ts: Date.now(), act: delta > 0 ? 'add' : 'take', id: id, q: Math.abs(s[id].q - before) });
    wr('fridge-log', log.slice(0, 120));
    var r = rd('fridge-req', null);
    if (r && r.id === id && s[id].q >= 2) {
      wr('fridge-req', null);
      say('收到，' + it.n + '我放冰箱了，谢谢你。');
    }
    syncBadge();
  }


  // ---------- 小票（兔咪超市）----------
  // 单价按日常超市水平
  var PRICE = { milk: 5.9, water: 2.0, juice: 9.9, soda: 4.5, yogurt: 3.5, eggs: 12.9, butter: 18.9, cheese: 23.9, leftovers: 3.0, bread: 9.9, watermelon: 19.9, banana: 8.9, cucumber: 3.9, apple: 2.5, tomato: 6.9, broccoli: 6.5, carrot: 3.5, blueberry: 15.9, dumplings: 16.9, icecream: 25.9, pizza: 29.9, fries: 13.9, buns: 15.9, salmon: 35.9, shrimp: 39.9, chips: 5.9, cheeseSticks: 12.9, cantaloupe: 15.9, strawberry: 19.9, cherry: 25.9, starfruit: 8.9, hotpot: 15.9, meat: 29.9, friedShrimp: 22.9, chicken: 19.9, peas: 8.9, corn: 8.9 };
  var LOGO_SRC = 'data:image/png;base64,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';
  var SPECIAL = ['0306', '5201314', '1016', '418', '999', '888', '520', '1314', '233', '666'];

  var logoImg = null, logoReady = false;
  function loadLogo() {
    if (logoImg) return;
    logoImg = new Image();
    logoImg.onload = function () { logoReady = true; };
    logoImg.src = LOGO_SRC;
  }
  loadLogo();

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function money(n) { return (Math.round(n * 100) / 100).toFixed(2); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function pickUnique(n) {
    var a = SPECIAL.slice(), out = [];
    while (out.length < n && a.length) out.push(a.splice(Math.floor(Math.random() * a.length), 1)[0]);
    return out;
  }

  // 上下锯齿纸边（对齐参考稿：齿深 20，齿距约 3% 宽）
  function zigzagPath(g, x0, x1, top, bottom, depth) {
    var teeth = Math.max(6, Math.round((x1 - x0) / (depth * 2.2)));
    var step = (x1 - x0) / teeth;
    g.beginPath();
    g.moveTo(x0, top + depth);
    for (var i = 0; i < teeth; i++) {
      var xa = x0 + step * i, xb = x0 + step * (i + 1);
      g.lineTo((xa + xb) / 2, top);
      g.lineTo(xb, top + depth);
    }
    g.lineTo(x1, bottom - depth);
    for (var k = teeth; k > 0; k--) {
      var xc = x0 + step * k, xd = x0 + step * (k - 1);
      g.lineTo((xc + xd) / 2, bottom);
      g.lineTo(xd, bottom - depth);
    }
    g.closePath();
  }

  // 画在给定画布上；返回内容结束的 y
  function drawReceipt(g, items, W) {
    var now = new Date();
    var dateStr = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
    var timeStr = pad2(now.getHours()) + ':' + pad2(now.getMinutes());
    var serial = 'TM' + now.getFullYear() + pad2(now.getMonth() + 1) + pad2(now.getDate()) + '-' + pick(SPECIAL) + pick(SPECIAL).slice(0, 2);
    var barNo = pickUnique(3).join(' ');
    syncCustom();
    var paid = items.reduce(function (n, x) { return n + (PRICE[x.id] || 9.9) * (x.q || 0); }, 0);
    var count = items.reduce(function (n, x) { return n + (x.q || 0); }, 0);
    var discount = Math.min(3, Math.round(paid * 0.05 * 100) / 100);
    var finalPay = Math.max(0, paid - discount);

    var pad = 62, left = pad, right = W - pad;
    var y = 150;
    g.fillStyle = '#000'; g.textBaseline = 'alphabetic';


    // 品牌
    if (logoReady && logoImg && logoImg.naturalWidth) {
      g.save(); g.filter = 'grayscale(1) contrast(1.2)';
      g.drawImage(logoImg, W / 2 - 88, y - 78, 176, 176);
      g.restore();
      y += 176;
    }
    g.textAlign = 'center';
    g.font = '900 60px "Songti SC","SimSun",serif';
    g.fillStyle = '#000';
    g.fillText('兔咪超市', W / 2, y); y += 34;
    g.font = '800 20px Consolas, "SFMono-Regular", monospace';
    g.fillText('T U M I   M A R K E T', W / 2, y); y += 54;

    // slogan（反白、轻微倾斜）
    g.save();
    g.translate(W / 2, y - 12);
    g.rotate(-1.5 * Math.PI / 180);
    g.font = '700 22px "Songti SC","SimSun",serif';
    var sw = g.measureText('新鲜每一天，兔咪在身边').width + 40;
    g.fillRect(-sw / 2, -26, sw, 40);
    g.fillStyle = '#fff'; g.textAlign = 'center';
    g.fillText('新鲜每一天，兔咪在身边', 0, 4);
    g.restore(); g.fillStyle = '#000';
    y += 54;

    // 标题
    g.font = '800 26px "Songti SC","SimSun",serif';
    var tw = g.measureText('购 物 小 票').width;
    g.textAlign = 'center'; g.fillText('购 物 小 票', W / 2, y);
    g.lineWidth = 4; g.beginPath();
    g.moveTo(pad, y - 10); g.lineTo(W / 2 - tw / 2 - 24, y - 10); g.stroke();
    g.beginPath(); g.moveTo(W / 2 + tw / 2 + 24, y - 10); g.lineTo(W - pad, y - 10); g.stroke();
    y += 50;

    // 头信息
    g.font = '22px Consolas, "SFMono-Regular", monospace';
    function row2(a, b) {
      g.textAlign = 'left'; g.fillText(a, left, y);
      g.textAlign = 'right'; g.fillText(b, right, y);
      y += 34;
    }
    row2('单号：' + serial, '收银台：' + pad2(Math.floor(Math.random() * 8) + 1));
    row2('日期：' + dateStr, '时间：' + timeStr);
    row2('收银员：' + pad2(Math.floor(Math.random() * 90) + 10), '会员：尾号 ' + pick(SPECIAL));
    g.textAlign = 'left'; g.fillText('门店：兔咪超市·春日社区店', left, y); y += 24;

    function rule(dbl) {
      g.save(); if (!dbl) g.setLineDash([9, 9]); g.lineWidth = dbl ? 3 : 2;
      g.beginPath(); g.moveTo(pad, y); g.lineTo(W - pad, y); g.stroke(); g.restore();
      y += 42;
    }
    rule(false);

    // 商品
    g.font = '20px Consolas, "SFMono-Regular", monospace'; g.fillStyle = 'rgba(0,0,0,.62)';
    g.textAlign = 'left'; g.fillText('商品名称', left, y);
    g.textAlign = 'right'; g.fillText('金额', right, y);
    g.fillStyle = '#000'; y += 38;
    items.forEach(function (x) {
      var it = byId[x.id] || { n: x.name || x.id, u: x.unit || '' };
      var price = PRICE[x.id] || 0;
      var sub = price * (x.q || 0);
      g.textAlign = 'left'; g.font = '700 26px Consolas, "SFMono-Regular", monospace';
      g.fillText(it.n + (it.u ? ' ' + x.q + it.u : ''), left, y);
      g.textAlign = 'right'; g.font = '26px Consolas, "SFMono-Regular", monospace';
      g.fillText(money(sub), right, y);
      y += 32;
      g.textAlign = 'left'; g.font = '20px Consolas, "SFMono-Regular", monospace';
      g.fillStyle = 'rgba(0,0,0,.62)';
      g.fillText((x.q || 0) + ' × ' + money(price), left, y);
      g.fillStyle = '#000';
      y += 38;
    });

    rule(false);

    // 合计
    g.font = '24px Consolas, "SFMono-Regular", monospace';
    g.textAlign = 'left'; g.fillText('商品件数', left, y);
    g.textAlign = 'right'; g.fillText(count + ' 件', right, y); y += 34;
    g.textAlign = 'left'; g.fillText('商品合计', left, y);
    g.textAlign = 'right'; g.fillText('¥' + money(paid), right, y); y += 34;
    g.textAlign = 'left'; g.fillStyle = '#000'; g.fillText('会员优惠', left, y);
    g.textAlign = 'right'; g.fillText('−¥' + money(discount), right, y); y += 44;
    g.textAlign = 'left'; g.font = '800 34px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('实付合计', left, y);
    g.textAlign = 'right'; g.font = '900 54px Consolas, "SFMono-Regular", monospace';
    var payTxt = money(finalPay);
    var payW = g.measureText(payTxt).width;
    g.fillText(payTxt, right, y);
    g.font = '900 27px Consolas, monospace';
    g.textAlign = 'right';
    g.fillText('¥', right - payW - 12, y);
    y += 34;

    rule(false);

    // 支付
    g.font = '22px Consolas, "SFMono-Regular", monospace';
    g.textAlign = 'left'; g.fillText('微信支付', left, y);
    g.textAlign = 'right'; g.fillText('¥' + money(finalPay), right, y); y += 36;
    g.textAlign = 'left'; g.fillText('找零', left, y);
    g.textAlign = 'right'; g.fillText('¥0.00', right, y); y += 46;

    // 条形码
    var bx = pad + 8, bw = W - pad * 2 - 16, bh = 108;
    var cx = bx;
    while (cx < bx + bw) {
      var w = [2, 3, 4, 5, 7, 3, 2, 6, 4][Math.floor(Math.random() * 9)];
      g.fillRect(cx, y, w, bh);
      cx += w + 2 + Math.floor(Math.random() * 4);
    }
    y += bh + 26;
    g.font = '20px Consolas, "SFMono-Regular", monospace'; g.textAlign = 'center';
    g.fillStyle = '#000';
    g.fillText(barNo.replace(/ /g, '  '), W / 2, y); y += 56;

    // 页脚
    g.font = '900 34px "PingFang SC","Microsoft YaHei",sans-serif';
    g.fillText('谢谢惠顾 · 欢迎再次光临', W / 2, y); y += 36;
    g.font = '20px Consolas, "SFMono-Regular", monospace';
    g.fillStyle = 'rgba(0,0,0,.62)';
    g.fillText('请妥善保管小票，退换货请于七日内办理', W / 2, y); y += 30;
    g.fillText('客服热线：400-' + pick(SPECIAL).slice(0, 3) + '-520', W / 2, y);

    return y;
  }

  // 画一张小票（两遍：先量高度，再按高度画），返回 dataURL
  function receiptImg(items) {
    var W = 760;
    var probe = document.createElement('canvas');
    probe.width = W; probe.height = 2400;
    var pg = probe.getContext('2d');
    var endY = drawReceipt(pg, items, W);
    var H = Math.ceil(endY + 90 + 30);

    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var g = cv.getContext('2d');
    var px0 = 8, px1 = W - 8, top = 10, bottom = H - 10, depth = 20;

    // 纸张硬阴影（参考稿：右下偏移、无模糊）
    zigzagPath(g, px0, px1, top, bottom, depth);
    g.save(); g.translate(24, 32); g.fillStyle = 'rgba(0,0,0,.13)'; g.fill(); g.restore();

    // 纸面
    zigzagPath(g, px0, px1, top, bottom, depth);
    g.fillStyle = '#ffffff'; g.fill();

    // 纸纹（细噪点）
    g.save();
    g.beginPath(); zigzagPath(g, px0, px1, top, bottom, depth); g.clip();
    g.fillStyle = 'rgba(0,0,0,.05)';
    for (var i = 0; i < 1400; i++) {
      g.fillRect(px0 + Math.random() * (px1 - px0), top + Math.random() * (bottom - top), 1, 1);
    }
    g.restore();

    drawReceipt(g, items, W);
    return cv.toDataURL('image/png');
  }

  // 发一张小票到聊天（一条裸图消息）
  function sendReceipt(items, side) {
    try {
      if (!window.chatAppendDeskRec) { window.__fridgeLastErr = 'no-api'; setTimeout(function () { sendReceipt(items, side); }, 900); return; }
      var img = receiptImg(items);
      var rec = { side: side === 'in' ? 'in' : 'out', type: 'image', bare: 1, text: img, ts: Date.now() };
      if (window.chatAppendDeskRec) window.chatAppendDeskRec(cid(), rec);
      else if (window.chatAppendToDeskMsg) window.chatAppendToDeskMsg(cid(), '[小票]', { side: side });
      window.__fridgeLastErr = 'ok:' + rec.text.length;
    } catch (e) { window.__fridgeLastErr = 'err:' + e.message; }
  }

  function listText(items) {
    return items.map(function (x) {
      var it = byId[x.id] || {};
      return '· ' + (it.n || x.name || x.id) + ' ×' + x.q + (it.u || x.unit || '');
    }).join('\n');
  }
  function applyItems(items) {
    items.forEach(function (x) { if (byId[x.id]) change(x.id, Math.max(0, x.q | 0)); });
  }

  // ---------- 联系人的主动行为 ----------
  function tick(force) {
    var last = rd('fridge-last', 0) || 0;
    if (!force && Date.now() - last < 90 * 60000) return;
    wr('fridge-last', Date.now());
    if (!force && Math.random() < 0.3) return;

    var s = stock();
    var has = ITEMS.filter(function (it) { return s[it.id].q > 0; });
    var room = ITEMS.filter(function (it) { return s[it.id].q < it.max; });
    var low = allItems().filter(function (it) { return s[it.id].q <= 1; });
    var expired = allItems().filter(function (it) { return s[it.id].q > 0 && daysLeft(it, s[it.id]) <= 0; });
    var r = Math.random();

    // 联系人偶尔也会自己把过期的扔掉
    if (expired.length && Math.random() < 0.4) {
      expired.forEach(function (it) { change(it.id, -s[it.id].q); });
      say(partner() + '把过期的' + expired.map(function (it) { return it.n; }).join('、') + '扔掉了。');
      push(); syncBadge();
      return;
    }

    if (r < 0.36 && has.length) {
      var take = has[Math.floor(Math.random() * has.length)];
      change(take.id, -1);
      if (Math.random() < 0.7) say(partner() + '从冰箱拿了' + (take.u === '份' ? '一份' : '一' + take.u) + take.n + '，' + (/饺|包|披萨|薯|鱼|虾/.test(take.n) ? '等下就做来吃。' : '先垫一下肚子。'));
      if (stock()[take.id].q <= 1 && Math.random() < 0.5) request(take.id);
    } else if (r < 0.62 && room.length) {
      var add = room[Math.floor(Math.random() * room.length)];
      change(add.id, 1);
      if (Math.random() < 0.6) say(partner() + '顺手补了' + add.n + '，冰箱里又多了一点。');
    } else if (low.length) {
      if (Math.random() < 0.5) {
        request(low[Math.floor(Math.random() * low.length)].id);
      } else {
        taList(low.slice(0, 4).map(function (it) { return { id: it.id, q: it.max - s[it.id].q }; }));
      }
    }
    push(); syncBadge();
  }
  function request(id) {
    if (!byId[id]) return;
    var cur = rd('fridge-req', null);
    if (cur && cur.id === id) return;
    wr('fridge-req', { id: id, ts: Date.now() });
    say(partner() + '说冰箱里的' + byId[id].n + '快没了，你回来的时候帮我补一点好吗？');
    push(); syncBadge();
  }
  // TA 自己列清单：要么自己补好，要么邀请你一起去
  function taList(items) {
    items = (items || []).filter(function (x) { return byId[x.id] && x.q > 0; });
    if (!items.length) return;
    var text = listText(items);
    if (Math.random() < 0.5) {
      applyItems(items);
      say(partner() + '照清单补回来了，小票给你。');
      sendReceipt(items, 'in');
    } else {
      tripSave({ by: 'ta', ts: Date.now(), items: items });
      say(partner() + '列了个补货清单，邀请你一起去：\n' + text + '\n要一起去吗？不想动的话 ' + partner() + '自己去也行。');
    }
    push(); syncBadge();
  }
  function showLoading() {
    var el = $('fr-loading'); if (!el) return;
    el.hidden = false; el.classList.remove('is-done');
    var sh = $('fridge-shell'); if (sh) sh.classList.add('is-loading');
    var tx = $('fr-loading-tx'); if (tx) tx.textContent = '正在开冰箱…';
    clearTimeout(showLoading._t);
    showLoading._t = setTimeout(function () {
      var t = $('fr-loading-tx');
      if (t) t.textContent = '模型有点大，还在装配…（弱网可能要十几秒）';
    }, 6000);
  }
  function hideLoading() {
    var el = $('fr-loading'); if (!el) return;
    clearTimeout(showLoading._t);
    el.classList.add('is-done');
    var sh = $('fridge-shell'); if (sh) sh.classList.remove('is-loading');
    setTimeout(function () { el.hidden = true; }, 260);
  }

  function syncBadge() {
    var r = rd('fridge-req', null);
    var has = (r && byId[r.id]) || tripGet();
    var b = $('fr-badge'); if (b) b.hidden = !has;
    var mi = $('more-fridge'); if (mi) mi.classList.toggle('has-req', !!has);
  }

  // ---------- 打开 / 关闭 ----------
  var frame = null, opened = false, ready = false;
  function open() {
    var shell = $('fridge-shell');
    if (!shell) return;
    shell.hidden = false;
    opened = true;
    seed();
    seedNewItems();
    syncBadge();
    frame = $('fridge-frame');
    if (frame && !frame.getAttribute('src')) frame.src = 'fridge/index.html?cid=' + encodeURIComponent(cid());
    else if (ready) push();
    try { document.body.classList.add('fridge-open'); } catch (e) {}
    if (!rd('fridge-last', 0)) wr('fridge-last', Date.now());
    else setTimeout(function () { tick(false); }, 1200);
    setTimeout(function () { try { flushPending(); } catch (e) {} }, 1500);
  }
  function close() {
    var shell = $('fridge-shell');
    if (shell) shell.hidden = true;
    opened = false;
    var ld = $('fr-loading'); if (ld) { ld.hidden = true; clearTimeout(showLoading._t); }
    try { document.body.classList.remove('fridge-open'); } catch (e) {}
  }
  window.openFridge = open;
  window.closeFridge = close;

  // ---------- 通信 ----------
  window.addEventListener('message', function (ev) {
    var d = ev.data || {};
    if (!d || !d.type) return;

    if (d.type === 'mochi:fridge-ready') { ready = true; push(); return; }
    if (d.type === 'mochi:fridge-close') { close(); return; }
    if (d.type === 'mochi:fridge-plan') { planSave(d.plan || {}); return; }
    if (d.type === 'mochi:fridge-clear-expired') {
      var st = stock();
      (d.ids || []).forEach(function (id) { if (st[id]) st[id].q = 0; });
      saveStock(st); push(); toast('过期食材已清掉');
      return;
    }
    // 2026-12-18：自定义商品改由主应用落库（xyStore：内存/LS/IDB 三处一致），再重载 3D 页并在那边滚到新条目高亮
    if (d.type === 'mochi:fridge-custom-add') {
      var itm = d.item || {};
      var cname = String(itm.name || '').trim();
      if (!cname) return;
      if (!ITEMS.some(function (x) { return x.id === itm.base; })) return;
      var clist = customs();
      if (clist.some(function (x) { return x.name === cname; })) { toast('已经有一个「' + cname + '」了'); return; }
      var cmax = Math.max(1, Math.min(9, parseInt(itm.max, 10) || 3));
      var cunit = String(itm.unit || '').trim().slice(0, 2);
      var nid = 'c' + Date.now().toString(36) + Math.floor(Math.random() * 90);
      clist.push({ id: nid, name: cname, base: itm.base, max: cmax, unit: cunit });
      wr('fridge-custom', clist);
      syncCustom();
      try { sessionStorage.setItem('fr-new-custom', nid); } catch (e) {}
      try { if (frame && frame.contentWindow) frame.contentWindow.location.reload(); } catch (e) {}
      toast('已添加「' + cname + '」');
      return;
    }
    if (d.type === 'mochi:fridge-delete') {
      var it = byId[d.id];
      var st2 = stock();
      if (st2[d.id]) st2[d.id].q = 0;
      saveStock(st2);
      var pl = planGet(); delete pl[d.id]; planSave(pl);
      if (it && it.custom) {
        wr('fridge-custom', customs().filter(function (c) { return c.id !== d.id; }));
        try { if (frame && frame.contentWindow) frame.contentWindow.location.reload(); } catch (e) {}
      } else {
        push();
      }
      syncBadge(); toast('已删除');
      return;
    }
    if (d.type === 'mochi:fridge-change') { change(d.id, d.delta > 0 ? 1 : -1); push(); return; }

    if (d.type === 'mochi:fridge-restock-req') {
      var r = rd('fridge-req', null);
      if (!r || !byId[r.id]) return;
      change(r.id, 1);
      sendReceipt([{ id: r.id, q: 1 }], 'in');
      wr('fridge-req', null);
      push(); syncBadge(); toast('已补货');
      return;
    }

    if (d.type === 'mochi:fridge-list-self') {
      var items = d.items || [];
      if (!items.length) return;
      applyItems(items);
      planSave({});
      sendReceipt(items, 'out');
      push(); syncBadge(); toast('已补进冰箱');
      return;
    }

    if (d.type === 'mochi:fridge-list-send') {
      var items2 = d.items || [];
      if (!items2.length) return;
      planSave({});
      sayOut(ASK_LINES[Math.floor(Math.random() * ASK_LINES.length)]);
      setTimeout(function () {
        saySilent('好，我记下了，今天找时间去买。');
        push();
      }, 700);
      pendingSave({ items: items2, at: scheduleAt(), ts: Date.now() });
      push(); toast('已交给 TA，今天会去补');
      return;
    }

    if (d.type === 'mochi:fridge-trip-accept') {
      var t = tripGet();
      if (!t) return;
      applyItems(t.items);
      sendReceipt(t.items, 'out');
      tripSave(null);
      push(); syncBadge(); toast('一起去补货');
      return;
    }

    if (d.type === 'mochi:fridge-trip-solo') {
      var t2 = tripGet();
      if (!t2) return;
      applyItems(t2.items);
      sendReceipt(t2.items, 'in');
      tripSave(null);
      push(); syncBadge(); toast('TA 已自己补好');
      return;
    }
  });

  function bind() {
    var btn = $('more-fridge');
    if (btn) btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); open(); });
    // 2026-12-18：切换联系人后重新按新 cid 加载冰箱页（旧实现只在首次打开时设 src，
    // 换人后 iframe 仍指旧联系人：库存/自定义都读写到别人那份）
    document.addEventListener('contact-switched', function () {
      try {
        var f = $('fridge-frame');
        if (f) f.src = 'fridge/index.html?cid=' + encodeURIComponent(cid());
        ready = false;
      } catch (e) {}
    });
    setInterval(function () { try { if (opened) tick(false); } catch (e) {} }, 10 * 60000);
    setInterval(function () { try { tick(false); } catch (e) {} }, 20 * 60000);
    setInterval(function () { try { flushPending(); } catch (e) {} }, 2 * 60000);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') { try { tick(false); flushPending(); } catch (e) {} }
    });
  }
  function boot() { if (!$('fridge-shell')) return; bind(); syncBadge(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.__fridge = { open: open, close: close, tick: tick, stock: stock, plan: planGet, request: request, push: push, taList: taList, receipt: receiptImg, send: sendReceipt, pending: pendingGet, flush: flushPending };
})();
