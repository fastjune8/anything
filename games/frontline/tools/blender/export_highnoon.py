"""Export the edited HighNoon_Animation scene through Blender MCP.
Unlike integrate_highnoon.py, this preserves the user's edited objects/actions.
"""
import bpy, json, struct, os
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
scene = bpy.data.scenes.get('HighNoon_Animation')
if not scene: raise RuntimeError('Open art/animations/highnoon_v1/highnoon_animation.blend first')
bpy.context.window.scene = scene
required = ['HighNoon','body','part_mag','discarded_part_mag','part_bolt','part_scope','anim_grip','anim_hand_l','anim_hand_r','socket_ads','socket_muzzle','socket_hand_l','socket_hand_r']
assert all(scene.objects.get(n) for n in required), 'Keep canonical runtime object names'
dest = Path(os.environ.get('HIGHNOON_EXPORT',str(ROOT/'art/animations/highnoon_v1/highnoon_unpainted.glb')))
candidate = dest.with_name(dest.stem+'.candidate.glb')
bpy.ops.export_scene.gltf(filepath=str(candidate),export_format='GLB',use_active_scene=True,export_animations=True,export_animation_mode='NLA_TRACKS',export_frame_range=False,export_extras=True,export_tangents=True)
b = candidate.read_bytes();d = json.loads(b[20:20+struct.unpack_from('<I',b,12)[0]])
for name,duration in [('reload',2.8),('cycle',1.15)]:
    a = next((a for a in d.get('animations',[]) if a['name']==name),None)
    assert a, 'Missing NLA clip '+name
    end = max(d['accessors'][s['input']]['max'][0] for s in a['samplers'])
    assert abs(end-duration)<1/60+.0001, 'Keep gameplay duration for '+name
assert not d.get('skins'), 'Rigid weapon must not acquire a character skin'
candidate.replace(dest)
scene.frame_set(0)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/animations/highnoon_v1/highnoon_animation.blend'),compress=True)
print('Exported edited High Noon:',dest)
