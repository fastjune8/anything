"""Blender MCP: revise only Fang path keys; preserve the existing grips, fingers, rig and knife mesh."""
from pathlib import Path
import bpy,math
from mathutils import Matrix,Vector,Euler
from bpy_extras import anim_utils
ROOT=Path(__file__).resolve().parents[2]
READY={'tp':((.245,-.18,-.23),(-1.25,-.18,-.12)), 'fp':((.015,.13,-.10),(-1.05,-.45,-.52))}
SPRINT={'tp':((.24,-.27,-.12),(-1.40,-.12,-.16)), 'fp':((.025,.105,-.10),(-1.05,-.40,-.45))}
# User video: horizontal pass at 1.90–2.13 / 3.80–4.00 seconds;
# rising return is a second attack (confirmed by the user), 2.67–2.77 / 4.43–4.60.
# Retimed to the existing .3125s visual swing. No camera shake is imported.
HORIZONTAL={
 'tp':[(6,(.45,-.07,-.18),(-1.40,0,math.pi/2)),(9,(.51,-.08,-.28),(-1.40,0,math.pi/2)),(13,(.06,-.11,-.43),(-math.pi/2,0,math.pi/2)),(18,(-.34,-.15,-.27),(-1.76,0,math.pi/2)),(21,(-.34,-.16,-.25),(-1.76,0,math.pi/2))],
 'fp':[(6,(-.04,.11,-.10),(-1.40,0,math.pi/2)),(9,(-.04,.11,-.14),(-1.40,0,math.pi/2)),(13,(-.22,.095,-.19),(-math.pi/2,0,math.pi/2)),(18,(-.49,.08,-.19),(-1.76,0,math.pi/2)),(21,(-.49,.08,-.19),(-1.76,0,math.pi/2))]}
RISING={
 'tp':[(6,(-.22,-.29,-.23),(-1.28,.20,-.90)),(9,(-.24,-.28,-.30),(-1.30,.20,-.95)),(13,(-.05,-.07,-.44),(-1.20,.12,-.65)),(18,(.29,.27,-.29),(-.75,-.18,-.40)),(21,(.30,.28,-.24),(-.70,-.25,-.32))],
 'fp':[(6,(-.41,-.08,-.18),(-1.25,.25,-.95)),(9,(-.41,-.085,-.22),(-1.28,.25,-.95)),(15,(-.12,.18,-.18),(-1.10,.10,-.65)),(18,(.13,.29,-.08),(-.70,-.25,-.40)),(21,(.14,.29,-.06),(-.65,-.30,-.32))]}
HANDOFF={'tp':((-.28,-.25,-.23),(-1.76,0,math.pi/2)), 'fp':((-.42,-.03,-.18),(-1.76,0,math.pi/2))}
POLE_H=[(1,(.12,-.40,.05)),(6,(.30,-.25,.05)),(9,(.30,-.25,.05)),(13,(.30,-.25,.05)),(18,(.30,-.25,.05)),(31,(.30,-.25,.05))]
POLE_R=[(1,(.30,-.25,.05)),(9,(.34,-.17,.05)),(13,(.22,-.24,.05)),(18,(.12,-.32,.05)),(31,(.12,-.40,.05))]
LEFT_READY=((- .19,-.28,-.12),(.1,0,.12))
LEFT_H=[(6,(-.18,-.19,-.05),(.15,0,.15)),(13,(-.17,-.16,.015),(.20,0,.12)),(21,(-.18,-.20,-.025),(.16,0,.15))]
LEFT_R=[(6,(-.18,-.22,-.025),(.14,0,.15)),(13,(-.19,-.19,.015),(.18,0,.12)),(21,(-.20,-.25,-.07),(.12,0,.12))]
TORSO_H=[(1,(0,-.06,0)),(6,(.015,-.28,0)),(9,(.02,-.25,0)),(13,(.025,.10,0)),(18,(.025,.38,0)),(21,(.02,.38,0)),(31,(.02,.25,0))]
TORSO_R=[(1,(.02,.25,0)),(6,(.06,.23,0)),(9,(.07,.25,0)),(13,(.015,.05,0)),(18,(-.05,-.24,0)),(21,(-.05,-.26,0)),(31,(0,-.06,0))]
def author_fang_cuts(scene):
 C=Matrix.Rotation(math.pi/2,4,'X')
 def keys(name,rows):
  ob=bpy.data.objects['fang_'+name];ob.animation_data_clear();ob.rotation_mode='QUATERNION'
  previous=None
  for frame,p,e in rows:
   m=C@Matrix.LocRotScale(Vector(p),Euler(e,'XYZ').to_quaternion(),Vector((1,1,1)))@C.inverted()
   ob.location,q,ob.scale=m.decompose()
   if previous is not None and q.dot(previous)<0:q.negate()
   ob.rotation_quaternion=q;previous=q.copy()
   ob.keyframe_insert('location',frame=frame);ob.keyframe_insert('rotation_quaternion',frame=frame)
  ob.animation_data.action.name='FangCuts_'+name
  cb=anim_utils.action_get_channelbag_for_slot(ob.animation_data.action,ob.animation_data.action_slot)
  for fc in cb.fcurves:
   for k in fc.keyframe_points:k.interpolation='BEZIER';k.handle_left_type='AUTO_CLAMPED';k.handle_right_type='AUTO_CLAMPED'
 for view,(p,e) in READY.items():
  keys(view,[(1,p,e),*HORIZONTAL[view],(31,*HANDOFF[view]),(61,p,e),(91,*SPRINT[view]),(121,*HANDOFF[view]),*[(f+120,p,e) for f,p,e in RISING[view]],(151,p,e)])
 p,e=LEFT_READY
 keys('left',[(1,p,e),*LEFT_H,(31,p,e),(121,p,e),*[(f+120,p,e) for f,p,e in LEFT_R],(151,p,e)])
 keys('torso',[(f,(0,0,0),e) for f,e in TORSO_H]+[(f+120,(0,0,0),e) for f,e in TORSO_R])
 keys('pole_r',[(f,p,(0,0,0)) for f,p in POLE_H]+[(f+120,p,(0,0,0)) for f,p in POLE_R])
 scene.render.fps=96;scene.frame_end=151;scene['duration']=.3125
 scene['notes']='User video reference: low right-to-left horizontal, then lower-left-to-upper-right rising cut. Horizontal 1-31, sprint 61-91, rising 121-151. Both cuts use 6 anticipation, 9 stroke start, 13-15 crossing, 18 endpoint, 21 follow-through, 31 left handoff for H / ready for R. Horizontal blade points right and rolls flat before crossing and yaws with the arc; rising starts from the same right-facing handoff, turns through low anticipation, and arcs upward to the reference diagonal finish; elbow poles allow the actual bounded hand to follow it. H handoff holds through the 0.6s follow-up window, settles to ready before 1.2s reset. 96fps preserves .3125s attack visual; 0.6s gameplay cooldown unchanged. Order is shared prediction/server event metadata: H,R,H; idle >=1.2s resets H. Existing reverse grip, finger contacts and FangModel preserved.'
 scene.timeline_markers.clear()
 for n,f in [('HORIZONTAL',1),('H STROKE START',9),('H FOLLOW',21),('H HANDOFF',31),('SPRINT',61),('RISING',121),('R STROKE START',129),('R FOLLOW',141),('R RECOVERED',151)]:scene.timeline_markers.new(n,frame=f)
 scene.frame_set(1);bpy.context.view_layer.update()
if __name__=='__main__':
 scene=bpy.data.scenes['FangControls'];bpy.context.window.scene=scene;author_fang_cuts(scene)
 p=ROOT/'tools/blender/export_fang.py';exec(compile(p.read_text(),str(p),'exec'),{'__file__':str(p)})
 bpy.context.preferences.filepaths.save_version=0
 bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'art/animations/fang_v1/fang.blend'),compress=True)
 print('Authored video-referenced horizontal and rising cuts in the existing Fang source.')
