// 每個事件的動畫長度（毫秒）。房主用它決定電腦何時出手，畫面用它播放動畫，兩邊才會同步。

const FIXED = {
  dice: 1500, card: 2800, gain: 650, pay: 800, jail: 1100, buy: 750, build: 950, bankrupt: 1500, item: 1200, blocked: 700,
  free: 700, freed: 400, speeding: 900, sold: 900, deal: 900, nodeal: 500, turn: 350, round: 0, offer: 200, auction: 500,
};
export const STEP_MS = 230;

export function eventMs(e) {
  if (e.t === 'move') return e.fly ? 1000 : e.path.length * STEP_MS + 200;
  return FIXED[e.t] ?? 200;
}
export const eventsMs = (events) => events.reduce((n, e) => n + eventMs(e), 0);
