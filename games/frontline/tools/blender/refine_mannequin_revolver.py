"""Run through Blender MCP after retarget_mannequin.py.
Keep the six-round insertion and 1.8s timing; add physical opening/closing contact
and withdraw the loader along the cylinder axis before moving it aside.
"""
from pathlib import Path
import bpy, json, zipfile
from mathutils import Vector
ROOT=Path(__file__).resolve().parents[2]
source=ROOT/'tools/blender/build_compact_reloads.py'
scope={'__file__':str(source)}
exec(compile(source.read_text().split('registry=json.loads')[0],str(source),'exec'),scope)
read_glb,read_acc,accessor,write_glb,make_curve,bake_curve,xyz,xyzw,profile,scalar=[scope[k] for k in
    ['read_glb','read_acc','accessor','write_glb','make_curve','bake_curve','xyz','xyzw','profile','scalar']]
OUT=ROOT/'art/animations/reloads_v7';OUT.mkdir(parents=True,exist_ok=True)
models=json.loads((ROOT/'content/models.json').read_text())
file=next(m['file'] for m in models if m['id']=='pt_viper_v_8')
archive=OUT/'source_revolver.zip'
if not archive.exists():
    with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as z:z.write(ROOT/'content'/file,file)
with zipfile.ZipFile(archive) as z:doc,data=read_glb(z.read(file))
names={n.get('name'):i for i,n in enumerate(doc['nodes'])}
old=bpy.data.scenes.get('MannequinRevolver')
if old:
    for ob in list(old.objects):bpy.data.objects.remove(ob,do_unlink=True)
    bpy.data.scenes.remove(old)
scene=bpy.data.scenes.new('MannequinRevolver');bpy.context.window.scene=scene;scene.render.fps=60
anim=next(a for a in doc['animations'] if a['name']=='reload')
duration=max(read_acc(doc,data,s['input'])[-1][0] for s in anim['samplers'])
times=accessor(doc,data,[[i*duration/120] for i in range(121)],'SCALAR')
def replace(name,prop,values):
    ni=names[name];si=len(anim['samplers']);anim['samplers'].append({'input':times,'output':accessor(doc,data,values,'VEC4' if prop=='rotation' else 'VEC3'),'interpolation':'LINEAR'})
    ch=next(c for c in anim['channels'] if c['target']=={'node':ni,'path':prop});ch['sampler']=si
def curve(name,prop,keys):
    ob=make_curve(scene,'mannequin_revolver_'+name+'_'+prop,keys,prop,duration)
    values=bake_curve(scene,ob,prop,duration);replace(name,prop,values);return values
def rotations(keys):return [(f,xyzw(q)) for f,q in keys]
rest=Vector(doc['nodes'][names['anim_hand_l']]['translation']);restq=xyz(y=.15,z=.10)
curve('anim_gun','translation',[(0,(0,0,0)),(.20,(-.015,.020,0)),(.35,(-.018,.024,0)),(.72,(-.018,.024,0)),(.92,(0,0,0)),(1,(0,0,0))])
curve('anim_gun','rotation',rotations([(0,xyz()),(.20,xyz(x=.25,y=-.08,z=-.12)),(.32,xyz(x=.28,y=-.12,z=-.14)),(.72,xyz(x=.28,y=-.12,z=-.14)),(.94,xyz()),(1,xyz())]))
curve('part_crane','rotation',rotations([(0,xyz()),(.10,xyz()),(.21,xyz(z=1.5)),(.78,xyz(z=1.5)),(.87,xyz()),(1,xyz())]))
opened=xyz(z=1.5);crane=Vector(doc['nodes'][names['part_crane']]['translation']);cy=Vector(doc['nodes'][names['part_cylinder']]['translation'])
center=crane+opened@cy;seat=center+Vector((0,0,.023));pickup=Vector((-.115,-.14,.115))
# Dense scalar interpolation guarantees zero sideways drift during seating and
# axial withdrawal; Bezier control handles otherwise bow this critical segment.
keys=[(0,pickup),(.31,pickup),(.39,center+Vector((-.04,-.02,.12))),(.45,center+Vector((0,0,.08))),(.56,seat),(.60,seat),(.67,center+Vector((0,0,.10))),(.73,pickup),(1,pickup)]
def smooth_path(f):
    for (a,p),(b,q) in zip(keys,keys[1:]):
        if f<=b:return p.lerp(q,scalar(f,[(a,0),(b,1)]))
    return keys[-1][1]
replace('part_speedloader','translation',[list(smooth_path(i/120)) for i in range(121)])
curve('part_speedloader','rotation',rotations([(0,opened),(.70,opened),(1,opened)]))
curve('anim_hand_l','translation',[(0,rest),(.08,(-.045,-.035,.012)),(.22,(-.06,-.02,.035)),(.30,pickup),(.45,center+Vector((-.02,-.035,.075))),(.60,center+Vector((-.02,-.035,.04))),(.72,pickup),(.77,center+Vector((-.02,0,.004))),(.88,(-.025,-.025,.02)),(.97,rest),(1,rest)])
curve('anim_hand_l','rotation',rotations([(0,restq),(.10,xyz(y=.20,z=.08)),(.25,xyz(y=.25,z=.1)),(.37,xyz(y=.30,z=.1)),(.70,xyz(y=.30,z=.1)),(.77,xyz(y=.2,z=.08)),(.90,restq),(1,restq)]))
contact=doc['nodes'][names['anim_contact_l']].setdefault('extras',{})
contact['additionalTargets']={'y':{'target':'part_cylinder','point':[-.021,0,.004],'effector':'palm'}}
pinch=[(0,0),(.27,0),(.33,1),(.67,1),(.73,0),(1,0)]
brace=[(0,0),(.02,0),(.07,1),(.22,1),(.26,0),(.73,0),(.75,1),(.89,1),(.94,0),(1,0)]
replace('anim_contact_l','translation',[[scalar(i/120,pinch),scalar(i/120,brace),0] for i in range(121)])
replace('anim_round_visibility','translation',[[scalar(i/120,[(0,0),(.29,0),(.32,1),(.73,1),(.77,0),(1,0)]),scalar(i/120,[(0,1),(.55,1),(.57,0),(1,0)]),scalar(i/120,[(0,1),(.22,1),(.27,0),(.55,0),(.57,1),(1,1)])] for i in range(121)])
stages=[(0,'support'),(.10,'hook'),(.21,'hook'),(.29,'pinch'),(.69,'pinch'),(.77,'hook'),(.87,'hook'),(.97,'support'),(1,'support')]
for bone in profile('support'):
    curve('anim_finger_l_'+bone,'rotation',[(f,xyzw(profile(p)[bone])) for f,p in stages])
for k,bend in enumerate([.15,.2,.08],1):
    normal=profile('pistol')['Index'+str(k)];safe=xyz(x=-bend,z=.075 if k==1 else 0)
    curve('anim_finger_r_Index'+str(k),'rotation',rotations([(0,normal),(.12,safe),(.88,safe),(1,normal)]))
doc.setdefault('extras',{})['mannequinReloadVersion']=1
anim.setdefault('extras',{})['mannequinReloadVersion']=1
write_glb(ROOT/'content'/file,doc,data)
scene.frame_end=round(duration*60)+1;scene.frame_set(1)
scene['note']='Mannequin controls; six rounds seat together. Cylinder palm contacts use anim_contact_l.y.'
report={'file':file,'duration':duration,'character':'mannequin_v2','brace':brace,'pinch':pinch,'leftStages':stages,'straightWithdrawal':[.60,.67]}
(OUT/'revolver_build_report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report))
