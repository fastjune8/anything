// 라이브 첫 접속이 느린 이유 하나: 3D 모델(총·캐릭터 ~2.6MB)은 코드가 전부 받아져 실행된 "뒤에야" 받기 시작한다 (코드 약 5초 → 모델 약 9초가 줄줄이).
//   서버가 index.html 에 "이 파일들을 지금 같이 받아 두라"는 <link rel="preload"> 를 넣어 코드와 모델이 동시에 내려오게 한다.
//   목록은 게임 코드가 실제로 요청하는 주소와 똑같이 만든다 (다르면 브라우저가 두 번 받는다 → tests/preload.test.mjs 가 코드와 맞는지 지킨다).
import fs from 'node:fs';
import path from 'node:path';

const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

export function earlyAssetUrls({ clientDir, contentDir }) {
  const urls = [];
  const add = u => { if (u && fs.existsSync(path.join(contentDir, u.replace(/^\/content\//, ''))) && !urls.includes(u)) urls.push(u); };
  // 캐릭터 (client/js/charassets.js 의 CHAR_FILES) + 슬라이드·앉기 동작
  let src = ''; try { src = fs.readFileSync(path.join(clientDir, 'js/charassets.js'), 'utf8'); } catch { /* 없으면 건너뜀 */ }
  const ch = /CHAR_FILES\s*=\s*\{\s*tp:\s*'([^']+)'\s*,\s*fp:\s*'([^']+)'/.exec(src);
  if (ch) { add(`/content/characters/${ch[1]}.glb`); add(`/content/characters/${ch[2]}.glb`); }
  for (const k of ['slide', 'crouch']) add(`/content/animations/mannequin_${k}_v1.json`);
  // 총 모델 (gunmodels.js: 무기의 model → models.json 의 file)
  const models = readJson(path.join(contentDir, 'models.json')) || [], weapons = readJson(path.join(contentDir, 'weapons.json')) || [];
  for (const w of weapons) { const reg = w.model && models.find(m => m.id === w.model); if (reg) add(`/content/${reg.file}`); }
  // 파츠 (partmodels.js: parts/index.json 의 id → parts/<id>.glb)
  for (const id of readJson(path.join(contentDir, 'parts/index.json')) || []) add(`/content/parts/${id}.glb`);
  // 모델 스킨 (gunskinmodels.js: shop.json skins 의 model)
  for (const s of (readJson(path.join(contentDir, 'shop.json')) || {}).skins || []) if (s.model) add(`/content/${s.model}`);
  return urls;
}

export const preloadTags = urls => urls.map(u => `<link rel="preload" as="fetch" crossorigin="anonymous" href="${u}">`).join('\n');
