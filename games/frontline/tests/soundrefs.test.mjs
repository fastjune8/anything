// 음원 참조 점검: 설정(weapons.json, audioAssets.js)이 가리키는 소리 파일이 모두 있고 읽을 수 있는 WAV 인가.
// 어떤 음원 뱅크를 쓰든 (녹음 · 합성 arsenal_v3) 맞는 점검이다. 없는 파일은 브라우저에서 조용히 합성음으로 바뀌어 "소리가 장난감 같다"로만 보인다.
import fs from 'node:fs';
import path from 'node:path';
import { check, failed, ROOT } from './helpers.mjs';
import { WEAPONS } from '../shared/weapons.js';
import { MECH_FILES, WEAPON_MECH_FILES, FEEDBACK_FILES, SKILL_FILES, HIT_FILES } from '../client/js/audioAssets.js';

const refs = new Map();
const add = (file, why) => { if (file) refs.set(file, why); };
for (const w of WEAPONS) if (w.snd && w.snd.file) for (let i = 1; i <= (w.snd.file.includes('{n}') ? w.snd.vars || 1 : 1); i++) add(w.snd.file.replace('{n}', i), `${w.id} 총성`);
for (const [id, bank] of Object.entries(WEAPON_MECH_FILES)) for (const [k, f] of Object.entries(bank)) add(f, `${id} ${k}`);
for (const [k, f] of Object.entries({ ...MECH_FILES, ...FEEDBACK_FILES, ...SKILL_FILES })) add(f, `공용 ${k}`);

for (const f of HIT_FILES) add(f, '맞힘 소리');

const bad = [];
for (const [file, why] of refs) {
  const p = path.join(ROOT, 'content', file);
  if (!fs.existsSync(p)) { bad.push(`${file} 없음 (${why})`); continue; }
  const head = fs.readFileSync(p).subarray(0, 12);
  if (head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WAVE') bad.push(`${file} WAV 가 아님 (${why})`);
}
check(refs.size > 30, `참조하는 소리 파일 ${refs.size}개`);
check(bad.length === 0, '참조하는 소리 파일이 모두 있고 WAV 이다', bad.join(' | '));
// 한 무기의 장전 순서(snd.reload)가 부르는 단계 이름마다 소리가 있어야 한다 (뱅크가 있으면 뱅크, 없으면 공용)
const lost = [];
for (const w of WEAPONS) for (const e of (w.snd && w.snd.reload) || []) if (!(WEAPON_MECH_FILES[w.id]?.[e.k] || MECH_FILES[e.k])) lost.push(`${w.id}.${e.k}`);
check(lost.length === 0, '장전 순서의 모든 단계에 소리가 있다', lost.join(', '));
process.exit(failed() ? 1 : 0);
