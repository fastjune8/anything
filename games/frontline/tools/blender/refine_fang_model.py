"""Initial refinement only, through Blender MCP. Existing source edits must use export_fang_model.py."""
from pathlib import Path
import bpy
ROOT=Path(__file__).resolve().parents[2]
assert 'FangModel' not in bpy.data.scenes,'Existing model source: edit and export it instead of rebuilding.'
scene=bpy.data.scenes.new('FangModel');bpy.context.window.scene=scene
bpy.ops.import_scene.gltf(filepath=str(ROOT/'content/guns/knife_fang_v_2.glb'))
# Preserve the original blade, guard, orange panels and cyan pommel. Slim the grip's oval section.
for ob in scene.objects:
 if ob.type=='MESH' and ob.name in ['handle','handle_panel','handle_screws','handle_groove','pommel','core_pommel','pommel_mark','glass_breaker']:
  for v in ob.data.vertices:v.co.x*=.85;v.co.z*=.94
# Replace the exposed pommel spike with a shallow rounded inset, making room for the reference thumb-over-butt grip.
ob=scene.objects['glass_breaker'];ys=[v.co.y for v in ob.data.vertices];a,b=min(ys),max(ys)
for v in ob.data.vertices:v.co.y=b+(v.co.y-b)*.18
ob['revision']='Low pommel insert for a closed reverse grip; same material and footprint.'
# Fine bevels soften the existing hard grip corners without replacing its authored panel silhouette.
for n in ['handle','pommel']:
 ob=scene.objects[n];mod=ob.modifiers.new('Grip edge rounding','BEVEL');mod.width=.00075;mod.segments=3
for ob in scene.objects:
 if ob.type=='MESH' and ob.name.startswith(('handle','pommel','core_pommel','glass_breaker')):
  for v in ob.data.vertices:v.co.y=.039+(v.co.y-.039)*.85
scene['source']='knife_fang_v_2; original blade/guard retained. Grip width 85%, depth 94%, length 85%; recessed pommel insert.'
scene['grip_length_scale']=.85
p=ROOT/'tools/blender/export_fang_model.py';exec(compile(p.read_text(),str(p),'exec'),{'__file__':str(p)})
