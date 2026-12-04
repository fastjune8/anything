// 설정·계정 창이 함께 쓰는 DOM 만들기. 글자는 항상 textContent 로 넣는다 (innerHTML 에 남의 글자를 넣지 않는다)
export function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e[k] = v; else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...children.filter(c => c !== null && c !== undefined && c !== false));
  return e;
}
export const button = (text, onclick, cls = 'btn') => el('button', { type: 'button', class: cls, text, onclick });
