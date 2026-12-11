// 우편함 시험: 운영 도구로 보내기 → 접속자가 받기 → 보상은 한 번만, 남의 우편은 못 받음
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { check, failed, startServer, connect, sleep } from './helpers.mjs';
import { validReward } from '../shared/mail.js';

console.log('[보상 규칙]');
check(validReward({ type: 'coins', amount: 500 }) && validReward({ type: 'banner', id: 'bn_slate' }), '코인·배너');
check(![{ type: 'coins', amount: -1 }, { type: 'coins', amount: 1e9 }, { type: 'coins', amount: 1.5 }, { type: 'banner', id: 'bn_plain' }, { type: 'banner', id: 'x' }, { type: 'skin', id: '__proto__' }, { type: 'x' }, null].some(validReward), '이상한 보상은 거절');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-mail-'));
const admin = (...a) => spawnSync(process.execPath, ['--no-warnings', 'server/admin.js', ...a], { env: { ...process.env, DATA_DIR: dir }, encoding: 'utf8' });
let S = null;
try {
  console.log('[서버 · 운영 도구]');
  S = await startServer({ PERSIST: 'on', DATA_DIR: dir });
  const a = await connect(S.port, '우편갑').ready(), b = await connect(S.port, '우편을').ready();
  const list = async c => { c.send({ t: 'mails' }); await sleep(150); return c.all('mails').pop().list; };
  check((await list(a)).length === 0, '처음에는 비어 있다');
  check(admin('mail', 'all', '점검 보상', '첫 줄\\n둘째 줄', 'coins=500', 'banner=bn_slate').status === 0, '모두에게 보낸다');
  check(admin('mail', String(a.acc.id), '개인 우편', '갑에게만', 'coins=100').status === 0, '한 계정에게 보낸다');
  check(admin('mail', 'all', '잘못', '본문', 'coins=-5').status !== 0 && admin('mail', '99999', '없는 계정', '본문').status !== 0, '잘못된 보상·없는 계정은 거절');
  const mine = await list(a), theirs = await list(b);
  check(mine.length === 2 && theirs.length === 1 && mine[1].body === '첫 줄\n둘째 줄', '받는 사람만 보이고 줄바꿈이 된다');
  const all = mine[1].id, own = mine[0].id, coins = a.acc.coins;
  const me = () => a.all('profile').pop().me;
  a.send({ t: 'mailclaim', id: all }); await sleep(200);
  check(me().coins === coins + 500 && me().banners.includes('bn_slate'), '보상을 받는다');
  a.send({ t: 'mailclaim', id: all }); await sleep(200);
  check(me().coins === coins + 500 && !!a.all('note').find(n => /이미 받은/.test(n.text)), '두 번은 못 받는다');
  b.send({ t: 'mailclaim', id: own }); await sleep(200);
  check(b.all('profile').length === 0 || b.all('profile').pop().me.coins === b.acc.coins, '남의 우편은 못 받는다');
  a.send({ t: 'mailclaimall' }); await sleep(200);
  check(me().coins === coins + 600, '모두 받기는 남은 것만');
  const c = await connect(S.port, '우편병').ready();
  check((await list(c)).length === 0, '나중에 만든 계정은 지난 전체 우편을 받지 않는다');
  admin('mail', 'all', '환영', '새 계정도', 'newcomers=1');
  const d = await connect(S.port, '우편정').ready();
  check((await list(d)).length === 1, 'newcomers=1 이면 새 계정도 받는다');
  check(admin('unmail', String(own)).status === 0 && !(await list(a)).some(m => m.id === own), '거둔 우편은 사라진다');
} finally {
  if (S) S.stop();
  await sleep(200);
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(failed() ? 1 : 0);
