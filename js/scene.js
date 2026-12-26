// 3D 棋盤。只負責畫面：sync(state) 把棋盤擺成指定狀態，play(event) 播放單一事件的動畫。
// 各地圖的外觀在 world/themes.js，特效在 world/fx.js。

import {
  Scene, PerspectiveCamera, WebGLRenderer, WebGLRenderTarget, HalfFloatType, Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, Color, Vector3, Vector2,
  Quaternion, Euler, CylinderGeometry, PlaneGeometry, TorusGeometry, Fog, HemisphereLight, DirectionalLight, PCFShadowMap, NeutralToneMapping,
  Raycaster, Plane, MathUtils, OrbitControls, RoundedBoxGeometry, EffectComposer, RenderPass, UnrealBloomPass, OutputPass,
} from '../vendor/three.bundle.min.js';
import { MAPS, DEFAULT_MAP, boardOf, JAIL_POS, TOKENS, COLORS } from './data.js';
import { eventMs, STEP_MS } from './timing.js';
import { part, box, ball, bake, canvasTexture, disposeTree, setGlow } from './world/parts.js';
import { RECTS, BAND, BOARD, TOP, boardTexture, boardChars, makeFrame, cornerProps } from './world/board.js';
import { TOKEN_MODELS, makeToken, makeBuilding, makeBarrier } from './world/tokens.js';
import { beamMaterial } from './world/shaders.js';
import { LOOKS } from './world/themes.js';
import { Fx } from './world/fx.js';

/* ---------- 骰子 ---------- */

const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, 1], [-1, 1], [1, -1]], 5: [[-1, -1], [1, 1], [-1, 1], [1, -1], [0, 0]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] };
function dieMaterials() {
  // 面的順序：+x -x +y -y +z -z
  return [3, 4, 1, 6, 2, 5].map((n) => new MeshStandardMaterial({
    roughness: 0.25,
    map: canvasTexture(128, 128, (g) => {
      g.fillStyle = '#fffdf6';
      g.fillRect(0, 0, 128, 128);
      for (const [x, y] of PIPS[n]) {
        const r = n === 1 ? 22 : 12;
        const [px, py] = [64 + x * 28, 64 + y * 28];
        const q = g.createRadialGradient(px, py - r * 0.4, 0, px, py, r);
        const [a, b] = n === 1 || n === 4 ? ['#b32514', '#e2493b'] : ['#0b1719', '#2c4044']; // 台灣的骰子一點和四點是紅色
        q.addColorStop(0, a);
        q.addColorStop(1, b);
        g.fillStyle = q;
        g.beginPath();
        g.arc(px, py, r, 0, 7);
        g.fill();
      }
    }),
  }));
}
const FACE_UP = { 1: [0, 0, 0], 6: [Math.PI, 0, 0], 3: [0, 0, Math.PI / 2], 4: [0, 0, -Math.PI / 2], 2: [-Math.PI / 2, 0, 0], 5: [Math.PI / 2, 0, 0] };
const DIE = 0.68;

/* ---------- 主體 ---------- */

const UP = new Vector3(0, 1, 0);
const VIEW = new Vector3(0, 14.2, 12.8).normalize(); // 預設的俯視角度
const CONFETTI = ['#ff5a4a', '#ffd23e', '#3dc98a', '#4aa8ff', '#c07aff', '#ffffff'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** 首頁和大廳棋盤上的擺設 */
function demoState(map) {
  const lands = map.tiles.flatMap((t, i) => (t.type === 'land' ? [i] : []));
  const put = [[0, 5, 1], [2, 0, 2], [3, 0, 3], [5, 1, 0], [6, 1, 5], [8, 2, 4], [9, 2, 1], [11, 2, 3], [13, 3, 2], [14, 3, 5], [16, 4, 3], [18, 5, 4], [19, 5, 4], [20, 5, 5]];
  return {
    settings: { map: map.id },
    players: Object.keys(TOKENS).map((token, i) => ({ id: `demo${i}`, token, color: COLORS[i], pos: [7, 10, 13, 17, 21, 4, 25, 29, 32, 35][i], out: false })),
    tiles: Object.fromEntries(put.map(([n, p, level]) => [lands[n], { owner: `demo${p}`, level, mort: false }])),
    blocks: [],
  };
}

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
const outBack = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const money = (n) => Math.abs(n).toLocaleString('en-US');

export class BoardScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.phone = Math.min(innerWidth, innerHeight) < 600;
    let saved = null;
    try { saved = localStorage.getItem('tycoon.quality'); } catch { /* 用預設 */ }
    this.auto = !saved;
    this.quality = saved ?? (this.phone ? 'low' : 'high');
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = NeutralToneMapping;
    this.scene = new Scene();
    this.scene.background = new Color();
    this.camera = new PerspectiveCamera(34, 1, 0.5, 240);
    this.camera.position.copy(VIEW).multiplyScalar(24);

    this.hemi = new HemisphereLight();
    this.sun = new DirectionalLight();
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 34 });
    this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.hemi, this.sun);

    this.boardMat = new MeshStandardMaterial({ roughness: 0.75 });
    const face = new Mesh(new PlaneGeometry(BOARD, BOARD), this.boardMat);
    face.rotation.x = -Math.PI / 2;
    face.position.y = TOP;
    face.receiveShadow = true;
    this.scene.add(face);

    const dm = dieMaterials();
    const dieGeo = new RoundedBoxGeometry(DIE, DIE, DIE, 4, 0.1);
    this.dice = [0, 1].map(() => {
      const d = new Mesh(dieGeo, dm);
      d.castShadow = true;
      d.visible = false;
      this.scene.add(d);
      return d;
    });

    this.tokens = new Map();
    this.pieces = new Map(); // 建築、地主色條、路障
    this.marks = new Group(); // 可選的格子
    this.scene.add(this.marks);
    this.hover = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false }));
    this.hover.rotation.x = -Math.PI / 2;
    this.hover.visible = false;
    this.scene.add(this.hover);
    // 輪到的人腳下的光環和光柱
    this.spotlight = new Group();
    this.ring = new Mesh(new TorusGeometry(0.42, 0.03, 8, 48), new MeshBasicMaterial());
    this.ring.rotation.x = Math.PI / 2;
    this.beam = new Mesh(new CylinderGeometry(0.42, 0.42, 1.5, 36, 1, true), beamMaterial('#ffffff'));
    this.beam.position.y = 0.75;
    this.spotlight.add(this.ring, this.beam);
    this.spotlight.visible = false;
    this.scene.add(this.spotlight);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enablePan: false, enableDamping: true, dampingFactor: 0.08, minDistance: 5, maxDistance: 60, minPolarAngle: 0.1, maxPolarAngle: 1.25 });
    this.focus = new Vector3();
    this.insets = { left: 0, right: 0, top: 0, bottom: 0 };
    this.follow = false;
    this.anims = new Set();
    this.fx = new Fx(this.scene, (ms, fn) => this.tween(ms, fn));
    this.shake = 0;
    this.clock = 0;
    this.applyQuality();
    this.setMap(DEFAULT_MAP);
    this.picker();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /* ---------- 地圖與畫質 ---------- */

  setMap(id) {
    if (this.map?.id === id) return;
    this.map = MAPS[id] ?? MAPS[DEFAULT_MAP];
    this.look = LOOKS[this.map.id];
    this.buildWorld();
    this.paintBoard();
    this.fontsReady();
    for (const p of this.pieces.values()) this.removePiece(p);
    this.pieces.clear();
    document.body.dataset.map = this.map.id;
  }

  buildWorld() {
    if (this.world) { this.scene.remove(this.world); disposeTree(this.world); }
    const { env } = this.look;
    this.world = new Group();
    this.env = this.look.build({ low: this.quality === 'low', map: this.map });
    this.frameLights = makeFrame(this.look);
    this.world.add(this.frameLights, cornerProps(this.map, this.look), this.env.group);
    this.scene.add(this.world);
    this.scene.background.set(env.background);
    this.scene.fog = new Fog(env.background, ...env.fog);
    this.hemi.color.set(env.hemi[0]);
    this.hemi.groundColor.set(env.hemi[1]);
    this.hemi.intensity = env.hemi[2];
    this.sun.color.set(env.sun[0]);
    this.sun.intensity = env.sun[1];
    this.sun.position.set(...env.sun[2]);
    this.renderer.toneMappingExposure = env.exposure;
    if (this.bloom) this.bloom.strength = env.bloom;
    this.slow = { frames: 0, ms: 0, warm: 40 };
  }

  /** 'high'：光暈、細緻陰影；'low'：省電，手機預設 */
  setQuality(q, save = true) {
    if (save) {
      this.auto = false;
      try { localStorage.setItem('tycoon.quality', q); } catch { /* 不存也沒關係 */ }
    }
    if (q === this.quality) return;
    this.quality = q;
    this.applyQuality();
    this.buildWorld();
    for (const p of this.pieces.values()) this.removePiece(p);
    this.pieces.clear();
    if (this.lastState) this.buildProps(this.lastState);
    this.paintBoard();
    this.resize();
    this.onQuality?.();
  }

  applyQuality() {
    const high = this.quality === 'high';
    setGlow(high ? 1 : 0.15);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, high ? (this.phone ? 2 : 1.75) : this.phone ? 1.75 : 1.25));
    const size = high ? 2048 : 1024;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.texSize = high ? 3072 : 2048;
    this.composer?.dispose();
    this.composer = this.bloom = null;
    if (!high) return;
    this.composer = new EffectComposer(this.renderer, new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 }));
    this.bloom = new UnrealBloomPass(new Vector2(4, 4), this.look?.env.bloom ?? 0.3, 0.55, 1.25);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  /** 高畫質跑不動時自動降下來（只在使用者沒有自己選過時） */
  watchSpeed(dt) {
    if (!this.auto || this.quality === 'low' || document.hidden) return;
    const s = this.slow;
    if (s.warm > 0) { s.warm--; return; }
    s.frames++;
    s.ms += dt * 1000;
    if (s.frames < 90) return;
    if (s.ms / s.frames > 34) this.setQuality('low', false);
    s.frames = s.ms = 0;
  }

  paintBoard() {
    this.boardMat.map?.dispose();
    this.boardMat.map = boardTexture(this.map, this.look, this.texSize);
    this.boardMat.map.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.boardMat.needsUpdate = true;
  }

  /** 網路字型載入後重畫一次棋盤 */
  async fontsReady() {
    const { map } = this;
    this.fonts ??= new Set();
    if (this.fonts.has(map.id)) return;
    try {
      const chars = boardChars(map);
      const ready = document.fonts.check('400 40px "Huninn"', chars);
      const faces = await document.fonts.load('400 40px "Huninn"', chars);
      this.fonts.add(map.id);
      if (faces.length && !ready && this.map === map) this.paintBoard();
    } catch { /* 用系統字型就好 */ }
  }

  /* ---------- 鏡頭 ---------- */

  setInsets(insets) {
    if (Object.keys(insets).every((k) => Math.abs(insets[k] - this.insets[k]) < 1)) return;
    this.insets = { ...this.insets, ...insets };
    this.reproject();
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    if (!w || !h) return;
    this.size = [w, h];
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
    this.camera.aspect = w / h;
    this.reproject();
  }

  reproject() {
    if (!this.size) return;
    const [w, h] = this.size;
    const { left, right, top, bottom } = this.insets;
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
    return Math.max(tall(13.6), wide(this.idle ? 17.6 : 14.8)) + 1.4;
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
    else if (!calm.matches) this.focus.set(r.x * 0.07, 0, r.z * 0.07); // 看全盤時，鏡頭只輕輕偏過去
  }

  /** 開場：鏡頭從遠處繞進來，棋子一個個落下 */
  intro() {
    if (calm.matches) return;
    const d = this.wantedDistance();
    this.sweep = { t: 0, ms: 2600, d };
    this.zooming = 0;
    [...this.tokens.values()].forEach((t, k) => {
      const y = t.position.y;
      const at = t.position.clone();
      t.position.y = y + 9;
      t.visible = false;
      setTimeout(() => {
        t.visible = true;
        this.tween(560, (u) => { t.position.y = y + 9 * (1 - u * u); }).then(() => this.land(t, at, t.userData.color));
      }, 900 + k * 190);
    });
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
      fn(0);
    });
  }

  frame() {
    const now = performance.now();
    const real = (now - (this.prev ?? now)) / 1000;
    const dt = Math.min(0.1, real);
    this.prev = now;
    this.clock += dt;
    const t = this.clock;
    this.watchSpeed(real);
    for (const a of [...this.anims]) {
      const u = (now - a.start) / a.ms;
      if (u >= 1) a.done(); else a.fn(Math.max(0, u));
    }
    this.env.update(t, dt);
    this.frameLights.userData.update?.(t);
    this.fx.update(dt);

    let n = 0;
    for (const [id, tok] of this.tokens) { // 呼吸、落地回彈；輪到的人會小跳
      const { body, landed = -9 } = tok.userData;
      const since = t - landed;
      const spring = since < 1 ? -0.3 * Math.exp(-7 * since) * Math.cos(17 * since) : 0;
      const s = 1.45 * (1 + spring + Math.sin(t * 2.2 + n * 1.3) * 0.014);
      const wide = 1.45 * (1 - spring * 0.55);
      body.scale.set(wide, s, wide);
      const active = id === this.activeId && !this.moving;
      body.position.y = 0.09 + (active ? Math.abs(Math.sin(t * 3.4)) * 0.1 : 0);
      body.rotation.y = active ? Math.sin(t * 1.7) * 0.16 : 0;
      n++;
    }
    const pulse = 0.5 + Math.sin(t * 5) * 0.22;
    for (const m of this.marks.children) m.material.opacity = pulse;
    const tok = this.tokens.get(this.activeId);
    this.spotlight.visible = !!tok?.visible && !this.idle;
    if (this.spotlight.visible) {
      this.spotlight.position.set(tok.position.x, TOP + 0.04, tok.position.z);
      this.ring.scale.setScalar(1 + Math.sin(t * 4) * 0.07);
      this.beam.material.uniforms.uAlpha.value = this.moving ? 0.12 : 0.42 + Math.sin(t * 4) * 0.12;
    }
    this.party(t);
    this.moveCamera(t, dt);
    if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera);
    if (this.nudge) { this.camera.position.sub(this.nudge); this.nudge = null; }
  }

  moveCamera(t, dt) {
    const { target } = this.controls;
    if (this.idle) { // 首頁和大廳：鏡頭緩慢左右擺動
      const d = this.camera.position.distanceTo(target);
      this.camera.position.copy(VIEW).applyAxisAngle(UP, Math.sin(t / 9) * 0.32).multiplyScalar(d).add(target);
    }
    const shift = this.focus.clone().sub(target).multiplyScalar(1 - Math.exp(-dt * (this.follow ? 4 : 1.6)));
    target.add(shift);
    this.camera.position.add(shift);
    if (this.sweep) {
      const s = this.sweep;
      s.t += dt * 1000;
      const k = Math.min(1, s.t / s.ms);
      const e = 1 - (1 - k) ** 3;
      const dir = VIEW.clone();
      dir.y *= 0.45 + 0.55 * e; // 從低角度抬高
      dir.normalize().applyAxisAngle(UP, (1 - e) * -1.5);
      this.camera.position.copy(dir).multiplyScalar(MathUtils.lerp(s.d * 1.55, s.d, e)).add(target);
      if (k >= 1) { this.sweep = null; this.reframe(); }
    } else if (this.zooming > 0) {
      const off = this.camera.position.clone().sub(target);
      const want = this.wantedDistance();
      off.setLength(MathUtils.lerp(off.length(), want, 1 - Math.exp(-dt * 5)));
      this.camera.position.copy(target).add(off);
      if (Math.abs(off.length() - want) < 0.05) this.zooming = 0;
    }
    this.controls.update();
    if (this.shake > 0.002 && !calm.matches) {
      this.nudge = new Vector3(Math.sin(t * 71), Math.sin(t * 83 + 1), Math.sin(t * 67 + 2)).multiplyScalar(this.shake * 0.12);
      this.camera.position.add(this.nudge);
      this.shake *= Math.exp(-dt * 7);
    }
  }

  /** 有人獲勝：連放煙火，鏡頭繞著棋盤轉 */
  party(t) {
    const p = this.won;
    if (!p) return;
    if (!p.held && !calm.matches && !this.sweep) {
      const off = this.camera.position.clone().sub(this.controls.target).applyAxisAngle(UP, 0.0016);
      this.camera.position.copy(this.controls.target).add(off);
    }
    if (t < p.next || t > p.until) return;
    p.next = t + (calm.matches ? 1.6 : 0.34);
    const a = Math.random() * 6.283;
    const r = 2 + Math.random() * 4;
    this.fx.firework(new Vector3(Math.cos(a) * r, TOP, Math.sin(a) * r), Math.random() < 0.5 ? p.color : CONFETTI[Math.floor(Math.random() * 5)]);
  }

  celebrate(state) {
    const w = state.players.filter((p) => state.over.winners.includes(p.id));
    this.won = { color: w[0]?.color ?? '#ffd23e', next: 0, until: this.clock + 14, held: false };
    for (const p of w) {
      const tok = this.tokens.get(p.id);
      if (!tok) continue;
      this.fx.pillar(tok.position, p.color, { r: 0.6, h: 5, ms: 3500 });
      this.fx.confetti(tok.position, CONFETTI, 90, 5.5);
    }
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
    this.controls.addEventListener('start', () => {
      this.zooming = 0;
      this.sweep = null;
      if (this.won) this.won.held = true;
    });
  }

  placeOnTile(mesh, i, y) {
    const r = RECTS[i];
    mesh.position.set(r.x, TOP + y, r.z);
    mesh.scale.set(r.w, r.d, 1);
  }

  /** 標出可以選的格子，傳空陣列就清掉 */
  mark(tiles) {
    this.marks.children.forEach((m) => m.material.dispose());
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
    // 超過六個人就站成內外兩圈
    const outer = n > 6 ? 7 : n;
    const inside = slot >= outer;
    const a = (inside ? (slot - outer) / (n - outer) : slot / outer) * Math.PI * 2 + 0.6;
    const wide = n > 6 ? 0.62 : 0.52;
    const spread = (r.corner ? wide : wide * 0.6) * (inside ? 0.36 : 1);
    return new Vector3(r.x + ox + Math.cos(a) * spread, TOP, r.z + oz + Math.sin(a) * spread);
  }

  /** 同一格人多時棋子縮小，才不會疊在一起 */
  sizeFor(state, p) {
    const n = state.players.filter((x) => !x.out && x.pos === p.pos).length;
    if (RECTS[p.pos].corner) return n > 6 ? 0.72 : 1;
    return n > 6 ? 0.5 : n > 4 ? 0.72 : 1;
  }

  spotFor(state, id) {
    const p = state.players.find((x) => x.id === id);
    const here = state.players.filter((x) => !x.out && x.pos === p.pos);
    return this.spot(p.pos, here.indexOf(p), here.length);
  }

  /** 傳 null 代表不在遊戲中，改擺展示棋盤；map 是大廳選到的地圖 */
  sync(state, map = DEFAULT_MAP) {
    this.setMap(state ? boardOf(state).id : map);
    if (this.idle && state) {
      this.controls.target.set(0, 0, 0);
      this.camera.position.copy(VIEW).multiplyScalar(this.wantedDistance());
    }
    this.idle = !state;
    if (!state?.over) this.won = null;
    if (!state) {
      state = demoState(this.map);
      this.mark([]);
      this.activeId = null;
      this.sweep = null;
      this.dice.forEach((d) => { d.visible = false; });
      this.lastFocus = null;
      this.setFollow(false);
    }
    const drop = (t) => { this.scene.remove(t); disposeTree(t); };
    for (const p of state.players) {
      let t = this.tokens.get(p.id);
      const look = `${p.token}${p.color}`;
      if (t && t.userData.look !== look) { drop(t); t = null; }
      if (!t) {
        t = makeToken(p.token, p.color);
        Object.assign(t.userData, { look, color: p.color });
        this.tokens.set(p.id, t);
        this.scene.add(t);
      }
      t.visible = !p.out;
      if (p.out) continue;
      t.position.copy(this.spotFor(state, p.id));
      t.scale.setScalar(this.sizeFor(state, p));
      this.face(t, p.pos);
    }
    for (const [id, t] of this.tokens) if (!state.players.some((p) => p.id === id)) { drop(t); this.tokens.delete(id); }
    this.buildProps(state);
  }

  face(token, tile) {
    // 朝棋盤前進方向看
    token.rotation.y = [0, Math.PI / 2, Math.PI, -Math.PI / 2][RECTS[tile].side];
    if (token.userData.look.startsWith('scooter')) token.rotation.y -= Math.PI / 2;
  }

  setActive(id, state) {
    const changed = id !== this.activeId;
    this.activeId = id;
    const p = state?.players.find((x) => x.id === id);
    if (!p) return;
    this.ring.material.color.set(p.color).multiplyScalar(1.7);
    this.beam.material.uniforms.uColor.value.set(p.color).multiplyScalar(1.6);
    this.lookAt(p.pos);
    if (changed && !this.idle) this.fx.ring(this.tokens.get(id)?.position ?? this.spot(p.pos, 0, 1), p.color, 1.1, 600);
  }

  removePiece(p) {
    this.scene.remove(p.group);
    disposeTree(p.group);
  }

  /** 只重建有變動的格子 */
  buildProps(state) {
    this.lastState = state;
    const want = new Map();
    for (const [k, own] of Object.entries(state.tiles)) {
      const owner = state.players.find((p) => p.id === own.owner);
      const color = own.mort ? '#8b9694' : owner.color;
      want.set(`bar${k}`, [`${color}`, () => this.makeBar(Number(k), color, own.mort)]);
      if (own.level) want.set(`house${k}`, [`${owner.color}${own.level}`, () => this.makeHouse(Number(k), own.level, owner.color)]);
    }
    for (const i of state.blocks) want.set(`block${i}`, ['', () => { const b = makeBarrier(); b.position.set(RECTS[i].x, TOP, RECTS[i].z); return b; }]);
    for (const [id, p] of this.pieces) if (want.get(id)?.[0] !== p.key) { this.removePiece(p); this.pieces.delete(id); }
    for (const [id, [key, make]] of want) {
      if (this.pieces.has(id)) continue;
      const group = make();
      this.scene.add(group);
      this.pieces.set(id, { key, group });
    }
  }

  /** 地主的色條，立在格子外側的框上 */
  makeBar(i, color, mort) {
    const r = RECTS[i];
    const g = new Group();
    const long = (r.in[0] ? r.d : r.w) - 0.1;
    const size = (w, h, l) => (r.in[0] ? [w, h, l] : [l, h, w]);
    part(g, new RoundedBoxGeometry(...size(0.2, 0.13, long), 2, 0.04), color, 0, 0.065, 0, { rough: 0.35 });
    if (!mort) part(g, box(...size(0.05, 0.02, long - 0.16)), color, 0, 0.135, 0, { glow: 1.7 });
    for (const s of [-1, 1]) part(g, ball(0.055, 10), '#fff4d6', r.in[0] ? 0 : s * (long / 2 - 0.02), 0.15, r.in[0] ? s * (long / 2 - 0.02) : 0, { rough: 0.3 });
    bake(g);
    g.position.set(r.x - r.in[0] * (r.w / 2 + 0.14), TOP, r.z - r.in[1] * (r.d / 2 + 0.14));
    return g;
  }

  makeHouse(i, level, color) {
    const r = RECTS[i];
    const b = makeBuilding(this.look.buildings, level, color);
    b.position.set(r.x + r.in[0] * (r.w / 2 - BAND / 2), TOP, r.z + r.in[1] * (r.d / 2 - BAND / 2));
    return b;
  }

  /* ---------- 播放事件 ---------- */

  at(id) { return this.tokens.get(id)?.position.clone().setY(TOP) ?? null; }

  tileAt(i) { return new Vector3(RECTS[i].x, TOP, RECTS[i].z); }

  colorOf(state, id) { return state.players.find((p) => p.id === id)?.color ?? '#ffd23e'; }

  /** 棋子落地：回彈、揚塵 */
  land(token, at, color, heavy = false) {
    token.userData.landed = this.clock;
    this.fx.puff(at, heavy ? { n: 14, spread: 1.7, size: 0.95 } : { n: 7, spread: 0.8, size: 0.5, life: 0.42 });
    if (heavy) { this.fx.ring(at, color, 1.5); this.shake = Math.max(this.shake, 0.6); }
  }

  async play(e, state) {
    const ms = eventMs(e);
    const { fx } = this;
    const bank = new Vector3(0, TOP + 0.4, 0);
    switch (e.t) {
      case 'dice': return this.rollDice(e.dice, ms - 250);
      case 'move': return this.moveToken(e, state, ms);
      case 'jail': return this.toJail(e, state, ms);
      case 'pay': {
        const from = this.at(e.from);
        const to = e.to ? this.at(e.to) : bank;
        if (!from || !to || !e.amount) return undefined;
        const n = MathUtils.clamp(Math.round(Math.sqrt(e.amount) / 5), 3, 16);
        fx.text(from, `-${money(e.amount)}`, '#d02c1c');
        fx.coinsTo(from.setY(TOP + 0.5), to.clone().setY(to.y + 0.3), n, () => { if (e.to) fx.text(to, `+${money(e.amount)}`, '#12843f'); });
        if (e.amount >= 4000) this.shake = 0.5;
        return undefined;
      }
      case 'gain': {
        const to = this.at(e.id);
        if (!to) return undefined;
        const from = e.why === 'salary' ? this.tileAt(0) : e.why === 'pot' ? this.tileAt(18) : bank;
        fx.coinsTo(from, to.clone().setY(TOP + 0.4), e.why === 'pot' ? 22 : 9, () => fx.text(to, `+${money(e.amount)}`, '#12843f'));
        if (e.why === 'pot') fx.confetti(this.tileAt(18), CONFETTI, 46);
        return undefined;
      }
      case 'buy': case 'sold': return e.id ? this.claim(e, state, ms) : undefined;
      case 'build': return this.construct(e, state, ms);
      case 'sell': {
        fx.puff(this.tileAt(e.tile), { n: 14, color: '#d9cdbb', spread: 1.1, up: 1 });
        this.buildProps(state);
        return undefined;
      }
      case 'item': return this.useItem(e, state, ms);
      case 'blocked': {
        const at = this.tileAt(e.tile);
        fx.spark(at, '#ff8a2c', 22, 2.6);
        fx.ring(at, '#ff6a1f', 1.3);
        this.shake = 0.8;
        this.buildProps(state);
        return undefined;
      }
      case 'free': case 'freed': {
        const at = this.at(e.id);
        if (at) { fx.pillar(at, '#7dffb0', { ms: 900 }); fx.spark(at, '#b8ffd0', 18); }
        return undefined;
      }
      case 'speeding': {
        const at = this.at(e.id);
        if (at) { fx.puff(at, { n: 18, color: '#8d9896', up: 1.4, size: 1 }); fx.spark(at, '#ff5a3c', 20); }
        return undefined;
      }
      case 'getitem': {
        const at = this.at(e.id);
        if (at) { fx.spark(at, '#ffd23e', 14, 1.8); fx.ring(at, '#ffd23e', 0.9, 500); }
        return undefined;
      }
      case 'deal': {
        const [a, b] = [this.at(e.from), this.at(e.to)];
        for (const [p, id] of [[a, e.from], [b, e.to]]) if (p) { fx.pillar(p, this.colorOf(state, id), { ms: 900 }); fx.confetti(p, CONFETTI, 16, 3); }
        if (a && b && e.cash) fx.coinsTo(e.cash > 0 ? a : b, e.cash > 0 ? b : a, 8);
        for (const i of [...e.give, ...e.get]) fx.flash(RECTS[i], TOP, '#ffd86a', 900);
        this.buildProps(state);
        return undefined;
      }
      case 'bankrupt': return this.fall(e, ms);
      case 'over': this.celebrate(state); return undefined;
      default: return undefined;
    }
  }

  /** 買下土地：色條落下、蓋章般的衝擊波。湊滿一區會整區發光。 */
  async claim(e, state, ms) {
    const color = this.colorOf(state, e.id);
    const at = this.tileAt(e.tile);
    this.buildProps(state);
    const bar = this.pieces.get(`bar${e.tile}`)?.group;
    this.fx.flash(RECTS[e.tile], TOP, color, 900, 0.8);
    if (bar) {
      await this.tween(ms * 0.45, (t) => { bar.position.y = TOP + (1 - t * t) * 2.6; bar.rotation.y = (1 - t) * 2.5; });
      this.fx.puff(bar.position, { n: 9, spread: 1, size: 0.55 });
    }
    this.fx.ring(at, color, 1.7);
    this.fx.spark(at, color, 18);
    this.shake = 0.35;
    const { group } = this.map.tiles[e.tile];
    const set = this.map.tiles.flatMap((t, i) => (group && t.group === group ? [i] : []));
    if (set.length && set.every((i) => state.tiles[i]?.owner === e.id)) {
      for (const i of set) { this.fx.flash(RECTS[i], TOP, color, 1500, 1); this.fx.pillar(this.tileAt(i), color, { r: 0.5, ms: 1500 }); }
      this.fx.confetti(at, [color, '#ffd23e', '#ffffff'], 60);
    }
  }

  /** 蓋房子：先揚塵、再從地裡長出來；地標會放煙火 */
  async construct(e, state, ms) {
    this.buildProps(state);
    const b = this.pieces.get(`house${e.tile}`)?.group;
    if (!b) return;
    const at = b.position.clone();
    this.fx.puff(at, { n: 12, color: '#e9dcc2', spread: 0.9, up: 0.7 });
    let dusty = false;
    await this.tween(ms * 0.8, (t) => {
      const k = Math.max(0.01, outBack(t));
      b.scale.set(0.55 + 0.45 * Math.min(1, t * 1.8) + Math.sin(t * 22) * 0.05 * (1 - t), k, 0.55 + 0.45 * Math.min(1, t * 1.8));
      b.rotation.y = (1 - t) ** 2 * 1.2;
      if (t > 0.45 && !dusty) { dusty = true; this.fx.puff(at, { n: 9, color: '#e9dcc2', spread: 1.2 }); }
    });
    b.scale.setScalar(1);
    this.fx.spark(at.clone().setY(TOP + 0.4), '#ffe08a', 14, 1.8);
    this.fx.ring(at, '#ffe08a', 1.1);
    if (e.level === 5) {
      const color = this.colorOf(state, e.id);
      this.fx.pillar(at, color, { r: 0.5, h: 4, ms: 1800 });
      for (let k = 0; k < 4; k++) setTimeout(() => this.fx.firework(at, [color, '#ffd23e', '#ffffff', color][k], 3.4), k * 210);
      this.shake = 0.7;
    }
  }

  async toJail(e, state, ms) {
    const token = this.tokens.get(e.id);
    if (!token) return;
    const to = this.spotFor(state, e.id);
    this.fx.puff(this.at(e.id), { n: 16, color: '#8b84a8', up: 1.3, size: 1 });
    this.lookAt(JAIL_POS);
    await this.hop(token, to, ms, 3.2, true);
    this.face(token, JAIL_POS);
    this.land(token, to, '#ff5a3c', true);
    this.fx.flash(RECTS[JAIL_POS], TOP, '#ff4a2c', 900);
  }

  async useItem(e, state, ms) {
    const { fx } = this;
    const mine = this.at(e.id);
    const color = this.colorOf(state, e.id);
    if (mine) { fx.ring(mine, '#ffd23e', 1.2); fx.spark(mine, '#ffd23e', 14, 2); }
    if (e.item === 'block') {
      this.buildProps(state);
      const b = this.pieces.get(`block${e.target}`)?.group;
      if (!b) return;
      await this.tween(ms * 0.4, (t) => { b.position.y = TOP + (1 - t * t) * 3; b.rotation.z = (1 - t) * 1.5; });
      fx.puff(b.position, { n: 12, spread: 1.2 });
      this.shake = 0.5;
    } else if (e.item === 'wreck') {
      const at = this.tileAt(e.target);
      fx.ring(at, '#ff7a2c', 2);
      fx.puff(at, { n: 22, color: '#c9b79c', spread: 1.7, up: 1.6, size: 1.2, life: 0.9 });
      fx.spark(at, '#ff8a2c', 34, 3.4);
      this.shake = 1.1;
      this.buildProps(state);
    } else if (e.item === 'seize') {
      await this.claim({ id: e.id, tile: e.target }, state, ms);
    } else if (e.item === 'share' || e.item === 'turtle') {
      const other = this.at(e.target);
      if (!mine || !other) return;
      if (e.item === 'share') { fx.coinsTo(mine, other, 9); fx.coinsTo(other, mine, 9); } else {
        fx.pillar(other, '#5fd08a', { r: 0.5, ms: 1300 });
        fx.puff(other, { n: 14, color: '#9fe0b4', up: 1 });
      }
    } else if (e.item === 'taxi' && mine) {
      fx.pillar(mine, color, { r: 0.5 });
    }
  }

  async fall(e, ms) {
    const t = this.tokens.get(e.id);
    if (!t) return;
    const at = this.at(e.id);
    this.fx.puff(at, { n: 18, color: '#6f7a78', up: 1.8, size: 1.1, life: 1 });
    this.shake = 0.9;
    await this.tween(ms, (k) => {
      t.rotation.z = ease(Math.min(1, k * 1.6)) * 1.5;
      t.position.y = TOP - Math.max(0, k - 0.5) * 1.6;
      if (Math.random() < 0.12) this.fx.puff(at, { n: 2, color: '#59625f', up: 1.6, size: 0.8, life: 0.9 });
    });
    t.visible = false;
    t.rotation.z = 0;
  }

  hop(token, to, ms, height, spin = false) {
    if (!token) return Promise.resolve();
    const from = token.position.clone();
    const r0 = token.rotation.y;
    const size = token.scale.x;
    this.moving = true;
    return this.tween(ms, (t) => {
      token.position.lerpVectors(from, to, ease(t));
      const air = Math.sin(t * Math.PI);
      token.position.y = TOP + air * height;
      const now = size + (1 - size) * Math.min(1, t * 2);
      token.scale.set(now * (1 - air * 0.1), now * (1 + air * 0.16), now * (1 - air * 0.1));
      token.rotation.y = r0 + (spin ? ease(t) * Math.PI * 4 : 0);
      if (spin && Math.random() < 0.5) this.fx.spark(token.position, token.userData.color, 1, 0.5);
    }).then(() => { this.moving = false; token.scale.setScalar(1); });
  }

  async moveToken(e, state, ms) {
    const token = this.tokens.get(e.id);
    if (!token) return;
    const { color } = token.userData;
    if (e.fly) {
      const to = this.spot(e.path[0], 0, 1);
      this.fx.pillar(this.at(e.id), color, { r: 0.5, ms: 800 });
      this.lookAt(e.path[0]);
      await this.hop(token, to, ms, 3.4, true);
      this.face(token, e.path[0]);
      this.land(token, to, color, true);
      this.fx.flash(RECTS[e.path[0]], TOP, color, 800);
      return;
    }
    for (const [k, i] of e.path.entries()) {
      const to = this.spot(i, 0, 1);
      const last = k === e.path.length - 1;
      this.face(token, i);
      this.lookAt(i);
      this.onStep?.();
      await this.hop(token, to, STEP_MS, last ? 0.62 : 0.42);
      this.land(token, to, color);
      this.fx.flash(RECTS[i], TOP, color, last ? 900 : 420, last ? 0.75 : 0.45);
      if (last) this.fx.ring(to, color, 1.1, 600);
    }
  }

  rollDice(values, ms) {
    const from = [new Vector3(-7.5, 4.2, 6), new Vector3(-6.6, 5, 7)];
    const y = TOP + DIE / 2;
    const to = values.length === 1 ? [new Vector3(-2.9, y, 0.9)] : [new Vector3(-3.35, y, 0.4), new Vector3(-2.5, y, 1.4)];
    if (this.follow && this.lastFocus) { // 手機跟拍時，骰子丟在鏡頭看得到的地方
      const near = this.lastFocus.clone().multiplyScalar(0.68);
      const shift = near.sub(new Vector3(-2.95, 0, 0.9));
      [...from, ...to].forEach((v) => v.add(shift));
    }
    this.dice.forEach((d, k) => { d.visible = k < values.length; });
    const same = values.length === 2 && values[0] === values[1];
    return Promise.all(values.map(async (v, k) => {
      const d = this.dice[k];
      const yaw = new Quaternion().setFromAxisAngle(UP, 0.35 + k * 0.9);
      const end = yaw.multiply(new Quaternion().setFromEuler(new Euler(...FACE_UP[v])));
      const axis = new Vector3(Math.random() - 0.2, Math.random() - 0.5, -1).normalize();
      const hits = [0.42, 0.72, 0.9];
      await this.tween(ms, (t) => {
        const m = 1 - (1 - t) ** 2;
        d.position.lerpVectors(from[k], to[k], m);
        // 落地後彈兩下
        const bounce = t < 0.42 ? 1 - (t / 0.42) ** 2 : t < 0.72 ? Math.sin(((t - 0.42) / 0.3) * Math.PI) * 0.3 : t < 0.9 ? Math.sin(((t - 0.72) / 0.18) * Math.PI) * 0.09 : 0;
        d.position.y = to[k].y + bounce * 3.8;
        d.quaternion.setFromAxisAngle(axis, (1 - m) * 17).multiply(end);
        if (hits.length && t >= hits[0]) {
          const power = hits.length / 3;
          hits.shift();
          this.fx.puff(d.position.clone().setY(TOP), { n: 4 + Math.round(6 * power), spread: 1.3 * power, size: 0.6 * power + 0.15 });
          this.shake = Math.max(this.shake, 0.45 * power);
        }
      });
      const at = to[k].clone().setY(TOP);
      this.fx.ring(at, same ? '#ffd23e' : '#ffffff', same ? 1.5 : 0.9, 600);
      if (same) { this.fx.spark(at, '#ffd23e', 24, 3); this.fx.pillar(at, '#ffd23e', { r: 0.55, h: 2, ms: 900 }); }
    }));
  }
}

/** 把每個棋子畫成小圖，給選單和玩家列表使用 */
export function tokenPictures() {
  const canvas = document.createElement('canvas');
  const r = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(160, 160, false);
  r.toneMapping = NeutralToneMapping;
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
    bake(g);
    if (kind === 'scooter') g.rotation.y = -0.5;
    if (kind === 'train') g.rotation.y = 0.75;
    s.add(g);
    r.render(s, cam);
    out[kind] = canvas.toDataURL();
  }
  r.dispose();
  r.forceContextLoss();
  return out;
}
