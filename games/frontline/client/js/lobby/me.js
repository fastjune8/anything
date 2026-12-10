// 로비 화면 — 위쪽 내 정보와 전적 창
import { WEAPONS } from '/shared/weapons.js';
import { lobby, net } from '../state.js';
import { $, esc } from '../util.js';
import { lobbyNote, setPage, locker } from './ui.js';
import { renderLoadout } from './locker.js';
import { BADGES } from '/shared/store.js';
import { TITLES, progressOf, titleText } from '/shared/titles.js';
import { equippedBanner } from '/shared/banners.js';
import { bannerEl } from '../lobbybanner.js';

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
  const most = Object.entries(s.weapons).sort((a, b) => b[1].uses - a[1].uses)[0];
  const sum = k => Object.values(s.weapons).reduce((n, w) => n + w[k], 0);
  const per = n => (n / Math.max(1, s.matches)).toFixed(1);
  const more = [['KDA', ((s.kills + s.assists) / Math.max(1, s.deaths)).toFixed(2)], ['명중률', `${pct(sum('hits'), sum('shots'))}%`], ['헤드샷', `${pct(sum('heads'), sum('hits'))}%`], ['경기당 킬', per(s.kills)], ['한 판 최다 킬', s.bestKills || 0], ['지금 연승', s.streak || 0], ['최다 연승', s.bestStreak || 0], ['주무기', most ? esc((WEAPONS.find(x => x.id === most[0]) || {}).name || most[0]) : '-']];
  const RESULT = { win: '승', loss: '패', draw: '무' };
  const recent = (s.recent || []).map(g => `<li class="${g.result}" title="${new Date(g.at).toLocaleString('ko-KR')}"><b>${RESULT[g.result]}</b><span class="mono">${g.kills}/${g.deaths}/${g.assists}</span></li>`).join('');
  const done = TITLES.filter(t => progressOf(t, m) >= t.goal).length;
  const achievements = TITLES.map(t => {
    const have = progressOf(t, m), ok = have >= t.goal, on = m.title === t.id;
    return `<div class="ach${ok ? ' ok' : ''}${on ? ' on' : ''}"><b>${esc(t.title)}</b><span>${esc(t.desc)}</span><span class="mb"><i style="width:${pct(have, t.goal)}%"></i></span><small class="mono">${have.toLocaleString('ko-KR')} / ${t.goal.toLocaleString('ko-KR')}</small>${ok ? `<button type="button" class="buy" data-title="${t.id}">${on ? '칭호 떼기' : '칭호 달기'}</button>` : ''}</div>`;
  }).join('');
  const tiles = [['경기', s.matches], ['승리', s.wins], ['승률', `${pct(s.wins, s.wins + s.losses)}%`, 1], ['킬', s.kills], ['데스', s.deaths], ['K/D', (s.kills / Math.max(1, s.deaths)).toFixed(2), 1], ['어시스트', s.assists], ['거점 점령', s.caps]];
  $('statsBody').innerHTML = `<div class="sprofile"><div class="ring" style="--xp:${Math.min(100, m.xp / m.next * 100)}%"><b><span class="mono">${m.level}</span><small>레벨</small></b></div>
    <strong>${esc(m.name)}</strong>${titleText(m.title) ? `<em class="ptitle-tag">${esc(titleText(m.title))}</em>` : ''}<span class="dim">#${esc(m.tag)} · 다음 레벨까지 ${Math.max(0, m.next - m.xp).toLocaleString('ko-KR')} XP</span>
    <dl><dt>플레이 시간</dt><dd>${h}시간 ${mi}분</dd><dt>패배</dt><dd>${s.losses}</dd></dl>
    <div class="sbtns"><button type="button" class="btn" id="stBanner">배너 바꾸기</button><button type="button" class="btn" id="stCopy">친구 코드 복사</button><button type="button" class="btn" id="stEdit">이름 변경</button></div></div>
    <div class="sright"><h3>전적</h3><div class="sgrid">${tiles.map(([k, v, hi]) => `<div class="${hi ? 'hi' : ''}"><span>${k}</span><b class="mono">${v}</b></div>`).join('')}</div>
    <h4>세부 지표</h4><div class="sgrid small">${more.map(([k, v]) => `<div><span>${k}</span><b class="mono">${v}</b></div>`).join('')}</div>
    <h4>최근 경기 (킬/데스/어시스트)</h4>${recent ? `<ul class="recent">${recent}</ul>` : '<p class="dim">아직 기록이 없습니다</p>'}
    <h4>업적 · 칭호 ${done} / ${TITLES.length}</h4><div class="achs">${achievements}</div>
    <h4>무기별 기록</h4><table><thead><tr><th></th><th>무기</th><th>사용</th><th>킬</th><th>데스</th><th>명중률</th><th>헤드샷</th><th>피해</th></tr></thead><tbody>${rows || '<tr><td colspan="8">아직 기록이 없습니다</td></tr>'}</tbody></table></div>`;
  $('statsBody').querySelector('.sprofile').prepend(bannerEl(equippedBanner(m.banners, m.banner), 'pennant'));
  for (const b of $('statsBody').querySelectorAll('[data-title]')) b.onclick = () => { b.disabled = true; net.send({ t: 'tequip', id: m.title === b.dataset.title ? null : b.dataset.title }); };
  $('stBanner').onclick = () => { $('stats').hidden = true; setPage('locker'); locker.kit = 'banners'; renderLoadout(); };
  $('stCopy').onclick = () => $('meCopy').click(); $('stEdit').onclick = () => $('meEdit').click();
}
$('meEdit').onclick = () => {
  const n = prompt('새 이름 (최대 14자)', lobby.me ? lobby.me.name : '');
  if (n && n.trim()) { localStorage.setItem('fd_name', n.trim()); net.send({ t: 'name', name: n.trim() }); }
};
$('meCopy').onclick = () => { if (lobby.me) navigator.clipboard?.writeText(`${lobby.me.name}#${lobby.me.tag}`).catch(() => {}); lobbyNote('친구 코드를 복사했습니다'); };
$('meStats').onclick = () => { net.send({ t: 'stats' }); renderStats(); $('stats').hidden = false; };
$('statsClose').onclick = () => { $('stats').hidden = true; };
$('stats').addEventListener('click', e => { if (e.target === $('stats')) $('stats').hidden = true; });
