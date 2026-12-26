// 小工具：建立元素。文字一律用文字節點放進去，玩家輸入的內容不會被當成 HTML。

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

/** 換掉內容，但保留正在輸入的欄位（用 data-key 對應） */
export function fill(el, ...children) {
  const active = document.activeElement;
  const key = el.contains(active) ? active.dataset.key : null;
  const typed = key && 'value' in active && active.type !== 'range' ? { value: active.value, start: active.selectionStart, end: active.selectionEnd } : null;
  const top = el.scrollTop;
  el.replaceChildren(...children.flat(Infinity).filter(Boolean));
  el.scrollTop = top;
  if (!key) return;
  const next = [...el.querySelectorAll('[data-key]')].find((x) => x.dataset.key === key);
  if (!next) return;
  next.focus({ preventScroll: true });
  if (typed && next.tagName === 'INPUT' && next.type === 'text') {
    next.value = typed.value;
    next.setSelectionRange(typed.start, typed.end);
  }
}

const PATHS = {
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM6 11a6 6 0 0 0 12 0M12 17v4',
  micoff: 'M9 9v2a3 3 0 0 0 4.6 2.5M15 11V6a3 3 0 0 0-5.7-1.3M6 11a6 6 0 0 0 9.5 4.9M18 11c0 .8-.1 1.5-.4 2.1M12 17v4M4 3l16 18',
  sound: 'M4 10v4h3l5 4V6l-5 4H4ZM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  mute: 'M4 10v4h3l5 4V6l-5 4H4ZM16 10l5 5M21 10l-5 5',
  camera: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6ZM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5',
  help: 'M9 9a3 3 0 1 1 4 2.8c-.7.3-1 .9-1 1.7v.5M12 17.5v.1M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  exit: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
  chat: 'M4 5h16v11H10l-4 4v-4H4V5Z',
  link: 'M9 12h6M10 7H8a5 5 0 0 0 0 10h2M14 7h2a5 5 0 0 1 0 10h-2',
  close: 'M6 6l12 12M18 6 6 18',
  sparkle: 'M11 4l1.8 5.2L18 11l-5.2 1.8L11 18l-1.8-5.2L4 11l5.2-1.8L11 4ZM18.5 3v4M16.5 5h4M19 16v4M17 18h4',
  back: 'M10 6l-6 6 6 6M4 12h16',
  plus: 'M12 5v14M5 12h14',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', PATHS[name]);
  svg.append(p);
  return svg;
}

export const money = (n) => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
