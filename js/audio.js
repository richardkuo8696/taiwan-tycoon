// 音效：全部用 Web Audio 即時合成，不需要音檔。

let ctx;
let muted = localStorage.getItem('tycoon.muted') === '1';

export const isMuted = () => muted;
export function setMuted(v) {
  muted = v;
  try { localStorage.setItem('tycoon.muted', v ? '1' : '0'); } catch { /* 不存也沒關係 */ }
}

/** 開著麥克風時音效小聲一點，免得被收進去傳給大家 */
let talking = false;
export function setTalking(on) { talking = on; }

let bus;
function out() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (!bus) { bus = ctx.createGain(); bus.connect(ctx.destination); }
  bus.gain.value = talking ? 0.4 : 1;
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, at, len, vol = 0.12, type = 'triangle', slide = 0) {
  const c = out();
  const t = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + len);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + len + 0.02);
}

function knock(at, vol, freq) {
  const c = out();
  const t = c.currentTime + at;
  const len = 0.05;
  const buf = c.createBuffer(1, c.sampleRate * len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  const s = c.createBufferSource();
  s.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = vol;
  s.connect(f).connect(g).connect(bus);
  s.start(t);
}

const SOUNDS = {
  dice() { [0, 0.09, 0.2, 0.55, 0.64, 0.95].forEach((t, i) => knock(t, 0.9 - i * 0.1, 1500 + (i % 3) * 500)); },
  step() { tone(520, 0, 0.07, 0.05, 'sine', 1.3); },
  coin() { tone(988, 0, 0.09, 0.07, 'square'); tone(1319, 0.08, 0.28, 0.07, 'square'); },
  pay() { tone(440, 0, 0.12, 0.09); tone(330, 0.1, 0.22, 0.09); },
  buy() { knock(0, 1.2, 380); tone(523, 0.05, 0.15); tone(784, 0.14, 0.3); },
  build() { [0, 0.13, 0.26].forEach((t) => knock(t, 1.2, 900)); tone(659, 0.36, 0.25); },
  jail() { tone(311, 0, 0.28, 0.09, 'sawtooth'); tone(294, 0.32, 0.4, 0.09, 'sawtooth'); },
  card() { tone(587, 0, 0.1, 0.08, 'sine'); tone(880, 0.09, 0.2, 0.08, 'sine'); },
  turn() { [659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.25, 0.09, 'sine')); },
  chat() { tone(1175, 0, 0.08, 0.05, 'sine'); },
  bust() { [392, 330, 262, 196].forEach((f, i) => tone(f, i * 0.16, 0.3, 0.1)); },
  boom() { knock(0, 1, 160 + Math.random() * 120); knock(0.05, 0.35, 2600); knock(0.12, 0.25, 3200); },
  win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.13, 0.35, 0.11)); },
};

export function sfx(name) {
  if (muted || document.hidden) return;
  try { SOUNDS[name]?.(); } catch { /* 沒有聲音也能玩 */ }
}
