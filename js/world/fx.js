// 特效：彩帶、火花、煙塵、飛行的金幣、衝擊波、飄字、煙火。
// 粒子放在三個固定大小的 InstancedMesh 裡重複使用，不會越玩越慢。

import {
  Group, InstancedMesh, Mesh, Object3D, Color, Vector3, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, PlaneGeometry, CylinderGeometry, IcosahedronGeometry,
  Sprite, SpriteMaterial, AdditiveBlending, DoubleSide,
} from '../../vendor/three.bundle.min.js';
import { canvasTexture } from './parts.js';
import { beamMaterial } from './shaders.js';

const dummy = new Object3D();
const rand = (a, b) => a + Math.random() * (b - a);
const FONT = '"Huninn","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';

class Pool {
  constructor(parent, geo, material, max, shadow = false) {
    this.mesh = new InstancedMesh(geo, material, max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.items = Array(max).fill(null);
    this.next = 0;
    this.alive = 0;
    const c = new Color('#ffffff');
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (let i = 0; i < max; i++) { this.mesh.setMatrixAt(i, dummy.matrix); this.mesh.setColorAt(i, c); }
    parent.add(this.mesh);
  }

  add(p) {
    const i = this.next;
    this.next = (i + 1) % this.items.length;
    this.items[i] = { t: 0, wait: 0, life: 1, size: 1, spin: 0, g: 0, drag: 0, rx: rand(0, 6), ry: rand(0, 6), ...p };
    this.mesh.setColorAt(i, p.color);
    this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    let any = false;
    this.items.forEach((p, i) => {
      if (!p) return;
      any = true;
      if (p.wait > 0) { p.wait -= dt; return; }
      p.t += dt;
      const u = p.t / p.life;
      if (u >= 1) {
        this.items[i] = null;
        dummy.scale.setScalar(0);
        p.done?.();
      } else {
        if (p.from) { // 沿拋物線飛
          dummy.position.lerpVectors(p.from, p.to, u * u * (3 - 2 * u));
          dummy.position.y += Math.sin(u * Math.PI) * p.high;
        } else {
          const k = Math.exp(-p.drag * dt);
          p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.g * dt;
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          if (p.floor !== undefined && p.y < p.floor) { p.y = p.floor; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
          dummy.position.set(p.x, p.y, p.z);
        }
        p.rx += p.spin * dt; p.ry += p.spin * 0.7 * dt;
        dummy.rotation.set(p.rx, p.ry, 0);
        dummy.scale.setScalar(p.size * (p.grow ? Math.sin(Math.min(1, u * 1.15 + 0.12) * Math.PI) : Math.min(1, u * 12) * Math.min(1, (1 - u) * 3.5)));
      }
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    });
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.visible = any;
  }
}

export class Fx {
  constructor(scene, tween) {
    this.tween = tween;
    this.onBoom = null;
    this.group = new Group();
    scene.add(this.group);
    this.bits = new Pool(this.group, new PlaneGeometry(0.1, 0.14), new MeshBasicMaterial({ side: DoubleSide }), 420);
    this.sparks = new Pool(this.group, new IcosahedronGeometry(0.035, 0), new MeshBasicMaterial(), 420);
    this.puffs = new Pool(this.group, new IcosahedronGeometry(0.16, 2), new MeshStandardMaterial({ roughness: 1, transparent: true, opacity: 0.82, depthWrite: false }), 140);
    this.coins = new Pool(this.group, new CylinderGeometry(0.12, 0.12, 0.03, 18), new MeshStandardMaterial({ color: '#ffcf3f', emissive: '#ff9d00', emissiveIntensity: 0.35, metalness: 0.45, roughness: 0.3 }), 80, true);
    this.disc = new RingGeometry(0.8, 1, 56);
    this.square = new PlaneGeometry(1, 1);
    this.white = new Color('#ffffff');
  }

  update(dt) { for (const p of [this.bits, this.sparks, this.puffs, this.coins]) p.update(dt); }

  /** 煙塵 */
  puff(at, { n = 8, color = '#fff6e6', spread = 0.9, up = 0.5, size = 0.7, life = 0.6 } = {}) {
    const c = new Color(color);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rand(-0.3, 0.3);
      const v = spread * rand(0.6, 1.2);
      this.puffs.add({ x: at.x + Math.cos(a) * 0.12, y: at.y + 0.06, z: at.z + Math.sin(a) * 0.12, vx: Math.cos(a) * v, vy: up * rand(0.4, 1.2), vz: Math.sin(a) * v, drag: 2.6, life: life * rand(0.8, 1.3), size: size * rand(0.6, 1.2), grow: true, color: c });
    }
  }

  /** 發亮的火花 */
  spark(at, color, n = 16, speed = 2.2, glow = 2.4) {
    const c = new Color(color).multiplyScalar(glow);
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.283);
      const b = rand(0.1, 1.4);
      const v = speed * rand(0.5, 1.1);
      this.sparks.add({ x: at.x, y: at.y + 0.1, z: at.z, vx: Math.cos(a) * Math.cos(b) * v, vy: Math.sin(b) * v * 1.3, vz: Math.sin(a) * Math.cos(b) * v, g: 4.5, drag: 0.7, life: rand(0.45, 0.95), size: rand(0.7, 1.6), spin: 6, color: c });
    }
  }

  confetti(at, colors, n = 40, speed = 4) {
    const list = colors.map((x) => new Color(x));
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.283);
      const v = speed * rand(0.15, 0.6);
      this.bits.add({ x: at.x, y: at.y + 0.2, z: at.z, vx: Math.cos(a) * v, vy: speed * rand(0.7, 1.25), vz: Math.sin(a) * v, g: 5, drag: 1.3, life: rand(1.3, 2.3), size: rand(0.8, 1.5), spin: rand(5, 13), floor: 0.2, color: list[i % list.length] });
    }
  }

  /** 金幣一枚接一枚飛過去 */
  coinsTo(from, to, n = 8, done) {
    for (let i = 0; i < n; i++) {
      const jitter = () => new Vector3(rand(-0.16, 0.16), 0, rand(-0.16, 0.16));
      const b = to.clone().add(jitter());
      this.coins.add({ from: from.clone().add(jitter()), to: b, high: 1.1 + from.distanceTo(to) * 0.16 + rand(0, 0.4), wait: i * 0.055, life: 0.72, size: 1.15, spin: 11, color: this.white, done: () => { this.spark(b, '#ffd34d', 3, 1.2); if (i === 0) done?.(); } });
    }
  }

  /** 地上擴散的光圈 */
  ring(at, color, size = 1.4, ms = 700, glow = 1.6) {
    const m = new Mesh(this.disc, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(glow), transparent: true, depthWrite: false, side: DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(at.x, at.y + 0.03, at.z);
    this.group.add(m);
    return this.tween(ms, (t) => {
      const e = 1 - (1 - t) ** 3;
      m.scale.setScalar(0.1 + e * size);
      m.material.opacity = (1 - t) ** 1.4;
    }).then(() => this.drop(m));
  }

  /** 整格亮一下 */
  flash(rect, y, color, ms = 520, strength = 0.75) {
    const m = new Mesh(this.square, new MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: AdditiveBlending }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(rect.x, y + 0.016, rect.z);
    m.scale.set(rect.w - 0.06, rect.d - 0.06, 1);
    this.group.add(m);
    return this.tween(ms, (t) => { m.material.opacity = (1 - t) * strength; }).then(() => this.drop(m));
  }

  /** 從地面往上的光柱 */
  pillar(at, color, { r = 0.42, h = 2.6, ms = 1100, alpha = 0.9 } = {}) {
    const m = new Mesh(new CylinderGeometry(r, r, h, 32, 1, true), beamMaterial(new Color(color).multiplyScalar(1.5)));
    m.position.set(at.x, at.y + h / 2, at.z);
    this.group.add(m);
    return this.tween(ms, (t) => {
      m.scale.set(1 + t * 0.35, Math.min(1, t * 5), 1 + t * 0.35);
      m.material.uniforms.uAlpha.value = alpha * (1 - t) ** 0.8;
    }).then(() => { m.geometry.dispose(); this.drop(m); });
  }

  /** 飄起來的金額 */
  text(at, str, color, size = 0.95, ms = 1600) {
    const map = canvasTexture(384, 112, (g, w, h) => {
      g.font = `700 74px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = 11;
      g.strokeStyle = '#ffffff';
      g.strokeText(str, w / 2, h / 2);
      g.fillStyle = color;
      g.fillText(str, w / 2, h / 2);
    });
    const s = new Sprite(new SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    s.renderOrder = 20;
    this.group.add(s);
    return this.tween(ms, (t) => {
      const pop = t < 0.14 ? 0.5 + (t / 0.14) * 0.65 : t < 0.24 ? 1.15 - (t - 0.14) * 1.5 : 1;
      s.scale.set(size * 3.43 * pop, size * pop, 1);
      s.position.set(at.x, at.y + 1.15 + (1 - (1 - t) ** 2) * 0.75, at.z);
      s.material.opacity = Math.min(1, (1 - t) * 3.5);
    }).then(() => { map.dispose(); this.drop(s); });
  }

  /** 升空、炸開、慢慢落下 */
  firework(at, color, high = 4.2) {
    const top = new Vector3(at.x + rand(-0.6, 0.6), at.y + high * rand(0.85, 1.15), at.z + rand(-0.6, 0.6));
    const c = new Color(color).multiplyScalar(2.6);
    this.sparks.add({ from: at.clone(), to: top, high: 0, life: 0.5, size: 2.2, color: c, done: () => {
      this.onBoom?.();
      const n = 46;
      const v = rand(2.6, 3.6);
      const pale = new Color(color).lerp(this.white, 0.55).multiplyScalar(2.6);
      for (let i = 0; i < n; i++) { // 球面上平均分布
        const y = 1 - (2 * (i + 0.5)) / n;
        const r = Math.sqrt(1 - y * y);
        const a = i * 2.39996;
        this.sparks.add({ x: top.x, y: top.y, z: top.z, vx: Math.cos(a) * r * v, vy: y * v, vz: Math.sin(a) * r * v, g: 1.5, drag: 1.5, life: rand(0.9, 1.5), size: rand(1.2, 2), spin: 4, color: i % 3 ? c : pale });
      }
    } });
  }

  drop(m) {
    m.removeFromParent();
    m.material.dispose();
  }
}
