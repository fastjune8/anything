// 데이터 규격의 칸 종류 (스튜디오의 입력 칸과 검사가 함께 쓴다)

// 콘텐츠(content/*.json) 의 모양 정의. 한 곳에서 정의해서
//  - 서버·테스트: 시작할 때 check* 로 검사 (잘못된 데이터면 바로 알려 준다)
//  - 에디터: 이 정의를 읽어 입력 칸(라벨·범위·선택지)을 자동으로 만든다
// 필드 정의: { kind, label, optional, min, max, step, options, of, fields, hint }
//  kind: num | int | str | bool | enum | color | point | list | obj | map(키 → 같은 모양 값)

export const F = (kind, label, o = {}) => ({ kind, label, ...o });
export const num = (label, o) => F('num', label, o);
export const int = (label, o) => F('int', label, o);
export const str = (label, o) => F('str', label, o);
export const bool = (label, o) => F('bool', label, o);
export const oneOf = (label, options, o) => F('enum', label, { options, ...o });
export const color = (label, o) => F('color', label, o);
export const point = (label, o) => F('point', label, o); // [x, z]
export const list = (label, of, o) => F('list', label, { of, ...o });
export const obj = (label, fields, o) => F('obj', label, { fields, ...o });
export const dict = (label, of, o) => F('map', label, { of, ...o });
export const opt = o => ({ optional: true, ...o });
