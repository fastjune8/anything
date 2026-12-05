import assert from 'node:assert/strict';
import { getMap } from '../shared/maps/index.js';
import { windowDefs, removeWindow } from '../shared/maps/windows.js';
import { castRay } from '../shared/sim/hitscan.js';
import { overlapTop } from '../shared/sim/movement.js';
import { BTN } from '../shared/sim/config.js';
import { Room } from '../server/game/room.js';
import { startServer, connect, sleep } from './helpers.mjs';

const map=getMap('aster'),defs=windowDefs(map.layout);
assert.equal(defs.length,32);
for(const p of defs)for(const q of [-1,1]) {
  const axis=p.w<p.d?'x':'z',o={x:p.x,y:1.52,z:p.z},d={x:0,y:0,z:0};o[axis]+=q*.7;d[axis]=-q;
  const target={id:87,x:p.x,y:0,z:p.z,crouch:false};target[axis]-=q*.65;
  const cs=[...map.layout.colliders],hit=castRay(o,d,1.5,cs,[target]);
  assert.equal(hit.windowId,p.id,'Both faces of every placed pane stop the breaking shot');assert.equal(hit.hits.length,0);assert.equal(hit.n,-1,'Glass does not leave a floating opaque bullet mark');
  assert(removeWindow(cs,p.id));assert(!removeWindow(cs,p.id),'Breaking twice is idempotent');
  const through=castRay(o,d,1.5,cs,[target]);assert.equal(through.hits[0]?.id,87,'Next bullet hits the player behind the broken pane');assert.equal(through.windowId,undefined);
  assert(overlapTop(map.layout.colliders,p.x,1.01,p.z,1.2)>1,'Intact glass blocks a body in the opening');
  assert.equal(overlapTop(cs,p.x,1.01,p.z,1.2),-Infinity,'The empty opening has no ghost glass collider');
  const front={...target};front[axis]=o[axis]+d[axis]*.12;
  assert.equal(castRay(o,d,1.5,map.layout.colliders,[front]).windowId,undefined,'A foreground player prevents breaking glass behind them');
  const wall={minX:o.x-.1,maxX:o.x+.1,minY:0,maxY:3,minZ:o.z-.1,maxZ:o.z+.1};
  wall['min'+axis.toUpperCase()]=o[axis]+d[axis]*.18-.04;wall['max'+axis.toUpperCase()]=o[axis]+d[axis]*.18+.04;
  assert.equal(castRay(o,d,1.5,[...map.layout.colliders,wall],[]).windowId,undefined,'Opaque cover occludes the window');
}
const isolated=Object.create(Room.prototype),other=Object.create(Room.prototype);isolated.setMap('aster');other.setMap('aster');
removeWindow(isolated.map.layout.colliders,0);
assert.equal(windowDefs(other.map.layout).length,32);assert.equal(windowDefs(getMap('aster').layout).length,32,'A broken pane cannot leak into another room or the map cache');
console.log('✓ 64 pane rays, damage blocked before / allowed after, no ghost collision, cover/player occlusion and room isolation');

const srv=await startServer({FORCE_MAP:'aster',MATCH_SECONDS:'14',VICTORY_SECONDS:'.2',RESULTS_SECONDS:'2',BOT_FILL:'0'}),clients=[];
try {
  const a=await connect(srv.port,'WindowShooter').ready(),b=await connect(srv.port,'WindowTarget').ready();clients.push(a,b);
  a.send({t:'qm',mode:'ffa'});b.send({t:'qm',mode:'ffa'});
  const wa=await a.waitFor('welcome'),wb=await b.waitFor('welcome');assert.equal(wa.map,'aster');assert.equal(wb.players.length,2);assert.deepEqual(wa.brokenWindows,[]);
  const p=defs[0],yaw=Math.PI;
  async function place() {
    a.send({t:'tp',p:[p.x,0,p.z-1.25],y:yaw});b.send({t:'tp',p:[p.x,0,p.z+.8],y:0});await sleep(150);
  }
  async function fire() {
    const n=a.all('snap').at(-1).n;
    await a.play([...Array.from({length:42},()=>[0,0,BTN.ads,yaw,0,0,n]),[0,0,BTN.ads|BTN.fire,yaw,0,0,n]]);await sleep(200);
  }
  await place();await sleep(3200);await fire();
  const ea=await a.waitEvent('glass',e=>e.id===p.id,1500),eb=await b.waitEvent('glass',e=>e.id===p.id,1500);
  assert(ea&&eb,`Server must break the shot window: ${JSON.stringify(b.events('shot').at(-1))}`);assert.deepEqual(ea,eb);
  assert.equal(b.all('me').at(-1).hp,150,'The breaking shot stops at the intact pane');
  await fire();assert(b.all('me').at(-1).hp<150,'Subsequent server shot deals damage through the opening');
  assert.equal(a.events('glass').length,1,'Repeated shots do not replay glass break');
  const late=await connect(srv.port,'LateGlassObserver').ready();clients.push(late);late.send({t:'qm',mode:'ffa'});
  assert.deepEqual((await late.waitFor('welcome')).brokenWindows,[p.id],'Late join restores broken panes');
  console.log('✓ Actual server shots: first breaks glass without damage; next damages target; all players and late joins agree');
  assert(await a.waitFor('end',()=>true,15000));a.send({t:'rematch',v:true});b.send({t:'rematch',v:true});
  const restart=await a.waitFor('start',()=>true,6000);assert(restart);assert.deepEqual(restart.brokenWindows,[]);
  await place();await sleep(900);await fire();
  assert.equal(a.events('glass').length,2,'Rematch restores the glass and it can break again');
  console.log('✓ New match restores window geometry/collision state');
} finally {for(const c of clients)c.close();srv.stop();}
