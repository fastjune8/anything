// 총구 화염 효과를 만들어 content/vfx/muzzle_flash.json 으로 저장한다 (three.quarks 형식).
//   node tools/vfx/make_muzzle.mjs     ※ 편집기에서 고친 파일은 다시 실행하면 덮어쓴다
//   구성: 섬광(별 모양) → 앞으로 뻗는 불꽃 → 옆으로 튀는 불티 → 옅은 연기. 효과의 앞은 -Z
import fs from 'node:fs';
import * as THREE from 'three';
import {
  ParticleSystem, RenderMode, ConstantValue, IntervalValue, ConstantColor, PointEmitter, ConeEmitter,
  SizeOverLife, ColorOverLife, PiecewiseBezier, Bezier, Gradient, Vector3, Vector4,
} from 'three.quarks';

// 무늬: 코드로 그린다 (이미지 파일 없음). shade(x, y: -1~1) → 불투명도
function texture(name, shade) {
  const S = 64, data = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const a = Math.max(0, Math.min(1, shade((i + 0.5) / S * 2 - 1, (j + 0.5) / S * 2 - 1)));
    data.set([255, 255, 255, Math.round(a * 255)], (j * S + i) * 4);
  }
  const t = new THREE.DataTexture(data, S, S); t.name = name; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
const soft = texture('soft', (x, y) => (1 - Math.hypot(x, y)) ** 2);
// 각진 별: 네 갈래 + 가운데 마름모 (로우폴리 느낌)
const star = texture('star', (x, y) => { const d = Math.sqrt(Math.abs(x)) + Math.sqrt(Math.abs(y)); return (1 - d) * 5 + Math.max(0, 0.45 - Math.abs(x) - Math.abs(y)) * 3; });

const rgba = (hex, a = 1) => { const c = new THREE.Color(hex); return new Vector4(c.r, c.g, c.b, a); };
const curve = (a, b, c, d) => new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
const fade = (from, to) => new ColorOverLife(new Gradient(
  [[new Vector3(...new THREE.Color(from).toArray()), 0], [new Vector3(...new THREE.Color(to).toArray()), 1]],
  [[1, 0], [0.85, 0.4], [0, 1]]));

const root = new THREE.Group(); root.name = 'muzzle_flash';
function layer(name, o) {
  const system = new ParticleSystem({
    duration: 0.3, looping: false, worldSpace: false, autoDestroy: false,
    emissionOverTime: new ConstantValue(0),
    emissionBursts: [{ time: 0, count: new ConstantValue(o.count), cycle: 1, interval: 0.01, probability: 1 }],
    shape: o.shape || new PointEmitter(),
    startLife: new IntervalValue(...o.life), startSpeed: new IntervalValue(...o.speed), startSize: new IntervalValue(...o.size),
    startRotation: o.spin ? new IntervalValue(0, Math.PI * 2) : new ConstantValue(0),
    startColor: new ConstantColor(rgba('#ffffff', o.alpha ?? 1)),
    material: new THREE.MeshBasicMaterial({ map: o.map, transparent: true, depthWrite: false, toneMapped: false, blending: o.blend ?? THREE.AdditiveBlending, side: THREE.DoubleSide }),
    renderMode: o.stretch ? RenderMode.StretchedBillBoard : RenderMode.BillBoard,
    rendererEmitterSettings: o.stretch ? { speedFactor: o.stretch[0], lengthFactor: o.stretch[1] } : {},
    renderOrder: o.order ?? 1,
    behaviors: [new SizeOverLife(o.grow), fade(...o.color)],
  });
  const e = system.emitter; e.name = name;
  e.rotation.y = Math.PI; // 원뿔은 +Z 로 뿜으므로 뒤집어 총 앞(-Z)으로
  if (o.z) e.position.z = o.z;
  root.add(e);
}

layer('섬광', { count: 1, life: [0.07, 0.08], speed: [0, 0], size: [0.18, 0.23], spin: true, map: star, grow: curve(1, 1.15, 0.8, 0.3), color: ['#fff6d8', '#ff9a2a'], order: 3 });
layer('속불', { count: 1, life: [0.08, 0.09], speed: [0, 0], size: [0.1, 0.12], map: soft, grow: curve(1, 1, 0.6, 0.2), color: ['#ffffff', '#ffc050'], order: 4 });
layer('앞 불꽃', { count: 7, life: [0.06, 0.1], speed: [2.5, 5], size: [0.05, 0.09], map: soft, stretch: [0.03, 1.6], shape: new ConeEmitter({ radius: 0.015, angle: 0.22, thickness: 1 }), grow: curve(1, 0.9, 0.5, 0.1), color: ['#ffe29a', '#ff5a10'], order: 2 });
layer('불티', { count: 9, life: [0.08, 0.18], speed: [2, 6], size: [0.012, 0.022], map: soft, stretch: [0.02, 2], shape: new ConeEmitter({ radius: 0.01, angle: 0.75, thickness: 1 }), grow: curve(1, 0.85, 0.55, 0), color: ['#ffd070', '#ff3a08'], order: 2 });
layer('연기', { count: 3, life: [0.2, 0.3], speed: [0.2, 0.6], size: [0.08, 0.12], map: soft, alpha: 0.22, blend: THREE.NormalBlending, shape: new ConeEmitter({ radius: 0.02, angle: 0.4, thickness: 1 }), grow: curve(0.6, 1.3, 1.8, 2.2), color: ['#b8aea2', '#6a645e'], z: -0.04, order: 0 });

const out = new URL('../../content/vfx/muzzle_flash.json', import.meta.url);
fs.writeFileSync(out, JSON.stringify(root.toJSON()) + '\n');
console.log('저장:', out.pathname);
