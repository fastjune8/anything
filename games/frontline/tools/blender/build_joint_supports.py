"""Blender 4.5 / MCP: add volume-support joints to the game's TP/FP skins.
Original geometry, inverse binds, animation channels and region IDs are retained.
Only the new helper nodes and joint weights are appended to the runtime GLBs.
"""
from pathlib import Path
import bpy, json, struct, math, hashlib
from mathutils import Matrix, Quaternion, Vector
ROOT = Path(__file__).resolve().parents[2]
OUT = Path(globals().get('SUPPORT_OUT', ROOT / 'art/animations/reloads_v3'))
OUT.mkdir(parents=True, exist_ok=True)
C = Matrix.Rotation(math.pi / 2, 4, 'X')
SOURCES = globals().get('SUPPORT_SOURCES', [('tp', 'hyperfps_thirdperson_v_8', 'hyperfps_thirdperson_v_9'), ('fp', 'hyperfps_viewmodel_v_7', 'hyperfps_viewmodel_v_8')])
SPECS = globals().get('SUPPORT_SPECS', [('ShoulderSupport','UpperArm',['Shoulder']),('ElbowSupport','ForeArm',['UpperArm']),('WristSupport','Hand',['ForeArm','ForeArmTwist'])])
MARKER = globals().get('SUPPORT_MARKER', 'jointSupportVersion')
TYPES = {5121:('B',1),5123:('H',2),5125:('I',4),5126:('f',4)}
SIZES = {'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def read_glb(path):
    b=path.read_bytes();n=struct.unpack_from('<I',b,12)[0]
    return json.loads(b[20:20+n]),bytearray(b[28+n:])
def read_acc(doc,data,index):
    a=doc['accessors'][index];v=doc['bufferViews'][a['bufferView']];fmt,size=TYPES[a['componentType']];n=SIZES[a['type']]
    off=v.get('byteOffset',0)+a.get('byteOffset',0);stride=v.get('byteStride',n*size)
    return [list(struct.unpack_from('<'+fmt*n,data,off+i*stride)) for i in range(a['count'])]
def append_acc(doc,data,rows,kind,ctype=5126):
    while len(data)%4:data.append(0)
    fmt,size=TYPES[ctype];flat=[x for row in rows for x in row];off=len(data)
    data.extend(struct.pack('<'+fmt*len(flat),*flat));vi=len(doc['bufferViews']);doc['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(flat)*size})
    ai=len(doc['accessors']);doc['accessors'].append({'bufferView':vi,'componentType':ctype,'count':len(rows),'type':kind});return ai
def write_glb(path,doc,data):
    doc['buffers'][0]['byteLength']=len(data);j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*(-len(j)%4);data+=b'\0'*(-len(data)%4)
    path.write_bytes(struct.pack('<III',0x46546c67,2,28+len(j)+len(data))+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(data),0x004e4942)+data)
def matrix(values):return Matrix([values[i:i+4] for i in range(0,16,4)]).transposed()
def add_support_joints(doc,data):
    skin=doc['skins'][0];old_joints=list(skin['joints']);ibm=read_acc(doc,data,skin['inverseBindMatrices'])
    names={doc['nodes'][n]['name']:i for i,n in enumerate(old_joints)}
    specs=[]
    for side in ['Left','Right']:
        for suffix,child,parents in SPECS:
            name=side+suffix;ci=names[side+child];ni=len(doc['nodes']);ji=len(skin['joints'])
            doc['nodes'].append({'name':name,'translation':[0,0,0]});doc['nodes'][old_joints[ci]].setdefault('children',[]).append(ni)
            skin['joints'].append(ni);ibm.append(list(ibm[ci]));names[name]=ji
            specs.append({'name':name,'index':ji,'child':ci,'parents':[names[side+p] for p in parents]})
    skin['inverseBindMatrices']=append_acc(doc,data,ibm,'MAT4')
    return specs

def rewrite_support_weights(doc,data,p,specs):
    stats={spec['name']:0 for spec in specs}
    a=p['attributes']
    joints=read_acc(doc,data,a['JOINTS_0']);weights=read_acc(doc,data,a['WEIGHTS_0']);positions=read_acc(doc,data,a['POSITION'])
    for vi,(js,ws) in enumerate(zip(joints,weights)):
        values={j:w for j,w in zip(js,ws) if w>1e-7};changed=False
        for spec in specs:
            child=values.get(spec['child'],0);parent=sum(values.get(i,0) for i in spec['parents']);shared=min(child,parent)
            if shared<1e-6:continue
            values[spec['child']]-=shared
            for i in spec['parents']:
                if i in values:values[i]*=(parent-shared)/parent
            values[spec['index']]=2*shared;stats[spec['name']]+=1;changed=True
        if changed:
            pairs=sorted(((j,w) for j,w in values.items() if w>1e-7),key=lambda x:-x[1]);assert len(pairs)<=4
            total=sum(w for j,w in pairs);pairs=[(j,w/total) for j,w in pairs]+[(0,0)]*(4-len(pairs))
            joints[vi]=[j for j,w in pairs];weights[vi]=[w for j,w in pairs]
    a['JOINTS_0']=append_acc(doc,data,joints,'VEC4',5123);a['WEIGHTS_0']=append_acc(doc,data,weights,'VEC4')
    return positions,joints,weights,stats

report={}
for action in list(bpy.data.actions):
    if action.name.startswith('RuntimeReload_'):bpy.data.actions.remove(action)
for view,source,dest in SOURCES:
    doc,data=read_glb(ROOT/'content/characters'/f'{source}.glb');source_hash=hashlib.sha256(data).hexdigest()
    specs=add_support_joints(doc,data);skin=doc['skins'][0];ibm=read_acc(doc,data,skin['inverseBindMatrices'])
    scene_name='JointSupport_'+view
    old=bpy.data.scenes.get(scene_name)
    if old:
        for ob in list(old.objects):bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.scenes.remove(old)
    scene=bpy.data.scenes.new(scene_name);bpy.context.window.scene=scene;scene.render.fps=30
    arm=bpy.data.armatures.new(view+'_armature');rig=bpy.data.objects.new(view+'_game_rig',arm);scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active=rig;rig.select_set(True);rig.show_in_front=True;bpy.ops.object.mode_set(mode='EDIT')
    node_to_bone={}
    for i,n in enumerate(skin['joints']):
        name=doc['nodes'][n]['name'];bone=arm.edit_bones.new(name);bone.length=.035 if 'Support' in name else .07;bone.matrix=C@matrix(ibm[i]).inverted();node_to_bone[n]=bone
    for n,bone in node_to_bone.items():
        parent=next((i for i,v in enumerate(doc['nodes']) if n in v.get('children',[])),None)
        if parent in node_to_bone:bone.parent=node_to_bone[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    support_collection=arm.collections.new('Joint volume supports')
    for spec in specs:
        bone=arm.bones[spec['name']];support_collection.assign(bone);bone.color.palette='THEME03'
    stats={s['name']:0 for s in specs};mesh_objects=[]
    for mi,mesh in enumerate(doc['meshes']):
        for pi,p in enumerate(mesh['primitives']):
            a=p['attributes']
            if 'JOINTS_0' not in a:continue
            positions,joints,weights,changed=rewrite_support_weights(doc,data,p,specs)
            for name,count in changed.items():stats[name]+=count
            inds=[v[0] for v in read_acc(doc,data,p['indices'])];faces=[inds[i:i+3] for i in range(0,len(inds),3)]
            geometry=bpy.data.meshes.new(view+'_skin');geometry.from_pydata([C@Vector(v) for v in positions],[],faces);geometry.update()
            obj=bpy.data.objects.new(f'{view}_Skin_{mi}_{pi}',geometry);scene.collection.objects.link(obj);mesh_objects.append(obj)
            for poly in geometry.polygons:poly.use_smooth=True
            groups=[obj.vertex_groups.new(name=doc['nodes'][n]['name']) for n in skin['joints']]
            for vi,(js,ws) in enumerate(zip(joints,weights)):
                for j,w in zip(js,ws):
                    if w>1e-7:groups[j].add([vi],w,'REPLACE')
            if '_REGION' in a:
                region=geometry.attributes.new('_REGION','FLOAT','POINT')
                for i,row in enumerate(read_acc(doc,data,a['_REGION'])):region.data[i].value=row[0]
            mod=obj.modifiers.new('Game linear skinning','ARMATURE');mod.object=rig;mod.use_deform_preserve_volume=False
            obj.parent=rig
    for bone in rig.pose.bones:bone.rotation_mode='QUATERNION'
    scene['runtime']='Helper rotations are driven after IK in charik.driveJointSupports.'
    doc.setdefault('extras',{})[MARKER]=1
    write_glb(ROOT/'content/characters'/f'{dest}.glb',doc,data)
    report[view]={'source':source,'output':dest,'sourceBinarySHA256':source_hash,'helpers':stats,'vertices':sum(len(o.data.vertices) for o in mesh_objects)}
# Current garment fixtures share the complete production skeleton and weights.
# Their meshes/materials/bind poses stay intact, including the non-arm pieces.
fixture_dir=ROOT/'tests/fixtures/garment/content/wearables'
for file in ['tactical_jacket_001_v_3.glb','tactical_jacket_001_v_3_fp.glb','tactical_pants_001_v_3.glb','tactical_gloves_001_v_3.glb','tactical_gloves_001_v_3_fp.glb','tactical_boots_001_v_3.glb']:
    path=fixture_dir/file;doc,data=read_glb(path)
    if doc.get('extras',{}).get(MARKER)==1:continue
    specs=add_support_joints(doc,data)
    for mesh in doc['meshes']:
        for primitive in mesh['primitives']:
            if 'JOINTS_0' in primitive['attributes']:rewrite_support_weights(doc,data,primitive,specs)
    doc.setdefault('extras',{})[MARKER]=1;write_glb(path,doc,data)

# The runtime driver is authoritative. The Blender file is a rest/weight review
# source; runtime pose samples can be baked into it by the audit tool.
bpy.context.window.scene=bpy.data.scenes['JointSupport_tp']
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'joint_support_rig.blend'))
(OUT/'joint_support_report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
