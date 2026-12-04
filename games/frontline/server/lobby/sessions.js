// 지금 접속한 사람들 (세션 = 계정 하나의 연결 하나)과 보내기 도우미. 로비의 다른 모듈이 함께 쓴다
export const sessions = new Map();   // 계정 id → 세션
export const send = (s, m) => { if (s && s.ws && s.ws.readyState === 1) s.ws.send(JSON.stringify(m)); };
export const sessionOf = id => sessions.get(id) || null;
export const note = (s, text) => send(s, { t: 'note', text });
export const statusOf = s => (!s ? 'offline' : s.room ? `match:${s.room.mode}` : s.queue ? 'queue' : 'lobby');
