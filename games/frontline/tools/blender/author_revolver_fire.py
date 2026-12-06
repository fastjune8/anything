"""Blender MCP: add a Viper firing gesture to the existing, approved holds.
Never rebuild the mannequin, revolver model, reloads, or ready/ADS controls.
"""
from pathlib import Path
import bpy,math
from mathutils import Matrix,Vector,Quaternion,Euler
from bpy_extras import anim_utils
ROOT=Path(__file__).resolve().parents[2]
scene=bpy.data.scenes['WeaponStances'];bpy.context.window.scene=scene;scene.frame_set(1)
C=Matrix.Rotation(math.pi/2,4,'X');CI=C.inverted()
# Read the editable ready key directly. Switching from a diagnostic scene can
# leave inactive-scene matrix_basis cached until the next event-loop update.
def ready_rotation(view):
 ob=bpy.data.objects['revolver_'+view];ad=ob.animation_data
 cb=anim_utils.action_get_channelbag_for_slot(ad.action,ad.action_slot)
 curves={fc.array_index:fc for fc in cb.fcurves if fc.data_path=='rotation_quaternion'}
 assert len(curves)==4
 q=Quaternion([curves[i].evaluate(1) for i in range(4)]).normalized()
 return (CI@q.to_matrix().to_4x4()@C).to_quaternion()
base={view:ready_rotation(view) for view in ['fp','tp']}
grip=Vector((0,-.078,.04))*.9 # unchanged v9 right-hand control, runtime weapon scale
times=[0,.05,.1,.18,.23,.30,.38,.46,.5]
fp_angles=[None,(.225,.04,-.04),(0,0,0),(.96,-.025,-.14),(.88,-.02,-.12),(.66,.025,-.10),(.48,.065,-.085),None,None]
tp_angles=[None,(.175,-.04,-.025),(0,0,0),(.65,-.10,-.07),(.60,-.10,-.07),(.47,-.09,-.06),(.37,-.08,-.05),None,None]
fp_pull=[(0,0,0),(0,-.007,-.006),(0,-.015,-.012),(-.009,.014,.026),(-.006,.018,.032),(-.002,.010,.018),(0,.003,.004),(0,0,0),(0,0,0)]
tp_pull=[(0,0,0),(0,-.004,-.003),(0,-.008,-.006),(.003,.015,.027),(.003,.014,.023),(0,.007,.012),(0,.002,.003),(0,0,0),(0,0,0)]
ads_times=[0,.025,.085,.14,.23,.35,.46,.5]
ads_angles=[(0,0,0),(.025,0,0),(.19,.012,-.02),(.15,.01,-.015),(.07,.005,-.005),(.015,0,0),(0,0,0),(0,0,0)]
ads_pull=[(0,0,0),(0,.002,.009),(0,.006,.021),(0,.005,.018),(0,.002,.009),(0,0,.002),(0,0,0),(0,0,0)]

def action(role,rows,keytimes=times):
 name='revolver_shot_'+role;ob=bpy.data.objects.get(name)
 if ob is None:ob=bpy.data.objects.new(name,None);scene.collection.objects.link(ob)
 ob.animation_data_clear();ob.rotation_mode='QUATERNION';ob.empty_display_type='ARROWS';ob.empty_display_size=.07
 ob['weapon']='revolver';ob['role']='shot_'+role;ob['shot_channel']=role
 previous=None
 for t,(p,q) in zip(keytimes,rows):
  ob.location,q,ob.scale=(C@Matrix.LocRotScale(Vector(p),q,Vector((1,1,1)))@CI).decompose()
  if previous is not None and q.dot(previous)<0:q.negate()
  ob.rotation_quaternion=q;previous=q.copy()
  for prop in ['location','rotation_quaternion']:ob.keyframe_insert(prop,frame=121+t*30)
 ob.animation_data.action.name='Fire_revolver_'+role
 cb=anim_utils.action_get_channelbag_for_slot(ob.animation_data.action,ob.animation_data.action_slot)
 for fc in cb.fcurves:
  for key in fc.keyframe_points:key.interpolation='BEZIER';key.handle_left_type=key.handle_right_type='AUTO_CLAMPED'
  if keytimes is times:
   first=fc.keyframe_points[0];first.handle_right_type='FREE';first.handle_right.y=first.co.y

for view,angles,pulls in [('fp',fp_angles,fp_pull),('tp',tp_angles,tp_pull)]:
 for ads in [False,True]:
  qs=[Euler(e,'XYZ').to_quaternion() if e else base[view] for e in (ads_angles if ads else angles)]
  rest=Quaternion() if ads else base[view]
  rows=[]
  for q,pull in zip(qs,ads_pull if ads else pulls):
   delta=rest.inverted()@q
   rows.append((grip-delta@grip+Vector(pull),delta))
  action(view+('_ads' if ads else ''),rows,ads_times if ads else times)

# Small shoulder translations let the forearm accompany the large visual kick;
# wrist bend/twist limits and all bone lengths remain unchanged.
action('fp_arm',[(p,Quaternion())for p in [(0,0,0),(0,.015,.02),(0,.03,.04),(0,-.015,-.10),(0,-.01,-.085),(0,-.005,-.04),(0,0,-.008),(0,0,0),(0,0,0)]])
action('fp_ads_arm',[(p,Quaternion())for p in [(0,0,0),(0,0,0),(0,-.005,-.025),(0,-.004,-.018),(0,-.002,-.008),(0,0,0),(0,0,0),(0,0,0)]],ads_times)
scene['revolver_shot_duration']=.5
scene['revolver_shot_lowering']=.1
scene['revolver_shot_reference']='Blizzard Cassidy Peacekeeper reference, adapted to approved raised idle. Start at ready on frame 121, ease down over 100ms, discharge at 100ms, kick at 180ms, recover by 460ms. ADS retains its shorter kick. Server and prediction emit the actual shot at the lowered key; ADS fires immediately and starts its recoil channel at zero.'
scene['revolver_shot_reference_url']='https://overwatch.blizzard.com/en-us/heroes/cassidy/'
scene.frame_end=max(scene.frame_end,136)
p=ROOT/'tools/blender/export_weapon_stances.py';exec(compile(p.read_text(),str(p),'exec'),{'__file__':str(p)})
scene.frame_set(121);bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/animations/weapon_stances_v1/weapon_stances.blend'),compress=True)
print('Authored Viper firing gesture without changing the approved ready/ADS controls.')
