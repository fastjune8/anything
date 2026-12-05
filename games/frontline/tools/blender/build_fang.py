"""Run through Blender MCP, in a private scene. Initial authoring only; replaces Fang controls."""
from pathlib import Path
import bpy,math
from mathutils import Matrix,Vector,Euler
from bpy_extras import anim_utils
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'art/animations/fang_v1';OUT.mkdir(parents=True,exist_ok=True)
assert 'fang_tp' not in bpy.data.objects,'Existing editable controls: open the source and export edits instead of rebuilding.'
scene=bpy.context.scene;scene.name='FangControls';scene.render.fps=96;scene.frame_start=1;scene.frame_end=91
for ob in list(scene.objects):bpy.data.objects.remove(ob,do_unlink=True)
C=Matrix.Rotation(math.pi/2,4,'X')
def control(name,rows):
 ob=bpy.data.objects.new(name,None);scene.collection.objects.link(ob);ob.empty_display_type='ARROWS';ob.empty_display_size=.08;ob.rotation_mode='QUATERNION'
 for frame,p,e in rows:
  ob.matrix_basis=C@Matrix.LocRotScale(Vector(p),Euler(e,'XYZ').to_quaternion(),Vector((1,1,1)))@C.inverted()
  if len(rows)>1:
   ob.keyframe_insert('location',frame=frame);ob.keyframe_insert('rotation_quaternion',frame=frame)
 if ob.animation_data:
  ob.animation_data.action.name=name
  cb=anim_utils.action_get_channelbag_for_slot(ob.animation_data.action,ob.animation_data.action_slot)
  for fc in cb.fcurves:
   for key in fc.keyframe_points:key.interpolation='BEZIER';key.handle_left_type='AUTO_CLAMPED';key.handle_right_type='AUTO_CLAMPED'
 return ob
ready={'tp':((.245,-.18,-.23),(-1.25,-.18,-.12)), 'fp':((.015,.13,-.10),(-1.05,-.45,-.52))}
strike={
 'tp':[(6,(.27,-.055,-.18),(-1.0,-.4,-.18)),(13,(.06,-.10,-.42),(-1.48,.25,-.42)),(21,(-.08,-.25,-.30),(-1.65,.65,-.28))],
 'fp':[(6,(.065,.19,-.08),(-.95,-.5,-.16)),(13,(-.10,.16,-.16),(-1.48,.32,-.52)),(21,(-.15,.11,-.12),(-1.25,.80,-.60))]}
sprint={'tp':((.24,-.27,-.12),(-1.40,-.12,-.16)),'fp':((.025,.105,-.10),(-1.05,-.40,-.45))}
for v,(p,e) in ready.items():control('fang_'+v,[(1,p,e),*strike[v],(31,p,e),(61,p,e),(91,*sprint[v])])
control('fang_left',[(1,(-.19,-.28,-.12),(.1,0,.12)),(6,(-.18,-.25,-.10),(.16,0,.16)),(13,(-.16,-.23,-.10),(.22,0,.20)),(21,(-.18,-.25,-.10),(.16,0,.16)),(31,(-.19,-.28,-.12),(.1,0,.12))])
control('fang_torso',[(f,(0,0,0),(0,y,0)) for f,y in [(1,-.06),(6,-.14),(13,.08),(21,.15),(31,-.06)]])

control('fang_grip',[(1,(-.004,-.005,.0072),(math.pi/2,0,0))])
control('fang_fpGrip',[(1,(-.004,-.010,.0072),(math.pi/2,0,0))])
control('fang_pole_r',[(1,(.12,-.40,.05),(0,0,0))])
control('fang_pole_l',[(1,(-.14,-.40,.06),(0,0,0))])
fingers={'tp': {'Index': [[-1, 0, 0], [-1.28, 0, 0], [-0.34199999999999997, 0, 0]], 'Middle': [[-1, 0, 0], [-1.5200000000000002, 0, 0], [-0.8079999999999999, 0, 0]], 'Ring': [[-1.12, 0, 0], [-1.3, 0, 0], [-0.7299999999999999, 0, 0]], 'Little': [[-1, 0, 0], [-1.28, 0, 0], [-0.518, 0, 0]], 'Thumb': [[0.044999999999999984, -0.06300000000000003, -0.03499999999999998], [-0.8800000000000001, 0, 0], [-0.44999999999999984, 0, 0]]}, 'fp': {'Index': [[-1.1700000000000002, 0, 0], [-1.0599999999999998, 0, 0], [-0.8600000000000001, 0, 0]], 'Middle': [[-1.12, 0, 0], [-1.25, 0, 0], [-0.6079999999999999, 0, 0]], 'Ring': [[-1.1280000000000001, 0, 0], [-1.28, 0, 0], [-0.732, 0, 0]], 'Little': [[-1.1300000000000001, 0, 0], [-1.0299999999999998, 0, 0], [-0.4719999999999999, 0, 0]], 'Thumb': [[0.12699999999999997, 0.315, -0.335], [0.07500000000000002, 0, 0], [-0.15999999999999992, 0, 0]]}}
for view,rows in fingers.items():
 for finger,angles in rows.items():
  for i,e in enumerate(angles):
   ob=control(('fang_fp_' if view=='fp' else 'fang_')+'Right'+finger+str(i+1),[(1,(0,0,0),(0,0,0))])
   # Finger fits use Three.js intrinsic XYZ; Blender Euler XYZ multiplies in the reverse order.
   ob.matrix_basis=C@Matrix.Rotation(e[0],4,'X')@Matrix.Rotation(e[1],4,'Y')@Matrix.Rotation(e[2],4,'Z')@C.inverted()
scene['duration']=.3125
scene['notes']='Fang reverse grip: 1 low asymmetric ready, 6 anticipation, 13 slash, 21 follow-through, 31 recovered. 61 ready to 91 sprint. 96fps = existing 0.3125s visual swing; gameplay unchanged. TP relative to Chest in game body axes; FP offsets original hip. Grip and fpGrip use gun-local metres, fitted to each hand. Finger controls are right-hand rest deltas. Export via export_fang.py; do not rebuild edited controls.'
for name,frame in [('READY',1),('ANTICIPATE',6),('SLASH',13),('FOLLOW THROUGH',21),('RECOVERED',31),('SPRINT START',61),('SPRINT CARRY',91)]:scene.timeline_markers.new(name,frame=frame)
scene.frame_set(1);bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'fang.blend'),compress=True)
p=ROOT/'tools/blender/export_fang.py';exec(compile(p.read_text(),str(p),'exec'),{'__file__':str(p)})
