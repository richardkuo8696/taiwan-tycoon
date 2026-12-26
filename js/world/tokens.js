// 棋子、五級建築（四種地圖風格）、路障。

import { Group, Shape, SphereGeometry, TorusGeometry, ExtrudeGeometry, CapsuleGeometry, RoundedBoxGeometry } from '../../vendor/three.bundle.min.js';
import { part, box, cyl, cone, ball, bake, live, halo } from './parts.js';

export const TOKEN_MODELS = {
  boba(g) {
    part(g, cyl(0.17, 0.125, 0.36), '#d9a066', 0, 0.22, 0, { rough: 0.35 });
    for (let k = 0; k < 9; k++) part(g, ball(0.034, 8), '#2b1710', Math.cos(k * 2.4) * 0.11, 0.075 + (k % 2) * 0.055, Math.sin(k * 2.4) * 0.11);
    part(g, cyl(0.185, 0.175, 0.035), '#ffffff', 0, 0.41, 0, { rough: 0.3 });
    part(g, new SphereGeometry(0.17, 18, 8, 0, 7, 0, Math.PI / 2), '#f4fbfb', 0, 0.42, 0, { rough: 0.2, scale: [1, 0.55, 1] });
    part(g, cyl(0.03, 0.03, 0.42, 10), '#e2493b', 0.04, 0.56, 0, { rot: [0, 0, -0.18] });
  },
  scooter(g) {
    const wheel = new TorusGeometry(0.085, 0.036, 10, 20);
    part(g, wheel, '#222222', -0.19, 0.12, 0);
    part(g, wheel, '#222222', 0.19, 0.12, 0);
    part(g, new RoundedBoxGeometry(0.26, 0.15, 0.17, 2, 0.05), '#e8f0ef', -0.12, 0.23, 0, { rough: 0.35 });
    part(g, new RoundedBoxGeometry(0.24, 0.05, 0.14, 2, 0.02), '#2b2b2b', -0.12, 0.33, 0);
    part(g, box(0.18, 0.035, 0.14), '#2f8f8f', 0.04, 0.15, 0);
    part(g, new RoundedBoxGeometry(0.07, 0.34, 0.16, 2, 0.03), '#2fa3a3', 0.16, 0.3, 0, { rot: [0, 0, 0.22], rough: 0.35 });
    part(g, cyl(0.015, 0.015, 0.28, 8), '#222222', 0.12, 0.48, 0, { rot: [Math.PI / 2, 0, 0] });
    part(g, ball(0.045, 10), '#ffe9a3', 0.2, 0.43, 0);
    part(g, box(0.13, 0.12, 0.15), '#d43d2a', -0.24, 0.41, 0);
  },
  bear(g) {
    const fur = '#26221f';
    part(g, ball(0.17), fur, 0, 0.18, 0, { scale: [1, 1.05, 0.9] });
    part(g, ball(0.135), fur, 0, 0.42, 0.01);
    for (const s of [-1, 1]) {
      part(g, ball(0.05, 12), fur, s * 0.1, 0.53, 0);
      part(g, new CapsuleGeometry(0.045, 0.1, 4, 10), fur, s * 0.17, 0.22, 0.05, { rot: [0.5, 0, s * 0.5] });
      part(g, ball(0.06, 12), fur, s * 0.09, 0.06, 0.09);
      part(g, ball(0.016, 8), '#ffffff', s * 0.05, 0.45, 0.13);
      part(g, new CapsuleGeometry(0.018, 0.11, 4, 8), '#fff6dc', s * 0.045, 0.265, 0.145, { rot: [-0.25, 0, s * -0.85] });
    }
    part(g, ball(0.05, 12), '#b98d63', 0, 0.395, 0.115);
    part(g, ball(0.018, 8), '#111111', 0, 0.41, 0.16);
  },
  lantern(g) {
    part(g, cyl(0.2, 0.14, 0.4, 6), '#ffb14a', 0, 0.32, 0, { glow: 1.35 });
    part(g, cone(0.2, 0.09, 6), '#ffc46b', 0, 0.565, 0, { glow: 1.35 });
    part(g, new TorusGeometry(0.14, 0.013, 8, 20), '#7a3a12', 0, 0.12, 0, { rot: [Math.PI / 2, 0, 0] });
    part(g, ball(0.045, 10), '#fff2b8', 0, 0.1, 0, { glow: 3 });
    part(g, box(0.1, 0.2, 0.01), '#d43d2a', 0, 0.33, 0.152);
  },
  slipper(g) {
    const sole = new Shape();
    sole.moveTo(-0.1, -0.24);
    sole.bezierCurveTo(-0.13, -0.33, 0.12, -0.33, 0.1, -0.22);
    sole.bezierCurveTo(0.08, -0.05, 0.16, 0.05, 0.15, 0.18);
    sole.bezierCurveTo(0.13, 0.34, -0.1, 0.34, -0.14, 0.18);
    sole.bezierCurveTo(-0.16, 0.05, -0.08, -0.05, -0.1, -0.24);
    const geo = new ExtrudeGeometry(sole, { depth: 0.05, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
    const lean = new Group();
    lean.rotation.set(-0.35, 0, 0);
    lean.position.set(0, 0.32, 0);
    g.add(lean);
    part(lean, geo, '#ffffff', 0, 0, 0, { rough: 0.5 });
    part(lean, geo, '#1f5fd0', 0, 0, -0.045, { rough: 0.5 });
    for (let k = -1; k <= 1; k++) part(lean, new TorusGeometry(0.145, 0.024, 8, 18, Math.PI), k ? '#1f5fd0' : '#2f74ea', 0, 0.12 + k * 0.045, 0.05, { rot: [Math.PI / 2, 0, 0], rough: 0.45, scale: [1, 0.85, 1] });
  },
  pineapple(g) {
    part(g, ball(0.17), '#f0b429', 0, 0.23, 0, { scale: [1, 1.3, 1], rough: 0.6 });
    const nub = cone(0.025, 0.035, 4);
    for (let r = 0; r < 5; r++) for (let k = 0; k < 9; k++) {
      const y = -0.14 + r * 0.07;
      const rad = 0.17 * Math.sqrt(Math.max(0, 1 - (y / 0.221) ** 2));
      const a = (k + (r % 2) / 2) * Math.PI * 2 / 9;
      part(g, nub, '#c47d15', Math.cos(a) * rad, 0.23 + y, Math.sin(a) * rad, { rot: [0, -a, -Math.PI / 2], shadow: false });
    }
    for (let k = 0; k < 10; k++) {
      const a = k * 2.4;
      const lean = 0.65 - k * 0.055;
      part(g, cone(0.038, 0.24, 5), k % 2 ? '#2f8f5b' : '#3fae6d', Math.cos(a) * 0.06, 0.52 + k * 0.007, Math.sin(a) * 0.06, { rot: [Math.sin(a) * lean, 0, -Math.cos(a) * lean] });
    }
  },
  bao(g) {
    const wood = { rough: 0.6 };
    part(g, cyl(0.23, 0.23, 0.13, 28), '#d6a562', 0, 0.075, 0, wood);
    for (const y of [0.025, 0.13]) part(g, new TorusGeometry(0.23, 0.016, 8, 28), '#a9743a', 0, y, 0, { rot: [Math.PI / 2, 0, 0] });
    part(g, cyl(0.2, 0.2, 0.01, 24), '#f3e7c9', 0, 0.143, 0);
    part(g, ball(0.18, 24), '#fff6e6', 0, 0.23, 0, { scale: [1, 0.78, 1], rough: 0.35 });
    for (let k = 0; k < 14; k++) {
      const a = k * Math.PI / 7;
      part(g, new CapsuleGeometry(0.013, 0.1, 3, 6), '#ead9bb', Math.cos(a) * 0.085, 0.342, Math.sin(a) * 0.085, { rot: [Math.sin(a) * 0.95, 0, -Math.cos(a) * -0.95] });
    }
    part(g, ball(0.035, 10), '#fff6e6', 0, 0.385, 0);
    for (const s of [-1, 1]) {
      part(g, ball(0.018, 8), '#2b1a14', s * 0.06, 0.25, 0.165);
      part(g, ball(0.024, 8), '#ffab9c', s * 0.105, 0.215, 0.143);
    }
  },
  train(g) { // 車頭朝前
    part(g, new CapsuleGeometry(0.14, 0.36, 8, 20), '#f6f8f8', 0, 0.21, 0, { rot: [Math.PI / 2, 0, 0], rough: 0.25 });
    part(g, new CapsuleGeometry(0.143, 0.36, 8, 20), '#ef7d22', 0, 0.185, 0, { rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.45], rough: 0.3 });
    part(g, new CapsuleGeometry(0.146, 0.36, 8, 20), '#2c3138', 0, 0.165, 0, { rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.34], rough: 0.3 });
    part(g, ball(0.09, 16), '#1d2a33', 0, 0.285, 0.215, { scale: [1, 0.6, 1.15], rough: 0.12 });
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) part(g, box(0.012, 0.055, 0.06), '#1d2a33', s * 0.131, 0.255, 0.07 - k * 0.09, { rough: 0.15 });
      part(g, ball(0.02, 8), '#fff2b8', s * 0.065, 0.2, 0.308, { glow: 2.2 });
    }
    part(g, box(0.2, 0.05, 0.42), '#3a4048', 0, 0.075, 0);
  },
  magpie(g) {
    const blue = '#2563c9';
    part(g, ball(0.15), blue, 0, 0.24, 0, { scale: [0.95, 1, 1.15], rough: 0.5 });
    part(g, ball(0.11), '#17191f', 0, 0.41, 0.09);
    part(g, ball(0.112), '#17191f', 0, 0.33, 0.09, { scale: [1, 0.8, 0.9] });
    part(g, cone(0.038, 0.14, 10), '#e23a2a', 0, 0.405, 0.24, { rot: [Math.PI / 2 + 0.1, 0, 0] });
    for (const s of [-1, 1]) {
      part(g, ball(0.024, 10), '#ffd23e', s * 0.075, 0.445, 0.16);
      part(g, ball(0.013, 8), '#111111', s * 0.084, 0.448, 0.177);
      part(g, ball(0.12, 14), '#1c4fa6', s * 0.125, 0.25, -0.03, { scale: [0.35, 0.8, 1.3], rot: [-0.3, 0, 0] });
      part(g, box(0.035, 0.012, 0.03), '#ffffff', s * 0.155, 0.19, -0.14);
      part(g, cyl(0.014, 0.014, 0.12, 6), '#e23a2a', s * 0.055, 0.06, 0.02);
      part(g, box(0.05, 0.014, 0.09), '#e23a2a', s * 0.055, 0.01, 0.045);
    }
    for (let k = -1; k <= 1; k++) {
      const len = k ? 0.26 : 0.36;
      const tail = new Group();
      tail.position.set(k * 0.04, 0.27, -0.13);
      tail.rotation.set(0.5, k * -0.16, 0);
      g.add(tail);
      part(tail, box(0.06, 0.016, len), blue, 0, 0, -len / 2);
      part(tail, box(0.06, 0.018, 0.05), '#ffffff', 0, 0, -len);
    }
  },
  cat(g) {
    const fur = '#c99a5c';
    part(g, ball(0.16), fur, 0, 0.19, -0.02, { scale: [0.95, 1.1, 0.95] });
    part(g, ball(0.1), '#fbf1de', 0, 0.2, 0.075, { scale: [0.9, 1.15, 0.8] });
    part(g, ball(0.14), fur, 0, 0.42, 0.02, { scale: [1.08, 0.94, 0.95] });
    part(g, ball(0.055, 12), '#fbf1de', 0, 0.385, 0.125, { scale: [1.25, 0.8, 0.8] });
    part(g, ball(0.018, 8), '#b0563f', 0, 0.408, 0.168);
    for (const s of [-1, 1]) {
      part(g, cone(0.055, 0.1, 10), '#6b4526', s * 0.092, 0.55, 0.01, { rot: [0, 0, s * -0.25] });
      part(g, ball(0.022, 8), '#ffffff', s * 0.095, 0.55, -0.035);
      part(g, ball(0.02, 8), '#20160f', s * 0.056, 0.437, 0.142);
      part(g, new CapsuleGeometry(0.01, 0.07, 3, 6), '#fffaf0', s * 0.026, 0.49, 0.128, { rot: [-0.5, 0, 0] });
      part(g, ball(0.045, 12), '#fbf1de', s * 0.07, 0.04, 0.11);
      for (const [y, z] of [[0.28, 0.02], [0.2, -0.06], [0.13, 0.02], [0.24, -0.1]]) part(g, ball(0.024, 8), '#5f3c20', s * (y > 0.25 ? 0.125 : 0.142), y, z, { scale: [0.5, 1, 1.3] });
    }
    for (let k = 0; k < 6; k++) part(g, ball(0.04, 10), k % 2 ? '#5f3c20' : fur, 0.12 + Math.sin(k * 0.5) * 0.07, 0.06 + k * 0.048, -0.13 - Math.sin(k * 0.55) * 0.05);
  },
};

/** body 是會跳動、壓扁的部分，底座另外放 */
export function makeToken(kind, color) {
  const g = new Group();
  const body = live(g, 0, 0.09, 0);
  body.scale.setScalar(1.45);
  TOKEN_MODELS[kind](body);
  bake(body);
  part(g, cyl(0.3, 0.33, 0.05, 32), color, 0, 0.025, 0, { rough: 0.35 });
  part(g, cyl(0.27, 0.3, 0.035, 32), '#ffffff', 0, 0.065, 0, { rough: 0.4 });
  part(g, cyl(0.25, 0.27, 0.02, 32), color, 0, 0.085, 0, { rough: 0.35 });
  bake(g);
  g.userData.body = body;
  if (kind === 'lantern') halo(body, '#ff9a3c', 1.1, 0, 0.3, 0, 0.45);
  return g;
}

function gable(w, h, d) {
  const s = new Shape();
  s.moveTo(-w / 2, 0); s.lineTo(0, h); s.lineTo(w / 2, 0);
  const geo = new ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d / 2);
  return geo;
}
const tree = (g, x, z, s = 1) => {
  part(g, cyl(0.012 * s, 0.016 * s, 0.08 * s, 6), '#7a5232', x, 0.04 * s, z);
  part(g, ball(0.06 * s, 8), '#4f9a58', x, 0.12 * s, z, { flat: true });
};
const WIN = '#ffe2a0';
const awning = (g, w, d, y, z, color) => {
  const n = 6;
  for (let k = 0; k < n; k++) part(g, box(w / n, 0.018, d), k % 2 ? '#fffaf0' : color, -w / 2 + (k + 0.5) * (w / n), y, z, { rot: [0.25, 0, 0] });
};

const BUILDINGS = {
  taiwan: [
    (g, c) => {
      part(g, box(0.34, 0.14, 0.2), '#c98f55', 0, 0.07, 0);
      part(g, box(0.35, 0.02, 0.22), '#e8d2a8', 0, 0.15, 0);
      for (const x of [-0.16, 0.16]) part(g, cyl(0.012, 0.012, 0.34, 6), '#555555', x, 0.17, 0.09);
      awning(g, 0.42, 0.3, 0.34, 0.02, c);
      for (const x of [-0.09, 0.03, 0.11]) part(g, cyl(0.03, 0.025, 0.04, 10), '#f4f4f0', x, 0.18, 0.02);
      part(g, ball(0.03, 10), '#ff8a3c', -0.17, 0.27, 0.15, { glow: 1.6 });
    },
    (g, c) => {
      part(g, box(0.5, 0.03, 0.34), '#cbbfa8', 0, 0.015, 0);
      part(g, box(0.46, 0.2, 0.24), '#b9573c', 0, 0.12, 0);
      part(g, gable(0.34, 0.14, 0.5), c, 0, 0.21, 0, { rot: [0, Math.PI / 2, 0] });
      part(g, box(0.52, 0.025, 0.03), '#f0e0c0', 0, 0.35, 0);
      for (const x of [-0.25, 0.25]) part(g, cone(0.025, 0.06, 4), '#f0e0c0', x, 0.37, 0, { rot: [0, 0, x > 0 ? -0.5 : 0.5] });
      part(g, box(0.1, 0.14, 0.02), '#3b2a22', 0, 0.1, 0.125);
      for (const x of [-0.14, 0.14]) part(g, box(0.07, 0.07, 0.02), WIN, x, 0.13, 0.125);
    },
    (g, c) => {
      part(g, box(0.34, 0.54, 0.28), '#efe6d3', 0, 0.27, 0);
      for (let k = 0; k < 3; k++) {
        part(g, box(0.25, 0.08, 0.02), k ? WIN : '#5d7d84', 0, 0.09 + k * 0.17, 0.142);
        part(g, box(0.36, 0.02, 0.36), '#c9bda5', 0, 0.18 + k * 0.17, 0.02);
        if (k) part(g, box(0.34, 0.035, 0.012), '#5d7d84', 0, 0.045 + k * 0.17, 0.19);
      }
      part(g, box(0.38, 0.05, 0.32), c, 0, 0.56, 0);
      part(g, box(0.16, 0.12, 0.14), '#e5dcc8', -0.06, 0.64, -0.04);
      part(g, cyl(0.045, 0.045, 0.1, 12), '#cfd8da', 0.1, 0.65, -0.04, { rough: 0.3 });
      tree(g, 0.23, 0.1);
    },
    (g, c) => {
      part(g, box(0.6, 0.05, 0.38), '#c9bda5', 0, 0.025, 0);
      part(g, box(0.54, 0.62, 0.28), '#e2ece9', 0, 0.35, -0.02);
      for (let k = 0; k < 4; k++) for (let j = 0; j < 5; j++) part(g, box(0.07, 0.07, 0.02), (k + j) % 3 ? WIN : '#8fb4ba', -0.19 + j * 0.095, 0.17 + k * 0.13, 0.125);
      part(g, box(0.58, 0.06, 0.32), c, 0, 0.69, -0.02);
      part(g, box(0.09, 0.4, 0.05), c, 0.29, 0.44, 0.14);
      for (let k = 0; k < 3; k++) part(g, box(0.05, 0.05, 0.01), '#ffffff', 0.29, 0.34 + k * 0.1, 0.167, { glow: 1.1 });
      part(g, box(0.24, 0.03, 0.12), c, -0.02, 0.15, 0.17);
      tree(g, -0.26, 0.17); tree(g, 0.16, 0.2, 0.8);
    },
    (g, c) => {
      part(g, box(0.5, 0.08, 0.42), '#dfe8e4', 0, 0.04, 0);
      part(g, box(0.38, 0.14, 0.32), '#b9cfca', 0, 0.15, 0);
      for (let k = 0; k < 6; k++) {
        const r = 0.175 - k * 0.012;
        part(g, cyl(r, r - 0.045, 0.15, 4), k % 2 ? '#62bcae' : '#489f94', 0, 0.295 + k * 0.15, 0, { rot: [0, Math.PI / 4, 0], rough: 0.25 });
        part(g, cyl(r + 0.012, r + 0.012, 0.016, 4), WIN, 0, 0.37 + k * 0.15, 0, { rot: [0, Math.PI / 4, 0], glow: 1.3 });
      }
      part(g, cyl(0.06, 0.085, 0.1, 4), c, 0, 1.24, 0, { rot: [0, Math.PI / 4, 0] });
      part(g, cone(0.025, 0.3, 8), '#ffd34d', 0, 1.43, 0, { glow: 1.5 });
      tree(g, 0.2, 0.17); tree(g, -0.2, 0.17);
    },
  ],

  market: [
    (g, c) => {
      part(g, box(0.32, 0.13, 0.2), '#a8683a', 0, 0.12, 0);
      for (const x of [-0.12, 0.12]) part(g, new TorusGeometry(0.055, 0.016, 8, 16), '#2b2b2b', x, 0.06, 0.11);
      part(g, cyl(0.012, 0.012, 0.34, 6), '#e8d2a8', 0.1, 0.32, 0);
      part(g, cone(0.24, 0.1, 8), c, 0.1, 0.5, 0, { flat: true });
      part(g, cyl(0.05, 0.05, 0.06, 12), '#d9dee0', -0.07, 0.21, 0, { rough: 0.3 });
      part(g, ball(0.035, 10), '#ffb347', -0.12, 0.3, 0.08, { glow: 2.6 });
    },
    (g, c) => {
      part(g, box(0.48, 0.15, 0.22), '#8a5430', 0, 0.075, 0.02);
      for (const x of [-0.23, 0.23]) for (const z of [-0.12, 0.14]) part(g, cyl(0.012, 0.012, 0.42, 6), '#d0c0a0', x, 0.21, z);
      awning(g, 0.54, 0.36, 0.43, 0.02, c);
      for (let k = 0; k < 4; k++) part(g, ball(0.032, 10), k % 2 ? '#ff5a3c' : '#ffc24a', -0.18 + k * 0.12, 0.34, 0.17, { glow: 2.4 });
      for (let k = 0; k < 5; k++) part(g, ball(0.03, 8), ['#e0503a', '#f0a03c', '#6fbf5a'][k % 3], -0.16 + k * 0.08, 0.17, 0.04);
    },
    (g, c) => {
      part(g, box(0.5, 0.34, 0.26), '#7d4a5c', 0, 0.17, 0);
      part(g, box(0.42, 0.18, 0.02), '#ffd58a', 0, 0.14, 0.132, { glow: 1.5 });
      part(g, box(0.52, 0.1, 0.05), c, 0, 0.38, 0.13, { glow: 1.5 });
      awning(g, 0.5, 0.14, 0.28, 0.19, c);
      part(g, box(0.52, 0.03, 0.28), '#4e2d3c', 0, 0.355, 0);
      for (const x of [-0.22, 0.22]) part(g, ball(0.04, 10), '#ff5a3c', x, 0.23, 0.2, { glow: 2.4 });
    },
    (g, c) => {
      part(g, box(0.54, 0.56, 0.28), '#5a3f63', 0, 0.28, 0);
      for (let k = 0; k < 2; k++) part(g, box(0.44, 0.13, 0.02), '#ffd58a', 0, 0.13 + k * 0.24, 0.142, { glow: 1.5 });
      part(g, box(0.56, 0.03, 0.3), c, 0, 0.255, 0.01, { glow: 1.6 });
      part(g, box(0.4, 0.16, 0.04), c, 0, 0.65, 0.05, { glow: 1.7 });
      part(g, box(0.34, 0.1, 0.045), '#fff3d0', 0, 0.65, 0.052, { glow: 1.6 });
      part(g, box(0.07, 0.4, 0.06), '#ff4f8b', 0.3, 0.38, 0.14, { glow: 1.8 });
      for (const x of [-0.24, -0.12, 0, 0.12, 0.24]) part(g, ball(0.028, 8), '#ffc24a', x, 0.53, 0.17, { glow: 2.6 });
    },
    (g, c) => {
      part(g, box(0.56, 0.1, 0.4), '#6b2f2a', 0, 0.05, 0);
      for (let k = 0; k < 4; k++) {
        const w = 0.44 - k * 0.075;
        part(g, box(w * 0.8, 0.17, w * 0.62), '#ffcf7a', 0, 0.19 + k * 0.25, 0, { glow: 1.25 });
        for (const x of [-1, 1]) for (const z of [-1, 1]) part(g, cyl(0.015, 0.015, 0.18, 6), '#a3271c', x * w * 0.42, 0.19 + k * 0.25, z * w * 0.33);
        part(g, cyl(w * 0.42, w * 0.86, 0.09, 4), c, 0, 0.315 + k * 0.25, 0, { rot: [0, Math.PI / 4, 0], scale: [1, 1, 0.8] });
        for (const x of [-1, 1]) part(g, ball(0.028, 8), '#ff5a3c', x * w * 0.52, 0.25 + k * 0.25, w * 0.36, { glow: 2.6 });
      }
      part(g, cone(0.035, 0.24, 8), '#ffd34d', 0, 1.25, 0, { glow: 2 });
    },
  ],

  world: [
    (g, c) => {
      part(g, box(0.36, 0.2, 0.22), '#f3e4c8', 0, 0.1, 0);
      awning(g, 0.4, 0.16, 0.23, 0.13, c);
      part(g, box(0.38, 0.03, 0.24), '#8a6a4a', 0, 0.215, -0.01);
      part(g, box(0.26, 0.09, 0.02), '#7fb7c9', 0, 0.09, 0.11);
      part(g, ball(0.05, 12), '#5aa9d6', 0, 0.29, 0, { flat: true });
    },
    (g, c) => {
      part(g, box(0.4, 0.22, 0.28), '#fbf4e6', 0, 0.11, 0);
      part(g, gable(0.36, 0.2, 0.46), c, 0, 0.22, 0, { rot: [0, Math.PI / 2, 0] });
      part(g, box(0.06, 0.16, 0.06), '#a8583c', 0.12, 0.4, -0.05);
      part(g, box(0.09, 0.14, 0.02), '#6b4a32', 0, 0.07, 0.142);
      for (const x of [-0.13, 0.13]) part(g, box(0.07, 0.07, 0.02), WIN, x, 0.12, 0.142);
      tree(g, -0.25, 0.1); tree(g, 0.26, 0.06, 1.2);
    },
    (g, c) => {
      part(g, box(0.42, 0.5, 0.26), '#c96f4e', 0, 0.25, 0);
      for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) part(g, box(0.05, 0.08, 0.02), (j + k) % 3 ? WIN : '#e9f2f4', -0.145 + j * 0.097, 0.12 + k * 0.145, 0.132);
      part(g, box(0.46, 0.03, 0.3), '#f3e4c8', 0, 0.51, 0);
      part(g, cyl(0.05, 0.05, 0.1, 10), '#7a5232', 0.1, 0.6, 0);
      part(g, cone(0.065, 0.06, 10), c, 0.1, 0.68, 0);
      part(g, box(0.16, 0.02, 0.1), c, 0, 0.09, 0.17);
    },
    (g, c) => {
      part(g, box(0.6, 0.12, 0.36), '#efe6d3', 0, 0.06, 0);
      part(g, cyl(0.2, 0.2, 0.62, 24), '#a9d3df', 0, 0.42, -0.02, { rough: 0.2 });
      for (let k = 0; k < 6; k++) part(g, cyl(0.208, 0.208, 0.02, 24), k % 2 ? '#ffffff' : c, 0, 0.17 + k * 0.1, -0.02);
      part(g, cyl(0.23, 0.2, 0.05, 24), c, 0, 0.755, -0.02);
      part(g, cyl(0.12, 0.12, 0.015, 20), '#e9f2f4', 0, 0.79, -0.02);
      tree(g, -0.24, 0.12, 1.1); tree(g, 0.24, 0.12, 1.1);
    },
    (g, c) => { // 鐵塔
      part(g, box(0.5, 0.05, 0.5), '#dcd3bf', 0, 0.025, 0);
      for (const x of [-1, 1]) for (const z of [-1, 1]) {
        part(g, box(0.05, 0.42, 0.05), '#a9835a', x * 0.13, 0.24, z * 0.13, { rot: [-z * 0.3, 0, x * 0.3] });
        part(g, box(0.035, 0.46, 0.035), '#a9835a', x * 0.045, 0.64, z * 0.045, { rot: [-z * 0.1, 0, x * 0.1] });
      }
      part(g, box(0.27, 0.035, 0.27), c, 0, 0.4, 0);
      part(g, box(0.15, 0.03, 0.15), c, 0, 0.82, 0);
      part(g, cyl(0.02, 0.04, 0.36, 8), '#a9835a', 0, 1.0, 0);
      part(g, ball(0.035, 10), '#fff0b0', 0, 1.2, 0, { glow: 3 });
      for (let k = 0; k < 8; k++) part(g, ball(0.012, 6), '#ffe9a0', Math.cos(k * 0.785) * (k % 2 ? 0.14 : 0.08), k % 2 ? 0.43 : 0.85, Math.sin(k * 0.785) * (k % 2 ? 0.14 : 0.08), { glow: 3 });
    },
  ],

  space: [
    (g, c) => {
      part(g, cyl(0.11, 0.14, 0.14, 8), '#e8edf2', 0, 0.17, 0, { flat: true, rough: 0.4 });
      part(g, cone(0.09, 0.09, 8), c, 0, 0.285, 0, { flat: true });
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + 0.78;
        part(g, cyl(0.01, 0.01, 0.2, 6), '#9aa7b8', Math.cos(a) * 0.14, 0.09, Math.sin(a) * 0.14, { rot: [Math.sin(a) * 0.5, 0, -Math.cos(a) * -0.5] });
        part(g, cyl(0.03, 0.035, 0.015, 8), '#9aa7b8', Math.cos(a) * 0.18, 0.01, Math.sin(a) * 0.18);
      }
      part(g, ball(0.025, 8), '#6fe8ff', 0, 0.18, 0.13, { glow: 2.4 });
    },
    (g, c) => {
      part(g, cyl(0.24, 0.26, 0.05, 20), '#c9d3df', 0, 0.025, 0);
      part(g, new SphereGeometry(0.21, 20, 10, 0, 7, 0, Math.PI / 2), '#8ff0c0', 0, 0.05, 0, { rough: 0.15 });
      for (let k = 0; k < 3; k++) part(g, new TorusGeometry(0.212, 0.01, 6, 24, Math.PI), '#f4f8fb', 0, 0.05, 0, { rot: [0, k * Math.PI / 3, 0] });
      part(g, box(0.12, 0.1, 0.1), c, 0, 0.05, 0.23);
      part(g, box(0.06, 0.06, 0.02), '#6fe8ff', 0, 0.05, 0.285, { glow: 2 });
    },
    (g, c) => {
      part(g, cyl(0.29, 0.31, 0.07, 6), '#aeb9c8', 0, 0.035, 0, { flat: true });
      for (let k = 0; k < 7; k++) {
        const a = k * 0.9;
        const hh = 0.12 + (k * 7 % 5) * 0.045;
        part(g, box(0.07, hh, 0.07), k % 2 ? '#dfe7f0' : c, Math.cos(a) * 0.12 * (k ? 1 : 0), 0.07 + hh / 2, Math.sin(a) * 0.12 * (k ? 1 : 0));
        part(g, box(0.074, 0.015, 0.074), '#6fe8ff', Math.cos(a) * 0.12 * (k ? 1 : 0), 0.04 + hh, Math.sin(a) * 0.12 * (k ? 1 : 0), { glow: 2 });
      }
      for (let k = 0; k < 2; k++) part(g, new TorusGeometry(0.27, 0.01, 6, 32, Math.PI), '#bfefff', 0, 0.07, 0, { rot: [0, k * Math.PI / 2, 0], glow: 1.2 });
    },
    (g, c) => {
      part(g, cyl(0.2, 0.27, 0.12, 8), '#aeb9c8', 0, 0.06, 0, { flat: true });
      part(g, cyl(0.07, 0.11, 0.62, 12), '#e8edf2', 0, 0.42, 0, { rough: 0.35 });
      for (let k = 0; k < 3; k++) part(g, new TorusGeometry(0.17 - k * 0.03, 0.022, 8, 28), k % 2 ? '#ffffff' : c, 0, 0.36 + k * 0.17, 0, { rot: [Math.PI / 2, 0, 0], glow: k % 2 ? 0 : 1.5 });
      part(g, new SphereGeometry(0.13, 16, 8, 0, 7, 0, Math.PI / 2), '#dfe7f0', 0, 0.84, 0, { rot: [Math.PI + 0.5, 0, 0], rough: 0.3 });
      part(g, ball(0.03, 8), '#ff6a5a', 0, 0.88, 0.02, { glow: 3 });
    },
    (g, c) => {
      part(g, cyl(0.28, 0.33, 0.1, 8), '#8794a8', 0, 0.05, 0, { flat: true });
      part(g, new TorusGeometry(0.38, 0.055, 10, 40), '#dfe7f0', 0, 0.56, 0, { rough: 0.3 });
      part(g, new TorusGeometry(0.38, 0.022, 8, 40), c, 0, 0.56, 0.052, { glow: 2 });
      part(g, cyl(0.33, 0.33, 0.01, 32), '#59c8ff', 0, 0.56, 0, { rot: [Math.PI / 2, 0, 0], glow: 1.1 });
      part(g, cyl(0.2, 0.2, 0.014, 32), '#c9b0ff', 0, 0.56, 0, { rot: [Math.PI / 2, 0, 0], glow: 1.5 });
      for (let k = 0; k < 8; k++) part(g, box(0.07, 0.1, 0.13), c, Math.cos(k * 0.785) * 0.42, 0.56 + Math.sin(k * 0.785) * 0.42, 0, { rot: [0, 0, k * 0.785 + 1.57] });
    },
  ],
};

export function makeBuilding(style, level, color) {
  const g = new Group();
  BUILDINGS[style][level - 1](g, color);
  bake(g);
  if (level === 5) halo(g, color, 1.5, 0, 1, 0, 0.35);
  return g;
}

export function makeBarrier() {
  const g = new Group();
  for (const x of [-0.18, 0.18]) part(g, box(0.03, 0.3, 0.16), '#444444', x, 0.15, 0);
  for (let k = 0; k < 6; k++) part(g, box(0.09, 0.12, 0.04), k % 2 ? '#ffffff' : '#ef6c1f', -0.225 + k * 0.09, 0.25, 0.02);
  for (const x of [-0.18, 0.18]) part(g, ball(0.035, 10), '#ffcf33', x, 0.35, 0, { glow: 2.6 });
  bake(g);
  halo(g, '#ffb300', 0.7, 0, 0.35, 0, 0.6);
  return g;
}
