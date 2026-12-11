// 우편 메시지. 목록은 접속할 때와 바뀔 때(30초마다 확인) 보낸다
import { mailsFor, readMail, claimMail, claimAllMails } from './mail.js';
import { profile } from './accounts.js';
import { send, note } from './sessions.js';

const FAIL = { none: '받을 수 없는 우편입니다 (기한이 지났을 수 있습니다)', claimed: '이미 받은 보상입니다' };
// force = false 면 우편 목록의 구성이 달라졌을 때만 보낸다 (운영 도구가 보내거나 지운 것, 기한 만료)
export function sendMails(s, force = true) {
  const list = mailsFor(s.acc), sig = list.map(m => m.id).join();
  if (!force && sig === s.mailSig) return;
  s.mailSig = sig; send(s, { t: 'mails', list });
}
const done = s => { send(s, { t: 'profile', me: profile(s.acc) }); sendMails(s); };
export const MAIL = {
  mails(s) { sendMails(s); },
  mailread(s, m) { readMail(s.acc, m.id); sendMails(s); },
  mailclaim(s, m) {
    const fail = claimMail(s.acc, m.id);
    if (fail) note(s, FAIL[fail]); else note(s, '우편 보상을 받았습니다');
    done(s);
  },
  mailclaimall(s) {
    const n = claimAllMails(s.acc);
    note(s, n ? `우편 ${n}개의 보상을 받았습니다` : '받을 보상이 없습니다');
    done(s);
  },
};
