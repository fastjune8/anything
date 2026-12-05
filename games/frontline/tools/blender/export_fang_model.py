"""Blender MCP: export the edited FangModel scene, then refresh pose provenance."""
from pathlib import Path
import bpy
ROOT=Path(__file__).resolve().parents[2]
scene=bpy.data.scenes['FangModel'];bpy.context.window.scene=scene
assert {o.name for o in scene.objects}>={'handle','pommel','blade','guard','socket_hand_r','socket_tip'}
bpy.ops.export_scene.gltf(filepath=str(ROOT/'content/guns/knife_fang_v_3.glb'),export_format='GLB',use_active_scene=True,export_apply=True,export_animations=False,export_extras=True)
p=ROOT/'tools/blender/export_fang.py';exec(compile(p.read_text(),str(p),'exec'),{'__file__':str(p)})
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/animations/fang_v1/fang.blend'),compress=True)
