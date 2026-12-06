"""Blender MCP: export the edited hold-control curves (not the character mesh)."""
from pathlib import Path
import bpy,json,math
from mathutils import Matrix
ROOT=Path(__file__).resolve().parents[2];scene=bpy.data.scenes['WeaponStances'];bpy.context.window.scene=scene
C=Matrix.Rotation(math.pi/2,4,'X');CI=C.inverted()
def sample(wid):
 out={}
 for kind in ['tp','fp','pole_r','pole_l','shoulders','fp_arm_r','fp_arm_l']:
  if wid+'_'+kind not in bpy.data.objects:continue
  m=CI@bpy.data.objects[wid+'_'+kind].matrix_basis@C;p=m.translation;q=m.to_quaternion()
  out[kind]={'p':list(p),'q':[q.x,q.y,q.z,q.w]}
 controls={}
 for ob in scene.objects:
  if ob.get('weapon')!=wid or not ob.get('gun_control'):continue
  m=CI@ob.matrix_basis@C;p=m.translation;q=m.to_quaternion()
  controls.setdefault(ob['view'],{})[ob['gun_control']]={'p':list(p),'q':[q.x,q.y,q.z,q.w]}
 if controls:out['controls']=controls
 return out
profiles={}
for wid in sorted({ob['weapon'] for ob in scene.objects if ob.get('role')=='tp'}):
 row={}
 for name,start in [('aim',1),('sprint',61)]:
  row[name]=[]
  for i in range(31):scene.frame_set(start+i);bpy.context.view_layer.update();row[name].append(sample(wid))
 row['fire']=[]
 for frame in range(1,8):
  scene.frame_set(frame);bpy.context.view_layer.update();m=CI@bpy.data.objects[wid+'_recoil'].matrix_basis@C;p=m.translation;q=m.to_quaternion()
  row['fire'].append({'p':list(p),'q':[q.x,q.y,q.z,q.w]})
 channels=[ob for ob in scene.objects if ob.get('weapon')==wid and ob.get('shot_channel')]
 if channels:
  duration=scene[wid+'_shot_duration'];frames=[]
  for i in range(round(duration*60)+1):
   scene.frame_set(121+i//2,subframe=(i%2)*.5);bpy.context.view_layer.update();sampled={}
   for ob in channels:
    m=CI@ob.matrix_basis@C;p=m.translation;q=m.to_quaternion()
    sampled[ob['shot_channel']]={'p':list(p),'q':[q.x,q.y,q.z,q.w]}
   frames.append(sampled)
  row['shot']={'duration':duration,'frames':frames}
  if wid+'_shot_lowering' in scene:row['shot']['lowering']=scene[wid+'_shot_lowering']
 profiles[wid]=row
out={'character':scene['character'],'characterSHA256':scene['character_sha256'],'neutralShoulders':json.loads(scene['neutral_shoulders']),'neutralTorso':json.loads(scene['neutral_torso']),'profiles':profiles}
p=ROOT/'content/animations/weapon_stances_v1.json';p.write_text(json.dumps(out,separators=(',',':'))+'\n');scene.frame_set(1)
print('Exported',p)
