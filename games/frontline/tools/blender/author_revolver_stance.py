"""Blender MCP: add Viper hold controls without rebuilding existing stances/reloads."""
from pathlib import Path
import bpy,json,math,struct
from mathutils import Matrix,Vector,Quaternion,Euler
from bpy_extras import anim_utils
ROOT=Path(__file__).resolve().parents[2]
scene=bpy.data.scenes['WeaponStances'];bpy.context.window.scene=scene
C=Matrix.Rotation(math.pi/2,4,'X');CI=C.inverted()
weapons=json.loads((ROOT/'content/weapons.json').read_text())
model=next(w['model'] for w in weapons if w['id']=='revolver')
registry=json.loads((ROOT/'content/models.json').read_text())
file=ROOT/'content'/next(m['file'] for m in registry if m['id']==model)
raw=file.read_bytes();doc=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
nodes={n.get('name'):n for n in doc['nodes']}

def rotation(e):return Euler(e,'XYZ').to_quaternion()
def gltf_q(q):return Quaternion((q[3],q[0],q[1],q[2]))
def keys(kind,values,control=None,view=None):
 name='revolver_'+kind
 ob=bpy.data.objects.get(name)
 if ob is None:ob=bpy.data.objects.new(name,None);scene.collection.objects.link(ob)
 ob.animation_data_clear();ob.rotation_mode='QUATERNION';ob.empty_display_type='ARROWS';ob.empty_display_size=.04 if control else .10
 ob['weapon']='revolver';ob['role']=kind
 if control:ob['gun_control']=control;ob['view']=view
 previous=None
 for frame,i in [(1,0),(31,1),(61,0),(91,2)]:
  p,q=values[i];m=C@Matrix.LocRotScale(Vector(p),q,Vector((1,1,1)))@CI
  ob.location,q,ob.scale=m.decompose()
  if previous is not None and q.dot(previous)<0:q.negate()
  ob.rotation_quaternion=q;previous=q.copy()
  ob.keyframe_insert('location',frame=frame);ob.keyframe_insert('rotation_quaternion',frame=frame)
 ob.animation_data.action.name='Hold_revolver_'+kind
 cb=anim_utils.action_get_channelbag_for_slot(ob.animation_data.action,ob.animation_data.action_slot)
 for fc in cb.fcurves:
  for k in fc.keyframe_points:k.interpolation='BEZIER';k.handle_left_type='AUTO_CLAMPED';k.handle_right_type='AUTO_CLAMPED'
 return ob

# Body-relative TP anchors; FP offsets are added to the existing hip/ADS origin.
# Keep exact iron-sight alignment in ADS and retain the model's physical size.
keys('tp',[(p,rotation(e))for p,e in [((.19,.035,-.22),(.35,-.08,-.05)),((.04,.19,-.37),(0,0,0)),((.18,-.10,-.19),(-.5,.1,-.12))]])
keys('fp',[(p,rotation(e))for p,e in [((.035,.12,.13),(.45,.08,-.08)),((0,0,.09),(0,0,0)),((-.02,-.01,.10),(-.2,.22,-.15))]])
keys('pole_r',[(p,Quaternion())for p in [(.11,-.40,.02),(.09,-.40,.02),(.10,-.40,.02)]])
keys('pole_l',[(p,Quaternion())for p in [(-.08,-.42,.03),(-.22,-.40,.03),(-.08,-.42,.03)]])
keys('shoulders',[(Vector((.8,1,0)),Quaternion())]*3)
for side in ['r','l']:
 keys('fp_arm_'+side,[(p,Quaternion())for p in [(0,.02,.16),(0,.08,.20),(0,.02,.12)]])

for view in ['fp','tp']:
 left_idle=(-.30,-.36,.08) if view=='fp' else (-.38,-.25,.13)
 left_aim=(-.032,-.097,.018) if view=='fp' else (-.045,-.109,.048)
 for side in ['l','r']:
  name='anim_hand_'+side;n=nodes[name]
  p=n.get('translation',[0,0,0]);q=gltf_q(n.get('rotation',[0,0,0,1]))
  values=[(p,q)]*3 if side=='r' else [(left_idle,rotation((.1,.2,.1))),(left_aim,rotation((0,.08,-.30))),(left_idle,rotation((.1,.2,.1)))]
  keys(view+'_'+name,values,name,view)
  for finger in ['Thumb','Index','Middle','Ring','Little']:
   for i in [1,2,3]:
    name='anim_finger_'+side+'_'+finger+str(i);n=nodes[name]
    q=gltf_q(n.get('extras',{}).get('idleRotation',n.get('rotation',[0,0,0,1])))
    idle=q if side=='r' else Quaternion().slerp(q,.55)
    keys(view+'_'+name,[((0,0,0),idle),((0,0,0),q),((0,0,0),idle)],name,view)

# Recoil uses the existing TP shot clock; FP keeps its existing vmKick.
ob=bpy.data.objects.get('revolver_recoil')
if ob is None:ob=bpy.data.objects.new('revolver_recoil',None);scene.collection.objects.link(ob)
ob.animation_data_clear();ob.rotation_mode='QUATERNION';ob['weapon']='revolver';ob['role']='recoil'
for frame,k in [(1,0),(2,1),(3,.55),(7,0)]:
 ob.matrix_basis=C@Matrix.LocRotScale(Vector((0,.003*k,.018*k)),rotation((.035*k,0,0)),Vector((1,1,1)))@CI
 ob.keyframe_insert('location',frame=frame);ob.keyframe_insert('rotation_quaternion',frame=frame)
ob.animation_data.action.name='HoldRecoil_revolver'
scene['revolver_reference']='User two-hand revolver photo for ADS; Cassidy screenshot for one-hand ready silhouette. Ready 1, aim 31, ready 61, sprint 91. Hand/finger controls are gun-local and blend into the existing 1.8s reload.'
scene['revolver_model']=model
p=ROOT/'tools/blender/export_weapon_stances.py';exec(compile(p.read_text(),str(p),'exec'),{'__file__':str(p)})
scene.frame_set(1);bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/animations/weapon_stances_v1/weapon_stances.blend'),compress=True)
print('Authored Viper one-hand ready / two-hand ADS controls for',model)
