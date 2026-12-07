// 다른 사람에게 할 수 있는 일: 음소거(이 브라우저에서만 그 사람의 채팅을 숨김)와 신고. 일시정지 화면의 명단과 로비 채팅의 이름에서 연다
import { lobby, net, roster, me, game, isAlly } from '../state.js';
import { MODE_CFG } from '../util.js';
import { $ } from '../util.js';
import { el, button } from './dom.js';

const KEY = 'fd_mutes';
let mutes = new Set();
try { mutes = new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch { /* 깨진 값 */ }
export const isMuted = acc => mutes.has(acc);
function setMuted(acc, on) {
  if (on) mutes.add(acc); else mutes.delete(acc);
  try { localStorage.setItem(KEY, JSON.stringify([...mutes].slice(-200))); } catch { /* 저장 불가면 이번 접속만 */ }
}

const modal = $('player'), body = $('playerBody');
const REASONS = [['cheat', '부정행위'], ['abuse', '욕설·괴롭힘'], ['name', '부적절한 이름'], ['other', '기타']];
export function openPlayer(acc, name) {
  if (!acc || acc === lobby.me?.id) return;
  $('playerName').textContent = name;
  const mute = button('', () => { setMuted(acc, !isMuted(acc)); label(); renderPlayerList(true); });
  const label = () => { mute.textContent = isMuted(acc) ? '음소거 해제' : '음소거 (채팅 숨기기)'; };
  label();
  body.replaceChildren(mute, el('h4', { text: '신고' }), el('div', { class: 'row' }, ...REASONS.map(([id, text]) => button(text, () => { net.send({ t: 'report', id: acc, reason: id }); modal.hidden = true; }))));
  modal.hidden = false;
}
$('playerClose').onclick = () => { modal.hidden = true; };
modal.addEventListener('click', e => { if (e.target === modal) modal.hidden = true; });

// 일시정지 화면: 지금 경기 정보와 모두의 킬·데스 (사람은 눌러서 음소거·신고, 봇은 표시만)
let shown = '';
export function renderPlayerList(force = false) {
  const all = [...roster.values()].sort((a, b) => (a.team - b.team) || b.k - a.k || a.d - b.d);
  const timer = $('timer').textContent;
  const sig = `${all.map(p => `${p.id}:${p.name}:${p.k}:${p.d}:${isMuted(p.acc)}`).join('|')}|${timer}|${game.teamScores}`;
  if (!force && sig === shown) return;
  shown = sig;
  const teams = MODE_CFG.teams;
  $('pMode').textContent = (MODE_CFG.name || '').replace(/\s*\d+\s*대\s*\d+$/, ''); $('pTime').textContent = timer;
  $('pScore').innerHTML = teams ? `<span class="a">${game.teamScores[me.team] ?? 0}</span><small>점수</small><span class="e">${game.teamScores[1 - me.team] ?? 0}</span>` : '';
  const row = p => {
    const human = p.acc && p.acc !== lobby.me?.id, label = `${isMuted(p.acc) ? '🔇 ' : ''}${p.name}`;
    const b = human ? button('', () => openPlayer(p.acc, p.name), 'pchip') : el('div', { class: 'pchip' });
    b.classList.toggle('me', p.id === me.id); b.classList.add(teams ? (isAlly(p.team) || p.id === me.id ? 'a' : 'e') : 'n');
    b.append(el('span', { class: 'pn', text: label }), el('b', { class: 'mono', text: String(p.k) }), el('i', { class: 'mono', text: String(p.d) }));
    return b;
  };
  const group = (title, list, cls) => el('div', { class: `pgroup ${cls}` }, el('div', { class: 'ph' }, el('span', { text: title }), el('span', { text: '킬 · 데스' })), ...list.map(row));
  $('pPlayers').replaceChildren(...(teams ? [group('아군', all.filter(p => isAlly(p.team) || p.id === me.id), 'a'), group('적군', all.filter(p => !(isAlly(p.team) || p.id === me.id)), 'e')] : [group('참가자', all, 'n')]));
}
