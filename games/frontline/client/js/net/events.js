// 경기 중 사건(ev 묶음) 처리: 소리 · 이펙트 · 알림
import { getSkill } from '/shared/skills.js';
import { WEAPONS } from '/shared/weapons.js';
import { reloadSoundSpec } from '../gunanim.js';
import { HEALTH } from '/shared/sim/config.js';
import { me, game, roster, isAlly } from '../state.js';
import { impact, addTracer, spawnGrenade, explode } from '../fx.js';
import { onKunaiEvent } from '../kunai.js';
import { castSkillFx, powerVfx, sigVfx } from '../vfx.js';
import { onPowerEvent, railShot, flameShot, remoteSkill, remoteHeat, feetFn, bleedSelf } from '../powers.js';
import { sigPulse } from '../feedback.js';
import { nameOf, killFeed, feedNote, hurt, showHit, damageNumber, rosterSet, applyKD, showDeath, banner } from '../hud.js';
import { remotes, addRemote, removeRemote, remoteFired, remoteMuzzle, remoteReload, remoteSpawn, remoteDied, remoteHook } from '../remotes.js';
import { onSound } from '../minimap.js';
import { world, breakWindow } from '../scene.js';
import { sfx, audioAt, otherAt, swingSound, reloadSoundAll } from '../sfx.js';
import { placeMe, teleport } from '../predict.js';
import { flinch } from '../recoil.js';
import { V3, START_AT, esc } from '../util.js';

const _v = new V3(), _w = new V3();
const CAST = { burst: 0x8dffb0, binary: 0xff62e0, slug: 0xffd27a, incendiary: 0xff7a1a, railgun: 0xff4a6a, roulette: 0xffc22e, launcher: 0x8dff5a, barrage: 0xff9a30, phase: 0x7a6aff };
const SIG_CAST = new Set(['adrenaline', 'burst', 'binary', 'slug', 'incendiary', 'railgun', 'roulette', 'launcher']); // 시전 연출은 sigfx.js 몫
const _m = new V3();

export function onEvent(e) {
  switch (e.e) {
    case 'glass': {
      if(breakWindow(e.id,e.d)){_v.fromArray(e.p);const a=audioAt(_v);sfx.glassBreak(a.dist,a.pan);}
      break;
    }
    case 'console': {
      if(world.breakConsole(e.id,false,e.p)){_v.fromArray(e.p);const a=audioAt(_v);sfx.powerFault(a.dist,a.pan);}
      break;
    }
    case 'spawn':
      if (e.id === me.id) {
        placeMe(e.p, e.y); me.hp = HEALTH.max; game.death = null;
        if (START_AT.length === 2 && !game.startedAt) teleport(START_AT[0], 0, START_AT[1]); // 스튜디오 "여기서 시작"
        game.startedAt = true;
      } else remoteSpawn(e.id, e.p, e.y);
      break;
    case 'pj': rosterSet(e.p); if (e.p.id !== me.id) addRemote(e.p); if (!e.p.bot) feedNote(`<span class="w">${esc(e.p.name)} 입장</span>`); break;
    case 'pl': { const p = roster.get(e.id); if (p && !p.bot) feedNote(`<span class="w">${esc(p.name)} 퇴장</span>`); roster.delete(e.id); removeRemote(e.id); break; }
    case 'prep': {
      const r = remotes.get(e.id);
      if (r) r.firePrep = e.t > 0 ? { wi: e.w, start: performance.now(), total: e.t } : null;
      break;
    }
    case 'shot': {
      const r = remotes.get(e.id);
      if (r && WEAPONS[e.w]?.id === 'revolver') {
        remoteFired(r); (r.fireEffects || (r.fireEffects = [])).push(() => drawShot(e, true));
      } else drawShot(e);
      break;
    }
    case 'mel': { const r = remotes.get(e.id); if (r) { r.meleeCut = e.cut === 1 ? 1 : 0; remoteFired(r); const a = otherAt(r.pos); swingSound(WEAPONS[r.weapon], a.att, a.pan, a.k); } break; }
    case 'rl': { const r = remotes.get(e.id); const w = WEAPONS[e.w]; if (r && w) { const a = otherAt(r.pos), total = e.t > 0 ? e.t : w.reload; reloadSoundAll(reloadSoundSpec(r.rig.guns[e.w],w), total, a.k, 0, `reload:${e.id}`, r.pos); remoteReload(r, e.w, total); if (getSkill(r.lo?.find(l => l?.id === w.id)?.skill)?.effect === 'fastreload') sigVfx.reloadSnap(_v.copy(r.pos).setY(r.pos.y + 1.15)); } break; }
    case 'rc': { sfx.stopGroup(`reload:${e.id}`); const r = remotes.get(e.id); if (r) r.reload = null; break; }
    case 'sk': {
      const r = remotes.get(e.id); if (!r && !e.p) break;
      if (e.p) _v.fromArray(e.p); else _v.copy(r.pos).setY(r.pos.y + 1);
      if (e.d) _w.fromArray(e.d); else _w.set(-Math.sin(r.yaw), 0, -Math.cos(r.yaw));
      const sk = r && remoteSkill(r)?.effect === e.k ? remoteSkill(r) : null;
      castSkillFx(e.k, { pos: _v, dir: _w, team: e.team ?? r?.team, id: e.id, on: e.on === 0 ? false : e.on === 1 ? true : undefined, dur: sk?.dur, dist: sk?.dist, at: feetFn(e.id) });
      if (CAST[e.k] && e.on !== 0 && e.k !== 'brace' && !SIG_CAST.has(e.k)) powerVfx.charge(_v, CAST[e.k]);
      if (e.k === 'phase' && r) powerVfx.phaseStart(e.id, r.pos, _w, isAlly(e.team ?? r.team), r.rig.soldier.root);
      const a = otherAt(_v); sfx.withVoice(null, _v, () => (e.on === 0 ? sfx.power(e.k === 'brace' ? 'unbrace' : 'off', 0, a.k) : sfx.skill(e.k, 0, a.k))); break;
    }
    case 'sw': { sfx.stopGroup(`reload:${e.id}`); const r = remotes.get(e.id); if (r) { r.weapon = e.w; r.reload = null; r.firePrep = null; } break; }
    case 'hook': { remoteHook(e.id, e.p); const r = remotes.get(e.id); if (r) sigVfx.grappleHook(_v.copy(r.pos).setY(r.pos.y + 1.3), _w.fromArray(e.p)); break; }
    case 'gl': spawnGrenade(e.id, e.o, e.v, e.team ?? remotes.get(e.by)?.team, e.by === me.id); if (e.by !== me.id) { const a = otherAt(_v.fromArray(e.o)); sfx.mech('pump', a.att, a.pan); } break;
    case 'boom': { explode(e.id, e.p, e.r, e.team, e.by === me.id); const a = audioAt(_v.fromArray(e.p)); sfx.boom(a.dist, a.pan); break; }
    case 'dmg': {
      if (e.to === me.id) {
        const src = remotes.get(e.from);
        me.hp = e.hp; hurt(e.d, src ? src.pos : null);
        if (e.k !== 'burn') { sfx.hurt(); flinch((Math.random() - 0.3) * 0.02, (Math.random() - 0.5) * 0.02); }
      } else {
        const r = remotes.get(e.to);
        if (r) { r.hp = e.hp; if (e.k !== 'bleed' && e.k !== 'burn') { _v.copy(r.pos); _v.y += 1.1; impact(_v, 6); } }
      }
      // 맞힘 표시는 서버가 피해를 확정했을 때만 낸다 (화면에서 먼저 내면 서버 판정과 어긋날 때 "맞았는데 피해가 없다"가 된다). 출혈의 지속 피해는 처치 때만
      // 뱅!: 이 스킬로 들어간 헤드샷은 머리에 붉은 별 섬광
      if (e.h && e.to !== me.id) {
        const bang = e.from === me.id ? me.lo[me.ps?.cur]?.skill?.effect === 'bang' : remoteSkill(remotes.get(e.from))?.effect === 'bang', v = remotes.get(e.to);
        if (bang && v) { sigVfx.bangHit(_v.copy(v.pos).setY(v.pos.y + 1.62)); if (e.from === me.id) sigPulse('bang'); }
      }
      if (e.from === me.id && e.to !== me.id) { damageNumber(e.d, !!e.h); if ((e.k !== 'bleed' && e.k !== 'burn') || e.hp <= 0) showHit(!!e.h, e.hp <= 0); }
      break;
    }
    case 'blk': damageNumber('보호', false); break;
    case 'kill': {
      sfx.stopGroup(e.v === me.id ? 'reload:self' : `reload:${e.v}`);
      applyKD(e.kd); if (e.sc) game.teamScores = e.sc;
      killFeed(e.k, e.v, e.w, e.how, e.as);
      if (e.as?.includes(me.id)) banner(`어시스트 · ${nameOf(e.v)}`, 'a');
      if (e.k === me.id && e.v !== me.id) sfx.kill();
      if (e.v === me.id) { me.alive = false; me.hp = 0; game.respawnAt = performance.now() + (e.rs || game.respawn) * 1000; showDeath(e); }
      else remoteDied(e.v);
      powerVfx.stopBurn(e.v);
      break;
    }
    case 'shove':
      if (e.id === me.id) { sfx.hurt(); flinch(0.06); }
      else { const r = remotes.get(e.id); if (r) { const a = otherAt(r.pos), by = e.by === me.id ? me.pos : remotes.get(e.by)?.pos; sfx.land(a.k / (1 + a.dist / 10), a.pan); sigVfx.shoveHit(_v.copy(r.pos).setY(r.pos.y + 1.2), by || null); } }
      break;
    case 'bleed': { if (e.id === me.id) { banner('출혈!', 'e'); bleedSelf(2); } else if (remotes.get(e.id)) sigVfx.bleedStart(e.id, feetFn(e.id), 2); break; }
    case 'brg': case 'burn': case 'kt': case 'kte': onPowerEvent(e); break; // 난사 · 화상 · 던진 단검 (powers.js)
    case 'dom': game.dom = { pts: e.pts }; game.teamScores = e.sc; break;
    case 'cap': {
      const z = game.zones[e.z], ours = e.team === me.team;
      banner(`${z ? z.id : ''} 거점 ${ours ? '점령!' : '을 빼앗겼다'}`, ours ? 'a' : 'e');
      feedNote(`<span class="${ours ? 'a' : 'e'}">${ours ? '아군' : '적'}이 ${z ? esc(z.name || z.id) : '거점'} 을 점령</span>`);
      if (ours) sfx.kill();
      break;
    }
    case 'contest': { const z = game.zones[e.z]; if (z && Math.hypot(me.pos.x - z.x, me.pos.z - z.z) < z.r + 12) banner(`${z.id} 거점 경합 중`, 'c'); break; }
    case 'ot': game.overtime = true; banner('연장전 — 점수가 갈리는 순간 끝납니다', 'c'); break;
    case 'snd': onSound(e); break;
    case 'ku': case 'kuh': case 'wtrip': case 'aenter': case 'aexit': case 'wslow': case 'wfx': case 'wcut': case 'kdash': onKunaiEvent(e); break; // 듀얼 쿠나이 (kunai.js)
  }
}

function drawShot(e, counted = false) {
  const w = WEAPONS[e.w]; if (!w) return;
  _v.fromArray(e.o); const a = otherAt(_v);
  sfx.withVoice(null, _v, () => {
    if (e.k === 'rail' || e.k === 'slug' || e.k === 'flame') sfx.power(e.k, 0, a.k); else if (e.k === 'roulette') sfx.power('lucky', 0, a.k);
    sfx.shot(w, a.dist, 0, a.k);
    if (w.bolt) sfx.mech('bolt', a.k, 0, 0.5, w.id);
    if (w.shell && !w.snd.pump) sfx.mech('pump', a.k, 0, 0.28, w.id);
  });
  sfx.stopGroup(`reload:${e.id}`);
  const r = remotes.get(e.id);
  const sk = getSkill(r?.lo?.find(l => l.id === w.id)?.skill);
  // 스킬별 사격 연출 (sigfx.js). 남의 총구는 눈 앞 0.6m 로 본다
  const eff = sk?.effect;
  if (e.l[0] || e.d) {
    _w.fromArray(e.l[0] || e.d); if (e.l[0]) _w.sub(_v); _w.normalize(); _m.copy(_v).addScaledVector(_w, .6);
    if (e.c && e.l[0]) { if (eff === 'backstep') sigVfx.empoweredShot(_m, new V3(e.l[0][0], e.l[0][1], e.l[0][2])); else sigVfx.chargedShot(_m, _w); }
    if (eff === 'overheat' && r) { if (remoteHeat(r, sk)) sigVfx.overheatVent(_m, _w); sigVfx.overheatShot(_m, _w, r.heat); }
    else if (eff === 'kickback' && r) sigVfx.kickbackShot(_m, _w, r.pos);
    else if (eff === 'momentum' && r && Math.hypot(r.vel.x, r.vel.z) > 6) sigVfx.momentumShot(_m, _w);
  }
  if (r) { remoteMuzzle(r, e); if (!counted) remoteFired(r); }
  const ally = isAlly(r?.team);
  if (e.k === 'flame') flameShot(_v, _w.fromArray(e.d), e.r, e.a);
  for (const l of e.l) {
    _w.set(l[0], l[1], l[2]);
    if (e.k === 'rail') railShot(_v, _w.clone(), ally);
    else if (e.k === 'slug') powerVfx.slug(_v, _w);
    else if (e.k === 'roulette') powerVfx.lucky(_v, _w);
    else addTracer(_v, _w);
    _w.set(l[0], l[1], l[2]); impact(_w, l[3]);
  }
}
