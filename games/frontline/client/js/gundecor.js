// Authored PBR weapons keep their atlas and rigid geometry. Decorative morphs
// have bounded amplitudes in Blender and never affect the weapon or rune atlas.
import * as THREE from 'three';

export function attachDecor(gun, root) {
  if (gun.weaponProfile !== 'highnoon_pbr_v1') return;
  const copies = new Map();
  root.traverse(o => {
    if (!o.isMesh) return;
    if (!gun.ownMats) o.material = [].concat(o.material).map(m => {
      if (!copies.has(m)) copies.set(m, m.clone());
      return copies.get(m);
    })[0];
    // Morph extrema are included; translated/rotated rigid pieces retain local
    // bounds and Three applies their current world matrix before culling.
    o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere();
    // These decorative curves oscillate below zero too. Three's automatic
    // bounds include only the positive morph target, so include both extrema.
    const geo=o.geometry, morph=geo.morphAttributes.position?.[0];
    if(morph){
      const base=geo.attributes.position,p=new THREE.Vector3(),delta=new THREE.Vector3();
      for(let i=0;i<base.count;i++){
        p.fromBufferAttribute(base,i);delta.fromBufferAttribute(morph,i);
        if(!geo.morphTargetsRelative)delta.sub(p);
        geo.boundingBox.expandByPoint(p.clone().add(delta));
        geo.boundingBox.expandByPoint(p.sub(delta));
      }
      geo.boundingBox.getBoundingSphere(geo.boundingSphere);
    }
  });
  gun.ownMats = true;
  gun.decorTime = 0;
  gun.decor = ['fx_embers','ornament_chain','ornament_sling'].map(n => root.getObjectByName(n)).filter(Boolean);
  for (const mesh of gun.decor) {
    const pos = new THREE.Vector3(), eye = new THREE.Vector3();
    const baseEmission = mesh.userData.decorEmission ??= mesh.material.emissiveIntensity;
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      const distance = mesh.getWorldPosition(pos).distanceTo(camera.getWorldPosition(eye));
      const fade = 1 - THREE.MathUtils.smoothstep(distance, 8, 18);
      const t = gun.decorTime, flame = mesh.name === 'fx_embers';
      mesh.morphTargetInfluences[0] = fade * (flame ? .55*Math.sin(t*7.3)+.25*Math.sin(t*13.1) : .55*Math.sin(t*3.7)+.2*Math.sin(t*5.1));
      if (flame) mesh.material.emissiveIntensity = baseEmission*(1 + .12*fade*Math.sin(t*8.7));
    };
  }
}

export function tickDecor(gun, dt) {
  if (gun.decor) gun.decorTime += Math.min(.1, Math.max(0,dt));
}
