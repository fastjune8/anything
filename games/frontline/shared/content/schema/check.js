// 규격대로 값을 검사하는 공통 함수
import { color, obj, oneOf, opt } from './fields.js';
import { COMMON_FIELDS, MATERIALS, OBJECT_SCHEMAS } from './map.js';
import { EMITTER_SCHEMAS, emitterSpec } from './effects.js';

// ───────── 검사 ─────────
const isNum = v => typeof v === 'number' && Number.isFinite(v);

// value 가 spec 에 맞는지 검사. 반환: 오류 문장 목록 (비어 있으면 통과)
export function check(value, spec, path = '', errors = []) {
  const at = path || '(전체)';
  if (value === undefined) { if (!spec.optional) errors.push(`${at}: 값이 없음 (${spec.label})`); return errors; }
  if (value === null) { if (!spec.nullable) errors.push(`${at}: null 은 안 됨`); return errors; }
  const range = () => {
    if (spec.min !== undefined && value < spec.min) errors.push(`${at}: ${value} 는 최소 ${spec.min} 보다 작음 (${spec.label})`);
    if (spec.max !== undefined && value > spec.max) errors.push(`${at}: ${value} 는 최대 ${spec.max} 보다 큼 (${spec.label})`);
  };
  switch (spec.kind) {
    case 'num': if (!isNum(value)) errors.push(`${at}: 숫자가 아님`); else range(); break;
    case 'int': if (!Number.isInteger(value)) errors.push(`${at}: 정수가 아님`); else range(); break;
    case 'str':
      if (typeof value !== 'string' || !value) errors.push(`${at}: 글자가 아님`);
      else if (spec.pattern && !new RegExp(spec.pattern).test(value)) errors.push(`${at}: "${value}" 는 형식이 맞지 않음 (${spec.hint || spec.pattern})`);
      break;
    case 'bool': if (typeof value !== 'boolean') errors.push(`${at}: true/false 가 아님`); break;
    case 'enum': if (!spec.options.includes(value)) errors.push(`${at}: "${value}" 는 고를 수 없는 값 (${spec.options.join(', ')})`); break;
    case 'color': if (!(typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value))) errors.push(`${at}: 색은 #rrggbb 형식`); break;
    case 'point': if (!(Array.isArray(value) && value.length === 2 && value.every(isNum))) errors.push(`${at}: [x, z] 형식이 아님`); break;
    case 'list':
      if (!Array.isArray(value)) { errors.push(`${at}: 목록이 아님`); break; }
      if (spec.minLen !== undefined && value.length < spec.minLen) errors.push(`${at}: 최소 ${spec.minLen}개 필요 (${spec.label})`);
      if (spec.maxLen !== undefined && value.length > spec.maxLen) errors.push(`${at}: 최대 ${spec.maxLen}개 (${spec.label})`);
      value.forEach((v, i) => (spec.custom === 'object' ? checkObject(v, `${path}[${i}]`, errors) : spec.custom === 'emitter' ? checkEmitter(v, `${path}[${i}]`, errors) : check(v, spec.of, `${path}[${i}]`, errors)));
      break;
    case 'obj':
      if (typeof value !== 'object' || Array.isArray(value)) { errors.push(`${at}: 객체가 아님`); break; }
      for (const [k, f] of Object.entries(spec.fields)) check(value[k], f, path ? `${path}.${k}` : k, errors);
      for (const k of Object.keys(value)) if (!spec.fields[k]) errors.push(`${path ? path + '.' : ''}${k}: 모르는 칸`);
      break;
    case 'map':
      if (typeof value !== 'object' || Array.isArray(value)) { errors.push(`${at}: 객체가 아님`); break; }
      for (const [k, v] of Object.entries(value)) {
        if (spec.keys && !spec.keys.includes(k)) errors.push(`${path}.${k}: 모르는 칸 (${spec.keys.join(', ')})`);
        check(v, spec.of, `${path}.${k}`, errors);
      }
      break;
  }
  return errors;
}

// 맵 물체 하나: type 에 따라 칸이 달라진다
// 겉모습 칸: 모든 물체(나무 빼고)의 재질·색을 바꿀 수 있다. 자기 칸이 이미 있으면 그것을 쓴다
const LOOK_FIELDS = {
  mat: oneOf('재질', MATERIALS, opt({ hint: '비우면 이 물체의 기본 재질' })),
  tint: color('색 (재질 위에 덧칠)', opt({ hint: '흰색에 가까울수록 재질 그대로, 진할수록 그 색으로' })),
};
export function objectSpec(type) {
  const s = OBJECT_SCHEMAS[type];
  if (!s) return null;
  const look = type === 'tree' ? {} : Object.fromEntries(Object.entries(LOOK_FIELDS).filter(([k]) => !s.fields[k]));
  return obj(s.label, { type: oneOf('종류', Object.keys(OBJECT_SCHEMAS)), ...s.fields, ...look, ...COMMON_FIELDS });
}
function checkEmitter(e, path, errors) {
  const spec = e && typeof e === 'object' ? emitterSpec(e.kind) : null;
  if (!spec) { errors.push(`${path}: 모르는 층 종류 "${e && e.kind}" (${Object.keys(EMITTER_SCHEMAS).join(', ')})`); return; }
  check(e, spec, path, errors);
}
function checkObject(o, path, errors) {
  const spec = o && typeof o === 'object' ? objectSpec(o.type) : null;
  if (!spec) { errors.push(`${path}: 모르는 물체 종류 "${o && o.type}" (${Object.keys(OBJECT_SCHEMAS).join(', ')})`); return; }
  check(o, spec, path, errors);
  if(o.shape==='beam'&&!o.beam)errors.push(`${path}.beam: 가로대 모양에는 방향·반지름이 필요함`);
  if(o.beam&&Math.hypot(o.beam.dx,o.beam.dy,o.beam.dz)<.001)errors.push(`${path}.beam: 가로대 길이는 0보다 커야 함`);
}
