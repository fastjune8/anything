// 접속자가 보낸 글자 정리: 제어문자, 보이지 않는 문자, 글자 방향을 뒤집는 문자를 지운다 (이름 흉내·화면 깨뜨리기 방지)
const INVISIBLE = /[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff0-\ufff8]/g;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
export const cleanText = (text, max) => (typeof text !== 'string' ? '' : text.replace(INVISIBLE, '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, max));
