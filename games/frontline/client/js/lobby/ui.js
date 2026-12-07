// 로비 화면 — 여러 화면이 함께 쓰는 것
import { MAP_IDS, getMap } from '/shared/maps/index.js';
import { poolOf } from '/shared/maps/rotation.js';
import { gunSkin } from '../loadout.js';
import { FREE_SKINS, SHOP_SKINS, DEFAULT_SKIN } from '/shared/shop.js';
import { $ } from '../util.js';

// 로비 모드 카드의 맵 표시: 맵 풀이 둘 이상이면 "맵 랜덤 N종", 하나면 그 맵 이름
export const mapLabel = m => { const pool = poolOf(m, MAP_IDS); return pool.length > 1 ? `맵 랜덤 ${pool.length}종` : getMap(pool[0]).name; };

export const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };

// ───── 모드 · 매칭 ─────
export const modeLabel = m => m.name.replace(/\s*\d+\s*대\s*\d+$/, ''); // "점령전 5 대 5" → "점령전"

// ───── 출전 무기 · 스킬 · 총기 스킨 (매치 시작 전에 고른다) ─────
export const skinOf = id => { const k = gunSkin.choice[id]; return k && (FREE_SKINS.includes(k) || SHOP_SKINS.has(k)) ? k : DEFAULT_SKIN; };
export function lobbyNote(text) { $('msg').textContent = text || ''; }

// 로비의 큰 화면 전환은 lobby.js 가 정한다. 각 화면은 여기로 요청만 한다 (서로 가져오지 않게)
let showPage = () => {};
export const onSetPage = fn => { showPage = fn; };
export const setPage = pg => showPage(pg);

// 보관함에서 보고 있는 것: kit = weapons | outfit | skins, weapon = 상세로 연 무기 id (목록이면 null)
export const locker = { weapon: null, kit: 'weapons' };
