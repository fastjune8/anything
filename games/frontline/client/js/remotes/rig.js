// 3인칭 몸 한 벌: 모델·색·이름표·부활 보호 막·줄
import * as THREE from 'three';
import { MAX_HP } from '/shared/constants.js';
import { WEAPONS } from '/shared/weapons.js';
import { buildGun, buildSoldier } from '../guns.js';
import { TPAnimator, newCharState } from '../charanim.js';
import { scene } from '../scene.js';
import { flashTex } from '../textures.js';
import { V3, MODE_CFG } from '../util.js';
import { dress, setTeamColor } from '../outfit.js';
import { unpackOutfit } from '/shared/cosmetics.js';

// 3인칭 모델은 방 최대 인원만큼 미리 만들어 두고, 들어오는 사람에게 하나씩 배정한다.
const RIG_COLORS = [[0x6a6048, 0x3a3d2c], [0x4a5a6a, 0x2c333d], [0x6a4a48, 0x3d2c2c], [0x4a6a52, 0x2c3d33],
  [0x6a6a48, 0x3d3d2c], [0x5a4a6a, 0x332c3d], [0x48666a, 0x2c3d3d], [0x6a5448, 0x3d332c]];
export const TAG_W = 160, TAG_H = 36;      // 이름표 캔버스 크기
const TEAM_MODE = () => MODE_CFG.teams > 0;
export const TAG_RANGE = 90;                // 이 거리(m) 밖에서는 이름표를 숨긴다
export const TEAM_COLORS = { ally: [0x3f5f8a, 0x243650], foe: [0x8a3d35, 0x4f231f] };
// 캐릭터 모델이 있으면 그것, 없으면 예전 상자 병사 (soldier 와 같은 모양의 객체: root, mats)
function makeBody(i) {
  const [uniform, vest] = RIG_COLORS[i % RIG_COLORS.length];
  const anim = TPAnimator.create();
  if (!anim) return { soldier: buildSoldier({ uniform, vest }), anim: null };
  const tint = { color: new THREE.Color() };
  return { soldier: { root: anim.root, mats: { uniform: tint.color, vest: new THREE.Color() } }, anim, tint };
}
// 팀/사람 색: 옷을 입었으면 옷의 team 색 칸, 아니면(옷 기능 이전) 캐릭터 재질 색을 기본 회색과 섞는다
export function paintBody(rig, hex) {
  if (!rig.anim) return;
  if (rig.outfit) { setTeamColor(rig.outfit, hex); return; }
  for (const m of rig.anim.inst.mats) m.color.setHex(0xadadad).lerp(new THREE.Color(hex), 0.45);
}
export function makeRig(i) {
  const { soldier, anim } = makeBody(i);
  soldier.root.visible = false;
  scene.add(soldier.root);
  const guns = WEAPONS.map(w => {
    const g = buildGun(w.id, false, {}, false); g.group.visible = false; // 작게 보이므로 질감 셰이더 없이
    if (!anim) soldier.gunSlot.add(g.group);
    else if (w.kind === 'akimbo') { g.twin = buildGun(w.id, false, {}, false); g.twin.group.visible = false; g.twin.group.traverse(o => { if (o.isMesh) o.castShadow = true; }); }
    g.group.traverse(o => { if (o.isMesh) o.castShadow = true; });
    return g;
  });
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
  flash.scale.setScalar(0.7); flash.visible = false; scene.add(flash);
  // 머리 위 이름표 + 체력바 (벽 뒤에서는 가려진다)
  const tagCanvas = document.createElement('canvas'); tagCanvas.width = TAG_W; tagCanvas.height = TAG_H;
  const tagTex = new THREE.CanvasTexture(tagCanvas); tagTex.colorSpace = THREE.SRGBColorSpace;
  const bar = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, depthWrite: false, fog: false, toneMapped: false }));
  bar.center.set(0.5, 0); // 아래쪽을 기준으로 해서 크기가 커져도 머리를 가리지 않고 위로 자란다
  bar.visible = false; scene.add(bar);
  const rig = { soldier, anim, guns, flash, flashT: 0, used: false, bar, tagCanvas, tagTex, tagKey: '', cs: newCharState(), ck: 'null' };
  rig.outfit = anim ? dress(anim.inst, unpackOutfit(null), { view: 'tp' }) : null; // 기본 옷. 입장 정보(ck)를 받으면 바뀐 슬롯만 갈아입는다
  paintBody(rig, RIG_COLORS[i % RIG_COLORS.length][0]);
  return rig;
}
// 이름 + 체력바를 캔버스에 그린다. 이름/체력/팀이 바뀔 때만 다시 그린다.
export function drawTag(rig, name, hp, ally) {
  const g = rig.tagCanvas.getContext('2d'), k = Math.max(0, Math.min(1, hp / MAX_HP));
  g.clearRect(0, 0, TAG_W, TAG_H);
  g.font = 'bold 17px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let label = name;
  while (label.length > 1 && g.measureText(label).width > TAG_W - 8) label = label.slice(0, -1); // 너무 길면 자른다
  if (label !== name) label += '…';
  g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,0.8)'; g.strokeText(label, TAG_W / 2, 12);
  g.fillStyle = TEAM_MODE() ? (ally ? '#7fbcff' : '#ff8a7d') : '#ffffff'; g.fillText(label, TAG_W / 2, 12);
  g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(16, 25, TAG_W - 32, 9);
  g.fillStyle = ally ? '#5aa9ff' : k > 0.6 ? '#e9ecef' : k > 0.3 ? '#ffb43a' : '#ff4b3a';
  g.fillRect(17, 26, Math.round((TAG_W - 34) * k), 7);
  rig.tagTex.needsUpdate = true;
}

// 부활 보호 막 · 그래플 줄 (모두 공용 재질)
const bubbleGeo = new THREE.SphereGeometry(0.62, 18, 12);
export const bubbleMat = new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
const ropeMat = new THREE.LineBasicMaterial({ color: 0x2a2a2a });
export function extras(rig) {
  if (rig.bubble) return;
  rig.bubble = new THREE.Mesh(bubbleGeo, bubbleMat); rig.bubble.scale.set(1, 1.55, 1); rig.bubble.visible = false; scene.add(rig.bubble);
  const g = new THREE.BufferGeometry().setFromPoints([new V3(), new V3()]);
  rig.rope = new THREE.Line(g, ropeMat); rig.rope.visible = false; rig.rope.frustumCulled = false; scene.add(rig.rope);
}
