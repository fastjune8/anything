// Server-authoritative, shared screen hits: rotated faces, occlusion, multiplayer and rematch.
import assert from 'node:assert/strict';
import { getMap } from '../shared/maps/index.js';
import { consoleDefs, consoleAtHit } from '../shared/maps/consoles.js';
import { castRay } from '../shared/sim/hitscan.js';
import { BTN } from '../shared/sim/config.js';
import { startServer, connect, sleep } from './helpers.mjs';

const map=getMap('shiftcore'),defs=consoleDefs(map.layout);
assert.equal(defs.length,4);
function worldPoint(d,x,y,z) {
  const c=Math.cos(d.angle),s=Math.sin(d.angle);
  return {x:d.x+(x*c-z*s)*d.s,y:d.y+y,z:d.z+(x*s+z*c)*d.s};
}
function ray(d,x=0,y=1.52,q=-1,extra=[]) {
  const o=worldPoint(d,x,y,q*2.5),f=worldPoint(d,x,y,0);
  const len=Math.hypot(f.x-o.x,f.z-o.z),dir={x:(f.x-o.x)/len,y:0,z:(f.z-o.z)/len};
  return {o,dir,hit:castRay(o,dir,len,map.layout.colliders.concat(extra),[])};
}
for(const d of defs)for(const q of [-1,1]) {
  for(const x of [-3,0,3]) {
    const r=ray(d,x*d.length/9,1.52,q);
    assert.equal(consoleAtHit(defs,r.hit.end,r.hit.n),d.id,'Both faces of every rotated screen accept a real world ray');
  }
  const base=ray(d,0,.35,q),seam=ray(d,1.5*d.length/9,1.52,q);
  assert.equal(consoleAtHit(defs,base.hit.end,base.hit.n),-1,'Cabinet base is not a screen');
  assert.equal(consoleAtHit(defs,seam.hit.end,seam.hit.n),-1,'Frame between screens is not a screen');
}
const d=defs[3],p=worldPoint(d,0,1.5,-1.4);
const blocker={minX:p.x-.15,maxX:p.x+.15,minY:0,maxY:3,minZ:p.z-.15,maxZ:p.z+.15};
const blocked=ray(d,0,1.52,-1,[blocker]).hit;
assert.equal(consoleAtHit(defs,blocked.end,blocked.n),-1,'Intervening cover prevents damage to the screen');
assert.equal(consoleAtHit(defs,ray(d).hit.end,6),-1,'A player hit cannot break the screen behind the player');
console.log('✓ 24 real screen rays; cabinet/frame misses; foreground cover and player occlusion');

const srv=await startServer({FORCE_MAP:'shiftcore',MATCH_SECONDS:'12',VICTORY_SECONDS:'.2',RESULTS_SECONDS:'2',BOT_FILL:'0'}),clients=[];
try {
  const a=await connect(srv.port,'PanelShooter').ready(),b=await connect(srv.port,'PanelObserver').ready();clients.push(a,b);
  a.send({t:'qm',mode:'ffa'});b.send({t:'qm',mode:'ffa'});
  const wa=await a.waitFor('welcome'),wb=await b.waitFor('welcome');
  assert.equal(wa.map,'shiftcore');assert.deepEqual(wa.brokenConsoles,[]);assert.equal(wb.players.length,2);
  async function fire(def) {
    const {o,dir}=ray(def),yaw=Math.atan2(-dir.x,-dir.z);
    a.send({t:'tp',p:[o.x,0,o.z],y:yaw});await sleep(90);
    const n=a.all('snap').at(-1).n;
    await a.play([...Array.from({length:42},()=>[0,0,BTN.ads,yaw,0,0,n]),[0,0,BTN.ads|BTN.fire,yaw,0,0,n]]);
  }
  for(const def of defs) {
    await fire(def);
    const ea=await a.waitEvent('console',e=>e.id===def.id,1500),eb=await b.waitEvent('console',e=>e.id===def.id,1500);
    assert(ea&&eb,`Panel ${def.id}: shooter and observer both receive the authoritative fault; last shot ${JSON.stringify(b.events('shot').at(-1))}; pose ${JSON.stringify(a.all('me').at(-1)?.ps)}`);
    assert.deepEqual(ea,eb);assert.equal(ea.p.length,3);
  }
  await fire(defs[3]);await sleep(200);
  assert.equal(a.events('console').length,4,'Repeated hits do not replay a broken console fault');
  const late=await connect(srv.port,'LatePanelObserver').ready();clients.push(late);
  late.send({t:'qm',mode:'ffa'});
  const wl=await late.waitFor('welcome');
  assert.deepEqual(wl.brokenConsoles.slice().sort(),[0,1,2,3],'Late join receives every broken console');
  console.log('✓ Real WebSocket shots break all four panels; observers agree; repeat hits suppressed; late join restored');
  assert(await a.waitFor('end',()=>true,15000),'Timed match ends');
  a.send({t:'rematch',v:true});
  const restart=await a.waitFor('start',()=>true,6000);
  assert(restart);assert.equal(restart.map,'shiftcore');assert.deepEqual(restart.brokenConsoles,[]);
  await fire(defs[3]);
  const end=Date.now()+1500;
  while(a.events('console').length<5&&Date.now()<end)await sleep(30);
  assert.equal(a.events('console').length,5,'Same panel can be broken again after a new match');
  console.log('✓ Rematch restores all screens and a fresh hit can break them again');
} finally {for(const c of clients)c.close();srv.stop();}
