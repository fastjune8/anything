// 초대 링크와 대전 타임 표시 (플레이 화면 위쪽). 규칙: server/lobby/invite.js · shared/events.js
import { lobby, net, game } from '../state.js';
import { $ } from '../util.js';
import { lobbyNote } from './ui.js';
import { withPick } from './pick.js';
import { track } from '../analytics.js';
import { BATTLE, battleState } from '/shared/events.js';
import { MODES } from '/shared/modes.js';

// 링크를 열고 들어온 경우: 접속이 되면 한 번만 보내고 주소에서 지운다
let pending = new URLSearchParams(location.search).get('invite');
export function joinInvite() {
  if (!pending) return;
  net.send({ t: 'ijoin', code: pending }); pending = null;
  const url = new URL(location.href); url.searchParams.delete('invite'); history.replaceState(null, '', url);
}
export function onInviteLink(code) {
  const url = `${location.origin}/?invite=${encodeURIComponent(code)}`;
  const copied = () => lobbyNote('초대 링크를 복사했습니다. 친구에게 보내면 바로 같은 파티가 됩니다');
  const manual = () => { prompt('이 링크를 친구에게 보내세요', url); };
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(copied, manual); else manual();
}
export function onFollow(name) {
  lobbyNote(`${name} 님이 경기 중입니다. 무기를 고르면 따라 들어갑니다`);
  if (!game.joined) withPick(() => net.send({ t: 'ifollow' }));
}
$('inviteLink').onclick = () => { if (!lobby.me) return; track('invite_link_copied'); net.send({ t: 'ilink' }); };

const two = n => String(n).padStart(2, '0');
const left = ms => { const s = Math.ceil(ms / 1000); return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`; };
const modes = BATTLE.modes.map(id => MODES[id].name.split(' ')[0]).join('·');
function tick() {
  const { on, ms } = battleState(), box = $('battleTime');
  box.classList.toggle('on', on);
  box.textContent = on ? `⚔ 대전 타임 · ${modes} 코인·경험치 ${BATTLE.mult}배 · ${left(ms)} 남음` : `대전 타임까지 ${left(ms)} · 매일 ${BATTLE.start}~${BATTLE.end}`;
  box.title = `매일 ${BATTLE.start}~${BATTLE.end} (한국 시간), 빠른 매칭 ${modes} 의 코인·경험치 ${BATTLE.mult}배`;
}
tick(); setInterval(tick, 1000);
