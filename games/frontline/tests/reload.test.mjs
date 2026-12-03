import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { THREE, TPAnimator, newCharState, buildGun, WEAPONS, root } from './animation-fixture.mjs';
import { reloadHand, reloadContact, supportSlide } from '../client/js/reloadrig.js';
import { poseClip } from '../client/js/gunanim.js';
const report = JSON.parse(readFileSync(root + 'art/animations/reloads_v2/build_report.json'));
const hash = b => createHash('sha256').update(b).digest('hex');
for (const [id, source] of Object.entries(report)) {
  const buffer = readFileSync(root + 'content/' + source.file), size = buffer.readUInt32LE(12);
  const doc = JSON.parse(buffer.subarray(20, 20 + size)), bin = buffer.subarray(28 + size);
  assert.equal(hash(bin.subarray(0, source.sourceBinaryBytes)), source.sourceBinarySHA256, `${id}: original geometry/data preserved`);
  const acc = i => {
    const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], width = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type] * 4;
    assert.equal(a.componentType, 5126);
    const rows = [];
    for (let n = 0; n < a.count; n++) { const off = (v.byteOffset || 0) + (a.byteOffset || 0) + n * (v.byteStride || width); rows.push(bin.subarray(off, off + width)); }
    return Buffer.concat(rows);
  };
  for (const [name, original] of Object.entries(source.clips)) {
    const clip = doc.animations.find(a => a.name === name);
    for (const c of original.preservedChannels) {
      // The v5 magazine exchange is intentionally reauthored and covered by
      // magazine.test.mjs; gun/bolt/cover/shell/spin choreography stays intact.
      if (doc.extras?.magazineReloadVersion === 2 && c.node === 'part_mag') continue;
      if (doc.extras?.compactReloadVersion === 1 && (id === 'm870' ? c.node === 'part_shell'
        : ['anim_gun','anim_spin','part_crane','part_cylinder','part_ejector'].includes(c.node))) continue;
      const ch = clip.channels.find(ch => doc.nodes[ch.target.node].name === c.node && ch.target.path === c.path);
      assert(ch, `${id}: keep ${c.node}.${c.path}`);
      const sampler = clip.samplers[ch.sampler];
      assert.equal(hash(acc(sampler.input)), c.inputSHA256, `${id}: original ${c.node} timing`);
      assert.equal(hash(acc(sampler.output)), c.outputSHA256, `${id}: original ${c.node} choreography`);
    }
    const times = clip.samplers.map(s => acc(s.input));
    assert(Math.abs(Math.max(...times.map(b => b.readFloatLE(b.length - 4))) - original.duration) < 1e-6);
  }
}
console.log('✓ Unmodified weapon channels and gameplay clip durations preserved');
const pos = b => b.getWorldPosition(new THREE.Vector3());
for (const hz of [30, 60, 120]) {
  let worstBend = 0, worstTwist = 0, worstContact = 0;
  for (const w of WEAPONS.filter(w => !['melee', 'kunai'].includes(w.kind))) {
    const a = TPAnimator.create(), gun = buildGun(w.id, false, {}, false), s = newCharState();
    if (w.kind === 'akimbo') gun.twin = buildGun(w.id, false, {}, false);
    a.setGun(gun); s.rifle = true;
    for (let i = 0; i < hz * 2; i++) a.update(1 / hz, s);
    const phases = w.id === 'm870' ? [w.reload, w.reload, w.reload, .55] : [w.reload];
    for (let phase = 0; phase < phases.length; phase++) {
      const count = Math.ceil(phases[phase] * hz);
      for (let i = 0; i <= count; i++) {
        s.shell = w.id === 'm870'; s.reloadF = phase === 3 ? null : i / count; s.endF = phase === 3 ? i / count : null;
        a.update(1 / hz, s); a.root.updateMatrixWorld(true);
        for (const side of ['Left', 'Right']) {
          const forearm = a.bones.get(side + 'ForeArm');
          const elbow = forearm.userData.rest.clone().invert().multiply(forearm.quaternion);
          const hinge = new THREE.Quaternion(elbow.x, 0, 0, elbow.w).normalize();
          const offAxis = elbow.clone().multiply(hinge.invert());
          assert(2 * Math.acos(Math.min(1, Math.abs(offAxis.w))) < .005, `${hz}Hz ${w.id} ${side}: elbow bends outside its hinge plane`);
          const hand = a.bones.get(side + 'Hand'), d = hand.userData.rest.clone().invert().multiply(hand.quaternion);
          const twist = new THREE.Quaternion(0, d.y, 0, d.w).normalize(), swing = d.clone().multiply(twist.clone().invert());
          const bend = 2 * Math.acos(Math.min(1, Math.abs(swing.w))), raw = 2 * Math.atan2(twist.y, twist.w);
          worstBend = Math.max(worstBend, bend); worstTwist = Math.max(worstTwist, Math.abs(Math.atan2(Math.sin(raw), Math.cos(raw))));
          assert(bend < .57, `${hz}Hz ${w.id} ${side}: anatomical wrist bend ${bend}`);
          assert(Math.abs(Math.atan2(Math.sin(raw), Math.cos(raw))) < 1.76, `${hz}Hz ${w.id} ${side}: anatomical twist`);
          const twin = side === 'Left' && gun.twin;
          const world = twin ? twin.group.matrixWorld.clone().multiply(new THREE.Matrix4().makeScale(-1, 1, 1)) : gun.group.matrixWorld;
          const gripName = side + 'HandGrip';
          const contact = reloadContact(twin || gun, a.bones, side, gripName, reloadHand(twin || gun, twin ? 'Right' : side, world));
          const point = contact.effectorOffset ? hand.localToWorld(contact.effectorOffset.clone()) : pos(a.bones.get(gripName));
          const delta = point.sub(new THREE.Vector3().setFromMatrixPosition(contact.target));
          const slide = side === 'Left' && !twin ? supportSlide(gun) : null;
          // Support contact may move back along a long fore-end, but cannot float sideways/off its surface.
          if (slide) delta.addScaledVector(slide, -Math.max(0, Math.min(.14, delta.dot(slide))));
          worstContact = Math.max(worstContact, delta.length());
          assert(delta.length() < .03, `${hz}Hz ${w.id} ${side}: palm detached ${delta.length()}m at ${i / count}`);
        }
      }
    }
  }
  console.log(`✓ ${hz}Hz full reloads + shotgun loop/finish: wrist ${(worstBend * 180 / Math.PI).toFixed(1)}°, twist ${(worstTwist * 180 / Math.PI).toFixed(1)}°, palm error ${(worstContact * 100).toFixed(1)}cm`);
}
for (const id of ['akimbo', 'revolver']) {
  const g = buildGun(id, false, {}, false), duration = g.clips.find(c => c.name === 'reload').duration;
  let travel = 0, previous = new THREE.Quaternion();
  for (let i = 0; i <= 240; i++) {
    poseClip(g, 'reload', i / 240, false, duration / 240);
    travel += previous.angleTo(g.animRoot.quaternion); previous.copy(g.animRoot.quaternion);
  }
  if (id==='revolver' && g.reloadRig.roundsVisibility) assert(travel<.01,'speedloader reload keeps the gun steady instead of crossing the hand with full spins');
  else assert(travel > Math.PI * 2 * (id === 'akimbo' ? 1.7 : 2), `${id}: visible full-turn flourish survives playback (${travel})`);
  console.log(id==='revolver' && g.reloadRig.roundsVisibility ? '✓ revolver: stable one-stroke speedloader insertion'
    : `✓ ${id}: ${(travel / (Math.PI * 2)).toFixed(2)} turns of visible spin retained`);
}
