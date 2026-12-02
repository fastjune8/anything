import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const file = fileURLToPath(new URL('../../content/looks.json', import.meta.url));
const looks = JSON.parse(fs.readFileSync(file, 'utf8'));
const profiles = [
  { id: 'courtyard', name: '골목극장 · 따뜻한 도시 오후', ground: '#94988c', wall: '#cac4ae', brick: '#b89b73', dark: '#667064', metal: '#9aab9c', wood: '#9d8255', sun: '#fff1d1', elev: 48, exposure: 0.83, fog: '#d4d8ca', density: 0.002 },
  { id: 'aster', name: '아스테르 · 해안의 밝은 석재', ground: '#b4ad94', wall: '#d8d3be', brick: '#cec4a5', dark: '#798477', metal: '#879b86', wood: '#b09668', sun: '#fff7e3', elev: 56, exposure: 0.83, fog: '#d4e0d6', density: 0.0025 },
  { id: 'shiftcore', name: '교차 동력실 · 산업 시설', ground: '#717e76', wall: '#aeb9b0', brick: '#9ba99b', dark: '#525f58', metal: '#8e9e92', wood: '#8e9879', sun: '#edf2de', elev: 62, exposure: 0.88, fog: '#bcc7bd', density: 0.0018 },
];
for (const p of profiles) {
  const look = structuredClone(looks.find(l => l.id === 'outpost'));
  look.id = p.id; look.name = p.name; look.exposure = 0.72; look.envGround = 1;
  look.sun = { ...look.sun, elev: p.elev, color: p.sun, intensity: 3.1 };
  look.fill = { sky: '#d0d8cf', ground: '#8e9480', intensity: 0.85 };
  look.fog = { color: p.fog, density: p.density }; look.hills = '#89998a'; look.env = 0.5;
  const materials = look.materials;
  for (const m of Object.values(materials)) { m.grime = 0.08; m.bump = Math.min(m.bump, 0.2); }
  for (const [key, base] of Object.entries({ ground: p.ground, concrete: p.wall, brick: p.brick, concreteDark: p.dark, metal: p.metal, wood: p.wood })) materials[key].base = base;
  Object.assign(materials.ground, { style: p.id === 'aster' ? 'blocks' : 'cleanPanel', line: p.id === 'aster' ? '#9e9c86' : '#6e796c', tile: p.id === 'aster' ? 5 : 6, cells: 2, rows: 3, cols: 3, bump: 0.09, rough: 0.92, accent: p.ground });
  Object.assign(materials.brick, { style: p.id === 'aster' ? 'plain' : 'blocks', line: '#8c8b73', tile: p.id === 'aster' ? 4 : 3, rows: 5, cols: 2 });
  Object.assign(materials.concrete, { style: p.id === 'aster' ? 'plain' : 'cleanPanel', line: '#8e998b', cells: 2, tile: 5 });
  Object.assign(materials.concreteDark, { style: 'cleanPanel', line: '#414b42', trim: '#c6b379', tile: 4 });
  Object.assign(materials.metal, { style: 'cleanPanel', cells: 2, rough: 0.58, bump: 0.08 });
  materials.ground.bump = 0;
  const i = looks.findIndex(l => l.id === p.id); if (i < 0) looks.push(look); else looks[i] = look;
}
fs.writeFileSync(file, JSON.stringify(looks, null, 2) + '\n');
