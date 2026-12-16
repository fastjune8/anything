// 브라우저에서 스크립트를 실행하지 않고도 읽을 수 있는 공개 페이지를 확인한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startServer } from './helpers.mjs';
import { ADS_CONFIG } from '../client/js/adConfig.js';
import weapons from '../content/weapons.json' with { type: 'json' };
import skills from '../content/skills.json' with { type: 'json' };

const server = await startServer();
const domain = 'https://frontiers.run';
const paths = fs.readdirSync(new URL('../client/', import.meta.url))
  .filter(name => name.endsWith('.html')).map(name => name === 'index.html' ? '/' : '/' + name);
async function read(path, type) {
  const res = await fetch('http://localhost:' + server.port + path);
  assert.equal(res.status, 200, path);
  assert.ok(res.headers.get('content-type').startsWith(type), path);
  return res.text();
}

try {
  const robots = await read('/robots.txt', 'text/plain');
  assert.ok(robots.includes('Sitemap: ' + domain + '/sitemap.xml'));
  const sitemap = await read('/sitemap.xml', 'application/xml');
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.deepEqual(listed.sort(), paths.map(p => domain + p).sort());

  const titles = new Set(), descriptions = new Set();
  for (const path of paths) {
    const page = await read(path, 'text/html');
    const head = page.split('</head>')[0];
    const title = head.match(/<title>([^<]+)<\/title>/)?.[1];
    const description = head.match(/<meta name="description" content="([^"]+)"/)?.[1];
    assert.ok(title && !titles.has(title) && description && !descriptions.has(description), path);
    titles.add(title);
    descriptions.add(description);
    assert.ok(head.includes(`rel="canonical" href="${domain}${path}"`), path);
    assert.ok(head.includes(ADS_CONFIG.publisherId) && head.includes('/js/adManager.js'), path);
    assert.equal(page.match(/<h1\b/g)?.length, 1, path);
    const article = page.match(/<article\b[^>]*>([\s\S]*?)<\/article>/)?.[1];
    assert.ok(article?.includes('<h2>') && article.includes('<section'), path);
    for (const dest of ['/guide.html', '/items.html', '/maps.html', '/devlog.html', '/privacy.html', '/terms.html', '/about.html', '/contact.html']) {
      assert.ok(page.includes(`href="${dest}"`), path + ' → ' + dest);
    }
    if (path === '/') {
      for (const id of ['overview', 'controls', 'first-round', 'updates', 'faq']) {
        const section = article.split(`<section id="${id}">`)[1].split('</section>')[0];
        const length = section.replace(/<[^>]*>/g, '').replace(/\s/g, '').length;
        assert.ok(length >= 300, id + ' 본문 길이 ' + length);
        if (id === 'faq') assert.ok(section.match(/<h3>/g).length >= 5);
      }
    }
    if (path === '/items.html') {
      for (const w of weapons) {
        const names = w.skills.primary.map(id => skills.find(s => s.id === id).name);
        const row = article.split('>' + w.name + '</th>')[1]?.split('</tr>')[0];
        assert.ok(row?.includes(`>${w.move}배<`) && row.includes(`>${w.draw}초<`) && names.every(n => row.includes(n)), w.name);
      }
    }
  }
  console.log('공개 페이지 ' + paths.length + '개, 사이트맵, 검색 안내 및 도감 데이터 확인 완료');
} finally {
  server.stop();
}
