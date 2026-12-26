// 做模型的共用積木：幾何、材質、合併、光暈、亂數。

import {
  Mesh, Group, Sprite, SpriteMaterial, MeshStandardMaterial, MeshBasicMaterial, AdditiveBlending, Color, BufferAttribute, CanvasTexture, SRGBColorSpace,
  BoxGeometry, CylinderGeometry, SphereGeometry, ConeGeometry, IcosahedronGeometry, mergeGeometries,
} from '../../vendor/three.bundle.min.js';

export const box = (w, h, d) => new BoxGeometry(w, h, d);
export const cyl = (a, b, h, n = 20) => new CylinderGeometry(a, b, h, n);
export const cone = (r, h, n = 12) => new ConeGeometry(r, h, n);
export const ball = (r, n = 18) => new SphereGeometry(r, n, Math.ceil(n * 0.7));
export const rock = (r, d = 0) => new IcosahedronGeometry(r, d);

/** 固定種子的亂數，每次看到的場景都一樣 */
export function seeded(seed) {
  let v = seed;
  return (lo = 0, hi = 1) => {
    v = (v * 16807) % 2147483647;
    return lo + (v / 2147483647) * (hi - lo);
  };
}

const mats = new Map();
let boost = 1;
/** 沒有光暈後製時（省電畫質），發光零件要壓低亮度，顏色才不會泛白 */
export function setGlow(k) { boost = k; }
/** glow 大於 0 代表會發光（數值是亮度倍率），不受燈光影響 */
export function mat(color, { rough = 0.72, metal = 0, flat = false, glow = 0 } = {}) {
  const key = [color, rough, metal, flat, glow, glow ? boost : 1].join('|');
  if (!mats.has(key)) {
    const m = glow
      ? new MeshBasicMaterial({ color: new Color(color).multiplyScalar(1 + (glow - 1) * boost) })
      : new MeshStandardMaterial({ color, roughness: rough, metalness: metal, flatShading: flat });
    m.userData = { plain: !metal, glow, flat, shared: true };
    mats.set(key, m);
  }
  return mats.get(key);
}

export function part(group, geo, color, x = 0, y = 0, z = 0, opt = {}) {
  const m = new Mesh(geo, color.isMaterial ? color : mat(color, opt));
  m.position.set(x, y, z);
  if (opt.rot) m.rotation.set(...opt.rot);
  if (opt.scale) m.scale.set(...(Array.isArray(opt.scale) ? opt.scale : [opt.scale, opt.scale, opt.scale]));
  m.castShadow = opt.shadow !== false && !opt.glow;
  m.receiveShadow = !opt.glow;
  group.add(m);
  return m;
}

const solid = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
const lit = new MeshBasicMaterial({ vertexColors: true });
solid.userData.shared = lit.userData.shared = true;

/**
 * 把不會動的零件合併成少數幾個網格，減少繪製次數。
 * 顏色寫進頂點，所以同一組不同顏色也能一次畫完。標了 userData.live 的子物件保持獨立。
 */
export function bake(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const bins = new Map();
  const used = [];
  const visit = (o) => {
    if (o.userData.live) return;
    if (o.isMesh && !o.isInstancedMesh) {
      const { plain, glow, flat } = o.material.userData;
      if (plain) {
        let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
        g.morphAttributes = {};
        if (flat) g.computeVertexNormals();
        g = g.applyMatrix4(inv.clone().multiply(o.matrixWorld));
        const n = g.attributes.position.count;
        const c = o.material.color;
        const colors = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
        g.setAttribute('color', new BufferAttribute(colors, 3));
        const key = `${glow ? 'g' : 's'}${o.castShadow ? 1 : 0}`;
        if (!bins.has(key)) bins.set(key, []);
        bins.get(key).push(g);
        used.push(o);
      }
    }
    o.children.forEach(visit);
  };
  root.children.forEach(visit);
  used.forEach((o) => { if (o.children.length) { o.geometry = new BoxGeometry(0, 0, 0); } else o.removeFromParent(); });
  for (const [key, list] of bins) {
    const m = new Mesh(mergeGeometries(list), key[0] === 'g' ? lit : solid);
    m.castShadow = key[1] === '1';
    m.receiveShadow = key[0] === 's';
    root.add(m);
    list.forEach((g) => g.dispose());
  }
  return root;
}

/** 會動的群組：bake 時不會被合併 */
export function live(parent, x = 0, y = 0, z = 0) {
  const g = new Group();
  g.position.set(x, y, z);
  g.userData.live = true;
  parent.add(g);
  return g;
}

let glowMap;
function glowTexture() {
  if (glowMap) return glowMap;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  glowMap = new CanvasTexture(cv);
  glowMap.userData = { shared: true };
  return glowMap;
}

/** 光暈：永遠面向鏡頭的加亮圓點 */
export function halo(parent, color, size, x = 0, y = 0, z = 0, opacity = 0.8) {
  const s = new Sprite(new SpriteMaterial({ map: glowTexture(), color, blending: AdditiveBlending, transparent: true, depthWrite: false, opacity, fog: false }));
  s.scale.setScalar(size);
  s.position.set(x, y, z);
  s.userData.live = true;
  parent.add(s);
  return s;
}

export function canvasTexture(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    for (const m of [o.material].flat().filter(Boolean)) {
      if (m.userData?.shared) continue;
      for (const v of [m.map, m.emissiveMap, ...Object.values(m.uniforms ?? {}).map((u) => u.value)]) if (v?.isTexture && !v.userData?.shared) v.dispose();
      m.dispose();
    }
    o.dispose?.();
  });
}
