// 로비 화면 — 가운데 무대: 파티 · 초대 · 출전 요약
import { WEAPONS } from '/shared/weapons.js';
import { MODES } from '/shared/modes.js';
import { PALETTES, SKINS } from '/shared/cosmetics.js';
import { lobby, net } from '../state.js';
import { loadout, outfit, gunSkin } from '../loadout.js';
import { skinColors } from '../lobbyart.js';
import { skinName } from '/shared/shop.js';
import { createCharStage } from '../lobbychar.js';
import { $, esc, MODE_CFG } from '../util.js';
import { mapLabel, el, modeLabel, skinOf, lobbyNote, setPage, locker } from './ui.js';
import { renderModes } from './play.js';

// ───── 파티 · 친구 · 채팅 ─────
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

// 가운데 무대: 내 캐릭터와 파티원 (자리 5칸, 빈 자리는 점선). 파티 규칙은 서버(hub.js PARTY_MAX)가 정한다
const PARTY_SLOTS = 5, FILL = [1, 2, 0, 3], FIG_SC = [0.72, 0.88, 0.88, 0.72], MEMBER_COL = [['#ff9a7e', '#e07a5f'], ['#c58bff', '#a56fe0'], ['#ffd24a', '#d9ae2e'], ['#6fd0ff', '#4aa8d8']];

// real: 진짜 캐릭터(3D)가 서는 자리표시 칸. 아니면(빈 자리·3D 불가) 점선/색 도형
const figHtml = (body, arm, skin, sc, ghost, weapon, real) => real ? `<div class="fwrap" data-real style="--sc:${sc}"><div class="ped"></div></div>` : `<div class="fwrap${ghost ? ' ghost' : ''}" style="--sc:${sc};--b:${body};--a:${arm};--sk:${skin}"><div class="ped"></div><div class="fig"><i class="a1"></i><i class="a2"></i><i class="bd"></i><i class="hd"></i><i class="l1"></i><i class="l2"></i>${weapon || ''}</div></div>`;
let charStage = null;
try { charStage = createCharStage($('pCanvas'), $('pStage'), PARTY_SLOTS); } catch (e) { console.warn('로비 캐릭터 3D 를 쓸 수 없어 그림으로 대신합니다', e); }
export function renderPartyStage() {
  const me = lobby.me, p = lobby.party, st = $('pStage');
  if (!me) return;
  const others = p ? p.members.filter(m => m.id !== me.id) : [];
  const count = others.length + 1;
  $('pCount').textContent = `${count} / ${PARTY_SLOTS}`;
  $('pLeave').hidden = !p;
  const palette = PALETTES[outfit.choice.palette] || Object.values(PALETTES)[0] || {};
  const skinCol = SKINS[outfit.choice.skin] || SKINS[0] || '#f1d9c4';
  const w = WEAPONS.find(x => x.id === loadout.wire[0].id), gk = skinColors(skinOf(loadout.wire[0].id));
  const slots = [null, null, null, null];
  others.slice(0, 4).forEach((m, i) => { slots[FILL[i]] = m; });
  const mode = MODES[MODE_CFG.id];
  const slotHtml = i => {
    const m = slots[i], col = m ? MEMBER_COL[others.indexOf(m) % MEMBER_COL.length] : ['', ''];
    return `<div class="pslot${m ? '' : ' empty'}" data-i="${i}"><div class="plate">${m ? esc(m.name) : '빈 자리'}</div>${figHtml(col[0], col[1], '#f1d9c4', FIG_SC[i], !m, '', !!(m && charStage))}<div class="pst${m ? ' on' : ''}">${m ? `${m.id === p.leader ? '파티장 · ' : ''}Lv.${m.level}` : '대기 중'}</div>${m ? '' : '<button type="button" class="btn sm inv">+ 초대</button>'}</div>`;
  };
  const meHtml = `<div class="pslot me"><div class="plate lead"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 18l-1-11 5 4 4-7 4 7 5-4-1 11z"/></svg>${esc(me.name)}<span class="lv">Lv ${me.level}</span></div>${figHtml(palette.fabric || '#3d4868', palette.fabric2 || '#2c3550', skinCol, 1.1, false, charStage ? '' : `<div class="wpn" style="background:linear-gradient(135deg, ${gk.body}, ${gk.accent})"></div>`, !!charStage)}<div class="wtag"><b>${esc(w ? w.name : '')}</b><span> · ${esc(skinName(skinOf(loadout.wire[0].id)))}</span></div></div>`;
  st.innerHTML = `<div class="schips"><span class="chip2 b">${esc(modeLabel(mode))}</span><span class="chip2">${esc(mapLabel(mode))}</span><i></i><span class="chip2"><u></u>${count > 1 ? `파티 ${count}명 · 친구만 입장` : '솔로 · 친구를 초대해 보세요'}</span></div>${slotHtml(0)}${slotHtml(1)}${meHtml}${slotHtml(2)}${slotHtml(3)}`;
  if (charStage) {
    const wraps = [...st.querySelectorAll('.fwrap[data-real]')], YAW = { 0: -0.45, 1: -0.3, 2: 0.3, 3: 0.45 };
    const list = [];
    for (const el of wraps) {
      const slot = el.closest('.pslot');
      if (slot.classList.contains('me')) list.push({ el, outfit: outfit.choice, weapon: loadout.wire[0].id, skin: gunSkin.choice[loadout.wire[0].id], yaw: 0.12, k: 1.1 });
      else { const i = Number(slot.dataset.i), m = slots[i]; const wid = m.loadout && m.loadout[0] ? m.loadout[0].id : 'ar'; list.push({ el, outfit: m.outfit, weapon: wid, skin: m.skins && m.skins[wid], yaw: YAW[i], k: FIG_SC[i] }); }
    }
    charStage.show(list);
  }
  for (const b of st.querySelectorAll('.pslot.empty .inv')) b.onclick = () => {
    const taken = new Set(others.map(m => m.id));
    const cand = lobby.friends.find(f => f.status === 'lobby' && !taken.has(f.id));
    if (cand) net.send({ t: 'pinv', id: cand.id }); else lobbyNote('초대할 수 있는 친구가 없어요');
  };
  renderLoadSum();
}
export function renderLoadSum() {
  const box = $('loadSum'); box.replaceChildren();
  const nm = id => (WEAPONS.find(x => x.id === id) || {}).name || '';
  const items = [['주무기', nm(loadout.wire[0].id), skinName(skinOf(loadout.wire[0].id)), () => { locker.slot = 0; locker.kit = 'loadout'; }], ['보조무기', nm(loadout.wire[1].id), skinName(skinOf(loadout.wire[1].id)), () => { locker.slot = 1; locker.kit = 'loadout'; }], ['캐릭터', '외형', outfit.choice.palette || '기본', () => { locker.kit = 'outfit'; }]];
  for (const [label, name, sub, pick] of items) {
    const b = el('button', 'ls', `<div><small>${label}</small><b>${esc(name)}</b><small>${esc(sub)}</small></div><span aria-hidden="true">›</span>`);
    b.type = 'button'; b.onclick = () => { pick(); setPage('locker'); };
    box.append(b);
  }
}
$('pLeave').onclick = () => net.send({ t: 'pleave' });
