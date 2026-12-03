"""Run through Blender MCP after tools/export-slide-basis.mjs.

Author a low, asymmetric feet-first slide on the official mannequin. This
creates editable pose-bone actions, without changing mesh or existing clips.
"""
from pathlib import Path
import bpy, json, math
from mathutils import Matrix, Vector, Quaternion
from bpy_extras import anim_utils

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'art/animations/slide_v1';OUT.mkdir(parents=True,exist_ok=True)
basis=json.loads((OUT/'basis.json').read_text())
helper=ROOT/'tools/blender/build_joint_supports.py';scope={'__file__':str(helper)}
exec(compile(helper.read_text().split('report={}')[0],str(helper),'exec'),scope)
read_glb,read_acc,matrix=[scope[k] for k in ['read_glb','read_acc','matrix']]
C=Matrix.Rotation(math.pi/2,4,'X');CI=C.inverted()
rest={n:matrix(v['world']) for n,v in basis['rest'].items()}
idle={n:matrix(v['world']) for n,v in basis['idle'].items()}
idle_basis={}
for n,row in basis['rest'].items():
    parent=row['parent']
    idle_basis[n]=rest[n].inverted()@rest[parent]@idle[parent].inverted()@idle[n] if parent in rest else rest[n].inverted()@idle[n]
old=bpy.data.scenes.get('Mannequin_Slide')
if old:
    for ob in list(old.objects):bpy.data.objects.remove(ob,do_unlink=True)
    bpy.data.scenes.remove(old)
scene=bpy.data.scenes.new('Mannequin_Slide');bpy.context.window.scene=scene
scene.render.fps=60;scene.frame_start=1;scene.frame_end=37
arm=bpy.data.armatures.new('Slide_armature');rig=bpy.data.objects.new('Slide_mannequin',arm);scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig;rig.select_set(True);rig.show_in_front=True
bpy.ops.object.mode_set(mode='EDIT')
for name,row in basis['rest'].items():
    bone=arm.edit_bones.new(name);bone.length=.055;bone.matrix=C@rest[name]
    if row['parent'] in arm.edit_bones:bone.parent=arm.edit_bones[row['parent']]
bpy.ops.object.mode_set(mode='OBJECT')
for bone in rig.pose.bones:bone.rotation_mode='QUATERNION'
doc,data=read_glb(ROOT/'content/characters'/f"{basis['character']}.glb")
for mi,mesh in enumerate(doc['meshes']):
    for pi,p in enumerate(mesh['primitives']):
        a=p['attributes']
        if 'JOINTS_0' not in a:continue
        positions=read_acc(doc,data,a['POSITION']);js=read_acc(doc,data,a['JOINTS_0']);ws=read_acc(doc,data,a['WEIGHTS_0']);ids=[v[0] for v in read_acc(doc,data,p['indices'])]
        geo=bpy.data.meshes.new('Slide_skin');geo.from_pydata([C@Vector(v) for v in positions],[],[ids[i:i+3] for i in range(0,len(ids),3)]);geo.update()
        ob=bpy.data.objects.new(f'Slide_skin_{mi}_{pi}',geo);scene.collection.objects.link(ob);ob.parent=rig
        for poly in geo.polygons:poly.use_smooth=True
        groups=[ob.vertex_groups.new(name=doc['nodes'][n]['name']) for n in doc['skins'][0]['joints']]
        for i,(j,w) in enumerate(zip(js,ws)):
            for b,weight in zip(j,w):
                if weight>1e-7:groups[b].add([i],weight,'REPLACE')
        mod=ob.modifiers.new('Game linear skinning','ARMATURE');mod.object=rig;mod.use_deform_preserve_volume=False

def smooth(t):return t*t*(3-2*t)
def mix(a,b,t):return [x+(y-x)*t for x,y in zip(a,b)]
def world(name):return CI@rig.pose.bones[name].matrix
def place(name,m):
    rig.pose.bones[name].matrix=C@m
    bpy.context.view_layer.update()

def leg(side,target,pole,foot_pitch,foot_yaw):
    names=[side+n for n in ['UpperLeg','LowerLeg','Foot']]
    a=world(names[0]).translation
    length1=(rest[names[1]].translation-rest[names[0]].translation).length
    length2=(rest[names[2]].translation-rest[names[1]].translation).length
    end=Vector(target);delta=end-a;distance=min(delta.length,length1+length2-.003);axis=delta.normalized();end=a+axis*distance
    hint=Vector(pole)-a;normal=(hint-axis*hint.dot(axis)).normalized()
    along=(length1*length1-length2*length2+distance*distance)/(2*distance)
    knee=a+axis*along+normal*math.sqrt(max(0,length1*length1-along*along))
    for name,child,head,tail in [(names[0],names[1],a,knee),(names[1],names[2],knee,end)]:
        source=rest[child].translation-rest[name].translation
        q=source.rotation_difference(tail-head)@rest[name].to_quaternion()
        place(name,Matrix.LocRotScale(head,q,Vector((1,1,1))))
    q=Quaternion((0,1,0),foot_yaw)@Quaternion((1,0,0),foot_pitch)@rest[names[2]].to_quaternion()
    place(names[2],Matrix.LocRotScale(end,q,Vector((1,1,1))))

# Keys describe floor-relative pelvis/ankles, not a root scale or rigid lean.
standing={'hip':[0,.80,-.01], 'left':[.105,.123,.08], 'right':[-.11,.123,-.08], 'tilt':0, 'roll':0, 'lp':0, 'rp':0}
settle={'hip':[-.025,.305,-.08], 'left':[.13,.145,.58], 'right':[-.20,.135,-.22], 'tilt':-.10, 'roll':-.07, 'lp':-.30, 'rp':.12}
drive={'hip':[-.015,.52,-.025], 'left':[.13,.135,.30], 'right':[-.16,.125,-.15], 'tilt':.07, 'roll':-.04, 'lp':-.12, 'rp':.04}
recover={'hip':[0,.69,-.01], 'left':[.12,.123,.15], 'right':[-.12,.123,-.10], 'tilt':.06, 'roll':0, 'lp':0, 'rp':0}
def blend(a,b,t):return {k:mix(a[k],b[k],t) if isinstance(a[k],list) else a[k]+(b[k]-a[k])*t for k in a}
specs={
    'TP_Slide_Enter':[(0,standing),(.07,drive),(.18,settle)],
    'TP_Slide_Loop':[(0,settle),(.30,{**settle,'hip':[-.023,.311,-.077]}),(.60,settle)],
    'TP_Slide_Exit':[(0,settle),(.10,drive),(.20,recover),(.28,standing)],
}
for name,keys in specs.items():
    old=bpy.data.actions.get(name)
    if old:bpy.data.actions.remove(old)
    action=bpy.data.actions.new(name);action.use_fake_user=True;rig.animation_data_create();rig.animation_data.action=action
    for frame in range(round(keys[-1][0]*60)+1):
        t=frame/60
        a,b=next(((a,b) for a,b in zip(keys,keys[1:]) if t<=b[0]+1e-8),(keys[-2],keys[-1]))
        pose=blend(a[1],b[1],smooth(min(1,max(0,(t-a[0])/(b[0]-a[0])))))
        # Assign local pose bases directly: world-matrix setters before a depsgraph
        # update otherwise compensate for stale parent poses and pin hips in space.
        for bone in rig.pose.bones:bone.matrix_basis=idle_basis[bone.name]
        bpy.context.view_layer.update()
        hq=Quaternion((0,0,1),pose['roll'])@Quaternion((1,0,0),pose['tilt'])
        place('Hips',Matrix.LocRotScale(Vector(pose['hip']),hq,Vector((1,1,1))))
        # Front knee rises gently, rear knee folds toward the floor ahead of hip.
        leg('Left',pose['left'],(.12,.8,.6),pose['lp'],-.07)
        leg('Right',pose['right'],(-.60,.05,.50),pose['rp'],-.32)
        for bone in rig.pose.bones:
            bone.keyframe_insert('location',frame=frame+1)
            bone.keyframe_insert('rotation_quaternion',frame=frame+1)
    cb=anim_utils.action_get_channelbag_for_slot(action,rig.animation_data.action_slot)
    for fc in cb.fcurves:
        for key in fc.keyframe_points:key.interpolation='LINEAR'
    action['duration']=keys[-1][0];action['note']='Editable pose-bone keys; game blends lower body separately from weapon upper body.'
rig.animation_data.action=bpy.data.actions['TP_Slide_Loop'];scene.frame_set(1)
scene['source_character']=basis['character'];scene['source_sha256']=basis['sha256']
scene['reference']='Apex Legends third-person slides: low pelvis, asymmetric folded legs and a stable upper body. Original keys authored for this mannequin; no animation assets copied.'
scene['notes']='Choose TP_Slide_Enter/Loop/Exit in Action Editor. Run export_mannequin_slide.py through Blender MCP to export edits.'
bpy.data.libraries.write(str(OUT/'mannequin_slide.blend'),{scene,*[bpy.data.actions[n] for n in specs]},fake_user=True,compress=True)
exporter=ROOT/'tools/blender/export_mannequin_slide.py'
exec(compile(exporter.read_text(),str(exporter),'exec'),{'__file__':str(exporter)})
print('Saved editable slide actions:',OUT/'mannequin_slide.blend')
