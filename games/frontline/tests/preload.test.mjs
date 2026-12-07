// 첫 화면 모델 미리받기 목록(server/preload.js): 게임 코드가 실제로 요청하는 파일과 맞아야 한다 (주소가 다르면 브라우저가 두 번 받는다)
import fs from 'node:fs';
import path from 'node:path';
import { check, failed, ROOT } from './helpers.mjs';
import { earlyAssetUrls, preloadTags } from '../server/preload.js';

const clientDir = path.join(ROOT, 'client'), contentDir = path.join(ROOT, 'content');
const urls = earlyAssetUrls({ clientDir, contentDir });
// 캐릭터 파일 이름은 코드에서 읽는다 (브라우저용 모듈이라 불러오지 않고 글자로 찾는다)
const m = /CHAR_FILES\s*=\s*\{\s*tp:\s*'([^']+)'\s*,\s*fp:\s*'([^']+)'/.exec(fs.readFileSync(path.join(clientDir, 'js/charassets.js'), 'utf8'));
check(!!m, 'charassets.js 에서 CHAR_FILES 를 찾는다');
const CHAR_FILES = { tp: m && m[1], fp: m && m[2] };
check(urls.includes(`/content/characters/${CHAR_FILES.tp}.glb`) && urls.includes(`/content/characters/${CHAR_FILES.fp}.glb`), '캐릭터 모델 둘이 목록에 있다');
check(urls.some(u => u.startsWith('/content/guns/')), '총 모델이 목록에 있다');
check(urls.every(u => fs.existsSync(path.join(contentDir, u.slice('/content/'.length)))), '목록의 파일이 모두 실제로 있다');
check(new Set(urls).size === urls.length, '중복이 없다');
check(preloadTags(urls).split('\n').length === urls.length && /rel="preload" as="fetch" crossorigin="anonymous"/.test(preloadTags(urls)), '태그는 fetch + 같은 출처 자격(anonymous)');
process.exit(failed() ? 1 : 0);
