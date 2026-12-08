// 방 전환/연결 종료 시 재사용 가능한 풀을 비운다. 실제 페이지 종료에만 GPU/Audio 자산 해제.
import { clearWeaponFx, clearGrenades, disposeFx } from './fx.js';
import { clearMuzzleFx, disposeMuzzleFx } from './muzzlefx.js';
import { clearDashFx, disposeDashFx } from './dashfx.js';
import { skillVfx, vfx, powerVfx, sigVfx } from './vfx.js';
import { clearPowers } from './powers.js';
import { clearCombatFeedback } from './hud.js';
import { clearFeedback } from './feedback.js';
import { sfx } from './sfx.js';
export function clearCombatFx() {
  clearWeaponFx(); clearGrenades(); clearMuzzleFx(); clearDashFx();
  skillVfx.clear(); powerVfx.clear(); sigVfx.clear(); clearPowers(); vfx.clear(); clearFeedback(); clearCombatFeedback(); sfx.stopAll();
}
let disposed = false;
export function disposeCombatFx() {
  if (disposed) return;
  disposed = true; clearCombatFx(); disposeFx(); disposeMuzzleFx(); disposeDashFx();
  skillVfx.dispose(); powerVfx.dispose(); sigVfx.dispose(); vfx.dispose(); sfx.dispose();
}
