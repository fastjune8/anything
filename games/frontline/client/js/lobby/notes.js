// 업데이트 소식: content/releasenotes.json (최신이 위) 을 창으로 보여 준다. 새 글이 있으면 버튼에 점을 띄운다 (읽은 글은 이 브라우저에 기억)
import { $ } from '../util.js';
import { el } from '../menu/dom.js';

const KEY = 'fd_notes_seen', TAGS = { new: '새로움', fix: '수정', balance: '조정' };
const modal = $('notes'), body = $('notesBody'), dot = $('notesDot');
let notes = [];
const seen = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

function render() {
  body.replaceChildren(...(notes.length ? notes.map(n => el('section', { class: 'note' },
    el('h4', {}, el('b', { text: n.title }), el('time', { text: n.date })),
    el('ul', {}, ...n.items.map(i => el('li', {}, el('span', { class: `ntag ${i.tag}`, text: TAGS[i.tag] || '소식' }), el('span', { text: i.text })))),
  )) : [el('p', { class: 'nempty', text: '소식을 불러오지 못했습니다' })]));
}
function open() {
  render(); modal.hidden = false;
  if (notes[0]) { try { localStorage.setItem(KEY, notes[0].id); } catch { /* 저장 못 해도 이번 접속만 점이 남는다 */ } }
  dot.hidden = true;
}
const close = () => { modal.hidden = true; };

$('notesBtn').onclick = open;
$('notesClose').onclick = close;
modal.addEventListener('click', e => { if (e.target === modal) close(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) { e.stopPropagation(); close(); } }, true);

fetch('/content/releasenotes.json').then(r => (r.ok ? r.json() : [])).catch(() => []).then(list => {
  notes = Array.isArray(list) ? list : [];
  dot.hidden = !notes[0] || seen() === notes[0].id;
});
