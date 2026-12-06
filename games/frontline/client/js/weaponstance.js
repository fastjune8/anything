// Blender-authored hold controls. Weapon mechanics/reload clips remain separate.
import * as THREE from 'three';
import { REVOLVER_LOWER_TIME } from '../../shared/revolverfire.js';
let data = { profiles: {}, neutralShoulders: {}, neutralTorso: {} };
try {
  const response = await fetch('/content/animations/weapon_stances_v1.json');
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  data = await response.json();
} catch (error) { console.warn('무기 준비 자세를 불러오지 못했습니다', error); }
export const holdSource = data;
const unit = new THREE.Vector3(1, 1, 1);
function at(rows, t, key) {
  const f = THREE.MathUtils.clamp(t, 0, 1) * (rows.length - 1), i = Math.floor(f);
  const next = Math.min(i + 1, rows.length - 1);
  const pick = row => typeof key === 'function' ? key(row) : key ? row[key] : row;
  const a = pick(rows[i]), b = pick(rows[next]);
  return {
    p: new THREE.Vector3(...a.p).lerp(new THREE.Vector3(...b.p), f - i),
    q: new THREE.Quaternion(...a.q).slerp(new THREE.Quaternion(...b.q), f - i),
  };
}
export function holdPose(g, ads, sprint, view) {
  const spec = data.profiles[g?.weaponId]; if (!spec) return null;
  sprint = THREE.MathUtils.clamp(sprint, 0, 1);
  const k = THREE.MathUtils.clamp(ads, 0, 1) * (1 - sprint);
  const control = key => {
    const a = at(spec.aim, k, key), s = at(spec.sprint, sprint, key), idle = typeof key === 'function' ? key(spec.aim[0]) : spec.aim[0][key];
    a.p.add(s.p).sub(new THREE.Vector3(...idle.p));
    a.q.multiply(new THREE.Quaternion(...idle.q).invert()).multiply(s.q).normalize();
    return a;
  };
  const gun = control(view), upper = control('shoulders').p;
  const controls = Object.fromEntries(Object.keys(spec.aim[0].controls?.[view] || {}).map(name =>
    [name, control(row => row.controls[view][name]) ]));
  const armOrigins = Object.fromEntries(['Right', 'Left'].flatMap(side => {
    const key = `${view}_arm_${side === 'Right' ? 'r' : 'l'}`;
    return spec.aim[0][key] ? [[side, control(key).p]] : [];
  }));
  return {
    position: gun.p, quaternion: gun.q, shoulders: upper.x, torso: upper.y,
    poles: { Right: control('pole_r').p, Left: control('pole_l').p },
    controls, armOrigins,
  };
}
export function holdWorld(pose, root, chest, pitch) {
  const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
  const look = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch);
  const p = pose.position.clone().applyQuaternion(look).applyQuaternion(rootQ).add(chest.getWorldPosition(new THREE.Vector3()));
  return new THREE.Matrix4().compose(p, rootQ.multiply(look).multiply(pose.quaternion), unit);
}
// Legacy TP reactions; weapons without a full shot profile keep FP vmKick.
export function holdRecoil(g, time) {
  if (data.profiles[g?.weaponId]?.shot) return null; // The full shot pose owns this reaction.
  const rows = data.profiles[g?.weaponId]?.fire;
  return rows && time >= 0 && time < .2 ? at(rows, time / .2) : null;
}

// A shot counter, rather than vmKick, starts one authored reaction per real shot.
// Interrupted reactions fade out and cannot resume on reload cancellation.
export function newHoldFire(shots = null) { return { shots, time: Infinity, weight: 0, interrupted: false, preparing: false, last: null, start: null }; }
export function stepHoldFire(state, shots, dt, blocked, preparation = null) {
  state.time += dt;
  if (state.shots !== null && shots > state.shots && !blocked) {
    state.start = null;
    state.time = REVOLVER_LOWER_TIME; state.weight = 1; state.interrupted = false;
  } else if (state.shots !== null && shots < state.shots) {
    state.time = Infinity; state.weight = 0;
    state.last = state.start = null;
  } else if (preparation !== null && !blocked) {
    if (!state.preparing) state.start = state.last;
    state.time = REVOLVER_LOWER_TIME * THREE.MathUtils.clamp(preparation, 0, 1);
    state.weight = 1; state.interrupted = false;
  } else if (state.preparing) {
    state.interrupted = true;
  }
  state.preparing = preparation !== null && !blocked;
  state.shots = shots;
  if (blocked) state.interrupted = true;
  if (state.interrupted) state.weight *= Math.exp(-dt / .045);
}

export function applyHoldFire(g, pose, state, ads, view) {
  const spec = data.profiles[g?.weaponId]?.shot;
  if (!spec || !pose) return false;
  if (state.time >= spec.duration + REVOLVER_LOWER_TIME || state.weight < 1e-5) { state.last = state.start = null; return true; }
  const t = state.time / spec.duration, k = THREE.MathUtils.clamp(ads, 0, 1);
  const blend = (hip, aim) => {
    const a = at(spec.frames, t, hip), b = at(spec.frames, (state.time - REVOLVER_LOWER_TIME) / spec.duration, aim);
    a.p.lerp(b.p, k); a.q.slerp(b.q, k);
    // A shot during recovery starts at the visible pose, not at the ready key.
    const from = state.start?.[hip];
    if (from && spec.lowering) {
      const f = THREE.MathUtils.smoothstep(state.time, 0, spec.lowering);
      a.p.lerp(from.p, 1 - f); a.q.slerp(from.q, 1 - f);
    }
    a.p.multiplyScalar(state.weight); a.q.slerp(new THREE.Quaternion(), 1 - state.weight);
    return a;
  };
  const shot = blend(view, view + '_ads');
  state.last = { [view]: shot };
  pose.position.add(shot.p.clone().applyQuaternion(pose.quaternion));
  pose.quaternion.multiply(shot.q);
  // The relaxed off hand stays at the body while the firing hand kicks upward.
  // Apply this after the gun-control filter so the free arm does not lag/swing.
  const inv = new THREE.Matrix4().compose(shot.p, shot.q, unit).invert();
  const ip = new THREE.Vector3(), iq = new THREE.Quaternion(); inv.decompose(ip, iq, new THREE.Vector3());
  pose.leftStabilizer = { p: ip.multiplyScalar(1 - k), q: iq.slerp(new THREE.Quaternion(), k) };
  if (view === 'fp') {
    const arm = blend('fp_arm', 'fp_ads_arm'); state.last.fp_arm = arm;
    pose.armOrigins.Right?.add(arm.p);
    pose.armOrigins.Left?.addScaledVector(arm.p, k);
  }
  return true;
}
