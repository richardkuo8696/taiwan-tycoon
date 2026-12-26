// 連線設定。預設使用 PeerJS 的公共伺服器牽線，遊戲資料和語音都走瀏覽器之間的 WebRTC。

const local = ['localhost', '127.0.0.1'].includes(location.hostname);
const signal = local && new URLSearchParams(location.search).get('signal'); // 開發時可用 ?signal=9000 連本機的 peerjs-server

export const PEER_OPTIONS = {
  debug: 1,
  ...(signal ? { host: 'localhost', port: Number(signal), path: '/', secure: false } : {}),
  // 若有人的網路連不起來（常見於公司、學校、部分行動網路），在這裡換成自己的 TURN 伺服器：
  // config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'turn:...', username: '...', credential: '...' }] },
};

export const ROOM_PREFIX = 'tw-tycoon-v1-';
export const PROTOCOL = 1;
