// 스킨 도감 (개발용): 게임에 있는 모든 스킨을 실제 3D 총 모델에 입혀서 본다 (로비 미리보기와 같은 렌더러·같은 스킨 입히기). 카드 = 옆모습 사진, 클릭 = 오른쪽에서 끌어 돌려 보기. 얻는 곳도 함께 적는다.
//   /studio/skins.html — 개발 서버에서만 열린다. 값은 content/shop.json · pass.json · store.json 에서 그대로 읽는다.
import { SHOP_SKINS, RARITY, FREE_SKINS } from '/shared/shop.js';
import { TIERS } from '/shared/pass.js';
import { PRODUCTS } from '/shared/store.js';
import { WEAPONS } from '/shared/weapons.js';
import { createGunView } from '/js/lobbyview.js';

const $ = id => document.getElementById(id);
const passAt = new Map(); // 스킨 id → 'N단계 무료/프리미엄'
TIERS.forEach((t, i) => { for (const track of ['free', 'premium']) if (t[track]?.type === 'skin') passAt.set(t[track].id, `배틀패스 ${i + 1}단계 ${track === 'free' ? '무료' : '프리미엄'}`); });
const cashAt = new Map(PRODUCTS.size ? [...PRODUCTS.values()].flatMap(p => (p.skins || []).map(id => [id, `유료 상품 · ${p.name}`])) : []);

const sourceOf = s => (s.tribute ? '헌정 스킨 (지급 전용)' : null) || passAt.get(s.id) || cashAt.get(s.id) || (s.paint ? '상점 · 무기 도색' : s.model ? '상점 · 모델 스킨(항상 판매)' : s.price ? `상점 · ◆ ${s.price.toLocaleString('ko-KR')}` : '획득 경로 없음');
const groupOf = s => (s.tribute ? 'tribute' : s.season ? 'pass' : cashAt.has(s.id) ? 'cash' : s.paint ? 'paint' : 'shop');
const GROUPS = { all: '전체', pass: '배틀패스', shop: '상점', cash: '유료', tribute: '헌정', paint: '무기 도색' };
const list = [...SHOP_SKINS.values()];
let group = 'pass', weapon = 'ar', picked = null;
const view = createGunView($('gv'), $('stage'));
const shots = new Map(); // 무기:스킨 → 사진

$('weapon').replaceChildren(...WEAPONS.filter(w => w.model).map(w => Object.assign(document.createElement('option'), { value: w.id, textContent: w.name || w.id })));
$('weapon').value = weapon;
$('weapon').onchange = () => { weapon = $('weapon').value; draw(); };
$('filters').replaceChildren(...Object.entries(GROUPS).map(([k, v]) => { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: `${v} ${k === 'all' ? list.length : list.filter(s => groupOf(s) === k).length}` }); b.dataset.g = k; b.onclick = () => { group = k; draw(); }; return b; }));

const weaponOf = s => s.weapon || weapon;
function photo(s) { const k = `${weaponOf(s)}:${s.id}`; if (!shots.has(k)) shots.set(k, view.snapshot(weaponOf(s), s.id)); return shots.get(k); }
function pick(s) {
  picked = s.id; view.show(weaponOf(s), s.id);
  $('vname').textContent = `${s.name} · ${RARITY[s.rarity].name}`; $('vinfo').textContent = `${s.id} · ${sourceOf(s)} · ${WEAPONS.find(w => w.id === weaponOf(s))?.name || weaponOf(s)}`;
  for (const c of $('grid').children) c.classList.toggle('on', c.dataset.id === s.id);
}
function card(s) {
  const r = RARITY[s.rarity], el = document.createElement('div');
  el.className = 'card'; el.dataset.id = s.id; el.onclick = () => pick(s);
  const art = document.createElement('img'); art.alt = s.name; art.loading = 'lazy';
  setTimeout(() => { art.src = photo(s); }, 0); // 하나씩 찍는다 (한 번에 찍으면 화면이 멈춘다)
  const head = document.createElement('div');
  head.innerHTML = `<b></b> <span class="tag" style="background:${r.color}">${r.name}</span><br><small></small>`;
  head.querySelector('b').textContent = s.name; head.querySelector('small').textContent = s.id + (s.pattern ? ` · 무늬 ${s.pattern.type}` : ' · 색만') + (s.weapon ? ` · ${s.weapon} 전용` : '');
  const src = Object.assign(document.createElement('div'), { className: 'src', textContent: sourceOf(s) });
  const cols = document.createElement('div'); cols.className = 'cols';
  for (const k of ['body', 'body2', 'dark', 'metal', 'accent', 'core']) { const i = document.createElement('i'); i.style.background = s.colors[k]; i.title = `${k} ${s.colors[k]}`; cols.append(i); }
  el.append(art, head, src, cols);
  return el;
}
function draw() {
  for (const b of $('filters').children) b.classList.toggle('on', b.dataset.g === group);
  const shown = list.filter(s => group === 'all' || groupOf(s) === group);
  $('grid').replaceChildren(...shown.map(card));
  if (picked && shown.some(s => s.id === picked)) pick(shown.find(s => s.id === picked)); else if (shown.length) pick(shown[0]);
  $('count').textContent = `${shown.length}개 · 기본(무료) 스킨 ${FREE_SKINS.length}개는 제외`;
}
draw();
