import assert from 'node:assert/strict';
import { getMap } from '../shared/maps/index.js';
import { findVault } from '../shared/vault.js';
import { rampTop } from '../shared/collision.js';
import { BODY, DT, MOVE } from '../shared/sim/config.js';
import { newMove, stepMove, NO_MOVE, overlapTop, bodyH } from '../shared/sim/movement.js';

const opts={radius:BODY.RADIUS,standH:BODY.STAND_H,crouchH:BODY.CROUCH_H,minH:BODY.STEP};
const wall={minX:-1,maxX:1,minZ:-1.1,maxZ:-.9,minY:0,maxY:1},origin={x:0,y:0,z:0},forward={x:0,z:-1};
const flat=findVault([wall],origin,forward,opts);
assert.equal(flat?.type,'vault');assert.equal(flat.to[1],0);
const window=findVault([wall,{...wall,minY:2.35,maxY:4}],origin,forward,opts);
assert.equal(window?.type,'vault');assert(window.duck<=BODY.CROUCH_H+.001,'Window vault still ducks below its lintel');
assert.equal(findVault([wall,{minX:-2,maxX:2,minY:1.4,maxY:3,minZ:-2,maxZ:0}],origin,forward,opts),null,'Low ceiling blocks vault');
for(const axis of ['x','z'])for(const up of [-1,1]) {
  const r={minX:-3,maxX:3,minZ:-3,maxZ:3,minY:0,maxY:2,ramp:{axis,up}};
  const pos={x:0,z:0,y:rampTop(r,0,0,BODY.RADIUS)},dir=axis==='x'?{x:up,z:0}:{x:0,z:up};
  assert.equal(findVault([r],pos,dir,opts),null,'A bare slope is walked, not vaulted');
}
console.log('✓ Flat barriers, crouched windows, headroom and bare ramps retain their vault behavior');

// Reproduce with the shipping map and real tick inputs, including sprint+crouch
// during the vault and a slide after accelerating off the post. Check every
// animation/physics frame, not only the final precomputed landing point.
const cs=getMap('shiftcore').layout.colliders,ramps=cs.filter(c=>c.ramp);
assert.equal(ramps.length,2);
let vaults=0,frames=0,slides=0;
for(const r of ramps) {
  const posts=cs.filter(c=>!c.ramp&&Math.abs(c.maxY-c.minY-1.05)<1e-5&&c.minX>r.minX-.1&&c.maxX<r.maxX+.1&&c.minZ>r.minZ-.1&&c.maxZ<r.maxZ+.1);
  assert.equal(posts.length,12,'Both railings and all six posts are exercised');
  let rampVaults=0;
  for(const p of posts)for(let angle=0;angle<16;angle++)for(const distance of [.45,.6,.8,1]) {
    const a=angle*Math.PI/8,dir={x:Math.cos(a),z:Math.sin(a)},x=(p.minX+p.maxX)/2-dir.x*distance,z=(p.minZ+p.maxZ)/2-dir.z*distance;
    const y=rampTop(r,x,z,BODY.RADIUS),yaw=Math.atan2(-dir.x,-dir.z);
    if(x+BODY.RADIUS<=r.minX||x-BODY.RADIUS>=r.maxX||z+BODY.RADIUS<=r.minZ||z-BODY.RADIUS>=r.maxZ||overlapTop(cs,x,y,z,BODY.STAND_H)!==-Infinity)continue;
    for(const crouchAt of [0,60,Infinity]) {
      const s=newMove(x,y,z,yaw);s.vx=dir.x*MOVE.sprint;s.vz=dir.z*MOVE.sprint;
      if(!stepMove(s,{...NO_MOVE,fwd:1,sprint:true,jump:true},cs,DT).vaultStart)continue;
      vaults++;rampVaults++;
      for(let tick=0;tick<100;tick++) {
        const ev=stepMove(s,{...NO_MOVE,fwd:1,sprint:true,crouch:tick>=crouchAt},cs,DT);frames++;if(ev.slideStart)slides++;
        for(const slope of ramps)if(s.x+BODY.RADIUS>slope.minX&&s.x-BODY.RADIUS<slope.maxX&&s.z+BODY.RADIUS>slope.minZ&&s.z-BODY.RADIUS<slope.maxZ&&s.y+bodyH(s)>slope.minY) {
          assert(s.y>=rampTop(slope,s.x,s.z,BODY.RADIUS)-.001,`Vault/slide enters ramp: ${JSON.stringify({from:[x,y,z],yaw,crouchAt,tick,x:s.x,y:s.y,z:s.z,vault:!!s.vault})}`);
        }
      }
      assert.equal(s.vault,null,'Vault completes');
    }
  }
  assert(rampVaults>900,'Test reaches valid vaults on this side of the map');
}
assert(slides>100,'Sprinting after vaults really enters the slide state');
console.log(`✓ Both core ramps: ${vaults} post vaults, ${frames} frames, ${slides} slides without slope penetration`);
