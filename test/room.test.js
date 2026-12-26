import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, cleanText, cleanSettings } from '../js/room.js';
import { MODES } from '../js/data.js';
import { actor } from '../js/engine.js';

function setup() {
  const out = [];
  const room = new Room({ code: 'ABCDE', host: 'h', emit: (m, cid) => out.push({ ...structuredClone(m), cid }), rng: () => 0.3 });
  room.join('h', '房主', 'ph');
  room.join('g', '客人', 'pg');
  return { room, out, errors: () => out.filter((m) => m.t === 'error').map((m) => `${m.cid}:${m.text}`) };
}

test('加入、選棋子、開始', () => {
  const { room, errors } = setup();
  assert.equal(room.seats.length, 2);
  assert.notEqual(room.seats[0].token, room.seats[1].token);
  room.handle('g', { t: 'start' });
  room.handle('g', { t: 'addbot' });
  room.handle('g', { t: 'unseat', id: 's1' });
  room.handle('g', { t: 'mode', mode: 'quick' });
  assert.equal(errors().length, 4);
  assert.equal(room.game, null);
  room.handle('h', { t: 'addbot' });
  room.handle('h', { t: 'start' });
  assert.equal(room.game.players.length, 3);
  room.close();
});

test('只能操作自己的角色', () => {
  const { room, errors } = setup();
  room.handle('h', { t: 'start' });
  const id = actor(room.game);
  const owner = room.seats.find((s) => s.id === id).owner;
  const other = owner === 'h' ? 'g' : 'h';
  room.handle(other, { t: 'act', seat: id, action: { type: 'roll' } });
  assert.equal(errors().length, 1);
  assert.equal(room.seq, 1);
  room.handle(owner, { t: 'act', seat: id, action: { type: 'roll' } });
  assert.equal(room.seq, 2);
  room.close();
});

test('陌生人和怪訊息不會有作用', () => {
  const { room, errors } = setup();
  const before = JSON.stringify(room.dump());
  for (const m of [null, 'x', {}, { t: 'constructor' }, { t: '__proto__' }, { t: 'act' }, { t: 'seat', id: 's9' }]) room.handle('g', m);
  room.handle('stranger', { t: 'chat', text: 'hi' });
  assert.equal(JSON.stringify(room.dump()), before);
  assert.ok(errors().every((e) => !e.includes('發生錯誤')));
  room.close();
});

test('斷線重連拿回原本的角色，觀戰者可在開局後加入', () => {
  const { room, out } = setup();
  room.handle('h', { t: 'start' });
  room.leave('g');
  assert.equal(room.member('g').online, false);
  room.join('g', '客人', 'pg2');
  assert.equal(room.member('g').online, true);
  assert.equal(room.seats.filter((s) => s.owner === 'g').length, 1);
  room.join('w', '觀眾', 'pw');
  assert.equal(room.seats.length, 2);
  assert.ok(out.find((m) => m.t === 'welcome' && m.cid === 'w').state);
  room.close();
});

test('另一位玩家可以用看得到的資料接手主持', () => {
  const { room } = setup();
  room.handle('h', { t: 'start' });
  const data = { ...room.view(), game: structuredClone(room.game), seq: room.seq, chat: room.chat };
  room.close();
  const next = new Room({ code: 'ABCDE', host: 'g', emit() {} });
  next.restore(data);
  next.join('g', '客人', 'new');
  assert.deepEqual(next.game, room.game);
  assert.equal(next.member('h').online, false);
  assert.equal(next.member('g').online, true);
  next.close();
});

test('文字和設定會被清理', () => {
  assert.equal(cleanText('  a\u202eb\n', 10), 'a b');
  assert.equal(cleanText({}, 5), '');
  assert.equal([...cleanText('😀'.repeat(20), 10)].length, 10);
  const s = cleanSettings({ startCash: 1e9, win: { type: 'rounds', value: -3 }, timer: 7, items: 'yes' }, MODES.classic.settings);
  assert.deepEqual(s, { map: 'taiwan', win: { type: 'rounds', value: 3 }, startCash: 50000, items: false, freeBuild: false, auction: true, teams: false, timer: 60 });
});

test('十個人都能入座，棋子、顏色和電腦名字都不重複，第十一個人只能觀戰', () => {
  const { room, errors } = setup();
  for (let i = 0; i < 6; i++) room.join(`x${i}`, `朋友${i}`, `p${i}`);
  for (let i = 0; i < 2; i++) room.handle('h', { t: 'addbot' });
  assert.equal(room.seats.length, 10);
  for (const key of ['token', 'color', 'name']) assert.equal(new Set(room.seats.map((s) => s[key]).filter(Boolean)).size, 10, key);
  room.handle('h', { t: 'addbot' });
  assert.equal(errors().length, 1);
  room.join('late', '晚到', 'pl');
  assert.equal(room.seats.length, 10);
  assert.ok(room.member('late'));
  room.handle('h', { t: 'start' });
  assert.equal(room.game.players.length, 10);
  room.close();
});

test('一個人配九位電腦，每位電腦都有自己的名字', () => {
  const { room } = setup();
  room.handle('g', { t: 'unseat', id: 's2' });
  for (let i = 0; i < 9; i++) room.handle('h', { t: 'addbot' });
  assert.equal(new Set(room.seats.map((s) => s.name).filter(Boolean)).size, 10);
  room.close();
});
