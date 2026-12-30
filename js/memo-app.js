(function () { try {
(function () {
const GNS = 'xy-home-v2';
function gStore() { try { return window.xyStore(GNS); } catch (e) { return null; } }
function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }
function editingNow() { return Array.from(document.querySelectorAll('.app-grid')).some(g => g.classList.contains('editing')); }
function toast(msg) {
let t = document.getElementById('cc-toast');
if (!t) { t = document.createElement('div'); t.id = 'cc-toast'; document.body.appendChild(t); }
t.textContent = msg; t.className = 'cc-toast'; void t.offsetWidth; t.className = 'cc-toast show';
clearTimeout(t._timer); t._timer = setTimeout(() => { t.className = 'cc-toast'; }, 1800);
}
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
const DEF_MEMO_ASK = [
'记好啦：「{m}」，打算什么时候做呀？',
'「{m}」收到了，我先盯着，做完跟我说一声？',
'又记下一件：「{m}」，什么时候开始？',
'「{m}」……记下了，可别让我催你哦'
];
const DEF_MEMO_REMIND = ['{m}——还躺在备忘录里哦，什么时候做呀？', '翻到你的备忘：「{m}」，别忘了它', '「{m}」还没完成呢，我盯着你哦'];
const DEF_MEMO_REMIND_DUE = ['「{m}」今天到期啦，别忘了', '提醒你：「{m}」就是今天哦', '「{m}」今天截止，来得及，快去吧'];
const DEF_MEMO_REMIND_OVER = ['「{m}」已经过期 {n} 天了哦，今天补上吧', '「{m}」过期 {n} 天啦，要不清掉或改个日子？', '{n} 天前记的「{m}」还没做呢，补上吧'];
const DIARY_MOODS = [
{ e: '😊', n: '开心' }, { e: '🥰', n: '甜蜜' }, { e: '😄', n: '快乐' },
{ e: '😌', n: '平静' }, { e: '🤒', n: '不舒服' }, { e: '😔', n: '低落' },
{ e: '😢', n: '难过' }, { e: '😡', n: '烦躁' }, { e: '😴', n: '疲惫' }
];
const WEEK_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const host = (document.getElementById('page-phone') || {}).parentNode || document.body;
const memoApp = document.createElement('div');
memoApp.className = 'app'; memoApp.setAttribute('data-app', 'memo'); memoApp.setAttribute('data-desk-widget', 'app-memo');
memoApp.innerHTML =
'<div class="app-ico"><svg viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4.5h8a2 2 0 012 2v11a2 2 0 01-2 2H8a2 2 0 01-2-2v-11a2 2 0 012-2z"/><path d="M9.5 8.5h5M9.5 12h5M9.5 15.5h3"/></svg></div>' +
'<div class="app-name">日记本</div>';
(function placeMemo() {
const p3 = document.querySelector('.app-grid.p3-grid');
if (p3) p3.appendChild(memoApp);
try { if (window.applyDeskLayout) window.applyDeskLayout(); } catch (e) {}
})();
const memoPage = document.createElement('div');
memoPage.className = 'page'; memoPage.id = 'page-memo'; memoPage.hidden = true;
memoPage.innerHTML =
'<div class="chat-head"><span class="ch-back" id="memo-back"><svg viewBox="0 0 24 24" fill="none" stroke="#111111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></span><span class="ch-name">日记本</span></div>' +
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
'<div class="diary-write" id="diary-write" hidden>' +
'<div class="dw-scroll" id="dw-scroll">' +
'<div class="dw-head">' +
'<button class="dw-btn" id="dw-close" type="button">‹ 收起</button>' +
'<span class="dw-date" id="dw-date"></span>' +
'<button class="dw-btn dw-save" id="dw-done" type="button">收好</button>' +
'</div>' +
'<div class="dw-moods" id="dw-moods"></div>' +
'<textarea class="dw-text" id="memo-inp" placeholder="今天想记点什么…" maxlength="4000"></textarea>' +
'<div class="dw-todos">' +
'<div class="dw-todos-head"><span>☑ 这天的待办</span><span class="dw-todos-count" id="dw-todo-count"></span></div>' +
'<div class="dw-todo-list" id="dw-todo-list"></div>' +
'<div class="dw-todo-add"><input class="dw-todo-inp" id="dw-todo-inp" type="text" maxlength="200" placeholder="加一件这天要做的事…"><button class="dw-todo-btn" id="dw-todo-btn" type="button">记下</button></div>' +
'<div class="memo-remind-chips" id="memo-remind-chips"><span class="memo-rc" data-r="chat">聊天概率</span><span class="memo-rc" data-r="sysDue">到点弹窗</span><span class="memo-rc" data-r="contact">联系人弹窗</span></div>' +
'</div>' +
'<div class="memo-manage">' +
'<button class="memo-send-btn" id="memo-send" type="button">完成发到聊天：关</button>' +
'<button class="memo-send-btn" id="memo-remind" type="button">备忘提醒：开</button>' +
'<button class="memo-send-btn" id="memo-remind-prob" type="button">提醒概率 2%</button>' +
'<button class="memo-send-btn" id="memo-cleardone" type="button">清这天已完成</button>' +
'<button class="memo-send-btn" id="dw-del" type="button">删掉这页</button>' +
'</div>' +
'</div>' +
'</div>';
host.appendChild(memoPage);
function memoItems() { const s = gStore(); if (!s) return []; try { const a = JSON.parse(s.get('memo-app-items') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function memoSave(a) { const s = gStore(); if (s) try { s.set('memo-app-items', JSON.stringify(a)); } catch (e) {} }
function memoRemindOf(it) {
const r = it && it.remind;
if (!r || typeof r !== 'object') return { chat: 1, sysDue: 0, contact: 0 };
return { chat: r.chat ? 1 : 0, sysDue: r.sysDue ? 1 : 0, contact: r.contact ? 1 : 0 };
}
function memoSendOn() { const s = gStore(); try { return s.get('memo-app-send') === '1'; } catch (e) { return false; } }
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
const DIARY_KEY = 'diary-days';
function diaryAll() {
const s = gStore(); if (!s) return {};
try { const o = JSON.parse(s.get(DIARY_KEY) || '{}'); return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {}; } catch (e) { return {}; }
}
function diarySave(o) { const s = gStore(); if (s) try { s.set(DIARY_KEY, JSON.stringify(o)); } catch (e) {} }
function todoDayOf(it) { if (!it) return todayStr(); return it.day || memoDayStr(new Date(it.ts || Date.now())); }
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
function diarySet(day, patch) {
const all = diaryAll();
const cur = all[day] || { mood: '', text: '', ts: 0 };
const next = Object.assign({}, cur, patch, { ts: Date.now() });
if (!next.mood && !String(next.text || '').trim()) delete all[day]; else all[day] = next;
diarySave(all);
moodMirror(day, next.mood, next.text);
}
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
document.addEventListener('mochi-restore-done', function h() {
document.removeEventListener('mochi-restore-done', h);
memoMigrateGlobal();
diaryMigrateMood();
if (!memoPage.hidden) memoRender();
[600, 2000].forEach(ms => { try { setTimeout(memoMigrateGlobal, ms); } catch (e) {} });
});
} catch (e) {}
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
function renderWrite() {
const day = diaryOpenDay; if (!day) return;
const en = diaryAll()[day] || null;
const dateEl = document.getElementById('dw-date');
if (dateEl) dateEl.textContent = fmtDayLabel(day) + (day === todayStr() ? ' · 今天' : '');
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
const ta = document.getElementById('memo-inp');
if (ta) {
const curText = (en && en.text) || '';
if (ta.value !== diaryDraft && document.activeElement !== ta) ta.value = curText;
if (ta.value !== curText && !diaryDraft) ta.value = curText;
autoGrow(ta);
}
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
try { ta.style.height = 'auto'; ta.style.height = Math.max(180, ta.scrollHeight) + 'px'; } catch (e) {}
}
function renderTodoRows(box, items, day) {
const rank = (it) => (it.pin ? 8 : 0) + ((memoUrgent(it) && !it.done) ? 4 : 0) + (it.done ? 0 : 2);
const rows = items.slice().sort((a, b) => rank(b) - rank(a));
rows.forEach(it => {
const row = document.createElement('div');
row.className = 'memo-item glass' + (it.done ? ' done' : '') + (it.pin ? ' pinned' : '') + (memoUrgent(it) ? ' urgent' : '');
const chk = document.createElement('span');
chk.className = 'mm-check';
chk.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
chk.addEventListener('click', () => {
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
const main = document.createElement('div'); main.className = 'mm-main';
const txt = document.createElement('div'); txt.className = 'mm-text'; txt.textContent = it.t || '';
txt.addEventListener('click', () => {
if (editingNow()) return;
if (!window.openModal) return;
window.openModal('编辑待办', it.t, (v) => {
const val = (v || '').trim(); if (!val) return;
const a = memoItems(); const cur = a.find(x => x.id === it.id); if (!cur) return;
cur.t = val.slice(0, 500); cur.ts = Date.now(); memoSave(a); memoRender();
}, { textarea: true });
});
const tm = document.createElement('div'); tm.className = 'mm-time';
const urg = memoUrgent(it);
if (it.due && !it.done) {
if (urg === 'overdue') { tm.textContent = '已过期 ' + memoOverdueDays(it.due) + ' 天 · ' + memoFmt(it.ts || Date.now()); tm.classList.add('due-overdue'); }
else if (urg === 'today') { tm.textContent = '今天截止 · ' + memoFmt(it.ts || Date.now()); tm.classList.add('due-today'); }
else tm.textContent = it.due + ' 截止 · ' + memoFmt(it.ts || Date.now());
} else tm.textContent = memoFmt(it.ts || Date.now());
main.appendChild(txt); main.appendChild(tm);
const rr = memoRemindOf(it);
if (rr.chat || rr.sysDue || rr.contact) {
const rm = document.createElement('div'); rm.className = 'mm-remind-marks';
const mkMark = (k) => {
const m = document.createElement('span'); m.className = 'mm-rm ' + k;
if (k === 'chat') m.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 01-9 8.5 8.5 8.5 0 01-3.8-.9L3 21l1.9-5.2A8.38 8.38 0 0121 11.5z"/></svg>';
else if (k === 'sysDue') m.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 01-3.4 0"/></svg>';
else m.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
m.title = k === 'chat' ? '聊天概率提醒' : (k === 'sysDue' ? '到点弹窗提醒' : '联系人弹窗提醒');
return m;
};
if (rr.chat) rm.appendChild(mkMark('chat'));
if (rr.sysDue) rm.appendChild(mkMark('sysDue'));
if (rr.contact) rm.appendChild(mkMark('contact'));
rm.addEventListener('click', (e) => { e.stopPropagation(); memoEditRemind(it); });
main.appendChild(rm);
}
const dueBtn = document.createElement('button');
dueBtn.className = 'mm-act mm-due' + (it.due ? ' on' : ''); dueBtn.title = '截止日期';
dueBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="16" rx="2.5"/><path d="M4 9.5h16M8.5 3v4M15.5 3v4"/></svg>';
dueBtn.addEventListener('click', () => {
if (editingNow()) return;
if (!window.openModal) return;
const d = new Date();
const fmt = (off) => { const x = new Date(d.getTime() + off * 86400000); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
const satOff = ((6 - d.getDay()) + 7) % 7 || 7;
window.openModal('设置截止日期', '', (v) => {
if (v === null || v === undefined) return;
const a = memoItems(); const cur = a.find(x => x.id === it.id); if (!cur) return;
cur.due = v === 'clear' ? null : v; memoSave(a); memoRender();
toast(v === 'clear' ? '已清除截止' : '已设置截止');
}, {
noInput: true,
staticText: '「' + memoClip(it.t, 14) + '」' + (it.due ? '当前截止：' + it.due : '未设置截止'),
pills: [
{ label: '今天', value: fmt(0) }, { label: '明天', value: fmt(1) },
{ label: '后天', value: fmt(2) }, { label: '周末', value: fmt(satOff) },
{ label: '清除', value: 'clear' }
]
});
});
const shr = document.createElement('button');
shr.className = 'mm-act mm-share'; shr.title = window.taFit ? window.taFit('发给TA') : '发给TA';
shr.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21.5 3.5L10 13.5"/><path d="M21.5 3.5L15 21l-5-7.5-7.5-4z"/></svg>';
shr.addEventListener('click', () => {
if (editingNow()) return;
if (!window.chatAddIn) { toast('聊天未就绪'); return; }
const dueTxt = it.due ? '（' + it.due + ' 截止）' : '';
try { window.chatAddIn('备忘 · ' + (it.t || '') + dueTxt); toast('已发送'); } catch (e) {}
});
const pin = document.createElement('button');
pin.className = 'mm-act mm-pin' + (it.pin ? ' on' : ''); pin.textContent = '📌'; pin.title = it.pin ? '取消置顶' : '置顶';
pin.addEventListener('click', () => {
if (editingNow()) return;
const a = memoItems(); const cur = a.find(x => x.id === it.id); if (!cur) return;
cur.pin = !cur.pin; memoSave(a); vibrate(6); memoRender();
});
const del = document.createElement('button');
del.className = 'mm-act mm-del'; del.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>'; del.title = '删除';
del.addEventListener('click', () => {
if (editingNow()) return;
if (!window.openModal) { memoSave(memoItems().filter(x => x.id !== it.id)); memoRender(); return; }
const short = (it.t || '').length > 16 ? (it.t || '').slice(0, 16) + '…' : (it.t || '');
window.openModal('删除这条待办？', '', () => { memoSave(memoItems().filter(x => x.id !== it.id)); memoRender(); toast('已删除'); }, { noInput: true, staticText: '「' + short + '」删除后无法恢复。' });
});
row.appendChild(chk); row.appendChild(main); row.appendChild(dueBtn); row.appendChild(shr); row.appendChild(pin); row.appendChild(del);
box.appendChild(row);
});
}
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
ta.addEventListener('blur', () => { clearTimeout(diarySaveTimer); if (diaryOpenDay && String(diaryDraft || '') !== String((diaryAll()[diaryOpenDay] || {}).text || '')) diarySet(diaryOpenDay, { text: diaryDraft || '' }); });
}
function todoAddFromInput() {
if (editingNow()) return;
const inp = document.getElementById('dw-todo-inp'); if (!inp) return;
const v = (inp.value || '').trim(); if (!v) { toast('先写点内容吧'); return; }
const day = diaryOpenDay || todayStr();
const a = memoItems();
a.unshift({ id: Date.now() + '-' + Math.floor(Math.random() * 1000), t: v.slice(0, 500), done: false, pin: false, due: null, ts: Date.now(), day: day, remind: { chat: memoAddRemindState.chat, sysDue: memoAddRemindState.sysDue, contact: memoAddRemindState.contact } });
memoSave(a); inp.value = ''; memoRender();
if (window.chatAddIn) { try { window.chatAddIn(memoPick(DEF_MEMO_ASK).replace('{m}', memoClip(v, 16)), { tag: '备忘' }); } catch (e) {} }
if (Math.random() < 0.25) memoShowMsg(memoPick(DEF_MEMO_ADD));
}
function memoGreet() {
const a = memoItems();
const undone = a.filter(x => !x.done);
if (!a.length && !Object.keys(diaryAll()).length) { memoShowMsg('把想做的事记下来，我帮你记着'); return; }
if (undone.length >= 2 && Math.random() < 0.12) {
const target = undone.slice().sort((x, y) => (x.ts || 0) - (y.ts || 0))[0];
target.done = true; memoSave(a); vibrate([40, 30, 40]); memoRender();
memoShowMsg('帮你把「' + memoClip(target.t, 12) + '」打勾啦，剩下的加油');
if (memoSendOn() && window.chatAddIn) { try { window.chatAddIn('✓ TA 帮你完成：「' + target.t + '」'); } catch (e) {} }
return;
}
const urgent = undone.filter(x => memoUrgent(x));
if (urgent.length && Math.random() < 0.45) {
const u = urgent[0];
memoShowMsg(memoUrgent(u) === 'overdue'
? '「' + memoClip(u.t, 12) + '」已经过期了哦，今天补上吧'
: '「' + memoClip(u.t, 12) + '」今天到期，别忘了');
return;
}
const stale = undone.filter(x => Date.now() - (x.ts || 0) > 2 * 86400000);
if (stale.length && Math.random() < 0.3) { memoShowMsg('有 ' + stale.length + ' 件事放了很久啦，先挑一件做掉？'); return; }
if (undone.length) { if (Math.random() < 0.5) memoShowMsg('还有 ' + undone.length + ' 件没做完呢，慢慢来'); }
else memoShowMsg(memoPick(DEF_MEMO_ALLDONE));
}
if (memoApp) memoApp.addEventListener('click', () => { if (editingNow()) return; openPage(memoPage); diaryOpenDay = ''; const w = document.getElementById('diary-write'); if (w) w.hidden = true; memoRender(); memoGreet(); setTimeout(memoSysDueCheck, 400); });
document.getElementById('memo-back').addEventListener('click', () => {
if (diaryOpenDay) { diaryClose(); return; } // 书写中先收起回列表，再按返回才离开
backHome(memoPage);
});
['diary-fab', 'memo-empty-add'].forEach(id => {
const b = document.getElementById(id);
if (b) b.addEventListener('click', () => { if (editingNow()) return; diaryOpen(todayStr()); });
});
document.getElementById('dw-close').addEventListener('click', () => { if (editingNow()) return; diaryClose(); });
document.getElementById('dw-done').addEventListener('click', () => {
if (editingNow()) return;
if (diaryOpenDay) {
const ta = document.getElementById('memo-inp');
const v = ta ? ta.value : diaryDraft;
const en = diaryAll()[diaryOpenDay] || {};
if (String(v || '') !== String(en.text || '')) diarySet(diaryOpenDay, { text: v || '' });
}
toast('收好啦');
diaryClose();
});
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
const memoRemindBtn = document.getElementById('memo-remind');
const memoRemindProbBtn = document.getElementById('memo-remind-prob');
function memoRenderRemind() {
const c = memoRemindCfg();
if (memoRemindBtn) memoRemindBtn.textContent = '备忘提醒：' + (c.en ? '开' : '关');
if (memoRemindProbBtn) memoRemindProbBtn.textContent = '提醒概率 ' + c.prob + '%';
}
function memoRemindFire() {
try { if (Math.random() * 100 >= (window.dcfGet ? window.dcfGet('memo') : 100)) return; } catch (e) {}
const undone = memoItems().filter(x => !x.done);
const cand = undone.filter(x => { const r = memoRemindOf(x); return r.chat || r.contact; });
if (!cand.length) return;
const over = cand.filter(x => memoUrgent(x) === 'overdue');
const due = cand.filter(x => memoUrgent(x) === 'today');
const stale = cand.filter(x => !memoUrgent(x) && Date.now() - (x.ts || 0) > 2 * 86400000);
const pool = over.length ? over : (due.length ? due : (stale.length ? stale : cand));
const it = pool[Math.floor(Math.random() * pool.length)];
const bank = over.length ? DEF_MEMO_REMIND_OVER : (due.length ? DEF_MEMO_REMIND_DUE : DEF_MEMO_REMIND);
const text = memoPick(bank).replace('{m}', memoClip(it.t || '', 16)).replace('{n}', String(memoOverdueDays(it.due || memoDayStr(new Date()))));
const fr = memoRemindOf(it);
const useContact = fr.contact && (!fr.chat || Math.random() < 0.5);
if (useContact) memoContactPopup(text);
else if (window.chatAddIn) { try { window.chatAddIn(text, { tag: '备忘提醒' }); } catch (e) {} }
vibrate([80, 60, 80]);
memoRemindSetCfg({ last: Date.now(), done: '' }); // 发出即记录时刻，至少隔 2 天再提醒（#238 用户反馈不用太频繁）
}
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
setInterval(memoSysDueCheck, 300000); // 到点弹窗每 5 分钟检查（必定触发，打开应用/回前台亦检查）
document.addEventListener('mochi-fg-resume', function () { setTimeout(memoRemindTick, 2000 + Math.floor(Math.random() * 4000)); setTimeout(memoSysDueCheck, 1500); }); // 回前台补触发（同 ta-ask 通道）
document.addEventListener('contact-switched', () => { diaryMigrateMood(); if (!memoPage.hidden) memoRender(); });
})();
if (window.__mochiLoaded) window.__mochiLoaded.push("memo-app.js");
} catch (__e) { if (window.__mochiErrLoaded) window.__mochiErrLoaded.push("memo-app.js"); try { console.error("[JS] memo-app.js", __e && __e.message || __e); } catch (x) {} if (window.__jsErrors) window.__jsErrors.push("[memo-app.js] " + String(__e && __e.message || __e)); } })();