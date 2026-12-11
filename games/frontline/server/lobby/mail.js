// 우편함: 개발자의 공지와 보상. 우편 자체는 DB 의 mails 표, 계정에는 읽음·받음 id 만 남긴다.
//   보상은 서버의 표에서만 읽는다 (브라우저는 우편 번호만 보낸다). 받음 표시와 지급은 같은 계정 데이터라 함께 저장된다.
import { mailRows, touch } from '../store/repo.js';
import { validReward } from '../../shared/mail.js';
import { bannersOf } from './economy.js';

// 계정의 읽음·받음 기록. 사라진(기한 지난) 우편의 id 는 지운다 — id 는 다시 쓰이지 않는다
function stateOf(a, rows) {
  const live = new Set(rows.map(m => m.id)), keep = list => (Array.isArray(list) ? list.filter(id => live.has(id)) : []);
  return { read: keep(a.mail?.read), claimed: keep(a.mail?.claimed) };
}
const rowsOf = (a, now) => mailRows(a.id, a.created || 0, now);
export function mailsFor(a, now = Date.now()) {
  const rows = rowsOf(a, now), st = stateOf(a, rows);
  return rows.map(m => ({ ...m, rewards: m.rewards.filter(validReward), read: st.read.includes(m.id), claimed: st.claimed.includes(m.id) }));
}
export function readMail(a, id, now = Date.now()) {
  const rows = rowsOf(a, now), st = stateOf(a, rows);
  if (!rows.some(m => m.id === id) || st.read.includes(id)) return;
  st.read.push(id); a.mail = st; touch(a);
}
function grant(a, r) {
  if (r.type === 'coins') a.coins += r.amount;
  else if (r.type === 'banner') { const have = bannersOf(a); if (!have.includes(r.id)) have.push(r.id); }
  else if (!a.owned.includes(r.id)) a.owned.push(r.id);
}
// 반환: null = 받음, 아니면 못 받은 이유
export function claimMail(a, id, now = Date.now()) {
  const rows = rowsOf(a, now), st = stateOf(a, rows), m = rows.find(x => x.id === id);
  if (!m) return 'none';
  if (st.claimed.includes(id)) return 'claimed';
  const rewards = m.rewards.filter(validReward);
  if (!rewards.length) return 'none';
  for (const r of rewards) grant(a, r);
  st.claimed.push(id); if (!st.read.includes(id)) st.read.push(id);
  a.mail = st; touch(a);
  return null;
}
export const claimAllMails = (a, now = Date.now()) => mailsFor(a, now).filter(m => m.rewards.length && !m.claimed).filter(m => claimMail(a, m.id, now) === null).length;
