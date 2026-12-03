"""Blender MCP: export edited slide pose actions into Three.js animation clips."""
from pathlib import Path
import bpy,json,math
from mathutils import Matrix
ROOT=Path(__file__).resolve().parents[2]
scene=bpy.data.scenes['Mannequin_Slide'];bpy.context.window.scene=scene
rig=next(o for o in scene.objects if o.type=='ARMATURE')
CI=Matrix.Rotation(-math.pi/2,4,'X')
clips=[];samples=[]
body=next(o for o in scene.objects if o.type=='MESH')
skin_ids=[v.index for v in body.data.vertices if v.co.z<.88][::65]
lower=['Hips','LeftUpperLeg','LeftLowerLeg','LeftFoot','LeftToe','RightUpperLeg','RightLowerLeg','RightFoot','RightToe']
for name in ['TP_Slide_Enter','TP_Slide_Loop','TP_Slide_Exit']:
    action=bpy.data.actions[name];rig.animation_data.action=action
    duration=action['duration'];frames=round(duration*60);times=[min(i/60,duration) for i in range(frames+1)];times[-1]=duration
    names=[b.name for b in rig.pose.bones if b.name!='Root' and not b.name.endswith('Support')]
    rotations={n:[] for n in names};positions=[];previous={}
    for i,t in enumerate(times):
        scene.frame_set(i+1);bpy.context.view_layer.update()
        for n in names:
            bone=rig.pose.bones[n];world=CI@bone.matrix
            local=(CI@bone.parent.matrix).inverted()@world if bone.parent else world
            q=local.to_quaternion().normalized()
            if n in previous and q.dot(previous[n])<0:q.negate()
            previous[n]=q.copy();rotations[n].extend([q.x,q.y,q.z,q.w])
            if n=='Hips':positions.extend(list(local.translation))
        if i in (0,frames//2,frames):
            evaluated=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
            samples.append({'clip':name,'time':t,'bones':{n:list((CI@rig.pose.bones[n].matrix).translation) for n in lower},'skin':[{'i':v,'p':list(CI@evaluated.matrix_world@evaluated.data.vertices[v].co)} for v in skin_ids]})
    tracks=[{'name':n+'.quaternion','type':'quaternion','times':times,'values':values} for n,values in rotations.items()]
    tracks.append({'name':'Hips.position','type':'vector','times':times,'values':positions})
    clips.append({'name':name,'duration':duration,'tracks':tracks})
out=ROOT/'content/animations/mannequin_slide_v1.json';out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps({'character':scene['source_character'],'sourceSHA256':scene['source_sha256'],'fps':60,'clips':clips},separators=(',',':'))+'\n')
(ROOT/'art/animations/slide_v1/blender_samples.json').write_text(json.dumps({'character':scene['source_character'],'samples':samples},indent=2)+'\n')
rig.animation_data.action=bpy.data.actions['TP_Slide_Loop'];scene.frame_set(1)
print('Exported:',out)
