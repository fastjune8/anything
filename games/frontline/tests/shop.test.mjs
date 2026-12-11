// 상점 시험: 진열·코인 규칙(shared/shop.js) + 실제 서버에서 구매·장착·소유 검사·재시작 후 유지
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { check, failed, startServer, connect, sleep } from './helpers.mjs';
import { SHOP_SKINS, FREE_SKINS, START_COINS, dailyOffer, paintsFor, MODEL_SKINS, fitsWeapon, shopDay, shopEndsIn, matchCoins, sanitizeGunSkins, PATTERNS } from '../shared/shop.js';
import { TYPES, GLSL } from '../client/js/gunpattern/shader.js';
import { SKINS } from '../client/js/modelrules.js';
import { WEAPONS } from '../shared/weapons.js';

console.log('[상점 규칙]');
check(JSON.stringify(FREE_SKINS) === JSON.stringify(Object.keys(SKINS)), '무료 스킨 = 총 모델의 기본 프리셋 (원래 쓰던 스킨은 계속 무료)');
const a = dailyOffer(100), b = dailyOffer(100);
check(JSON.stringify(a) === JSON.stringify(b) && new Set([a.featured, ...a.list]).size === a.list.length + 1, '같은 날은 같은 진열, 겹치는 상품 없음');
check(Array.from({ length: 400 }, (_, d) => dailyOffer(d)).every(o => [o.featured, ...o.list].some(id => SHOP_SKINS.get(id).price <= START_COINS)), '어느 날이든 시작 코인으로 살 수 있는 상품이 있다');
check(shopDay(Date.UTC(2026, 0, 1, 23, 59)) !== shopDay(Date.UTC(2026, 0, 2, 0, 0)) && shopEndsIn(Date.UTC(2026, 0, 2)) === 86400000, '한국 시간 오전 9시(UTC 0시)에 바뀐다');
check(WEAPONS.every(w => paintsFor(w.id).length >= 12) && new Set(WEAPONS.flatMap(w => paintsFor(w.id).map(s => s.id))).size === WEAPONS.length * 12, `모든 무기에 도색 12종 (총 ${WEAPONS.length * 12}개)`);
check(Array.from({ length: 100 }, (_, d) => dailyOffer(d)).every(o => [o.featured, ...o.list].every(id => !SHOP_SKINS.get(id).weapon)), '도색은 오늘의 진열에 섞이지 않는다');
const arPaint = paintsFor('ar')[0].id;
check(JSON.stringify(sanitizeGunSkins({ ar: arPaint, mp5: arPaint }, [arPaint], ['ar', 'mp5'])) === JSON.stringify({ ar: arPaint }), '도색은 그 무기에만 입힌다');
const D = SHOP_SKINS.get('desperado');
check(D.name === '데스페라도' && D.rarity === 'mythic' && D.price === 20000 && MODEL_SKINS.includes(D) && fs.existsSync(new URL(`../content/${D.model}`, import.meta.url)), '데스페라도: 신화, 20000코인, 모델 파일이 있다');
check(fitsWeapon('desperado', 'awm') && !fitsWeapon('desperado', 'ar') && !paintsFor('awm').includes(D) && Array.from({ length: 100 }, (_, d) => dailyOffer(d)).every(o => ![o.featured, ...o.list].includes('desperado')), '데스페라도: 저격소총 전용, 도색·날짜 진열과 별개 (항상 판다)');
const fancy = [...SHOP_SKINS.values()].filter(s => s.pattern && !s.gacha); // 영웅·전설·헌정: 무늬가 있는 스킨. 뽑기 전용은 기존 무늬의 색 변형이라 뺀다
check(fancy.length === PATTERNS.length && new Set(fancy.map(s => s.pattern?.type)).size === PATTERNS.length && [...SHOP_SKINS.values()].every(s => s.rarity !== 'rare' || !s.pattern), '무늬 있는 스킨(영웅·전설·헌정)은 저마다 다른 무늬, 희귀(색만)는 무늬 없음');
const cssDir = new URL('../client/css/', import.meta.url), css = fs.readdirSync(cssDir).map(f => fs.readFileSync(new URL(f, cssDir), 'utf8')).join('\n');
check(PATTERNS.every((p, i) => css.includes(`.swatch.pat-${p} `) && TYPES[p] === i + 1 && GLSL.includes(`uSkType == ${i + 1})`) && !GLSL.includes('undefined')), '무늬마다 총에 그리는 법과 상점 견본이 있다');
const r = { sec: 600, kills: 10, assists: 3, caps: 2, result: 'win' };
check(matchCoins(r) === 40 + 60 + 60 + 9 + 20 + 80 && matchCoins({ ...r, sec: 59 }) === 0 && matchCoins({ ...r, kills: 999 }) === 400, '경기 코인: 1분 미만 0, 한 판 최대 400');
check(JSON.stringify(sanitizeGunSkins({ ar: 'aurora', mp5: '사막', awm: 'lava', nope: '사막', m870: '기본', m249: '__proto__' }, ['lava'], ['ar', 'mp5', 'awm', 'm870', 'm249'])) === JSON.stringify({ mp5: '사막', awm: 'lava' }), '갖지 않은 스킨·모르는 값은 뺀다');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-shop-'));
const env = { PERSIST: 'on', DATA_DIR: dir, BOT_FILL: '0' };
const servers = [];
try {
  console.log('[서버: 구매 · 장착]');
  {
    const rich = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-shop-rich-'));
    fs.writeFileSync(path.join(rich, 'accounts.json'), JSON.stringify([{ id: 1, token: 'rich', name: '부자', tag: '2222', created: 1, xp: 0, level: 1, coins: 20000, owned: [], stats: { playSec: 0, matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, caps: 0, weapons: {} }, friends: [], requests: [], loadout: null, outfit: null }]));
    const S0 = await startServer({ ...env, DATA_DIR: rich }); servers.push(S0);
    const R = await connect(S0.port, 'x', 'rich').ready();
    R.send({ t: 'buy', id: 'desperado' });
    await R.waitFor('bought', m => m.id === 'desperado');
    check(R.all('profile').pop().me.coins === 0, '데스페라도 구매: 20000코인');
    R.send({ t: 'lo', skins: { awm: 'desperado', ar: 'desperado' } });
    const lo = await R.waitFor('lo', m => m.skins);
    check(lo.skins.awm === 'desperado' && !lo.skins.ar, '저격소총에만 장착된다');
    R.ws.close(); S0.stop();
    await sleep(300); fs.rmSync(rich, { recursive: true, force: true });
  }
  // 상점이 생기기 전의 계정 파일
  fs.writeFileSync(path.join(dir, 'accounts.json'), JSON.stringify([{ id: 1, token: 'old-token', name: '고참', tag: '1111', created: 1, xp: 5, level: 3, stats: { playSec: 0, matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, caps: 0, weapons: {} }, friends: [], requests: [], loadout: null, outfit: null }]));
  let S = await startServer(env); servers.push(S);
  const old = await connect(S.port, 'x', 'old-token').ready();
  check(old.acc.level === 3 && old.acc.coins === START_COINS && old.acc.owned.length === 0, '예전 계정: 전적은 그대로, 시작 코인을 받는다');
  const A = await connect(S.port, '구매자').ready();
  const token = A.find('hi').token;
  A.send({ t: 'shop' });
  const shop = await A.waitFor('shop');
  const offered = [shop.featured, ...shop.list];
  const cheap = offered.map(id => SHOP_SKINS.get(id)).sort((x, y) => x.price - y.price)[0];
  const missing = [...SHOP_SKINS.keys()].find(id => !offered.includes(id));
  A.send({ t: 'lo', skins: { ar: cheap.id, mp5: '사막' } });
  const before = await A.waitFor('lo', m => m.skins);
  check(!before.skins.ar && before.skins.mp5 === '사막', '사기 전에는 상점 스킨을 입을 수 없다 (무료 스킨은 된다)');
  A.send({ t: 'buy', id: missing });
  check(!!await A.waitFor('note', m => /없는 상품/.test(m.text)), '오늘 진열되지 않은 상품은 살 수 없다');
  A.send({ t: 'buy', id: cheap.id, price: 0 });
  await A.waitFor('bought', m => m.id === cheap.id);
  const p = A.all('profile').pop().me;
  check(p.coins === START_COINS - cheap.price && p.owned.includes(cheap.id), '구매: 서버의 값만큼 코인이 줄고 내 것이 된다');
  A.send({ t: 'buy', id: cheap.id });
  check(!!await A.waitFor('note', m => /이미/.test(m.text)), '같은 스킨은 두 번 사지 않는다');
  const dear = offered.map(id => SHOP_SKINS.get(id)).find(s => s.id !== cheap.id && s.price > p.coins);
  A.send({ t: 'buy', id: dear.id });
  check(!!await A.waitFor('note', m => /부족/.test(m.text)), '코인이 모자라면 살 수 없다');
  A.msgs.length = 0;
  A.send({ t: 'lo', skins: { ar: cheap.id } });
  check((await A.waitFor('lo', m => m.skins)).skins.ar === cheap.id, '산 스킨은 입을 수 있다');
  A.send({ t: 'qm', mode: 'ffa' });
  const w = await A.waitFor('welcome');
  const B = await connect(S.port, '구경꾼').ready();
  B.send({ t: 'qm', mode: 'ffa' });
  const wb = await B.waitFor('welcome');
  check(w && wb && wb.players.find(x => x.id === w.id).gs.ar === cheap.id, '경기에서 다른 사람에게도 스킨이 전달된다');

  const C = await connect(S.port, '도색').ready(), paint = paintsFor('mp5')[3];
  C.send({ t: 'buy', id: paint.id });
  await C.waitFor('bought', m => m.id === paint.id);
  check(C.all('profile').pop().me.coins === START_COINS - paint.price, '도색은 진열과 상관없이 살 수 있다');
  C.send({ t: 'lo', skins: { mp5: paint.id, ar: paint.id } });
  const worn = (await C.waitFor('lo', m => m.skins)).skins;
  check(worn.mp5 === paint.id && !worn.ar, '서버도 다른 무기에는 입혀 주지 않는다');

  console.log('[재시작 후 유지]');
  await sleep(2200); S.stop(); await sleep(300);
  S = await startServer(env); servers.push(S);
  const A2 = await connect(S.port, 'x', token).ready();
  check(A2.acc.coins === START_COINS - cheap.price && A2.acc.owned.includes(cheap.id) && A2.find('hi').skins.ar === cheap.id, '서버를 다시 켜도 코인·소유·장착이 남는다');
} finally {
  for (const s of servers) s.stop();
  await sleep(200);
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(failed() ? 1 : 0);
