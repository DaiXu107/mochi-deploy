import * as THREE from '../vendor/three.module.js';
import { OrbitControls } from '../vendor/addons/controls/OrbitControls.js';
import { RoomEnvironment } from '../vendor/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from '../vendor/addons/geometries/RoundedBoxGeometry.js';
import { createIcons } from './icons.js';
import { FOOD_TYPES, createFoodInstances } from './food.js';

// 自定义商品：读宿主同一来源的 localStorage（同源），套用所选参照商品的模型
(function loadCustom(){ try{
  var cid = new URLSearchParams(location.search).get('cid') || 'default';
  var raw = localStorage.getItem('xy-home-v2:' + cid + ':fridge-custom');
  var list = raw ? JSON.parse(raw) : [];
  (list||[]).forEach(function(c, idx){
    var base = FOOD_TYPES.filter(function(x){return x.id===c.base;})[0];
    if(!base) return;
    FOOD_TYPES.push(Object.assign({}, base, {
      id: c.id, name: c.name, max: Math.max(1, Math.min(9, c.max||3)), initial: 0,
      unit: c.unit || base.unit, shelf: base.shelf - (0.0), xOff: 0.17 + (idx%2)*0.02, zOff: 0.13,
      modelId: base.id, custom: true
    }));
  });
}catch(e){} })();
import { createFridge } from './fridge.js';

const refreshIcons = () => createIcons({ attrs: { 'aria-hidden': 'true' } });
refreshIcons();

const viewport = document.getElementById('viewport');
const loading = document.getElementById('loading');
const captureMode = new URLSearchParams(location.search).has('capture');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const state = Object.fromEntries(FOOD_TYPES.map((type) => [type.id, type.initial]));
const totalCapacity = FOOD_TYPES.reduce((sum, type) => sum + type.max, 0);
const plan = Object.create(null);   // 预计补货：id → 份数（未真正入库）
let trip = null;                    // TA 的补货清单/邀约
const expiry = Object.create(null); // id → { dl, shelf }
let reqInfo = null;
let foodInstances;
let fridgeRoot;
let fridgePlacement;
let renderer, scene, camera, controls;
let interiorLight;
const DOOR_SIDES = ['freshLeft', 'freshRight', 'freezerLeft', 'freezerRight'];
const MAX_DOOR_ANGLE = 1.62;
const doorAngles = Object.fromEntries(DOOR_SIDES.map((side) => [side, MAX_DOOR_ANGLE]));
const doorTargets = Object.fromEntries(DOOR_SIDES.map((side) => [side, MAX_DOOR_ANGLE]));
let doorOpen = true;
let doorDrag = null;
let hoveredSlot = null;
let toastTimer;
let lastActionText = '冰箱已就绪，点击食材试试看';
let frameNeeded = true;
const doorHinges = [];
const animations = [];
const clickableMeshes = [];
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const pointerDown = new THREE.Vector2();
const homeCamera = new THREE.Vector3(-0.98, 1.55, 3.05);
const homeTarget = new THREE.Vector3(0, 0.89, 0);
const clock = new THREE.Clock();
let compactView = null;
let currentFilter = 'all';

function currentTotal() {
  return Object.values(state).reduce((sum, count) => sum + count, 0);
}

function toast(message) {
  const element = document.getElementById('toast');
  document.getElementById('toast-text').textContent = message;
  element.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('visible'), 2300);
}

function updateDoorUI() {
  const button = document.getElementById('door-toggle');
  button.setAttribute('aria-pressed', String(doorOpen));
  button.innerHTML = `<i data-lucide="${doorOpen ? 'DoorOpen' : 'DoorClosed'}"></i><span id="door-label">${doorOpen ? '关上冰箱门' : '打开冰箱门'}</span>`;
  refreshIcons();
}

function syncDoorState() {
  doorOpen = DOOR_SIDES.every((side) => doorTargets[side] > MAX_DOOR_ANGLE * 0.5);
  updateDoorUI();
}

function setDoor(open, announce = false, zone = 'all') {
  const sides = zone === 'all' ? DOOR_SIDES : DOOR_SIDES.filter((side) => side.startsWith(zone));
  for (const side of sides) {
    doorTargets[side] = open ? MAX_DOOR_ANGLE : 0;
    if (reducedMotion || captureMode) doorAngles[side] = doorTargets[side];
  }
  syncDoorState();
  if (announce) toast(open ? '冰箱门已打开，食材就在搁架上' : '冰箱门已关上，保持新鲜');
}


// ---------- 与 Mochi 宿主通信 ----------
function post(msg) { try { if (parent !== window) parent.postMessage(msg, '*'); } catch (e) {} }

function renderReq() {
  const box = document.getElementById('req-banner');
  if (!box) return;
  if (trip && trip.by === 'ta' && trip.items && trip.items.length) {
    const n = trip.items.reduce((s, i) => s + i.q, 0);
    const names = trip.items.slice(0, 3).map((i) => i.name).join('、') + (trip.items.length > 3 ? '…' : '');
    box.hidden = false;
    box.innerHTML = '<span class="req-tx"><b>TA 列了补货清单（' + n + ' 件）：' + names + '</b><i>要一起去，还是让 TA 自己补？</i></span>' +
      '<button type="button" data-trip-accept="1">一起去</button>' +
      '<button type="button" class="ghost" data-trip-solo="1">TA 自己去</button>';
    return;
  }
  if (!reqInfo || !reqInfo.name) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = '<span class="req-ico">' + (reqInfo.emoji || '🧺') + '</span>' +
    '<span class="req-tx"><b>' + reqInfo.who + '想让你补：' + reqInfo.name + '</b><i>点右边直接补一份</i></span>' +
    '<button type="button" data-req-restock="1">补货</button>';
}

function applyStock(stock, planIn, tripIn) {
  if (stock) {
    for (const type of FOOD_TYPES) {
      const v = stock[type.id];
      if (!v) continue;
      state[type.id] = Math.max(0, Math.min(type.max, v.q | 0));
      expiry[type.id] = { dl: v.dl, shelf: v.shelf };
    }
    try {
      for (const type of FOOD_TYPES) {
        const slots = foodInstances.get(type.id);
        if (!slots) continue;
        for (let i = 0; i < slots.length; i++) {
          const visible = i < state[type.id];
          slots[i].visible = visible;
          slots[i].userData.animating = false;
          if (visible) slots[i].position.copy(slots[i].userData.home);
        }
      }
    } catch (e) {}
  }
  if (planIn) {
    for (const k of Object.keys(plan)) delete plan[k];
    for (const k of Object.keys(planIn)) if (planIn[k] > 0) plan[k] = planIn[k];
  }
  trip = tripIn || null;
  renderInventory();
  renderReq();
  if (!document.getElementById('list-sheet').hidden) {
    renderListSheet();
    if (!listItems().length) closeList();
  }
}

window.addEventListener('message', (event) => {
  const d = event.data || {};
  if (d.type === 'mochi:fridge-stock') {
    reqInfo = d.req || null;
    applyStock(d.stock, d.plan, d.trip);
    // 2026-12-18：新加的自定义商品——等这一轮渲染落定再滚到它并高亮
    setTimeout(focusNewCustom, 350);
  }
  if (d.type === 'mochi:fridge-req') { reqInfo = d.req || null; renderReq(); }
});

document.getElementById('back-btn') && document.getElementById('back-btn').addEventListener('click', () => post({ type: 'mochi:fridge-close' }));

function renderInventory() {
  const list = document.getElementById('inventory-list');
  list.innerHTML = FOOD_TYPES.filter((type) => currentFilter === 'all' || type.zone === currentFilter).map((type) => {
    const count = state[type.id];
    const planned = plan[type.id] || 0;
    const low = count > 0 && count <= Math.max(1, Math.floor(type.max * 0.25));
    // 2026-12-18：dl=null（库存 0/没开始保鲜计时）不再当成「已过期」——原写法 null<=0 为真，刚加的自定义食材会显示已过期
    const ex = expiry[type.id];
    const dl = ex && typeof ex.dl === 'number' ? ex.dl : null;
    const shelfTxt = ex ? ((dl == null ? '' : (dl <= 0 ? '已过期' : '剩 ' + dl + ' 天')) + (ex.shelf ? (dl == null ? '保质期 ' : ' · 保质期 ') + ex.shelf + ' 天' : '')) : '';
    return `<div class="inventory-row" data-food-row="${type.id}">
      <div class="food-icon"><i data-lucide="${type.icon}"></i></div>
      <div class="food-copy">
        <div class="food-name-line"><span class="food-name" title="${type.note}">${type.name}</span>${low ? '<span class="low-stock">偏低</span>' : ''}${planned ? `<span class="plan-tag">计划 +${planned}</span>` : ''}</div>
        <div class="food-quantity"><strong>${count}</strong> / ${type.max} ${type.unit}<span class="shelf${ex && dl != null && dl <= 0 ? ' bad' : ''}">${shelfTxt}</span></div>
      </div>
      <div class="stepper">
        <button class="step-button" type="button" data-action="take" data-food="${type.id}" aria-label="拿出一份${type.name}" ${count === 0 ? 'disabled' : ''}><i data-lucide="Minus"></i></button>
        <button class="step-button restock" type="button" data-action="plan" data-food="${type.id}" aria-label="加入补货清单：${type.name}" ${count + planned >= type.max ? 'disabled' : ''}><i data-lucide="Plus"></i></button>
      </div>
    </div>`;
  }).join('');
  const total = currentTotal();
  document.getElementById('total-count').textContent = `${total} 件`;
  document.getElementById('capacity-text').textContent = `${total} / ${totalCapacity}`;
  document.getElementById('capacity-fill').style.width = `${(total / totalCapacity) * 100}%`;
  const plannedTotal = FOOD_TYPES.reduce((n, t) => n + (plan[t.id] || 0), 0);
  const go = document.getElementById('go-restock');
  if (go) {
    go.disabled = plannedTotal === 0;
    const lab = document.getElementById('go-restock-label');
    if (lab) lab.textContent = plannedTotal ? `去补货（${plannedTotal}）` : '去补货';
  }
  const qf = document.getElementById('quick-fill');
  if (qf) qf.disabled = total === totalCapacity;
  document.getElementById('last-action').textContent = lastActionText;
  document.querySelectorAll('[data-filter]').forEach((button) => {
    const active = button.dataset.filter === currentFilter;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  refreshIcons();
  // 2026-12-18：新加的自定义商品重载后自动滚到它、并高亮一下（sessionStorage 由主应用置位）
  // ——实际触发在 focusNewCustom（收到 stock 后延时调，避开后续重渲染把滚动位置冲掉）
}
function focusNewCustom() {
  try {
    const fc = sessionStorage.getItem('fr-new-custom');
    if (!fc) return;
    const list = document.getElementById('inventory-list');
    const nrow = list && list.querySelector('[data-food-row="' + fc + '"]');
    if (!nrow) return;
    sessionStorage.removeItem('fr-new-custom');
    nrow.scrollIntoView({ block: 'center' });
    nrow.classList.add('just-added');
    setTimeout(function () { nrow.classList.remove('just-added'); }, 2600);
  } catch (e) {}
}

function cancelSlotAnimation(slot) {
  const index = animations.findIndex((animation) => animation.slot === slot);
  if (index >= 0) animations.splice(index, 1);
  slot.position.copy(slot.userData.home);
  slot.scale.setScalar(1);
  slot.userData.animating = false;
}

function animateTake(slot) {
  if (!slot || !slot.visible || slot.userData.animating) return;
  cancelSlotAnimation(slot);
  slot.userData.animating = true;
  animations.push({
    kind: 'take', slot, elapsed: 0, duration: reducedMotion ? 0.01 : 0.46,
    from: slot.position.clone(), to: slot.position.clone().add(new THREE.Vector3(0, 0.18, 0.72)),
  });
}

function animateRestock(slot, delay = 0) {
  if (!slot) return;
  cancelSlotAnimation(slot);
  slot.visible = true;
  slot.scale.setScalar(0.01);
  slot.userData.animating = true;
  animations.push({ kind: 'restock', slot, elapsed: -delay, duration: reducedMotion ? 0.01 : 0.34 });
}

function takeFood(id, fromScene = false) {
  const type = FOOD_TYPES.find((item) => item.id === id);
  if (!type || state[id] <= 0) {
    if (type) toast(`${type.name}已经拿完了，先补货吧`);
    return false;
  }
  setDoor(true, false, type.zone);
  const slotIndex = state[id] - 1;
  const slot = foodInstances.get(id)[slotIndex];
  state[id] -= 1;
  animateTake(slot);
  lastActionText = `拿出 1 ${type.unit}${type.name} · 剩余 ${state[id]} ${type.unit}`;
  renderInventory();
  toast(`已拿出 1 ${type.unit}${type.name}${fromScene ? '' : '，三维库存已同步'}`);
  return true;
}

function restockFood(id, quiet = false, delay = 0) {
  const type = FOOD_TYPES.find((item) => item.id === id);
  if (!type || state[id] >= type.max) {
    if (type && !quiet) toast(`${type.name}已经放满啦`);
    return false;
  }
  setDoor(true, false, type.zone);
  const slot = foodInstances.get(id)[state[id]];
  state[id] += 1;
  animateRestock(slot, delay);
  lastActionText = `补入 1 ${type.unit}${type.name} · 现有 ${state[id]} ${type.unit}`;
  if (!quiet) {
    renderInventory();
    toast(`已补入 1 ${type.unit}${type.name}`);
  }
  return true;
}

function planChange(id, delta) {
  const type = FOOD_TYPES.find((item) => item.id === id);
  if (!type) return;
  const room = type.max - state[id];
  plan[id] = Math.max(0, Math.min(room, (plan[id] || 0) + delta));
  if (!plan[id]) delete plan[id];
  post({ type: 'mochi:fridge-plan', plan: { ...plan } });
  renderInventory();
  if (!document.getElementById('list-sheet').hidden) renderListSheet();
}

function quickFill() {
  for (const type of FOOD_TYPES) {
    const room = type.max - state[type.id];
    plan[type.id] = room;
  }
  post({ type: 'mochi:fridge-plan', plan: { ...plan } });
  renderInventory();
  toast('已按冰箱空位列好清单，点「去补货」确认');
}

function listItems() {
  return FOOD_TYPES.filter((t) => plan[t.id] > 0).map((t) => ({ id: t.id, q: plan[t.id], name: t.name, unit: t.unit }));
}

function renderListSheet() {
  const body = document.getElementById('list-body');
  if (!body) return;
  const items = listItems();
  if (!items.length) { body.innerHTML = '<div class="list-empty">清单是空的：先点加号把要补的东西加进来。</div>'; return; }
  body.innerHTML = items.map((it) => `<div class="list-row" data-row="${it.id}">
      <span class="n">${it.name}</span>
      <span class="q">
        <button type="button" data-plan-dec="${it.id}">−</button><b>${it.q}</b><button type="button" data-plan-inc="${it.id}">+</button>
      </span>
      <span class="u">${it.unit}</span>
    </div>`).join('');
}

function openList() {
  renderListSheet();
  document.getElementById('list-sheet').hidden = false;
}
function closeList() { document.getElementById('list-sheet').hidden = true; }

function restockAll() {
  const missing = totalCapacity - currentTotal();
  if (!missing) return;
  let sequence = 0;
  for (const type of FOOD_TYPES) {
    while (state[type.id] < type.max) {
      restockFood(type.id, true, sequence * 0.035);
      sequence += 1;
    }
  }
  lastActionText = `补货完成 · 共补入 ${missing} 件食材`;
  renderInventory();
  toast(`补货完成，已补入 ${missing} 件食材`);
}

document.getElementById('inventory-list').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  if (button.dataset.action === 'take') takeFood(button.dataset.food);
  else if (button.dataset.action === 'plan') planChange(button.dataset.food, 1);
});
document.querySelector('.inventory-filters').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-filter]');
  if (!button || button.dataset.filter === currentFilter) return;
  currentFilter = button.dataset.filter;
  renderInventory();
  document.getElementById('inventory-list').scrollTop = 0;
});
document.getElementById('go-restock').addEventListener('click', openList);
document.getElementById('quick-fill').addEventListener('click', quickFill);

// ---- 清过期 / 长按编辑删除 ----
function expiredIds() {
  return FOOD_TYPES.filter(function (t) { return state[t.id] > 0 && expiry[t.id] && expiry[t.id].dl <= 0; }).map(function (t) { return t.id; });
}
document.getElementById('clear-expired').addEventListener('click', function () {
  var ids = expiredIds();
  if (!ids.length) { toast('没有过期的食材'); return; }
  post({ type: 'mochi:fridge-clear-expired', ids: ids });
  toast('已经告诉冰箱：扔掉 ' + ids.length + ' 样过期食材');
});

var editId = '';
function openEdit(id) {
  var type = FOOD_TYPES.filter(function (t) { return t.id === id; })[0];
  if (!type) return;
  editId = id;
  document.getElementById('edit-title').textContent = type.name;
  document.getElementById('edit-sub').textContent = type.custom ? '自定义商品：删除会一并移除这个条目。' : '删除后这件东西会从冰箱清掉（可再补货）。';
  document.getElementById('edit-sheet').hidden = false;
}
document.getElementById('edit-sheet').addEventListener('click', function (e) {
  if (e.target.closest('[data-edit-close]')) { document.getElementById('edit-sheet').hidden = true; return; }
});
document.getElementById('edit-delete').addEventListener('click', function () {
  if (!editId) return;
  post({ type: 'mochi:fridge-delete', id: editId });
  document.getElementById('edit-sheet').hidden = true;
});

// 长按库存行（550ms）打开编辑
(function () {
  var timer = null, target = null;
  var list = document.getElementById('inventory-list');
  function clear() { clearTimeout(timer); timer = null; target = null; }
  list.addEventListener('pointerdown', function (e) {
    var row = e.target.closest('.inventory-row');
    if (!row) return;
    target = row.getAttribute('data-food-row');
    timer = setTimeout(function () { if (target) openEdit(target); }, 550);
  });
  ['pointerup', 'pointercancel', 'pointermove', 'scroll'].forEach(function (k) {
    list.addEventListener(k, clear, true);
  });
})();

// ---- 自定义商品 ----
var CID = new URLSearchParams(location.search).get('cid') || 'default';
var CKEY = 'xy-home-v2:' + CID + ':fridge-custom';
function customList() { try { var v = JSON.parse(localStorage.getItem(CKEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function openCustom() {
  var sel = document.getElementById('custom-base');
  sel.innerHTML = FOOD_TYPES.filter(function (t) { return !t.custom; }).map(function (t) {
    return '<option value="' + t.id + '">' + t.name + '（' + t.unit + '）</option>';
  }).join('');
  document.getElementById('custom-name').value = '';
  document.getElementById('custom-unit').value = '';
  document.getElementById('custom-max').value = '3';
  document.getElementById('custom-sheet').hidden = false;
}
document.getElementById('custom-add').addEventListener('click', openCustom);
document.getElementById('custom-sheet').addEventListener('click', function (e) {
  if (e.target.closest('[data-custom-close]')) { document.getElementById('custom-sheet').hidden = true; return; }
});
document.getElementById('custom-save').addEventListener('click', function () {
  var name = (document.getElementById('custom-name').value || '').trim();
  if (!name) { toast('先写个商品名'); return; }
  var base = document.getElementById('custom-base').value;
  var max = Math.max(1, Math.min(9, parseInt(document.getElementById('custom-max').value, 10) || 3));
  var unit = (document.getElementById('custom-unit').value || '').trim();
  document.getElementById('custom-sheet').hidden = true;
  // 2026-12-18：改由主应用落库（xyStore：内存/LS/IDB 三处一致）并重载本页——
  // 原来直接写 localStorage 再 location.reload，主应用内存缓存/IDB 拿不到新条目，
  // 用户报「自添加食材没显示在清单里」
  post({ type: 'mochi:fridge-custom-add', item: { name: name, base: base, max: max, unit: unit } });
});
document.getElementById('list-sheet').addEventListener('click', (e) => {
  if (e.target.closest('[data-list-close]')) { closeList(); return; }
  const dec = e.target.closest('[data-plan-dec]');
  if (dec) { planChange(dec.dataset.planDec, -1); return; }
  const inc = e.target.closest('[data-plan-inc]');
  if (inc) { planChange(inc.dataset.planInc, 1); return; }
});
document.getElementById('list-send').addEventListener('click', () => {
  const items = listItems();
  if (!items.length) { toast('清单是空的'); return; }
  post({ type: 'mochi:fridge-list-send', items });
});
document.querySelector('.panel-header').addEventListener('click', (e) => {
  if (e.target.closest('[data-req-restock]')) post({ type: 'mochi:fridge-restock-req' });
  if (e.target.closest('[data-trip-accept]')) post({ type: 'mochi:fridge-trip-accept' });
  if (e.target.closest('[data-trip-solo]')) post({ type: 'mochi:fridge-trip-solo' });
});
document.getElementById('list-self').addEventListener('click', () => {
  const items = listItems();
  if (!items.length) { toast('清单是空的'); return; }
  post({ type: 'mochi:fridge-list-self', items });
});
document.getElementById('door-toggle').addEventListener('click', () => setDoor(!doorOpen, true));
document.getElementById('reset-camera').addEventListener('click', () => {
  camera.position.copy(homeCamera);
  controls.target.copy(homeTarget);
  controls.update();
  frameNeeded = true;
  toast('视角已复位');
});

function setPointer(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
}

function slotFromObject(object) {
  let current = object;
  while (current && current !== fridgePlacement) {
    if (Number.isInteger(current.userData.slotIndex)) return current;
    current = current.parent;
  }
  return null;
}

function actuallyVisible(object) {
  let current = object;
  while (current) {
    if (!current.visible) return false;
    current = current.parent;
  }
  return true;
}

function foodHit(event) {
  if (!foodInstances) return null;
  setPointer(event);
  const hits = raycaster.intersectObjects(clickableMeshes, false);
  for (const hit of hits) {
    const slot = slotFromObject(hit.object);
    if (!slot || !actuallyVisible(slot) || slot.userData.animating) continue;
    const type = FOOD_TYPES.find((item) => item.id === slot.userData.foodId);
    const side = `${type.zone}${slot.position.x < 0 ? 'Left' : 'Right'}`;
    if (doorAngles[side] > 0.85) return slot;
  }
  return null;
}

function bindScenePointerEvents() {
  const canvas = renderer.domElement;
  const doorMeshes = new Map();
  for (const hinge of doorHinges) {
    hinge.node.traverse((object) => {
      if (object.isMesh) doorMeshes.set(object, hinge.side);
    });
  }
  const doorHit = (event) => {
    if (!doorMeshes.size) return null;
    setPointer(event);
    const hit = raycaster.intersectObjects([...doorMeshes.keys()], false)[0];
    return hit ? doorMeshes.get(hit.object) : null;
  };

  canvas.setAttribute('aria-label', '三维冰箱：在门体上左右滑动开合冰箱门，拖动空白处旋转视角，点击食材拿出一份。库存按钮提供键盘操作替代。');
  canvas.addEventListener('pointerdown', (event) => {
    pointerDown.set(event.clientX, event.clientY);
    if (event.button !== 0) return;
    const side = doorHit(event);
    if (!side) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    controls.enabled = false;
    hoveredSlot = null;
    canvas.classList.remove('food-hover');
    canvas.classList.add('door-dragging');
    canvas.setPointerCapture(event.pointerId);
    doorDrag = {
      pointerId: event.pointerId,
      side,
      startX: event.clientX,
      startAngle: doorAngles[side],
    };
  }, { capture: true });

  canvas.addEventListener('pointermove', (event) => {
    if (doorDrag && event.pointerId === doorDrag.pointerId) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const rect = canvas.getBoundingClientRect();
      const delta = event.clientX - doorDrag.startX;
      const direction = doorDrag.side.endsWith('Right') ? 1 : -1;
      const angle = THREE.MathUtils.clamp(
        doorDrag.startAngle + (delta * direction / Math.max(rect.width, 240)) * 2.8,
        0,
        MAX_DOOR_ANGLE,
      );
      doorAngles[doorDrag.side] = angle;
      doorTargets[doorDrag.side] = angle;
      frameNeeded = true;
      renderer.shadowMap.needsUpdate = true;
      return;
    }
    const slot = foodHit(event);
    if (slot !== hoveredSlot) {
      hoveredSlot = slot;
      canvas.classList.toggle('food-hover', Boolean(slot));
    }
  }, { capture: true });

  const finishDoorDrag = (event, cancelled = false) => {
    if (!doorDrag || event.pointerId !== doorDrag.pointerId) return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    const drag = doorDrag;
    doorDrag = null;
    const open = cancelled
      ? drag.startAngle > MAX_DOOR_ANGLE * 0.5
      : doorAngles[drag.side] > MAX_DOOR_ANGLE * 0.45;
    doorTargets[drag.side] = open ? MAX_DOOR_ANGLE : 0;
    if (reducedMotion) doorAngles[drag.side] = doorTargets[drag.side];
    controls.enabled = true;
    canvas.classList.remove('door-dragging');
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    syncDoorState();
    const hinge = doorHinges.find((item) => item.side === drag.side);
    const label = `${hinge.zone === 'fresh' ? '上部冷藏' : '下部冷冻'}${hinge.leaf === 'left' ? '左门' : '右门'}`;
    lastActionText = `${label}${open ? '已打开' : '已关闭'} · 可反向滑动${open ? '关门' : '开门'}`;
    renderInventory();
    toast(`${label}${open ? '已打开' : '已关闭'}`);
    return true;
  };

  canvas.addEventListener('pointerup', (event) => {
    if (finishDoorDrag(event)) return;
    if (pointerDown.distanceTo(new THREE.Vector2(event.clientX, event.clientY)) > 7) return;
    const slot = foodHit(event);
    if (slot) {
      takeFood(slot.userData.foodId, true);
      hoveredSlot = null;
      canvas.classList.remove('food-hover');
      return;
    }
    if (!doorOpen && fridgeRoot) {
      setPointer(event);
      if (raycaster.intersectObject(fridgeRoot, true).length) setDoor(true, true);
    }
  }, { capture: true });
  canvas.addEventListener('pointercancel', (event) => finishDoorDrag(event, true), { capture: true });
  canvas.addEventListener('pointerleave', () => {
    hoveredSlot = null;
    canvas.classList.remove('food-hover');
  });
}

function buildContext() {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshStandardMaterial({ color: '#dfe6df', roughness: 0.96 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.081;
  ground.receiveShadow = true;
  scene.add(ground);

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.79, 0.84, 0.075, 96),
    new THREE.MeshStandardMaterial({ color: '#cbd6ce', roughness: 0.68, metalness: 0.08 }),
  );
  pedestal.position.y = -0.041;
  pedestal.receiveShadow = true;
  scene.add(pedestal);
  const inset = new THREE.Mesh(
    new THREE.TorusGeometry(0.70, 0.006, 8, 96),
    new THREE.MeshStandardMaterial({ color: '#aebfb4', roughness: 0.55, metalness: 0.3 }),
  );
  inset.rotation.x = Math.PI / 2;
  inset.position.y = -0.002;
  scene.add(inset);

  const wallMaterial = new THREE.MeshStandardMaterial({ color: '#d9e1da', roughness: 0.95 });
  const cabinetMaterial = new THREE.MeshStandardMaterial({ color: '#c4d0c6', roughness: 0.82 });
  for (let i = -3; i <= 3; i++) {
    const panel = new THREE.Mesh(new RoundedBoxGeometry(0.92, 2.7, 0.07, 2, 0.015), wallMaterial);
    panel.position.set(i * 0.94, 1.27, -2.25 - Math.abs(i) * 0.05);
    panel.receiveShadow = true;
    scene.add(panel);
  }
  for (const side of [-1, 1]) {
    const counter = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.82, 0.60, 3, 0.025), cabinetMaterial);
    counter.position.set(side * 1.55, 0.33, -1.72);
    counter.receiveShadow = true;
    scene.add(counter);
    const top = new THREE.Mesh(new RoundedBoxGeometry(1.06, 0.055, 0.64, 3, 0.018), matContext('#aebdb2'));
    top.position.set(side * 1.55, 0.765, -1.70);
    scene.add(top);
  }
}

function matContext(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.12 });
}

function setupLights() {
  scene.add(new THREE.HemisphereLight(0xe5f1ff, 0x718073, 1.75));
  const key = new THREE.DirectionalLight(0xfff1dc, 3.0);
  key.position.set(3.2, 5.2, 4.0);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  key.shadow.camera.left = -2.2;
  key.shadow.camera.right = 2.2;
  key.shadow.camera.top = 2.8;
  key.shadow.camera.bottom = -1.0;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 12;
  key.shadow.normalBias = 0.018;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xd7eaff, 1.15);
  fill.position.set(-3, 2.2, 2.5);
  scene.add(fill);
  const bounce = new THREE.DirectionalLight(0xd8eadb, 0.35);
  bounce.position.set(0, -1, 1);
  scene.add(bounce);
  interiorLight = new THREE.PointLight(0xd9f2ff, 1.1, 1.4, 2);
  interiorLight.position.set(0, 1.30, 0.12);
  fridgePlacement.add(interiorLight);
  const freezerLight = new THREE.PointLight(0xd9f2ff, 0.65, 0.85, 2);
  freezerLight.position.set(0, 0.37, 0.12);
  fridgePlacement.add(freezerLight);
}

function resize() {
  if (!renderer) return;
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;
  const compact = width < 600;
  if (compactView !== compact) {
    compactView = compact;
    homeCamera.set(compact ? 0 : -0.20, 1.66, compact ? 5.20 : 4.05);
    homeTarget.set(compact ? 0 : -0.20, compact ? 0.96 : 0.95, 0);
    camera.position.copy(homeCamera);
    controls.target.copy(homeTarget);
    controls.update();
  }
  camera.aspect = width / Math.max(height, 1);
  camera.fov = compact ? 40 : 41;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
  renderer.render(scene, camera);
}

// 2026-12-18：手机端「冰箱库存」面板可上下拖拉调高（自由高度 20%~92%，不吸附、不记忆，每次默认 55dvh）
function initPanelDrag() {
  const panel = document.querySelector('.inventory-panel');
  const grip = document.getElementById('panel-grip');
  if (!panel || !grip) return;
  const mq = window.matchMedia('(max-width: 760px)');
  let drag = null;
  function applyH(px) {
    const vh = window.innerHeight;
    const h = Math.max(vh * 0.20, Math.min(vh * 0.92, px));
    document.documentElement.style.setProperty('--inv-h', h + 'px');
    try { resize(); } catch (e) {}
  }
  grip.addEventListener('pointerdown', (e) => {
    if (!mq.matches) return;
    drag = { y: e.clientY, h: panel.getBoundingClientRect().height, id: e.pointerId };
    try { grip.setPointerCapture(e.pointerId); } catch (err) {}
    document.body.classList.add('inv-dragging');
    e.preventDefault();
  });
  grip.addEventListener('pointermove', (e) => {
    if (!drag) return;
    applyH(drag.h + (drag.y - e.clientY));
  });
  function end() {
    if (!drag) return;
    drag = null;
    document.body.classList.remove('inv-dragging');
  }
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
  grip.addEventListener('lostpointercapture', end);
  // 不记忆：窗体重排/转屏（且没在拖）→ 回默认 55dvh
  window.addEventListener('resize', () => {
    if (!drag) document.documentElement.style.removeProperty('--inv-h');
  });
}

function updateAnimations(dt) {
  const smoothing = reducedMotion ? 1 : 1 - Math.exp(-dt * 7.5);
  for (const side of DOOR_SIDES) {
    if (doorDrag?.side === side) continue;
    doorAngles[side] += (doorTargets[side] - doorAngles[side]) * smoothing;
    if (Math.abs(doorTargets[side] - doorAngles[side]) < 0.001) doorAngles[side] = doorTargets[side];
  }
  for (const hinge of doorHinges) hinge.node.rotation.y = doorAngles[hinge.side] * hinge.direction;
  if (interiorLight) interiorLight.intensity = 0.12 + (Math.max(...Object.values(doorAngles)) / MAX_DOOR_ANGLE) * 0.48;

  for (let i = animations.length - 1; i >= 0; i--) {
    const animation = animations[i];
    animation.elapsed += dt;
    if (animation.elapsed < 0) continue;
    const raw = Math.min(animation.elapsed / animation.duration, 1);
    const ease = 1 - Math.pow(1 - raw, 3);
    const slot = animation.slot;
    if (animation.kind === 'take') {
      slot.position.lerpVectors(animation.from, animation.to, ease);
      slot.scale.setScalar(Math.max(0.01, 1 - ease * 0.65));
      if (raw >= 1) {
        slot.visible = false;
        slot.position.copy(slot.userData.home);
        slot.scale.setScalar(1);
        slot.userData.animating = false;
        animations.splice(i, 1);
      }
    } else {
      const overshoot = raw < 0.8 ? ease * 1.08 : 1.08 - ((raw - 0.8) / 0.2) * 0.08;
      slot.scale.setScalar(Math.max(0.01, overshoot));
      if (raw >= 1) {
        slot.scale.setScalar(1);
        slot.userData.animating = false;
        animations.splice(i, 1);
      }
    }
  }
}

function draw() {
  controls.update();
  renderer.render(scene, camera);
  frameNeeded = false;
}

async function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  viewport.prepend(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color('#e8ede8');
  scene.fog = new THREE.Fog('#e8ede8', 5.2, 13.5);
  camera = new THREE.PerspectiveCamera(35, 1, 0.02, 32);
  camera.position.copy(homeCamera);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(homeTarget);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.enablePan = false;
  controls.minDistance = 1.85;
  controls.maxDistance = 6.8;
  controls.minPolarAngle = 0.92;
  controls.maxPolarAngle = 1.48;
  controls.minAzimuthAngle = -1.08;
  controls.maxAzimuthAngle = 1.08;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.72;
  room.dispose();
  pmrem.dispose();

  fridgePlacement = new THREE.Group();
  fridgePlacement.name = 'fridge-placement';
  scene.add(fridgePlacement);
  buildContext();
  setupLights();

  fridgeRoot = createFridge();
  fridgePlacement.add(fridgeRoot);
  fridgeRoot.updateMatrixWorld(true);
  for (const hinge of fridgeRoot.userData.hinges) {
    hinge.node.rotation.y = doorAngles[hinge.side] * hinge.direction;
    doorHinges.push(hinge);
  }

  foodInstances = createFoodInstances(fridgePlacement);
  for (const slots of foodInstances.values()) {
    for (const slot of slots) slot.traverse((object) => { if (object.isMesh) clickableMeshes.push(object); });
  }
  bindScenePointerEvents();
  renderInventory();
  updateDoorUI();
  resize();
  addEventListener('resize', resize);
  initPanelDrag();
  updateAnimations(0);
  draw();

  window.__seek = () => { draw(); };
  window.__play = () => clock.getDelta();
  window.__SCENE_READY__ = true;
  loading.classList.add('done');
  post({ type: 'mochi:fridge-ready' });
  setTimeout(() => { loading.style.display = 'none'; }, 260);

  if (!captureMode) {
    renderer.setAnimationLoop(() => {
      const dt = Math.min(clock.getDelta(), 1);
      const moving = animations.length > 0 || Boolean(doorDrag) ||
        DOOR_SIDES.some((side) => Math.abs(doorTargets[side] - doorAngles[side]) > 0.001);
      updateAnimations(dt);
      const controlsChanged = controls.update();
      if (moving || controlsChanged || frameNeeded) {
        if (moving) renderer.shadowMap.needsUpdate = true;
        renderer.render(scene, camera);
        frameNeeded = false;
      }
    });
  } else {
    loading.style.display = 'none';
  }
}

init().catch((error) => {
  console.error('Fridge initialization failed:', error);
  window.__SCENE_ERROR__ = String(error);
  document.getElementById('loading-inner').style.display = 'none';
  document.getElementById('load-error').style.display = 'block';
});
