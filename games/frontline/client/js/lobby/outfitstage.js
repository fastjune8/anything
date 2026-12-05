// 보관함의 외형 화면: 게임 안과 똑같은 캐릭터를 세워 두고 고른 옷과 총을 보여 준다
import { loadout, outfit, gunSkin } from '../loadout.js';
import { createCharStage } from '../lobbychar.js';
import { $ } from '../util.js';
import { locker } from './ui.js';

let stage = null;
try { stage = createCharStage($('pCanvas'), $('oStage'), 1); } catch (e) { console.warn('로비 캐릭터 3D 를 쓸 수 없습니다', e); }
export function renderOutfitStage() {
  const on = locker.kit === 'outfit' && !!stage;
  $('oStage').hidden = !on;
  if (!stage) return;
  const wid = loadout.wire[0].id;
  stage.show(on ? [{ el: $('oFig'), outfit: outfit.choice, weapon: wid, skin: gunSkin.choice[wid], yaw: 0.12, k: 1.9 }] : []);
}
