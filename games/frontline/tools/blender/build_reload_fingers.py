"""Blender MCP authoring: independent finger joints and contact-specific reload poses.
Run in Blender 4.5. Source archive preserves the v3 arm/weapon choreography.
All deltas are authored for a left hand; the runtime mirrors Y/Z for a right hand.
"""
from pathlib import Path
import bpy, json, zipfile
from mathutils import Quaternion, Vector
from bpy_extras import anim_utils
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'art/animations/reloads_v4'
OUT.mkdir(parents=True, exist_ok=True)
# Reuse only binary/curve helpers, without executing the previous rebuild.
helpers = ROOT/'tools/blender/rebuild_reload_rigs.py'
scope = {'__file__': str(helpers)}
exec(compile(helpers.read_text().split('archive=zipfile.ZipFile')[0], str(helpers), 'exec'), scope)
read_glb, read_acc, sample, accessor, write_glb = [scope[k] for k in ['read_glb','read_acc','sample','accessor','write_glb']]
weapons = json.loads((ROOT/'content/weapons.json').read_text())
registry = json.loads((ROOT/'content/models.json').read_text())
files = {w['id']: next(m['file'] for m in registry if m['id']==w['model']) for w in weapons if w['kind'] not in ('melee','kunai')}
archive_path = OUT/'source_guns.zip'
if not archive_path.exists():
    with zipfile.ZipFile(archive_path,'w',zipfile.ZIP_DEFLATED) as z:
        for file in files.values():z.write(ROOT/'content'/file,file)
archive = zipfile.ZipFile(archive_path)
FINGERS = ['Index','Middle','Ring','Little']
# MCP/PIP/DIP flexion is independent. Thumb root has flexion, opposition and
# adduction; it does not share the four-finger curl scalar.
PROFILES = {
 'support': [[.88,1.02,.52],[1.00,1.08,.58],[1.08,1.12,.62],[1.12,1.14,.65],[-.14,-.40,.95],[-.34,0,0],[-.24,0,0]],
 'relax': [[.28,.38,.18],[.36,.46,.24],[.43,.53,.29],[.49,.58,.33],[-.10,-.12,.18],[-.20,0,0],[-.12,0,0]],
 'magazine': [[1.12,1.10,.56],[1.20,1.14,.60],[1.24,1.18,.64],[1.27,1.16,.66],[-.18,-.52,1.10],[-.32,0,0],[-.22,0,0]],
 'box': [[.92,.94,.45],[1.03,1.02,.50],[1.10,1.05,.54],[1.16,1.10,.58],[-.12,-.40,1.00],[-.26,0,0],[-.18,0,0]],
 'pinch': [[1.48,.80,.35],[1.14,1.18,.62],[1.24,1.25,.70],[1.29,1.25,.72],[-.20,-.50,.98],[-.40,0,0],[-.20,0,0]],
 'hook': [[1.02,1.35,.62],[1.10,1.38,.66],[1.15,1.18,.60],[1.20,1.20,.65],[-.16,-.44,.88],[-.36,0,0],[-.25,0,0]],
 'press': [[.38,.30,.15],[.48,.38,.18],[.62,.60,.30],[.72,.70,.36],[-.08,-.24,.32],[-.22,0,0],[-.14,0,0]],
 'feed': [[1.35,.82,.38],[1.22,.95,.46],[1.18,1.15,.62],[1.24,1.20,.68],[-.18,-.52,.92],[-.36,0,0],[-.24,0,0]],
 'pistol': [[.58,.66,.35],[1.16,1.12,.62],[1.23,1.18,.66],[1.28,1.20,.70],[-.12,-.40,.98],[-.32,0,0],[-.22,0,0]],
 'spin': [[1.15,1.24,.58],[.52,.64,.30],[.58,.70,.35],[.66,.77,.40],[-.10,-.25,.30],[-.24,0,0],[-.16,0,0]],
}
TIMELINES = {
 'ar': [(0,'support'),(.07,'relax'),(.135,'magazine'),(.19,'magazine'),(.255,'relax'),(.34,'relax'),(.40,'magazine'),(.64,'magazine'),(.70,'relax'),(.77,'press'),(.82,'press'),(.88,'relax'),(.96,'support'),(1,'support')],
 'mp5': [(0,'support'),(.045,'hook'),(.085,'hook'),(.115,'relax'),(.16,'magazine'),(.22,'magazine'),(.29,'relax'),(.36,'relax'),(.42,'magazine'),(.64,'magazine'),(.72,'relax'),(.79,'press'),(.84,'press'),(.90,'relax'),(1,'support')],
 'awm': [(0,'support'),(.08,'relax'),(.14,'magazine'),(.19,'magazine'),(.26,'relax'),(.35,'relax'),(.41,'magazine'),(.65,'magazine'),(.74,'relax'),(.84,'support'),(1,'support')],
 'revolver': [(0,'support'),(.07,'relax'),(.14,'hook'),(.23,'hook'),(.31,'relax'),(.39,'pinch'),(.56,'pinch'),(.62,'press'),(.69,'relax'),(.86,'relax'),(.95,'support'),(1,'support')],
 'm249': [(0,'support'),(.04,'relax'),(.08,'hook'),(.115,'hook'),(.16,'relax'),(.205,'box'),(.27,'box'),(.32,'relax'),(.38,'box'),(.61,'box'),(.65,'relax'),(.69,'feed'),(.74,'feed'),(.78,'press'),(.82,'press'),(.88,'relax'),(1,'support')],
 'm870_shell': [(0,'pinch'),(.20,'pinch'),(.50,'pinch'),(.63,'feed'),(.72,'feed'),(.84,'relax'),(.96,'pinch'),(1,'pinch')],
 'm870_end': [(0,'relax'),(.18,'relax'),(.32,'support'),(.82,'support'),(1,'support')],
 'akimbo': [(0,'pistol'),(.16,'pistol'),(.24,'spin'),(.43,'spin'),(.57,'pistol'),(.69,'pistol'),(.77,'spin'),(.84,'spin'),(.93,'pistol'),(1,'pistol')],
}

def deltas(profile):
    p=PROFILES[profile];out={}
    # Explicit local-axis composition matches Three's XYZ convention. Blender's
    # Euler('XYZ') applies the axes in the opposite multiplication order.
    def qxyz(x,y,z):return Quaternion((1,0,0),x)@Quaternion((0,1,0),y)@Quaternion((0,0,1),z)
    # Close the natural fan slightly when wrapping; retain a small finger cascade.
    spread = [ .075,.018,-.035,-.095 ] if profile not in ('relax','press','spin') else [ .025,.005,-.012,-.035 ]
    for fi,finger in enumerate(FINGERS):
        for k,bend in enumerate(p[fi]):out[finger+str(k+1)]=qxyz(-bend,0,spread[fi] if k==0 else 0)
    for k in range(3):out['Thumb'+str(k+1)]=qxyz(*p[4+k])
    return out

def add_curve(scene,name,keys,duration):
    ob=bpy.data.objects.new(name,None);scene.collection.objects.link(ob);ob.rotation_mode='QUATERNION'
    ob.empty_display_type='ARROWS';ob.empty_display_size=.025
    for f,q in keys:
        ob.rotation_quaternion=q;ob.keyframe_insert('rotation_quaternion',frame=1+f*duration*60)
    cb=anim_utils.action_get_channelbag_for_slot(ob.animation_data.action,ob.animation_data.action_slot)
    for fc in cb.fcurves:
        for k in fc.keyframe_points:k.interpolation='BEZIER';k.handle_left_type=k.handle_right_type='AUTO_CLAMPED'
    return ob

def weight(f,keys):
    for i in range(1,len(keys)):
        if f<=keys[i][0]:
            a,x=keys[i-1];b,y=keys[i];t=max(0,min(1,(f-a)/(b-a)));return x+(y-x)*t*t*(3-2*t)
    return keys[-1][1]

report={}
for wid,file in files.items():
    doc,data=read_glb(archive.read(file));names={n.get('name'):i for i,n in enumerate(doc['nodes'])}
    scene_name='FingerReload_'+wid
    old=bpy.data.scenes.get(scene_name)
    if old:
        for ob in list(old.objects):bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.scenes.remove(old)
    scene=bpy.data.scenes.new(scene_name);bpy.context.window.scene=scene;scene.render.fps=60
    temp=OUT/('_source_'+wid+'.glb');temp.write_bytes(archive.read(file));bpy.ops.import_scene.gltf(filepath=str(temp));temp.unlink()
    for ob in scene.objects:ob.name='fingerref_'+wid+'_'+ob.name
    root=next((n for n in doc['nodes'] if names['anim_grip'] in n.get('children',[])),None)
    def ensure(name):
        if name in names:return names[name]
        i=len(doc['nodes']);doc['nodes'].append({'name':name});names[name]=i
        if root is not None:root.setdefault('children',[]).append(i)
        else:doc['scenes'][doc.get('scene',0)].setdefault('nodes',[]).append(i)
        return i
    def replace(anim,node,prop,values,times,kind):
        ni=ensure(node);si=len(anim['samplers']);anim['samplers'].append({'input':times,'output':accessor(doc,data,values,kind),'interpolation':'LINEAR'})
        ch=next((c for c in anim['channels'] if c['target']=={'node':ni,'path':prop}),None)
        if ch:ch['sampler']=si
        else:anim['channels'].append({'sampler':si,'target':{'node':ni,'path':prop}})
    report[wid]={'file':file,'clips':{}}
    for anim in doc['animations']:
        clip=anim['name'];duration=max(read_acc(doc,data,s['input'])[-1][0] for s in anim['samplers'])
        timeline=TIMELINES['m870_'+('shell' if clip=='reload_shell' else 'end')] if wid=='m870' else TIMELINES[wid]
        right=[(0,'pistol'),(1,'pistol')]
        if wid=='akimbo':right=timeline
        if wid=='revolver':right=[(0,'pistol'),(.64,'pistol'),(.70,'spin'),(.84,'spin'),(.94,'pistol'),(1,'pistol')]
        if wid=='awm':right=[(0,'pistol'),(.05,'hook'),(.12,'hook'),(.19,'pistol'),(.68,'pistol'),(.74,'hook'),(.85,'hook'),(.94,'pistol'),(1,'pistol')]
        times=accessor(doc,data,[[i*duration/120] for i in range(121)],'SCALAR')
        for side,stages in [('l',timeline),('r',right)]:
            for bone in deltas('support'):
                # Ring/little joints close slightly after the thumb/index lead.
                delay=.008 if bone.startswith('Ring') else .014 if bone.startswith('Little') else 0
                keys=[(min(1,f+delay) if f not in (0,1) else f,deltas(p)[bone]) for f,p in stages]
                ob=add_curve(scene,wid+'_'+clip+'_'+side+'_'+bone,keys,duration)
                ob['bone']=bone;ob['side']=side;ob['space']='canonical left-hand local delta'
                values=[]
                for i in range(121):
                    frame=1+i*duration*60/120;scene.frame_set(int(frame),subframe=frame%1);q=ob.rotation_quaternion.normalized()
                    if values and sum(a*b for a,b in zip(values[-1],(q.x,q.y,q.z,q.w)))<0:q.negate()
                    values.append([q.x,q.y,q.z,q.w])
                replace(anim,'anim_finger_'+side+'_'+bone,'rotation',values,times,'VEC4')
        # Keep the palm on the magazine during pickup and seating. Ejected old
        # magazines keep their original free-flight arc after the release.
        if wid in ('ar','mp5','awm','m249'):
            anchor=Vector((-.074 if wid=='m249' else -.014,-.044 if wid=='awm' else -.084,-.008))
            contact=[(0,0),(.105,0),(.145,1),(.18,1),(.225,0),(.34,0),(.40,1),(.63,1),(.69,0),(1,0)]
            if wid=='m249':
                anchor=Vector((-.035,-.18,.045))
                # The magazine is stowed far below the scene between .30-.39;
                # close the fingers in anticipation, but do not follow that hidden prop.
                contact=[(0,0),(.16,0),(.205,1),(.235,1),(.275,0),(.40,0),(.43,1),(.61,1),(.66,0),(1,0)]
            values=[]
            for i in range(121):
                f=i/120;p=Vector(sample(doc,data,anim,names['anim_hand_l'],'translation',f));mp=Vector(sample(doc,data,anim,names['part_mag'],'translation',f));mq=sample(doc,data,anim,names['part_mag'],'rotation',f)
                target=mp+Quaternion((mq[3],*mq[:3]))@anchor
                p=p.lerp(target,weight(f,contact))
                if wid=='m249':
                    cp=Vector(sample(doc,data,anim,names['part_cover'],'translation',f));cq=sample(doc,data,anim,names['part_cover'],'rotation',f)
                    edge=cp+Quaternion((cq[3],*cq[:3]))@Vector((-.039,.012,.075))
                    cover_contact=[(0,0),(.04,0),(.065,1),(.10,1),(.14,0),(.73,0),(.765,1),(.81,1),(.85,0),(1,0)]
                    p=p.lerp(edge,weight(f,cover_contact))
                values.append(list(p))
            replace(anim,'anim_hand_l','translation',values,times,'VEC3')
        if wid=='m870':
            ni=ensure('anim_contact_l');doc['nodes'][ni]['extras']={'target':'part_shell','point':[0,0,0],'effector':'thumb-index pinch'}
            contact=[(0,1),(.52,1),(.65,.8),(.76,0),(.9,0),(1,1)] if clip=='reload_shell' else [(0,0),(1,0)]
            replace(anim,'anim_contact_l','translation',[[weight(i/120,contact),0,0] for i in range(121)],times,'VEC3')
        anim.setdefault('extras',{})['fingerRigVersion']=1
        report[wid]['clips'][clip]={'duration':duration,'leftStages':timeline,'rightStages':right,'fingerControls':30}
        scene.frame_end=round(duration*60)+1;scene.frame_set(1)
    doc.setdefault('extras',{})['fingerRigVersion']=1
    write_glb(ROOT/'content'/file,doc,data)
    scene['note']='Editable quaternion curves for 30 independent finger joints. Final contact review uses the game IK.'
bpy.context.window.scene=bpy.data.scenes['FingerReload_ar']
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'reload_fingers.blend'),compress=True)
(OUT/'finger_build_report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({'weapons':list(report),'profiles':list(PROFILES),'file':str(OUT/'reload_fingers.blend')}))
