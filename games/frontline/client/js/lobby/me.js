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
  const s = m.stats, h = Math.floor(s.playSec / 3600), mi = Math.floor(s.playSec / 60) % 60, pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
  const rows = Object.entries(s.weapons).sort((a, b) => b[1].uses - a[1].uses).map(([id, w]) => {
    const name = (WEAPONS.find(x => x.id === id) || {}).name || id, acc = pct(w.hits, w.shots);
    return `<tr><td class="g"><img src="/img/guns/${esc(id)}.png" alt=""></td><td>${esc(name)}</td><td>${w.uses}</td><td class="n">${w.kills}</td><td>${w.deaths}</td><td><span class="mb"><i style="width:${acc}%"></i></span> ${acc}%</td><td>${pct(w.heads, w.hits)}%</td><td>${Math.round(w.dmg)}</td></tr>`;
  }).join('');
  const tiles = [['경기', s.matches], ['승리', s.wins], ['승률', `${pct(s.wins, s.wins + s.losses)}%`, 1], ['킬', s.kills], ['데스', s.deaths], ['K/D', (s.kills / Math.max(1, s.deaths)).toFixed(2), 1], ['어시스트', s.assists], ['거점 점령', s.caps]];
  $('statsBody').innerHTML = `<div class="sprofile"><div class="ring" style="--xp:${Math.min(100, m.xp / m.next * 100)}%"><b><span class="mono">${m.level}</span><small>레벨</small></b></div>
    <strong>${esc(m.name)}</strong><span class="dim">#${esc(m.tag)} · 다음 레벨까지 ${Math.max(0, m.next - m.xp).toLocaleString('ko-KR')} XP</span>
    <dl><dt>플레이 시간</dt><dd>${h}시간 ${mi}분</dd><dt>패배</dt><dd>${s.losses}</dd></dl>
    <div class="sbtns"><button type="button" class="btn" id="stCopy">친구 코드 복사</button><button type="button" class="btn" id="stEdit">이름 변경</button></div></div>
    <div class="sright"><h3>전적</h3><div class="sgrid">${tiles.map(([k, v, hi]) => `<div class="${hi ? 'hi' : ''}"><span>${k}</span><b class="mono">${v}</b></div>`).join('')}</div>
    <h4>무기별 기록</h4><table><thead><tr><th></th><th>무기</th><th>사용</th><th>킬</th><th>데스</th><th>명중률</th><th>헤드샷</th><th>피해</th></tr></thead><tbody>${rows || '<tr><td colspan="8">아직 기록이 없습니다</td></tr>'}</tbody></table></div>`;
  $('stCopy').onclick = () => $('meCopy').click(); $('stEdit').onclick = () => $('meEdit').click();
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
