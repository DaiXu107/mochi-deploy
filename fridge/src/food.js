import * as THREE from '../vendor/three.module.js';
import { RoundedBoxGeometry } from '../vendor/addons/geometries/RoundedBoxGeometry.js';

export const FOOD_TYPES = [
  // Upper fresh-food chamber: wide shelves and paired crispers.
  { id: 'milk', name: '鲜牛奶', short: '牛奶', category: '乳饮', zone: 'fresh', unit: '瓶', max: 4, initial: 3, shelf: 1.525, x: -0.39, icon: 'Milk', color: '#7ea6c9', note: '冷藏乳品 · 建议 0–4°C', columns: 2, spacing: 0.055 },
  { id: 'water', name: '矿泉水', short: '矿泉水', category: '饮料', zone: 'fresh', unit: '瓶', max: 6, initial: 4, shelf: 1.525, x: -0.19, icon: 'GlassWater', color: '#75aeb8', note: '饮用天然水 · 日常补水', columns: 3, spacing: 0.048 },
  { id: 'juice', name: '橙汁', short: '橙汁', category: '饮料', zone: 'fresh', unit: '盒', max: 4, initial: 2, shelf: 1.525, x: 0.030, icon: 'GlassWater', color: '#e5a04b', note: '非浓缩还原 · 冷藏风味更佳', columns: 2, spacing: 0.060 },
  { id: 'soda', name: '气泡水', short: '气泡水', category: '饮料', zone: 'fresh', unit: '罐', max: 6, initial: 4, shelf: 1.525, x: 0.255, icon: 'CupSoda', color: '#6c9fa3', note: '无糖气泡水 · 青柠风味', columns: 3, spacing: 0.048 },
  { id: 'chips', name: '原味薯片', short: '薯片', category: '零食', zone: 'fresh', unit: '袋', max: 3, initial: 2, shelf: 1.525, x: 0.435, icon: 'Package', color: '#d6b84f', note: '原味薯片 · 放在干燥搁架', columns: 2, spacing: 0.055, scale: 0.85 },
  { id: 'yogurt', name: '原味酸奶', short: '酸奶', category: '乳饮', zone: 'fresh', unit: '杯', max: 6, initial: 4, shelf: 1.235, x: -0.420, icon: 'CupSoda', color: '#b68fa9', note: '低温发酵乳 · 醇厚原味', columns: 3, spacing: 0.047 },
  { id: 'eggs', name: '鲜鸡蛋', short: '鸡蛋', category: '蛋白', zone: 'fresh', unit: '盒', max: 2, initial: 1, shelf: 1.235, x: -0.260, icon: 'Egg', color: '#b9a88e', note: '每盒 6 枚 · 尖头朝下存放', columns: 2, spacing: 0.090, scale: 0.8 },
  { id: 'butter', name: '淡味黄油', short: '黄油', category: '乳品', zone: 'fresh', unit: '块', max: 3, initial: 2, shelf: 1.235, x: -0.090, icon: 'Cheese', color: '#e6c878', note: '淡味动物黄油 · 烘焙烹饪两用', columns: 3, spacing: 0.052 },
  { id: 'cheese', name: '高达芝士', short: '芝士', category: '乳品', zone: 'fresh', unit: '块', max: 3, initial: 2, shelf: 1.235, x: 0.080, icon: 'Cheese', color: '#e3bd57', note: '熟成芝士 · 奶香浓郁', columns: 3, spacing: 0.055, scale: 0.8 },
  { id: 'leftovers', name: '保鲜餐盒', short: '餐盒', category: '熟食', zone: 'fresh', unit: '盒', max: 4, initial: 3, shelf: 1.235, x: 0.250, icon: 'Package', color: '#8da9a0', note: '熟食密封冷藏 · 建议尽快食用', columns: 2, spacing: 0.070 },
  { id: 'cheeseSticks', name: '奶酪棒', short: '奶酪棒', category: '乳品', zone: 'fresh', unit: '袋', max: 3, initial: 2, shelf: 1.235, x: 0.420, icon: 'Cheese', color: '#7da2c1', note: '独立小包装 · 冷藏即食', columns: 2, spacing: 0.052, scale: 0.8 },
  { id: 'bread', name: '全麦面包', short: '面包', category: '早餐', zone: 'fresh', unit: '袋', max: 2, initial: 1, shelf: 0.930, x: -0.420, icon: 'Package', color: '#c99c61', note: '全麦切片 · 早餐搭配', columns: 2, spacing: 0.095 },
  { id: 'watermelon', name: '小西瓜', short: '西瓜', category: '果蔬', zone: 'fresh', unit: '个', max: 1, initial: 1, shelf: 0.930, x: -0.230, icon: 'Citrus', color: '#6c9b5c', note: '整颗小西瓜 · 放在宽搁架中央', columns: 1, spacing: 0.05 },
  { id: 'banana', name: '香蕉', short: '香蕉', category: '果蔬', zone: 'fresh', unit: '把', max: 3, initial: 2, shelf: 0.930, x: 0.000, icon: 'Citrus', color: '#e4c957', note: '成熟香蕉 · 建议尽快食用', columns: 3, spacing: 0.060 },
  { id: 'cucumber', name: '黄瓜', short: '黄瓜', category: '果蔬', zone: 'fresh', unit: '份', max: 4, initial: 3, shelf: 0.930, x: 0.160, icon: 'Sprout', color: '#639567', note: '清脆黄瓜 · 洗净擦干冷藏', columns: 2, spacing: 0.055 },
  { id: 'cantaloupe', name: '哈密瓜', short: '哈密瓜', category: '水果', zone: 'fresh', unit: '个', max: 1, initial: 1, shelf: 0.930, x: 0.335, icon: 'Citrus', color: '#c7b875', note: '网纹哈密瓜 · 成熟后冷藏', columns: 1, spacing: 0.05, scale: 0.85 },
  { id: 'strawberry', name: '草莓', short: '草莓', category: '水果', zone: 'fresh', unit: '盒', max: 3, initial: 2, shelf: 0.930, x: 0.455, icon: 'Apple', color: '#d95e62', note: '当季草莓 · 带叶盒装', columns: 2, spacing: 0.045, scale: 0.75 },
  { id: 'apple', name: '红苹果', short: '苹果', category: '果蔬', zone: 'fresh', unit: '个', max: 6, initial: 4, shelf: 0.720, x: -0.420, icon: 'Apple', color: '#d86658', note: '清脆多汁 · 左侧果蔬抽屉', columns: 3, spacing: 0.052, scale: 0.9 },
  { id: 'tomato', name: '小番茄', short: '番茄', category: '果蔬', zone: 'fresh', unit: '份', max: 8, initial: 5, shelf: 0.720, x: -0.280, icon: 'Citrus', color: '#d97a55', note: '每份约 100g · 酸甜适口', columns: 4, spacing: 0.040, scale: 0.85 },
  { id: 'broccoli', name: '西兰花', short: '西兰花', category: '果蔬', zone: 'fresh', unit: '颗', max: 3, initial: 2, shelf: 0.720, x: -0.140, icon: 'Sprout', color: '#56845d', note: '新鲜西兰花 · 高湿抽屉保鲜', columns: 3, spacing: 0.055 },
  { id: 'carrot', name: '胡萝卜', short: '胡萝卜', category: '果蔬', zone: 'fresh', unit: '把', max: 4, initial: 3, shelf: 0.720, x: 0.000, icon: 'Carrot', color: '#d88b48', note: '带叶胡萝卜 · 清甜爽脆', columns: 2, spacing: 0.060, scale: 0.75 },
  { id: 'blueberry', name: '蓝莓', short: '蓝莓', category: '果蔬', zone: 'fresh', unit: '盒', max: 4, initial: 2, shelf: 0.720, x: 0.140, icon: 'Grape', color: '#7182ad', note: '当季蓝莓 · 果粉完整', columns: 2, spacing: 0.055, scale: 0.75 },
  { id: 'cherry', name: '樱桃', short: '樱桃', category: '水果', zone: 'fresh', unit: '盒', max: 3, initial: 2, shelf: 0.720, x: 0.280, icon: 'Apple', color: '#b84f5d', note: '带柄樱桃 · 小巧盒装', columns: 2, spacing: 0.045, scale: 0.75 },
  { id: 'starfruit', name: '杨桃', short: '杨桃', category: '水果', zone: 'fresh', unit: '个', max: 3, initial: 2, shelf: 0.720, x: 0.420, icon: 'Citrus', color: '#d6c34f', note: '五角杨桃 · 切片可见星形', columns: 2, spacing: 0.050, scale: 0.75 },

  // Lower freezer: six drawers in two independent columns.
  { id: 'dumplings', name: '速冻饺子', short: '饺子', category: '冷冻面点', zone: 'freezer', unit: '盒', max: 3, initial: 2, shelf: 0.545, x: -0.420, icon: 'Snowflake', color: '#6f9e9a', note: '冷冻面点 · 建议 -18°C 保存', columns: 3, spacing: 0.055, scale: 0.65 },
  { id: 'icecream', name: '香草冰淇淋', short: '冰淇淋', category: '冷冻甜品', zone: 'freezer', unit: '桶', max: 2, initial: 1, shelf: 0.545, x: -0.250, icon: 'IceCreamBowl', color: '#b69cc5', note: '香草风味 · 冷冻保存', columns: 2, spacing: 0.075, scale: 0.9 },
  { id: 'pizza', name: '速冻披萨', short: '披萨', category: '冷冻即食', zone: 'freezer', unit: '盒', max: 3, initial: 2, shelf: 0.545, x: -0.050, icon: 'Package', color: '#c9875e', note: '芝士披萨 · 烤箱加热即食', columns: 3, spacing: 0.055, scale: 0.85 },
  { id: 'hotpot', name: '火锅底料', short: '火锅底料', category: '冷冻调味', zone: 'freezer', unit: '袋', max: 3, initial: 2, shelf: 0.545, x: 0.180, icon: 'Package', color: '#b94f3f', note: '牛油麻辣 · 冷冻锁香', columns: 2, spacing: 0.055, scale: 0.8 },
  { id: 'fries', name: '冷冻薯条', short: '薯条', category: '冷冻即食', zone: 'freezer', unit: '袋', max: 3, initial: 2, shelf: 0.545, x: 0.400, icon: 'Package', color: '#d7ad55', note: '原切薯条 · 无需解冻油炸', columns: 3, spacing: 0.052 },
  { id: 'buns', name: '小笼包', short: '小笼包', category: '冷冻面点', zone: 'freezer', unit: '盒', max: 3, initial: 2, shelf: 0.345, x: -0.430, icon: 'Package', color: '#c6aa7d', note: '手工包制 · 蒸热即食', columns: 3, spacing: 0.055, scale: 0.65 },
  { id: 'salmon', name: '三文鱼排', short: '三文鱼', category: '冷冻海鲜', zone: 'freezer', unit: '块', max: 2, initial: 1, shelf: 0.345, x: -0.260, icon: 'Fish', color: '#df896d', note: '厚切鱼排 · 独立包装', columns: 2, spacing: 0.080, scale: 0.75 },
  { id: 'shrimp', name: '鲜冻虾仁', short: '虾仁', category: '冷冻海鲜', zone: 'freezer', unit: '盒', max: 3, initial: 2, shelf: 0.345, x: -0.090, icon: 'Shrimp', color: '#df998d', note: '去壳虾仁 · 冷冻保存', columns: 3, spacing: 0.055, scale: 0.65 },
  { id: 'meat', name: '冷鲜肉排', short: '肉排', category: '冷冻肉类', zone: 'freezer', unit: '盘', max: 3, initial: 2, shelf: 0.345, x: 0.090, icon: 'Package', color: '#b96c68', note: '分切肉排 · 托盘覆膜冷冻', columns: 2, spacing: 0.055, scale: 0.7 },
  { id: 'friedShrimp', name: '炸虾球', short: '炸虾球', category: '冷冻即食', zone: 'freezer', unit: '盒', max: 3, initial: 2, shelf: 0.345, x: 0.270, icon: 'Shrimp', color: '#d4a55c', note: '酥炸虾球 · 加热即食', columns: 2, spacing: 0.055, scale: 0.7 },
  { id: 'chicken', name: '冷冻鸡翅', short: '鸡翅', category: '冷冻肉类', zone: 'freezer', unit: '袋', max: 3, initial: 2, shelf: 0.345, x: 0.430, icon: 'Package', color: '#d6a18a', note: '生鲜鸡翅 · 分装冷冻保存', columns: 3, spacing: 0.052 },
  { id: 'peas', name: '速冻青豆', short: '青豆', category: '冷冻蔬菜', zone: 'freezer', unit: '袋', max: 3, initial: 2, shelf: 0.145, x: -0.255, icon: 'Sprout', color: '#70a071', note: '速冻锁鲜 · 无需解冻直接烹饪', columns: 3, spacing: 0.055, scale: 0.8 },
  { id: 'corn', name: '甜玉米粒', short: '玉米粒', category: '冷冻蔬菜', zone: 'freezer', unit: '袋', max: 3, initial: 2, shelf: 0.145, x: 0.255, icon: 'Sprout', color: '#d8b957', note: '甜玉米粒 · 炒饭沙拉皆宜', columns: 3, spacing: 0.055 },
];

const materialCache = new Map();
function mat(color, roughness = 0.65, metalness = 0) {
  const key = `${color}/${roughness}/${metalness}`;
  if (!materialCache.has(key)) materialCache.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  return materialCache.get(key);
}

function mesh(geometry, material, parent, position = [0, 0, 0], scale) {
  const item = new THREE.Mesh(geometry, material);
  item.position.set(...position);
  if (scale) item.scale.set(...scale);
  item.castShadow = true;
  item.receiveShadow = true;
  parent.add(item);
  return item;
}

function labelTexture(text, accent) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f7f6ef';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 256, 26);
  ctx.fillRect(0, 134, 256, 26);
  ctx.fillStyle = '#263c36';
  ctx.font = '600 58px "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 82);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function addLabel(group, text, color, width, height, y, z) {
  const material = new THREE.MeshBasicMaterial({ map: labelTexture(text, color), toneMapped: false });
  const label = mesh(new THREE.PlaneGeometry(width, height), material, group, [0, y, z]);
  label.castShadow = false;
  return label;
}

function icecreamModel() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.044, 0.039, 0.060, 24), mat('#e8dfec', 0.55), g, [0, 0.030, 0]);
  mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.009, 24), mat('#a78bb6', 0.45), g, [0, 0.064, 0]);
  addLabel(g, '香草', '#a78bb6', 0.058, 0.027, 0.032, 0.043);
  return g;
}

function peasModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.075, 0.105, 0.026, 3, 0.005), mat('#78a575', 0.72), g, [0, 0.0525, 0]);
  addLabel(g, '青豆', '#6c9b69', 0.058, 0.035, 0.063, 0.0135);
  for (let i = 0; i < 3; i++) mesh(new THREE.SphereGeometry(0.009, 12, 8), mat('#a9c98c', 0.65), g, [-0.020 + i * 0.020, 0.027, 0.017]);
  return g;
}

function shrimpModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.112, 0.022, 0.078, 3, 0.005), mat('#a9c5c5', 0.65), g, [0, 0.011, 0]);
  for (let i = 0; i < 3; i++) {
    const shrimp = mesh(new THREE.TorusGeometry(0.017, 0.006, 8, 18, Math.PI * 1.55), mat(i % 2 ? '#e9a397' : '#df9186', 0.55), g, [-0.032 + i * 0.032, 0.030, 0]);
    shrimp.rotation.x = Math.PI / 2;
    shrimp.rotation.z = i * 0.45;
  }
  return g;
}

function bunsModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.112, 0.018, 0.080, 3, 0.004), mat('#a58d69', 0.85), g, [0, 0.009, 0]);
  for (let i = 0; i < 3; i++) {
    mesh(new THREE.SphereGeometry(0.022, 16, 12), mat('#eee6d4', 0.82), g, [-0.033 + i * 0.033, 0.034, 0], [1, 0.85, 1]);
    mesh(new THREE.ConeGeometry(0.005, 0.010, 8), mat('#d8cbb5', 0.85), g, [-0.033 + i * 0.033, 0.055, 0]);
  }
  return g;
}

function salmonModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.110, 0.026, 0.075, 3, 0.007), mat('#df896d', 0.55), g, [0, 0.013, 0]);
  for (let i = 0; i < 3; i++) {
    const stripe = mesh(new RoundedBoxGeometry(0.005, 0.003, 0.068, 2, 0.001), mat('#f5d5bd', 0.6), g, [-0.032 + i * 0.032, 0.028, 0]);
    stripe.rotation.y = -0.16;
  }
  return g;
}

function sodaModel(seed = 0) {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.090, 24), mat(seed % 2 ? '#77a9a4' : '#689b9d', 0.34, 0.35), g, [0, 0.045, 0]);
  mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.004, 24), mat('#c8ceca', 0.25, 0.8), g, [0, 0.092, 0]);
  mesh(new THREE.TorusGeometry(0.007, 0.0015, 6, 14), mat('#8d9994', 0.3, 0.7), g, [0, 0.095, 0]).rotation.x = Math.PI / 2;
  addLabel(g, '气泡', '#679b9d', 0.039, 0.027, 0.046, 0.0265);
  return g;
}

function cheeseModel() {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.050, 0);
  shape.lineTo(0.050, 0);
  shape.lineTo(-0.050, 0.060);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.050, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 });
  mesh(geometry, mat('#e5be55', 0.58), g, [0, 0.003, -0.025]);
  for (const [x, y, size] of [[-0.025, 0.018, 0.007], [-0.025, 0.040, 0.005], [0.010, 0.014, 0.006]]) {
    mesh(new THREE.SphereGeometry(size, 12, 8), mat('#c99a3e', 0.75), g, [x, y, 0.028], [1, 1, 0.25]);
  }
  return g;
}

function blueberryModel(seed = 0) {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.082, 0.018, 0.066, 3, 0.004), mat('#b8c5c0', 0.65), g, [0, 0.009, 0]);
  const positions = [[-0.023, -0.016], [0, -0.018], [0.023, -0.012], [-0.014, 0.015], [0.015, 0.014]];
  positions.forEach(([x, z], i) => mesh(new THREE.SphereGeometry(0.015, 14, 10), mat((i + seed) % 2 ? '#53658e' : '#6476a0', 0.7), g, [x, 0.029, z]));
  return g;
}

function carrotModel(seed = 0) {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const x = -0.025 + i * 0.025;
    const carrot = mesh(new THREE.ConeGeometry(0.014, 0.095, 16), mat(i % 2 ? '#d98543' : '#e0944d', 0.68), g, [x, 0.052, 0]);
    carrot.rotation.z = Math.PI + (i - 1) * 0.08;
    for (let leaf = 0; leaf < 2; leaf++) {
      const greens = mesh(new THREE.SphereGeometry(0.018, 10, 8), mat('#648256', 0.82), g, [x + (leaf ? 0.008 : -0.008), 0.111, 0], [0.4, 1, 0.35]);
      greens.rotation.z = (leaf ? 1 : -1) * (0.25 + seed * 0.03);
    }
  }
  return g;
}

function dumplingsModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.130, 0.090, 0.085, 3, 0.006), mat('#d9e6df', 0.72), g, [0, 0.045, 0]);
  mesh(new RoundedBoxGeometry(0.132, 0.015, 0.087, 2, 0.004), mat('#6f9e9a', 0.58), g, [0, 0.086, 0]);
  mesh(new THREE.TorusGeometry(0.018, 0.005, 8, 20, Math.PI), mat('#f3f0df', 0.75), g, [0, 0.048, 0.044]).rotation.z = Math.PI;
  addLabel(g, '饺子', '#6f9e9a', 0.070, 0.032, 0.044, 0.0435);
  return g;
}

function milkModel() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.031, 0.035, 0.122, 24), mat('#f3f3e9', 0.38), g, [0, 0.061, 0]);
  mesh(new THREE.CylinderGeometry(0.020, 0.031, 0.028, 24), mat('#f3f3e9', 0.38), g, [0, 0.136, 0]);
  mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.015, 24), mat('#6b9aba', 0.45), g, [0, 0.157, 0]);
  mesh(new THREE.TorusGeometry(0.0325, 0.003, 8, 24), mat('#87a9c2', 0.55), g, [0, 0.065, 0]).rotation.x = Math.PI / 2;
  addLabel(g, '鲜奶', '#7ea6c9', 0.052, 0.035, 0.072, 0.0342);
  return g;
}

function juiceModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.061, 0.125, 0.052, 3, 0.004), mat('#f2e8d2', 0.62), g, [0, 0.0625, 0]);
  const roof = mesh(new THREE.ConeGeometry(0.044, 0.027, 4), mat('#e9a147', 0.62), g, [0, 0.1385, 0]);
  roof.rotation.y = Math.PI / 4;
  mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.009, 16), mat('#f6f2e7', 0.5), g, [0.014, 0.154, 0.006]);
  addLabel(g, '橙汁', '#e5a04b', 0.050, 0.043, 0.066, 0.0265);
  return g;
}

function eggsModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.112, 0.040, 0.080, 3, 0.008), mat('#a99c83', 0.92), g, [0, 0.020, 0]);
  mesh(new RoundedBoxGeometry(0.114, 0.018, 0.082, 3, 0.008), mat('#c8bda5', 0.9), g, [0, 0.047, 0]);
  for (let i = 0; i < 3; i++) {
    mesh(new RoundedBoxGeometry(0.004, 0.012, 0.070, 2, 0.002), mat('#9c9078', 0.9), g, [-0.036 + i * 0.036, 0.058, 0]);
  }
  addLabel(g, '鲜蛋', '#9c8e72', 0.064, 0.025, 0.047, 0.0415);
  return g;
}

function yogurtModel() {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.058, 24), mat('#f1eee8', 0.55), g, [0, 0.029, 0]);
  mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.006, 24), mat('#b68fa9', 0.4), g, [0, 0.061, 0]);
  mesh(new THREE.TorusGeometry(0.0255, 0.002, 6, 24), mat('#cfb4c5', 0.5), g, [0, 0.031, 0]).rotation.x = Math.PI / 2;
  addLabel(g, '酸奶', '#b68fa9', 0.039, 0.023, 0.031, 0.0268);
  return g;
}

function appleModel(seed = 0) {
  const g = new THREE.Group();
  const fruit = mesh(new THREE.SphereGeometry(0.034, 24, 18), mat(seed % 2 ? '#c95043' : '#d76050', 0.48), g, [0, 0.034, 0], [1, 0.94, 1]);
  fruit.rotation.y = seed * 0.7;
  mesh(new THREE.CylinderGeometry(0.0024, 0.003, 0.018, 8), mat('#5d4931', 0.9), g, [0, 0.071, 0]).rotation.z = -0.18;
  const leaf = mesh(new THREE.SphereGeometry(0.012, 12, 8), mat('#638158', 0.78), g, [0.010, 0.073, 0], [1, 0.16, 0.48]);
  leaf.rotation.z = 0.45;
  return g;
}

function tomatoModel(seed = 0) {
  const g = new THREE.Group();
  mesh(new THREE.SphereGeometry(0.027, 20, 16), mat(seed % 2 ? '#d96043' : '#e2724f', 0.48), g, [0, 0.027, 0], [1, 0.88, 1]);
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 0.4 + seed * 0.17;
    const leaf = mesh(new THREE.ConeGeometry(0.006, 0.022, 5), mat('#587449', 0.8), g, [Math.cos(angle) * 0.008, 0.052, Math.sin(angle) * 0.008]);
    leaf.rotation.z = Math.PI / 2.5;
    leaf.rotation.y = -angle;
  }
  return g;
}

function waterModel() {
  const g = new THREE.Group();
  const plastic = new THREE.MeshPhysicalMaterial({ color: '#d9f0f2', transparent: true, opacity: 0.72, roughness: 0.22, transmission: 0.25 });
  mesh(new THREE.CylinderGeometry(0.027, 0.030, 0.115, 24), plastic, g, [0, 0.058, 0]);
  mesh(new THREE.CylinderGeometry(0.017, 0.026, 0.030, 24), plastic, g, [0, 0.130, 0]);
  mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.016, 20), mat('#5c9ea8', 0.45), g, [0, 0.153, 0]);
  for (const y of [0.025, 0.044, 0.098]) mesh(new THREE.TorusGeometry(0.0285, 0.0018, 6, 24), mat('#b4d8da', 0.35), g, [0, y, 0]).rotation.x = Math.PI / 2;
  addLabel(g, '泉水', '#67a4ae', 0.045, 0.032, 0.068, 0.029);
  return g;
}

function butterModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.082, 0.040, 0.052, 3, 0.005), mat('#efd58a', 0.58), g, [0, 0.020, 0]);
  mesh(new RoundedBoxGeometry(0.042, 0.043, 0.055, 2, 0.003), mat('#f4f0df', 0.75), g, [0, 0.021, 0]);
  addLabel(g, '黄油', '#c29d4e', 0.039, 0.025, 0.022, 0.028);
  return g;
}

function leftoversModel(seed = 0) {
  const g = new THREE.Group();
  const clear = new THREE.MeshPhysicalMaterial({ color: '#d6e6e0', transparent: true, opacity: 0.48, roughness: 0.24, transmission: 0.22 });
  mesh(new RoundedBoxGeometry(0.105, 0.062, 0.080, 3, 0.006), clear, g, [0, 0.031, 0]);
  for (let i = 0; i < 5; i++) {
    mesh(new RoundedBoxGeometry(0.025, 0.022, 0.025, 2, 0.004), mat(i % 2 ? '#d8a261' : '#7fa069', 0.8), g, [-0.030 + (i % 3) * 0.030, 0.030, -0.018 + Math.floor(i / 3) * 0.034]);
  }
  mesh(new RoundedBoxGeometry(0.110, 0.012, 0.085, 3, 0.004), mat(seed % 2 ? '#85a99c' : '#9fb8ad', 0.5), g, [0, 0.066, 0]);
  return g;
}

function breadModel() {
  const g = new THREE.Group();
  const bag = new THREE.MeshPhysicalMaterial({ color: '#e9e2cd', transparent: true, opacity: 0.32, roughness: 0.32, transmission: 0.25, depthWrite: false });
  mesh(new RoundedBoxGeometry(0.115, 0.095, 0.075, 3, 0.012), bag, g, [0, 0.048, 0]);
  for (let i = 0; i < 4; i++) {
    mesh(new RoundedBoxGeometry(0.082, 0.070, 0.012, 3, 0.014), mat('#b9864e', 0.82), g, [0, 0.047, -0.026 + i * 0.017]);
    mesh(new RoundedBoxGeometry(0.068, 0.056, 0.013, 3, 0.012), mat('#e2bd7d', 0.86), g, [0, 0.047, -0.025 + i * 0.017]);
  }
  mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.035, 8), mat('#6e8c75', 0.65), g, [0, 0.106, 0]).rotation.z = Math.PI / 2;
  addLabel(g, '全麦', '#9e784b', 0.055, 0.030, 0.050, 0.039);
  return g;
}

function watermelonModel() {
  const g = new THREE.Group();
  const radius = 0.105;
  mesh(new THREE.SphereGeometry(radius, 36, 24), mat('#76a65e', 0.52), g, [0, radius, 0], [1, 1.08, 1]);
  for (let stripe = 0; stripe < 10; stripe++) {
    const angle = stripe * Math.PI * 0.2;
    const points = [];
    for (let i = 0; i <= 20; i++) {
      const latitude = -1.35 + i / 20 * 2.70;
      const r = Math.cos(latitude) * (radius + 0.001);
      points.push(new THREE.Vector3(Math.cos(angle) * r, radius + Math.sin(latitude) * radius * 1.08, Math.sin(angle) * r));
    }
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 28, 0.0024, 5, false), mat(stripe % 2 ? '#365e3c' : '#496f42', 0.62), g);
  }
  mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.025, 10), mat('#65734a', 0.85), g, [0, 0.226, 0]).rotation.z = -0.25;
  return g;
}

function bananaModel(seed = 0) {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const banana = mesh(new THREE.TorusGeometry(0.042, 0.009, 10, 24, Math.PI * 1.25), mat(i % 2 ? '#e5c54c' : '#edd162', 0.62), g, [(i - 1) * 0.014, 0.035 + i * 0.006, (i - 1) * 0.014]);
    banana.rotation.set(0.35, seed * 0.18 + i * 0.16, -0.35);
  }
  mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.030, 10), mat('#6d7040', 0.8), g, [-0.035, 0.071, 0]).rotation.z = -0.65;
  return g;
}

function cucumberModel(seed = 0) {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const cucumber = mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.105, 16), mat(i % 2 ? '#3f794c' : '#4b8754', 0.68), g, [(i - 1) * 0.022, 0.022 + i * 0.005, 0]);
    cucumber.rotation.z = Math.PI / 2 + (i - 1) * 0.10;
    cucumber.rotation.y = seed * 0.12;
    for (let dot = 0; dot < 3; dot++) mesh(new THREE.SphereGeometry(0.0024, 6, 5), mat('#83a66d', 0.8), g, [-0.030 + dot * 0.028, 0.037 + i * 0.005, (i - 1) * 0.022]);
  }
  return g;
}

function broccoliModel(seed = 0) {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.015, 0.022, 0.065, 12), mat('#91ad72', 0.78), g, [0, 0.033, 0]);
  const crowns = [[0, 0.078, 0], [-0.025, 0.070, 0], [0.025, 0.070, 0], [-0.014, 0.073, -0.022], [0.016, 0.077, -0.020], [0, 0.068, 0.025]];
  crowns.forEach(([x, y, z], i) => mesh(new THREE.SphereGeometry(0.026, 14, 10), mat((i + seed) % 2 ? '#3f7349' : '#4d8051', 0.84), g, [x, y, z], [1, 0.85, 1]));
  return g;
}

function pizzaModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.120, 0.026, 0.108, 3, 0.006), mat('#c77c4e', 0.72), g, [0, 0.013, 0]);
  mesh(new THREE.CylinderGeometry(0.041, 0.041, 0.004, 28), mat('#e4bd61', 0.72), g, [0, 0.029, 0]);
  for (const [x, z] of [[-0.018, -0.012], [0.019, -0.008], [0, 0.020]]) mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.003, 12), mat('#b95843', 0.7), g, [x, 0.033, z]);
  addLabel(g, '披萨', '#b65f3e', 0.067, 0.028, 0.014, 0.055);
  return g;
}

function friesModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.074, 0.092, 0.028, 3, 0.006), mat('#d9a947', 0.7), g, [0, 0.046, 0]);
  for (let i = 0; i < 5; i++) {
    const fry = mesh(new RoundedBoxGeometry(0.008, 0.048, 0.008, 2, 0.002), mat('#edcf77', 0.78), g, [-0.026 + i * 0.013, 0.104 + (i % 2) * 0.008, 0]);
    fry.rotation.z = (i - 2) * 0.07;
  }
  addLabel(g, '薯条', '#bd7440', 0.057, 0.034, 0.050, 0.015);
  return g;
}

function chickenModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.080, 0.096, 0.030, 3, 0.006), mat('#d9a38e', 0.7), g, [0, 0.048, 0]);
  for (let i = 0; i < 3; i++) {
    mesh(new THREE.SphereGeometry(0.016, 12, 9), mat('#edc0a6', 0.76), g, [-0.023 + i * 0.023, 0.030, 0.019], [1.2, 0.8, 0.55]);
    mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.020, 8), mat('#f1e3cc', 0.85), g, [-0.023 + i * 0.023, 0.049, 0.019]).rotation.z = (i - 1) * 0.25;
  }
  addLabel(g, '鸡翅', '#b97864', 0.060, 0.032, 0.068, 0.016);
  return g;
}

function cornModel(seed = 0) {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(0.075, 0.105, 0.026, 3, 0.005), mat('#d9bb55', 0.72), g, [0, 0.0525, 0]);
  addLabel(g, '玉米', '#b59235', 0.058, 0.035, 0.066, 0.0135);
  for (let i = 0; i < 5; i++) mesh(new THREE.SphereGeometry(0.007, 10, 8), mat((i + seed) % 2 ? '#f0d26b' : '#e8c359', 0.65), g, [-0.024 + i * 0.012, 0.027 + (i % 2) * 0.009, 0.017]);
  return g;
}

function cantaloupeModel() {
  const g = new THREE.Group();
  const r = 0.082;
  mesh(new THREE.SphereGeometry(r, 32, 22), mat('#cbbb7b', 0.76), g, [0, r, 0], [1, 0.90, 1.10]);
  for (let band = 0; band < 9; band++) {
    const angle = band * Math.PI / 9;
    const points = [];
    for (let i = 0; i <= 28; i++) {
      const a = i / 28 * Math.PI * 2;
      points.push(new THREE.Vector3(Math.cos(a) * Math.cos(angle) * (r + .001), r + Math.sin(a) * (r * .90 + .001), Math.cos(a) * Math.sin(angle) * (r * 1.10 + .001)));
    }
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 40, .0014, 4, true), mat('#eee0ac', .86), g);
  }
  for (const y of [-.045, -.020, .010, .038]) {
    const ring = mesh(new THREE.TorusGeometry(Math.sqrt(r*r-y*y)*1.04, .0015, 4, 36), mat('#e6d79c', .86), g, [0, r+y, 0]);
    ring.rotation.x = Math.PI/2;
    ring.scale.z = 1.1;
  }
  mesh(new THREE.CylinderGeometry(.005, .007, .020, 9), mat('#7d784a', .9), g, [0, .164, 0]);
  return g;
}

function strawberryModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(.105, .014, .082, 3, .004), mat('#d9c9ad', .85), g, [0, .007, 0]);
  const positions = [[-.027,-.020],[.025,-.018],[-.030,.022],[.025,.022],[0,.002]];
  positions.forEach(([x,z], i) => {
    const berry = mesh(new THREE.SphereGeometry(.023, 18, 14), mat(i%2 ? '#c9444c' : '#df5558', .48), g, [x,.035,z], [1,.85,1]);
    berry.rotation.y = i*.8;
    mesh(new THREE.ConeGeometry(.010,.023,12), mat('#c9444c',.5), g, [x,.013,z]).rotation.z = Math.PI;
    for (let seed=0; seed<5; seed++) {
      const a=seed*Math.PI*.4;
      mesh(new THREE.SphereGeometry(.0016,5,4),mat('#f3d39a',.65),g,[x+Math.cos(a)*.018,.037+(seed%2)*.009,z+Math.sin(a)*.018]);
    }
    for(let leaf=0;leaf<4;leaf++){
      const a=leaf*Math.PI/2;
      const l=mesh(new THREE.ConeGeometry(.005,.020,5),mat('#4f7b49',.8),g,[x+Math.cos(a)*.006,.057,z+Math.sin(a)*.006]);
      l.rotation.z=Math.PI/2; l.rotation.y=-a;
    }
  });
  return g;
}

function cherryModel() {
  const g = new THREE.Group();
  mesh(new RoundedBoxGeometry(.095,.014,.075,3,.004),mat('#d7c4ab',.85),g,[0,.007,0]);
  for(let i=0;i<5;i++){
    const x=-.027+(i%3)*.027,z=-.018+Math.floor(i/3)*.034;
    mesh(new THREE.SphereGeometry(.017,18,12),mat(i%2?'#9e3044':'#bd4050',.35),g,[x,.025,z],[1,.94,1]);
    const stem=mesh(new THREE.CylinderGeometry(.0013,.0016,.032,6),mat('#526340',.88),g,[x+.005,.047,z]);
    stem.rotation.z=-.35;
  }
  return g;
}

function starfruitModel(seed=0) {
  const g=new THREE.Group();
  const shape=new THREE.Shape();
  for(let i=0;i<10;i++){
    const a=Math.PI/2+i*Math.PI/5;
    const r=i%2===0?.055:.023;
    const x=Math.cos(a)*r,y=Math.sin(a)*r;
    if(i===0) shape.moveTo(x,y); else shape.lineTo(x,y);
  }
  shape.closePath();
  const geo=new THREE.ExtrudeGeometry(shape,{depth:.036,bevelEnabled:true,bevelSize:.003,bevelThickness:.003,bevelSegments:2});
  const fruit=mesh(geo,mat(seed%2?'#d8c74f':'#e1d261',.48),g,[0,.057,-.018]);
  fruit.rotation.y=seed*.35;
  const edge=mesh(new THREE.TorusGeometry(.038,.0015,5,5),mat('#7f9b4c',.75),g,[0,.057,.021]);
  edge.scale.set(1,1,.3);
  return g;
}

function hotpotModel() {
  const g=new THREE.Group();
  mesh(new RoundedBoxGeometry(.080,.100,.030,3,.006),mat('#a94235',.72),g,[0,.050,0]);
  mesh(new RoundedBoxGeometry(.083,.009,.032,2,.002),mat('#d6aa76',.45,.25),g,[0,.096,0]);
  mesh(new RoundedBoxGeometry(.083,.009,.032,2,.002),mat('#d6aa76',.45,.25),g,[0,.005,0]);
  addLabel(g,'火锅','#b13e31',.066,.046,.051,.016);
  for(const x of [-.018,.018]){
    const chili=mesh(new THREE.TorusGeometry(.010,.003,6,14,Math.PI*1.25),mat('#d76545',.6),g,[x,.020,.018]);
    chili.rotation.z=.5;
  }
  return g;
}

function meatModel() {
  const g=new THREE.Group();
  mesh(new RoundedBoxGeometry(.120,.018,.085,3,.005),mat('#e7e0d5',.65),g,[0,.009,0]);
  const steak=mesh(new THREE.SphereGeometry(.043,24,16),mat('#a95454',.55),g,[0,.027,0],[1.20,.22,.80]);
  steak.rotation.y=.18;
  const fat=mesh(new THREE.TorusGeometry(.037,.004,8,28),mat('#ead5c1',.65),g,[0,.035,0]);
  fat.rotation.x=Math.PI/2; fat.scale.set(1.15,.78,1);
  const film=new THREE.MeshPhysicalMaterial({color:'#edf3ef',transparent:true,opacity:.20,roughness:.15,depthWrite:false});
  mesh(new RoundedBoxGeometry(.122,.006,.087,2,.003),film,g,[0,.040,0]);
  return g;
}

function friedShrimpModel() {
  const g=new THREE.Group();
  mesh(new RoundedBoxGeometry(.112,.014,.080,3,.004),mat('#a5b8ae',.65),g,[0,.007,0]);
  for(let i=0;i<4;i++){
    const x=-.034+(i%2)*.060,z=-.020+Math.floor(i/2)*.040;
    mesh(new THREE.SphereGeometry(.023,16,12),mat(i%2?'#d9a54e':'#e4b65d',.88),g,[x,.032,z],[1,.85,1]);
    for(let crumb=0;crumb<3;crumb++) mesh(new THREE.SphereGeometry(.003,6,5),mat('#f0cc7b',.9),g,[x-.010+crumb*.009,.050,z+.004]);
    const tail=mesh(new THREE.ConeGeometry(.010,.025,5),mat('#dc8575',.7),g,[x+.025,.035,z]);
    tail.rotation.z=-Math.PI/2;
  }
  return g;
}

function cheeseSticksModel() {
  const g=new THREE.Group();
  mesh(new RoundedBoxGeometry(.080,.105,.026,3,.005),mat('#7299b9',.65),g,[0,.0525,0]);
  addLabel(g,'奶酪','#658ca9',.062,.034,.069,.014);
  for(let i=0;i<3;i++){
    const x=-.021+i*.021;
    mesh(new THREE.CylinderGeometry(.004,.004,.046,8),mat('#f2e9cd',.7),g,[x,.026,.016]);
    mesh(new THREE.SphereGeometry(.006,10,8),mat('#e3c75f',.65),g,[x,.052,.016],[1,1.3,.5]);
  }
  return g;
}

function chipsModel() {
  const g=new THREE.Group();
  mesh(new RoundedBoxGeometry(.080,.115,.036,4,.010),mat('#d8b83e',.48,.08),g,[0,.0575,0]);
  for(const y of [.006,.110]) mesh(new RoundedBoxGeometry(.086,.010,.038,2,.002),mat('#b99a33',.45,.12),g,[0,y,0]);
  addLabel(g,'薯片','#87934a',.066,.042,.064,.019);
  for(const [x,y] of [[-.018,.028],[.015,.030]]){
    const chip=mesh(new THREE.CylinderGeometry(.015,.015,.002,20),mat('#edd77e',.75),g,[x,y,.021]);
    chip.rotation.x=Math.PI/2; chip.scale.x=1.2;
  }
  return g;
}

const builders = { dumplings: dumplingsModel, icecream: icecreamModel, peas: peasModel, shrimp: shrimpModel, buns: bunsModel, salmon: salmonModel, milk: milkModel, juice: juiceModel, soda: sodaModel, eggs: eggsModel, yogurt: yogurtModel, cheese: cheeseModel, apple: appleModel, tomato: tomatoModel, blueberry: blueberryModel, carrot: carrotModel, water: waterModel, butter: butterModel, leftovers: leftoversModel, bread: breadModel, watermelon: watermelonModel, banana: bananaModel, cucumber: cucumberModel, broccoli: broccoliModel, pizza: pizzaModel, fries: friesModel, chicken: chickenModel, corn: cornModel, cantaloupe: cantaloupeModel, strawberry: strawberryModel, cherry: cherryModel, starfruit: starfruitModel, hotpot: hotpotModel, meat: meatModel, friedShrimp: friedShrimpModel, cheeseSticks: cheeseSticksModel, chips: chipsModel };

export function createFoodModel(id, seed = 0) {
  const model = builders[id](seed);
  model.name = `food-model:${id}`;
  model.traverse((child) => {
    if (child.isMesh) child.userData.foodId = id;
  });
  return model;
}

export function createFoodInstances(placement) {
  const instances = new Map();
  for (const type of FOOD_TYPES) {
    const slots = [];
    for (let i = 0; i < type.max; i++) {
      const row = Math.floor(i / type.columns);
      const col = i % type.columns;
      const rowCount = Math.min(type.columns, type.max - row * type.columns);
      const x = type.x + (col - (rowCount - 1) / 2) * type.spacing + (type.xOff || 0);
      const z = 0.095 - row * 0.115 + (type.zOff || 0);
      const slot = new THREE.Group();
      slot.name = `slot:${type.id}:${i}`;
      slot.position.set(x, type.shelf + 0.012, z);
      slot.userData = { foodId: type.id, slotIndex: i, home: slot.position.clone(), animating: false };
      const model = createFoodModel(type.modelId || type.id, i);
      model.scale.setScalar(type.scale ?? 1);
      slot.add(model);
      slot.visible = i < type.initial;
      placement.add(slot);
      slots.push(slot);
    }
    instances.set(type.id, slots);
  }
  return instances;
}
