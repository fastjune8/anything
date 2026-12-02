// Bake horizontal coordinates into content JSON. Heights, avatar dimensions and movement stay in metres.
export function compactMap(source, scale = 0.88) {
  if (!(scale >= 0.85 && scale <= 1)) throw new Error('Horizontal scale must be between 0.85 and 1');
  const def = structuredClone(source), n = v => Math.round(v * scale * 1e6) / 1e6 || 0;
  def.half = n(def.half);
  def.spawns.ffa = def.spawns.ffa.map(p => p.map(n));
  def.spawns.team = def.spawns.team.map(t => t.map(p => p.map(n)));
  def.zones = def.zones.map(z => ({ ...z, x: n(z.x), z: n(z.z), r: n(z.r), height: 2.4, below: 0.25 }));
  for (const o of def.objects) {
    if (!['box', 'wall', 'platform', 'stairs', 'ramp'].includes(o.type)) throw new Error(`Unreviewed object type: ${o.type}`);
    for (const k of ['x', 'z', 'w', 'd', 'len', 'at', 'from', 'to']) if (o[k] !== undefined) o[k] = n(o[k]);
    if (o.type === 'wall') {
      o.t = n(o.t ?? 0.35);
      if (o.ops) o.ops = o.ops.map(p => ({ ...p, at: n(p.at), w: n(p.w) }));
    }
    if (o.y === 0) delete o.y;
    // Platform thickness and 0.35m support posts remain full height/size; only their anchors move.
  }
  def.look = def.id;
  def.presentation = { theme: def.id, scale };
  return def;
}
