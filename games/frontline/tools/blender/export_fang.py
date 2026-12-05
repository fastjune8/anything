"""Blender MCP: export edited Fang control curves, retaining source keys and character meshes."""
from pathlib import Path
import bpy,json,math,hashlib
from mathutils import Matrix
ROOT=Path(__file__).resolve().parents[2];scene=bpy.data.scenes['FangControls'];bpy.context.window.scene=scene
assert abs(scene['duration']-.3125)<1e-8,'Keep the existing gameplay-owned visual swing duration (0.3125 seconds).'
C=Matrix.Rotation(math.pi/2,4,'X');CI=C.inverted()
def sample(name):
 m=CI@bpy.data.objects['fang_'+name].matrix_basis@C;p=m.translation;q=m.to_quaternion()
 return {'p':list(p),'q':[q.x,q.y,q.z,q.w]}
out={'duration':scene['duration'],'poses':{},'characters':{},'fingers':{},'fpFingers':{}}
for view,ident in [('tp','mannequin_thirdperson_v_2'),('fp','mannequin_viewmodel_v_2')]:
 out['characters'][view]={'id':ident,'sha256':hashlib.sha256((ROOT/'content/characters'/f'{ident}.glb').read_bytes()).hexdigest()}
 out['poses'][view]={}
 for name,start in [('horizontal',1),('sprint',61),('rising',121)]:
  rows=[]
  for i in range(31):scene.frame_set(start+i);bpy.context.view_layer.update();rows.append(sample(view))
  out['poses'][view][name]=rows
scene.frame_set(1);bpy.context.view_layer.update()
for n in ['grip','fpGrip','pole_r','pole_l']:out[n]=sample(n)
for n in ['left','torso','pole_r']:
 key='elbow' if n=='pole_r' else n
 out[key]={}
 for name,start in [('horizontal',1),('rising',121)]:
  out[key][name]=[]
  for frame in range(start,start+31):scene.frame_set(frame);bpy.context.view_layer.update();out[key][name].append(sample(n))
scene.frame_set(1);bpy.context.view_layer.update()
for f in ['Thumb','Index','Middle','Ring','Little']:
 for i in range(1,4):
  out['fingers']['Right'+f+str(i)]=sample('Right'+f+str(i))['q']
  out['fpFingers']['Right'+f+str(i)]=sample('fp_Right'+f+str(i))['q']
out['model']='knife_fang_v_3';out['modelSHA256']=hashlib.sha256((ROOT/'content/guns/knife_fang_v_3.glb').read_bytes()).hexdigest()
(ROOT/'content/animations/fang_v1.json').write_text(json.dumps(out,separators=(',',':'))+'\n')
print('Exported Fang controls; duration',out['duration'])
