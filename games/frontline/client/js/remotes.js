// 다른 플레이어(사람/봇): 스냅샷 보간, 3인칭 모델·애니메이션, 상태 연출(슬라이딩·넘어짐·투명·부활 보호·등장), 이름표
//   네트워크: 서버는 30Hz 로 위치를 보낸다. 받은 스냅샷을 버퍼에 쌓고, 서버 시각보다 0.1초 앞(clock.render)을 두 스냅샷 사이로 보간해 그린다
//   → 끊김 없이 부드럽고, 그 vt 를 입력에 붙여 보내면 서버가 같은 순간으로 되감아 판정한다 (오버워치·CS 와 같은 방식)
//   모델: 캐릭터 glb(charassets.js) + TPAnimator. 불러오지 못하면 상자 병사
import { sfx } from './sfx.js';
import { MAX_HP } from '/shared/constants.js';
import { WEAPONS } from '/shared/weapons.js';
import { PF } from '/shared/sim/config.js';
import { paintGun } from './gunpaint.js';
import { worldMuzzle } from './muzzlefx.js';
import { isAlly } from './state.js';
import { V3, MODE_CFG } from './util.js';
import { setOutfit } from './outfit.js';
import { unpackOutfit } from '/shared/cosmetics.js';
import { TEAM_COLORS, extras, paintBody } from './remotes/rig.js';
import { remotes, rigs } from './remotes/state.js';
export { remotes } from './remotes/state.js';
export { RIFLE_INDEX, liveTargets, cullRemoteShadows, updateRemotes } from './remotes/draw.js';

export function addRemote(info) {
  let r = remotes.get(info.id);
  if (!r) {
    const rig = rigs.find(x => !x.used);
    if (!rig) return null;
    rig.used = true; extras(rig);
    if(rig.anim)rig.anim.resetSlide();
    r = {
      id: info.id, rig, name: '', bot: false, alive: false, hasPos: false, buf: [], renderTick: null,
      pos: new V3(), vel: new V3(), yaw: 0, pitch: 0, crouch: 0, flags: 0, weapon: 0, hp: MAX_HP, team: -1,
      deadT: 0, stepDist: 0, adsT: 0, shots: 0, reload: null, slideK: 0, stunK: 0, introT: 0, hook: null, shotAt: -1e9,
    };
    remotes.set(info.id, r);
  }
  r.name = info.name; r.bot = !!info.bot; r.alive = !!info.alive; r.lvl = info.lvl || 0;
  r.lo = Array.isArray(info.lo) ? info.lo : null;
  const ck = JSON.stringify(info.ck ?? null);
  if (r.rig.outfit && r.rig.ck !== ck) { setOutfit(r.rig.outfit, unpackOutfit(info.ck)); r.rig.ck = ck; }
  if (info.gs) r.rig.guns.forEach((g, i) => paintGun(g, info.gs[WEAPONS[i].id])); // 그 사람이 고른 총기 스킨 (없으면 원래 색)
  if (typeof info.hp === 'number') r.hp = info.hp;
  r.team = info.team ?? -1;
  if (MODE_CFG.teams) {
    const [uniform, vest] = isAlly(r.team) ? TEAM_COLORS.ally : TEAM_COLORS.foe;
    if (r.rig.anim) paintBody(r.rig, uniform);
    else { r.rig.soldier.mats.uniform.color.setHex(uniform); r.rig.soldier.mats.vest.color.setHex(vest); }
  }
  r.rig.tagKey = '';
  return r;
}
export function removeRemote(id) {
  sfx.stopGroup(`reload:${id}`);
  const r = remotes.get(id);
  if (!r) return;
  const rig = r.rig;
  rig.used = false; rig.soldier.root.visible = false; rig.flash.visible = false; rig.bar.visible = false; rig.tagKey = '';
  rig.bubble.visible = false; rig.rope.visible = false;
  remotes.delete(id);
}
export function clearRemotes() { for (const id of [...remotes.keys()]) removeRemote(id); }

// ───── 스냅샷 ─────
// row = [id, x, y, z, yaw, pitch, flags, 무기번호, hp, 앉은 정도, vx, vy, vz]
export function onSnapshot(n, rows) {
  const seen = new Set();
  for (const a of rows) {
    const r = remotes.get(a[0]);
    if (!r) continue;
    seen.add(r.id);
    r.buf.push({ n, x: a[1], y: a[2], z: a[3], yaw: a[4], pitch: a[5], f: a[6], w: a[7], hp: a[8], c: a[9], vx: a[10], vy: a[11], vz: a[12] });
    if (r.buf.length > 30) r.buf.shift();
    if (!r.hasPos) { r.hasPos = true; r.pos.set(a[1], a[2], a[3]); r.yaw = a[4]; }
  }
}
export function remoteSpawn(id, p, yaw) {
  sfx.stopGroup(`reload:${id}`);
  const r = remotes.get(id);
  if (!r) return;
  r.alive = true; r.hasPos = true; r.deadT = 0; r.hp = MAX_HP; r.buf.length = 0; r.pos.fromArray(p); r.yaw = yaw; r.reload = null; r.flags = PF.protect | PF.intro; r.introT = 0;
  r.renderTick = null; r.firePrep = null; r.fireEffects = [];
  if(r.rig.anim)r.rig.anim.resetSlide();
}
export function remoteDied(id) { const r = remotes.get(id); if (r) { r.alive = false; r.hp = 0; r.reload = null; r.hook = null; r.firePrep = null; r.fireEffects = []; } }
export function remoteFired(r) { r.firePrep = null; if (r.reload && r.reload.shell) r.reload = null; r.endAt = 0; r.shots++; r.shotAt = performance.now(); r.flags &= ~PF.protect; }
// 다른 플레이어의 총구 화염: 보이는 총의 총구에서, 첫 탄이 날아가는 방향으로. 새 화염을 못 쓰면 예전 화염
const _mo = new V3(), _md = new V3();
export function remoteMuzzle(r, e) {
  const end = e.l[0];
  if (end) {
    _mo.fromArray(e.o); _md.set(end[0], end[1], end[2]).sub(_mo).normalize();
    const g = r.rig.guns[e.w];
    if (g && g.group.visible && r.rig.soldier.root.visible) g.group.localToWorld(_mo.set(0, g.rigidParts ? g.barrelY : 0, g.muzzleZ - (g.rigidParts ? 0 : 0.05)));
    else _mo.addScaledVector(_md, 0.6);
    if (worldMuzzle(_mo, _md, 1.3)) return;
  }
  if (end) r.rig.flash.position.copy(_mo);
  else r.rig.flash.position.fromArray(e.o);
  r.rig.flashT = 0.05;
}
export function remoteReload(r, wi, total) { r.firePrep = null; const w = WEAPONS[wi]; if (!w) return; r.endAt = 0; r.reload = { start: performance.now(), total: total || w.reload, wi, shell: !!w.shell }; }
export function remoteHook(id, p) { const r = remotes.get(id); if (r) r.hook = new V3().fromArray(p); }
