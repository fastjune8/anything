"""Run in Blender 4.5 (including execute_blender_code via MCP).
Rebuild game reload control tracks; retain original geometry, materials and major motions.
Source guns are versioned in art/animations/reloads_v2/source_guns.zip.
"""
from pathlib import Path
import bpy, json, struct, zipfile, math, bisect, hashlib
from mathutils import Vector, Quaternion, Matrix, Euler
from bpy_extras import anim_utils
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'art/animations/reloads_v2'
FPS = 60
USE_EXISTING = globals().get('RELOAD_USE_EXISTING', False)
C = Matrix.Rotation(math.pi / 2, 4, 'X')

def read_glb(data):
    length = struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:20 + length]); offset = 20 + length
    size = struct.unpack_from('<I', data, offset)[0]
    return doc, bytearray(data[offset + 8:offset + 8 + size])

def read_acc(doc, data, index):
    a = doc['accessors'][index]; b = doc['bufferViews'][a['bufferView']]
    size = {'SCALAR':1, 'VEC3':3, 'VEC4':4}[a['type']]
    off = b.get('byteOffset',0) + a.get('byteOffset',0)
    stride = b.get('byteStride',size*4)
    return [list(struct.unpack_from('<'+'f'*size,data,off+i*stride)) for i in range(a['count'])]

def sample(doc, data, anim, node, prop, f):
    ch = next((c for c in anim['channels'] if c['target']['node']==node and c['target']['path']==prop),None)
    if not ch: return doc['nodes'][node].get(prop, {'translation':[0,0,0],'rotation':[0,0,0,1]}[prop])
    s=anim['samplers'][ch['sampler']];ts=[t[0] for t in read_acc(doc,data,s['input'])]; vs=read_acc(doc,data,s['output'])
    t=f*ts[-1];j=max(1,min(len(ts)-1,bisect.bisect_left(ts,t)));k=(t-ts[j-1])/max(1e-8,ts[j]-ts[j-1])
    if prop=='rotation':
        a,b=vs[j-1],vs[j];q=Quaternion((a[3],*a[:3])).slerp(Quaternion((b[3],*b[:3])),k);return [q.x,q.y,q.z,q.w]
    return [a+(b-a)*k for a,b in zip(vs[j-1],vs[j])]

def accessor(doc, data, values, kind):
    while len(data)%4:data.append(0)
    off=len(data);flat=[v for row in values for v in row];data.extend(struct.pack('<'+'f'*len(flat),*flat))
    view=len(doc['bufferViews']);doc['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(flat)*4})
    a={'bufferView':view,'componentType':5126,'count':len(values),'type':kind}
    a['min']=[min(v[i] for v in values) for i in range(len(values[0]))];a['max']=[max(v[i] for v in values) for i in range(len(values[0]))]
    index=len(doc['accessors']);doc['accessors'].append(a);return index

def write_glb(path,doc,data):
    doc['buffers'][0]['byteLength']=len(data);j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*((-len(j))%4);data+=b'\0'*((-len(data))%4)
    path.write_bytes(struct.pack('<III',0x46546c67,2,28+len(j)+len(data))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(data),0x004e4942)+data)

def vkeys(points):return [(f,Vector(v)) for f,v in points]
def rot(x=0,y=0,z=0):
    q=Euler((x,y,z),'XYZ').to_quaternion();return (q.x,q.y,q.z,q.w)

# Hand contact paths in the gun's glTF coordinates (metres), plus deliberate release arcs.
PATHS={
'ar':[(0,(0,-.058,-.18)),(.07,(-.045,-.09,-.14)),(.14,(-.015,-.16,-.083)),(.23,(-.06,-.27,-.07)),(.33,(-.16,-.34,-.06)),(.41,(-.12,-.29,-.07)),(.53,(-.015,-.25,-.083)),(.63,(-.01,-.16,-.083)),(.70,(-.07,-.08,-.11)),(.80,(-.045,.018,-.13)),(.87,(-.055,-.04,-.16)),(1,(0,-.058,-.18))],
'mp5':[(0,(0,-.059,-.195)),(.055,(-.055,.035,-.20)),(.11,(-.06,-.04,-.15)),(.16,(-.012,-.15,-.088)),(.25,(-.10,-.29,-.06)),(.34,(-.17,-.34,-.05)),(.42,(-.08,-.27,-.067)),(.54,(-.01,-.25,-.088)),(.63,(-.01,-.15,-.088)),(.73,(-.065,-.045,-.16)),(.81,(-.045,.045,-.18)),(.88,(-.055,-.035,-.19)),(1,(0,-.059,-.195))],
'awm':[(0,(0,-.034,-.30)),(.09,(-.05,-.07,-.16)),(.15,(-.015,-.12,-.062)),(.24,(-.07,-.25,-.045)),(.34,(-.18,-.32,-.04)),(.42,(-.11,-.24,-.05)),(.54,(-.015,-.20,-.062)),(.63,(-.01,-.12,-.062)),(.73,(-.04,-.06,-.18)),(.83,(0,-.034,-.30)),(1,(0,-.034,-.30))],
'revolver':[(0,(0,-.098,.04)),(.1,(-.06,-.015,.025)),(.22,(-.075,-.02,.045)),(.35,(-.16,-.17,.10)),(.46,(-.11,-.08,.075)),(.58,(-.05,-.015,.03)),(.66,(-.07,-.025,.03)),(.73,(-.20,-.16,.075)),(.84,(-.20,-.17,.07)),(.94,(-.045,-.08,.045)),(1,(0,-.098,.04))],
'm249':[(0,(0,-.058,-.335)),(.04,(-.07,-.02,-.23)),(.095,(-.07,.075,-.10)),(.14,(-.11,.025,-.10)),(.20,(-.08,-.23,-.08)),(.29,(-.22,-.31,-.04)),(.39,(-.24,-.32,-.04)),(.49,(-.13,-.28,-.07)),(.61,(-.045,-.145,-.085)),(.67,(-.08,.015,-.13)),(.73,(-.06,.055,-.16)),(.80,(-.055,-.005,-.17)),(.90,(-.06,-.05,-.25)),(1,(0,-.058,-.335))],
}
# Local palm orientations: authored continuously, no atan2-derived flip above the barrel.
ROLLS={
'ar':[(0,0),(.14,-.42),(.34,-.65),(.61,-.38),(.8,-.85),(1,0)],
'mp5':[(0,0),(.055,-.7),(.16,-.4),(.34,-.6),(.63,-.4),(.81,-.8),(1,0)],
'awm':[(0,0),(.15,-.4),(.34,-.55),(.63,-.4),(.83,0),(1,0)],
'revolver':[(0,0),(.12,-.7),(.35,-.55),(.58,-.8),(.73,-.2),(.84,-.2),(1,0)],
'm249':[(0,0),(.095,-1.0),(.14,-.75),(.29,-.5),(.61,-.5),(.73,-1.0),(.8,-.75),(1,0)],
}

def make_curve(scene, name, keys, prop, duration):
    if USE_EXISTING:
        ob = bpy.data.objects.get(name)
        if ob is None: raise ValueError('Missing editable control: '+name)
        return ob
    ob=bpy.data.objects.new(name,None);scene.collection.objects.link(ob);ob.empty_display_type='ARROWS';ob.empty_display_size=.05
    ob.rotation_mode='QUATERNION'
    for f,v in keys:
        if prop=='translation':ob.location=C.to_3x3()@Vector(v);ob.keyframe_insert('location',frame=1+f*duration*FPS)
        else:
            q=Quaternion((v[3],*v[:3]));ob.rotation_quaternion=C.to_quaternion()@q@C.to_quaternion().inverted();ob.keyframe_insert('rotation_quaternion',frame=1+f*duration*FPS)
    cb=anim_utils.action_get_channelbag_for_slot(ob.animation_data.action,ob.animation_data.action_slot)
    for fc in cb.fcurves:
        for k in fc.keyframe_points:k.interpolation='BEZIER';k.handle_left_type=k.handle_right_type='AUTO_CLAMPED'
    return ob

def bake_curve(scene,ob,prop,duration):
    result=[]
    for i in range(121):
        frame=1+i*duration*FPS/120;scene.frame_set(int(frame),subframe=frame%1)
        if prop=='translation':result.append(list(C.to_3x3().inverted()@ob.location))
        else:
            q=C.to_quaternion().inverted()@ob.rotation_quaternion@C.to_quaternion();q.normalize()
            if result and sum(a*b for a,b in zip(result[-1],(q.x,q.y,q.z,q.w)))<0:q.negate()
            result.append([q.x,q.y,q.z,q.w])
    return result

def acc_hash(doc,data,index):
    values=read_acc(doc,data,index)
    return hashlib.sha256(struct.pack('<'+'f'*sum(map(len,values)),*[x for v in values for x in v])).hexdigest()

archive=zipfile.ZipFile(OUT/'source_guns.zip'); weapons=json.loads((ROOT/'content/weapons.json').read_text()); registry=json.loads((ROOT/'content/models.json').read_text());report={}
for w in weapons:
    if w['kind'] in ('melee','kunai'):continue
    wid=w['id'];file=next(m['file'] for m in registry if m['id']==w['model']);doc,data=read_glb(archive.read(file))
    if USE_EXISTING:
        scene=bpy.data.scenes['Reload_'+wid];bpy.context.window.scene=scene
    else:
        old=bpy.data.scenes.get('Reload_'+wid)
        if old:
            for ob in list(old.objects):bpy.data.objects.remove(ob,do_unlink=True)
            bpy.data.scenes.remove(old)
        scene=bpy.data.scenes.new('Reload_'+wid);bpy.context.window.scene=scene;scene.render.fps=FPS
        temp=OUT/('_source_'+wid+'.glb');temp.write_bytes(archive.read(file));bpy.ops.import_scene.gltf(filepath=str(temp));temp.unlink()
        for ob in list(scene.objects):ob.name=wid+'__'+ob.name
    names={n.get('name'):i for i,n in enumerate(doc['nodes'])}
    parent=next((n for n in doc['nodes'] if names.get('anim_gun') in n.get('children',[])),None)
    def ensure(name,rest=None):
        if name in names:return names[name]
        index=len(doc['nodes']);doc['nodes'].append({'name':name,'translation':rest or [0,0,0]});names[name]=index
        if parent is not None:parent.setdefault('children',[]).append(index)
        else:doc['scenes'][doc.get('scene',0)].setdefault('nodes',[]).append(index)
        return index
    ensure('anim_hand_r',doc['nodes'][names['socket_hand_r']].get('translation',[0,0,0]))
    for name in ['anim_pole_l','anim_pole_r','anim_grip']:ensure(name)
    report[wid]={'file':file,'sourceBinaryBytes':len(data),'sourceBinarySHA256':hashlib.sha256(data).hexdigest(),'clips':{}}
    for anim in doc['animations']:
        preserved=[]
        for ch in anim['channels']:
            name=doc['nodes'][ch['target']['node']]['name'];prop=ch['target']['path']
            if name=='anim_hand_l' or (wid=='akimbo' and name=='anim_gun' and prop=='translation'):continue
            sampler=anim['samplers'][ch['sampler']]
            preserved.append({'node':name,'path':prop,'inputSHA256':acc_hash(doc,data,sampler['input']),'outputSHA256':acc_hash(doc,data,sampler['output'])})
        clip=anim['name'];duration=max(read_acc(doc,data,s['input'])[-1][0] for s in anim['samplers']);curves={}
        if wid in PATHS:
            curves['anim_hand_l','translation']=PATHS[wid]
            curves['anim_hand_l','rotation']=[(f,rot(z=z)) for f,z in ROLLS[wid]]
        elif wid=='m870':
            rest=doc['nodes'][names['socket_hand_l']]['translation']
            if clip=='reload_shell':
                curves['anim_hand_l','translation']=[(0,(-.08,-.18,-.015)),(.2,(-.075,-.16,-.012)),(.52,(-.035,-.08,-.025)),(.67,(-.022,-.065,-.03)),(.83,(-.06,-.12,-.015)),(1,(-.08,-.18,-.015))]
                curves['anim_hand_l','rotation']=[(0,rot(z=-.55)),(.5,rot(z=-.35)),(1,rot(z=-.55))]
            else:
                curves['anim_hand_l','translation']=[(0,(-.08,-.18,-.015)),(.22,(-.04,-.065,-.18)),(.38,(0,-.05,-.28)),(.58,(0,-.05,-.20)),(.8,rest),(1,rest)]
                curves['anim_hand_l','rotation']=[(0,rot(z=-.55)),(.3,rot()),(1,rot())]
        right=doc['nodes'][names['socket_hand_r']]['translation']
        curves['anim_hand_r','translation']=[(0,right),(1,right)]
        curves['anim_hand_r','rotation']=[(0,rot()),(1,rot())]
        if wid=='awm':
            curves['anim_hand_r','translation']=[(0,right),(.055,(.055,.01,.025)),(.12,(.055,.01,.085)),(.19,right),(.68,right),(.75,(.055,.01,.085)),(.84,(.055,.01,.025)),(.94,right),(1,right)]
            curves['anim_hand_r','rotation']=[(0,rot()),(.08,rot(x=.12,z=.45)),(.19,rot()),(.68,rot()),(.78,rot(x=.1,z=.45)),(.94,rot()),(1,rot())]
        # Pole vectors are body-space offsets from each shoulder, NOT rotating gun-space points.
        for side,sgn in [('l',-1),('r',1)]:
            curves['anim_pole_'+side,'translation']=[(0,(sgn*.25,-.35,.12)),(.18,(sgn*.27,-.36,.1)),(.4,(sgn*.28,-.31,.16)),(.68,(sgn*.25,-.34,.12)),(1,(sgn*.25,-.35,.12))]
        # (support curl, firing curl, index curl). Contact holds replace speed-based finger flutter.
        grips=[(0,(.8,.92,.45)),(.1,(.4,.92,.55)),(.16,(.82,.92,.55)),(.28,(.25,.92,.55)),(.39,(.75,.92,.55)),(.62,(.86,.92,.55)),(.72,(.4,.92,.55)),(.86,(.6,.92,.55)),(1,(.8,.92,.45))]
        if wid=='akimbo':
            grips=[(0,(.8,.92,.45)),(.16,(.8,.9,.7)),(.24,(.8,.34,.82)),(.43,(.8,.38,.82)),(.57,(.8,.9,.5)),(.69,(.8,.9,.5)),(.77,(.8,.4,.82)),(.87,(.8,.85,.6)),(1,(.8,.92,.45))]
            curves['anim_gun','translation']=[(i/60,[(.72 if k==0 else .9 if k==2 else 1)*v for k,v in enumerate(sample(doc,data,anim,names['anim_gun'],'translation',i/60))]) for i in range(61)]
        if wid=='revolver':grips=[(0,(.8,.92,.45)),(.15,(.65,.9,.6)),(.35,(.25,.88,.7)),(.58,(.75,.92,.55)),(.7,(.3,.38,.82)),(.84,(.3,.4,.82)),(1,(.8,.92,.45))]
        if wid=='m870':grips=[(0,(.6,.92,.55)),(.5,(.72,.92,.55)),(.7,(.8,.92,.55)),(1,(.6 if clip=='reload_shell' else .8,.92,.45))]
        curves['anim_grip','translation']=grips
        ti=accessor(doc,data,[[i*duration/120] for i in range(121)],'SCALAR')
        for (name,prop),keys in curves.items():
            ob=make_curve(scene,wid+'_'+clip+'_'+name+'_'+prop,keys,prop,duration);ob['game_node']=name;ob['clip']=clip;ob['space']='body offset' if 'pole' in name else 'gun local'
            values=bake_curve(scene,ob,prop,duration);ni=ensure(name)
            old=next((c for c in anim['channels'] if c['target']['node']==ni and c['target']['path']==prop),None)
            si=len(anim['samplers']);anim['samplers'].append({'input':ti,'output':accessor(doc,data,values,'VEC4' if prop=='rotation' else 'VEC3'),'interpolation':'LINEAR'})
            if old:old['sampler']=si
            else:anim['channels'].append({'sampler':si,'target':{'node':ni,'path':prop}})
        anim.setdefault('extras',{})['reloadRigVersion']=2
        report[wid]['clips'][clip]={'duration':duration,'controls':len(curves),'preservedChannels':preserved}
        scene.frame_start=1;scene.frame_end=round(duration*FPS)+1;scene.frame_set(1)
    doc.setdefault('extras',{})['reloadRigVersion']=2
    write_glb(ROOT/'content'/file,doc,data)
# Show rotation handles at their corresponding translation controllers.
    for ob in list(scene.objects):
        if ob.name.endswith('_rotation') and ob.get('game_node'):
            parent_ob=bpy.data.objects.get(ob.name[:-len('rotation')]+'translation')
            if parent_ob:ob.parent=parent_ob
    scene['runtime_note']='Gun reference + editable controls. Review final FP/TP arm solving with tools/review-reloads.mjs.'
# File contains original weapon reference actions and editable new control curves, one scene per weapon.
text=bpy.data.texts.get('EXPORT_RELOADS.py') or bpy.data.texts.new('EXPORT_RELOADS.py')
text.clear();text.write("# Open this file from its repository location; edit controller keys, then Run Script.\nfrom pathlib import Path\nimport bpy\np=Path(bpy.data.filepath).resolve().parents[3]/'tools/blender/rebuild_reload_rigs.py'\nexec(compile(p.read_text(),str(p),'exec'),{'__file__':str(p),'RELOAD_USE_EXISTING':True})\n")
bpy.context.window.scene=bpy.data.scenes['Reload_akimbo'];bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'reload_controls_v2.blend'))
(OUT/'build_report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report))
