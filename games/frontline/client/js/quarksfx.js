// three.quarks 실행기: content/vfx/<id>.json (three.quarks 형식)을 읽어 재생한다. 장면마다 하나씩 만든다.
//   총을 쏠 때처럼 자주 나오는 효과라서, 미리 몇 개 만들어 두고 돌려 쓴다 (쏠 때마다 새로 만들지 않는다)
import { Vector3 } from 'three';
import { BatchedRenderer, QuarksLoader, QuarksUtil } from 'three.quarks';

const _scale = new Vector3(); // decompose 가 돌려주는 크기는 쓰지 않는다 (왼손 총은 좌우로 뒤집혀 있다)
const protos = new Map(); // id → Promise(원본 또는 null). 장면끼리 같이 쓴다
const load = id => {
  if (!protos.has(id)) protos.set(id, new Promise(done => {
    new QuarksLoader().load(`/content/vfx/${id}.json`, done, undefined, e => { console.warn(`효과 ${id} 를 읽지 못함`, e); done(null); });
  }));
  return protos.get(id);
};

// opts.onTop: 깊이 검사 없이 항상 위에 그린다 (1인칭 총구 화염이 총 몸체·조준경에 가려지지 않게)
export function createQuarksLayer(scene, opts = {}) {
  const batch = new BatchedRenderer();
  batch.renderOrder = 8;
  scene.add(batch);
  const pools = new Map(); // id → { list, next }
  const following = new Map(); // 재생 중인 효과 → 따라갈 물체

  // id 효과를 size 개 만들어 둔다. 다 되면 true
  async function prepare(id, size = 4) {
    const proto = await load(id);
    if (!proto) return false;
    if (!pools.has(id)) {
      const list = Array.from({ length: size }, () => {
        const fx = proto.clone(true);
        scene.add(fx);
        if (opts.onTop) QuarksUtil.runOnAllParticleEmitters(fx, e => { const m = e.system.material.clone(); m.depthTest = false; e.system.material = m; });
        QuarksUtil.addToBatchRenderer(fx, batch);
        QuarksUtil.setAutoDestroy(fx, false);
        QuarksUtil.stop(fx);
        return fx;
      });
      pools.set(id, { list, next: 0 });
    }
    return true;
  }

  const place = (fx, target) => { target.updateWorldMatrix(true, false); target.matrixWorld.decompose(fx.position, fx.quaternion, _scale); fx.updateMatrixWorld(true); };

  // o = { follow(따라갈 물체) 또는 pos(Vector3) + dir(앞 방향), scale }. 반환: 재생했는가
  function play(id, o) {
    const pool = pools.get(id);
    if (!pool) return false;
    const fx = pool.list[pool.next = (pool.next + 1) % pool.list.length];
    fx.scale.setScalar(o.scale ?? 1);
    if (o.follow) {
      following.set(fx, o.follow); place(fx, o.follow);
    } else {
      following.delete(fx);
      fx.position.copy(o.pos);
      fx.lookAt(o.pos.x - o.dir.x, o.pos.y - o.dir.y, o.pos.z - o.dir.z); // 효과의 앞은 -Z
      fx.updateMatrixWorld(true);
    }
    QuarksUtil.restart(fx);
    return true;
  }

  function update(dt) {
    for (const [fx, target] of following) place(fx, target);
    batch.update(dt);
  }
  function clear() {
    following.clear();
    for (const p of pools.values()) p.list.forEach(fx => QuarksUtil.stop(fx));
    batch.update(0);
  }
  // 화면(장면)을 떠날 때: 재생을 멈추고 장면에서 뗀다. 원본(protos)은 장면끼리 같이 쓰므로 남긴다
  function dispose() {
    clear();
    for (const p of pools.values()) p.list.forEach(fx => scene.remove(fx));
    pools.clear(); scene.remove(batch);
  }
  const stats = () => ({ active: following.size, pools: pools.size }); // 진단용 (client/js/diagnostics.js)
  return { prepare, play, update, clear, dispose, stats };
}
