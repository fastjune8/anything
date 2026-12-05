// 스킬 원 안의 선 아이콘 (효과 이름 → SVG 경로). 새 스킬 효과를 만들면 여기에 한 줄 더한다.
const PATHS = {
  adrenaline: 'M13 2 4 14h7l-1 8 9-12h-7z',
  sprint: 'M5 6l6 6-6 6M13 6l6 6-6 6',
  grenade: 'M12 8a7 7 0 1 0 .01 0zM12 8V4h5',
  dash: 'M3 8h7M2 12h9M3 16h7M13 6l8 6-8 6z',
  overheat: 'M12 3c1 5 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 3-6 1 2 2 2 2 3 1-2 1-5 1-8z',
  charge: 'M12 2v5M12 17v5M2 12h5M17 12h5M12 9a3 3 0 1 0 .01 0z',
  shove: 'M4 5v14M8 12h12M15 7l5 5-5 5',
  kickback: 'M20 12H8M13 7l-5 5 5 5M4 5v14',
  backstep: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-3',
  grapple: 'M5 19 15 9M13 5h6v6M19 5l-4 4M4 16l4 4',
  caliber: 'M9 21V9c0-3 1-5 3-7 2 2 3 4 3 7v12zM9 16h6',
  stealth: 'M3 3l18 18M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z',
  slash: 'M4 20 20 4M14 4h6v6M4 12l3 3M9 7l3 3',
  quickdraw: 'M12 4a8 8 0 1 0 .01 0zM12 8v4l3 2M9 2h6',
  fanning: 'M4 7h10M4 12h14M4 17h10M17 7h3M17 17h3',
  roll: 'M20 12a8 8 0 1 1-3-6.200M17 2v4h-4',
  bang: 'M12 2l2 7 7-3-4 6 5 4-7 1 1 6-4-5-4 5 1-6-7-1 5-4-4-6 7 3z',
  fastreload: 'M4 12a8 8 0 0 1 14-5M18 3v4h-4M20 12a8 8 0 0 1-14 5M6 21v-4h4',
  bleed: 'M12 3s7 8 7 12a7 7 0 0 1-14 0c0-4 7-12 7-12z',
  kunai: 'M12 2l4 9-4 4-4-4zM12 15v3M12 18a2 2 0 1 0 .01 0z',
};
export const skillIcon = effect => (PATHS[effect]
  ? `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${PATHS[effect]}"/></svg>`
  : '');
