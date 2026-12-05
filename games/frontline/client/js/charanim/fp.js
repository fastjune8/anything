// 1인칭 팔 애니메이션
import * as THREE from 'three';
import { fpAsset, makeInstance, REF_SPEED } from '../charassets.js';
import { socketWorld, elbowPole, driveTwist } from '../charik.js';
import { resetClipPose } from '../gunanim.js';
import { _q, _v, _v2, action, attachGun, blendedLeftIK, ease, gunAnimated, magFollow, restoreMix, saveMix, setPhase, setT, setW, smooth } from './common.js';

// ───────────────────────── 1인칭 ─────────────────────────
export class FPAnimator {
  static create() { const inst = makeInstance(fpAsset); return inst && fpAsset.rifle.idle ? new FPAnimator(inst) : null; }

  constructor(inst) {
    this.inst = inst; this.bones = inst.bones; this.root = inst.root;
    this.mixer = new THREE.AnimationMixer(this.root);
    const C = fpAsset.rifle, mk = (c, add) => action(this.mixer, c, add);
    this.a = { idle: mk(C.idle), aim: mk(C.aim), walk: mk(C.walk), reload: mk(C.reload), fire: mk(C.fireAdd, true) };
    this.t = 0; this.phase = 0; this.aimW = 0; this.walkW = 0; this.reloadW = 0; this.fireT = 9; this.shots = 0;
    this.gun = null; this.gunMag = {}; this.mix = {};
    this.sightFix = new THREE.Vector3();
  }

  setGun(gun) {
    if (this.gun === gun) return;
    this.gun = gun; this.gunMag = {};
    if (gun) { resetClipPose(gun); if (gun.twin) resetClipPose(gun.twin); }
    this.lastReloadF = null;
    for (const side of ['Left', 'Right']) {
      delete this.bones.get(`${side}Hand`).userData.ikWrist;
      const twist = this.bones.get(`${side}ForeArmTwist`); if (twist) delete twist.userData.twistAngle;
    }
    if (gun) attachGun(gun, this.bones.get('ViewmodelRightGrip'));
  }

  // s: CharState (speed 는 fwd/side 로), ads 0~1. space = 이 1인칭 팔이 들어 있는 그룹 (카메라 공간)
  update(dt, s, space) {
    const A = this.a;
    this.t += dt;
    const speed = Math.hypot(s.fwd, s.side);
    const reloading = s.reloadF !== null && !!A.reload;
    this.reloadW = ease(this.reloadW, reloading ? 1 : 0, dt, 0.06);
    const k = smooth(0, 1, s.ads);                    // 정조준: 무기 상태의 adsT 그대로 (adsTime 동안 올라간다)
    this.aimW = reloading ? 0 : k;
    this.walkW = ease(this.walkW, !s.air && !s.sprint ? smooth(0.2, 1.2, speed) : 0, dt, 0.1);
    this.phase = (this.phase + dt * (speed / REF_SPEED.walk) / (A.walk ? A.walk.getClip().duration : 0.9)) % 1;
    const rest = 1 - this.reloadW, base = rest * (1 - this.aimW);
    setW(A.reload, this.reloadW); setW(A.aim, rest * this.aimW);
    setW(A.walk, base * this.walkW); setW(A.idle, base * (1 - this.walkW) + (A.walk ? 0 : base * this.walkW));
    if (s.shots !== this.shots) { if (s.shots > this.shots) this.fireT = 0; this.shots = s.shots; }
    this.fireT += dt;
    setW(A.fire, A.fire && this.fireT < A.fire.getClip().duration ? 1 - (s.fireDamp || 0) * this.aimW : 0); // 조준 방식(weaponview.js)에 따라 정조준 중 발사 반동 연출을 줄인다
    setPhase(A.idle, this.t / A.idle.getClip().duration);
    if (A.aim) setPhase(A.aim, this.t / A.aim.getClip().duration);
    if (A.walk) setPhase(A.walk, this.phase);
    if (s.reloadF !== null) this.reloadF = s.reloadF;
    if (A.reload) setT(A.reload, (this.reloadF ?? 0) * A.reload.getClip().duration);
    if (A.fire) setT(A.fire, this.fireT);
    this.root.position.set(0, 0, 0);
    if (this.gun) attachGun(this.gun, this.bones.get('ViewmodelRightGrip'));
    restoreMix(this.mix);
    this.mixer.update(0);
    saveMix(this.mix, this.bones);
    this.frameDt = dt; this.post(s, space, k); driveTwist(this.bones);
  }

  // 왼손 그립을 world 변환(Matrix4)으로 옮긴다 (w 0~1). 총의 장전 클립이 왼손 목표를 줄 때 (viewmodel.js)
  reachLeft(world, w, space) {
    blendedLeftIK(this.bones, 'ViewmodelLeftGrip', world, elbowPole(this.bones, 'Left', _v2.set(0, 0, -1).applyQuaternion(space.getWorldQuaternion(_q))), w, this.frameDt);
    this.root.updateMatrixWorld(true);
  }

  post(s, space, k) {
    const B = this.bones, g = this.gun;
    this.root.updateMatrixWorld(true);
    // 정조준: 달린 조준경에 따라 조준선 높이가 다르다 → 조준점이 화면 중앙(카메라 축)에 오도록 팔 전체를 옮긴다
    if (g && k > 0.001) {
      _v.set(0, g.sightY, g.adsZ !== undefined ? 0 : 0);
      g.group.localToWorld(_v); space.worldToLocal(_v);
      this.sightFix.set(-_v.x, -_v.y, 0).multiplyScalar(k);
      this.root.position.copy(this.sightFix);
      this.root.updateMatrixWorld(true);
    }
    if (g && !gunAnimated(g)) {
      const lw = socketWorld(g.group, 'socket_hand_l');
      if (lw) blendedLeftIK(B, 'ViewmodelLeftGrip', lw, elbowPole(B, 'Left', _v2.set(0, 0, -1).applyQuaternion(space.getWorldQuaternion(_q))), 1 - this.reloadW, this.frameDt);
    }
    if (g) magFollow(this.gunMag, g, B.get('ViewmodelLeftGrip'), s.reloadF);
  }
}
