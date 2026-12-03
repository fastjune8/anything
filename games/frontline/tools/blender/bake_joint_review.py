"""Bake runtime diagnostic samples into the Blender support-rig review file.
Run after build_joint_supports.py, with POSE_FILE pointing to export-reload-review.mjs output.
"""
from pathlib import Path
import bpy,json
from mathutils import Matrix,Vector
from bpy_extras import anim_utils
ROOT=Path(__file__).resolve().parents[2]
OUT=Path(globals().get('REVIEW_OUT',ROOT/'art/animations/reloads_v3'))
PREFIX=globals().get('ACTION_PREFIX','RuntimeReload_')
payload=json.loads(Path(globals().get('POSE_FILE','/tmp/frontline-reload-poses.json')).read_text())
scene=bpy.data.scenes['JointSupport_tp'];bpy.context.window.scene=scene
rig=bpy.data.objects['tp_game_rig'];mesh=bpy.data.objects['tp_Skin_0_0'];C=Matrix.Rotation(__import__('math').pi/2,4,'X')
rig.animation_data_create();results={};first=None
for action in list(bpy.data.actions):
    if action.name.startswith(PREFIX):bpy.data.actions.remove(action)
for clip in payload['clips']:
    action=bpy.data.actions.new(PREFIX+clip['id']);action.use_fake_user=True;rig.animation_data.action=action;prior={}
    if first is None:first=action
    for sample in clip['samples']:
        poses={n:C@Matrix([m[i:i+4] for i in range(0,16,4)]).transposed() for n,m in sample['bones'].items()}
        for name,target in poses.items():
            bone=rig.pose.bones.get(name)
            if not bone:continue
            basis=bone.bone.matrix_local.inverted()
            if bone.parent:basis=basis@bone.parent.bone.matrix_local@poses[bone.parent.name].inverted()
            basis=basis@target;location,q,scale=basis.decompose()
            if name in prior and q.dot(prior[name])<0:q.negate()
            prior[name]=q.copy();bone.location=location;bone.rotation_quaternion=q;bone.scale=scale
            for prop in ['location','rotation_quaternion','scale']:bone.keyframe_insert(prop,frame=sample['frame'],group=name)
    cb=anim_utils.action_get_channelbag_for_slot(action,rig.animation_data.action_slot)
    for fc in cb.fcurves:
        for key in fc.keyframe_points:key.interpolation='LINEAR'
    error=0
    for sample in [clip['samples'][0],clip['samples'][len(clip['samples'])//2],clip['samples'][-1]]:
        f=sample['frame'];scene.frame_set(int(f),subframe=f%1);bpy.context.view_layer.update();ev=mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
        for row in sample['skin']:error=max(error,(ev.matrix_world@ev.data.vertices[row['i']].co-C@Vector(row['p'])).length)
    assert error<.001,(clip['id'],error)
    results[clip['id']]={'samples':len(clip['samples']),'maxSkinDifferenceMetres':error}
rig.animation_data.action=first;scene.frame_start=1;scene.frame_end=58;scene.frame_set(26)
scene['note']='RuntimeReload_* are 15Hz diagnostic pose bakes. Runtime uses original clips + continuous constrained IK.'
if globals().get('REVIEW_SAVE',True):
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/globals().get('REVIEW_BLEND','joint_support_rig.blend')),compress=True)
(OUT/'blender_pose_validation.json').write_text(json.dumps(results,indent=2)+'\n')
print(json.dumps(results,indent=2))
