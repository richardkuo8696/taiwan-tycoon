// 房間：只在房主（或單機）那一端執行，是唯一的裁判。
// 所有人（包含房主自己）都透過 handle(cid, msg) 送出請求，這裡驗證後再把結果廣播出去。

import { MODES, MAPS, DEFAULT_MAP, TOKENS, COLORS, MAX_PLAYERS } from './data.js';
import { newGame, act, actor, RuleError } from './engine.js';
import { decide } from './bot.js';
import { eventsMs } from './timing.js';

const MAX_MEMBERS = 16;
const OFFLINE_GRACE = 10000;
const BOT_NAMES = ['土豆伯', '小美老師', '金店老闆娘', '鐵路迷阿德', '夜市王姊', '里長伯', '早餐店阿姨', '海產攤大哥', '便當妹', '釣蝦場老闆'];

export const cleanText = (v, max) => (typeof v === 'string' ? [...v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, ' ').trim()].slice(0, max).join('') : '');
const clampInt = (v, lo, hi, fallback) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback);

export function cleanSettings(raw, base) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const type = ['last', 'rounds', 'wealth'].includes(r.win?.type) ? r.win.type : base.win.type;
  const win = { type };
  if (type === 'rounds') win.value = clampInt(r.win?.value, 3, 60, 12);
  if (type === 'wealth') win.value = clampInt(r.win?.value, 15000, 200000, 25000);
  const flag = (k) => (typeof r[k] === 'boolean' ? r[k] : base[k]);
  return {
    map: Object.hasOwn(MAPS, r.map) ? r.map : base.map ?? DEFAULT_MAP,
    win,
    startCash: clampInt(r.startCash, 5000, 50000, base.startCash),
    items: flag('items'),
    freeBuild: flag('freeBuild'),
    auction: flag('auction'),
    teams: flag('teams'),
    timer: [0, 30, 60, 90].includes(r.timer) ? r.timer : base.timer,
  };
}

export class Room {
  /** emit(msg, cid?)：沒給 cid 就是廣播 */
  constructor({ code, host, emit, save, rng = Math.random }) {
    Object.assign(this, { code, host, emit, save, rng });
    this.members = [];
    this.seats = [];
    this.nextSeat = 1;
    this.mode = 'classic';
    this.settings = cleanSettings({}, MODES.classic.settings);
    this.game = null;
    this.seq = 0;
    this.chat = [];
    this.deadline = 0;
    this.rates = new Map();
    this.timers = [];
  }

  /* ---------- 存檔與接手 ---------- */

  dump() {
    const { code, host, members, seats, nextSeat, mode, settings, game, seq, chat } = this;
    return { code, host, members, seats, nextSeat, mode, settings, game, seq, chat };
  }

  restore(data) {
    for (const k of ['members', 'seats', 'nextSeat', 'mode', 'settings', 'game', 'seq', 'chat']) this[k] = structuredClone(data[k]);
    const now = Date.now();
    this.members.forEach((m) => { m.online = m.cid === this.host; m.offlineAt = now; m.mic = false; });
    this.schedule(0);
  }

  close() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.closed = true;
  }

  /* ---------- 對外的樣子 ---------- */

  view() {
    return {
      code: this.code,
      host: this.host,
      mode: this.mode,
      settings: this.settings,
      nextSeat: this.nextSeat,
      seats: this.seats,
      members: this.members,
      playing: !!this.game,
      timeLeft: this.deadline ? Math.max(0, this.deadline - Date.now()) : 0,
      timed: !!this.deadline,
    };
  }

  pushRoom() {
    this.emit({ t: 'room', view: this.view() });
    this.save?.(this.dump());
  }

  pushGame(events) {
    this.seq++;
    this.schedule(eventsMs(events));
    this.emit({ t: 'game', state: this.game, events, seq: this.seq, view: this.view() });
    this.save?.(this.dump());
  }

  say(entry) {
    this.chat.push(entry);
    this.chat = this.chat.slice(-60);
    this.emit({ t: 'chat', entry });
  }

  /* ---------- 進出房間 ---------- */

  member(cid) { return this.members.find((m) => m.cid === cid); }

  join(cid, name, peerId) {
    let m = this.member(cid);
    if (!m) {
      if (this.members.length >= MAX_MEMBERS) {
        const gone = this.members.find((x) => !x.online && !this.seats.some((s) => s.owner === x.cid));
        if (!gone) throw new RuleError('房間已經滿了');
        this.members = this.members.filter((x) => x !== gone);
      }
      m = { cid, name: cleanText(name, 10) || '旅客', mic: false };
      this.members.push(m);
      if (!this.game && this.seats.length < MAX_PLAYERS) this.addSeat({ name: m.name, owner: cid });
    }
    Object.assign(m, { online: true, peerId, offlineAt: 0 });
    this.emit({ t: 'welcome', view: this.view(), state: this.game, seq: this.seq, chat: this.chat }, cid);
    this.schedule(0);
    this.pushRoom();
  }

  leave(cid, forGood = false) {
    const m = this.member(cid);
    if (!m) return;
    m.online = false;
    m.mic = false;
    m.offlineAt = Date.now();
    if (forGood && !this.game) {
      this.seats = this.seats.filter((s) => s.owner !== cid);
      this.members = this.members.filter((x) => x !== m);
    }
    this.schedule(0);
    this.pushRoom();
  }

  addSeat({ name, owner = null }) {
    const free = (all, key) => all.find((v) => !this.seats.some((s) => s[key] === v));
    this.seats.push({
      id: `s${this.nextSeat++}`,
      name,
      owner,
      bot: owner === null,
      auto: false,
      missed: 0,
      token: free(Object.keys(TOKENS), 'token'),
      color: free(COLORS, 'color'),
      team: this.seats.filter((s) => s.team === 0).length > this.seats.length / 2 - 0.5 ? 1 : 0,
    });
  }

  /* ---------- 訊息 ---------- */

  handle(cid, msg) {
    if (!msg || typeof msg !== 'object' || !this.member(cid)) return;
    try {
      const fn = HANDLERS[msg.t];
      if (Object.hasOwn(HANDLERS, msg.t)) fn.call(this, cid, msg);
    } catch (e) {
      if (!(e instanceof RuleError)) console.error(e);
      this.emit({ t: 'error', text: e instanceof RuleError ? e.message : '發生錯誤，請再試一次' }, cid);
    }
  }

  apply(seatId, action) {
    const next = structuredClone(this.game);
    const events = act(next, seatId, action, this.rng);
    this.game = next;
    this.pushGame(events);
  }

  /** 安排電腦出手或倒數計時 */
  schedule(anim) {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.deadline = 0;
    const id = this.game && actor(this.game);
    if (!id || this.closed) return;
    const seat = this.seats.find((s) => s.id === id);
    const owner = this.member(seat.owner);
    const later = (ms, fn) => this.timers.push(setTimeout(fn, ms));
    const play = () => this.apply(id, decide(this.game, id, this.rng));

    if (seat.bot || seat.auto) later(anim + 700, play);
    else if (!owner?.online) later(Math.max(anim + 700, (owner?.offlineAt ?? 0) + OFFLINE_GRACE - Date.now()), play);
    else if (this.settings.timer) {
      const ms = anim + this.settings.timer * 1000;
      this.deadline = Date.now() + ms;
      later(ms, () => {
        seat.missed++;
        if (seat.missed >= 2) seat.auto = true;
        play();
      });
    }
  }
}

const need = (ok, msg) => { if (!ok) throw new RuleError(msg); };

const HANDLERS = {
  act(cid, { seat, action }) {
    need(this.game, '遊戲還沒開始');
    const s = this.seats.find((x) => x.id === seat);
    need(s && s.owner === cid, '這不是你的角色');
    this.apply(seat, action);
    s.missed = 0;
    if (s.auto) {
      s.auto = false;
      this.pushRoom();
    }
  },

  auto(cid, { seat, on }) {
    const s = this.seats.find((x) => x.id === seat);
    need(s && s.owner === cid, '這不是你的角色');
    s.auto = !!on;
    s.missed = 0;
    this.schedule(0);
    this.pushRoom();
  },

  addbot(cid) {
    need(cid === this.host && !this.game, '只有房主能加電腦');
    need(this.seats.length < MAX_PLAYERS, `最多 ${MAX_PLAYERS} 位玩家`);
    this.addSeat({ name: BOT_NAMES.find((n) => !this.seats.some((s) => s.name === n)) });
    this.pushRoom();
  },

  addlocal(cid, { name }) {
    need(!this.game, '遊戲已經開始了');
    need(this.seats.length < MAX_PLAYERS, `最多 ${MAX_PLAYERS} 位玩家`);
    this.addSeat({ name: cleanText(name, 10) || `玩家${this.seats.length + 1}`, owner: cid });
    this.pushRoom();
  },

  seat(cid, { id, name, token, team }) {
    const s = this.seats.find((x) => x.id === id);
    need(s && !this.game && (s.owner === cid || cid === this.host), '不能修改這位玩家');
    if (name !== undefined) s.name = cleanText(name, 10) || s.name;
    if (Object.hasOwn(TOKENS, token)) {
      const other = this.seats.find((x) => x.token === token);
      if (other && other !== s) {
        need(other.bot, '這個棋子有人選了');
        other.token = s.token;
      }
      s.token = token;
    }
    if (team === 0 || team === 1) s.team = team;
    this.pushRoom();
  },

  unseat(cid, { id }) {
    const s = this.seats.find((x) => x.id === id);
    need(s && !this.game && (s.owner === cid || cid === this.host), '不能移除這位玩家');
    this.seats = this.seats.filter((x) => x !== s);
    this.pushRoom();
  },

  sit(cid) {
    need(!this.game, '遊戲已經開始了');
    need(this.seats.length < MAX_PLAYERS, '座位滿了，你可以觀戰');
    this.addSeat({ name: this.member(cid).name, owner: cid });
    this.pushRoom();
  },

  mode(cid, { mode, settings }) {
    need(cid === this.host && !this.game, '只有房主能改規則');
    need(Object.hasOwn(MODES, mode), '沒有這個玩法');
    this.mode = mode;
    this.settings = cleanSettings({ map: this.settings.map, ...settings }, MODES[mode].settings);
    this.pushRoom();
  },

  start(cid) {
    need(cid === this.host && !this.game, '只有房主能開始');
    need(this.seats.length >= 2, '至少要兩位玩家，可以加入電腦');
    const order = [...this.seats];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (this.settings.teams) { // 兩隊穿插行動
      const [a, b] = [0, 1].map((t) => order.filter((s) => s.team === t));
      order.splice(0, order.length, ...a.flatMap((s, i) => (b[i] ? [s, b[i]] : [s])), ...b.slice(a.length));
    }
    this.game = newGame({ players: order, settings: structuredClone(this.settings) });
    this.seats.forEach((s) => { s.auto = false; s.missed = 0; });
    this.pushGame([{ t: 'start' }]);
  },

  lobby(cid) {
    need(cid === this.host, '只有房主能回到大廳');
    this.game = null;
    this.schedule(0);
    this.emit({ t: 'lobby' });
    this.pushRoom();
  },

  kick(cid, { cid: who }) {
    need(cid === this.host && who !== cid, '只有房主能請人離開');
    this.emit({ t: 'kicked' }, who);
    this.leave(who, true);
  },

  mic(cid, { on }) {
    this.member(cid).mic = !!on;
    this.pushRoom();
  },

  chat(cid, { text }) {
    const clean = cleanText(text, 200);
    if (!clean) return;
    const now = Date.now();
    const recent = (this.rates.get(cid) ?? []).filter((t) => now - t < 5000);
    need(recent.length < 8, '訊息傳太快了，休息一下');
    this.rates.set(cid, [...recent, now]);
    this.say({ cid, name: this.member(cid).name, color: this.seats.find((s) => s.owner === cid)?.color ?? null, text: clean });
  },
};
