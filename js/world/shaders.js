// 外圍場景用的著色器：海面、雲海、星空。全部以世界座標計算，會隨時間流動。

import { ShaderMaterial, Color, Vector4 } from '../../vendor/three.bundle.min.js';

const COMMON = /* glsl */`
  varying vec3 vPos;
  uniform float uTime;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 17.3)); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < OCT; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
  float boxDist(vec2 p, float b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
`;
const VERT = 'varying vec3 vPos; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

function shader(uniforms, body, { low = false, ...opt } = {}) {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, ...uniforms },
    defines: { OCT: low ? 3 : 5, ...(low ? { LOW: 1 } : {}) },
    vertexShader: VERT,
    fragmentShader: `${COMMON}${body}`,
    ...opt,
  });
}
const c = (v) => ({ value: new Color(v) });

/**
 * 海面。board 是棋盤外框的一半寬（0 表示沒有棋盤），isles 是小島 [x, z, 半徑]，
 * shore 是中央海域用的海岸距離圖。
 */
export function seaMaterial({ deep, mid, shallow, foam = '#ffffff', fog, board = 0, isles = [], shore = null, span = 1, low }) {
  const N = Math.max(1, isles.length);
  return shader({
    uDeep: c(deep), uMid: c(mid), uShallow: c(shallow), uFoam: c(foam), uFog: c(fog),
    uBoard: { value: board }, uSpan: { value: span }, uShore: { value: shore },
    uIsles: { value: Array.from({ length: N }, (_, i) => new Vector4(...(isles[i] ?? [999, 999, 0]), 0)) },
  }, /* glsl */`
    uniform vec3 uDeep, uMid, uShallow, uFoam, uFog;
    uniform float uBoard, uSpan;
    uniform vec4 uIsles[${N}];
    ${shore ? 'uniform sampler2D uShore;' : ''}
    // 細胞狀的水波光紋
    float web(vec2 p, float t) {
      vec2 g = floor(p), f = fract(p);
      float a = 8.0, b = 8.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 o = vec2(x, y);
        vec2 h = hash2(g + o);
        vec2 r = o + 0.5 + 0.42 * sin(t + 6.283 * h) - f;
        float d = dot(r, r);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      return sqrt(b) - sqrt(a);
    }
    void main() {
      vec2 p = vPos.xz;
      float t = uTime;
      vec2 warp = vec2(noise(p * 0.6 + t * 0.12), noise(p * 0.6 - t * 0.1 + 9.0)) - 0.5;
      float d = 50.0;
      ${shore ? 'd = (1.0 - texture2D(uShore, p / uSpan * vec2(1.0, -1.0) + 0.5).r) * 1.5;' : ''}
      if (uBoard > 0.0) d = boxDist(p, uBoard, 0.35);
      for (int i = 0; i < ${N}; i++) d = min(d, length(p - uIsles[i].xy) - uIsles[i].z * (0.92 + 0.2 * noise(p * 1.5)));
      float near = exp(-max(d, 0.0) * ${shore ? '2.2' : '0.75'});
      float swell = fbm(p * 0.22 + warp * 0.6 + vec2(t * 0.03, t * 0.02));
      vec3 col = mix(uDeep, uMid, smoothstep(0.25, 0.75, swell));
      col = mix(col, uShallow, near * 0.85);
      // 光紋
      float w1 = web(p * ${shore ? '2.3' : '1.05'} + warp * 1.2, t * 0.7);
      float lines = smoothstep(0.09, 0.0, w1) * (0.35 + 0.65 * noise(p * 0.5 + t * 0.05));
      #ifndef LOW
      lines += smoothstep(0.07, 0.0, web(p * ${shore ? '4.0' : '2.1'} - warp, t * 0.9 + 4.0)) * 0.35;
      #endif
      col = mix(col, uShallow * 1.25, lines * (0.22 + near * 0.5));
      // 拍岸浪花
      float n = noise(p * 5.0 + t * 0.4) * 0.16;
      float ring = sin((d + n) * ${shore ? '16.0' : '7.5'} - t * 1.5);
      float reach = smoothstep(${shore ? '0.75' : '1.7'}, 0.0, d);
      float surf = smoothstep(0.72, 0.95, ring) * reach + smoothstep(${shore ? '0.13' : '0.24'}, 0.0, d + n * 0.5 - 0.06);
      col = mix(col, uFoam, clamp(surf, 0.0, 1.0) * 0.85);
      // 閃光
      float g = noise(p * 9.0 + t * 0.6) * noise(p * 11.0 - t * 0.5);
      col += smoothstep(0.62, 0.78, g) * smoothstep(0.45, 0.7, swell) * 1.1;
      // 棋盤和雲的影子
      if (uBoard > 0.0) col *= mix(0.62, 1.0, smoothstep(-0.2, 1.1, boxDist(p - vec2(0.8, -0.4), uBoard, 0.6)));
      #ifndef LOW
      col *= mix(0.86, 1.0, smoothstep(0.62, 0.46, fbm(p * 0.09 + vec2(t * 0.012, 3.0))));
      #endif
      col = mix(col, uFog, smoothstep(26.0, 80.0, length(p)));
      gl_FragColor = vec4(col, 1.0);
      ${END}
    }`, { low });
}

/** 從高空往下看的雲海 */
export function cloudMaterial({ ground, ground2, lightSide, shade, fog, board, low }) {
  return shader({ uGround: c(ground), uGround2: c(ground2), uLit: c(lightSide), uShade: c(shade), uFog: c(fog), uBoard: { value: board } }, /* glsl */`
    uniform vec3 uGround, uGround2, uLit, uShade, uFog;
    uniform float uBoard;
    float cover(vec2 p) { return fbm(p * 0.16 + vec2(uTime * 0.02, 0.0) + fbm(p * 0.3 + 5.0) * 0.7); }
    void main() {
      vec2 p = vPos.xz;
      vec3 col = mix(uGround, uGround2, fbm(p * 0.12 + 30.0));
      col = mix(col, uGround2 * 1.2, smoothstep(0.52, 0.56, fbm(p * 0.05 + 80.0)) * 0.5);
      float a = cover(p);
      float b = cover(p + vec2(-0.7, 0.45)); // 往太陽方向多取一點，算出明暗面
      float mask = smoothstep(0.36, 0.56, a);
      vec3 cloud = mix(uShade, uLit, clamp(0.55 + (a - b) * 5.0, 0.0, 1.0));
      float under = smoothstep(0.36, 0.6, cover(p + vec2(-1.3, 0.9)));
      col *= 1.0 - under * 0.28;
      col = mix(col, cloud, mask * 0.96);
      col *= mix(0.72, 1.0, smoothstep(-0.2, 2.2, boxDist(p - vec2(1.2, -0.6), uBoard, 0.6)));
      col = mix(col, uFog, smoothstep(28.0, 85.0, length(p)));
      gl_FragColor = vec4(col, 1.0);
      ${END}
    }`, { low });
}

/** 星雲與會閃的星星 */
export function nebulaMaterial({ base, a, b, scale = 1, low }) {
  return shader({ uBase: c(base), uA: c(a), uB: c(b), uScale: { value: scale } }, /* glsl */`
    uniform vec3 uBase, uA, uB;
    uniform float uScale;
    vec3 stars(vec2 p, float size, float keep) {
      vec2 g = floor(p), f = fract(p) - 0.5;
      vec2 h = hash2(g);
      float on = step(keep, hash(g + 3.7));
      float d = length(f - (h - 0.5) * 0.7);
      float tw = 0.65 + 0.35 * sin(uTime * (1.0 + h.x * 3.0) + h.y * 40.0);
      return mix(vec3(0.7, 0.85, 1.0), vec3(1.0, 0.85, 0.65), h.x) * on * tw * smoothstep(size, 0.0, d);
    }
    void main() {
      vec2 p = vPos.xz * uScale;
      vec2 q = p * 0.07;
      float w = fbm(q + vec2(uTime * 0.006, 0.0));
      float n = fbm(q * 1.6 + w * 2.2 + 4.0);
      float m = fbm(q * 1.1 - w * 1.7 + 19.0);
      vec3 col = uBase;
      col += uA * pow(smoothstep(0.38, 0.85, n), 1.4) * 1.1;
      col += uB * pow(smoothstep(0.42, 0.85, m), 1.6) * 1.0;
      col *= 0.75 + 0.5 * fbm(q * 5.0 + 7.0);
      col += stars(p * 0.9, 0.075, 0.72) * 2.4 + stars(p * 2.3 + 40.0, 0.09, 0.7) * 1.0;
      gl_FragColor = vec4(col, 1.0);
      ${END}
    }`, { low });
}

/** 沸騰的恆星表面 */
export function sunMaterial() {
  return shader({}, /* glsl */`
    void main() {
      vec2 p = vPos.xz * 2.2 + vPos.y * vec2(1.7, -1.3);
      float n = fbm(p * 2.2 + uTime * 0.12 + fbm(p * 3.0 - uTime * 0.1));
      vec3 col = mix(vec3(1.9, 0.42, 0.05), vec3(3.2, 2.0, 0.7), smoothstep(0.3, 0.7, n));
      gl_FragColor = vec4(col, 1.0);
      ${END}
    }`);
}

/** 起點和輪到的人腳下的光柱、衝擊波 */
export function beamMaterial(color) {
  return new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uAlpha: { value: 0.5 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform vec3 uColor; uniform float uAlpha; void main() { gl_FragColor = vec4(uColor, pow(1.0 - vUv.y, 2.2) * uAlpha); ${END} }`,
    transparent: true, depthWrite: false, side: 2,
  });
}
