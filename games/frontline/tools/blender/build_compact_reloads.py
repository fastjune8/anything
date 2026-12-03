"""Blender MCP: neutral shotgun grip and one-stroke six-round revolver reload.
Open the preceding review blend first to retain the TP/FP diagnostic rigs.
"""
from pathlib import Path
import bpy, json, zipfile, math
from mathutils import Vector, Quaternion
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'art/animations/reloads_v6';OUT.mkdir(parents=True,exist_ok=True)
helpers=ROOT/'tools/blender/rebuild_reload_rigs.py';scope={'__file__':str(helpers)}
exec(compile(helpers.read_text().split('archive=zipfile.ZipFile')[0],str(helpers),'exec'),scope)
read_glb,read_acc,sample,accessor,write_glb,make_curve,bake_curve=[scope[k] for k in ['read_glb','read_acc','sample','accessor','write_glb','make_curve','bake_curve']]
finger_source=ROOT/'tools/blender/build_reload_fingers.py';fs={'__file__':str(finger_source)}
# Read just the profile definitions and helpers, never run the previous builder.
text=finger_source.read_text();exec(compile(text[text.index('FINGERS ='):text.index('report={}')],str(finger_source),'exec'),dict(scope,bpy=bpy),fs)
PROFILES=fs['PROFILES']
def xyz(x=0,y=0,z=0):return Quaternion((1,0,0),x)@Quaternion((0,1,0),y)@Quaternion((0,0,1),z)
def xyzw(q):return [q.x,q.y,q.z,q.w]
def profile(name):
    p=PROFILES[name];out={}
    for i,f in enumerate(['Index','Middle','Ring','Little']):
        for k,bend in enumerate(p[i]):out[f+str(k+1)]=xyz(-bend,0,[.075,.018,-.035,-.095][i] if k==0 else 0)
    for k in range(3):out['Thumb'+str(k+1)]=xyz(*p[4+k])
    return out
def scalar(f,keys):
    for (a,x),(b,y) in zip(keys,keys[1:]):
        if f<=b:
            t=max(0,min(1,(f-a)/(b-a)));return x+(y-x)*t*t*(3-2*t)
    return keys[-1][1]
registry=json.loads((ROOT/'content/models.json').read_text());weapons=json.loads((ROOT/'content/weapons.json').read_text())
files={w['id']:next(m['file'] for m in registry if m['id']==w['model']) for w in weapons if w['id'] in ('m870','revolver')}
archive_path=OUT/'source_guns.zip'
if not archive_path.exists():
    with zipfile.ZipFile(archive_path,'w',zipfile.ZIP_DEFLATED) as z:
        for file in files.values():z.write(ROOT/'content'/file,file)
archive=zipfile.ZipFile(archive_path);report={}
for wid,file in files.items():
    doc,data=read_glb(archive.read(file));names={n.get('name'):i for i,n in enumerate(doc['nodes'])}
    scene_name='CompactReload_'+wid;old=bpy.data.scenes.get(scene_name)
    if old:
        for ob in list(old.objects):bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.scenes.remove(old)
    scene=bpy.data.scenes.new(scene_name);bpy.context.window.scene=scene;scene.render.fps=60
    roots=doc['scenes'][doc.get('scene',0)]['nodes']
    parent=next((n for n in doc['nodes'] if names['anim_grip'] in n.get('children',[])),None)
    root_nodes=parent.setdefault('children',[]) if parent else roots
    def ensure(name,extras=None,parent_index=None):
        if name in names:
            i=names[name]
        else:
            i=len(doc['nodes']);names[name]=i;doc['nodes'].append({'name':name})
            (doc['nodes'][parent_index].setdefault('children',[]) if parent_index is not None else root_nodes).append(i)
        if extras:doc['nodes'][i].setdefault('extras',{}).update(extras)
        return i
    limits={'maxBend':.28,'maxTwist':1.15}
    doc['nodes'][names['anim_grip']].setdefault('extras',{})['wristLimits']=limits
    rest_p=Vector((-.01,-.054,-.30)) if wid=='m870' else Vector((-.022,-.099,.045))
    rest_q=xyz(y=1.3,z=.12) if wid=='m870' else xyz(y=.15,z=.10)
    doc['nodes'][names['anim_hand_l']]['translation']=list(rest_p)
    doc['nodes'][names['anim_hand_l']]['rotation']=xyzw(rest_q)
    doc['nodes'][names['socket_hand_l']]['translation']=list(rest_p)
    if wid=='m870':
        ensure('anim_pole_l',{'idlePosition':[-.2,-.35,.60]})
    # Independent resting hand shapes prevent reload_shell's first pinch key
    # from being used when the weapon is merely held or aimed.
    for side,pose in [('l','support'),('r','pistol')]:
        for bone,q in profile(pose).items():ensure('anim_finger_'+side+'_'+bone,{'idleRotation':xyzw(q)})
    right_q=xyz(x=.08,y=-.12,z=-.06)
    doc['nodes'][names['anim_hand_r']]['rotation']=xyzw(right_q)
    if wid=='revolver':
        # New meshes use existing material palette and share one cartridge mesh
        # across all six chambers. Geometry is created in this Blender session.
        brass=len(doc['materials']);doc['materials'].append({'name':'reload_brass','pbrMetallicRoughness':{'baseColorFactor':[.72,.44,.12,1],'metallicFactor':.65,'roughnessFactor':.3}})
        dark=next(i for i,m in enumerate(doc['materials']) if m.get('name')=='dark')
        def lathe(name,rings,material,segments=12):
            verts=[];normals=[]
            # Expanded triangles keep the mesh helper compatible with float accessors.
            def tri(a,b,c):
                normal=(b-a).cross(c-a).normalized()
                for v in (a,b,c):verts.append(list(v));normals.append(list(normal))
            for (r0,z0),(r1,z1) in zip(rings,rings[1:]):
                for j in range(segments):
                    a=j*2*math.pi/segments;b=(j+1)*2*math.pi/segments
                    p=Vector((r0*math.cos(a),r0*math.sin(a),z0));q=Vector((r0*math.cos(b),r0*math.sin(b),z0))
                    r=Vector((r1*math.cos(b),r1*math.sin(b),z1));s=Vector((r1*math.cos(a),r1*math.sin(a),z1))
                    tri(p,q,r);tri(p,r,s)
            mesh=len(doc['meshes']);doc['meshes'].append({'name':name,'primitives':[{'attributes':{'POSITION':accessor(doc,data,verts,'VEC3'),'NORMAL':accessor(doc,data,normals,'VEC3')},'material':material}]})
            return mesh
        cartridge=lathe('reload_cartridge',[(0,-.033),(.003,-.030),(.0042,-.023),(.0042,-.003),(.0047,-.002),(.0047,0),(0,0)],brass)
        cap=lathe('loaded_primer',[(0,-.001),(.0042,-.001),(.0042,.0008),(0,.0008)],brass)
        hole=lathe('rear_chamber',[(0,0),(.0049,0),(.0049,.0005),(0,.0005)],dark)
        disk=lathe('speedloader_disk',[(0,0),(.018,0),(.020,.003),(.020,.010),(.016,.013),(0,.013)],dark,18)
        handle=lathe('speedloader_handle',[(0,.012),(.010,.012),(.011,.025),(.011,.043),(.008,.047),(0,.047)],dark)
        loader=ensure('part_speedloader');doc['nodes'][loader]['extras']={'roundCount':6,'insertStart':.42,'insertEnd':.56}
        for name,mesh in [('loader_disk',disk),('loader_handle',handle)]:doc['nodes'][ensure(name,parent_index=loader)]['mesh']=mesh
        bundle=ensure('part_reload_rounds',parent_index=loader)
        loaded=ensure('part_loaded_rounds',parent_index=names['part_cylinder'])
        for j in range(6):
            a=math.pi/6+j*math.pi/3;x=.0107*math.cos(a);y=.0107*math.sin(a)
            for prefix,mesh,p,z in [('reload_round_',cartridge,bundle,0),('loaded_round_',cap,loaded,.0218),('rear_chamber_',hole,names['part_cylinder'],.0211)]:
                n=ensure(prefix+str(j),parent_index=p);doc['nodes'][n].update(mesh=mesh,translation=[x,y,z])
        visibility=ensure('anim_round_visibility',{'targets':{'x':'part_speedloader','y':'part_reload_rounds','z':'part_loaded_rounds'},'idlePosition':[0,0,1]})
        doc['nodes'][visibility]['translation']=[0,0,1]
        ensure('anim_contact_l',{'target':'part_speedloader','point':[0,0,.032],'effector':'thumb-index pinch'})
    else:
        visibility=ensure('anim_round_visibility',{'targets':{'x':'part_shell'},'idlePosition':[0,0,0]})
    report[wid]={'file':file,'wristLimits':limits,'clips':{}}
    for anim in doc['animations']:
        clip=anim['name'];duration=max(read_acc(doc,data,s['input'])[-1][0] for s in anim['samplers']);times=accessor(doc,data,[[i*duration/120] for i in range(121)],'SCALAR')
        def replace(name,prop,values):
            ni=ensure(name);si=len(anim['samplers']);anim['samplers'].append({'input':times,'output':accessor(doc,data,values,'VEC4' if prop=='rotation' else 'VEC3'),'interpolation':'LINEAR'})
            ch=next((c for c in anim['channels'] if c['target']=={'node':ni,'path':prop}),None)
            if ch:ch['sampler']=si
            else:anim['channels'].append({'sampler':si,'target':{'node':ni,'path':prop}})
        def curve(name,prop,keys):
            ob=make_curve(scene,wid+'_'+clip+'_'+name+'_'+prop,keys,prop,duration)
            values=bake_curve(scene,ob,prop,duration);replace(name,prop,values);return values
        def rotations(keys):return [(f,xyzw(q)) for f,q in keys]
        curve('anim_hand_r','rotation',rotations([(0,right_q),(1,right_q)]))
        if wid=='m870':
            curve('anim_pole_l','translation',[(0,(-.30,-.16,-.04)),(.3,(-.27,-.20,.01)),(.7,(-.27,-.20,.01)),(1,(-.30,-.16,-.04))])
            curve('anim_pole_r','translation',[(0,(.24,-.27,.10)),(1,(.24,-.27,.10))])
            if clip=='reload_shell':
                pickup=(-.075,-.145,.005)
                curve('part_shell','translation',[(0,pickup),(.15,pickup),(.43,(-.031,-.088,-.025)),(.62,(-.008,-.060,-.052)),(.77,(0,-.026,-.082)),(.82,(0,-.018,-.085)),(1,pickup)])
                curve('part_shell','rotation',rotations([(0,xyz(x=.13,y=.03)),(.45,xyz(x=.10)),(.75,xyz()),(1,xyz(x=.13,y=.03))]))
                curve('anim_hand_l','translation',[(0,pickup),(.2,pickup),(.55,(-.033,-.077,-.024)),(.70,(-.024,-.060,-.040)),(.85,(-.064,-.127,.004)),(1,pickup)])
                curve('anim_hand_l','rotation',rotations([(0,xyz(y=.28,z=.10)),(.5,xyz(y=.22,z=.10)),(1,xyz(y=.28,z=.10))]))
                contact=[(0,1),(.6,1),(.70,.85),(.79,0),(.9,0),(1,1)]
                replace('anim_contact_l','translation',[[scalar(i/120,contact),0,0] for i in range(121)])
                replace('anim_round_visibility','translation',[[scalar(i/120,[(0,0),(.04,1),(.68,1),(.78,0),(1,0)]),0,0] for i in range(121)])
                stages=[(0,'pinch'),(.54,'pinch'),(.68,'feed'),(.78,'relax'),(.92,'pinch'),(1,'pinch')]
            else:
                curve('anim_pole_l','translation',[(0,(-.27,-.20,.01)),(.15,(-.30,-.35,.30)),(.65,(-.30,-.35,.30)),(.95,(-.20,-.35,.60)),(1,(-.20,-.35,.60))])
                pump=Vector(doc['nodes'][names['part_bolt']]['translation'])
                values=[]
                for i in range(121):
                    f=i/120;bolt=Vector(sample(doc,data,anim,names['part_bolt'],'translation',f));p=Vector((-.075,-.145,.005)).lerp(rest_p+bolt-pump,scalar(f,[(0,0),(.32,1),(1,1)]));values.append(list(p))
                replace('anim_hand_l','translation',values)
                curve('anim_hand_l','rotation',rotations([(0,xyz(y=.28,z=.10)),(.30,rest_q),(1,rest_q)]))
                replace('anim_contact_l','translation',[[0,0,0]]*121);replace('anim_round_visibility','translation',[[0,0,0]]*121)
                stages=[(0,'relax'),(.2,'relax'),(.32,'support'),(1,'support')]
        else:
            # Keep the right grip planted. The whole gun tips up modestly; no
            # repeated full-turn flourish crosses the loading hand.
            curve('anim_gun','translation',[(0,(0,0,0)),(.18,(-.025,.035,-.01)),(.35,(-.035,.045,-.005)),(.65,(-.035,.045,-.005)),(.84,(-.01,.01,0)),(1,(0,0,0))])
            curve('anim_gun','rotation',rotations([(0,xyz()),(.20,xyz(x=.38,y=.08,z=-.25)),(.32,xyz(x=.46,y=.10,z=-.28)),(.64,xyz(x=.46,y=.10,z=-.28)),(.82,xyz(x=.08,z=-.04)),(1,xyz())]))
            curve('anim_spin','rotation',rotations([(0,xyz()),(1,xyz())]))
            curve('part_crane','rotation',rotations([(0,xyz()),(.08,xyz()),(.21,xyz(z=1.5)),(.68,xyz(z=1.5)),(.79,xyz()),(1,xyz())]))
            curve('part_cylinder','rotation',rotations([(0,xyz()),(1,xyz())]))
            eject=Vector(doc['nodes'][names['part_ejector']]['translation'])
            curve('part_ejector','translation',[(0,eject),(.21,eject),(.26,eject+Vector((0,0,.022))),(.32,eject),(1,eject)])
            curve('anim_pole_l','translation',[(0,(-.29,-.20,.04)),(.3,(-.28,-.20,.04)),(.65,(-.28,-.20,.04)),(1,(-.29,-.20,.04))])
            curve('anim_pole_r','translation',[(0,(.24,-.28,.10)),(1,(.24,-.28,.10))])
            # Solve the carrier against the actually opened cylinder, along its
            # bore axis. All six cartridges share this one insertion transform.
            opened=xyz(z=1.5);crane=Vector(doc['nodes'][names['part_crane']]['translation']);cy=Vector(doc['nodes'][names['part_cylinder']]['translation'])
            center=crane+opened@cy;seat=center+Vector((0,0,.023));pickup=Vector((-.13,-.15,.12))
            loader_p=curve('part_speedloader','translation',[(0,pickup),(.31,pickup),(.39,center+Vector((-.055,-.025,.12))),(.45,center+Vector((0,0,.080))),(.56,seat),(.60,seat),(.68,center+Vector((-.075,-.045,.12))),(.78,pickup),(1,pickup)])
            curve('part_speedloader','rotation',rotations([(0,opened),(.60,opened),(.70,opened@xyz(z=.18)),(1,opened)]))
            # The pinch follows the handle, with a separate approach and release.
            curve('anim_hand_l','translation',[(0,rest_p),(.14,(-.055,-.034,.015)),(.26,(-.09,-.08,.055)),(.33,pickup),(.45,center+Vector((-.02,-.04,.075))),(.58,center+Vector((-.02,-.04,.04))),(.70,(-.10,-.07,.085)),(.82,(-.07,-.07,.05)),(1,rest_p)])
            curve('anim_hand_l','rotation',rotations([(0,rest_q),(.22,xyz(y=.25,z=.12)),(.38,xyz(y=.35,z=.12)),(.65,xyz(y=.35,z=.12)),(.80,rest_q),(1,rest_q)]))
            replace('anim_contact_l','translation',[[scalar(i/120,[(0,0),(.26,0),(.33,1),(.65,1),(.73,0),(1,0)]),0,0] for i in range(121)])
            replace('anim_round_visibility','translation',[[scalar(i/120,[(0,0),(.29,0),(.32,1),(.72,1),(.77,0),(1,0)]),scalar(i/120,[(0,1),(.55,1),(.57,0),(1,0)]),scalar(i/120,[(0,1),(.22,1),(.27,0),(.55,0),(.57,1),(1,1)])] for i in range(121)])
            stages=[(0,'support'),(.12,'hook'),(.23,'relax'),(.32,'pinch'),(.65,'pinch'),(.73,'relax'),(.81,'hook'),(.92,'support'),(1,'support')]
        for side,keys in [('l',stages),('r',[(0,'pistol'),(1,'pistol')])]:
            for bone in profile('support'):
                curve('anim_finger_'+side+'_'+bone,'rotation',[(f,xyzw(profile(p)[bone])) for f,p in keys])
        anim.setdefault('extras',{})['compactReloadVersion']=1
        report[wid]['clips'][clip]={'duration':duration,'leftStages':stages}
    doc.setdefault('extras',{})['compactReloadVersion']=1
    write_glb(ROOT/'content'/file,doc,data)
    bpy.ops.import_scene.gltf(filepath=str(ROOT/'content'/file))
    # Blender reference-only visibility keys. Runtime reads the scalar controls;
    # these scale keys are never exported back into the game GLB.
    visible_keys=({'part_speedloader':[(0,0),(.305,1),(.745,0)],
        'part_reload_rounds':[(0,1),(.56,0)],'part_loaded_rounds':[(0,1),(.245,0),(.56,1)]}
        if wid=='revolver' else {'part_shell':[(0,0),(.02,1),(.73,0)]})
    for ob in scene.objects:
        name=ob.name.split('.')[0]
        if name in visible_keys:
            for f,visible in visible_keys[name]:
                ob.scale=(1 if visible else .00001,)*3
                ob.keyframe_insert('scale',frame=1+f*(duration if wid=='revolver' else .5)*60)
            from bpy_extras import anim_utils
            cb=anim_utils.action_get_channelbag_for_slot(ob.animation_data.action,ob.animation_data.action_slot)
            for fc in cb.fcurves:
                if fc.data_path=='scale':
                    for key in fc.keyframe_points:key.interpolation='CONSTANT'
        if not ob.name.startswith(wid+'_'):ob.name='compactref_'+wid+'_'+ob.name
    scene.frame_end=round(duration*60)+1;scene.frame_set(1)
bpy.context.window.scene=bpy.data.scenes['CompactReload_revolver']
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'compact_reloads.blend'),compress=True)
(OUT/'build_report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report))
