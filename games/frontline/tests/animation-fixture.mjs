// Real Three.js assets in Node; serve only this repository content through fetch.
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
export const root = fileURLToPath(new URL('../', import.meta.url));
registerHooks({ resolve(s, c, next) { return next(/^\/(shared|content)\//.test(s) ? pathToFileURL(root + s.slice(1)).href : s, c); } });
const Request0 = globalThis.Request, fetch0 = globalThis.fetch;
globalThis.self = globalThis;
globalThis.requestAnimationFrame = () => 0; // Advance render-independent tests explicitly.
// Node tests inspect geometry/animation; browser tests decode and render the
// actual textures. Read PNG/JPEG dimensions here instead of silently losing the GLB.
globalThis.createImageBitmap = async blob => {
  const b = Buffer.from(await blob.arrayBuffer());
  if (b.toString('ascii',1,4) === 'PNG') return { width:b.readUInt32BE(16), height:b.readUInt32BE(20), close() {} };
  if (b.readUInt16BE(0) === 0xffd8) for (let i=2;i+9<b.length;i+=2+b.readUInt16BE(i+2)) {
    const m=b[i+1]; if(m>=0xc0&&m<=0xc3) return { width:b.readUInt16BE(i+7), height:b.readUInt16BE(i+5), close() {} };
  }
  throw new Error('Fixture expects a PNG or JPEG texture');
};
globalThis.Request = class extends Request0 { constructor(u, o) { super(typeof u === 'string' && u.startsWith('/') ? 'http://assets.local' + u : u, o); } };
globalThis.ProgressEvent = class { constructor(type, o = {}) { this.type = type; Object.assign(this, o); } };
globalThis.fetch = async (u, o) => {
  const url = typeof u === 'string' ? u : u.url;
  if(url.startsWith('/content/'))return new Response(readFileSync(root+url.slice(1)));
  return url.startsWith('http://assets.local/content/') ? new Response(readFileSync(root + new URL(url).pathname.slice(1))) : fetch0(u, o);
};
export const THREE = await import('three');
export const { TPAnimator, newCharState } = await import('../client/js/charanim.js');
export const { buildGun } = await import('../client/js/guns.js');
export const { WEAPONS } = await import('../shared/weapons.js');
