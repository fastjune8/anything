// 우편함: 개발자의 공지와 보상 (server/lobby/mail.js). 우편을 펼치면 읽음, 보상은 받기 버튼으로. 받을 것·안 읽은 것이 있으면 버튼에 점
import { lobby, net } from '../state.js';
import { $ } from '../util.js';
import { el } from '../menu/dom.js';
import { mailRewardName } from '/shared/mail.js';

const modal = $('mail');
let open = null; // 펼친 우편 id
const day = t => new Date(t).toLocaleDateString('ko-KR');
const waiting = m => m.rewards.length > 0 && !m.claimed;

function item(m) {
  const head = el('button', {
    type: 'button', class: 'mhead', 'aria-expanded': String(open === m.id),
    onclick: () => { open = open === m.id ? null : m.id; if (open && !m.read) net.send({ t: 'mailread', id: m.id }); renderMail(); },
  }, el('b', { text: m.title }), waiting(m) && el('span', { class: 'ntag new', text: '보상' }), el('time', { text: day(m.created) }));
  const detail = open === m.id && el('div', { class: 'mdetail' },
    el('p', { class: 'mtext', text: m.body }),
    m.rewards.length > 0 && el('div', { class: 'mrew' },
      el('span', { text: m.rewards.map(mailRewardName).join(' · ') }),
      el('button', { type: 'button', class: 'buy', text: m.claimed ? '받음' : '받기', disabled: m.claimed, onclick: e => { e.target.disabled = true; net.send({ t: 'mailclaim', id: m.id }); } })),
    el('small', { text: `${day(m.expires)} 까지` }));
  return el('section', { class: `mitem${m.read ? '' : ' unread'}` }, head, detail);
}
export function renderMail() {
  const list = lobby.mails;
  $('mailDot').hidden = !list.some(m => !m.read || waiting(m));
  if (modal.hidden) return;
  $('mailBody').replaceChildren(...(list.length ? list.map(item) : [el('p', { class: 'nempty', text: '받은 우편이 없습니다' })]));
  $('mailAll').hidden = !list.some(waiting);
}
const close = () => { modal.hidden = true; };
$('mailBtn').onclick = () => { modal.hidden = false; net.send({ t: 'mails' }); renderMail(); };
$('mailClose').onclick = close;
$('mailAll').onclick = () => net.send({ t: 'mailclaimall' });
modal.addEventListener('click', e => { if (e.target === modal) close(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) { e.stopPropagation(); close(); } }, true);
