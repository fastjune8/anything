"""Blender MCP: lower Viper ready slightly and seat the ADS hands on its grip.
Edit existing control keys only; preserve the mannequin, weapon and reloads.
"""
from pathlib import Path
import bpy,math
from mathutils import Matrix,Vector,Quaternion
from bpy_extras import anim_utils
ROOT=Path(__file__).resolve().parents[2]
scene=bpy.data.scenes['WeaponStances'];bpy.context.window.scene=scene
C=Matrix.Rotation(math.pi/2,4,'X');CI=C.inverted()
def rotation(e):return Quaternion((1,0,0),e[0])@Quaternion((0,1,0),e[1])@Quaternion((0,0,1),e[2])
def edit(name,frame,p=None,e=None):
 ob=bpy.data.objects['revolver_'+name];ad=ob.animation_data
 cb=anim_utils.action_get_channelbag_for_slot(ad.action,ad.action_slot)
 # Evaluate the original channel, not an inactive scene's cached matrix.
 def values(prop,n):return [next(fc for fc in cb.fcurves if fc.data_path==prop and fc.array_index==i).evaluate(frame)for i in range(n)]
 m=CI@Matrix.LocRotScale(Vector(values('location',3)),Quaternion(values('rotation_quaternion',4)),Vector((1,1,1)))@C
 if p is not None:m.translation=Vector(p)
 if e is not None:m=Matrix.LocRotScale(m.translation,rotation(e),Vector((1,1,1)))
 ob.location,ob.rotation_quaternion,ob.scale=(C@m@CI).decompose()
 ob.keyframe_insert('location',frame=frame);ob.keyframe_insert('rotation_quaternion',frame=frame)
 for fc in cb.fcurves:
  for key in fc.keyframe_points:key.interpolation='BEZIER';key.handle_left_type=key.handle_right_type='AUTO_CLAMPED'
for frame in [1,61]:
 edit('fp',frame,(.035,.105,.13),(.32,.08,-.08))
 edit('tp',frame,(.19,.025,-.22),(.27,-.08,-.05))
edit('fp_arm_r',31,(0,.34,.20))
edit('fp_arm_l',31,(0,.24,.20))
edit('tp',31,(.04,.12,-.51))
for view in ['fp','tp']:
 edit(view+'_anim_hand_r',31,(0,-.063,.050) if view=='fp' else (0,-.070,.045),(-.40,-.12,-.06))
 edit(view+'_anim_hand_l',31,(-.033,-.080,.030) if view=='fp' else (-.038,-.090,.052),(-.10,-.10,-.80))
 for side in ['r','l']:
  for i,e in enumerate([(-.35,-.15,1.15),(-.60,0,0),(-.40,0,0)],1):edit(view+'_anim_finger_'+side+'_Thumb'+str(i),31,e=e)
 for finger,bends in [('Index',[.65,.80,.35]),('Middle',[.72,.90,.42]),('Ring',[.76,.94,.45]),('Little',[.80,.95,.47])]:
  for i,bend in enumerate(bends,1):edit(view+'_anim_finger_l_'+finger+str(i),31,e=(-bend,0,{'Index':.04,'Middle':.01,'Ring':-.02,'Little':-.05}[finger] if i==1 else 0))
# Separate FP/TP keys account for their existing arm proportions. Index pad
# lands in the trigger guard; thumbs fold across the grip behind the cylinder.
finger_fit={
 'fp':{
  'r_Index':[(-.10,-.110,.001),(-1.103,0,0),(-1.50,0,0)],
  'r_Thumb':[(-.392,-.641,.700),(0,0,0),(0,0,0)],
  'l_Thumb':[(.068,-.004,1.55),(-1.04,0,0),(-1.0,0,0)]},
 'tp':{
  'r_Index':[(-.10,-.059,.075),(-.701,0,0),(-1.492,0,0)],
  'r_Thumb':[(-.117,-.418,1.168),(-.558,0,0),(-1.0,0,0)],
  'l_Thumb':[(-.211,.150,1.043),(-1.20,0,0),(-.533,0,0)]}}
for view,poses in finger_fit.items():
 for finger,angles in poses.items():
  for i,e in enumerate(angles,1):edit(view+'_anim_finger_'+finger+str(i),31,e=e)
scene['revolver_grip_reference']='User photo + https://www.youtube.com/watch?v=radlGSkG1Nc ; reference viewed at 3:39, 3:54, 3:59, 4:04 and 4:26. Adapted folded thumbs and overlapping support-hand silhouette to the game mannequin.'
p=ROOT/'tools/blender/export_weapon_stances.py';exec(compile(p.read_text(),str(p),'exec'),{'__file__':str(p)})
scene.frame_set(31);bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/animations/weapon_stances_v1/weapon_stances.blend'),compress=True)
print('Refined existing Viper ready / ADS hand controls')
