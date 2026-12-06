// Shipping sound bank: playable PCM, headroom, no boundary clicks, complete
// per-weapon routes (including High Noon), distinct variants, shared fallback.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import weapons from '../content/weapons.json' with { type: 'json' };
import { Sfx } from '../client/js/audio.js';
import { WEAPON_MECH_FILES, MECH_FILES, USE_ARSENAL_V3 } from '../client/js/audioAssets.js';
if (!USE_ARSENAL_V3) { console.log('arsenal_v3 합성 뱅크가 꺼져 있어(audioAssets.js USE_ARSENAL_V3) 이 시험은 건너뜁니다'); process.exit(0); }

const files = new Set(), hashes = new Set();
function check(file, shot = false) {
  files.add(file);
  const bytes = readFileSync(new URL(`../content/${file}`, import.meta.url));
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', file);
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE', file);
  let pcm;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const kind = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4), start = offset + 8;
    if (kind === 'fmt ') {
      assert.equal(bytes.readUInt16LE(start), 1, 'PCM');
      assert.equal(bytes.readUInt16LE(start + 2), 1, 'mono for HRTF');
      assert.equal(bytes.readUInt32LE(start + 4), 44100);
      assert.equal(bytes.readUInt16LE(start + 14), 16);
    }
    if (kind === 'data') pcm = bytes.subarray(start, start + size);
    offset = start + size + (size % 2);
  }
  assert.ok(pcm?.length > 1000, `${file}: nonempty`);
  let peak = 0, sum = 0, energy = 0, first = -1;
  for (let i = 0; i < pcm.length; i += 2) {
    const v = pcm.readInt16LE(i) / 32768;
    peak = Math.max(peak, Math.abs(v)); sum += v; energy += v * v;
    if (first < 0 && Math.abs(v) > .001) first = i / 2;
  }
  const count = pcm.length / 2;
  assert.ok(peak > .3 && peak < .86, `${file}: peak ${peak}, headroom`);
  assert.ok(Math.abs(sum / count) < .002, `${file}: DC`);
  assert.ok(Math.sqrt(energy / count) > .015, `${file}: audible energy`);
  assert.equal(pcm.readInt16LE(0), 0, `${file}: attack boundary`);
  assert.equal(pcm.readInt16LE(pcm.length - 2), 0, `${file}: tail boundary`);
  if (shot) { assert.ok(first < 44, `${file}: sub-ms attack`); assert.ok(count / 44100 <= 1); }
  const hash = createHash('sha256').update(pcm).digest('hex');
  assert.ok(!hashes.has(hash), `${file}: original variant/stage, not a duplicate`);
  hashes.add(hash);
}

const firearms = weapons.filter(w => !['melee', 'kunai'].includes(w.kind));
assert.equal(firearms.length, 7);
const audio = new Sfx(), calls = [];
// Exercise route selection without creating a browser AudioContext.
audio.ctx = {};
audio.play = (file, vol, pan, opts) => { calls.push({ file, vol, pan, ...opts }); return true; };
for (const w of firearms) {
  assert.equal(w.snd.vars, 3);
  for (let i = 1; i <= w.snd.vars; i++) check(w.snd.file.replace('{n}', i), true);
  const bank = WEAPON_MECH_FILES[w.id];
  for (const cue of w.snd.reload) assert.ok(bank[cue.k], `${w.id}: ${cue.k} has a dedicated file`);
  for (const [kind, file] of Object.entries(bank)) {
    check(file); audio.mech(kind, .8, -.2, .35, w.id);
    assert.equal(calls.at(-1).file, file); assert.equal(calls.at(-1).when, .35);
  }
  audio.shot(w);
  assert.equal(calls.at(-1).file, w.snd.file);
  assert.equal(calls.at(-1).vars, 3);
  assert.ok(calls.at(-1).rate >= .95 && calls.at(-1).rate <= 1.05);
}
for (const kind of ['magout', 'magin', 'boltback', 'boltfwd']) assert.ok(WEAPON_MECH_FILES.revolver[kind], `High Noon: ${kind}`);
assert.equal(firearms.find(w => w.id === 'm870').snd.pump, false, 'pump is separate, never doubled');
audio.mech('draw'); assert.equal(calls.at(-1).file, MECH_FILES.draw, 'generic effects retain their route');
assert.equal(files.size, 55);
console.log('✓ 7 guns: 21 distinct shots + 34 dedicated mechanics, PCM/headroom/boundaries/DC, routes/pitch/skin coverage');
