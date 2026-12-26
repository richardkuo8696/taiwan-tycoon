// 棋盤本體：格子位置、桌面貼圖、外框。配色由各張地圖的 look 決定。

import { Group, Mesh, InstancedMesh, MeshBasicMaterial, Object3D, Color, MeshStandardMaterial, ExtrudeGeometry, Shape, Path, RepeatWrapping } from '../../vendor/three.bundle.min.js';
import { part, box, cyl, cone, ball, bake, canvasTexture, mat, halo } from './parts.js';

export const BOARD = 12;
export const H = BOARD / 2;
export const CORNER = 1.7;
export const EDGE = (BOARD - CORNER * 2) / 8;
export const BAND = 0.46;
export const TOP = 0.16; // 棋盤表面高度
export const RIM = 0.6; // 外框寬度
export const INNER = BOARD - CORNER * 2; // 中央場景的邊長
const FONT = '"Huninn","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';

/** 每格的中心、寬深、以及指向棋盤內側的方向 */
export const RECTS = Array.from({ length: 36 }, (_, i) => {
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

const STAMP = { start: '起', fate: '命', chance: '機', jail: '困', rest: '休', gojail: '錯', tax: '稅', station: '站' };
const NOTE = { start: '經過領 2,000', jail: '只是路過', rest: '領走公庫', gojail: '送去受困', tax: '付 1,500', chance: '抽一張', fate: '抽一張' };

export const boardChars = (map) => [...new Set(map.tiles.map((t) => t.name + (t.town ?? '') + (t.mark ?? '')).join('') + Object.values(NOTE).join('') + Object.values(STAMP).join('') + '$0123456789,')].join('');

// 七種色帶花紋，讓分區不只靠顏色辨認
const BANDS = [
  (g, w, d) => { for (let x = -d; x < w + d; x += 0.13) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + d, d); g.stroke(); } },
  (g, w, d) => { for (let y = 0.06; y < d; y += 0.13) { g.beginPath(); for (let x = 0; x <= w + 0.05; x += 0.04) g.lineTo(x, y + Math.sin(x * 24) * 0.025); g.stroke(); } },
  (g, w, d) => { for (let y = 0.07, r = 0; y < d; y += 0.12, r++) for (let x = r % 2 ? 0.07 : 0.14; x < w; x += 0.14) { g.beginPath(); g.arc(x, y, 0.022, 0, 7); g.fill(); } },
  (g, w, d) => { for (let y = 0; y < d + 0.1; y += 0.11) for (let x = 0; x < w + 0.1; x += 0.15) { g.beginPath(); g.arc(x + (Math.round(y / 0.11) % 2 ? 0.075 : 0), y, 0.075, 0, Math.PI); g.stroke(); } },
  (g, w, d) => { for (let y = 0.02; y < d; y += 0.14) { g.beginPath(); for (let x = 0, k = 0; x <= w + 0.1; x += 0.075, k++) g.lineTo(x, y + (k % 2 ? 0.07 : 0)); g.stroke(); } },
  (g, w, d) => { for (let x = 0; x < w + 0.1; x += 0.14) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, d); g.stroke(); } for (let y = 0; y < d; y += 0.14) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } },
  (g, w, d) => { for (let y = 0.08; y < d; y += 0.16) for (let x = 0.08; x < w; x += 0.16) { g.beginPath(); for (let k = 0; k < 4; k++) { g.moveTo(x, y); g.lineTo(x + Math.cos(k * 1.571) * 0.05, y + Math.sin(k * 1.571) * 0.05); } g.stroke(); } },
];

export function boardTexture(map, look, px) {
  return canvasTexture(px, px, (g) => {
    const u = px / BOARD;
    g.scale(u, u);
    g.translate(H, H);
    g.fillStyle = look.line;
    g.fillRect(-H, -H, BOARD, BOARD);
    g.save();
    look.paintInner?.(g, INNER);
    g.restore();

    const text = (s, x, y, size, color) => {
      g.fillStyle = color;
      g.font = `400 100px ${FONT}`;
      g.save();
      g.translate(x, y);
      g.scale(size / 100, size / 100);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (look.textGlow) { g.shadowColor = color; g.shadowBlur = 0.035 * u; }
      g.fillText(s, 0, 0);
      g.restore();
    };
    const round = (x, y, w, d, r) => { g.beginPath(); g.roundRect(x, y, w, d, r); };
    // 像車站紀念章的圓印：外圈、齒紋、內圈
    const stamp = (ch, x, y, r, color) => {
      g.save();
      g.translate(x, y);
      if (look.textGlow) { g.shadowColor = color; g.shadowBlur = 0.09 * u; }
      g.fillStyle = color;
      g.globalAlpha = 0.12;
      g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
      g.globalAlpha = 1;
      g.strokeStyle = color;
      g.lineWidth = r * 0.08;
      g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke();
      g.lineWidth = r * 0.035;
      g.beginPath(); g.arc(0, 0, r * 0.78, 0, 7); g.stroke();
      for (let k = 0; k < 28; k++) {
        const a = k * Math.PI / 14;
        g.beginPath(); g.moveTo(Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84); g.lineTo(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92); g.stroke();
      }
      g.restore();
      text(ch, x, y + r * 0.04, r * 1.02, color);
    };

    map.tiles.forEach((t, i) => {
      const r = RECTS[i];
      const gap = 0.022;
      const x0 = r.x - r.w / 2 + gap;
      const z0 = r.z - r.d / 2 + gap;
      const w0 = r.w - gap * 2;
      const d0 = r.d - gap * 2;
      g.save();
      round(x0, z0, w0, d0, 0.07);
      g.clip();
      const paper = g.createLinearGradient(x0, z0, x0 + w0 * 0.4, z0 + d0);
      paper.addColorStop(0, r.corner ? look.corner[0] : look.paper[0]);
      paper.addColorStop(1, r.corner ? look.corner[1] : look.paper[1]);
      g.fillStyle = paper;
      g.fillRect(x0, z0, w0, d0);
      if (r.corner) { // 角落的放射光芒
        g.fillStyle = look.ray;
        for (let k = 0; k < 16; k++) {
          const a = k * Math.PI / 8;
          g.beginPath(); g.moveTo(r.x, r.z - 0.24); g.arc(r.x, r.z - 0.24, 2.4, a, a + Math.PI / 16); g.fill();
        }
      }
      let cx = r.x;
      const cz = r.corner ? r.z : r.z - r.in[1] * BAND / 2;
      let w = r.w;
      if (!r.corner && r.in[0]) { cx -= r.in[0] * BAND / 2; w -= BAND; }
      if (t.type === 'land') {
        const bw = r.in[0] ? BAND : r.w;
        const bd = r.in[1] ? BAND : r.d;
        const bx = r.x + (r.in[0] * (r.w - bw)) / 2 - bw / 2;
        const bz = r.z + (r.in[1] * (r.d - bd)) / 2 - bd / 2;
        g.save();
        g.beginPath(); g.rect(bx, bz, bw, bd); g.clip();
        g.fillStyle = map.groups[t.group].color;
        g.fillRect(bx, bz, bw, bd);
        g.translate(bx, bz);
        g.strokeStyle = g.fillStyle = 'rgba(255,255,255,.26)';
        g.lineWidth = 0.022;
        BANDS[Object.keys(map.groups).indexOf(t.group)](g, bw, bd);
        const shade = r.in[0] ? g.createLinearGradient(r.in[0] > 0 ? 0 : bw, 0, r.in[0] > 0 ? bw : 0, 0) : g.createLinearGradient(0, r.in[1] > 0 ? 0 : bd, 0, r.in[1] > 0 ? bd : 0);
        shade.addColorStop(0, 'rgba(0,0,0,.2)');
        shade.addColorStop(0.18, 'rgba(0,0,0,0)');
        shade.addColorStop(1, 'rgba(255,255,255,.14)');
        g.fillStyle = shade;
        g.fillRect(0, 0, bw, bd);
        g.restore();
        text(t.town, cx, cz - 0.32, 0.17, look.soft);
        text(t.name, cx, cz - 0.02, Math.min(0.27, (w - 0.14) / t.name.length), look.ink);
        text(`$${t.price.toLocaleString()}`, cx, cz + 0.31, 0.2, look.price);
      } else if (r.corner) {
        stamp(STAMP[t.type], cx, cz - 0.24, 0.44, look.stamps[t.type] ?? look.ink);
        text(t.name, cx, cz + 0.38, Math.min(0.27, 1.45 / t.name.length), look.ink);
        text(NOTE[t.type], cx, cz + 0.65, 0.17, look.soft);
      } else {
        const color = look.stamps[t.type];
        const note = t.price ? `$${t.price.toLocaleString()}` : NOTE[t.type];
        const nc = t.price ? look.price : look.soft;
        if (r.in[0]) {
          stamp(t.mark ?? STAMP[t.type], r.x + r.in[0] * 0.5, r.z, 0.29, color);
          const tx = r.x - r.in[0] * 0.3;
          text(t.name, tx, r.z - 0.12, Math.min(0.26, 0.98 / t.name.length), look.ink);
          text(note, tx, r.z + 0.2, 0.18, nc);
        } else {
          stamp(t.mark ?? STAMP[t.type], r.x, r.z - 0.38, 0.31, color);
          text(t.name, r.x, r.z + 0.24, Math.min(0.26, 0.96 / t.name.length), look.ink);
          text(note, r.x, r.z + 0.54, 0.18, nc);
        }
      }
      g.restore();
      g.strokeStyle = look.edge;
      g.lineWidth = 0.014;
      round(x0 + 0.045, z0 + 0.045, w0 - 0.09, d0 - 0.09, 0.045);
      g.stroke();
    });
    // 中央場景的框線
    g.strokeStyle = look.trim;
    g.lineWidth = 0.05;
    g.strokeRect(-INNER / 2, -INNER / 2, INNER, INNER);
  });
}

function ring(outer, inner, r) {
  const s = new Shape();
  const o = outer;
  s.moveTo(-o + r, -o); s.lineTo(o - r, -o); s.quadraticCurveTo(o, -o, o, -o + r); s.lineTo(o, o - r); s.quadraticCurveTo(o, o, o - r, o);
  s.lineTo(-o + r, o); s.quadraticCurveTo(-o, o, -o, o - r); s.lineTo(-o, -o + r); s.quadraticCurveTo(-o, -o, -o + r, -o);
  const hole = new Path();
  hole.moveTo(-inner, -inner); hole.lineTo(-inner, inner); hole.lineTo(inner, inner); hole.lineTo(inner, -inner); hole.lineTo(-inner, -inner);
  s.holes.push(hole);
  return s;
}

/**
 * 外框：花磚面、上下金屬收邊、側板、底座、四角裝飾。
 * look.rim = { pattern(g, size), trim, trimMetal, side, base, corner(g) }
 */
export function makeFrame(look) {
  const g = new Group();
  const { rim } = look;
  const tex = canvasTexture(256, 256, (c, n) => rim.pattern(c, n));
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(1 / RIM, 1 / RIM);
  tex.offset.set(H / RIM, H / RIM);
  const flat = (outer, inner, r, depth, y, material, bevel = 0) => {
    const geo = new ExtrudeGeometry(ring(outer, inner, r), { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 8 });
    geo.rotateX(-Math.PI / 2);
    const m = new Mesh(geo, material);
    m.position.y = y;
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };
  const top = new MeshStandardMaterial({ map: tex, roughness: rim.rough ?? 0.4, ...(rim.lit ? { emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: rim.lit } : {}) });
  const trim = mat(rim.trim, { rough: 0.3, metal: rim.trimMetal ?? 0.55 });
  flat(H + RIM, H, 0.24, 0.24, TOP - 0.24, top);
  flat(H + 0.05, H - 0.01, 0.01, 0.05, TOP - 0.02, trim, 0.012); // 內緣
  flat(H + RIM + 0.05, H + RIM - 0.03, 0.27, 0.26, TOP - 0.24, trim, 0.02); // 外緣
  flat(H + RIM + 0.14, H, 0.34, 0.2, TOP - 0.46, mat(rim.side, { rough: 0.5 }), 0.03);
  flat(H + RIM + 0.24, H, 0.4, 0.07, TOP - 0.58, trim, 0.02);
  const face = part(g, box(BOARD, 0.3, BOARD), rim.side, 0, TOP - 0.17, 0, { shadow: false });
  face.position.y -= 0.004;
  const corners = new Group();
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const c = new Group();
    c.position.set(sx * (H + RIM / 2), TOP, sz * (H + RIM / 2));
    c.rotation.y = Math.atan2(sx, sz);
    rim.corner(c);
    corners.add(c);
  }
  bake(corners);
  // bake 只處理一般零件，光暈要另外掛
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (rim.lamp) halo(corners, rim.lamp, 1.5, sx * (H + RIM / 2), TOP + (rim.lampY ?? 0.6), sz * (H + RIM / 2), 0.6);
  g.add(corners);
  if (rim.bulbs) chaseLights(g, rim.bulbs);
  return g;
}

/** 沿著外框內緣繞一圈的跑馬燈 */
function chaseLights(g, [a, b]) {
  const per = 34;
  const n = per * 4;
  const r = H + RIM - 0.06;
  const bulbs = new InstancedMesh(ball(0.038, 8), new MeshBasicMaterial(), n);
  const o = new Object3D();
  const [ca, cb, now] = [new Color(a), new Color(b), new Color()];
  for (let i = 0; i < n; i++) {
    const u = ((i % per) / per) * 2 - 1;
    const [x, z] = [[u, 1], [1, -u], [-u, -1], [-1, u]][Math.floor(i / per)];
    o.position.set(x * r, TOP + 0.045, z * r);
    o.updateMatrix();
    bulbs.setMatrixAt(i, o.matrix);
    bulbs.setColorAt(i, ca);
  }
  bulbs.frustumCulled = false;
  g.add(bulbs);
  let last = -1;
  g.userData.update = (t) => {
    const step = Math.floor(t * 9);
    if (step === last) return;
    last = step;
    for (let i = 0; i < n; i++) {
      const lit = (((i - step) % 8) + 8) % 8;
      bulbs.setColorAt(i, now.copy(i % 2 ? ca : cb).multiplyScalar(lit < 3 ? 2.4 - lit * 0.5 : 0.5));
    }
    bulbs.instanceColor.needsUpdate = true;
  };
}

/** 四個角落的立體擺設 */
export function cornerProps(map, look) {
  const g = new Group();
  const at = (i, dx, dz) => { const r = RECTS[i]; const c = new Group(); c.position.set(r.x + dx, TOP, r.z + dz); g.add(c); return c; };
  // 起點：拱門
  const s = at(0, 0.36, -0.7);
  s.rotation.y = 0;
  for (const x of [-0.3, 0.3]) part(s, cyl(0.03, 0.04, 0.42, 10), look.prop, x, 0.21, 0);
  part(s, box(0.72, 0.1, 0.07), look.stamps.start, 0, 0.44, 0);
  part(s, box(0.8, 0.03, 0.12), look.prop, 0, 0.505, 0);
  part(s, cone(0.05, 0.12, 5), '#ffd34d', 0, 0.58, 0, { glow: 1.4 });
  // 休息：水池和陽傘
  const p = at(18, -0.55, -0.5);
  part(p, cyl(0.24, 0.27, 0.07, 18), look.poolRim, 0, 0.035, 0);
  part(p, cyl(0.2, 0.2, 0.01, 18), look.pool, 0, 0.072, 0, { glow: look.poolGlow ?? 0.9 });
  for (let k = 0; k < 7; k++) part(p, ball(0.05, 7), look.poolRim, Math.cos(k * 0.9) * 0.27, 0.04, Math.sin(k * 0.9) * 0.27, { flat: true });
  part(p, cyl(0.01, 0.01, 0.42, 6), look.prop, -0.33, 0.21, 0.1);
  part(p, cone(0.2, 0.09, 8), look.stamps.rest, -0.33, 0.43, 0.1, { flat: true });
  // 走錯路：路標
  const q = at(27, -0.66, -0.6);
  part(q, cyl(0.02, 0.025, 0.5, 8), look.prop, 0, 0.25, 0);
  for (const [y, a, c] of [[0.44, 0.5, look.stamps.start], [0.34, -0.7, look.stamps.utility], [0.24, 2.4, look.stamps.chance]]) part(q, box(0.28, 0.07, 0.02), c, Math.cos(a) * 0.1, y, -Math.sin(a) * 0.1, { rot: [0, a, 0] });
  // 受困：被圍住的一區
  look.jailProp(at(9, 0.45, -0.52));
  return bake(g);
}
