// 語音通話：每兩個人之間各建一條 WebRTC 連線（mesh）。
// 進房時先送出靜音音軌，所以不開麥克風也聽得到別人；開麥時再把音軌換成真的麥克風。

import { Gate, Meter, farLevel, oneWindow } from './gate.js';

const win = oneWindow('tycoon.window', () => current?.applyAll());
let current = null;

export class Voice extends EventTarget {
  constructor(session) {
    super();
    this.session = session;
    current = this;
    this.calls = new Map(); // cid -> { call, audio, analyser, volume, muted }
    this.prefs = new Map(); // cid -> { volume, muted }
    this.micOn = false;
    this.micTrack = null;
    this.myPeer = null;
    session.on('peer', (peer) => this.attach(peer));
    session.on('room', () => this.sync());
    session.on('welcome', () => this.sync());
    this.timer = setInterval(() => this.sync(), 5000);
    this.unlock = () => {
      this.ctx?.resume();
      for (const c of this.calls.values()) if (c.audio.paused) c.audio.play().catch(() => {});
    };
    document.addEventListener('pointerdown', this.unlock);
    if (session.peer) this.attach(session.peer);
  }

  audioContext() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.silent = this.ctx.createMediaStreamDestination().stream.getAudioTracks()[0];
    }
    return this.ctx;
  }

  outgoing() {
    this.audioContext();
    return new MediaStream([this.micTrack ?? this.silent]);
  }

  attach(peer) {
    if (this.myPeer === peer) return;
    this.myPeer = peer;
    for (const cid of [...this.calls.keys()]) this.hangup(cid);
    peer.on('call', (call) => this.incoming(call, 0));
    this.sync();
    if (this.micOn) this.session.send({ t: 'mic', on: true });
  }

  /** 只接同房間的人打來的電話 */
  incoming(call, tries) {
    const m = this.session.view?.members.find((x) => x.peerId === call.peer && x.online);
    if (!m) {
      if (tries < 10) setTimeout(() => this.incoming(call, tries + 1), 1000);
      else call.close();
      return;
    }
    this.hangup(m.cid);
    call.answer(this.outgoing());
    this.track(m.cid, call);
  }

  sync() {
    const peer = this.myPeer;
    const { view } = this.session;
    if (!view || !peer?.open) return;
    const others = view.members.filter((m) => m.online && m.peerId && m.peerId !== peer.id);
    for (const [cid, c] of this.calls) if (!others.some((m) => m.cid === cid && m.peerId === c.call.peer)) this.hangup(cid);
    // 兩人之間固定由 ID 較大的一方撥號，才不會互打
    for (const m of others) {
      if (this.calls.has(m.cid) || peer.id < m.peerId) continue;
      const call = peer.call(m.peerId, this.outgoing());
      if (call) this.track(m.cid, call);
    }
  }

  track(cid, call) {
    const audio = new Audio();
    audio.autoplay = true;
    audio.setAttribute('playsinline', '');
    const c = { call, audio, analyser: null, since: Date.now() };
    this.calls.set(cid, c);
    const gone = () => { if (this.calls.get(cid) === c) this.hangup(cid); };
    call.on('stream', (stream) => {
      if (audio.srcObject === stream) return;
      audio.srcObject = stream;
      audio.play().catch(() => {});
      const ctx = this.audioContext();
      c.analyser = ctx.createAnalyser();
      c.analyser.fftSize = 512;
      c.source = ctx.createMediaStreamSource(stream);
      c.source.connect(c.analyser);
      this.applyPrefs(cid);
      this.changed();
    });
    call.on('close', gone);
    call.on('error', gone);
    // 一直接不通就放掉，讓 sync 重撥
    setTimeout(() => { if (this.calls.get(cid) === c && !audio.srcObject) gone(); }, 20000);
    this.swapTrack(c);
  }

  hangup(cid) {
    const c = this.calls.get(cid);
    if (!c) return;
    this.calls.delete(cid);
    c.source?.disconnect();
    c.audio.srcObject = null;
    c.call.close();
    this.changed();
  }

  swapTrack(c) {
    const sender = c.call.peerConnection?.getSenders().find((s) => s.track?.kind === 'audio' || !s.track);
    const want = this.micTrack ?? this.silent;
    if (sender && sender.track !== want) sender.replaceTrack(want).catch(console.warn);
  }

  /* ---------- 麥克風 ---------- */

  async setMic(on) {
    if (on && !this.micTrack) {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('這個瀏覽器不能使用麥克風');
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: 'all', noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        throw new Error(e.name === 'NotFoundError' ? '找不到麥克風' : '沒有麥克風權限，請在網址列旁允許使用麥克風');
      }
      this.audioContext().resume();
      [this.micTrack] = stream.getAudioTracks();
      this.micTrack.onended = () => { this.releaseMic(); this.setMic(false); };
      this.guard(this.micTrack);
    }
    if (!on) this.releaseMic(); // 關麥時真的放掉麥克風，錄音指示燈才會熄滅
    for (const c of this.calls.values()) this.swapTrack(c);
    if (this.micOn !== on) {
      this.micOn = on;
      this.session.send({ t: 'mic', on });
      this.changed();
    }
  }

  /** 看著大家的音量，把喇叭漏回麥克風的聲音擋下來 */
  guard(track) {
    try { this.meter = new Meter(this.ctx, track); } catch { /* 量不到就不擋，至少聲音會通 */ }
    const gate = new Gate();
    this.guardTimer = setInterval(() => {
      const mine = this.meter?.read() ?? null;
      const far = Math.max(0, ...[...this.calls.values()].map((c) => (c.audio.muted ? 0 : farLevel(c.call.peerConnection) * c.audio.volume)));
      const ok = win.active && (mine === null || gate.step(performance.now(), mine, far));
      if (track.enabled !== ok) track.enabled = ok;
    }, 40);
  }

  releaseMic() {
    clearInterval(this.guardTimer);
    this.meter?.stop();
    this.meter = null;
    this.micTrack?.stop();
    this.micTrack = null;
  }

  /* ---------- 每個人的音量 ---------- */

  pref(cid) { return this.prefs.get(cid) ?? { volume: 1, muted: false }; }

  setPref(cid, patch) {
    this.prefs.set(cid, { ...this.pref(cid), ...patch });
    this.applyPrefs(cid);
    this.changed();
  }

  applyPrefs(cid) {
    const c = this.calls.get(cid);
    if (!c) return;
    const p = this.pref(cid);
    c.audio.volume = p.volume;
    c.audio.muted = p.muted || !win.active;
  }

  applyAll() { for (const cid of this.calls.keys()) this.applyPrefs(cid); }

  /** 對方的語音是否接通 */
  connected(cid) { return !!this.calls.get(cid)?.audio.srcObject; }

  /** 0 到 1 的即時音量，用來顯示誰在說話 */
  level(cid) {
    const analyser = cid === this.session.cid ? this.meter?.node : this.calls.get(cid)?.analyser;
    if (!analyser) return 0;
    this.buffer ??= new Uint8Array(512); // 自己的比較長，只看前半
    analyser.getByteTimeDomainData(this.buffer);
    let sum = 0;
    for (const v of this.buffer) sum += ((v - 128) / 128) ** 2;
    return Math.min(1, Math.sqrt(sum / this.buffer.length) * 6);
  }

  changed() { this.dispatchEvent(new Event('change')); }

  close() {
    clearInterval(this.timer);
    document.removeEventListener('pointerdown', this.unlock);
    for (const cid of [...this.calls.keys()]) this.hangup(cid);
    this.releaseMic();
    this.ctx?.close();
  }
}
