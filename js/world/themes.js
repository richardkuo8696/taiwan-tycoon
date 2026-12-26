// 四張地圖的外觀：配色、外框花樣、中央場景、棋盤外的世界。
// 每個 build 回傳 { group, update(time, dt) }，time 的單位是秒。

import {
  Group, Mesh, InstancedMesh, Object3D, Color, Vector2, Vector3, Shape, MeshStandardMaterial, MeshBasicMaterial, DoubleSide,
  PlaneGeometry, SphereGeometry, TorusGeometry, ExtrudeGeometry, CapsuleGeometry, CatmullRomCurve3, RoundedBoxGeometry, TubeGeometry, RingGeometry, RepeatWrapping, PointLight,
} from '../../vendor/three.bundle.min.js';
import { part, box, cyl, cone, ball, rock, bake, live, halo, seeded, mat, canvasTexture } from './parts.js';
import { seaMaterial, cloudMaterial, nebulaMaterial, sunMaterial } from './shaders.js';
import { INNER, TOP, H, RIM } from './board.js';
import { LAND } from './land.js';

const EDGE_OUT = H + RIM + 0.24; // 棋盤底座的一半寬
const TAU = Math.PI * 2;
const dummy = new Object3D();

function instanced(parent, geo, material, count, place, shadow = true) {
  const m = new InstancedMesh(geo, material, count);
  const color = new Color('#ffffff');
  for (let i = 0; i < count; i++) {
    dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1);
    color.set('#ffffff');
    place(i, dummy, color);
    dummy.updateMatrix();
    m.setMatrixAt(i, dummy.matrix);
    m.setColorAt(i, color);
  }
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  m.frustumCulled = false;
  m.userData.live = true;
  parent.add(m);
  return m;
}
function plane(parent, size, y, material) {
  const m = new Mesh(new PlaneGeometry(size, size), material);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.userData.live = true;
  parent.add(m);
  return m;
}
const white = () => new MeshStandardMaterial({ roughness: 0.85 });
/** 棋盤外的隨機位置 */
function outsideSpot(rnd, min, max) {
  for (;;) {
    const x = rnd(-max, max);
    const z = rnd(-max, max);
    if (Math.max(Math.abs(x), Math.abs(z)) > min) return [x, z];
  }
}

/* ================= 台灣 ================= */

const COAST = [[121.54, 25.3], [121.75, 25.17], [122, 25.01], [121.85, 24.85], [121.83, 24.6], [121.87, 24.5], [121.75, 24.3], [121.62, 24],
  [121.5, 23.5], [121.37, 23.1], [121.2, 22.78], [120.98, 22.55], [120.9, 22.25], [120.86, 21.9], [120.72, 21.95], [120.72, 22.25],
  [120.55, 22.42], [120.3, 22.55], [120.2, 22.75], [120.05, 23.05], [120.1, 23.4], [120.15, 23.65], [120.35, 23.95], [120.5, 24.25],
  [120.7, 24.55], [120.9, 24.8], [121.05, 25.03], [121.3, 25.12], [121.42, 25.2]];
const geo2xz = ([lon, lat]) => [(lon - 121.02) * 1.96, -(lat - 23.62) * 2.12];

function shoreTexture(pts) {
  const t = canvasTexture(256, 256, (g, n) => {
    const u = n / INNER;
    g.fillStyle = '#000';
    g.fillRect(0, 0, n, n);
    g.translate(n / 2, n / 2);
    g.scale(u, u);
    g.lineJoin = 'round';
    const trace = () => { g.beginPath(); pts.forEach(([x, z]) => g.lineTo(x * 1.05, z * 1.05)); g.closePath(); };
    for (let k = 40; k >= 1; k--) {
      const v = Math.round((1 - k / 40) * 255);
      g.strokeStyle = `rgb(${v},${v},${v})`;
      g.lineWidth = (k / 40) * 3;
      trace();
      g.stroke();
    }
    g.fillStyle = '#fff';
    trace();
    g.fill();
  });
  t.colorSpace = '';
  return t;
}

function boat(kind, color) {
  const g = new Group();
  part(g, new RoundedBoxGeometry(0.44, 0.12, 0.17, 2, 0.05), color, 0, 0.05, 0);
  part(g, box(0.46, 0.02, 0.18), '#ffffff', 0, 0.1, 0);
  if (kind === 'sail') {
    part(g, cyl(0.008, 0.008, 0.5, 6), '#7a5232', 0.02, 0.34, 0);
    const s = new Shape([new Vector2(0, 0), new Vector2(0.24, 0), new Vector2(0, 0.42)]);
    part(g, new ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false }), '#fffaf0', 0.035, 0.14, 0);
    part(g, new ExtrudeGeometry(new Shape([new Vector2(0, 0), new Vector2(-0.16, 0), new Vector2(0, 0.34)]), { depth: 0.008, bevelEnabled: false }), color, 0, 0.14, 0);
  } else {
    part(g, box(0.13, 0.13, 0.12), '#ffffff', -0.07, 0.17, 0);
    part(g, box(0.14, 0.02, 0.13), color, -0.07, 0.245, 0);
    part(g, cyl(0.008, 0.008, 0.28, 6), '#555555', 0.08, 0.24, 0);
    for (let k = 0; k < 4; k++) part(g, ball(0.018, 6), '#ffe9a0', 0.08 - k * 0.05, 0.36 - k * 0.035, 0, { glow: 1.8 });
  }
  return bake(g);
}
const palm = (g, x, z, y, s = 1) => {
  part(g, cyl(0.018 * s, 0.03 * s, 0.5 * s, 6), '#8a6a45', x, y + 0.25 * s, z, { rot: [0.1, 0, 0.12] });
  for (let k = 0; k < 6; k++) part(g, box(0.3 * s, 0.012, 0.075 * s), k % 2 ? '#3f9a55' : '#57b065', x - 0.03 + Math.cos(k * 1.05) * 0.12 * s, y + 0.49 * s, z + 0.03 + Math.sin(k * 1.05) * 0.12 * s, { rot: [0, -k * 1.05, -0.35] });
};

function buildTaiwan({ low }) {
  const g = new Group();
  const rnd = seeded(3);
  const pts = COAST.map(geo2xz);
  const seaIn = seaMaterial({ deep: '#1d8f9e', mid: '#35b0b4', shallow: '#8fe6d4', fog: '#8fe6d4', shore: shoreTexture(pts), span: INNER, low });
  plane(g, INNER - 0.05, TOP + 0.012, seaIn);

  const isle = new Group();
  isle.position.y = TOP;
  g.add(isle);
  const plate = (k, depth, color, y) => {
    const geo = new ExtrudeGeometry(new Shape(pts.map(([x, z]) => new Vector2(x * k, -z * k))), { depth, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
    geo.rotateX(-Math.PI / 2);
    part(isle, geo, color, 0, y, 0, { rough: 0.95 });
  };
  plate(1.03, 0.02, '#f4e3b2', 0.02);
  plate(0.97, 0.07, '#8ccb70', 0.05);
  // 西部平原的水田
  for (let k = 0; k < 26; k++) {
    const [x, z] = geo2xz([120.42 + rnd(-0.12, 0.16) + (k / 26) * 0.35, 23.1 + (k / 26) * 1.6]);
    part(isle, box(rnd(0.12, 0.2), 0.012, rnd(0.1, 0.16)), ['#a9d86e', '#c9dd74', '#7fbf62', '#e0d27a'][k % 4], x, 0.178, z, { rot: [0, 0.35, 0], shadow: false });
  }
  // 中央山脈
  for (let k = 0; k < 46; k++) {
    const t = k / 45;
    const [x, z] = geo2xz([121.42 - t * 0.6 + rnd(-0.21, 0.21) * (1 - t * 0.6), 24.78 - t * 2.2]);
    const h = rnd(0.34, 0.95) * (1 - Math.abs(t - 0.45) * 0.8);
    const wide = 0.2 + h * 0.28;
    const rot = [0, rnd(0, 3), 0];
    part(isle, cone(wide, h, 7), ['#4f9a58', '#5aa861', '#3f8450', '#68b06a'][k % 4], x, 0.15 + h / 2, z, { rot, flat: true });
    if (h > 0.68) part(isle, cone(wide * 0.36, h * 0.33, 7), '#ffffff', x, 0.15 + h * 0.85, z, { rot, flat: true, shadow: false });
  }
  // 樹林
  instanced(isle, cone(0.045, 0.15, 6), white(), low ? 60 : 130, (i, o, c) => {
    const t = rnd();
    const [x, z] = geo2xz([121.36 - t * 0.62 + rnd(-0.32, 0.3) * (1 - t * 0.5), 24.95 - t * 2.5]);
    o.position.set(x, 0.24, z);
    o.scale.setScalar(rnd(0.7, 1.25));
    c.set(['#3f8450', '#4f9a58', '#6fb35f'][i % 3]);
  });
  // 沿線城市
  for (const [lon, lat, n] of [[121.46, 25.03, 9], [120.98, 24.78, 4], [120.68, 24.15, 7], [120.27, 23.0, 5], [120.36, 22.68, 7], [121.55, 23.93, 3], [121.12, 22.8, 3], [121.7, 24.72, 3]]) {
    for (let k = 0; k < n; k++) {
      const [x, z] = geo2xz([lon + rnd(-0.09, 0.09), lat + rnd(-0.09, 0.09)]);
      const h = rnd(0.06, 0.2);
      part(isle, box(0.055, h, 0.055), ['#f3ead8', '#d8e4e6', '#f0c9a8', '#ffffff'][k % 4], x, 0.17 + h / 2, z, { rot: [0, rnd(0, 1.5), 0] });
    }
  }
  const [tx, tz] = geo2xz([121.52, 25.06]);
  for (let k = 0; k < 6; k++) part(isle, cyl(0.105 - k * 0.008, 0.075 - k * 0.006, 0.12, 4), k % 2 ? '#6cc0b4' : '#4ea89c', tx, 0.23 + k * 0.12, tz, { rough: 0.25 });
  part(isle, cone(0.018, 0.2, 6), '#fff3c0', tx, 1, tz, { glow: 1.6 });
  // 燈塔
  const [lx, lz] = geo2xz([120.84, 22.02]);
  for (let k = 0; k < 4; k++) part(isle, cyl(0.045 - k * 0.004, 0.05 - k * 0.004, 0.08, 12), k % 2 ? '#d43d2a' : '#ffffff', lx, 0.19 + k * 0.08, lz);
  part(isle, ball(0.035, 10), '#fff0b0', lx, 0.51, lz, { glow: 3 });
  part(isle, cone(0.05, 0.05, 12), '#222222', lx, 0.56, lz);
  const beam = live(isle, lx, 0.51, lz);
  const ray = new Mesh(new PlaneGeometry(1.6, 0.16), new MeshBasicMaterial({ color: '#fff6cf', transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide }));
  ray.position.x = 0.8;
  ray.rotation.x = -Math.PI / 2;
  beam.add(ray);
  // 環島鐵路與列車
  const rail = new CatmullRomCurve3(pts.map(([x, z]) => new Vector3(x * 0.86, 0.185, z * 0.93)), true, 'catmullrom', 0.6);
  for (let k = 0; k < 130; k++) {
    const p = rail.getPointAt(k / 130);
    const d = rail.getTangentAt(k / 130);
    part(isle, box(0.09, 0.01, 0.022), '#8a6a49', p.x, 0.185, p.z, { rot: [0, Math.atan2(d.x, d.z), 0], shadow: false });
  }
  const train = [0, 1, 2, 3, 4].map((k) => {
    const car = live(isle);
    part(car, new RoundedBoxGeometry(0.085, 0.09, 0.19, 2, 0.025), k === 0 || k === 4 ? '#f08a24' : '#f7f7f2', 0, 0.055, 0, { rough: 0.35 });
    part(car, box(0.09, 0.028, 0.15), '#2b3c44', 0, 0.07, 0, { shadow: false });
    return bake(car);
  });
  bake(isle);
  const inBoats = [['fish', '#d43d2a', -3.3, -1.9, 0.5], ['sail', '#2b7de0', 3.1, 1.7, 1], ['sail', '#e8a020', 2.9, -2.6, 2.4], ['fish', '#1f9d63', -2.4, 3.2, 3.5]].map(([kind, c, x, z, a]) => {
    const b = boat(kind, c);
    b.userData = { live: true, x, z, a };
    g.add(b);
    return b;
  });

  /* ----- 棋盤外的海 ----- */
  const isles = [[-10.4, 5.4, 1.5], [10.8, -5.6, 1.9], [11.2, 5.2, 1.2], [-11.6, -7.4, 1.35], [2.5, -11.6, 1.5], [-3.4, 12.2, 1.1], [15.5, 0.5, 1.7], [-16, 0, 1.8], [8.6, 12.4, 1.4]];
  const seaOut = seaMaterial({ deep: '#0d6f8c', mid: '#1b93a8', shallow: '#74dccb', fog: '#a9dfe6', board: EDGE_OUT, isles, low });
  plane(g, 220, -0.5, seaOut);
  const land = new Group();
  land.position.y = -0.5;
  isles.forEach(([x, z, r], n) => {
    part(land, cyl(r * 0.92, r * 1.02, 0.12, 22), '#f4e3b2', x, 0.05, z, { rough: 1 });
    part(land, cyl(r * 0.66, r * 0.78, 0.18, 14), '#86c56c', x, 0.16, z, { flat: true });
    for (let k = 0; k < 4; k++) {
      const h = rnd(0.35, 0.95) * r * 0.6;
      part(land, cone(rnd(0.3, 0.48) * r, h, 7), ['#4f9a58', '#5aa861', '#3f8450'][k % 3], x + rnd(-0.3, 0.3) * r, 0.22 + h / 2, z + rnd(-0.3, 0.3) * r, { flat: true, rot: [0, k, 0] });
    }
    for (let k = 0; k < 4; k++) palm(land, x + Math.cos(k * 1.7 + n) * r * 0.76, z + Math.sin(k * 1.7 + n) * r * 0.76, 0.08, rnd(0.75, 1.1));
    for (let k = 0; k < 3; k++) part(land, rock(rnd(0.08, 0.2)), '#7f8f8c', x + Math.cos(k * 2.2 + n * 2) * r * 1.02, 0.03, z + Math.sin(k * 2.2 + n * 2) * r * 1.02, { flat: true });
    if (n % 3 === 0) {
      part(land, box(0.24, 0.16, 0.2), '#ffffff', x + r * 0.5, 0.3, z + r * 0.35);
      part(land, cone(0.2, 0.13, 4), '#d43d2a', x + r * 0.5, 0.44, z + r * 0.35, { rot: [0, 0.78, 0] });
    }
  });
  // 離岸風機
  const blades = [];
  for (const [x, z] of [[-9.4, -1.8], [-10.6, 0.2], [-9.2, 1.9], [-12.4, -2.8], [-12.9, 2.4]]) {
    part(land, cyl(0.12, 0.16, 0.3, 10), '#f2c230', x, 0.05, z);
    part(land, cyl(0.035, 0.06, 1.9, 10), '#ffffff', x, 1.1, z);
    part(land, box(0.1, 0.1, 0.24), '#ffffff', x, 2.05, z + 0.03);
    const b = live(land, x, 2.05, z + 0.18);
    for (let k = 0; k < 3; k++) { const arm = new Group(); arm.rotation.z = k * TAU / 3; b.add(arm); part(arm, box(0.075, 0.95, 0.02), '#ffffff', 0, 0.5, 0); }
    bake(b);
    blades.push(b);
  }
  bake(land);
  g.add(land);
  // 船、貨輪
  const outBoats = [['sail', '#d43d2a', 9.2, 0.03, 0], ['fish', '#2b7de0', 10, 0.025, 2], ['sail', '#8a55d3', 12.8, -0.02, 4], ['fish', '#e8a020', 14, 0.018, 1], ['sail', '#1f9d63', 9.7, 0.028, 4.3]].map(([kind, c, r, v, a]) => {
    const b = boat(kind, c);
    b.scale.setScalar(1.6);
    b.userData = { live: true, r, v, a };
    g.add(b);
    return b;
  });
  const cargo = live(g, 0, -0.45, 0);
  part(cargo, new RoundedBoxGeometry(2.6, 0.36, 0.56, 2, 0.12), '#a8372a', 0, 0.12, 0);
  part(cargo, box(2.4, 0.05, 0.5), '#e9eef0', 0, 0.3, 0);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 1 + (i % 3); k++) part(cargo, box(0.26, 0.14, 0.2), ['#2b7de0', '#f0a51e', '#1f9d63', '#d43d2a', '#ffffff'][(i + j * 2 + k) % 5], -0.55 + i * 0.29, 0.4 + k * 0.145, -0.11 + j * 0.22);
  part(cargo, box(0.26, 0.5, 0.42), '#ffffff', -1.0, 0.55, 0);
  bake(cargo);
  // 鯨魚
  const whale = live(g);
  part(whale, ball(0.42, 16), '#2f5f86', 0, 0, 0, { scale: [1.7, 0.85, 0.9] });
  part(whale, ball(0.36, 14), '#e8f1f3', 0.05, -0.1, 0, { scale: [1.6, 0.7, 0.85] });
  for (const s of [-1, 1]) part(whale, box(0.3, 0.05, 0.22), '#2f5f86', -0.86, 0.16, s * 0.13, { rot: [0, s * 0.6, 0.3] });
  bake(whale);
  // 海鷗
  const gulls = Array.from({ length: low ? 5 : 11 }, (_, i) => {
    const b = live(g);
    const wings = [-1, 1].map((s) => { const w = live(b); part(w, box(0.09, 0.012, 0.3), '#ffffff', 0, 0, s * 0.15); return w; });
    part(b, ball(0.05, 8), '#ffffff', 0, 0, 0, { scale: [1.9, 0.8, 0.8] });
    b.userData = { live: true, wings, r: rnd(7.5, 11), y: rnd(2, 3.6), a: rnd(0, TAU), v: rnd(0.12, 0.2) * (i % 2 ? 1 : -1) };
    return b;
  });
  // 雲
  const clouds = cloudPuffs(g, rnd, low ? 6 : 11, 10.5, 24, 3.2, 5.2);

  return {
    group: g,
    seas: [seaIn, seaOut],
    whale,
    update(t, dt) {
      seaIn.uniforms.uTime.value = seaOut.uniforms.uTime.value = t;
      train.forEach((car, k) => {
        const u = ((t / 55 - k * 0.0132) % 1 + 1) % 1;
        car.position.copy(rail.getPointAt(1 - u));
        const d = rail.getTangentAt(1 - u);
        car.rotation.y = Math.atan2(d.x, d.z);
      });
      beam.rotation.y = t * 0.9;
      blades.forEach((b, k) => { b.rotation.z = t * (1.5 + k * 0.12); });
      inBoats.forEach((b, k) => {
        const { x, z, a } = b.userData;
        b.position.set(x + Math.sin(t * 0.09 + a) * 0.35, TOP + 0.01 + Math.sin(t * 1.4 + k) * 0.015, z + Math.cos(t * 0.09 + a) * 0.35);
        b.rotation.set(Math.sin(t * 1.1 + k) * 0.06, a - t * 0.09, Math.sin(t * 1.3 + k) * 0.05);
      });
      outBoats.forEach((b, k) => {
        const { r, v, a } = b.userData;
        const ang = a + t * v;
        b.position.set(Math.cos(ang) * r * 1.08, -0.48 + Math.sin(t * 1.3 + k) * 0.03, Math.sin(ang) * r * 1.08);
        const s = Math.max(Math.abs(b.position.x), Math.abs(b.position.z));
        if (s < 8.6) b.position.multiply(new Vector3(8.6 / s, 1, 8.6 / s));
        b.rotation.set(Math.sin(t + k) * 0.07, -ang - Math.PI / 2 * Math.sign(v) , Math.sin(t * 1.2 + k) * 0.06);
      });
      cargo.position.x = ((t * 0.35 + 22) % 52) - 26;
      cargo.position.z = -13.6;
      cargo.position.y = -0.42 + Math.sin(t) * 0.02;
      const w = (t % 13) / 3.2; // 每 13 秒躍出水面一次
      whale.visible = w < 1;
      if (w < 1) {
        const n = Math.floor(t / 13);
        const side = n % 2 ? 1 : -1;
        whale.position.set(side * 9.4 + (w - 0.5) * 2.6, -1.1 + Math.sin(w * Math.PI) * 1.7, 9.4 + (n % 3) * 0.6);
        whale.rotation.z = (0.5 - w) * 2;
      }
      gulls.forEach((b) => {
        const d = b.userData;
        d.a += d.v * dt;
        b.position.set(Math.cos(d.a) * d.r, d.y + Math.sin(t + d.r) * 0.25, Math.sin(d.a) * d.r);
        b.rotation.y = -d.a - Math.PI / 2 * Math.sign(d.v);
        const f = Math.sin(t * 7 + d.r * 9) * 0.55 * (0.5 + 0.5 * Math.sin(t * 0.7 + d.r));
        d.wings[0].rotation.x = f; d.wings[1].rotation.x = -f;
      });
      clouds(t);
    },
  };
}

/** 一團一團的雲，繞著棋盤外圍慢慢飄 */
function cloudPuffs(parent, rnd, n, min, max, y0, y1, tint = '#ffffff') {
  const each = 7;
  const base = [];
  for (let i = 0; i < n; i++) {
    const [x, z] = outsideSpot(rnd, min, max);
    const s = rnd(0.7, 1.35);
    const y = rnd(y0, y1);
    for (let k = 0; k < each; k++) base.push([x, z, (k - 3) * 0.42 * s + rnd(-0.1, 0.1), y + rnd(0, 0.18) * s, rnd(-0.35, 0.35) * s, (0.62 - Math.abs(k - 3) * 0.11) * s, rnd(0.6, 1)]);
  }
  const m = instanced(parent, ball(1, 12), new MeshStandardMaterial({ color: tint, roughness: 1, emissive: tint, emissiveIntensity: 0.18 }), base.length, () => {}, false);
  m.castShadow = false;
  return (t) => {
    const span = max * 2.3;
    base.forEach(([x, z, dx, y, dz, r], i) => {
      let px = ((x + t * 0.16 + span / 2) % span + span) % span - span / 2;
      // 飄過棋盤上方的那段讓路到外側，不擋住遊戲
      const pz = Math.abs(z) < min ? Math.sign(z || 1) * (min + Math.abs(z) * 0.3) : z;
      px += dx;
      dummy.position.set(px, y, pz + dz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(r * 1.15, r * 0.72, r);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  };
}

/* ================= 夜市 ================= */

function windowTexture(rnd) {
  return canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = '#241f3d';
    g.fillRect(0, 0, w, h);
    for (let y = 8; y < h - 8; y += 22) for (let x = 8; x < w - 10; x += 20) {
      const on = rnd() > 0.42;
      g.fillStyle = on ? ['#ffd98a', '#ffc25e', '#ffe9b8', '#9fd8ff', '#ff9f7a'][Math.floor(rnd(0, 5))] : '#332d52';
      g.fillRect(x, y, 11, 13);
    }
  });
}
function lantern(g, x, y, z, s = 1, color = '#ff4a2e') {
  part(g, ball(0.09 * s, 12), color, x, y, z, { glow: 1.9, scale: [1, 1.15, 1] });
  for (const k of [-1, 1]) part(g, cyl(0.04 * s, 0.04 * s, 0.02 * s, 10), '#ffd34d', x, y + k * 0.1 * s, z, { glow: 1.2 });
  part(g, cyl(0.004 * s, 0.012 * s, 0.09 * s, 5), '#ffd34d', x, y - 0.155 * s, z, { glow: 1.2 });
}
function stall(g, x, z, a, color, rnd) {
  const s = new Group();
  s.position.set(x, 0, z);
  s.rotation.y = a;
  g.add(s);
  part(s, box(0.56, 0.18, 0.26), '#8a5430', 0, 0.09, 0);
  part(s, box(0.58, 0.02, 0.28), '#e8d2a8', 0, 0.19, 0);
  for (const px of [-0.27, 0.27]) for (const pz of [-0.13, 0.17]) part(s, cyl(0.01, 0.01, 0.5, 5), '#d0c0a0', px, 0.25, pz);
  for (let k = 0; k < 7; k++) part(s, box(0.09, 0.018, 0.42), k % 2 ? '#fff3dc' : color, -0.27 + k * 0.09, 0.52, 0.03, { rot: [0.22, 0, 0] });
  part(s, box(0.5, 0.08, 0.02), color, 0, 0.42, 0.18, { glow: 1.5 });
  for (let k = 0; k < 5; k++) part(s, ball(0.032, 7), ['#e0503a', '#f0a03c', '#6fbf5a', '#fff0c0'][Math.floor(rnd(0, 4))], -0.2 + k * 0.1, 0.22, 0.05);
  part(s, ball(0.035, 8), '#ffd27a', 0, 0.4, 0.06, { glow: 3 });
  return s;
}

function buildMarket({ low }) {
  const g = new Group();
  const rnd = seeded(77);
  const c = new Group();
  c.position.y = TOP;
  g.add(c);
  // 廟
  const temple = new Group();
  temple.position.set(0.25, 0, -1.35);
  c.add(temple);
  part(temple, box(3, 0.12, 1.9), '#a89a88', 0, 0.06, 0);
  part(temple, box(2.7, 0.1, 1.65), '#c0b29e', 0, 0.16, 0);
  for (let k = 0; k < 3; k++) part(temple, box(1, 0.05, 0.14), '#d6c9b4', 0, 0.03 + k * 0.05, 1.17 - k * 0.13);
  part(temple, box(2.2, 0.62, 1.1), '#8f2a20', 0, 0.52, -0.1);
  for (const x of [-0.72, 0, 0.72]) {
    part(temple, box(0.36, 0.46, 0.03), '#ffb84d', x, 0.46, 0.46, { glow: 1.5 });
    part(temple, box(0.02, 0.46, 0.04), '#6b1d15', x, 0.46, 0.475);
  }
  for (const x of [-1.12, -0.38, 0.38, 1.12]) {
    part(temple, cyl(0.065, 0.07, 0.66, 12), '#c8402c', x, 0.54, 0.66);
    part(temple, new TorusGeometry(0.075, 0.018, 6, 14), '#ffd34d', x, 0.42, 0.66, { rot: [1.4, 0, 0] });
    part(temple, new TorusGeometry(0.075, 0.018, 6, 14), '#ffd34d', x, 0.64, 0.66, { rot: [1.8, 0, 0] });
  }
  const roof = (w, d, y, rise) => {
    // 兩端翹起的燕尾脊
    const n = 16;
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n * 2 - 1;
      const lift = Math.abs(u) ** 3 * rise;
      for (const s of [-1, 1]) part(temple, box(w / n + 0.005, 0.05, d * 0.62), k % 2 ? '#e2762c' : '#d0641f', u * w / 2, y + lift, s * d * 0.27, { rot: [s * 0.5, 0, 0] });
      part(temple, box(w / n + 0.01, 0.07, 0.09), k % 3 ? '#2f8f7a' : '#ffd34d', u * w / 2, y + 0.16 * d + lift * 1.35, 0);
    }
    for (const s of [-1, 1]) part(temple, cone(0.045, 0.3, 5), '#ffd34d', s * w * 0.515, y + 0.16 * d + rise * 1.6, 0, { rot: [0, 0, -s * 0.75] });
    part(temple, ball(0.08, 12), '#ff8a3c', 0, y + 0.16 * d + 0.12, 0, { glow: 2.2 });
  };
  roof(2.9, 1.75, 0.95, 0.24);
  part(temple, box(1.25, 0.34, 0.7), '#a33226', 0, 1.33, -0.1);
  part(temple, box(0.7, 0.2, 0.03), '#ffd98a', 0, 1.33, 0.26, { glow: 1.5 });
  roof(1.75, 1.1, 1.55, 0.2);
  for (const x of [-0.95, -0.55, 0.55, 0.95]) lantern(temple, x, 0.76, 0.82, 0.9);
  // 香爐
  part(c, cyl(0.17, 0.12, 0.16, 12), '#c9973a', 0.25, 0.12, 0.35, { rough: 0.35 });
  part(c, cyl(0.15, 0.15, 0.01, 12), '#ff8a3c', 0.25, 0.205, 0.35, { glow: 1.8 });
  // 摩天輪
  const wheel = live(c, 2.95, 1.62, -2.55);
  for (const z of [-0.16, 0.16]) {
    part(wheel, new TorusGeometry(1.35, 0.03, 6, 48), z > 0 ? '#ff5a9b' : '#59c8ff', 0, 0, z, { glow: 1.7 });
    part(wheel, new TorusGeometry(0.8, 0.018, 6, 40), '#ffe08a', 0, 0, z, { glow: 1.5 });
    for (let k = 0; k < 8; k++) part(wheel, box(2.7, 0.025, 0.025), '#e8e0f5', 0, 0, z, { rot: [0, 0, k * Math.PI / 8] });
  }
  part(wheel, cyl(0.12, 0.12, 0.44, 16), '#ffd34d', 0, 0, 0, { rot: [Math.PI / 2, 0, 0] });
  for (let k = 0; k < 16; k++) part(wheel, ball(0.04, 8), '#fff0b0', Math.cos(k * TAU / 16) * 1.35, Math.sin(k * TAU / 16) * 1.35, 0.2, { glow: 3 });
  bake(wheel);
  const cabins = Array.from({ length: 8 }, (_, k) => {
    const cab = live(c);
    const col = ['#e0503a', '#f0a51e', '#2fa39a', '#8a5bd6'][k % 4];
    part(cab, new RoundedBoxGeometry(0.24, 0.2, 0.22, 2, 0.05), col, 0, -0.18, 0);
    part(cab, box(0.25, 0.08, 0.16), '#ffe2a0', 0, -0.15, 0, { glow: 1.6 });
    part(cab, cone(0.16, 0.08, 8), '#ffffff', 0, -0.05, 0);
    return bake(cab);
  });
  for (const s of [-1, 1]) for (const z of [-0.3, 0.3]) part(c, cyl(0.035, 0.045, 1.75, 8), '#6a5a8c', 2.95 + s * 0.42, 0.81, -2.55 + z, { rot: [0, 0, s * 0.5] });
  // 攤位
  const COLORS = ['#e0503a', '#2fa39a', '#f0a51e', '#e85a9b', '#3d8fe0', '#8a5bd6'];
  const spots = [];
  for (let k = 0; k < 6; k++) spots.push([-1.5 + k * 0.86, 2.55, Math.PI], [-1.5 + k * 0.86, 3.55, 0]);
  for (let k = 0; k < 5; k++) spots.push([2.35, -0.55 + k * 0.62, -Math.PI / 2], [3.55, -0.75 + k * 0.66, -Math.PI / 2]);
  for (let k = 0; k < 4; k++) spots.push([-3.5, -3.5 + k * 0.78, Math.PI / 2], [-2.35, -3.3 + k * 0.78, -Math.PI / 2]);
  spots.forEach(([x, z, a], i) => stall(c, x, z, a, COLORS[i % 6], rnd));
  // 串燈：從柱子拉到柱子，中間自然下垂
  const wire = (a, b, sag, n) => {
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      const p = new Vector3().lerpVectors(a, b, u);
      p.y -= Math.sin(u * Math.PI) * sag;
      if (k % 4 === 2) lantern(c, p.x, p.y - 0.1, p.z, 0.75, k % 8 === 2 ? '#ff4a2e' : '#ff9a2e');
      else part(c, ball(0.024, 6), ['#ffe08a', '#ff8a5a', '#8ae0ff', '#ffb0d8'][k % 4], p.x, p.y, p.z, { glow: 2.6 });
    }
    const curve = new CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map((u) => { const p = new Vector3().lerpVectors(a, b, u); p.y -= Math.sin(u * Math.PI) * sag; return p; }));
    part(c, new TubeGeometry(curve, 16, 0.007, 4), '#3a3158', 0, 0, 0, { shadow: false });
  };
  const V = (x, y, z) => new Vector3(x, y, z);
  const posts = [V(-1.95, 1.25, 3.05), V(3.55, 1.25, 3.05), V(1.95, 1.25, 0.9), V(-1.75, 1.25, 0.2), V(-3.95, 1.25, 0), V(-2.95, 1.25, -3.9), V(3.95, 1.25, 1.95)];
  posts.forEach((p) => part(c, cyl(0.022, 0.03, p.y, 8), '#4a3f6b', p.x, p.y / 2, p.z));
  wire(posts[0], posts[1], 0.3, 22);
  wire(posts[2], posts[3], 0.35, 16);
  wire(posts[3], posts[0], 0.3, 12);
  wire(posts[2], posts[1], 0.3, 12);
  wire(posts[4], posts[5], 0.3, 16);
  wire(posts[3], V(-0.75, 1.75, -1.3), 0.25, 8);
  wire(posts[2], V(1.25, 1.75, -1.3), 0.25, 8);
  bake(c);
  // 逛街的人
  const n = low ? 26 : 54;
  const PATHS = [[[-1.9, 3.05], [3.4, 3.05]], [[2.95, -0.9], [2.95, 2.4]], [[-2.95, -3.6], [-2.95, -0.6]], [[-1.4, 1.6], [1.9, 1.6]], [[-0.7, 0.4], [1.7, 0.9]]];
  const folks = Array.from({ length: n }, (_, i) => ({ p: PATHS[i % 5], u: rnd(), v: rnd(0.03, 0.07) * (i % 2 ? 1 : -1), off: rnd(-0.17, 0.17), s: rnd(0.8, 1.1) }));
  const bodies = instanced(c, new CapsuleGeometry(0.045, 0.09, 3, 8), white(), n, (i, o, col) => col.set(['#e0503a', '#3d8fe0', '#f0f0f0', '#f0a51e', '#2fa39a', '#e85a9b', '#4a4a6a'][i % 7]));
  const heads = instanced(c, ball(0.042, 8), white(), n, (i, o, col) => col.set('#f0c8a0'));
  // 暖光，不投影
  for (const [x, y, z, col, p] of [[0.6, 1.3, 1.7, '#ffb060', 9], [2.9, 1.4, 1, '#ff9a70', 7], [-2.9, 1.4, -2.2, '#ffb870', 7], [0.8, 1.5, 3.1, '#ffb060', 7]]) {
    const l = new PointLight(col, p, 5.5, 1.6);
    l.position.set(x, TOP + y, z);
    g.add(l);
  }

  /* ----- 外面的城市 ----- */
  const cell = 7.2;
  const roadTex = canvasTexture(512, 512, (q, w) => {
    q.fillStyle = '#2b2550';
    q.fillRect(0, 0, w, w);
    q.fillStyle = '#1f1b3b';
    q.fillRect(0, 0, w, 96); q.fillRect(0, 0, 96, w);
    q.strokeStyle = '#f2c96a';
    q.lineWidth = 4;
    q.setLineDash([26, 22]);
    q.beginPath(); q.moveTo(96, 48); q.lineTo(w, 48); q.moveTo(48, 96); q.lineTo(48, w); q.stroke();
    q.setLineDash([]);
    q.strokeStyle = '#51478a';
    q.lineWidth = 6;
    q.strokeRect(99, 99, w - 102, w - 102);
    for (const [x, y] of [[120, 120], [320, 118], [118, 330], [490, 300], [300, 490]]) {
      const r = q.createRadialGradient(x, y, 0, x, y, 90);
      r.addColorStop(0, 'rgba(255,190,100,.6)'); r.addColorStop(1, 'rgba(255,190,100,0)');
      q.fillStyle = r; q.fillRect(x - 90, y - 90, 180, 180);
    }
  });
  roadTex.wrapS = roadTex.wrapT = RepeatWrapping;
  roadTex.repeat.set(144 / cell, 144 / cell);
  const START = -72;
  const road = plane(g, 144, -0.52, new MeshStandardMaterial({ map: roadTex, roughness: 0.9, emissiveMap: roadTex, emissive: '#ffffff', emissiveIntensity: 0.35 }));
  road.receiveShadow = true;
  const lots = [];
  for (let gx = START; gx < 40; gx += cell) for (let gz = START; gz < 40; gz += cell) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
    const x = gx + 2.25 + a * 1.95;
    const z = -(gz + 2.25 + b * 1.95);
    const d = Math.max(Math.abs(x), Math.abs(z));
    if (d < 8.5 || Math.hypot(x, z) > 36 || rnd() < 0.1) continue;
    // 靠近鏡頭的南側蓋矮一點，不擋視線
    const tall = z > 6 ? 0.7 : 1 + Math.min(1.6, (d - 8) * 0.12);
    lots.push([x, z, rnd(1.2, 1.7), rnd(0.55, 1.7) * tall, rnd(1.2, 1.7)]);
  }
  const winTex = windowTexture(rnd);
  const walls = new MeshStandardMaterial({ map: winTex, emissiveMap: winTex, emissive: '#ffffff', emissiveIntensity: 0.85, roughness: 0.8 });
  const roofMat = mat('#3a3266');
  const homes = new InstancedMesh(box(1, 1, 1), [walls, walls, roofMat, roofMat, walls, walls], lots.length);
  homes.frustumCulled = false;
  const tint = new Color();
  lots.forEach(([x, z, w, h, d], i) => {
    dummy.position.set(x, -0.52 + h / 2, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(w, h, d); dummy.updateMatrix();
    homes.setMatrixAt(i, dummy.matrix);
    homes.setColorAt(i, tint.set(['#ffffff', '#ffd9c0', '#d9d0ff', '#ffe9c0'][i % 4]));
  });
  homes.castShadow = false;
  g.add(homes);
  const roofs = new Group();
  lots.forEach(([x, z, w, h, d], i) => {
    if (Math.hypot(x, z) > 20) return;
    const y = -0.52 + h;
    if (i % 3 === 0) part(roofs, cyl(0.14, 0.14, 0.24, 10), '#9a93c0', x + w * 0.2, y + 0.14, z - d * 0.2);
    if (i % 3 === 1) part(roofs, box(0.5, 0.2, 0.4), ['#5a4d8f', '#74508f'][i % 2], x - w * 0.15, y + 0.1, z);
    if (i % 5 === 0) part(roofs, box(0.08, 0.6, 0.3), ['#ff4f8b', '#4fd8ff', '#ffd34d', '#7dff9a'][i % 4], x + w / 2 + 0.06, y - 0.15, z + d * 0.3, { glow: 1.9 });
    if (i % 4 === 0) for (const s of [-1, 1]) { // 屋頂邊緣的霓虹燈管
      const c = ['#ff9a4d', '#ff5a9b', '#59c8ff'][Math.floor(i / 4) % 3];
      part(roofs, box(w, 0.04, 0.04), c, x, y + 0.02, z + s * d / 2, { glow: 1.6 });
      part(roofs, box(0.04, 0.04, d), c, x + s * w / 2, y + 0.02, z, { glow: 1.6 });
    }
  });
  bake(roofs);
  g.add(roofs);
  // 車流：繞著棋盤外的馬路跑
  const nCars = low ? 14 : 30;
  const cars = Array.from({ length: nCars }, (_, i) => ({ u: i / nCars, dir: i % 2 ? 1 : -1, v: rnd(0.012, 0.018) }));
  const carBody = instanced(g, new RoundedBoxGeometry(0.42, 0.16, 0.2, 2, 0.05), white(), nCars, (i, o, col) => col.set(['#ffd23e', '#ffffff', '#e0503a', '#3d8fe0', '#555577'][i % 5]));
  const carFront = instanced(g, box(0.03, 0.05, 0.17), mat('#fff2c8', { glow: 3.2 }), nCars, () => {}, false);
  const carBack = instanced(g, box(0.03, 0.05, 0.17), mat('#ff3020', { glow: 2.8 }), nCars, () => {}, false);
  // 天燈
  const nSky = low ? 14 : 30;
  const sky = Array.from({ length: nSky }, () => { const [x, z] = outsideSpot(rnd, 8, 17); return { x, z: z > 9 ? -z : z, y: rnd(0, 9), v: rnd(0.16, 0.34), s: rnd(0.75, 1.3) }; });
  const skyM = instanced(g, cyl(0.17, 0.12, 0.34, 6), mat('#ff9a3c', { glow: 1.7 }), nSky, () => {}, false);
  const steam = [];
  for (let k = 0; k < (low ? 5 : 10); k++) { const s = spots[(k * 3) % spots.length]; steam.push(halo(g, '#cbb8ff', 0.5, s[0], TOP, s[1], 0.1)); }

  return {
    group: g,
    update(t) {
      wheel.rotation.z = t * 0.12;
      cabins.forEach((cab, k) => {
        const a = t * 0.12 + k * TAU / 8;
        cab.position.set(2.95 + Math.cos(a) * 1.35, 1.62 + Math.sin(a) * 1.35, -2.55);
        cab.rotation.z = Math.sin(t * 1.3 + k) * 0.08;
      });
      folks.forEach((f, i) => {
        const u = Math.abs((((f.u + t * f.v) % 2) + 2) % 2 - 1);
        const [a, b] = f.p;
        const along = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
        const x = a[0] + (b[0] - a[0]) * u + (along ? 0 : f.off);
        const z = a[1] + (b[1] - a[1]) * u + (along ? f.off : 0);
        const hop = Math.abs(Math.sin(t * 5 + i)) * 0.018;
        dummy.rotation.set(0, 0, Math.sin(t * 5 + i) * 0.07);
        dummy.scale.setScalar(f.s);
        dummy.position.set(x, 0.1 * f.s + hop, z);
        dummy.updateMatrix(); bodies.setMatrixAt(i, dummy.matrix);
        dummy.position.y += 0.125 * f.s;
        dummy.updateMatrix(); heads.setMatrixAt(i, dummy.matrix);
      });
      bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
      cars.forEach((car, i) => {
        const r = car.dir > 0 ? 7.55 : 7.95;
        const u = (((car.u + t * car.v * car.dir) % 1) + 1) % 1 * 4;
        const side = Math.floor(u);
        const f = (u - side) * 2 - 1;
        const [x, z] = [[f, 1], [1, -f], [-f, -1], [-1, f]][side];
        const yaw = side * Math.PI / 2 + (car.dir > 0 ? 0 : Math.PI);
        dummy.scale.setScalar(1);
        dummy.rotation.set(0, yaw, 0);
        const put = (m, d) => { dummy.position.set(x * r + Math.cos(yaw) * d, -0.4, z * r - Math.sin(yaw) * d); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); };
        put(carBody, 0); put(carFront, 0.21); put(carBack, -0.21);
      });
      carBody.instanceMatrix.needsUpdate = carFront.instanceMatrix.needsUpdate = carBack.instanceMatrix.needsUpdate = true;
      sky.forEach((l, i) => {
        const y = (l.y + t * l.v) % 9;
        dummy.position.set(l.x + Math.sin(t * 0.3 + i) * 0.5, y, l.z);
        dummy.rotation.set(Math.sin(t + i) * 0.08, i, Math.cos(t * 0.8 + i) * 0.08);
        dummy.scale.setScalar(l.s * Math.min(1, y * 0.9, (9 - y) * 0.6));
        dummy.updateMatrix(); skyM.setMatrixAt(i, dummy.matrix);
      });
      skyM.instanceMatrix.needsUpdate = true;
      steam.forEach((s, k) => {
        const u = (t * 0.35 + k * 0.37) % 1;
        s.position.y = TOP + 0.4 + u * 0.8;
        s.scale.setScalar(0.3 + u * 0.7);
        s.material.opacity = Math.sin(u * Math.PI) * 0.13;
      });
    },
  };
}

/* ================= 環遊世界 ================= */

const CITIES = [[105.8, 21], [100.5, 13.7], [115.2, -8.4], [72.8, 19], [29, 41], [55.3, 25.2], [-8, 31.6], [18.4, -33.9], [31.2, 30], [-77, -12], [-109, -27], [-43.2, -22.9],
  [127, 37.6], [121.5, 25], [139.7, 35.7], [12.5, 41.9], [2.35, 48.9], [-0.1, 51.5], [-123, 49.3], [-122.4, 37.8], [-74, 40.7]];
const tracePoly = (g, poly, f) => { g.beginPath(); for (let i = 0; i < poly.length; i += 2) { const [x, y] = f(poly[i], poly[i + 1]); g.lineTo(x, y); } g.closePath(); };

function buildWorld({ low, map }) {
  const g = new Group();
  const rnd = seeded(11);
  // 地球儀
  const R = 1.42;
  const stand = new Group();
  stand.position.set(0.35, TOP, -0.35);
  g.add(stand);
  part(stand, cyl(0.95, 1.1, 0.12, 40), '#6b3f26', 0, 0.06, 0, { rough: 0.4 });
  part(stand, cyl(0.85, 0.92, 0.06, 40), '#d9a94a', 0, 0.14, 0, { rough: 0.3 });
  part(stand, cyl(0.1, 0.32, 0.36, 24), '#6b3f26', 0, 0.33, 0, { rough: 0.4 });
  const Y = 0.52 + R;
  const arm = new Group();
  arm.position.y = Y;
  arm.rotation.z = -0.41;
  stand.add(arm);
  part(arm, new TorusGeometry(R + 0.14, 0.045, 10, 64, Math.PI * 1.06), '#d9a94a', 0, 0, 0, { rough: 0.3, rot: [0, 0, Math.PI / 2 - 0.1] });
  for (const s of [-1, 1]) part(arm, ball(0.07, 12), '#d9a94a', 0, s * (R + 0.09), 0, { rough: 0.3 });
  bake(stand);
  const tilt = live(stand, 0, Y, 0);
  tilt.rotation.z = -0.41;
  const globe = live(tilt);
  const tex = canvasTexture(2048, 1024, (q, w, h) => {
    const sea = q.createLinearGradient(0, 0, 0, h);
    sea.addColorStop(0, '#7cc4e8'); sea.addColorStop(0.5, '#2b84c6'); sea.addColorStop(1, '#6db4dd');
    q.fillStyle = sea;
    q.fillRect(0, 0, w, h);
    const f = (lon, lat) => [(lon + 180) / 360 * w, (90 - lat) / 180 * h];
    q.lineJoin = 'round';
    for (const [lw, col] of [[34, 'rgba(255,255,255,.10)'], [20, 'rgba(255,255,255,.14)'], [9, 'rgba(255,255,255,.3)']]) { q.strokeStyle = col; q.lineWidth = lw; for (const p of LAND) { tracePoly(q, p, f); q.stroke(); } }
    const ground = q.createLinearGradient(0, 0, 0, h);
    [[0, '#ffffff'], [0.1, '#eef4f2'], [0.17, '#8fb58a'], [0.3, '#6fae5c'], [0.38, '#dcc37a'], [0.45, '#c9bd6a'], [0.52, '#4f9f4e'], [0.62, '#a9b85c'], [0.75, '#79ad60'], [0.85, '#f4f8f8'], [1, '#ffffff']].forEach(([s, c]) => ground.addColorStop(s, c));
    q.fillStyle = ground;
    for (const p of LAND) { tracePoly(q, p, f); q.fill(); }
    q.save();
    q.beginPath();
    for (const p of LAND) { for (let i = 0; i < p.length; i += 2) { const [x, y] = f(p[i], p[i + 1]); if (i) q.lineTo(x, y); else q.moveTo(x, y); } q.closePath(); }
    q.clip();
    for (let k = 0; k < 900; k++) { q.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.09)' : 'rgba(20,70,30,.13)'; q.beginPath(); q.arc(rnd(0, w), rnd(0, h), rnd(5, 26), 0, 7); q.fill(); }
    q.restore();
    q.strokeStyle = 'rgba(255,255,255,.16)';
    q.lineWidth = 2;
    for (let k = 0; k < 24; k++) { q.beginPath(); q.moveTo(k * w / 24, 0); q.lineTo(k * w / 24, h); q.stroke(); }
    for (let k = 1; k < 12; k++) { q.beginPath(); q.moveTo(0, k * h / 12); q.lineTo(w, k * h / 12); q.stroke(); }
  });
  const earth = new Mesh(new SphereGeometry(R, 64, 40), new MeshStandardMaterial({ map: tex, roughness: 0.45 }));
  earth.castShadow = true;
  globe.add(earth);
  const onGlobe = (lon, lat, r) => {
    const a = (lon + 180) * Math.PI / 180;
    const b = (90 - lat) * Math.PI / 180;
    return new Vector3(-Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)).multiplyScalar(r);
  };
  const colors = Object.values(map.groups).map((x) => x.color);
  const pins = live(globe);
  CITIES.forEach(([lon, lat], i) => {
    const pin = new Group();
    pin.position.copy(onGlobe(lon, lat, R));
    pin.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), pin.position.clone().normalize());
    part(pin, cyl(0.007, 0.007, 0.13, 5), '#ffffff', 0, 0.065, 0);
    part(pin, ball(0.04, 8), colors[Math.floor(i / 3)], 0, 0.15, 0, { glow: 1.15 });
    pins.add(pin);
  });
  bake(pins);
  const veil = canvasTexture(1024, 512, (q, w, h) => {
    q.clearRect(0, 0, w, h);
    for (let k = 0; k < 420; k++) {
      const x = rnd(0, w); const y = h * (0.5 + (rnd() - 0.5) * 0.8); const r = rnd(8, 38);
      const s = q.createRadialGradient(x, y, 0, x, y, r);
      s.addColorStop(0, 'rgba(255,255,255,.3)'); s.addColorStop(1, 'rgba(255,255,255,0)');
      q.fillStyle = s; q.save(); q.translate(x, y); q.scale(2.2, 0.7); q.translate(-x, -y); q.fillRect(x - r, y - r, r * 2, r * 2); q.restore();
    }
  });
  const sky = new Mesh(new SphereGeometry(R + 0.06, 48, 30), new MeshStandardMaterial({ map: veil, transparent: true, depthWrite: false, roughness: 1 }));
  sky.userData.live = true;
  tilt.add(sky);
  const airliner = () => {
    const p = new Group();
    p.userData.live = true;
    part(p, new CapsuleGeometry(0.05, 0.34, 4, 12), '#ffffff', 0, 0, 0, { rot: [0, 0, Math.PI / 2], rough: 0.35 });
    for (const s of [-1, 1]) {
      part(p, box(0.12, 0.014, 0.3), '#dfe9ee', -0.02, 0, s * 0.16, { rot: [0, s * 0.45, 0] });
      part(p, box(0.06, 0.012, 0.11), '#dfe9ee', -0.2, 0.02, s * 0.07, { rot: [0, s * 0.45, 0] });
      part(p, cyl(0.02, 0.02, 0.07, 8), '#8aa0ac', 0.03, -0.03, s * 0.14, { rot: [0, 0, Math.PI / 2] });
    }
    part(p, box(0.08, 0.12, 0.014), '#d5443a', -0.21, 0.07, 0, { rot: [0, 0, 0.4] });
    part(p, box(0.3, 0.02, 0.102), '#d5443a', 0, 0.0, 0);
    return bake(p);
  };
  const flights = [[0.5, 0.35, R + 0.42], [-0.32, -0.45, R + 0.62]].map(([a, v, r], i) => {
    const orbit = live(stand, 0, Y, 0);
    orbit.rotation.set(a, i * 1.4, i ? 0.7 : 0.15);
    const spin = live(orbit);
    const p = airliner();
    p.position.x = r;
    p.rotation.y = v > 0 ? Math.PI / 2 : -Math.PI / 2;
    spin.add(p);
    const trail = new Group();
    for (let k = 1; k < 34; k++) { const b = -Math.sign(v) * k * 0.055 - Math.sign(v) * 0.1; part(trail, ball(0.017 * (1 - k / 36), 5), '#ffffff', Math.cos(b) * r, 0, -Math.sin(b) * r, { glow: 1.1 }); }
    spin.add(bake(trail));
    return { spin, v };
  });
  // 世界名勝小模型
  const sights = new Group();
  sights.position.y = TOP;
  g.add(sights);
  const at = (x, z) => { const q = new Group(); q.position.set(x, 0, z); sights.add(q); return q; };
  let s = at(-3.3, -3.1); // 金字塔
  for (const [x, z, k] of [[0, 0, 0.62], [0.72, 0.42, 0.42], [-0.5, 0.55, 0.32]]) part(s, cone(k, k * 1.15, 4), '#e8c27a', x, k * 0.57, z, { flat: true, rot: [0, 0.78, 0] });
  s = at(3.2, 2.9); // 鳥居
  for (const x of [-0.3, 0.3]) part(s, cyl(0.045, 0.05, 0.8, 10), '#d5443a', x, 0.4, 0);
  part(s, box(0.95, 0.09, 0.11), '#d5443a', 0, 0.84, 0); part(s, box(1.05, 0.04, 0.14), '#2b2b2b', 0, 0.9, 0); part(s, box(0.74, 0.06, 0.06), '#d5443a', 0, 0.64, 0);
  s = at(-3.2, 3.2); // 風車
  part(s, cyl(0.16, 0.26, 0.7, 10), '#fbf4e6', 0, 0.35, 0); part(s, cone(0.2, 0.18, 10), '#8a4a32', 0, 0.79, 0);
  const mill = live(sights, -3.2, 0.68, 3.45);
  for (let k = 0; k < 4; k++) { const a = new Group(); a.rotation.z = k * Math.PI / 2; mill.add(a); part(a, box(0.1, 0.46, 0.015), '#ffffff', 0.04, 0.27, 0); part(a, box(0.02, 0.5, 0.03), '#8a6a4a', 0, 0.25, 0); }
  bake(mill);
  s = at(3.4, -3.3); // 自由女神般的燈塔雕像
  part(s, box(0.44, 0.34, 0.44), '#d9cdb4', 0, 0.17, 0); part(s, cone(0.18, 0.62, 12), '#6fb8a4', 0, 0.65, 0); part(s, ball(0.09, 12), '#6fb8a4', 0, 0.98, 0);
  for (let k = 0; k < 7; k++) part(s, cone(0.012, 0.1, 5), '#6fb8a4', Math.sin(k * 0.4 - 1.2) * 0.1, 1.06 + Math.cos(k * 0.4 - 1.2) * 0.03, 0, { rot: [0, 0, -(k * 0.4 - 1.2)] });
  part(s, cyl(0.025, 0.03, 0.36, 8), '#6fb8a4', 0.15, 1.02, 0, { rot: [0, 0, -0.25] }); part(s, ball(0.05, 10), '#ffcf5a', 0.2, 1.24, 0, { glow: 2.6 });
  bake(sights);

  /* ----- 雲海 ----- */
  const cloud = cloudMaterial({ ground: '#2f7fb8', ground2: '#4fa3c8', lightSide: '#fffaf2', shade: '#b9b4dd', fog: '#ffdcc2', board: EDGE_OUT, low });
  plane(g, 240, -3.2, cloud);
  const peaks = new Group();
  for (const [x, z, k] of [[-17, -15, 1.25], [-21, -11, 1], [19, -17, 1.4], [23, -12, 1.05], [-18, 9, 0.8], [18, 10, 0.8], [4, -24, 1.3]]) {
    part(peaks, cone(2.6 * k, 4.2 * k, 7), '#7d86b8', x, -4 + 1.2 * k, z, { flat: true, shadow: false, rot: [0, x, 0] });
    part(peaks, cone(1.2 * k, 1.95 * k, 7), '#ffffff', x, -4 + 2.36 * k, z, { flat: true, shadow: false, rot: [0, x, 0] });
  }
  g.add(bake(peaks));
  const puffs = cloudPuffs(g, rnd, low ? 9 : 20, 9.6, 23, -2.2, 0.6, '#fff4ea');
  const balloons = [['#e0503a', '#ffd34d', -9.8, -3.5, 1], ['#2f6fc0', '#ffffff', 10, -5.8, 1.25], ['#8a55d3', '#ffb0d8', 9.6, 4.6, 0.9], ['#1f9d63', '#ffe9a0', -10.2, 5.2, 1.1], ['#ef8a2c', '#ffffff', -4.5, -11.4, 1.3], ['#e85a9b', '#8ae0ff', 5.2, -12, 1]].map(([a, b, x, z, k], i) => {
    const q = live(g, x, 0, z);
    for (let n = 0; n < 12; n++) part(q, new SphereGeometry(0.72, 4, 14, n * TAU / 12, TAU / 12, 0, Math.PI * 0.8), n % 2 ? a : b, 0, 1.5, 0, { scale: [1, 1.12, 1] });
    part(q, cyl(0.42, 0.16, 0.34, 12), a, 0, 0.79, 0);
    part(q, box(0.24, 0.18, 0.24), '#9a6a3a', 0, 0.3, 0);
    part(q, ball(0.05, 8), '#ffb347', 0, 0.55, 0, { glow: 2.8 });
    for (const sx of [-0.1, 0.1]) for (const sz of [-0.1, 0.1]) part(q, cyl(0.006, 0.006, 0.3, 4), '#6b4a32', sx, 0.52, sz);
    bake(q);
    q.scale.setScalar(k * 1.15);
    q.userData = { live: true, x, z, i };
    return q;
  });
  const jet = airliner();
  jet.scale.setScalar(3.4);
  g.add(jet);

  return {
    group: g,
    update(t) {
      globe.rotation.y = t * 0.11;
      sky.rotation.y = t * 0.15;
      flights.forEach(({ spin, v }) => { spin.rotation.y = t * v; });
      mill.rotation.z = -t * 0.8;
      cloud.uniforms.uTime.value = t;
      puffs(t);
      balloons.forEach((b) => {
        const { x, z, i } = b.userData;
        b.position.set(x + Math.sin(t * 0.11 + i) * 0.7, -0.5 + Math.sin(t * 0.4 + i * 1.7) * 0.4, z + Math.cos(t * 0.09 + i * 2) * 0.6);
        b.rotation.y = t * 0.08 + i;
      });
      const u = (t * 0.9 + 10) % 70 - 35;
      jet.position.set(u, 1.2, -10.5 - u * 0.12);
      jet.rotation.y = 0.12;
    },
  };
}

/* ================= 星際 ================= */

const banded = (colors, seed) => canvasTexture(256, 128, (g, w, h) => {
  const rnd = seeded(seed);
  for (let y = 0; y < h; y++) {
    g.fillStyle = colors[Math.floor((y / h) * colors.length * 2.4 + Math.sin(y * 0.4) * 0.6 + colors.length) % colors.length];
    g.fillRect(0, y, w, 1);
  }
  for (let k = 0; k < 260; k++) { g.fillStyle = `rgba(255,255,255,${rnd(0.02, 0.12)})`; g.beginPath(); g.ellipse(rnd(0, w), rnd(0, h), rnd(6, 34), rnd(0.6, 2.2), 0, 0, 7); g.fill(); }
});
const cratered = (base, dark, seed) => canvasTexture(256, 128, (g, w, h) => {
  const rnd = seeded(seed);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 130; k++) { const r = rnd(2, 10); const x = rnd(0, w); const y = rnd(0, h); g.fillStyle = dark; g.globalAlpha = rnd(0.1, 0.4); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 0.25; g.fillStyle = '#fff'; g.beginPath(); g.arc(x - r * 0.2, y - r * 0.2, r * 0.75, 0, 7); g.fill(); }
  g.globalAlpha = 1;
});
function planet(parent, r, map, x, y, z) {
  const m = new Mesh(new SphereGeometry(r, 32, 20), new MeshStandardMaterial({ map, roughness: 0.8 }));
  m.position.set(x, y, z);
  m.userData.live = true;
  parent.add(m);
  return m;
}
function ringDisc(parent, a, b, color) {
  const tex = canvasTexture(128, 4, (g, w, h) => {
    const rnd = seeded(5);
    for (let x = 0; x < w; x++) { g.fillStyle = color; g.globalAlpha = 0.25 + rnd() * 0.7 * (Math.abs(x - w * 0.62) < 5 ? 0.05 : 1); g.fillRect(x, 0, 1, h); }
  });
  const geo = new RingGeometry(a, b, 72);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) geo.attributes.uv.setXY(i, (Math.hypot(p.getX(i), p.getY(i)) - a) / (b - a), 0.5);
  const m = new Mesh(geo, new MeshBasicMaterial({ map: tex, transparent: true, side: DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.userData.live = true;
  parent.add(m);
  return m;
}

function buildSpace({ low }) {
  const g = new Group();
  const rnd = seeded(21);
  const inner = nebulaMaterial({ base: '#070a22', a: '#3b2a8c', b: '#0f5f8f', scale: 2.4, low });
  plane(g, INNER - 0.05, TOP + 0.012, inner);
  const sys = new Group();
  sys.position.set(0, TOP + 0.95, -0.1);
  g.add(sys);
  const sunMat = sunMaterial();
  const sun = new Mesh(new SphereGeometry(0.72, 40, 26), sunMat);
  sys.add(sun);
  for (const [c, s, o] of [['#ff9a3c', 4.4, 0.7], ['#ffd98a', 2.4, 0.5]]) halo(sys, c, s, 0, 0, 0, o).material.depthTest = false; // 不要被棋盤面切掉一半
  const light = new PointLight('#ffd9a0', 26, 12, 1.4);
  sys.add(light);
  const defs = [
    [1.15, 0.09, cratered('#b9a48c', '#5c4a3a', 2), 0.5], [1.5, 0.13, banded(['#e8c98a', '#d9a860', '#f0dcae'], 3), 0.38],
    [1.92, 0.15, null, 0.3], [2.32, 0.115, cratered('#d5623a', '#7a2a18', 6), 0.24],
    [3.05, 0.34, banded(['#e8c9a0', '#c98a5a', '#f4e4cc', '#b06a44'], 7), 0.13], [3.62, 0.25, banded(['#ecd9a0', '#d9bf7a', '#f6ebc8'], 8), 0.1], [4.02, 0.17, banded(['#9fe4f0', '#7accdf', '#bdf2f8'], 9), 0.075],
  ];
  const orbitGeo = [];
  const earthTex = canvasTexture(512, 256, (q, w, h) => {
    q.fillStyle = '#2b84c6'; q.fillRect(0, 0, w, h);
    q.fillStyle = '#6fae5c';
    for (const p of LAND) { tracePoly(q, p, (lon, lat) => [(lon + 180) / 360 * w, (90 - lat) / 180 * h]); q.fill(); }
    q.fillStyle = '#fff'; q.fillRect(0, 0, w, 14); q.fillRect(0, h - 22, w, 22);
  });
  const planets = defs.map(([r, s, tex, v], i) => {
    const line = new Mesh(new TorusGeometry(r, 0.008, 4, 96), new MeshBasicMaterial({ color: '#7fa8ff', transparent: true, opacity: 0.4 }));
    line.rotation.x = Math.PI / 2;
    line.position.y = -0.35;
    sys.add(line);
    orbitGeo.push(line);
    const holder = live(sys);
    const m = planet(holder, s, tex ?? earthTex, r, -0.35, 0);
    m.castShadow = false;
    if (i === 5) { const k = live(holder, r, -0.35, 0); k.rotation.set(0.35, 0, 0.2); ringDisc(k, 0.33, 0.56, '#f0dfae'); }
    if (i === 2) { const moon = live(holder, r, -0.35, 0); part(moon, ball(0.04, 10), '#cfd6de', 0.26, 0, 0); m.userData.moon = moon; }
    return { holder, m, v, a: i * 2.1 };
  });
  const belt = instanced(sys, rock(0.045), white(), low ? 60 : 150, (i, o, c) => {
    const a = rnd(0, TAU); const r = rnd(2.5, 2.72);
    o.position.set(Math.cos(a) * r, -0.35 + rnd(-0.06, 0.06), Math.sin(a) * r);
    o.rotation.set(a, r * 5, 0);
    o.scale.setScalar(rnd(0.4, 1.2));
    c.set(['#a99a8a', '#8a7f78', '#c2b29c'][i % 3]);
  }, false);
  // 幽浮
  const ufo = live(g);
  part(ufo, ball(0.26, 20), '#c9d3df', 0, 0, 0, { scale: [1, 0.28, 1], rough: 0.3 });
  part(ufo, ball(0.13, 16), '#8ff0ff', 0, 0.06, 0, { glow: 1.3 });
  for (let k = 0; k < 8; k++) part(ufo, ball(0.022, 6), k % 2 ? '#ff6ad5' : '#7dff9a', Math.cos(k * 0.785) * 0.22, -0.01, Math.sin(k * 0.785) * 0.22, { glow: 2.6 });
  bake(ufo);
  halo(ufo, '#7de8ff', 0.9, 0, -0.1, 0, 0.35);

  /* ----- 外太空 ----- */
  const outer = nebulaMaterial({ base: '#04061a', a: '#5a2bb0', b: '#0b6fa8', scale: 0.62, low });
  plane(g, 260, -14, outer);
  const giants = new Group();
  g.add(giants);
  const giant = planet(giants, 4.4, banded(['#e8a06a', '#c96f4e', '#f4d0a0', '#9a4a52', '#e8b98a'], 31), -14.5, -6.5, -9.5);
  const g2 = live(giants, 15.5, -6, 4);
  const ringed = planet(g2, 2.6, banded(['#7fa8f0', '#5a7fd8', '#a9c8ff', '#6a5ad0'], 32), 0, 0, 0);
  g2.rotation.set(0.5, 0, -0.35);
  ringDisc(g2, 3.3, 5.4, '#c9b8ff');
  const ice = planet(giants, 1.5, cratered('#a9e4e0', '#4a8f9a', 33), 12, -4, -13);
  const lava = planet(giants, 1.15, cratered('#ff7a4a', '#5a1a18', 34), -12, -3.4, 8.5);
  halo(giants, '#ff9a6a', 13, -14.5, -8, -9.5, 0.16);
  halo(giants, '#8aa8ff', 9, 15.5, -7, 4, 0.18);
  const field = instanced(g, rock(0.32, 0), new MeshStandardMaterial({ roughness: 0.95, flatShading: true }), low ? 60 : 150, (i, o, c) => {
    const a = rnd(0, TAU); const r = rnd(10.2, 15.5);
    o.position.set(Math.cos(a) * r, rnd(-3.4, -0.6), Math.sin(a) * r);
    o.rotation.set(rnd(0, 6), rnd(0, 6), 0);
    const s = rnd(0.25, 1.5);
    o.scale.set(s, s * rnd(0.6, 1), s * rnd(0.7, 1));
    c.set(['#8a80a8', '#6f6890', '#a294b8', '#7f98b8'][i % 4]);
  }, false);
  // 太空船與流星
  const ships = [['#e0503a', 9.4, 0.16, 0.6], ['#2fd0c0', 11.2, -0.12, 1.3], ['#ffd34d', 10.2, 0.1, 0.2]].map(([c, r, v, y], i) => {
    const s = live(g);
    part(s, cone(0.12, 0.34, 10), c, 0.28, 0, 0, { rot: [0, 0, -Math.PI / 2] });
    part(s, cyl(0.12, 0.14, 0.42, 10), '#eef2f6', -0.1, 0, 0, { rot: [0, 0, -Math.PI / 2], rough: 0.35 });
    for (const k of [0, 1, 2]) part(s, box(0.2, 0.18, 0.02), c, -0.26, Math.cos(k * 2.09) * 0.17, Math.sin(k * 2.09) * 0.17, { rot: [k * 2.09, 0, 0] });
    part(s, ball(0.05, 8), '#8ff0ff', 0.05, 0.11, 0, { glow: 1.6 });
    part(s, cone(0.09, 0.5, 8), '#6fc8ff', -0.55, 0, 0, { rot: [0, 0, Math.PI / 2], glow: 2.8 });
    bake(s);
    halo(s, '#59a8ff', 1.1, -0.5, 0, 0, 0.6);
    s.scale.setScalar(1.35);
    s.userData = { live: true, r, v, y, a: i * 2.3 };
    return s;
  });
  const streaks = Array.from({ length: 3 }, (_, i) => {
    const m = new Mesh(new PlaneGeometry(3.4, 0.05), new MeshBasicMaterial({ color: '#cfe4ff', transparent: true, depthWrite: false, side: DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.userData.i = i;
    g.add(m);
    return m;
  });

  return {
    group: g,
    update(t) {
      inner.uniforms.uTime.value = outer.uniforms.uTime.value = sunMat.uniforms.uTime.value = t;
      sys.position.y = TOP + 0.95 + Math.sin(t * 0.6) * 0.03;
      planets.forEach((p) => { p.holder.rotation.y = p.a + t * p.v; p.m.rotation.y = t * 0.7; if (p.m.userData.moon) p.m.userData.moon.rotation.y = t * 1.4; });
      belt.rotation.y = t * 0.05;
      ufo.position.set(-2.9 + Math.sin(t * 0.35) * 0.5, TOP + 1.5 + Math.sin(t * 0.9) * 0.15, -2.7 + Math.cos(t * 0.3) * 0.5);
      ufo.rotation.set(Math.sin(t) * 0.12, t * 0.8, 0);
      giant.rotation.y = t * 0.02; ringed.rotation.y = t * 0.04; ice.rotation.y = t * 0.05; lava.rotation.y = -t * 0.05;
      field.rotation.y = t * 0.008;
      ships.forEach((s) => {
        const { r, v, y, a } = s.userData;
        const ang = a + t * v;
        s.position.set(Math.cos(ang) * r, y + Math.sin(t * 0.7 + a) * 0.4, Math.sin(ang) * r);
        s.rotation.y = -ang - Math.PI / 2 * Math.sign(v);
      });
      streaks.forEach((m, i) => {
        const u = ((t + i * 2.9) % 8) / 1.1;
        m.visible = u < 1;
        const n = Math.floor((t + i * 2.9) / 8);
        const side = (n + i) % 2 ? 1 : -1;
        m.position.set(side * 13 - u * 9 * side, -2, -14 + ((n * 7 + i * 5) % 9) + u * 7);
        m.rotation.z = side > 0 ? 0.66 : Math.PI - 0.66;
        m.material.opacity = Math.sin(u * Math.PI) * 0.9;
      });
    },
  };
}

/* ================= 外觀設定 ================= */

const miniCars = (g) => {
  for (let i = 0; i < 6; i++) {
    const x = -0.24 + (i % 3) * 0.24;
    const z = i < 3 ? -0.09 : 0.12;
    part(g, new RoundedBoxGeometry(0.19, 0.07, 0.11, 2, 0.025), ['#d43d2a', '#2b7de0', '#f0a51e', '#ffffff', '#1f9d63', '#8a55d3'][i], x, 0.05, z);
    part(g, box(0.1, 0.05, 0.09), '#dff0f5', x - 0.01, 0.1, z);
    part(g, box(0.01, 0.025, 0.09), '#ff4030', x - 0.097, 0.055, z, { glow: 2 });
  }
};
const crowd = (g) => {
  for (let i = 0; i < 13; i++) {
    const x = Math.cos(i * 2.4) * 0.075 * Math.sqrt(i); const z = Math.sin(i * 2.4) * 0.06 * Math.sqrt(i);
    part(g, new CapsuleGeometry(0.04, 0.08, 3, 8), ['#e0503a', '#3d8fe0', '#f0a51e', '#2fa39a', '#e85a9b', '#f4f4f4'][i % 6], x, 0.08, z);
    part(g, ball(0.038, 8), '#f0c8a0', x, 0.19, z);
  }
};
const ropes = (g) => {
  for (let i = 0; i < 4; i++) for (const z of [-0.12, 0.12]) { part(g, cyl(0.012, 0.012, 0.18, 8), '#d9a94a', -0.3 + i * 0.2, 0.09, z); part(g, cyl(0.04, 0.045, 0.015, 12), '#d9a94a', -0.3 + i * 0.2, 0.008, z); if (i < 3) part(g, box(0.2, 0.018, 0.012), '#d5443a', -0.2 + i * 0.2, 0.145, z); }
  for (let i = 0; i < 3; i++) { part(g, new RoundedBoxGeometry(0.1, 0.13, 0.06, 2, 0.02), ['#2f6fc0', '#ec9430', '#2f8f5b'][i], -0.22 + i * 0.2, 0.075, 0); part(g, cyl(0.004, 0.004, 0.08, 4), '#444444', -0.22 + i * 0.2, 0.18, 0); }
};
const blackHole = (g) => {
  part(g, ball(0.13, 20), '#000000', 0, 0.2, 0, { rough: 1 });
  for (let k = 0; k < 4; k++) part(g, new TorusGeometry(0.2 + k * 0.045, 0.014, 6, 40), ['#ffd9a0', '#ff9a4d', '#ff5a7a', '#8a5bff'][k], 0, 0.2, 0, { rot: [1.25, 0.2, 0], glow: 2.4 - k * 0.35 });
};

const star = (g, x, y, r, n, inner) => { g.beginPath(); for (let k = 0; k < n * 2; k++) { const a = k * Math.PI / n - Math.PI / 2; const q = k % 2 ? r * inner : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); };

export const LOOKS = {
  taiwan: {
    build: buildTaiwan, buildings: 'taiwan', dice: '#fffdf6',
    paper: ['#fbfdf6', '#e6f0e4'], corner: ['#e2f1e8', '#c4e0d3'], ray: 'rgba(255,255,255,.4)', ink: '#12383c', soft: '#4b7276', price: '#d43d2a', line: '#12383c', edge: 'rgba(18,56,60,.22)', trim: '#e8c56a',
    stamps: { start: '#d43d2a', jail: '#12383c', rest: '#b0652a', gojail: '#7a3f9d', chance: '#c8651b', fate: '#7a3f9d', tax: '#d43d2a', station: '#12383c', utility: '#1c6fa8' },
    prop: '#f3ead8', poolRim: '#8f9a95', pool: '#7fe0dc', jailProp: miniCars,
    rim: { // 台灣花磚
      trim: '#e3b54e', side: '#8e2f22', lamp: '#ffc46a', lampY: 0.52,
      pattern(g, n) {
        const c = n / 2;
        g.fillStyle = '#f7efdc'; g.fillRect(0, 0, n, n);
        g.fillStyle = '#1f7d6b';
        for (const [x, y] of [[0, 0], [n, 0], [0, n], [n, n]]) { g.beginPath(); g.arc(x, y, n * 0.33, 0, 7); g.fill(); }
        g.fillStyle = '#f3c64e';
        for (const [x, y] of [[0, 0], [n, 0], [0, n], [n, n]]) { g.beginPath(); g.arc(x, y, n * 0.2, 0, 7); g.fill(); }
        g.fillStyle = '#c93a2b';
        for (const [x, y] of [[0, 0], [n, 0], [0, n], [n, n]]) { g.beginPath(); g.arc(x, y, n * 0.1, 0, 7); g.fill(); }
        for (let k = 0; k < 8; k++) {
          g.save(); g.translate(c, c); g.rotate(k * Math.PI / 4);
          g.fillStyle = k % 2 ? '#2e8f7a' : '#c93a2b';
          g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(n * 0.15, -n * 0.12, n * 0.12, -n * 0.32, 0, -n * (k % 2 ? 0.3 : 0.4)); g.bezierCurveTo(-n * 0.12, -n * 0.32, -n * 0.15, -n * 0.12, 0, 0); g.fill();
          g.strokeStyle = '#fff7e4'; g.lineWidth = n * 0.014; g.stroke(); g.restore();
        }
        g.fillStyle = '#f3c64e'; g.beginPath(); g.arc(c, c, n * 0.085, 0, 7); g.fill();
        g.strokeStyle = 'rgba(90,60,30,.35)'; g.lineWidth = n * 0.02; g.strokeRect(0, 0, n, n);
      },
      corner(g) { // 石燈籠
        part(g, cyl(0.24, 0.28, 0.1, 6), '#cfc8b8', 0, 0.05, 0, { flat: true });
        part(g, cyl(0.09, 0.13, 0.22, 6), '#bdb5a3', 0, 0.2, 0, { flat: true });
        part(g, cyl(0.19, 0.15, 0.07, 6), '#cfc8b8', 0, 0.34, 0, { flat: true });
        part(g, cyl(0.12, 0.12, 0.18, 6), '#ffd98a', 0, 0.46, 0, { glow: 1.9 });
        for (let k = 0; k < 6; k++) part(g, box(0.025, 0.18, 0.025), '#bdb5a3', Math.sin(k * 1.047) * 0.13, 0.46, Math.cos(k * 1.047) * 0.13);
        part(g, cone(0.29, 0.17, 6), '#9d3527', 0, 0.63, 0, { flat: true });
        part(g, ball(0.045, 10), '#e3b54e', 0, 0.74, 0);
      },
    },
    env: { background: '#a9dfe6', fog: [38, 95], hemi: ['#f2fcff', '#5f9f8f', 1.75], sun: ['#fff0d2', 2.7, [-6, 13, 5]], exposure: 1.02, bloom: 0.28 },
  },

  market: {
    build: buildMarket, buildings: 'market', dice: '#fff6e0', textGlow: true,
    paper: ['#3a2f63', '#2b2350'], corner: ['#57336b', '#38245a'], ray: 'rgba(255,190,110,.08)', ink: '#fff1d6', soft: '#c3b2ea', price: '#ffc24a', line: '#150f2e', edge: 'rgba(255,205,130,.35)', trim: '#ffb347',
    stamps: { start: '#ff6b52', jail: '#8ad8ff', rest: '#7de8b0', gojail: '#d79aff', chance: '#ffa94d', fate: '#e08aff', tax: '#ff6b7a', station: '#ffd34d', utility: '#6fd0ff' },
    prop: '#d9b98a', poolRim: '#7a6aa8', pool: '#59d8ff', poolGlow: 1.3, jailProp: crowd,
    paintInner(g, s) {
      g.fillStyle = '#352a58'; g.fillRect(-s / 2, -s / 2, s, s);
      for (let y = -s / 2, r = 0; y < s / 2; y += 0.22, r++) for (let x = -s / 2 - (r % 2) * 0.2; x < s / 2; x += 0.4) { g.fillStyle = ['#3d3165', '#392d5f', '#423570', '#342957'][(r * 3 + Math.round(x * 7)) & 3]; g.fillRect(x + 0.01, y + 0.01, 0.38, 0.2); }
      g.fillStyle = '#5a4684';
      for (const [x, y, w, d] of [[-2, 2.8, 5.6, 0.5], [2.65, -1, 0.6, 4], [-3.2, -3.9, 0.55, 3.8], [-1.6, 1.3, 4.3, 0.6]]) { g.globalAlpha = 0.6; g.fillRect(x, y, w, d); g.globalAlpha = 1; }
      for (const [x, y, r] of [[0.8, 3.05, 1.7], [2.9, 0.9, 1.6], [-2.9, -2.2, 1.5], [0.3, 1, 1.9], [-2.9, 1, 1]]) { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,170,80,.42)'); q.addColorStop(1, 'rgba(255,170,80,0)'); g.fillStyle = q; g.fillRect(-s / 2, -s / 2, s, s); }
      g.strokeStyle = 'rgba(255,205,130,.5)'; g.lineWidth = 0.04; for (const r of [0.55, 0.75]) { g.beginPath(); g.arc(0.25, 0.35, r, 0, 7); g.stroke(); }
    },
    rim: { // 紅漆描金的回紋，外加一圈跑馬燈
      trim: '#f0b83c', side: '#5a1626', lamp: '#ff6a3c', lampY: 0.75, rough: 0.3, lit: 0.12, bulbs: ['#fff0b0', '#ff8a5a'],
      pattern(g, n) {
        const q = g.createLinearGradient(0, 0, n, n); q.addColorStop(0, '#b3202a'); q.addColorStop(1, '#8c1524');
        g.fillStyle = q; g.fillRect(0, 0, n, n);
        g.strokeStyle = '#ffcf5a'; g.lineWidth = n * 0.035; g.lineJoin = 'miter';
        const u = n / 12;
        const key = (sx, sy) => { g.beginPath(); [[0, 1], [5, 1], [5, 5], [2, 5], [2, 3], [3.6, 3]].forEach(([x, y]) => g.lineTo(n / 2 + sx * (6 - y) * u, n / 2 + sy * (6 - x) * u)); g.stroke(); };
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) key(sx, sy);
        g.fillStyle = '#ffcf5a'; star(g, n / 2, n / 2, n * 0.1, 4, 0.4); g.fill();
      },
      corner(g) { // 大紅燈籠
        part(g, cyl(0.22, 0.26, 0.1, 8), '#f0b83c', 0, 0.05, 0);
        part(g, cyl(0.04, 0.05, 1.05, 10), '#a3271c', 0, 0.55, 0);
        for (let k = 0; k < 2; k++) lantern(g, 0, 0.92 - k * 0.42, 0.16, 1.9);
        part(g, box(0.05, 0.04, 0.3), '#f0b83c', 0, 1.1, 0.08);
        part(g, cone(0.12, 0.12, 6), '#f0b83c', 0, 1.15, 0);
      },
    },
    env: { background: '#1a1438', fog: [20, 52], hemi: ['#a99aff', '#4a2f5a', 1.55], sun: ['#ffd9b8', 1.55, [-5, 12, 6]], exposure: 1.12, bloom: 0.55 },
  },

  world: {
    build: buildWorld, buildings: 'world', dice: '#fffdf6',
    paper: ['#fffdf8', '#e9eff8'], corner: ['#ffeeda', '#ffd9b8'], ray: 'rgba(255,255,255,.5)', ink: '#22315c', soft: '#61709c', price: '#c93f3a', line: '#22315c', edge: 'rgba(34,49,92,.22)', trim: '#d9a94a',
    stamps: { start: '#c93f3a', jail: '#22315c', rest: '#1f8f86', gojail: '#8a4aa0', chance: '#d0701f', fate: '#7a4ab0', tax: '#c93f3a', station: '#2f6fc0', utility: '#1f8f86' },
    prop: '#8a5a36', poolRim: '#f0dcae', pool: '#59d0e8', jailProp: ropes,
    paintInner(g, s) { // 羅盤與淡淡的航海圖
      const q = g.createRadialGradient(0, 0, 0.5, 0, 0, s * 0.72); q.addColorStop(0, '#5f9fd0'); q.addColorStop(1, '#2c5f9c');
      g.fillStyle = q; g.fillRect(-s / 2, -s / 2, s, s);
      g.save(); g.beginPath(); g.rect(-s / 2, -s / 2, s, s); g.clip();
      g.fillStyle = '#e9d9ae'; g.strokeStyle = '#8a6a3a'; g.lineWidth = 0.014; g.globalAlpha = 0.92;
      for (const p of LAND) { tracePoly(g, p, (lon, lat) => [lon / 360 * s * 1.02, -lat / 180 * s * 0.86 + 0.2]); g.fill(); g.stroke(); }
      g.globalAlpha = 0.22; g.strokeStyle = '#ffffff'; g.lineWidth = 0.012;
      for (let k = -12; k <= 12; k++) { g.beginPath(); g.moveTo(k * s / 24, -s); g.lineTo(k * s / 24, s); g.moveTo(-s, k * s / 24); g.lineTo(s, k * s / 24); g.stroke(); }
      g.globalAlpha = 0.5; g.strokeStyle = '#ffffff'; g.lineWidth = 0.025; g.setLineDash([0.1, 0.08]);
      for (const [a, b, c, d] of [[-3.6, -1.5, 0.2, -2.4], [0.1, -1.9, 3.2, -1.2], [3.3, -1.1, 3.8, 1.6], [-2, 1.9, 0.6, 1.9], [-3.3, -0.9, -2.1, 1.6]]) { g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo((a + c) / 2, Math.min(b, d) - 0.9, c, d); g.stroke(); }
      g.setLineDash([]); g.restore();
    },
    rim: { // 皮箱：木紋、羅盤星、車縫線
      trim: '#e0b252', side: '#4a2a1a', lamp: '#ffe0a0', lampY: 0.42, rough: 0.5,
      pattern(g, n) {
        g.fillStyle = '#7d4a2b'; g.fillRect(0, 0, n, n);
        for (let k = 0; k < 40; k++) { g.strokeStyle = k % 2 ? 'rgba(40,18,8,.16)' : 'rgba(255,205,150,.10)'; g.lineWidth = 2 + (k % 3); g.beginPath(); for (let x = 0; x <= n; x += 16) g.lineTo(x, k * n / 40 + Math.sin(x / n * TAU + k) * 3); g.stroke(); }
        g.fillStyle = '#2f5f8f'; g.beginPath(); g.arc(n / 2, n / 2, n * 0.36, 0, 7); g.fill();
        g.strokeStyle = '#e8c272'; g.lineWidth = n * 0.022; g.stroke();
        g.fillStyle = '#e8c272'; star(g, n / 2, n / 2, n * 0.33, 4, 0.26); g.fill();
        g.save(); g.translate(n / 2, n / 2); g.rotate(Math.PI / 4); g.fillStyle = '#fff2d0'; star(g, 0, 0, n * 0.21, 4, 0.3); g.fill(); g.restore();
        g.strokeStyle = '#f0dcae'; g.lineWidth = n * 0.014; g.setLineDash([n * 0.06, n * 0.065]); g.strokeRect(n * 0.05, n * 0.05, n * 0.9, n * 0.9); g.setLineDash([]);
      },
      corner(g) { // 黃銅地球儀
        part(g, cyl(0.24, 0.28, 0.08, 24), '#e0b252', 0, 0.04, 0, { rough: 0.3 });
        part(g, cyl(0.05, 0.1, 0.12, 16), '#e0b252', 0, 0.14, 0, { rough: 0.3 });
        part(g, ball(0.19, 20), '#3f8fd0', 0, 0.37, 0, { rough: 0.3 });
        for (let k = 0; k < 5; k++) part(g, ball(0.09, 10), '#7fbf62', Math.cos(k * 1.26) * 0.125, 0.37 + Math.sin(k * 2.2) * 0.07, Math.sin(k * 1.26) * 0.125);
        part(g, new TorusGeometry(0.235, 0.016, 8, 32), '#e0b252', 0, 0.37, 0, { rot: [0, 0.4, 0], rough: 0.3 });
      },
    },
    env: { background: '#ffdcc2', fog: [40, 110], hemi: ['#fff4ea', '#a89ad0', 1.75], sun: ['#ffe2bc', 2.7, [-7, 11, 5]], exposure: 1.02, bloom: 0.26 },
  },

  space: {
    build: buildSpace, buildings: 'space', dice: '#eef6ff', textGlow: true,
    paper: ['#172550', '#0e1838'], corner: ['#25306e', '#141d48'], ray: 'rgba(120,190,255,.07)', ink: '#eaf4ff', soft: '#8fb0e0', price: '#6fe8ff', line: '#040818', edge: 'rgba(110,200,255,.4)', trim: '#59c8ff',
    stamps: { start: '#ff8a5a', jail: '#c08aff', rest: '#7dffc8', gojail: '#ff7ab0', chance: '#ffc24a', fate: '#c08aff', tax: '#ff6b7a', station: '#6fe8ff', utility: '#ffe06a' },
    prop: '#aebdd6', poolRim: '#5a6a9a', pool: '#8affd8', poolGlow: 1.6, jailProp: blackHole,
    rim: { // 艦橋面板與光帶
      trim: '#9fb4d8', side: '#1a2348', lamp: '#59c8ff', lampY: 0.62, rough: 0.35, lit: 0.55, bulbs: ['#59e8ff', '#8a6aff'],
      pattern(g, n) {
        g.fillStyle = '#232e5c'; g.fillRect(0, 0, n, n);
        g.fillStyle = '#2c3970'; g.beginPath(); g.moveTo(n * 0.2, n * 0.06); g.lineTo(n * 0.94, n * 0.06); g.lineTo(n * 0.94, n * 0.8); g.lineTo(n * 0.8, n * 0.94); g.lineTo(n * 0.06, n * 0.94); g.lineTo(n * 0.06, n * 0.2); g.closePath(); g.fill();
        g.strokeStyle = '#0b1230'; g.lineWidth = n * 0.02; g.stroke();
        g.strokeStyle = '#4fdcff'; g.lineWidth = n * 0.026; g.beginPath(); for (let k = 0; k <= 6; k++) g.lineTo(n / 2 + Math.cos(k * Math.PI / 3) * n * 0.26, n / 2 + Math.sin(k * Math.PI / 3) * n * 0.26); g.stroke();
        g.fillStyle = '#9a7aff'; g.beginPath(); for (let k = 0; k < 6; k++) g.lineTo(n / 2 + Math.cos(k * Math.PI / 3) * n * 0.12, n / 2 + Math.sin(k * Math.PI / 3) * n * 0.12); g.fill();
        g.fillStyle = '#7f94c8'; for (const [x, y] of [[0.14, 0.86], [0.86, 0.14]]) { g.beginPath(); g.arc(n * x, n * y, n * 0.03, 0, 7); g.fill(); }
      },
      corner(g) { // 能量塔
        part(g, cyl(0.24, 0.3, 0.1, 6), '#9fb4d8', 0, 0.05, 0, { flat: true });
        part(g, cyl(0.1, 0.18, 0.3, 6), '#4a5a94', 0, 0.25, 0, { flat: true });
        for (let k = 0; k < 3; k++) part(g, box(0.03, 0.42, 0.07), '#9fb4d8', Math.sin(k * 2.09) * 0.17, 0.42, Math.cos(k * 2.09) * 0.17, { rot: [0, k * 2.09, 0] });
        part(g, rock(0.13, 0), '#6fe8ff', 0, 0.58, 0, { glow: 2.2, scale: [1, 1.5, 1] });
      },
    },
    env: { background: '#060820', fog: [60, 160], hemi: ['#a9c4ff', '#3a2f7a', 1.8], sun: ['#fff1e0', 1.9, [-6, 12, 5]], exposure: 1.08, bloom: 0.6 },
  },
};
