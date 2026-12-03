"""Author a supported -> grasped -> extracted -> replaced -> seated reload in Blender.
Run through Blender MCP after build_reload_fingers.py. Times stay gameplay-compatible.
"""
from pathlib import Path
import bpy, json, zipfile, copy
from mathutils import Vector, Quaternion, Matrix
from bpy_extras import anim_utils
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT/'art/animations/reloads_v5'
OUT.mkdir(parents=True, exist_ok=True)
helpers = ROOT/'tools/blender/rebuild_reload_rigs.py'
scope={'__file__':str(helpers)}
exec(compile(helpers.read_text().split('archive=zipfile.ZipFile')[0],str(helpers),'exec'),scope)
read_glb,read_acc,sample,accessor,write_glb,make_curve,bake_curve=[scope[k] for k in ['read_glb','read_acc','sample','accessor','write_glb','make_curve','bake_curve']]
registry=json.loads((ROOT/'content/models.json').read_text())
weapons=json.loads((ROOT/'content/weapons.json').read_text())
files={w['id']:next(m['file'] for m in registry if m['id']==w['model']) for w in weapons if w['id'] in ('ar','mp5','awm','m249')}
archive_path=OUT/'source_guns.zip'
if not archive_path.exists():
    with zipfile.ZipFile(archive_path,'w',zipfile.ZIP_DEFLATED) as z:
        for file in files.values():z.write(ROOT/'content'/file,file)
archive=zipfile.ZipFile(archive_path)
def smooth(f,keys):
    for (a,x),(b,y) in zip(keys,keys[1:]):
        if f<=b:
            t=max(0,min(1,(f-a)/(b-a)));return x+(y-x)*t*t*(3-2*t)
    return keys[-1][1]
def xyz(x=0,y=0,z=0):return Quaternion((1,0,0),x)@Quaternion((0,1,0),y)@Quaternion((0,0,1),z)
def xyzw(q):return [q.x,q.y,q.z,q.w]
# Hand X spans the four knuckles along the magazine; palm faces the left side,
# fingertips fold around the front edge and the thumb opposes behind it.
hand_q=Matrix(((0,0,-1),(1,0,0),(0,-1,0))).to_quaternion()
socket_q=Quaternion((.5,-.5,-.5,.5))
grip_q=hand_q@socket_q
report={}
for wid,file in files.items():
    doc,data=read_glb(archive.read(file));names={n.get('name'):i for i,n in enumerate(doc['nodes'])}
    anim=next(a for a in doc['animations'] if a['name']=='reload')
    duration=max(read_acc(doc,data,s['input'])[-1][0] for s in anim['samplers'])
    scene_name='MagazineReload_'+wid
    old=bpy.data.scenes.get(scene_name)
    if old:
        for ob in list(old.objects):bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.scenes.remove(old)
    scene=bpy.data.scenes.new(scene_name);bpy.context.window.scene=scene;scene.render.fps=60
    ni=names['part_mag'];rest=Vector(doc['nodes'][ni]['translation'])
    first=.18 if wid=='mp5' else .20 if wid=='m249' else .15 if wid=='awm' else .17
    pull=first+.06
    seat=.67 if wid=='mp5' else .64 if wid=='awm' else .62 if wid=='m249' else .68
    release=seat+.055
    # The old magazine remains in the closed hand all the way to the exchange
    # point. Only at the low pickup point do fingers release and close again.
    held=[(0,0),(first-.06,0),(first,1),(.325,1),(.355,0),(.385,0),(.425,1),(release,1),(release+.045,0),(1,0)]
    closure=[(0,0),(first-.055,0),(first-.008,1),(.33,1),(.365,0),(.382,0),(.415,1),(release,1),(release+.04,0),(1,0)]
    low=Vector((-.14,-.33,-.025)) if wid!='m249' else Vector((-.19,-.31,-.03))
    pickup=low+Vector((-.045,-.035,.025))
    keys=[(0,rest),(pull,rest),(pull+.065,rest+Vector((-.008,-.11,.005))),(.325,low),(.345,low),(.385,pickup),(.425,pickup),(.53,rest+Vector((-.025,-.14,.02))),(seat-.055,rest+Vector((0,-.055,0))),(seat,rest),(1,rest)]
    # A restrained magazine tilt during transport, straight before insertion.
    rkeys=[(0,xyzw(Quaternion())),(pull,xyzw(Quaternion())),(.325,xyzw(xyz(x=.12,z=-.18))),(.425,xyzw(xyz(x=.12,z=-.18))),(.53,xyzw(xyz(x=.06,z=-.09))),(seat-.055,xyzw(Quaternion())),(1,xyzw(Quaternion()))]
    positions=bake_curve(scene,make_curve(scene,wid+'_mag_position',keys,'translation',duration),'translation',duration)
    rotations=bake_curve(scene,make_curve(scene,wid+'_mag_rotation',rkeys,'rotation',duration),'rotation',duration)
    times=accessor(doc,data,[[i*duration/120] for i in range(121)],'SCALAR')
    def replace(name,prop,values):
        si=len(anim['samplers']);anim['samplers'].append({'input':times,'output':accessor(doc,data,values,'VEC4' if prop=='rotation' else 'VEC3'),'interpolation':'LINEAR'})
        ch=next((c for c in anim['channels'] if c['target']=={'node':names[name],'path':prop}),None)
        if ch:ch['sampler']=si
        else:anim['channels'].append({'sampler':si,'target':{'node':names[name],'path':prop}})
    # Depth differs per magazine. Use the palm contact center, not its tip.
    center=Vector((0,-.108,-.012)) if wid=='ar' else Vector((0,-.104,-.006)) if wid=='mp5' else Vector((0,-.042,0))
    target_q=grip_q
    anchor=center+(hand_q@Vector((.006,-.013,.009)))/.9
    if wid=='m249':
        # This box is held underneath rather than squeezed like a narrow magazine.
        anchor=Vector((.025,-.145,.015));target_q=xyz(z=-.4)
    hp=[];hq=[]
    for i in range(121):
        f=i/120;p=Vector(sample(doc,data,anim,names['anim_hand_l'],'translation',f));q0=sample(doc,data,anim,names['anim_hand_l'],'rotation',f);q=Quaternion((q0[3],*q0[:3]))
        mq=Quaternion((rotations[i][3],*rotations[i][:3]));target=Vector(positions[i])+mq@anchor
        # Keep the exchange reachable instead of allowing a detached palm to
        # wander while the magazine swaps offscreen at the belt.
        carry=smooth(f,[(0,0),(first,1),(release,1),(release+.05,0),(1,0)])
        turn=smooth(f,[(0,0),(first-.045,1),(release,1),(release+.05,0),(1,0)])
        hp.append(list(p.lerp(target,carry)));hq.append(xyzw(q.slerp(mq@target_q,turn)))
    replace('part_mag','translation',positions);replace('part_mag','rotation',rotations)
    replace('anim_hand_l','translation',hp);replace('anim_hand_l','rotation',hq)
    make_curve(scene,wid+'_left_hand_position',list(zip([i/120 for i in range(121)],hp)),'translation',duration)
    make_curve(scene,wid+'_left_hand_rotation',list(zip([i/120 for i in range(121)],hq)),'rotation',duration)
    # Hide the swapped prop only while the hand releases at the low exchange.
    visibility=[smooth(i/120,[(0,1),(.337,1),(.345,0),(.385,0),(.395,1),(1,1)]) for i in range(121)]
    # A separate released magazine makes the exchange readable: the discarded
    # prop falls away while a new one is retrieved a little farther left.
    def clone_node(index):
        node=copy.deepcopy(doc['nodes'][index]);node['name']='discarded_'+node.get('name','mag')
        children=node.pop('children',[]);new=len(doc['nodes']);doc['nodes'].append(node)
        if children:node['children']=[clone_node(c) for c in children]
        return new
    dropped=clone_node(ni);names['discarded_part_mag']=dropped
    mag_parent=next((n for n in doc['nodes'] if ni in n.get('children',[])),None)
    (mag_parent.setdefault('children',[]) if mag_parent else doc['scenes'][doc.get('scene',0)].setdefault('nodes',[])).append(dropped)
    dp=[];dq=[];ds=[]
    for i in range(121):
        f=i/120;t=max(0,(f-.34)*duration);p=low+Vector((-.13*t,-.16*t-4.9*t*t,.06*t))
        dp.append(list(p));dq.append(xyzw(xyz(x=.12+t*.8,z=-.18-t*1.1)))
        ds.append(smooth(f,[(0,0),(.337,0),(.345,1),(.65,1),(.67,0),(1,0)]))
    replace('discarded_part_mag','translation',dp);replace('discarded_part_mag','rotation',dq)
    for finger in ['Thumb','Index','Middle','Ring','Little']:
        fi=['Index','Middle','Ring','Little'].index(finger) if finger!='Thumb' else -1
        for k in range(1,4):
            name='anim_finger_l_'+finger+str(k);values=[]
            for i in range(121):
                f=i/120;v=sample(doc,data,anim,names[name],'rotation',f);q=Quaternion((v[3],*v[:3]));w=smooth(f,closure)
                if wid=='m249':closed=xyz(x=-([.92+max(fi,0)*.075,1.02,.52][k-1]),z=[.065,.015,-.025,-.075][fi] if k==1 and fi>=0 else 0) if finger!='Thumb' else xyz(*([-.12,-.40,1.00] if k==1 else [-.26,0,0] if k==2 else [-.18,0,0]))
                elif finger=='Thumb':closed=xyz(*([-.16,-.42,.84] if k==1 else [-.36,0,0] if k==2 else [-.24,0,0]))
                else:closed=xyz(x=-([.62+fi*.045,1.32+fi*.025,.65+fi*.025][k-1]),z=[.065,.015,-.025,-.075][fi] if k==1 else 0)
                # Opening occurs only to approach/release, never while carrying.
                if first-.05 < f < release+.04:
                    opened=xyz(x=-([.22+max(fi,0)*.045,.28,.16][k-1])) if finger!='Thumb' else xyz(*([-.07,-.15,.18] if k==1 else [-.16,0,0]))
                    q=opened.slerp(closed,w)
                values.append(xyzw(q))
            replace(name,'rotation',values)
            make_curve(scene,wid+'_'+name,list(zip([i/120 for i in range(121)],values)),'rotation',duration)
    parent=next((n for n in doc['nodes'] if names['anim_grip'] in n.get('children',[])),None)
    contact=len(doc['nodes']);names['anim_mag_contact']=contact;doc['nodes'].append({'name':'anim_mag_contact','extras':{'kind':'magazine','anchor':list(anchor),'stages':{'grasp':first,'extract':pull,'exchange':.365,'newGrip':.425,'seat':seat,'release':release}}})
    (parent.setdefault('children',[]) if parent else doc['scenes'][doc.get('scene',0)].setdefault('nodes',[])).append(contact)
    replace('anim_mag_contact','translation',[[smooth(i/120,held),0,0] for i in range(121)])
    vis=len(doc['nodes']);names['anim_mag_visibility']=vis;doc['nodes'].append({'name':'anim_mag_visibility','translation':[1,0,0]})
    (parent.setdefault('children',[]) if parent else doc['scenes'][doc.get('scene',0)].setdefault('nodes',[])).append(vis)
    replace('anim_mag_visibility','translation',[[visibility[i],ds[i],0] for i in range(121)])
    anim.setdefault('extras',{})['magazineReloadVersion']=2;doc.setdefault('extras',{})['magazineReloadVersion']=2
    write_glb(ROOT/'content'/file,doc,data)
    bpy.ops.import_scene.gltf(filepath=str(ROOT/'content'/file))
    for ob in scene.objects:
        # glTF has no visibility track. Mirror the game's controller in the
        # Blender reference only; these scale keys never overwrite game parts.
        visibility_keys=None
        if ob.name=='part_mag':visibility_keys=[(0,1),(.34,.00001),(.39,1),(1,1)]
        elif ob.name=='discarded_part_mag':visibility_keys=[(0,.00001),(.34,1),(.66,.00001),(1,.00001)]
        if visibility_keys:
            for f,scale in visibility_keys:
                ob.scale=(scale,)*3;ob.keyframe_insert('scale',frame=1+f*duration*60)
            cb=anim_utils.action_get_channelbag_for_slot(ob.animation_data.action,ob.animation_data.action_slot)
            for fc in cb.fcurves:
                if fc.data_path=='scale':
                    for key in fc.keyframe_points:key.interpolation='CONSTANT'
        if not ob.name.startswith(wid+'_'):ob.name='magref_'+wid+'_'+ob.name
    scene.frame_end=round(duration*60)+1;scene.frame_set(1)
    report[wid]={'file':file,'duration':duration,'grasp':first,'extract':pull,'exchange':.365,'newGrip':.425,'seat':seat,'release':release,'anchor':list(anchor)}
bpy.context.window.scene=bpy.data.scenes['MagazineReload_ar']
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'magazine_reload.blend'),compress=True)
(OUT/'build_report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report))
