// node tools/maps/guide-maps.mjs — 전장 변경 시 maps.html의 정적 약도를 다시 만든다.
import fs from 'node:fs';
import { getMap } from '../../shared/maps/index.js';
import { CORE_CEILING } from '../../shared/maps/architecture.js';
import modes from '../../content/modes.json' with { type: 'json' };

const round = n => +n.toFixed(2);
for (const id of modes.find(m => m.id === 'dom').mapPool) {
  const raw = JSON.parse(fs.readFileSync(new URL(`../../content/maps/${id}.json`, import.meta.url)));
  const { layout, presentation } = getMap(id);
  // client/js/minimap.js와 같은 높이 기준. 세 전장을 같은 축척으로 그린다.
  const shapes = predicate => layout.colliders.filter(predicate).map(b =>
    `M${round(b.minX)} ${round(b.minZ)}H${round(b.maxX)}V${round(b.maxZ)}H${round(b.minX)}Z`).join('');
  const upper = shapes(b => b.minY >= 2.2 && !b.noImpact && (!presentation?.enclosed || b.minY < CORE_CEILING - 0.5));
  const ground = shapes(b => b.minY < 2.2 && b.maxY > 0.5);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -36 100 72">
  <title>${raw.name} 점령전 거점과 출발 위치</title>
  <rect x="-50" y="-36" width="100" height="72" fill="#101620"/>
  <path fill="#273343" d="${upper}"/>
  <path fill="#526375" d="${ground}"/>
  <g fill="#50e5ce">${raw.spawns.team.flat().map(([x,z]) => `<circle cx="${x}" cy="${z}" r=".66"/>`).join('')}</g>
  ${raw.zones.map(z => `<g transform="translate(${z.x} ${z.z})">
    <circle r="${z.r}" fill="#ffb43a" fill-opacity=".9" stroke="#ffda93" stroke-width=".3"/>
    <text y="1.45" text-anchor="middle" font-family="sans-serif" font-weight="bold" font-size="4" fill="#101620">${z.id}</text>
  </g>`).join('\n  ')}
</svg>\n`;
  fs.writeFileSync(new URL(`../../client/img/maps/${id}.svg`, import.meta.url), svg);
}
