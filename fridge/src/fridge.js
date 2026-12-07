import * as THREE from '../vendor/three.module.js';
import { RoundedBoxGeometry } from '../vendor/addons/geometries/RoundedBoxGeometry.js';

const materials = {
  steel: new THREE.MeshStandardMaterial({ color: '#aeb9b7', metalness: 0.72, roughness: 0.32 }),
  edge: new THREE.MeshStandardMaterial({ color: '#687572', metalness: 0.65, roughness: 0.28 }),
  dark: new THREE.MeshStandardMaterial({ color: '#26332f', metalness: 0.2, roughness: 0.5 }),
  liner: new THREE.MeshStandardMaterial({ color: '#edf3ef', roughness: 0.48 }),
  white: new THREE.MeshStandardMaterial({ color: '#f6f8f4', roughness: 0.4 }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#d8eeeb', transparent: true, opacity: 0.28, transmission: 0.5, roughness: 0.12, depthWrite: false }),
  drawer: new THREE.MeshPhysicalMaterial({ color: '#d5e9e5', transparent: true, opacity: 0.20, transmission: 0.48, roughness: 0.16, depthWrite: false }),
  led: new THREE.MeshStandardMaterial({ color: '#e8fbff', emissive: '#c9f2ff', emissiveIntensity: 2.2, roughness: 0.3 }),
};

function box(parent, size, position, material, radius = 0.008) {
  const geometry = radius > 0
    ? new RoundedBoxGeometry(size[0], size[1], size[2], 3, Math.min(radius, ...size.map((v) => v / 3)))
    : new THREE.BoxGeometry(...size);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.castShadow = material !== materials.glass && material !== materials.drawer && material !== materials.led;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinder(parent, radius, length, position, material, rotation = [0, 0, 0]) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 20), material);
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeDoor(root, { name, zone, side, lower }) {
  const left = side === 'left';
  const hinge = new THREE.Group();
  hinge.name = name;
  hinge.position.set(left ? -0.535 : 0.535, 0, 0.345);
  root.add(hinge);
  const centerX = left ? 0.265 : -0.265;
  const centerY = lower ? 0.355 : 1.285;
  const height = lower ? 0.625 : 1.17;
  box(hinge, [0.525, height, 0.070], [centerX, centerY, 0], materials.steel, 0.018);
  box(hinge, [0.490, height - 0.045, 0.025], [centerX, centerY, -0.047], materials.liner, 0.014);
  box(hinge, [0.505, 0.018, 0.076], [centerX, centerY + height / 2 - 0.012, -0.005], materials.edge, 0.005);
  box(hinge, [0.505, 0.018, 0.076], [centerX, centerY - height / 2 + 0.012, -0.005], materials.dark, 0.005);
  const seamX = left ? 0.477 : -0.477;
  if (lower) {
    cylinder(hinge, 0.013, 0.31, [centerX, 0.590, 0.065], materials.edge, [0, 0, Math.PI / 2]);
    cylinder(hinge, 0.010, 0.050, [centerX - 0.13, 0.590, 0.045], materials.edge, [Math.PI / 2, 0, 0]);
    cylinder(hinge, 0.010, 0.050, [centerX + 0.13, 0.590, 0.045], materials.edge, [Math.PI / 2, 0, 0]);
  } else {
    cylinder(hinge, 0.012, 0.44, [seamX, 1.280, 0.065], materials.edge);
    for (const y of [1.075, 1.485]) cylinder(hinge, 0.009, 0.045, [seamX, y, 0.045], materials.edge, [Math.PI / 2, 0, 0]);
    for (const y of [0.925, 1.195, 1.505]) {
      box(hinge, [0.390, 0.025, 0.115], [centerX, y, -0.110], materials.white, 0.006);
      box(hinge, [0.390, 0.090, 0.018], [centerX, y + 0.043, -0.165], materials.drawer, 0.006);
      for (const x of [-0.185, 0.185]) box(hinge, [0.018, 0.085, 0.110], [centerX + x, y + 0.040, -0.110], materials.drawer, 0.004);
    }
  }
  return { node: hinge, direction: left ? -1 : 1, side: `${zone}${left ? 'Left' : 'Right'}`, zone, leaf: side };
}

function addDoorGroceries(hinges) {
  const bottleMat = new THREE.MeshStandardMaterial({ color: '#d9eee8', roughness: 0.28, transparent: true, opacity: 0.78 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#79a79d', roughness: 0.5 });
  const jarMat = new THREE.MeshStandardMaterial({ color: '#e5b767', roughness: 0.55 });
  for (const hinge of hinges.filter((item) => item.zone === 'fresh')) {
    const direction = hinge.leaf === 'left' ? 1 : -1;
    for (let shelf = 0; shelf < 3; shelf++) {
      for (let i = 0; i < 3; i++) {
        const x = direction * (0.13 + i * 0.105);
        const y = [0.925, 1.195, 1.505][shelf];
        const group = new THREE.Group();
        group.position.set(x, y + 0.018, -0.11);
        hinge.node.add(group);
        if ((shelf + i) % 2) {
          cylinder(group, 0.025, 0.105, [0, 0.052, 0], jarMat);
          cylinder(group, 0.027, 0.012, [0, 0.111, 0], capMat);
        } else {
          cylinder(group, 0.022, 0.125, [0, 0.062, 0], bottleMat);
          cylinder(group, 0.014, 0.025, [0, 0.137, 0], bottleMat);
          cylinder(group, 0.015, 0.015, [0, 0.157, 0], capMat);
        }
      }
    }
  }
}

export function createFridge() {
  const root = new THREE.Group();
  root.name = 'four-door-fridge';

  // One cabinet envelope, with a wide fresh-food chamber over two freezer bays.
  for (const x of [-0.535, 0.535]) box(root, [0.045, 1.88, 0.65], [x, 0.94, 0], materials.steel, 0.014);
  box(root, [1.08, 0.050, 0.65], [0, 1.875, 0], materials.steel, 0.012);
  box(root, [1.08, 0.055, 0.65], [0, 0.035, 0], materials.dark, 0.010);
  box(root, [1.04, 1.79, 0.035], [0, 0.945, -0.310], materials.liner, 0.006);
  box(root, [1.04, 0.065, 0.63], [0, 0.680, 0], materials.liner, 0.008);
  box(root, [0.025, 0.625, 0.57], [0, 0.355, -0.005], materials.liner, 0.005);

  // Upper fresh-food cavity: three wide glass shelves and paired crispers.
  box(root, [1.00, 1.10, 0.025], [0, 1.270, -0.285], materials.white, 0.005);
  for (const y of [0.930, 1.235, 1.525]) {
    box(root, [0.985, 0.018, 0.535], [0, y, -0.005], materials.glass, 0.004);
    box(root, [0.990, 0.025, 0.022], [0, y, 0.270], materials.white, 0.004);
    for (const x of [-0.485, 0.485]) box(root, [0.025, 0.035, 0.525], [x, y - 0.005, -0.005], materials.white, 0.004);
  }
  for (const x of [-0.248, 0.248]) {
    box(root, [0.475, 0.020, 0.515], [x, 0.720, -0.005], materials.white, 0.005);
    box(root, [0.475, 0.175, 0.020], [x, 0.805, 0.260], materials.drawer, 0.006);
    for (const side of [-1, 1]) box(root, [0.016, 0.175, 0.500], [x + side * 0.230, 0.805, -0.005], materials.drawer, 0.004);
    box(root, [0.160, 0.018, 0.028], [x, 0.835, 0.278], materials.edge, 0.005);
  }

  // Lower freezer: two independent columns, three pull-out drawers each.
  for (const x of [-0.258, 0.258]) {
    for (const y of [0.145, 0.345, 0.545]) {
      box(root, [0.455, 0.018, 0.510], [x, y, -0.005], materials.white, 0.004);
      box(root, [0.455, 0.145, 0.020], [x, y + 0.072, 0.258], materials.drawer, 0.005);
      for (const side of [-1, 1]) box(root, [0.015, 0.145, 0.495], [x + side * 0.220, y + 0.072, -0.005], materials.drawer, 0.004);
      box(root, [0.155, 0.014, 0.024], [x, y + 0.105, 0.275], materials.edge, 0.004);
    }
  }

  for (const x of [-0.480, 0.480]) {
    box(root, [0.014, 0.910, 0.018], [x, 1.305, 0.220], materials.led, 0.004);
    for (const y of [0.925, 1.230, 1.520]) cylinder(root, 0.010, 0.024, [x, y, 0.235], materials.edge, [Math.PI / 2, 0, 0]);
  }
  box(root, [0.380, 0.020, 0.050], [0, 1.810, 0.050], materials.led, 0.005);
  box(root, [0.210, 0.055, 0.012], [0, 1.805, 0.294], materials.dark, 0.006);

  const hinges = [
    makeDoor(root, { name: 'door:fresh:left', zone: 'fresh', side: 'left', lower: false }),
    makeDoor(root, { name: 'door:fresh:right', zone: 'fresh', side: 'right', lower: false }),
    makeDoor(root, { name: 'door:freezer:left', zone: 'freezer', side: 'left', lower: true }),
    makeDoor(root, { name: 'door:freezer:right', zone: 'freezer', side: 'right', lower: true }),
  ];
  addDoorGroceries(hinges);
  root.userData.hinges = hinges;
  return root;
}
