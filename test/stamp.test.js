import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stamped } from '../tools/stamp.js';

test('版本號是最新的（改過檔案要執行 npm run stamp）', () => {
  for (const [f, text] of Object.entries(stamped())) assert.ok(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8') === text, `${f} 要重新執行 npm run stamp`);
});
