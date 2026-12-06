// 클라이언트 진단: "조용히 폴백하는 것"과 "서버와 어긋난 값"을 기록하고 한곳에서 보여 준다.
//   - report(종류, 내용): 문제를 한 번 콘솔에 알리고 센다 (같은 것은 다시 쓰지 않는다). 예: 음원 불러오기 실패
//   - checkSim(서버 지문): 서버 메모리의 스킬·무기·모드 값과 이 화면의 값이 같은지 본다 (다르면 서버가 옛 설정이거나 이 화면이 옛 코드)
//   - 보기: 콘솔에서 window.__diag(), 또는 주소 끝에 ?diag (화면 왼쪽 아래에 1초마다 갱신). 증상별 확인 순서는 docs/DEBUGGING.md
//   DOM·THREE 를 불러오지 않는다 (node 시험에서도 쓴다)
import { simFingerprint, fingerprintDiff } from '../../shared/fingerprint.js';

const issues = new Map(), providers = new Map();
let serverSim = null, mismatch = [];

export function report(kind, detail = '') {
  const key = `${kind}:${detail}`, e = issues.get(key) || { kind, detail, n: 0, since: Date.now() };
  e.n++; e.last = Date.now(); issues.set(key, e);
  if (e.n === 1) console.warn(`[진단] ${kind}: ${detail}`);
  return e;
}
export const issueList = () => [...issues.values()];
// 다른 모듈이 자기 상태를 보여 주게 한다: register('audio', () => ({ ... }))
export function register(name, fn) { providers.set(name, fn); }

// hi 메시지의 서버 지문과 이 화면의 값을 비교한다. 반환: 다른 부분의 이름들 (같으면 빈 목록)
export function checkSim(server) {
  serverSim = server || null;
  const mine = simFingerprint();
  mismatch = fingerprintDiff(mine, server);
  if (mismatch.length) report('sim-mismatch', `서버와 이 화면의 ${mismatch.join('·')} 값이 다릅니다 (서버 ${mismatch.map(k => server?.[k]).join('/')} ≠ 화면 ${mismatch.map(k => mine[k]).join('/')}) — 개발 중이면 서버를 다시 시작하세요`);
  else for (const k of [...issues.keys()]) if (k.startsWith('sim-mismatch:')) issues.delete(k); // 다시 접속해서 맞아졌다
  return mismatch;
}

export function diagReport() {
  const out = { sim: { mine: simFingerprint(), server: serverSim, differs: mismatch }, issues: issueList() };
  for (const [name, fn] of providers) { try { out[name] = fn(); } catch (e) { out[name] = { error: String(e) }; } }
  return out;
}

// ───── 화면 (?diag) ─────
const local = h => h === 'localhost' || h === '127.0.0.1' || /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h);
export function installDiagUi() {
  const w = globalThis.window;
  if (!w || !w.document) return;
  w.__diag = diagReport;
  const on = /[?&]diag(=|&|$)/.test(w.location.search);
  if (!on && !(local(w.location.hostname) && mismatch.length)) return;
  const el = w.document.createElement('pre');
  el.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99999;max-width:46vw;max-height:60vh;overflow:auto;margin:0;padding:8px 10px;background:rgba(0,0,0,.82);color:#9fe;font:11px/1.35 ui-monospace,Menlo,monospace;border:1px solid #2a6;pointer-events:none;white-space:pre-wrap';
  w.document.body.appendChild(el);
  const draw = () => {
    const r = diagReport(), bad = r.issues.length || r.sim.differs.length;
    el.style.borderColor = bad ? '#e54' : '#2a6';
    const lines = [`진단 ${bad ? '— 문제 있음' : '— 이상 없음'}`, `규칙 지문 화면 ${r.sim.mine.all} · 서버 ${r.sim.server ? r.sim.server.all : '(아직 못 받음)'}${r.sim.differs.length ? '  ✗ 다른 부분: ' + r.sim.differs.join(', ') : '  ✓'}`];
    for (const i of r.issues.slice(0, 12)) lines.push(`✗ ${i.kind} ×${i.n}  ${i.detail}`.slice(0, 200));
    if (r.audio) lines.push(`소리: ${r.audio.state} · 음원 ${r.audio.loaded}/${r.audio.samples} 불러옴 · 대기 ${r.audio.pending} · 실패 ${r.audio.failed.length} · 합성음으로 대체 ${r.audio.fallbacks}회`);
    el.textContent = lines.join('\n');
  };
  draw(); w.setInterval(draw, 1000);
}
