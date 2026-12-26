// 發布前執行 npm run stamp：依檔案內容算出版本號，寫進 index.html 和 version.json。
// 每個模組的網址都帶版本號，瀏覽器就不會拿快取裡的舊檔來混用。
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => readFileSync(root + f, 'utf8');
const scripts = (dir) => readdirSync(root + dir).filter((f) => f.endsWith('.js')).sort().map((f) => `${dir}/${f}`);

export function stamped() {
  const modules = [...scripts('js'), ...scripts('js/world'), 'vendor/three.bundle.min.js'];
  const bare = read('index.html').replace(/<script type="importmap">.*?<\/script>/s, '<script type="importmap"></script>')
    .replace(/\?v=\w+/g, '').replace(/(name="version" content=")\w*/, '$1');
  const hash = createHash('sha256').update(bare);
  for (const f of [...modules, 'vendor/peerjs.min.js', 'css/style.css']) hash.update(f).update(read(f));
  const v = hash.digest('hex').slice(0, 10);
  const imports = Object.fromEntries(modules.map((f) => [`./${f}`, `./${f}?v=${v}`]));
  const html = bare.replace('<script type="importmap"></script>', `<script type="importmap">${JSON.stringify({ imports })}</script>`)
    .replace(/(name="version" content=")/, `$1${v}`)
    .replace(/((?:href|src)="(?:css|js|vendor)\/[^"?]+)"/g, `$1?v=${v}"`);
  return { 'index.html': html, 'version.json': `${JSON.stringify({ v })}\n` };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) for (const [f, text] of Object.entries(stamped())) writeFileSync(root + f, text);
