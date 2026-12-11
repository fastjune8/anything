// 로비 화면 (기획 12장·13장·3.3·11.3): 내 정보(레벨·경험치·전적) · 모드 선택과 빠른 매칭 · 커스텀 방 ·
// 출전 무기 2자루와 자리별 스킬 · 외형 · 파티 · 친구 · 로비/파티 채팅
//   화면별 코드는 lobby/ (ui · me · play · locker · outfitstage · party · social), 이 파일은 화면 전환과 서버 소식 나눠 주기
import { onLoadoutChange, onOutfitChange } from './loadout.js';
import { renderShop, openShop } from './lobbyshop.js';
import { renderPass, openPass } from './lobbypass.js';
import { $ } from './util.js';
import { setDisplay } from './dom.js';
import { track } from './analytics.js';
import { lobbyNote, onSetPage, setPage, locker } from './lobby/ui.js';
import { renderMe, renderStats } from './lobby/me.js';
import { renderModes, renderRooms } from './lobby/play.js';
import { renderLoadout, renderOutfit } from './lobby/locker.js';
import { renderParty, renderPartyStage } from './lobby/party.js';
import './lobby/pick.js';
import './lobby/notes.js';
import { renderMail } from './lobby/mail.js';
import { renderFriends, renderChat } from './lobby/social.js';

export { lobbyNote };
export function showLobby(message = '') { setDisplay($('menu'), true, 'flex'); lobbyNote(message); renderAll(); }
function switchPage(pg) {
  lobbyNote('');
  if (pg !== 'locker') { locker.kit = 'weapons'; locker.weapon = null; } // 보관함은 나갔다 오면 처음 모습(무기 목록)으로
  if (pg === 'shop' || pg === 'pass') track(`${pg}_opened`);
  for (const b of $('nav').children) { b.classList.toggle('on', b.dataset.pg === pg); b.setAttribute('aria-current', b.dataset.pg === pg ? 'page' : 'false'); }
  for (const [id, key] of [['pgPlay', 'play'], ['pgLocker', 'locker'], ['pgShop', 'shop'], ['pgPass', 'pass']]) $(id).hidden = key !== pg;
  if (pg === 'shop') openShop(); else if (pg === 'pass') openPass(); else if (pg === 'locker') renderLoadout(); else if (pg === 'play') renderPartyStage();
}
function renderAll() { renderPass(); renderShop(); renderMe(); renderModes(); renderLoadout(); renderOutfit(); renderParty(); renderFriends(); renderChat(); renderRooms(); }
export function lobbyUpdate(what) {
  if (what === 'shop') renderShop();
  else if (what === 'me') { renderMe(); renderPass(); renderShop(); renderLoadout(); renderParty(); if (!$('stats').hidden) renderStats(); }
  else if (what === 'friends') renderFriends();
  else if (what === 'party') renderParty();
  else if (what === 'chat') renderChat();
  else if (what === 'rooms') renderRooms();
  else if (what === 'mail') renderMail();
}
onOutfitChange(() => { renderOutfit(); renderLoadout(); });
onLoadoutChange(() => { renderLoadout(); renderPartyStage(); renderShop(); });
for (const b of $('nav').children) b.onclick = () => setPage(b.dataset.pg);
renderAll();
onSetPage(switchPage);
