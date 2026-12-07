// 로비 플레이 화면 — 파티 배너 · 초대
import { lobby, net } from '../state.js';
import { $, esc } from '../util.js';
import { el } from './ui.js';
import { renderModes } from './play.js';

export function renderParty() {
  const box = $('partyBox'); box.replaceChildren();
  for (const inv of lobby.invites) {
    const row = el('div', 'inv', `<b>${esc(inv.name)}</b> 님의 파티 초대`);
    const ok = el('button', 'btn sm pri', '참가'); ok.type = 'button'; ok.onclick = () => { net.send({ t: 'pjoin', party: inv.party }); lobby.invites = lobby.invites.filter(i => i !== inv); renderParty(); };
    const no = el('button', 'btn sm', '거절'); no.type = 'button'; no.onclick = () => { lobby.invites = lobby.invites.filter(i => i !== inv); renderParty(); };
    row.append(ok, no); box.append(row);
  }
  $('inviteBlk').hidden = !lobby.invites.length;
  renderPartyStage();
  renderModes();
}

// 파티 배너 5칸: 나 · 파티원 · 빈 자리. 칸 안은 비워 두고(나중에 꾸미기), 이름만 아래에 적는다. 파티 규칙은 서버(hub.js PARTY_MAX)가 정한다
const PARTY_SLOTS = 5;
export function renderPartyStage() {
  const me = lobby.me, p = lobby.party;
  if (!me) return;
  const others = (p ? p.members.filter(m => m.id !== me.id) : []).slice(0, PARTY_SLOTS - 1);
  $('pCount').textContent = `파티 ${others.length + 1} / ${PARTY_SLOTS}`;
  $('pLeave').hidden = !p;
  const box = $('pStage'); box.replaceChildren();
  const ban = (m, kind) => {
    const lead = m && (p ? m.id === p.leader : kind === 'me');
    const d = el('div', `pban ${kind}`, `<span class="shape" aria-hidden="true"></span><small>${m ? `${lead ? '♛ ' : ''}${esc(m.name)}${kind === 'me' ? ' · 준비 완료' : ''}` : '빈 자리'}</small>`);
    return d;
  };
  const seq = [others[0], others[1], me, others[2], others[3]];
  seq.forEach((m, i) => box.append(ban(m, m === me ? 'me' : m ? 'mate' : 'empty')));
}
$('pLeave').onclick = () => net.send({ t: 'pleave' });
