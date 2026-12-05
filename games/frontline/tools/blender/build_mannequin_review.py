"""Blender MCP: build review rigs from the actual game mannequin GLBs, then
bake all seven runtime reloads and their weapons into separate review scenes.
Set POSE_FILE to output from tools/export-reload-review.mjs.
Only generated review scenes are included in the resulting .blend.
"""
from pathlib import Path
import bpy, json, math, re
from mathutils import Matrix, Vector
from bpy_extras import anim_utils
ROOT=Path(__file__).resolve().parents[2]
OUT=Path(globals().get('REVIEW_OUT',ROOT/'art/animations/reloads_v7'));OUT.mkdir(parents=True,exist_ok=True)
PREFIX=globals().get('ACTION_PREFIX','RuntimeMannequin_')
BLEND=globals().get('REVIEW_BLEND','mannequin_reloads.blend')
NOTE=globals().get('REVIEW_NOTE','15Hz runtime diagnostic bake. Editable gun controls are in MannequinRevolver; runtime uses continuous IK.')
POSE_FILE=globals().get('POSE_FILE','/tmp/frontline-reload-poses.json')
payload=json.loads(Path(POSE_FILE).read_text())
helper=ROOT/'tools/blender/build_joint_supports.py';scope={'__file__':str(helper)}
exec(compile(helper.read_text().split('report={}')[0],str(helper),'exec'),scope)
read_glb,read_acc,matrix=[scope[k] for k in ['read_glb','read_acc','matrix']]
C=Matrix.Rotation(math.pi/2,4,'X');scenes=[]
def new_scene(name):
    old=bpy.data.scenes.get(name)
    if old:
        for ob in list(old.objects):bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.scenes.remove(old)
    scene=bpy.data.scenes.new(name);scene.render.fps=30;bpy.context.window.scene=scene
    scenes.append(scene);return scene
for view in ['tp','fp']:
    ident=payload['characters'][view]
    assert ident.startswith('mannequin_'),ident
    doc,data=read_glb(ROOT/'content/characters'/f'{ident}.glb')
    assert doc['extras']['supportJointCount']==26
    skin=doc['skins'][0];ibm=read_acc(doc,data,skin['inverseBindMatrices'])
    scene=new_scene('JointSupport_'+view);scene['character']=ident
    arm=bpy.data.armatures.new(view+'_mannequin_armature');rig=bpy.data.objects.new(view+'_game_rig',arm);scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active=rig;rig.select_set(True);rig.show_in_front=True;bpy.ops.object.mode_set(mode='EDIT')
    bones={}
    for i,n in enumerate(skin['joints']):
        bone=arm.edit_bones.new(doc['nodes'][n]['name']);bone.length=.025 if 'Support' in bone.name else .055;bone.matrix=C@matrix(ibm[i]).inverted();bones[n]=bone
    for n,b in bones.items():
        parent=next((i for i,v in enumerate(doc['nodes']) if n in v.get('children',[])),None)
        if parent in bones:b.parent=bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    supports=arm.collections.new('Volume supports')
    for b in arm.bones:
        if b.name.endswith('Support'):supports.assign(b);b.color.palette='THEME03'
    for b in rig.pose.bones:b.rotation_mode='QUATERNION'
    for mi,m in enumerate(doc['meshes']):
        for pi,p in enumerate(m['primitives']):
            a=p['attributes']
            if 'JOINTS_0' not in a:continue
            positions=read_acc(doc,data,a['POSITION']);js=read_acc(doc,data,a['JOINTS_0']);ws=read_acc(doc,data,a['WEIGHTS_0'])
            ids=[v[0] for v in read_acc(doc,data,p['indices'])]
            geo=bpy.data.meshes.new(view+'_mannequin_skin');geo.from_pydata([C@Vector(v) for v in positions],[],[ids[i:i+3] for i in range(0,len(ids),3)]);geo.update()
            mesh=bpy.data.objects.new(f'{view}_Skin_{mi}_{pi}',geo);scene.collection.objects.link(mesh);mesh.parent=rig
            for poly in geo.polygons:poly.use_smooth=True
            groups=[mesh.vertex_groups.new(name=doc['nodes'][n]['name']) for n in skin['joints']]
            for i,(j,w) in enumerate(zip(js,ws)):
                for b,weight in zip(j,w):
                    if weight>1e-7:groups[b].add([i],weight,'REPLACE')
            mod=mesh.modifiers.new('Game linear skinning','ARMATURE');mod.object=rig;mod.use_deform_preserve_volume=False
    scene['note']='Official mannequin v2; game helper rotations are included in RuntimeMannequin_* actions.'
baker=ROOT/'tools/blender/bake_joint_review.py'
exec(compile(baker.read_text(),str(baker),'exec'),{'__file__':str(baker),'POSE_FILE':POSE_FILE,'REVIEW_OUT':str(OUT),'REVIEW_SAVE':False,'ACTION_PREFIX':PREFIX})
template=bpy.data.scenes['JointSupport_tp'];template_rig=bpy.data.objects['tp_game_rig'];validation={}
for clip in payload['clips']:
    scene=new_scene('Mannequin_'+clip['id']);scene['character']=payload['characters']['tp']
    rig=template_rig.copy();rig.data=template_rig.data.copy();rig.name=clip['id']+'_mannequin';scene.collection.objects.link(rig)
    rig.animation_data_create();rig.animation_data.action=bpy.data.actions[PREFIX+clip['id']]
    for ob in template.objects:
        if ob.type!='MESH':continue
        copy=ob.copy();copy.name=clip['id']+'_body';copy.parent=rig;scene.collection.objects.link(copy)
        for mod in copy.modifiers:
            if mod.type=='ARMATURE':mod.object=rig
    for gun in clip['guns']:
        before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(ROOT/'content'/gun['file']))
        imported=set(bpy.data.objects)-before;lookup={re.sub(r'\.\d{3}$','',ob.name):ob for ob in imported}
        for name,ob in lookup.items():
            ob.name=clip['id']+'_'+gun['key']+'_'+name;ob.animation_data_clear();ob.rotation_mode='QUATERNION'
        for sample in clip['samples']:
            nodes=sample['guns'][gun['key']];targets={name:C@matrix(row['matrix']) for name,row in nodes.items()}
            for name,ob in lookup.items():
                if name not in targets:continue
                parent_name=next((k for k,v in lookup.items() if v==ob.parent),None)
                parent=targets.get(parent_name,ob.parent.matrix_world if ob.parent else Matrix.Identity(4))
                local=parent.inverted()@targets[name]
                ob.location,q,ob.scale=local.decompose()
                if ob.rotation_quaternion.dot(q)<0:q.negate()
                ob.rotation_quaternion=q
                for prop in ['location','rotation_quaternion','scale']:ob.keyframe_insert(prop,frame=sample['frame'])
                ob.hide_render=ob.hide_viewport=not nodes[name]['visible']
                ob.keyframe_insert('hide_render',frame=sample['frame']);ob.keyframe_insert('hide_viewport',frame=sample['frame'])
        for ob in imported:
            if not ob.animation_data or not ob.animation_data.action:continue
            cb=anim_utils.action_get_channelbag_for_slot(ob.animation_data.action,ob.animation_data.action_slot)
            for fc in cb.fcurves:
                for key in fc.keyframe_points:key.interpolation='CONSTANT' if fc.data_path.startswith('hide_') else 'LINEAR'
    scene.frame_end=round(clip['duration']*30)+1;scene.frame_set(1)
    scene['note']=NOTE
    count=0;error=0;skin_error=0
    body=next(ob for ob in scene.objects if any(mod.type=='ARMATURE' for mod in ob.modifiers))
    for sample in clip['samples']:
        frame=sample['frame'];scene.frame_set(int(frame),subframe=frame%1);bpy.context.view_layer.update()
        evaluated=body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        for row in sample['skin']:
            skin_error=max(skin_error,(evaluated.matrix_world@evaluated.data.vertices[row['i']].co-C@Vector(row['p'])).length)
        for gun in clip['guns']:
            for name,row in sample['guns'][gun['key']].items():
                if not row['visible'] or name not in ['part_mag','part_crane','part_speedloader','receiver','body','frame','anim_hand_l','anim_hand_r','handle','blade','guard']:continue
                ob=scene.objects.get(clip['id']+'_'+gun['key']+'_'+name)
                if ob is None:continue
                target=C@matrix(row['matrix'])
                error=max(error,max(abs(ob.matrix_world[i][j]-target[i][j]) for i in range(4) for j in range(4)));count+=1
    assert count>=6 and error<1e-4 and skin_error<.001,(clip['id'],count,error,skin_error)
    validation[clip['id']]={'weaponSamples':count,'maxMatrixError':error,'maxSceneSkinDifferenceMetres':skin_error}
    scene.frame_set(1)
if bpy.data.scenes.get('MannequinRevolver'):scenes.append(bpy.data.scenes['MannequinRevolver'])
scenes.extend(bpy.data.scenes[n] for n in globals().get('INCLUDE_SCENES',[]))
bpy.context.window.scene=bpy.data.scenes.get('Mannequin_revolver') or bpy.data.scenes['Mannequin_'+payload['clips'][0]['id']]
bpy.data.libraries.write(str(OUT/BLEND),set(scenes),fake_user=True,compress=True)
(OUT/'blender_weapon_validation.json').write_text(json.dumps(validation,indent=2)+'\n')
print('Saved official mannequin review:',OUT/BLEND)
