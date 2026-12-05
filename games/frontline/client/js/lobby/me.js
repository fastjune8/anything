// 로비 화면 — 위쪽 내 정보와 전적 창
import { WEAPONS } from '/shared/weapons.js';
import { lobby, net } from '../state.js';
import { $, esc } from '../util.js';
import { lobbyNote } from './ui.js';
import { BADGES } from '/shared/store.js';

// ───── 내 정보 ─────
export function renderMe() {
  const m = lobby.me;
  if (!m) return;
  $('meName').textContent = m.name; $('meTag').textContent = `#${m.tag}`;
  $('meBadge').hidden = !BADGES[m.badge]; $('meBadge').textContent = BADGES[m.badge] || '';
  $('meRing').classList.toggle('badged', !!BADGES[m.badge]);
  $('meLv').textContent = String(m.level);
  $('meCoins').textContent = Number(m.coins || 0).toLocaleString('ko-KR');
  $('meRing').style.setProperty('--xp', `${Math.min(100, m.xp / m.next * 100)}%`);
  $('meXpT').textContent = `Lv.${m.level} · ${m.xp} / ${m.next} XP`;
  const s = m.stats;
  $('meSum').textContent = `${s.wins}승 ${s.losses}패 · K/D ${(s.kills / Math.max(1, s.deaths)).toFixed(2)}`;
}
export function renderStats() {
  const m = lobby.me; if (!m) return;
  const s = m.stats, h = Math.floor(s.playSec / 3600), mi = Math.floor(s.playSec / 60) % 60;
  const rows = Object.entries(s.weapons).sort((a, b) => b[1].uses - a[1].uses).map(([id, w]) => {
    const name = (WEAPONS.find(x => x.id === id) || {}).name || id;
    return `<tr><td>${esc(name)}</td><td>${w.uses}</td><td>${w.kills}</td><td>${w.deaths}</td><td>${w.shots ? Math.round(w.hits / w.shots * 100) : 0}%</td><td>${w.hits ? Math.round(w.heads / w.hits * 100) : 0}%</td><td>${Math.round(w.dmg)}</td></tr>`;
  }).join('');
  $('statsBody').innerHTML = `<div class="sgrid">
    <div><b>${h}시간 ${mi}분</b><span>플레이 시간</span></div><div><b>${s.matches}</b><span>경기</span></div>
    <div><b>${s.wins}</b><span>승리</span></div><div><b>${s.losses}</b><span>패배</span></div>
    <div><b>${s.kills}</b><span>킬</span></div><div><b>${s.deaths}</b><span>데스</span></div>
    <div><b>${s.assists}</b><span>어시스트</span></div><div><b>${s.caps}</b><span>거점 점령</span></div></div>
    <h4>무기별 기록</h4><table><thead><tr><th>무기</th><th>사용</th><th>킬</th><th>데스</th><th>명중률</th><th>헤드샷</th><th>피해</th></tr></thead><tbody>${rows || '<tr><td colspan="7">아직 기록이 없습니다</td></tr>'}</tbody></table>`;
}
const showMenu = on => { $('meMenu').hidden = !on; $('meBtn').setAttribute('aria-expanded', String(on)); };
$('meBtn').onclick = () => showMenu($('meMenu').hidden);
$('menu').addEventListener('pointerdown', e => { if (!e.target.closest('.me')) showMenu(false); });
$('meMenu').addEventListener('click', () => showMenu(false));
$('meEdit').onclick = () => {
  const n = prompt('새 이름 (최대 14자)', lobby.me ? lobby.me.name : '');
  if (n && n.trim()) { localStorage.setItem('fd_name', n.trim()); net.send({ t: 'name', name: n.trim() }); }
};
$('meCopy').onclick = () => { if (lobby.me) navigator.clipboard?.writeText(`${lobby.me.name}#${lobby.me.tag}`).catch(() => {}); lobbyNote('친구 코드를 복사했습니다'); };
$('meStats').onclick = () => { net.send({ t: 'stats' }); renderStats(); $('stats').hidden = false; };
$('statsClose').onclick = () => { $('stats').hidden = true; };
$('stats').addEventListener('click', e => { if (e.target === $('stats')) $('stats').hidden = true; });
