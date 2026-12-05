// 로비 플레이 화면 — 파티 칸 · 초대 · 출전 장비 카드
import { WEAPONS } from '/shared/weapons.js';
import { skinName } from '/shared/shop.js';
import { lobby, net } from '../state.js';
import { loadout, outfit } from '../loadout.js';
import { $, esc } from '../util.js';
import { el, skinOf, setPage, locker } from './ui.js';
import { renderModes } from './play.js';
import { openDrawer } from './social.js';

let seen = 0;
export function renderParty() {
  const box = $('partyBox'); box.replaceChildren();
  for (const inv of lobby.invites) {
    const row = el('div', 'inv', `<b>${esc(inv.name)}</b> 님의 파티 초대`);
    const ok = el('button', 'btn sm pri', '참가'); ok.type = 'button'; ok.onclick = () => { net.send({ t: 'pjoin', party: inv.party }); lobby.invites = lobby.invites.filter(i => i !== inv); renderParty(); };
    const no = el('button', 'btn sm', '거절'); no.type = 'button'; no.onclick = () => { lobby.invites = lobby.invites.filter(i => i !== inv); renderParty(); };
    row.append(ok, no); box.append(row);
  }
  $('inviteBlk').hidden = !lobby.invites.length;
  if (lobby.invites.length > seen) openDrawer(true); // 새 초대는 바로 보이게
  seen = lobby.invites.length;
  renderPartyStage();
  renderModes();
}

// 파티 칸 5개: 나 · 파티원 · 빈 자리(+). 파티 규칙은 서버(hub.js PARTY_MAX)가 정한다
const PARTY_SLOTS = 5;
export function renderPartyStage() {
  const me = lobby.me, p = lobby.party;
  if (!me) return;
  const others = (p ? p.members.filter(m => m.id !== me.id) : []).slice(0, PARTY_SLOTS - 1);
  $('pCount').textContent = `파티 ${others.length + 1} / ${PARTY_SLOTS}`;
  $('pLeave').hidden = !p;
  const box = $('pStage'); box.replaceChildren();
  const chip = (m, mine) => {
    const lead = p ? m.id === p.leader : mine;
    const d = el('div', `pslot${mine ? ' me' : ''}`, `${lead ? '<i aria-label="파티장">♛</i>' : ''}<b>${esc(m.name)}</b><small>Lv ${Number(m.level) || 1}</small>`);
    d.title = m.name; return d;
  };
  box.append(chip(me, true), ...others.map(m => chip(m, false)));
  for (let i = others.length + 1; i < PARTY_SLOTS; i++) {
    const b = el('button', 'pslot empty', '+');
    b.type = 'button'; b.title = '친구 초대'; b.setAttribute('aria-label', '친구 초대'); b.onclick = () => openDrawer(true);
    box.append(b);
  }
  renderLoadSum();
}
export function renderLoadSum() {
  const box = $('loadSum'); box.replaceChildren();
  const find = id => WEAPONS.find(x => x.id === id) || {};
  [0, 1].forEach(slot => {
    const id = loadout.wire[slot].id, w = find(id), label = slot ? '보조무기' : '주무기';
    const b = el('button', 'ls gun', `<span class="pic"><small>${label} · ${esc(skinName(skinOf(id)))}</small><img src="/img/guns/${esc(id)}.png" alt=""></span><span class="strip"><span class="key">${slot + 1}</span><b>${esc(w.name || '')}</b><small>${esc(w.cls || '')}</small></span>`);
    b.type = 'button'; b.onclick = () => { locker.slot = slot; locker.kit = 'loadout'; setPage('locker'); };
    box.append(b);
  });
  const o = el('button', 'ls look', `<b>캐릭터 외형</b><small>${esc(outfit.choice.palette || '기본')} ›</small>`);
  o.type = 'button'; o.onclick = () => { locker.kit = 'outfit'; setPage('locker'); };
  box.append(o);
}
$('pLeave').onclick = () => net.send({ t: 'pleave' });
