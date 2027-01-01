// 連線階段：把「單機」「房主」「來賓」三種情況包成同一個介面，畫面只需要跟它打交道。
// 房主的 Peer ID 就是房號，公共伺服器保證同一個 ID 只有一個人能用，所以不會出現兩個房主。

import { PEER_OPTIONS, ROOM_PREFIX, PROTOCOL } from './config.js';
import { Room } from './room.js';

const PING_MS = 4000;
const DEAD_MS = 14000;

const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const digest = async (text) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))).slice(0, 20);

/** 房號是 4 位數字，第一位不會是 0 */
export const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 9000 + 1000);
export const cleanCode = (v) => String(v ?? '').replace(/\D/g, '').slice(0, 4);
/** 邀請連結裡的房號，格式不對就當作沒有 */
export const invitedCode = (hash) => /^#(\d{4})$/.exec(hash)?.[1] ?? '';

const store = {
  get(area, key) { try { return JSON.parse(area.getItem(key)); } catch { return null; } },
  set(area, key, v) { try { area.setItem(key, JSON.stringify(v)); } catch { /* 無痕模式或空間不足時就不存檔 */ } },
  del(area, key) { try { area.removeItem(key); } catch { /* 同上 */ } },
};

/** 上一次玩到一半的局，給首頁的「繼續」按鈕用 */
export function lastSession() {
  const tab = store.get(sessionStorage, 'tycoon.session');
  if (tab) return { ...tab, sameTab: true };
  const last = store.get(localStorage, 'tycoon.last');
  return last && Date.now() - last.at < 6 * 3600e3 ? last : null;
}

export class Session extends EventTarget {
  constructor() {
    super();
    this.status = 'idle';
    this.view = null;
    this.game = null;
    this.chat = [];
    this.conns = new Map(); // 房主端：cid -> DataConnection
  }

  fire(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  on(type, fn) { this.addEventListener(type, (e) => fn(e.detail)); }

  get isHost() { return !!this.room; }
  get online() { return this.kind !== 'local'; }

  setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    this.fire('status', status);
  }

  remember() {
    const data = { code: this.code, kind: this.kind, secret: this.secret, name: this.name, at: Date.now() };
    store.set(sessionStorage, 'tycoon.session', data);
    store.set(localStorage, 'tycoon.last', data);
  }

  forget() {
    store.del(sessionStorage, 'tycoon.session');
    store.del(localStorage, 'tycoon.last');
    if (this.code) store.del(localStorage, `tycoon.room.${this.code}`);
  }

  /* ---------- 開始 ---------- */

  async open(kind, { code, name, secret }) {
    Object.assign(this, { kind, code: code || newCode(), name, secret: secret || hex(random(16)) });
    if (kind === 'local') {
      this.cid = 'local';
      this.startRoom();
      this.setStatus('online');
      this.remember();
      return;
    }
    if (!window.isSecureContext) throw new Error('連線和語音需要用 https 網址開啟');
    if (!window.RTCPeerConnection || !window.Peer) throw new Error('這個瀏覽器不支援連線功能');
    this.cid = await digest(this.secret);
    this.setStatus('connecting');
    try {
      if (kind === 'host') await (code ? this.openHost() : this.openNewRoom());
      else await this.openGuest();
    } catch (e) {
      this.close();
      throw e;
    }
    this.remember();
  }

  startRoom(data) {
    this.room = new Room({
      code: this.code,
      host: this.cid,
      emit: (msg, cid) => this.deliver(msg, cid),
      save: (dump) => store.set(localStorage, `tycoon.room.${this.code}`, dump),
    });
    const saved = data ?? store.get(localStorage, `tycoon.room.${this.code}`);
    if (saved) this.room.restore(saved);
    this.room.join(this.cid, this.name, this.peer?.id ?? null);
  }

  deliver(msg, cid) {
    // 給自己的也複製一份，避免畫面和裁判共用同一個物件
    if (!cid || cid === this.cid) this.receive(structuredClone(msg));
    for (const [id, conn] of this.conns) if ((!cid || cid === id) && conn.open) conn.send(msg);
  }

  newPeer(id) {
    return new Promise((resolve, reject) => {
      const peer = id ? new window.Peer(id, PEER_OPTIONS) : new window.Peer(PEER_OPTIONS);
      const timer = setTimeout(() => fail({ type: 'timeout' }), 15000);
      const fail = (e) => { clearTimeout(timer); peer.destroy(); reject(e); };
      peer.once('error', fail);
      peer.once('open', () => {
        clearTimeout(timer);
        peer.off('error', fail);
        resolve(peer);
      });
    });
  }

  /** 和牽線伺服器斷線時（不影響已經連好的人）慢慢重試 */
  keepSignal(peer) {
    let wait = 1000;
    peer.on('open', () => { wait = 1000; });
    peer.on('disconnected', () => {
      if (peer.destroyed || this.peer !== peer) return;
      setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, wait);
      wait = Math.min(wait * 2, 30000);
    });
  }

  /* ---------- 房主 ---------- */

  /** 開新房間：四位數的房號可能剛好有人在用，換一個再試 */
  async openNewRoom() {
    for (let tries = 0; ; tries++) {
      store.del(localStorage, `tycoon.room.${this.code}`); // 以前玩過同號的房間，不要接著那一局
      try { await this.openHost(); return; } catch (e) {
        if (e.type !== 'unavailable-id' || tries >= 9) throw e;
        this.code = newCode();
      }
    }
  }

  async openHost(data) {
    try {
      this.peer = await this.newPeer(ROOM_PREFIX + this.code);
    } catch (e) {
      throw Object.assign(new Error(e.type === 'unavailable-id' ? '這個房號正在使用中' : '連不上配對伺服器，請檢查網路'), { type: e.type });
    }
    const { peer } = this;
    this.keepSignal(peer);
    peer.on('connection', (conn) => this.welcomeGuest(conn));
    peer.on('error', (e) => {
      // 離線太久，房間已經被別人接手：改用來賓身分回去
      if (e.type === 'unavailable-id' && this.peer === peer) this.demote();
    });
    this.startRoom(data);
    this.startHeartbeat();
    this.setStatus('online');
    this.fire('peer', peer);
  }

  welcomeGuest(conn) {
    let cid = null;
    conn.lastSeen = Date.now();
    const drop = () => {
      if (cid && this.conns.get(cid) === conn) {
        this.conns.delete(cid);
        this.room?.leave(cid);
      }
    };
    const greet = setTimeout(() => { if (!cid) conn.close(); }, 10000);
    conn.on('data', async (msg) => {
      conn.lastSeen = Date.now();
      if (!msg || typeof msg !== 'object' || !this.room) return;
      if (msg.t === 'ping') { conn.send({ t: 'pong' }); return; }
      if (msg.t === 'hello' && !cid) {
        clearTimeout(greet);
        if (msg.v !== PROTOCOL) { conn.send({ t: 'refused', text: '遊戲版本不同，請重新整理頁面' }); return; }
        if (typeof msg.secret !== 'string' || msg.secret.length < 16) return;
        cid = await digest(msg.secret);
        const old = this.conns.get(cid);
        this.conns.set(cid, conn);
        if (old && old !== conn) old.close();
        try {
          this.room.join(cid, msg.name, conn.peer);
        } catch (e) {
          this.conns.delete(cid);
          conn.send({ t: 'refused', text: e.message });
        }
        return;
      }
      if (!cid) return;
      if (msg.t === 'bye') {
        this.conns.delete(cid);
        this.room.leave(cid, true);
        conn.close();
      } else this.room.handle(cid, msg);
    });
    conn.on('close', drop);
    conn.on('error', drop);
    conn.dropNow = () => { drop(); conn.close(); };
  }

  demote() {
    this.room?.close();
    this.room = null;
    this.conns.clear();
    this.kind = 'guest';
    this.remember();
    this.peer?.destroy();
    this.peer = null;
    this.setStatus('lost');
    this.retry();
  }

  /* ---------- 來賓 ---------- */

  async openGuest() {
    try {
      this.peer = await this.newPeer();
    } catch {
      throw new Error('連不上配對伺服器，請檢查網路');
    }
    this.keepSignal(this.peer);
    await this.dial();
    this.startHeartbeat();
    this.fire('peer', this.peer);
  }

  dial() {
    return new Promise((resolve, reject) => {
      const { peer } = this;
      const conn = peer.connect(ROOM_PREFIX + this.code, { reliable: true });
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        peer.off('error', onError);
        if (error) { conn.close(); reject(new Error(error)); } else resolve();
      };
      const onError = (e) => { if (e.type === 'peer-unavailable') finish('找不到這個房間，請確認房號'); };
      const timer = setTimeout(() => finish('連不到房主，可能是其中一方的網路擋住了直接連線'), 15000);
      peer.on('error', onError);
      conn.lastSeen = Date.now();
      conn.on('open', () => conn.send({ t: 'hello', v: PROTOCOL, secret: this.secret, name: this.name }));
      conn.on('data', (msg) => {
        conn.lastSeen = Date.now();
        if (msg?.t === 'refused') { finish(String(msg.text)); return; }
        if (msg?.t === 'welcome') {
          this.conn = conn;
          this.setStatus('online');
          finish();
        }
        if (this.conn === conn && msg?.t !== 'pong') this.receive(msg);
      });
      const lost = () => {
        finish('連線中斷');
        if (this.conn !== conn) return;
        this.conn = null;
        this.setStatus('lost');
        this.retry();
      };
      conn.on('close', lost);
      conn.on('error', lost);
      conn.dropNow = () => { conn.close(); lost(); };
    });
  }

  async retry() {
    clearTimeout(this.retryTimer);
    if (this.ended || this.room || this.takingOver || this.conn) return;
    try {
      if (!this.peer || this.peer.destroyed) {
        this.peer = await this.newPeer();
        this.keepSignal(this.peer);
        this.fire('peer', this.peer);
      }
      if (this.ended || this.takingOver) return;
      await this.dial();
      this.startHeartbeat();
    } catch {
      this.retryTimer = setTimeout(() => this.retry(), 3000);
    }
  }

  /** 房主離線時，由這位玩家接手主持 */
  async takeover() {
    if (this.room || !this.view || this.takingOver) return;
    this.takingOver = true;
    clearTimeout(this.retryTimer);
    this.peer?.destroy();
    this.peer = null;
    const data = { ...this.view, game: this.game, seq: this.seq, chat: this.chat };
    try {
      await this.openHost(data);
      this.kind = 'host';
      this.remember();
    } catch (e) {
      this.setStatus('lost');
      throw new Error(e.type === 'unavailable-id' ? '已經有人接手，或原房主的位置還沒釋出，正在重新連線' : e.message);
    } finally {
      this.takingOver = false;
      if (!this.room) this.retry();
    }
  }

  /* ---------- 共用 ---------- */

  startHeartbeat() {
    clearInterval(this.beat);
    let last = Date.now();
    this.beat = setInterval(() => {
      const now = Date.now();
      const all = this.room ? [...this.conns.values()] : this.conn ? [this.conn] : [];
      const slept = now - last > PING_MS * 2; // 分頁剛從背景醒來，先給對方機會回應
      last = now;
      for (const c of all) {
        if (slept) c.lastSeen = now;
        else if (now - c.lastSeen > DEAD_MS) { c.dropNow(); continue; }
        if (!this.room && c.open) c.send({ t: 'ping' });
      }
    }, PING_MS);
  }

  send(msg) {
    if (this.room) this.room.handle(this.cid, msg);
    else if (this.conn?.open) this.conn.send(msg);
    else this.fire('error', '目前離線，正在重新連線');
  }

  receive(msg) {
    switch (msg.t) {
      case 'welcome':
        this.view = msg.view;
        this.game = msg.state;
        this.seq = msg.seq;
        this.chat = msg.chat;
        this.fire('welcome');
        break;
      case 'room':
        this.view = msg.view;
        this.fire('room');
        break;
      case 'game':
        this.view = msg.view;
        this.game = msg.state;
        this.seq = msg.seq;
        this.fire('game', { state: msg.state, events: msg.events });
        break;
      case 'chat':
        this.chat = [...this.chat, msg.entry].slice(-60);
        this.fire('chat', msg.entry);
        break;
      case 'lobby':
        this.game = null;
        this.fire('lobby');
        break;
      case 'error': this.fire('error', String(msg.text)); break;
      case 'kicked':
        this.forget();
        this.close();
        this.fire('kicked');
        break;
      default:
    }
  }

  leave() {
    if (this.conn?.open) this.conn.send({ t: 'bye' });
    this.forget();
    // 讓「再見」有時間送出去
    setTimeout(() => this.close(), 200);
  }

  close() {
    this.ended = true;
    clearInterval(this.beat);
    clearTimeout(this.retryTimer);
    this.room?.close();
    this.room = null;
    this.peer?.destroy();
    this.setStatus('closed');
  }
}
