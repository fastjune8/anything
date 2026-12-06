// 3인칭 캐릭터 애니메이션
import * as THREE from 'three';
import { tpAsset, makeInstance, REF_SPEED } from '../charassets.js';
import { holdPose, holdWorld, holdSource, holdRecoil, newHoldFire, stepHoldFire, applyHoldFire } from '../weaponstance.js';
import { reachGrip, socketWorld, elbowPole, setWorldQuaternion, twoBoneIK, curlHand, handCurl, driveTwist } from '../charik.js';
import { poseClip, poseCycle, hasClip, resetClipPose } from '../gunanim.js';
import { reloadHand, reloadPole, reloadFingers, reloadContact, supportSlide, placeGun, reloadLimits, RELOAD_LIMITS } from '../reloadrig.js';
import {isFang,knifePose,knifeHand,knifeFingers,knifePole,knifeWorld,seatKnife} from '../knifeanim.js';
import { DIRS, _m, _m2, _one, _q, _q2, _q3, _v, _v2, action, attachGun, blendedLeftIK, dirWeights, ease, gunAnimated, magFollow, restoreMix, saveMix, setPhase, setT, setW, smooth } from './common.js';

// ───────────────────────── 3인칭 ─────────────────────────
export class TPAnimator {
  // 반환이 null 이면 캐릭터 모델이 없다 (예전 병사를 쓴다)
  static create() { const inst = makeInstance(tpAsset); return inst ? new TPAnimator(inst) : null; }

  constructor(inst) {
    this.inst = inst; this.bones = inst.bones;
    // 바깥 그룹(위치·yaw) → 모델(정면 +Z 로 만든 것을 게임 정면 -Z 로 돌림)
    this.root = new THREE.Group(); this.model = inst.root; this.model.rotation.y = Math.PI; this.root.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    const A = tpAsset, mk = (c, add) => action(this.mixer, c, add);
    const pair = p => p && { lower: mk(p.lower), upper: mk(p.upper) };
    this.loco = { idle: pair(A.loco.idle), jump: pair(A.loco.jump), fall: pair(A.loco.fall), land: pair(A.loco.land), walk: {}, run: {} };
    this.slide = Object.fromEntries(Object.entries(A.loco.slide).map(([name,p])=>[name,pair(p)]));
    this.crouch = Object.fromEntries(Object.entries(A.loco.crouch).map(([name,p])=>[name,pair(p)]));
    this.crouchProgress=0;this.crouchWeight=0;this.crouchPhase=0;
    for (const g of ['walk', 'run']) for (const d of DIRS) this.loco[g][d] = pair(A.loco[g][d]);
    this.rifle = { idle: mk(A.rifle.idle), aim: mk(A.rifle.aim), walk: mk(A.rifle.walk), reload: mk(A.rifle.reload), fire: mk(A.rifle.fireAdd, true) };
    this.dur = { walk: A.loco.walk.f ? A.loco.walk.f.lower.duration : 0.9, run: A.loco.run.f ? A.loco.run.f.lower.duration : 0.533 };
    // 상태
    this.t = 0; this.phase = 0; this.move = 0; this.gait = 0; this.dirW = { f: 1, r: 0, b: 0, l: 0 };
    this.airW = 0; this.airT = 0; this.airKind = 'fall'; this.jumpT = 9; this.landT = 9; this.wasAir = false;
    this.rifleW = 0; this.aimW = 0; this.reloadW = 0; this.walkW = 0; this.fireT = 9; this.shots = 0;
    this.gun = null; this.gunMag = {}; this.mix = {};
    this.resetSlide();
    // 레스트 자세의 골반 회전 (모델 기준) — 이동 클립이 골반을 돌린 만큼 상체에서 되돌릴 때 쓴다
    this.model.updateMatrixWorld(true);
    const hips = this.bones.get('Hips');
    this.hipsRest = this.model.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(hips.getWorldQuaternion(new THREE.Quaternion()));
  }

  resetSlide() {
    this.slideWeight=0;this.slideTime=0;this.slideOutTime=0;this.slideWas=false;
    this.slideKind='enter';this.slideReleaseWeight=0;this.slideReleaseDuration=.16;this.slideYaw=0;this.slideResume=null;
  }

  updateSlide(dt,s) {
    const active=!!s.slide && s.alive!==false && !s.stunned && !!this.slide.enter && !!this.slide.loop;
    const enterDuration=this.slide.enter?.lower.getClip().duration??.18;
    if(active) {
      if(!this.slideWas){
        if(this.slideWeight>.1 && this.slideKind==='exit')this.slideResume={time:this.slideOutTime,elapsed:0};
        this.slideTime=this.slideWeight>.1?(this.slideKind==='enter'?this.slideTime:enterDuration):this.crouchProgress>.5?enterDuration*.4:0;
        this.slideKind='enter';
      }
      this.slideTime+=dt;
      if(this.slideResume){this.slideResume.elapsed+=dt;if(this.slideResume.elapsed>=.14)this.slideResume=null;}
      this.slideWeight=ease(this.slideWeight,1,dt,.035);
      this.slideKind=this.slideTime<this.slide.enter.lower.getClip().duration?'enter':'loop';
      // Hip direction is bounded so an aim turn cannot wind the spine through 180 degrees.
      const yaw=Math.max(-.85,Math.min(.85,Math.atan2(s.side,Math.max(.1,Math.abs(s.fwd)))));
      this.slideYaw=ease(this.slideYaw,yaw,dt,.12);
    } else {
      if(this.slideWas) {
        this.slideOutTime=0;this.slideReleaseWeight=this.slideWeight;
        this.slideKind=!s.air && !s.stunned && s.alive!==false && !this.slideResume && this.slideKind==='loop' && this.slide.exit?'exit':this.slideKind;
        // Holding crouch after a slide blends directly into the low stance;
        // do not play the standing recovery and then bend the knees again.
        if(s.crouch&&!s.air&&s.alive!==false&&this.crouch.idle){this.slideKind='loop';this.crouchProgress=1;}
        this.slideReleaseDuration=this.slideKind==='exit'?this.slide.exit.lower.getClip().duration:s.air?.18:.16;
      }
      this.slideOutTime+=dt;
      const exit=this.slideKind==='exit';
      this.slideWeight=this.slideReleaseWeight*(1-smooth(exit?.07:0,this.slideReleaseDuration,this.slideOutTime));
      if(this.slideWeight===0)this.slideResume=null;
    }
    this.slideWas=active;
    for(const [kind,p] of Object.entries(this.slide)) {
      if(!p)continue;
      if(kind==='loop') { const phase=(this.slideTime-enterDuration)/p.lower.getClip().duration;setPhase(p.lower,Math.max(0,phase));setPhase(p.upper,Math.max(0,phase)); }
      else {const time=kind==='exit'?(this.slideResume?.time??this.slideOutTime):this.slideTime;setT(p.lower,time);setT(p.upper,time);}
    }
  }

  updateCrouch(dt,s) {
    const active=!!s.crouch&&!s.slide&&!s.air&&s.alive!==false&&!!this.crouch.enter;
    const duration=active?.24:s.air?.12:.26;
    this.crouchProgress=THREE.MathUtils.clamp(this.crouchProgress+(active?1:-1)*dt/duration,0,1);
    this.crouchWeight=smooth(0,.3,this.crouchProgress);
    this.crouchPhase=(this.crouchPhase+dt*Math.min(2.5,Math.hypot(s.fwd,s.side)/.88))%1;
    const enter=this.crouch.enter;
    if(enter){const time=this.crouchProgress*enter.lower.getClip().duration;setT(enter.lower,time);setT(enter.upper,time);}
    for(const [kind,p] of Object.entries(this.crouch))if(p&&kind!=='enter'){
      setPhase(p.lower,kind==='idle'?this.t/.8:this.crouchPhase);setPhase(p.upper,kind==='idle'?this.t/.8:this.crouchPhase);
    }
  }

  plantCrouchFeet(s) {
    if(s.air||s.alive===false||this.crouchWeight<.001||this.slideWeight>.001||!tpAsset.crouchFootY)return;
    this.root.updateMatrixWorld(true);
    // Quaternion blending between opposite steps can arc a planted ankle
    // below its authored contact plane. Correct only that dip, rotating the
    // leg without stretching it; preserve the animated ankle orientation.
    for(const side of ['Left','Right']) {
      const upper=this.bones.get(side+'UpperLeg'),lower=this.bones.get(side+'LowerLeg'),foot=this.bones.get(side+'Foot');
      if(!upper||!lower||!foot)continue;
      const target=this.model.worldToLocal(foot.getWorldPosition(new THREE.Vector3()));
      const rise=(tpAsset.crouchFootY[side]-target.y)*this.crouchWeight;
      if(rise<1e-5)continue;
      target.y+=rise;this.model.localToWorld(target);
      const orientation=foot.getWorldQuaternion(new THREE.Quaternion()),pole=lower.getWorldPosition(new THREE.Vector3());
      twoBoneIK(upper,lower,foot,target,pole,{preserveRoll:true});setWorldQuaternion(foot,orientation);
    }
  }

  // 들고 있는 총 (guns.js buildGun 결과, 없으면 null)
  setGun(gun) {
    if (this.gun === gun) return;
    this.holdFire = newHoldFire();
    if (this.gun) { this.gun.group.visible = false; if (this.gun.mag) this.gun.mag.visible = true; if (this.gun.twin) this.gun.twin.group.visible = false; }
    this.gun = gun; this.gunMag = {};
    this.knifeShots=null;this.knifeTime=Infinity;this.knifeCut=0;
    if(isFang(gun)){
      this.root.updateMatrixWorld(true);
      const local=this.root.matrixWorld.clone().invert();
      this.knifeEntry={t:0,right:local.clone().multiply(this.bones.get('RightHandGrip').matrixWorld),left:local.clone().multiply(this.bones.get('LeftHandGrip').matrixWorld)};
    }
    if (gun) { resetClipPose(gun); if (gun.twin) resetClipPose(gun.twin); }
    this.lastReloadF = null;
    for (const side of ['Left', 'Right']) {
      delete this.bones.get(`${side}Hand`).userData.ikWrist;
      const twist = this.bones.get(`${side}ForeArmTwist`); if (twist) delete twist.userData.twistAngle;
    }
    if (gun) { if (gun.group.parent !== this.bones.get('RightHandGrip')) attachGun(gun, this.bones.get('RightHandGrip')); gun.group.visible = true; }
    if (gun && gun.twin) { this.root.add(gun.twin.group); gun.twin.group.visible = true; } // 아킴보의 왼손 총
  }

  update(dt, s) {
    const L = this.loco, R = this.rifle;
    this.t += dt;
    this.updateSlide(dt,s);
    this.updateCrouch(dt,s);
    // ── 이동 (땅) ──
    const speed = Math.hypot(s.fwd, s.side);
    this.move = ease(this.move, smooth(0.12, 0.9, speed), dt, 0.1);
    this.gait = ease(this.gait, Math.max(0, Math.min(1, (speed - REF_SPEED.walk) / (REF_SPEED.run - REF_SPEED.walk))), dt, 0.12);
    if (speed > 0.05) { const w = dirWeights(s.fwd, s.side, {}); for (const d of DIRS) this.dirW[d] = ease(this.dirW[d], w[d], dt, 0.12); }
    let sum = 0; for (const d of DIRS) sum += this.dirW[d]; for (const d of DIRS) this.dirW[d] /= sum || 1;
    // 걸음 위상: 걷기·달리기를 같은 위상으로 (딛은 발이 미끄러지지 않는 빠르기)
    const cps = (1 - this.gait) * (speed / REF_SPEED.walk) / this.dur.walk + this.gait * (speed / REF_SPEED.run) / this.dur.run;
    this.phase = (this.phase + dt * Math.max(cps, 0)) % 1;
    // ── 공중: 뛰어오름 → 낙하 → 착지 ──
    if (s.air) this.airT += dt; else this.airT = 0;
    const inAir = s.air && this.airT > 0.07; // 계단·턱의 짧은 공중은 무시
    if (inAir && !this.wasAir) { this.airKind = s.vy > 1 ? 'jump' : 'fall'; this.jumpT = 0; }
    if (!s.air && this.wasAir) this.landT = 0;
    this.wasAir = inAir;
    this.jumpT += dt; this.landT += dt;
    if (this.airKind === 'jump' && L.jump && this.jumpT > L.jump.lower.getClip().duration) this.airKind = 'fall';
    this.airW = ease(this.airW, inAir ? 1 : 0, dt, 0.06);
    const landDur = L.land ? L.land.lower.getClip().duration : 0;
    const landW = L.land && this.landT < landDur ? (1 - smooth(0.45, 1, this.landT / landDur)) * (1 - 0.7 * this.move) * (1 - this.airW) : 0;
    // 하체 가중치 (합 1)
    const ground = (1 - this.airW) * (1 - landW);
    const W = new Map();
    const add = (p, w) => { if (p && w > 1e-4) W.set(p, (W.get(p) || 0) + w); };
    const cw=this.crouchWeight, settled=smooth(.75,1,this.crouchProgress);
    add(L.idle, ground * (1 - this.move)*(1-cw));
    for (const d of DIRS) { add(L.walk[d], ground * this.move * (1 - this.gait) * this.dirW[d]*(1-cw)); add(L.run[d], ground * this.move * this.gait * this.dirW[d]*(1-cw)); }
    add(this.crouch.enter,ground*cw*(1-settled));add(this.crouch.idle,ground*cw*settled*(1-this.move));
    for(const d of DIRS)add(this.crouch[d],ground*cw*settled*this.move*this.dirW[d]);
    const jumpK = this.airKind === 'jump' ? 1 : 0;
    add(L.jump, this.airW * jumpK); add(L.fall, this.airW * (1 - jumpK));
    add(L.land, landW);
    let tot = 0; for (const w of W.values()) tot += w;
    // ── 상체: 라이플 ──
    this.rifleW = ease(this.rifleW, s.rifle && R.idle ? 1 : 0, dt, 0.12);
    const own = gunAnimated(this.gun); // 총에 장전 동작이 있으면 캐릭터의 공용 장전 클립 대신 총을 따라간다
    const reloading = !own && s.reloadF !== null && !!R.reload;
    this.reloadW = ease(this.reloadW, reloading ? 1 : 0, dt, 0.08);
    // 총을 든 이동은 전방 준비 자세. 낮은 운반 클립을 그대로 쓰면 총구가 항상 24° 처진다.
    const ready = s.sprint ? 0.35 : 0.74;
    this.aimW = ease(this.aimW, reloading ? 0 : ready + (1 - ready) * smooth(0, 1, s.ads), dt, 0.08);
    this.walkW = ease(this.walkW, !s.air ? this.move*(1-this.slideWeight)*(1-.6*cw) : 0, dt, 0.12);
    const rw = this.rifleW;
    // 모든 이동 클립: 하체 + (1 - 라이플) 만큼 상체
    for (const p of [L.idle, L.jump, L.fall, L.land, ...DIRS.map(d => L.walk[d]), ...DIRS.map(d => L.run[d]), ...Object.values(this.crouch)]) {
      if (!p) continue;
      const w = (W.get(p) || 0) / (tot || 1);
      setW(p.lower, w*(1-this.slideWeight)); setW(p.upper, w*(1-this.slideWeight)*(1-rw));
    }
    const resume=this.slideResume?1-smooth(0,.14,this.slideResume.elapsed):0;
    for(const [kind,p] of Object.entries(this.slide))if(p){
      const weight=this.slideWeight*((kind===this.slideKind?1-resume:0)+(kind==='exit'?resume:0));
      setW(p.lower,weight);setW(p.upper,weight*(1-rw));
    }
    const rest = rw * (1 - this.reloadW), base = rest * (1 - this.aimW);
    setW(R.reload, rw * this.reloadW);
    setW(R.aim, rest * this.aimW);
    setW(R.walk, base * this.walkW);
    setW(R.idle, base * (1 - this.walkW) + (R.walk ? 0 : base * this.walkW));
    // 사격: 쏜 횟수가 늘면 반동(더하기)을 처음부터
    if (s.shots !== this.shots) { if (s.shots > this.shots) this.fireT = 0; this.shots = s.shots; }
    this.fireT += dt;
    const fd = R.fire ? R.fire.getClip().duration : 0;
    setW(R.fire, R.fire && this.fireT < fd && s.rifle ? rw : 0);
    // ── 시간 ──
    setPhase(L.idle && L.idle.lower, this.t / (L.idle ? L.idle.lower.getClip().duration : 1)); setPhase(L.idle && L.idle.upper, this.t / (L.idle ? L.idle.upper.getClip().duration : 1));
    for (const g of ['walk', 'run']) for (const d of DIRS) { const p = L[g][d]; if (p) { setPhase(p.lower, this.phase); setPhase(p.upper, this.phase); } }
    if (L.jump) { setT(L.jump.lower, this.jumpT); setT(L.jump.upper, this.jumpT); }
    if (L.fall) { const fdur = L.fall.lower.getClip().duration; setPhase(L.fall.lower, this.t / fdur); setPhase(L.fall.upper, this.t / fdur); }
    if (L.land) { setT(L.land.lower, this.landT); setT(L.land.upper, this.landT); }
    if (R.idle) setPhase(R.idle, this.t / R.idle.getClip().duration);
    if (R.aim) setPhase(R.aim, this.t / R.aim.getClip().duration);
    if (R.walk) setPhase(R.walk, this.phase);
    if (s.reloadF !== null) this.reloadF = s.reloadF;
    if (R.reload) setT(R.reload, (this.reloadF ?? 0) * R.reload.getClip().duration);
    if (R.fire) setT(R.fire, this.fireT);
    if (this.gun) attachGun(this.gun, this.bones.get('RightHandGrip'));
    restoreMix(this.mix);
    this.mixer.update(0);
    saveMix(this.mix, this.bones);
    this.plantCrouchFeet(s);
    if(this.slideWeight>0.001) {
      this.root.updateMatrixWorld(true);
      const hips=this.bones.get('Hips');
      setWorldQuaternion(hips,_q.setFromAxisAngle(_v.set(0,1,0),-this.slideYaw*this.slideWeight).multiply(hips.getWorldQuaternion(_q2)));
    }
    if (s.shell && s.reloadF !== null && (this.lastReloadF == null || s.reloadF < this.lastReloadF)) this.shellFirst = this.lastReloadF == null;
    this.lastReloadF = s.reloadF;
    this.frameDt = dt; this.post(s); driveTwist(this.bones);
  }

  // 클립을 섞은 뒤: 조준 방향 보정 → 위아래 시선 → 왼손 IK → 탄창
  post(s) {
    const B = this.bones, rw = this.rifleW;
    this.holdSprint = ease(this.holdSprint || 0, s.sprint ? 1 : 0, this.frameDt, .12);
    const held = this.gun && holdSource.character === tpAsset.id ? holdPose(this.gun, smooth(0, 1, s.ads), this.holdSprint, 'tp') : null;
    if (this.holdFire) {
      stepHoldFire(this.holdFire, s.shots, this.frameDt, s.reloadF !== null || s.alive === false || !!s.stunned || !!s.sprint, s.firePrep ?? null);
      applyHoldFire(this.gun, held, this.holdFire, smooth(0, 1, s.ads), 'tp');
    }
    if (this.gun) this.gun.holdPose = held;
    if (held) {
      for (const [name, q] of Object.entries(holdSource.neutralShoulders)) B.get(name)?.quaternion.slerp(new THREE.Quaternion(...q), held.shoulders);
      for (const [name, q] of Object.entries(holdSource.neutralTorso)) B.get(name)?.quaternion.slerp(new THREE.Quaternion(...q), held.torso);
    }
    this.root.updateMatrixWorld(true);
    const rootQ = this.model.getWorldQuaternion(_q3);
    if (rw > 0.01) {
      // 이동 클립이 골반을 돌린 만큼(걸음 흔들림·옆걸음 40°·달리기 숙임) 상체에서 되돌린다 → 총이 캐릭터 정면을 본다
      const hips = B.get('Hips'), spine = B.get('Spine');
      const d = _q.copy(rootQ).invert().multiply(hips.getWorldQuaternion(_q2)).multiply(_q2.copy(this.hipsRest).invert()); // 모델 기준 골반 변화
      const fix = _q2.copy(d).invert();
      _q.identity().slerp(fix, rw);
      const w = rootQ.clone().multiply(_q).multiply(rootQ.clone().invert());       // 월드 기준으로
      setWorldQuaternion(spine, w.multiply(spine.getWorldQuaternion(_q2)));
    }
    // 위아래 시선: 라이플이면 상체 전체(Spine1·Chest 나눠서), 아니면 목·머리만
    const right = _v.set(1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(_q));
    const p = Math.max(-1.2, Math.min(1.2, s.pitch || 0));
    const bend = (name, k) => { const b = B.get(name); if (b && k) setWorldQuaternion(b, _q2.setFromAxisAngle(right, p * k).multiply(b.getWorldQuaternion(_q))); };
    bend('Spine1', 0.16 * rw); bend('Chest', 0.16 * rw);
    bend('Neck', 0.3 * (1 - rw) + 0.2 * rw); bend('Head', 0.3 * (1 - rw) + 0.2 * rw);
    // 하체의 골반 흔들림은 상쇄하되 전진할 때는 무게를 앞발에 싣는다.
    const forward = s.fwd / Math.max(1, Math.hypot(s.fwd, s.side));
    const crouchLean=this.crouchWeight*(.13+.03*this.move*forward);
    const lean = rw * (((0.045 + 0.12 * this.move * forward)*(1-this.crouchWeight)+crouchLean)*(1-this.slideWeight)+.11*this.slideWeight);
    const spine = B.get('Spine');
    if (spine) setWorldQuaternion(spine, _q2.setFromAxisAngle(right, -lean).multiply(spine.getWorldQuaternion(_q)));
    // 총의 방향은 팔·쇄골로 맞춘다. 허리 전체를 젖혀 조준하지 않는다.
    if (s.rifle && this.gun && !held && rw > 0.01) {
      const grip = B.get('RightHandGrip'), upper = B.get('RightUpperArm'), shoulder = B.get('RightShoulder');
      const from = new THREE.Vector3(0, 0, -1).applyQuaternion(grip.getWorldQuaternion(new THREE.Quaternion()));
      const to = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(1, 0, 0), p - (s.sprint ? 0.24 : 0.055) * (1 - s.ads)).applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()));
      const turn = new THREE.Quaternion().setFromUnitVectors(from, to);
      const clavicle = new THREE.Quaternion().slerp(turn, 0.15 * rw);
      setWorldQuaternion(shoulder, clavicle.multiply(shoulder.getWorldQuaternion(new THREE.Quaternion())));
      const arm = new THREE.Quaternion().slerp(turn, 0.85 * rw);
      setWorldQuaternion(upper, arm.multiply(upper.getWorldQuaternion(new THREE.Quaternion())));
    }
    this.root.updateMatrixWorld(true);
    // 왼손: 총의 socket_hand_l 을 쥔다 (재장전 중에는 클립의 손을 그대로)
    const g = this.gun;
    if(isFang(g)){this.followKnife(s,g);return;}
    if (gunAnimated(g)) { this.followGun(s, g, rw); this.fingers(rw); return; }
    if (g && g.group.visible) {
      const lw = socketWorld(g.group, 'socket_hand_l');
      if (lw) {
        const fwd = _v2.set(0, 0, -1).applyQuaternion(this.root.getWorldQuaternion(_q));
        blendedLeftIK(B, 'LeftHandGrip', lw, elbowPole(B, 'Left', fwd), rw * (1 - this.reloadW), this.frameDt);
      }
    }
    if (g) magFollow(this.gunMag, g, B.get('LeftHandGrip'), s.rifle && s.reloadF !== null ? s.reloadF : null);
  }

  followKnife(s,g){
    const B=this.bones,dt=this.frameDt;
    if(this.knifeShots!==null&&s.shots>this.knifeShots&&s.alive!==false&&!s.stunned){this.knifeTime=0;this.knifeCut=s.meleeCut===1?1:0;}
    else this.knifeTime+=dt;
    this.knifeShots=s.shots;
    if(s.alive===false||s.stunned)this.knifeTime=Infinity;
    const pose=knifePose(g,this.knifeTime,this.holdSprint,'tp',this.knifeCut);
    const chest=B.get('Chest'),rootQ=this.root.getWorldQuaternion(new THREE.Quaternion());
    setWorldQuaternion(chest,rootQ.clone().multiply(pose.torso).multiply(rootQ.invert()).multiply(chest.getWorldQuaternion(new THREE.Quaternion())));
    this.root.updateMatrixWorld(true);
    const world=knifeWorld(pose,this.root,B.get('Chest'),s.pitch);
    const right=knifeHand(g,world),left=knifeWorld(pose.left,this.root,B.get('Chest'),s.pitch);
    // Blend from the current hands when drawing the knife; the weapon stays seated
    // in the solved right hand instead of leaving the fingers behind at wrist limits.
    const entry=this.knifeEntry;entry.t+=dt;const k=smooth(0,.14,entry.t);
    for(const [side,target,start]of [['Right',right,entry.right],['Left',left,entry.left]]){
      if(k<1){const p=new THREE.Vector3(),q=new THREE.Quaternion(),p0=new THREE.Vector3(),q0=new THREE.Quaternion();target.decompose(p,q,_v);this.root.matrixWorld.clone().multiply(start).decompose(p0,q0,_v);target.compose(p0.lerp(p,k),q0.slerp(q,k),_one);}
      reachGrip(side,B,side+'HandGrip',target,knifePole(B,this.root,side,pose),null,{maxBend:.65,maxTwist:1.4,wristSpeed:side==='Right'?pose.wristSpeed:8,dt});
    }
    knifeFingers(g,B);curlHand(B,'Left',.5);
    this.root.updateMatrixWorld(true);this.root.add(g.group);seatKnife(g,B.get('RightHandGrip').matrixWorld);
  }

  // 총의 장전 동작을 몸이 따라간다: 총 부품을 맞추고 → 오른손이 총 전체 동작대로 옮겨 가고 → 왼손이 anim_hand_l(또는 왼손 총)을 쥔다
  followGun(s, g, rw) {
    const B = this.bones, grip = B.get('RightHandGrip');
    const name = s.endF !== null ? 'reload_end' : s.shell ? 'reload_shell' : 'reload';
    const f = s.endF !== null ? s.endF : s.reloadF;
    const active = f !== null && hasClip(g, name);
    const handWeight = !active ? 0 : s.shell && s.endF === null && this.shellFirst ? smooth(0, 0.3, f) : 1;
    const cycling = !active && poseCycle(g, this.fireT, this.frameDt, false, this.shots);
    if (!cycling && !poseClip(g, active ? name : 'reload', active ? f : 0, false, this.frameDt, handWeight) && !poseClip(g, 'reload_shell', 0, false, this.frameDt, 0)) return;
    if (g.mag && !g.reloadRig?.magazineVisibility) g.mag.visible = true;
    const fwd = _v2.set(0, 0, -1).applyQuaternion(this.root.getWorldQuaternion(_q)).clone();
    this.root.updateMatrixWorld(true);
    const rest = grip.matrixWorld.clone(); // 장전 동작을 빼고 총을 드는 자리
    const off = new THREE.Vector3(0, g.gripY ?? -0.085, g.gripZ ?? 0);
    // 총의 월드 변환 = 드는 자리 × (총 원점으로) × 동작
    const gunAt = m => {
      const M = g.holdPose ? holdWorld(g.holdPose, this.root, B.get('Chest'), s.pitch || 0) : rest.clone().multiply(_m.makeTranslation(-off.x, -off.y, -off.z + (tpAsset.profile.weaponHoldInset || 0)));
      const recoil = g.holdPose && holdRecoil(g, this.fireT);
      if (recoil) M.multiply(new THREE.Matrix4().compose(recoil.p, recoil.q, _one));
      if (m) M.multiply(_m2.compose(m.p, m.q, _one));
      return M;
    };
    if (g.twin) { this.akimbo(g, active ? f : null, gunAt, fwd, rw); return; }
    const world = gunAt(g.motion);
    placeGun(g, this.root, world);
    if (g.reloadRig?.leftContact) reloadFingers(g, B, rw);
    reachGrip('Right', B, 'RightHandGrip', reloadHand(g, 'Right', world), reloadPole(g, B, 'Right', fwd), null, { ...reloadLimits(g), dt: this.frameDt });
    const contact = reloadContact(g, B, 'Left', 'LeftHandGrip', reloadHand(g, 'Left', world));
    blendedLeftIK(B, 'LeftHandGrip', contact.target, reloadPole(g, B, 'Left', fwd), rw, this.frameDt, { ...reloadLimits(g), effectorOffset: contact.effectorOffset }, supportSlide(g, world));
  }

  // 손가락: 접촉 단계별 Blender 키를 우선 사용한다. 구형 총만 공통 curl로 대체한다.
  fingers(rw) {
    if (rw < 0.01) return;
    const B = this.bones, dt = this.frameDt;
    if (reloadFingers(this.gun, B, rw)) return;
    curlHand(B, 'Right', 0.92 * rw, 0.45 * rw);
    if (this.gun && this.gun.twin) { curlHand(B, 'Left', 0.92 * rw, 0.45 * rw); return; }
    const h = B.get('LeftHand'); if (!h) return;
    curlHand(B, 'Left', rw * handCurl(this.leftCurl || (this.leftCurl = {}), this.gun.group.worldToLocal(h.getWorldPosition(_v)), dt, 0.75, 0.2));
  }

  // 아킴보: 왼손 총은 오른손 총을 몸의 좌우 가운데면에 비춘 자리. 같은 클립을 조금 늦게 재생한다
  akimbo(g, f, gunAt, fwd, rw) {
    const B = this.bones, t = g.twin;
    t.holdPose = g.holdPose;
    poseClip(t, 'reload', f === null ? 0 : Math.max(0, (f - 0.035) / 0.965), false, this.frameDt);
    const inRoot = new THREE.Matrix4().copy(this.root.matrixWorld).invert();
    const spread = new THREE.Matrix4().makeTranslation(g.holdPose ? 0 : 0.1, 0, 0); // Authored dual hold already defines each hand's lane.
    const right = spread.clone().multiply(inRoot).multiply(gunAt(g.motion));
    const left = spread.clone().multiply(inRoot).multiply(gunAt(t.motion));
    const S = new THREE.Matrix4().makeScale(-1, 1, 1);
    const lw = S.clone().multiply(left);                       // 좌우로 비춘 총 (뒤집힌 모양)
    const under = f === null || !t.motion ? 0 : 0.25 * Math.max(0, -t.motion.p.x);
    lw.elements[13] -= under;
    lw.decompose(t.group.position, t.group.quaternion, t.group.scale);
    const rWorld = this.root.matrixWorld.clone().multiply(right);
    placeGun(g, this.root, rWorld);
    reachGrip('Right', B, 'RightHandGrip', reloadHand(g, 'Right', rWorld), reloadPole(g, B, 'Right', fwd), null, { ...RELOAD_LIMITS, dt: this.frameDt });
    t.group.updateWorldMatrix(false, false);
    const hand = left.clone().premultiply(S).multiply(S);        // 회전만 남긴 비춘 자리 (뒤집힘 없음)
    hand.elements[13] -= under;
    const target = reloadHand(t, 'Right', this.root.matrixWorld.clone().multiply(hand));
    blendedLeftIK(B, 'LeftHandGrip', target, reloadPole(t, B, 'Left', fwd, 'Right'), rw, this.frameDt, RELOAD_LIMITS);
    this.root.updateMatrixWorld(true);
  }
}
