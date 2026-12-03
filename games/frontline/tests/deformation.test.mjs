// Catch skin collapse that joint-position and frame-step tests cannot see.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGlb, readAccessor } from '../tools/validate_garment.mjs';
import { THREE, TPAnimator, newCharState, buildGun, WEAPONS, root } from './animation-fixture.mjs';
import { makeHandSurfaceProbe } from './hand-surface.mjs';
const pairs = [['hyperfps_thirdperson_v_8','hyperfps_thirdperson_v_9',6],['hyperfps_viewmodel_v_7','hyperfps_viewmodel_v_8',6],['hyperfps_thirdperson_v_9','hyperfps_thirdperson_v_10',20],['hyperfps_viewmodel_v_8','hyperfps_viewmodel_v_9',20]];
for (const [oldName, newName, helpers] of pairs) {
  const old = parseGlb(readFileSync(root + `content/characters/${oldName}.glb`));
  const current = parseGlb(readFileSync(root + `content/characters/${newName}.glb`));
  const a = old.json, b = current.json;
  assert.deepEqual(a.animations, b.animations, `${newName}: original animation channels retained`);
  assert.equal(b.skins[0].joints.length, a.skins[0].joints.length + helpers);
  const originalBind = readAccessor(old, a.skins[0].inverseBindMatrices);
  assert.deepEqual(readAccessor(current, b.skins[0].inverseBindMatrices).slice(0, originalBind.length), originalBind);
  a.meshes.forEach((m, mi) => m.primitives.forEach((p, pi) => {
    const q = b.meshes[mi].primitives[pi];
    for (const key of Object.keys(p.attributes).filter(k => !['JOINTS_0','WEIGHTS_0'].includes(k))) {
      assert.deepEqual(readAccessor(current, q.attributes[key]), readAccessor(old, p.attributes[key]), `${newName}: ${key} unchanged`);
    }
    assert.deepEqual(readAccessor(current, q.indices), readAccessor(old, p.indices), `${newName}: topology unchanged`);
    const weights = readAccessor(current, q.attributes.WEIGHTS_0), joints = readAccessor(current, q.attributes.JOINTS_0);
    for (let i = 0; i < weights.length; i += 4) {
      assert(Math.abs(weights[i] + weights[i+1] + weights[i+2] + weights[i+3] - 1) < 1e-5);
      for (let k = 0; k < 4; k++) assert(joints[i+k] < b.skins[0].joints.length && weights[i+k] >= 0);
    }
  }));
}
console.log('✓ TP/FP support rigs preserve geometry, bind pose, regions and original clips');
const armName = /^(Left|Right)(Shoulder|UpperArm|ForeArm|Hand|ForeArmTwist|ShoulderSupport|ElbowSupport|WristSupport|(?:Thumb|Index|Middle|Ring|Little)[123](?:Support)?)$/;
for (const w of WEAPONS.filter(w => !['melee', 'kunai'].includes(w.kind))) {
  const a = TPAnimator.create(), g = buildGun(w.id, false, {}, false), s = newCharState();
  if (w.kind === 'akimbo') g.twin = buildGun(w.id, false, {}, false);
  a.setGun(g); s.rifle = true;
  const meshes = a.inst.meshes.map(mesh => {
    const j = mesh.geometry.attributes.skinIndex, wt = mesh.geometry.attributes.skinWeight, vertices = [];
    for (let i = 0; i < j.count; i++) {
      let max = 0, name = '';
      for (let k = 0; k < 4; k++) if (wt.getComponent(i,k) > max) { max = wt.getComponent(i,k); name = mesh.skeleton.bones[j.getComponent(i,k)].name; }
      if (armName.test(name)) vertices.push(i);
    }
    return { mesh, j, wt, vertices, surface: makeHandSurfaceProbe(THREE,mesh) };
  });
  for (let i = 0; i < 120; i++) a.update(1/60,s);
  let min = 1, maxSurface = 1;
  for(const ads of [0,1]) {
    s.ads=ads;for(let frame=0;frame<60;frame++)a.update(1/60,s);
    a.root.updateMatrixWorld(true);
    for(const {surface} of meshes){const skin=surface();maxSurface=Math.max(maxSurface,skin.ratio);assert(skin.ratio<4,`${w.id}: idle/ADS hand surface stretched ${skin.ratio.toFixed(2)}x`);}
  }
  s.ads=0;
  const phases = w.id === 'm870' ? [w.reload,w.reload,w.reload,.55] : [w.reload];
  for (let phase = 0; phase < phases.length; phase++) {
    const frames = Math.ceil(phases[phase] * 60);
    for (let f = 0; f <= frames; f++) {
      s.shell = w.id === 'm870'; s.reloadF = phase === 3 ? null : f / frames; s.endF = phase === 3 ? f / frames : null;
      a.update(1/60,s); a.root.updateMatrixWorld(true);
      if (f % 3 && f !== frames) continue;
      for (const { mesh, j, wt, vertices, surface } of meshes) {
        mesh.skeleton.update(); const bm = mesh.skeleton.boneMatrices;
        const skin=surface();maxSurface=Math.max(maxSurface,skin.ratio);
        assert(skin.ratio<4,`${w.id}: hand surface stretched ${skin.ratio.toFixed(2)}x at ${JSON.stringify(skin.detail)}`);
        const m = new THREE.Matrix4();
        for (const i of vertices) {
          m.elements.fill(0);
          for (let k = 0; k < 4; k++) { const weight = wt.getComponent(i,k), off = j.getComponent(i,k) * 16; for (let n = 0; n < 16; n++) m.elements[n] += bm[off+n] * weight; }
          const volume = m.determinant(); min = Math.min(min,volume);
          assert(volume > .60, `${w.id}: collapsed/inverted arm skin matrix at vertex ${i}, phase ${phase}:${f / frames} (${volume})`);
        }
      }
    }
  }
  console.log(`✓ ${w.id}: skin determinant >= ${min.toFixed(3)}; hand surface stretch <= ${maxSurface.toFixed(2)}x`);
}
