"""Blender MCP: author editable hold controls, preserving all weapon reload clips."""
from pathlib import Path
import bpy,json,math
from mathutils import Matrix,Vector,Quaternion,Euler
from bpy_extras import anim_utils
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'art/animations/weapon_stances_v1';OUT.mkdir(parents=True,exist_ok=True)
basis=json.loads((ROOT/'art/animations/crouch_v1/basis.json').read_text())
scene=bpy.context.scene;scene.name='WeaponStances';scene.render.fps=30;scene.frame_start=1;scene.frame_end=91
for ob in list(scene.objects):bpy.data.objects.remove(ob,do_unlink=True)
C=Matrix.Rotation(math.pi/2,4,'X')
# TP position is relative to Chest in body axes (forward -Z). FP position is
# an offset from existing hip/optic framing. Poles are shoulder-relative.
spec={
'akimbo':{
 'tp':[((.155,.12,-.31),(-.055,0,0)),((.145,.20,-.37),(0,0,0)),((.16,.04,-.27),(-.38,0,-.03))],
 'fp':[((-.025,0,0),(0,0,0)),((-.04,.01,0),(0,0,0)),((-.02,-.005,.02),(-.15,.04,-.02))],
 'pole_r':[(.065,-.40,.025),(.055,-.38,.015),(.075,-.42,.035)],
 'pole_l':[(-.065,-.40,.025),(-.055,-.38,.015),(-.075,-.42,.035)],
 'shoulders':[1,1,1]},
'm249':{
 'tp':[((.11,.005,-.165),(-.08,0,-.06)),((.135,.185,-.185),(0,0,0)),((.08,-.03,-.18),(-.55,.08,-.10))],
 'fp':[((-.04,-.04,-.02),(-.05,0,-.035)),((0,0,0),(0,0,0)),((-.09,-.015,.02),(-.18,.18,-.10))],
 'pole_r':[(.11,-.38,.05),(.10,-.35,.04),(.10,-.40,.07)],
 'pole_l':[(-.12,-.38,.04),(-.13,-.35,.03),(-.11,-.40,.06)],
 'shoulders':[.45,.4,.6]}}
for wid,row in spec.items():
 for kind in ['tp','fp','pole_r','pole_l','shoulders']:
  ob=bpy.data.objects.new(wid+'_'+kind,None);scene.collection.objects.link(ob);ob.empty_display_type='ARROWS';ob.empty_display_size=.10;ob.rotation_mode='QUATERNION'
  ob['weapon']=wid;ob['role']=kind
  for frame,index in [(1,0),(31,1),(61,0),(91,2)]:
   if kind in ['tp','fp']:p,e=row[kind][index];q=Euler(e,'XYZ').to_quaternion()
   else:p=row[kind][index] if kind!='shoulders' else (row[kind][index],1 if wid=='akimbo' else 0,0);q=Quaternion()
   ob.matrix_basis=C@Matrix.LocRotScale(Vector(p),q,Vector((1,1,1)))@C.inverted()
   ob.keyframe_insert('location',frame=frame);ob.keyframe_insert('rotation_quaternion',frame=frame)
  ob.animation_data.action.name='Hold_'+wid+'_'+kind
  cb=anim_utils.action_get_channelbag_for_slot(ob.animation_data.action,ob.animation_data.action_slot)
  for fc in cb.fcurves:
   for key in fc.keyframe_points:key.interpolation='BEZIER';key.handle_left_type='AUTO_CLAMPED';key.handle_right_type='AUTO_CLAMPED'
# Small additive TP recoil, driven once by the existing shot counter. FP keeps
# its existing vmKick. Each Recoil action is independent of the hold timeline.
for wid in spec:
 ob=bpy.data.objects.new(wid+'_recoil',None);scene.collection.objects.link(ob);ob.empty_display_type='ARROWS';ob.rotation_mode='QUATERNION'
 for frame,k in [(1,0),(2,1),(3,.55),(7,0)]:
  p=Vector((0,.003*k,.018*k));q=Euler((.035*k,0,0),'XYZ').to_quaternion()
  ob.matrix_basis=C@Matrix.LocRotScale(p,q,Vector((1,1,1)))@C.inverted()
  ob.keyframe_insert('location',frame=frame);ob.keyframe_insert('rotation_quaternion',frame=frame)
 ob.animation_data.action.name='HoldRecoil_'+wid
 cb=anim_utils.action_get_channelbag_for_slot(ob.animation_data.action,ob.animation_data.action_slot)
 for fc in cb.fcurves:
  for key in fc.keyframe_points:key.interpolation='BEZIER';key.handle_left_type='AUTO_CLAMPED';key.handle_right_type='AUTO_CLAMPED'
scene['character']=basis['character'];scene['character_sha256']=basis['sha256'];scene['neutral_shoulders']=json.dumps({n:basis['idle'][n]['quaternion'] for n in ['LeftShoulder','RightShoulder']})
scene['neutral_torso']=json.dumps({n:basis['idle'][n]['quaternion'] for n in ['Spine','Spine1','Chest']})
scene['notes']='Frames 1 ready, 31 aim; 61 ready, 91 sprint. TP anchors relative to Chest in body axes; FP controls offset existing hip/ADS origin. Edit curves, then export_weapon_stances.py via Blender MCP. Existing reload/spin assets are unchanged.'
scene.timeline_markers.new('READY',frame=1);scene.timeline_markers.new('AIM',frame=31);scene.timeline_markers.new('READY (sprint path)',frame=61);scene.timeline_markers.new('SPRINT CARRY',frame=91)
scene.frame_set(1);bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'weapon_stances.blend'),compress=True)
p=ROOT/'tools/blender/export_weapon_stances.py';exec(compile(p.read_text(),str(p),'exec'),{'__file__':str(p)})
print('Saved editable hold controls',OUT/'weapon_stances.blend')
