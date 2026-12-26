// 3D 棋盤。只負責畫面：sync(state) 把棋盤擺成指定狀態，play(event) 播放單一事件的動畫。

import {
  Scene, PerspectiveCamera, WebGLRenderer, Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, Color, Vector3, Vector2, Quaternion, Euler,
  BoxGeometry, CylinderGeometry, ConeGeometry, SphereGeometry, PlaneGeometry, TorusGeometry, ExtrudeGeometry, CapsuleGeometry, Shape,
  CatmullRomCurve3, CanvasTexture, SRGBColorSpace, HemisphereLight, DirectionalLight, PCFShadowMap, Raycaster, Plane, MathUtils,
  OrbitControls, RoundedBoxGeometry,
} from '../vendor/three.bundle.min.js';
import { TILES, GROUPS, JAIL_POS, TOKENS, COLORS } from './data.js';
import { eventMs, STEP_MS } from './timing.js';

const BOARD = 12;
const CORNER = 1.7;
const EDGE = (BOARD - CORNER * 2) / 8;
const BAND = 0.46;
const TOP = 0.16; // 棋盤表面高度
const FONT = '"Huninn","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
const INK = '#12383c';
const PAPER = '#eef4ec';
const RED = '#d43d2a';

/* ---------- 格子位置 ---------- */

const H = BOARD / 2;
/** 每格的中心、寬深、以及指向棋盤內側的方向 */
export const RECTS = TILES.map((_, i) => {
  const side = Math.floor(i / 9);
  const k = i % 9;
  const near = H - CORNER / 2;
  if (k === 0) {
    const [sx, sz] = [[-1, -1], [-1, 1], [1, 1], [1, -1]][side];
    return { x: sx * near, z: sz * near, w: CORNER, d: CORNER, corner: true, in: [-sx, -sz], side };
  }
  const along = -H + CORNER + EDGE * (k - 0.5);
  if (side === 0) return { x: -near, z: along, w: CORNER, d: EDGE, in: [1, 0], side };
  if (side === 1) return { x: along, z: near, w: EDGE, d: CORNER, in: [0, -1], side };
  if (side === 2) return { x: near, z: -along, w: CORNER, d: EDGE, in: [-1, 0], side };
  return { x: -along, z: -near, w: EDGE, d: CORNER, in: [0, 1], side };
});

/* ---------- 棋盤貼圖 ---------- */

const STAMP = { start: '起', fate: '命', chance: '機', jail: '塞', rest: '湯', gojail: '錯', tax: '稅', station: '車' };
const NOTE = { start: '經過領 2,000', jail: '只是路過', rest: '領走公庫', gojail: '前往塞車', tax: '付 1,500', chance: '抽一張', fate: '抽一張' };

function boardTexture(px) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = px;
  const g = cv.getContext('2d');
  const u = px / BOARD;
  g.scale(u, u);
  g.translate(H, H);

  // 海
  const sea = g.createRadialGradient(0, 0, 0.5, 0, 0, 6.2);
  sea.addColorStop(0, '#5fc3c0');
  sea.addColorStop(0.55, '#2f9ba3');
  sea.addColorStop(1, '#1d7a88');
  g.fillStyle = sea;
  g.fillRect(-H, -H, BOARD, BOARD);
  g.strokeStyle = 'rgba(255,255,255,.13)';
  g.lineWidth = 0.018;
  for (let y = -4.2; y < 4.3; y += 0.3) {
    g.beginPath();
    for (let x = -4.4; x <= 4.4; x += 0.1) g.lineTo(x, y + Math.sin(x * 2.1 + y * 5) * 0.05);
    g.stroke();
  }

  const text = (s, x, y, size, color, weight = 400) => {
    g.fillStyle = color;
    g.font = `${weight} 100px ${FONT}`;
    g.save();
    g.translate(x, y);
    g.scale(size / 100, size / 100);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s, 0, 0);
    g.restore();
  };
  // 像車站紀念章的圓印
  const stamp = (ch, x, y, r, color) => {
    g.strokeStyle = color;
    g.lineWidth = r * 0.09;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
    g.lineWidth = r * 0.04;
    g.beginPath(); g.arc(x, y, r * 0.84, 0, 7); g.stroke();
    text(ch, x, y + r * 0.04, r * 1.12, color);
  };

  TILES.forEach((t, i) => {
    const r = RECTS[i];
    const x0 = r.x - r.w / 2;
    const z0 = r.z - r.d / 2;
    g.fillStyle = r.corner ? '#dbeae2' : PAPER;
    g.fillRect(x0, z0, r.w, r.d);
    // 內容區：扣掉靠內側的色帶
    let cx = r.x;
    let cz = r.z;
    let w = r.w;
    if (!r.corner) {
      cx -= r.in[0] * BAND / 2;
      cz -= r.in[1] * BAND / 2;
      if (r.in[0]) w -= BAND;
    }
    if (t.type === 'land') {
      g.fillStyle = GROUPS[t.group].color;
      const bx = r.in[0] ? r.x + r.in[0] * (r.w / 2 - BAND / 2) : r.x;
      const bz = r.in[1] ? r.z + r.in[1] * (r.d / 2 - BAND / 2) : r.z;
      const bw = r.in[0] ? BAND : r.w;
      const bd = r.in[1] ? BAND : r.d;
      g.fillRect(bx - bw / 2, bz - bd / 2, bw, bd);
      const size = Math.min(0.27, (w - 0.12) / t.name.length);
      text(t.town, cx, cz - 0.32, 0.17, '#4b7276');
      text(t.name, cx, cz - 0.02, size, INK);
      text(`$${t.price.toLocaleString()}`, cx, cz + 0.31, 0.2, RED);
    } else if (r.corner) {
      const color = t.type === 'start' ? RED : t.type === 'rest' ? '#b0652a' : INK;
      stamp(STAMP[t.type], cx, cz - 0.24, 0.44, color);
      text(t.name, cx, cz + 0.38, 0.27, INK);
      text(NOTE[t.type], cx, cz + 0.65, 0.17, '#4b7276');
    } else {
      const ch = t.type === 'utility' ? (t.name.startsWith('電') ? '電' : '水') : STAMP[t.type];
      const color = { chance: '#c8651b', fate: '#7a3f9d', tax: RED, station: INK, utility: '#1c6fa8' }[t.type];
      const note = t.price ? `$${t.price.toLocaleString()}` : NOTE[t.type];
      if (r.in[0]) {
        stamp(ch, r.x + r.in[0] * 0.5, cz, 0.3, color);
        const tx = r.x - r.in[0] * 0.3;
        text(t.name, tx, cz - 0.12, Math.min(0.26, 0.98 / t.name.length), INK);
        text(note, tx, cz + 0.2, 0.18, t.price ? RED : '#4b7276');
      } else {
        stamp(ch, cx, r.z - 0.38, 0.32, color);
        text(t.name, cx, r.z + 0.24, Math.min(0.26, 0.96 / t.name.length), INK);
        text(note, cx, r.z + 0.54, 0.18, t.price ? RED : '#4b7276');
      }
    }
    g.strokeStyle = INK;
    g.lineWidth = 0.028;
    g.strokeRect(x0, z0, r.w, r.d);
  });
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/* ---------- 小模型 ---------- */

const mats = new Map();
function mat(color, rough = 0.75, extra) {
  const key = `${color}|${rough}|${extra ? JSON.stringify(extra) : ''}`;
  if (!mats.has(key)) mats.set(key, new MeshStandardMaterial({ color, roughness: rough, flatShading: false, ...extra }));
  return mats.get(key);
}
function part(group, geo, color, x = 0, y = 0, z = 0, opt = {}) {
  const m = new Mesh(geo, color.isMaterial ? color : mat(color, opt.rough, opt.extra));
  m.position.set(x, y, z);
  if (opt.rot) m.rotation.set(...opt.rot);
  if (opt.scale) m.scale.set(...opt.scale);
  m.castShadow = opt.shadow !== false;
  m.receiveShadow = true;
  group.add(m);
  return m;
}
const box = (w, h, d) => new BoxGeometry(w, h, d);
const cyl = (a, b, h, n = 20) => new CylinderGeometry(a, b, h, n);
const ball = (r, n = 18) => new SphereGeometry(r, n, Math.ceil(n * 0.7));

const TOKEN_MODELS = {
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
    const glow = { emissive: '#ff7a1f', emissiveIntensity: 0.55 };
    part(g, cyl(0.2, 0.14, 0.4, 6), '#ffb14a', 0, 0.32, 0, { extra: glow, rough: 0.8 });
    part(g, new ConeGeometry(0.2, 0.09, 6), '#ffc46b', 0, 0.565, 0, { extra: glow });
    part(g, new TorusGeometry(0.14, 0.013, 8, 20), '#7a3a12', 0, 0.12, 0, { rot: [Math.PI / 2, 0, 0] });
    part(g, ball(0.045, 10), '#fff2b8', 0, 0.1, 0, { extra: { emissive: '#ffd75e', emissiveIntensity: 1 } });
    part(g, box(0.1, 0.2, 0.01), RED, 0, 0.33, 0.152);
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
    const nub = new ConeGeometry(0.025, 0.035, 4);
    for (let r = 0; r < 5; r++) for (let k = 0; k < 9; k++) {
      const y = -0.14 + r * 0.07;
      const rad = 0.17 * Math.sqrt(Math.max(0, 1 - (y / 0.221) ** 2));
      const a = (k + (r % 2) / 2) * Math.PI * 2 / 9;
      part(g, nub, '#c47d15', Math.cos(a) * rad, 0.23 + y, Math.sin(a) * rad, { rot: [0, -a, -Math.PI / 2], shadow: false });
    }
    for (let k = 0; k < 10; k++) {
      const a = k * 2.4;
      const lean = 0.65 - k * 0.055;
      part(g, new ConeGeometry(0.038, 0.24, 5), k % 2 ? '#2f8f5b' : '#3fae6d', Math.cos(a) * 0.06, 0.52 + k * 0.007, Math.sin(a) * 0.06, { rot: [Math.sin(a) * lean, 0, -Math.cos(a) * lean] });
    }
  },
};

export function makeToken(kind, color) {
  const g = new Group();
  const body = new Group();
  body.position.y = 0.06;
  body.scale.setScalar(1.45);
  TOKEN_MODELS[kind](body);
  part(g, cyl(0.29, 0.32, 0.07, 28), color, 0, 0.035, 0, { rough: 0.4 });
  g.add(body);
  return g;
}

function gable(w, h, d) {
  const s = new Shape();
  s.moveTo(-w / 2, 0); s.lineTo(0, h); s.lineTo(w / 2, 0);
  const geo = new ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d / 2);
  return geo;
}

function makeBuilding(level, color) {
  const g = new Group();
  const win = '#ffe6a0';
  if (level === 1) { // 小吃攤
    part(g, box(0.34, 0.14, 0.2), '#c98f55', 0, 0.07, 0);
    for (const x of [-0.16, 0.16]) part(g, cyl(0.012, 0.012, 0.34, 6), '#555555', x, 0.17, 0.09);
    for (let k = 0; k < 4; k++) part(g, box(0.1, 0.02, 0.3), k % 2 ? '#ffffff' : color, -0.15 + k * 0.1, 0.34, 0.02, { rot: [0.2, 0, 0] });
  } else if (level === 2) { // 老厝
    part(g, box(0.46, 0.2, 0.26), '#b9573c', 0, 0.1, 0);
    part(g, gable(0.36, 0.15, 0.5), color, 0, 0.2, 0, { rot: [0, Math.PI / 2, 0] });
    part(g, box(0.1, 0.14, 0.02), '#3b2a22', 0, 0.07, 0.13);
  } else if (level === 3) { // 透天厝
    part(g, box(0.34, 0.5, 0.3), '#e9e2d2', 0, 0.25, 0);
    for (let k = 0; k < 3; k++) {
      part(g, box(0.24, 0.06, 0.02), k ? win : '#6b8a90', 0, 0.09 + k * 0.16, 0.152);
      part(g, box(0.36, 0.02, 0.34), '#bfb6a2', 0, 0.17 + k * 0.16, 0.01);
    }
    part(g, box(0.36, 0.09, 0.3), color, 0, 0.55, 0);
    part(g, cyl(0.05, 0.05, 0.1, 12), '#cfd8da', 0.08, 0.64, -0.05, { rough: 0.3 });
  } else if (level === 4) { // 旅店
    part(g, box(0.56, 0.62, 0.32), '#d7e3e2', 0, 0.31, 0);
    for (let k = 0; k < 4; k++) part(g, box(0.48, 0.05, 0.02), win, 0, 0.12 + k * 0.14, 0.162);
    part(g, box(0.6, 0.07, 0.36), color, 0, 0.655, 0);
    part(g, box(0.09, 0.44, 0.06), color, 0.3, 0.42, 0.17);
  } else { // 地標
    part(g, box(0.44, 0.16, 0.36), '#c4d6d3', 0, 0.08, 0);
    for (let k = 0; k < 5; k++) part(g, cyl(0.17 - k * 0.012, 0.125 - k * 0.012, 0.17, 4), k % 2 ? '#5fb5a8' : '#49a196', 0, 0.245 + k * 0.17, 0, { rot: [0, Math.PI / 4, 0], rough: 0.25 });
    part(g, cyl(0.06, 0.09, 0.1, 4), color, 0, 1.06, 0, { rot: [0, Math.PI / 4, 0] });
    part(g, new ConeGeometry(0.03, 0.3, 8), '#ffd34d', 0, 1.25, 0, { rough: 0.25 });
  }
  return g;
}

function makeBarrier() {
  const g = new Group();
  for (const x of [-0.18, 0.18]) part(g, box(0.03, 0.3, 0.16), '#444444', x, 0.15, 0);
  for (let k = 0; k < 6; k++) part(g, box(0.09, 0.12, 0.04), k % 2 ? '#ffffff' : '#ef6c1f', -0.225 + k * 0.09, 0.25, 0.02);
  part(g, ball(0.035, 10), '#ffcf33', 0, 0.36, 0, { extra: { emissive: '#ffb300', emissiveIntensity: 0.8 } });
  return g;
}

/* ---------- 台灣島 ---------- */

const COAST = [[121.54, 25.3], [121.75, 25.17], [122, 25.01], [121.85, 24.85], [121.83, 24.6], [121.87, 24.5], [121.75, 24.3], [121.62, 24],
  [121.5, 23.5], [121.37, 23.1], [121.2, 22.78], [120.98, 22.55], [120.9, 22.25], [120.86, 21.9], [120.72, 21.95], [120.72, 22.25],
  [120.55, 22.42], [120.3, 22.55], [120.2, 22.75], [120.05, 23.05], [120.1, 23.4], [120.15, 23.65], [120.35, 23.95], [120.5, 24.25],
  [120.7, 24.55], [120.9, 24.8], [121.05, 25.03], [121.3, 25.12], [121.42, 25.2]];
const geo2xz = ([lon, lat]) => [(lon - 121.02) * 1.96, -(lat - 23.62) * 2.12];

function makeIsland() {
  const g = new Group();
  const pts = COAST.map(geo2xz);
  const plate = (scale, depth, color, y) => {
    const s = new Shape(pts.map(([x, z]) => new Vector2(x * scale, -z * scale)));
    const geo = new ExtrudeGeometry(s, { depth, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
    geo.rotateX(-Math.PI / 2);
    part(g, geo, color, 0, y, 0, { rough: 0.95 });
  };
  plate(1.05, 0.02, '#f1dfb0', 0.02); // 沙灘
  plate(0.98, 0.09, '#7fbf6a', 0.05);
  // 中央山脈
  let seed = 3;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const peak = { flatShading: true };
  for (let k = 0; k < 30; k++) {
    const t = k / 29;
    const [x, z] = geo2xz([121.42 - t * 0.6 + (rnd() - 0.5) * 0.42 * (1 - t * 0.6), 24.72 - t * 2.1]);
    const h = (0.42 + rnd() * 0.5) * (1 - Math.abs(t - 0.45) * 0.75);
    const rot = [0, rnd() * 3, 0];
    const wide = 0.22 + h * 0.28;
    part(g, new ConeGeometry(wide, h, 6), ['#4f9a58', '#5aa861', '#3f8450'][k % 3], x, 0.15 + h / 2, z, { rot, extra: peak, rough: 1 });
    // 高山積雪：同一個角錐的頂端，略大一點才不會和山體重疊閃爍
    if (h > 0.7) part(g, new ConeGeometry(wide * 0.36, h * 0.33, 6), '#ffffff', x, 0.15 + h * 0.85, z, { rot, extra: peak, shadow: false });
  }
  // 臺北 101 與南端燈塔
  const [tx, tz] = geo2xz([121.5, 25.02]);
  for (let k = 0; k < 6; k++) part(g, cyl(0.105 - k * 0.008, 0.075 - k * 0.006, 0.12, 4), k % 2 ? '#6cc0b4' : '#4ea89c', tx, 0.23 + k * 0.12, tz, { rough: 0.25 });
  part(g, new ConeGeometry(0.018, 0.2, 6), '#e9f5f3', tx, 1, tz);
  const [lx, lz] = geo2xz([120.84, 22.02]);
  part(g, cyl(0.035, 0.05, 0.26, 12), '#ffffff', lx, 0.28, lz);
  part(g, new ConeGeometry(0.05, 0.07, 12), '#222222', lx, 0.44, lz);
  // 環島鐵路
  const rail = new CatmullRomCurve3(pts.map(([x, z]) => new Vector3(x * 0.86, 0.2, z * 0.93)), true, 'catmullrom', 0.6);
  for (let k = 0; k < 110; k++) {
    const p = rail.getPointAt(k / 110);
    const d = rail.getTangentAt(k / 110);
    part(g, box(0.09, 0.012, 0.02), '#8a6a49', p.x, 0.2, p.z, { rot: [0, Math.atan2(d.x, d.z), 0], shadow: false });
  }
  const train = [];
  for (let k = 0; k < 4; k++) {
    const car = new Group();
    part(car, new RoundedBoxGeometry(0.085, 0.09, 0.19, 2, 0.025), k === 0 || k === 3 ? '#f08a24' : '#f7f7f2', 0, 0.055, 0, { rough: 0.35 });
    part(car, box(0.09, 0.028, 0.15), '#2b3c44', 0, 0.07, 0, { shadow: false });
    g.add(car);
    train.push(car);
  }
  return { group: g, rail, train };
}

function makeBoat(color) {
  const g = new Group();
  part(g, new RoundedBoxGeometry(0.42, 0.12, 0.17, 2, 0.05), color, 0, 0.06, 0);
  part(g, box(0.13, 0.13, 0.12), '#ffffff', -0.07, 0.17, 0);
  part(g, cyl(0.008, 0.008, 0.24, 6), '#555555', 0.08, 0.22, 0);
  return g;
}

/* ---------- 骰子 ---------- */

const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
function dieMaterials() {
  // BoxGeometry 的面順序：+x -x +y -y +z -z
  return [3, 4, 1, 6, 2, 5].map((n) => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    g.fillStyle = '#fffdf6';
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = n === 1 || n === 4 ? RED : '#1c2b2d'; // 台灣的骰子一點和四點是紅色
    for (const [x, y] of PIPS[n]) {
      g.beginPath();
      g.arc(64 + x * 30, 64 + y * 30, n === 1 ? 22 : 12, 0, 7);
      g.fill();
    }
    const map = new CanvasTexture(cv);
    map.colorSpace = SRGBColorSpace;
    return new MeshStandardMaterial({ map, roughness: 0.3 });
  });
}
const FACE_UP = { 1: [0, 0, 0], 6: [Math.PI, 0, 0], 3: [0, 0, Math.PI / 2], 4: [0, 0, -Math.PI / 2], 2: [-Math.PI / 2, 0, 0], 5: [Math.PI / 2, 0, 0] };

/* ---------- 主體 ---------- */

const UP = new Vector3(0, 1, 0);
const VIEW = new Vector3(0, 15, 12.5).normalize(); // 預設的俯視角度
// 首頁棋盤上的擺設
const DEMO = {
  players: Object.keys(TOKENS).map((token, i) => ({ id: `demo${i}`, token, color: COLORS[i], pos: [7, 10, 13, 17, 21, 4][i], out: false })),
  tiles: Object.fromEntries([[6, 0, 2], [8, 0, 3], [12, 1, 5], [15, 2, 4], [17, 2, 1], [19, 2, 3], [22, 3, 2], [24, 3, 5], [28, 4, 3], [35, 5, 5], [34, 5, 4], [3, 5, 1], [5, 1, 0]]
    .map(([i, p, level]) => [i, { owner: `demo${p}`, level, mort: false }])),
  blocks: [],
};

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);

export class BoardScene {
  constructor(canvas) {
    this.canvas = canvas;
    const phone = Math.min(innerWidth, innerHeight) < 600;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 2 : 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene = new Scene();
    this.scene.background = new Color('#0f5560');
    this.camera = new PerspectiveCamera(34, 1, 0.5, 80);
    this.camera.position.set(0, 15, 12.5);

    this.scene.add(new HemisphereLight('#eafcff', '#3f7f7a', 1.7));
    const sun = new DirectionalLight('#fff1d6', 2.6);
    sun.position.set(-6, 13, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -8.5, right: 8.5, top: 8.5, bottom: -8.5, near: 2, far: 30 });
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    this.texSize = phone ? 2048 : 3072;
    this.boardMat = new MeshStandardMaterial({ roughness: 0.8 });
    this.paintBoard();
    const slab = new Mesh(new RoundedBoxGeometry(BOARD + 0.5, 0.36, BOARD + 0.5, 3, 0.12), mat('#b3402c', 0.6));
    slab.position.y = TOP - 0.19;
    slab.receiveShadow = true;
    this.scene.add(slab);
    const face = new Mesh(new PlaneGeometry(BOARD, BOARD), this.boardMat);
    face.rotation.x = -Math.PI / 2;
    face.position.y = TOP;
    face.receiveShadow = true;
    this.scene.add(face);
    const table = new Mesh(new PlaneGeometry(90, 90), mat('#0f5560', 1));
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.22;
    table.receiveShadow = true;
    this.scene.add(table);

    const island = makeIsland();
    island.group.position.y = TOP;
    this.scene.add(island.group);
    this.island = island;
    this.boats = [['#d43d2a', -3.3, -1.8], ['#2b7de0', 3.2, 1.9]].map(([c, x, z]) => {
      const b = makeBoat(c);
      b.position.set(x, TOP, z);
      this.scene.add(b);
      return b;
    });

    const dm = dieMaterials();
    const dieGeo = new BoxGeometry(0.62, 0.62, 0.62);
    this.dice = [0, 1].map(() => {
      const d = new Mesh(dieGeo, dm);
      d.castShadow = true;
      d.visible = false;
      this.scene.add(d);
      return d;
    });

    this.tokens = new Map();
    this.props = new Group(); // 建築、地主色條、路障
    this.scene.add(this.props);
    this.propKey = '';
    this.marks = new Group(); // 可選的格子
    this.scene.add(this.marks);
    this.hover = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false }));
    this.hover.rotation.x = -Math.PI / 2;
    this.hover.visible = false;
    this.scene.add(this.hover);
    this.ring = new Mesh(new TorusGeometry(0.36, 0.035, 8, 40), new MeshBasicMaterial({ color: '#ffffff' }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.visible = false;
    this.scene.add(this.ring);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enablePan: false, enableDamping: true, dampingFactor: 0.08, minDistance: 5, maxDistance: 60, minPolarAngle: 0.1, maxPolarAngle: 1.25 });
    this.focus = new Vector3();
    this.insets = { left: 0, right: 0, top: 0, bottom: 0 };
    this.follow = false;
    this.anims = new Set();
    this.picker();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
    this.renderer.setAnimationLoop((t) => this.frame(t));
    this.fontsReady();
  }

  paintBoard() {
    this.boardMat.map?.dispose();
    this.boardMat.map = boardTexture(this.texSize);
    this.boardMat.map.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.boardMat.needsUpdate = true;
  }

  /** 網路字型載入後重畫一次棋盤 */
  async fontsReady() {
    const chars = [...new Set(TILES.map((t) => t.name + (t.town ?? '')).join('') + Object.values(NOTE).join('') + Object.values(STAMP).join('') + '電水$0123456789,')].join('');
    try {
      const faces = await document.fonts.load('400 40px "Huninn"', chars);
      if (faces.length) this.paintBoard();
    } catch { /* 用系統字型就好 */ }
  }

  /* ---------- 鏡頭 ---------- */

  setInsets(insets) {
    this.insets = { ...this.insets, ...insets };
    this.resize();
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    if (!w || !h) return;
    this.size = [w, h];
    this.renderer.setSize(w, h, false);
    const { left, right, top, bottom } = this.insets;
    this.camera.aspect = w / h;
    // 讓棋盤中心落在沒有被面板蓋住的區域中間
    this.camera.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h);
    this.camera.updateProjectionMatrix();
    this.reframe();
  }

  wantedDistance() {
    const [w, h] = this.size;
    const { left, right, top, bottom } = this.insets;
    const freeW = Math.max(200, w - left - right);
    const freeH = Math.max(200, h - top - bottom);
    const half = Math.tan(MathUtils.degToRad(this.camera.fov / 2));
    const tall = (span) => (span / 2 / half) * (h / freeH);
    const wide = (span) => (span / 2 / half) * (h / freeW);
    if (this.follow) return MathUtils.clamp(wide(6), 8, 18);
    return Math.max(tall(12.2), wide(this.idle ? 14.6 : 13.4)) + 1.2;
  }

  reframe() { this.zooming = 1; }

  setFollow(on) {
    this.follow = on;
    if (!on) this.focus.set(0, 0, 0);
    else if (this.lastFocus) this.focus.copy(this.lastFocus);
    this.reframe();
  }

  lookAt(tile) {
    const r = RECTS[tile];
    this.lastFocus = new Vector3(r.x * 0.86, 0, r.z * 0.86);
    if (this.follow) this.focus.copy(this.lastFocus);
  }

  /* ---------- 每一幀 ---------- */

  tween(ms, fn) {
    // 分頁在背景時 requestAnimationFrame 會停，所以用計時器保證一定會結束
    return new Promise((resolve) => {
      const a = { start: performance.now(), ms: Math.max(1, ms), fn };
      a.done = () => {
        if (!this.anims.delete(a)) return;
        clearTimeout(a.timer);
        fn(1);
        resolve();
      };
      a.timer = setTimeout(a.done, ms + 60);
      this.anims.add(a);
    });
  }

  finishAll() { for (const a of [...this.anims]) a.done(); }

  frame(time) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - (this.prev ?? now)) / 1000);
    this.prev = now;
    for (const a of [...this.anims]) {
      const t = (now - a.start) / a.ms;
      if (t >= 1) a.done(); else a.fn(Math.max(0, t));
    }
    // 火車、漁船
    const { rail, train } = this.island;
    train.forEach((car, k) => {
      const u = (time / 60000 - k * 0.0135 + 1) % 1;
      const p = rail.getPointAt(1 - u);
      const d = rail.getTangentAt(1 - u);
      car.position.copy(p);
      car.rotation.y = Math.atan2(d.x, d.z);
    });
    this.boats.forEach((b, k) => {
      b.position.y = TOP + Math.sin(time / 700 + k * 2) * 0.02;
      b.position.z += Math.sin(time / 9000 + k) * dt * 0.05;
      b.rotation.set(Math.sin(time / 900 + k) * 0.05, k + 0.4, Math.sin(time / 800) * 0.05);
    });
    const pulse = 0.5 + Math.sin(time / 200) * 0.2;
    for (const m of this.marks.children) m.material.opacity = pulse;
    if (this.ring.visible) {
      const tok = this.tokens.get(this.activeId);
      if (tok) this.ring.position.set(tok.position.x, TOP + 0.05, tok.position.z);
      this.ring.scale.setScalar(1 + Math.sin(time / 260) * 0.07);
    }
    if (this.idle) { // 首頁和大廳：鏡頭緩慢左右擺動
      const a = Math.sin(time / 9000) * 0.28;
      const d = this.camera.position.distanceTo(this.controls.target);
      this.camera.position.copy(VIEW).applyAxisAngle(UP, a).multiplyScalar(d).add(this.controls.target);
    }
    const shift = this.focus.clone().sub(this.controls.target).multiplyScalar(1 - Math.exp(-dt * 4));
    this.controls.target.add(shift);
    this.camera.position.add(shift);
    if (this.zooming > 0) {
      const off = this.camera.position.clone().sub(this.controls.target);
      const want = this.wantedDistance();
      off.setLength(MathUtils.lerp(off.length(), want, 1 - Math.exp(-dt * 5)));
      this.camera.position.copy(this.controls.target).add(off);
      if (Math.abs(off.length() - want) < 0.05) this.zooming = 0;
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  /* ---------- 點選 ---------- */

  picker() {
    const ray = new Raycaster();
    const plane = new Plane(new Vector3(0, 1, 0), -TOP);
    const hit = new Vector3();
    const pick = (e) => {
      const b = this.canvas.getBoundingClientRect();
      ray.setFromCamera(new Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.camera);
      if (!ray.ray.intersectPlane(plane, hit)) return -1;
      return RECTS.findIndex((r) => Math.abs(hit.x - r.x) <= r.w / 2 && Math.abs(hit.z - r.z) <= r.d / 2);
    };
    let down = null;
    this.canvas.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return;
      const i = pick(e);
      if (i >= 0) this.onPick?.(i);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      const i = this.onPick && !this.idle ? pick(e) : -1;
      this.hover.visible = i >= 0;
      this.canvas.style.cursor = i >= 0 ? 'pointer' : 'grab';
      if (i >= 0) this.placeOnTile(this.hover, i, 0.012);
    });
    this.controls.addEventListener('start', () => { this.zooming = 0; });
  }

  placeOnTile(mesh, i, y) {
    const r = RECTS[i];
    mesh.position.set(r.x, TOP + y, r.z);
    mesh.scale.set(r.w, r.d, 1);
  }

  /** 標出可以選的格子，傳空陣列就清掉 */
  mark(tiles) {
    this.marks.clear();
    for (const i of tiles) {
      const m = new Mesh(this.hover.geometry, new MeshBasicMaterial({ color: '#ffd23e', transparent: true, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      this.placeOnTile(m, i, 0.01);
      this.marks.add(m);
    }
  }

  /* ---------- 擺棋盤 ---------- */

  spot(tile, slot, count) {
    const r = RECTS[tile];
    const n = Math.max(1, count);
    // 站在色帶以外的區域
    const ox = r.corner ? 0 : -r.in[0] * BAND / 2;
    const oz = r.corner ? 0 : -r.in[1] * BAND / 2;
    if (n === 1) return new Vector3(r.x + ox, TOP, r.z + oz);
    const a = (slot / n) * Math.PI * 2 + 0.6;
    const spread = r.corner ? 0.52 : 0.31;
    return new Vector3(r.x + ox + Math.cos(a) * spread, TOP, r.z + oz + Math.sin(a) * spread);
  }

  spotFor(state, id) {
    const p = state.players.find((x) => x.id === id);
    const here = state.players.filter((x) => !x.out && x.pos === p.pos);
    return this.spot(p.pos, here.indexOf(p), here.length);
  }

  /** 傳 null 代表不在遊戲中，改擺首頁的展示棋盤 */
  sync(state) {
    if (this.idle && state) this.camera.position.copy(VIEW).multiplyScalar(this.wantedDistance()).add(this.controls.target);
    this.idle = !state;
    if (!state) {
      state = DEMO;
      this.mark([]);
      this.ring.visible = false;
      this.dice.forEach((d) => { d.visible = false; });
      this.lastFocus = null;
      this.setFollow(false);
    }
    for (const p of state.players) {
      let t = this.tokens.get(p.id);
      const look = `${p.token}${p.color}`;
      if (t && t.userData.look !== look) { this.scene.remove(t); t = null; }
      if (!t) {
        t = makeToken(p.token, p.color);
        t.userData.look = look;
        this.tokens.set(p.id, t);
        this.scene.add(t);
      }
      t.visible = !p.out;
      if (p.out) continue;
      t.position.copy(this.spotFor(state, p.id));
      this.face(t, p.pos);
    }
    for (const [id, t] of this.tokens) if (!state.players.some((p) => p.id === id)) { this.scene.remove(t); this.tokens.delete(id); }
    this.buildProps(state);
  }

  face(token, tile) {
    // 朝棋盤前進方向看
    token.rotation.y = [0, Math.PI / 2, Math.PI, -Math.PI / 2][RECTS[tile].side];
    if (token.userData.look.startsWith('scooter')) token.rotation.y -= Math.PI / 2;
  }

  setActive(id, state) {
    this.activeId = id;
    this.ring.visible = !!id;
    const p = state?.players.find((x) => x.id === id);
    if (p) {
      this.ring.material.color.set(p.color);
      this.lookAt(p.pos);
    }
  }

  buildProps(state) {
    const key = JSON.stringify([state.tiles, state.blocks]);
    if (key === this.propKey) return;
    this.propKey = key;
    this.props.clear();
    for (const [k, own] of Object.entries(state.tiles)) {
      const i = Number(k);
      const r = RECTS[i];
      const owner = state.players.find((p) => p.id === own.owner);
      const color = own.mort ? '#8b9694' : owner.color;
      const long = (r.in[0] ? r.d : r.w) - 0.06;
      const bar = part(this.props, r.in[0] ? box(0.17, 0.12, long) : box(long, 0.12, 0.17), color, r.x - r.in[0] * (r.w / 2 + 0.05), TOP + 0.05, r.z - r.in[1] * (r.d / 2 + 0.05), { rough: 0.4 });
      bar.name = 'bar';
      if (own.level) {
        const b = makeBuilding(own.level, owner.color);
        b.position.set(r.x + r.in[0] * (r.w / 2 - BAND / 2), TOP, r.z + r.in[1] * (r.d / 2 - BAND / 2));
        b.userData.tile = i;
        this.props.add(b);
      }
    }
    for (const i of state.blocks) {
      const b = makeBarrier();
      const r = RECTS[i];
      b.position.set(r.x, TOP, r.z);
      b.userData.block = i;
      this.props.add(b);
    }
  }

  /* ---------- 播放事件 ---------- */

  async play(e, state) {
    const ms = eventMs(e);
    if (e.t === 'dice') return this.rollDice(e.dice, ms - 250);
    if (e.t === 'move') return this.moveToken(e, state, ms);
    if (e.t === 'jail') {
      this.lookAt(JAIL_POS);
      return this.hop(this.tokens.get(e.id), this.spotFor(state, e.id), ms, 2.2, true);
    }
    if (e.t === 'build' || e.t === 'buy' || e.t === 'sell' || e.t === 'item') {
      this.buildProps(state);
      const b = this.props.children.find((c) => c.userData.tile === e.tile);
      if (b && e.t === 'build') return this.tween(ms, (t) => b.scale.set(1, Math.max(0.01, t < 0.7 ? ease(t / 0.7) * 1.15 : 1.15 - (t - 0.7) * 0.5), 1));
    }
    if (e.t === 'bankrupt') {
      const t = this.tokens.get(e.id);
      if (t) await this.tween(ms, (k) => { t.rotation.z = k * 1.5; t.position.y = TOP - k * 0.5; });
      if (t) { t.visible = false; t.rotation.z = 0; }
    }
    return undefined;
  }

  hop(token, to, ms, height, spin = false) {
    if (!token) return Promise.resolve();
    const from = token.position.clone();
    const r0 = token.rotation.y;
    return this.tween(ms, (t) => {
      token.position.lerpVectors(from, to, ease(t));
      token.position.y = TOP + Math.sin(t * Math.PI) * height;
      token.rotation.y = r0 + (spin ? t * Math.PI * 4 : 0);
    });
  }

  async moveToken(e, state, ms) {
    const token = this.tokens.get(e.id);
    if (!token) return;
    if (e.fly) {
      this.lookAt(e.path[0]);
      await this.hop(token, this.spot(e.path[0], 0, 1), ms, 3);
      this.face(token, e.path[0]);
      return;
    }
    for (const i of e.path) {
      this.face(token, i);
      this.lookAt(i);
      this.onStep?.();
      await this.hop(token, this.spot(i, 0, 1), STEP_MS, 0.34);
    }
  }

  rollDice(values, ms) {
    const from = [new Vector3(-6.5, 3.4, 5), new Vector3(-5.6, 4.2, 6)];
    const to = values.length === 1 ? [new Vector3(-2.9, TOP + 0.31, 0.9)] : [new Vector3(-3.35, TOP + 0.31, 0.45), new Vector3(-2.55, TOP + 0.31, 1.35)];
    if (this.follow && this.lastFocus) { // 手機跟拍時，骰子丟在鏡頭看得到的海面上
      const near = this.lastFocus.clone().multiplyScalar(0.72);
      const shift = near.sub(new Vector3(-2.95, 0, 0.9));
      [...from, ...to].forEach((v) => v.add(shift));
    }
    this.dice.forEach((d, k) => { d.visible = k < values.length; });
    return Promise.all(values.map((v, k) => {
      const d = this.dice[k];
      const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.35 + k * 0.9);
      const end = yaw.multiply(new Quaternion().setFromEuler(new Euler(...FACE_UP[v])));
      const axis = new Vector3(Math.random() - 0.2, Math.random() - 0.5, -1).normalize();
      return this.tween(ms, (t) => {
        const m = 1 - (1 - t) ** 2;
        d.position.lerpVectors(from[k], to[k], m);
        // 落地後彈兩下
        const bounce = t < 0.45 ? 1 - (t / 0.45) ** 2 : t < 0.75 ? Math.sin(((t - 0.45) / 0.3) * Math.PI) * 0.28 : t < 0.92 ? Math.sin(((t - 0.75) / 0.17) * Math.PI) * 0.08 : 0;
        d.position.y = to[k].y + bounce * 3.2;
        d.quaternion.setFromAxisAngle(axis, (1 - m) * 16).multiply(end);
      });
    }));
  }
}

/** 把每個棋子畫成小圖，給選單和玩家列表使用 */
export function tokenPictures() {
  const canvas = document.createElement('canvas');
  const r = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(144, 144, false);
  const cam = new PerspectiveCamera(26, 1, 0.1, 10);
  cam.position.set(0.55, 0.85, 1.75);
  cam.lookAt(0, 0.33, 0);
  const out = {};
  for (const kind of Object.keys(TOKENS)) {
    const s = new Scene();
    s.add(new HemisphereLight('#ffffff', '#7da39f', 2.2));
    const l = new DirectionalLight('#fff3dc', 2.6);
    l.position.set(-1, 2, 2);
    s.add(l);
    const g = new Group();
    TOKEN_MODELS[kind](g);
    if (kind === 'scooter') g.rotation.y = -0.5;
    s.add(g);
    r.render(s, cam);
    out[kind] = canvas.toDataURL();
  }
  r.dispose();
  r.forceContextLoss();
  return out;
}
