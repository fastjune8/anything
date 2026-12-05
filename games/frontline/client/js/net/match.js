// 경기 상태 시작·갱신 (welcome · 다음 경기)
import { game } from '../state.js';
import { setZones } from '../hud.js';
import { world, setWindowStates } from '../scene.js';
import { $ } from '../util.js';
import { setDisplay } from '../dom.js';

export function startMatchState(m) {
  world.setConsoleStates(m.brokenConsoles||[]);
  setWindowStates(m.brokenWindows||[]);
  game.matchState = 'playing'; game.goal = m.goal; game.teamScores = m.sc || [0, 0];
  game.endsAt = performance.now() + (m.left || 0); game.overtime = !!m.ot; game.respawn = m.respawn || game.respawn;
  game.end = null; game.death = null; game.rematch = null;
  game.dom = m.dom ? { pts: m.dom.pts } : null;
  setZones(m.dom ? m.dom.zones.map(([id, name, x, z, r, y = 0, height = 4, below = 1]) => ({ id, name, x, z, r, y, height, below })) : []);
}
export const setText = (id, v) => { $(id).textContent = v; setDisplay($(id), !!v); };
