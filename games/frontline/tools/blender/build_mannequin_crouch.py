"""Blender MCP: author crouch poses on the existing mannequin, without scaling it.
Run tools/export-crouch-basis.mjs first. Existing character/slide assets stay intact.
"""
from pathlib import Path
import bpy,json,math
from mathutils import Vector,Quaternion,Matrix
from bpy_extras import anim_utils
ROOT=Path(__file__).resolve().parents[2]
# Reuse the established character import, coordinate conversion and leg solver.
setup=(ROOT/'tools/blender/build_mannequin_slide.py').read_text().split('# Keys describe floor-relative')[0]
setup=setup.replace('slide_v1','crouch_v1').replace('Mannequin_Slide','Mannequin_Crouch').replace('Slide_','Crouch_')
exec(compile(setup,'crouch_rig_setup','exec'),globals())
basehip=idle['Hips'].translation.copy()
feet={s:idle[s+'Foot'].translation.copy() for s in ['Left','Right']}
hips=Vector((0,.43,-.105))
DURATION=.8

def authored(t,kind):
    amount=smooth(t/.24) if kind=='Enter' else 1
    hip=basehip.lerp(hips,amount)
    ankle={s:feet[s].lerp(Vector((.145 if s=='Left' else -.145,.127,.055 if s=='Left' else -.055)),amount) for s in feet}
    pitch={s:0 for s in feet}
    if kind.startswith('Walk'):
        axis={'WalkF':Vector((0,0,1)),'WalkB':Vector((0,0,-1)),'WalkL':Vector((1,0,0)),'WalkR':Vector((-1,0,0))}[kind]
        stride=.44 if kind[-1] in 'FB' else .20
        for side,off in [('Left',0),('Right',.5)]:
            phase=(t/DURATION+off)%1
            if phase<.6:travel=stride*(.5-phase/.6);lift=0
            else:
                swing=(phase-.6)/.4;travel=stride*(-.5+smooth(swing));lift=.045*math.sin(math.pi*swing)
            ankle[side]+=axis*travel;ankle[side].y+=lift
            pitch[side]=-.10*math.sin(math.pi*(phase-.6)/.4) if phase>=.6 else 0
        hip.y+=.008*math.sin(t/DURATION*math.pi*2)**2
    for bone in rig.pose.bones:bone.matrix_basis=idle_basis[bone.name]
    bpy.context.view_layer.update()
    place('Hips',Matrix.LocRotScale(hip,Quaternion((1,0,0),.1*amount),Vector((1,1,1))))
    for side in feet:
        leg(side,ankle[side],(.18 if side=='Left' else -.18,.55,.65),pitch[side],-.06 if side=='Left' else .06)

names=[]
for kind,duration in [('Enter',.24),('Idle',.8),('WalkF',DURATION),('WalkB',DURATION),('WalkL',DURATION),('WalkR',DURATION)]:
    name='TP_Crouch_'+kind;names.append(name)
    old=bpy.data.actions.get(name)
    if old:bpy.data.actions.remove(old)
    action=bpy.data.actions.new(name);action.use_fake_user=True;rig.animation_data_create();rig.animation_data.action=action
    frames=round(duration*60)
    for frame in range(frames+1):
        authored(min(duration,frame/frames*duration),kind)
        for bone in rig.pose.bones:
            bone.keyframe_insert('location',frame=frame+1)
            bone.keyframe_insert('rotation_quaternion',frame=frame+1)
    cb=anim_utils.action_get_channelbag_for_slot(action,rig.animation_data.action_slot)
    for fc in cb.fcurves:
        for key in fc.keyframe_points:key.interpolation='LINEAR'
    action['duration']=duration;action['note']='Bone lengths and scale preserved; Enter can be sampled backwards to stand up.'
scene['source_character']=basis['character'];scene['source_sha256']=basis['sha256']
scene['notes']='Editable crouch actions. Enter runs backwards for stand-up; Idle/WalkF/B/L/R are full-size bone poses. Export with export_mannequin_crouch.py through Blender MCP.'
rig.animation_data.action=bpy.data.actions['TP_Crouch_Idle'];scene.frame_start=1;scene.frame_end=49;scene.frame_set(1)
# This process is a fresh private Blender session; keep only its new source scene.
for other in list(bpy.data.scenes):
    if other!=scene:
        for ob in list(other.objects):bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.scenes.remove(other)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'mannequin_crouch.blend'),compress=True)
exporter=ROOT/'tools/blender/export_mannequin_crouch.py'
exec(compile(exporter.read_text(),str(exporter),'exec'),{'__file__':str(exporter)})
print('Saved editable crouch actions:',OUT/'mannequin_crouch.blend')
