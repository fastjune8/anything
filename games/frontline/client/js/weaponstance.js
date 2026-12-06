// Blender-authored hold controls. Weapon mechanics/reload clips remain separate.
import * as THREE from 'three';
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
// TP shot counter retriggers this once; FP already owns its vmKick recoil.
export function holdRecoil(g, time) {
  const rows = data.profiles[g?.weaponId]?.fire;
  return rows && time >= 0 && time < .2 ? at(rows, time / .2) : null;
}
