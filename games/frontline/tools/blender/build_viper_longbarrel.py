"""Build the reference-shaped Viper v9, retaining the v8 reload rig byte for byte.

Blender 4.5+: blender -b --python tools/blender/build_viper_longbarrel.py
Optional: -- --blend /absolute/path/viper.blend
The model is visual game art. Dimensions are game-space proportions.
"""
import bpy
import json
import math
import struct
import sys
from pathlib import Path
from mathutils import Matrix, Vector, Quaternion

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'content/guns/pt_viper_v_8.glb'
DEST = ROOT / 'content/guns/pt_viper_v_9.glb'

def read_glb(path):
    raw = path.read_bytes()
    size = struct.unpack_from('<I', raw, 12)[0]
    return json.loads(raw[20:20+size]), bytearray(raw[28+size:])

doc, data = read_glb(SOURCE)
names = {n.get('name'): i for i, n in enumerate(doc['nodes'])}
parents = {c: i for i, n in enumerate(doc['nodes']) for c in n.get('children', [])}

def world(i):
    n = doc['nodes'][i]
    if 'matrix' in n:
        local = Matrix([n['matrix'][k:k+4] for k in range(0, 16, 4)]).transposed()
    else:
        q = n.get('rotation', [0, 0, 0, 1])
        local = Matrix.LocRotScale(Vector(n.get('translation', [0, 0, 0])),
            Quaternion((q[3], *q[:3])), Vector(n.get('scale', [1, 1, 1])))
    return world(parents[i]) @ local if i in parents else local

# glTF Y-up to/from Blender Z-up.
C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
bpy.ops.wm.read_factory_settings(use_empty=True)
materials = {}
for m in doc['materials']:
    mat = bpy.data.materials.new(m['name'])
    mat.diffuse_color = m.get('pbrMetallicRoughness', {}).get('baseColorFactor', [1, 1, 1, 1])
    materials[m['name']] = mat
groups = {}

def finish(ob, name, material, bevel=0):
    ob.name = name
    ob.data.materials.append(materials[material])
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if bevel:
        mod = ob.modifiers.new('Single chamfer', 'BEVEL')
        mod.width = bevel; mod.segments = 1
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for p in ob.data.polygons: p.use_smooth = False
    groups.setdefault(name, []).append(ob)
    return ob

def box(name, center, size, mat, bevel=.0006):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    ob = bpy.context.object; ob.scale = size
    return finish(ob, name, mat, bevel)

def profile(name, yz, width, mat, bevel=.0006, x=0):
    v = [(x+s*width/2, y, z) for s in (-1, 1) for y,z in yz]
    n = len(yz)
    faces = [tuple(reversed(range(n))), tuple(range(n, n*2))]
    faces += [(i, (i+1)%n, (i+1)%n+n, i+n) for i in range(n)]
    mesh = bpy.data.meshes.new(name); mesh.from_pydata(v, [], faces); mesh.update()
    ob = bpy.data.objects.new(name, mesh); bpy.context.collection.objects.link(ob)
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
    # The profile winding varies; make all closed volumes consistent.
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    return finish(ob, name, mat, bevel)

def cylinder(name, center, radius, depth, mat, axis='Y', sides=12, bevel=0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=depth, location=center)
    ob = bpy.context.object
    if axis == 'Y': ob.rotation_euler.x = math.pi/2
    if axis == 'X': ob.rotation_euler.y = math.pi/2
    return finish(ob, name, mat, bevel)

def ring(name, y, z, outer, inner, depth, mat, sides=12):
    vertices=[]
    for yy, r in [(y-depth/2, outer), (y+depth/2, outer), (y-depth/2, inner), (y+depth/2, inner)]:
        vertices += [(r*math.cos(i*math.tau/sides), yy, z+r*math.sin(i*math.tau/sides)) for i in range(sides)]
    faces=[]
    for i in range(sides):
        j=(i+1)%sides
        faces.extend([(i,j,sides+j,sides+i), (2*sides+j,2*sides+i,3*sides+i,3*sides+j),
                      (j,i,2*sides+i,2*sides+j), (sides+i,sides+j,3*sides+j,3*sides+i)])
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(vertices,[],faces);mesh.update()
    ob=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(ob)
    bpy.ops.object.select_all(action='DESELECT');ob.select_set(True);bpy.context.view_layer.objects.active=ob
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
    return finish(ob,name,mat)

# Long, broad barrel with a continuous lower shroud and a narrow top rib.
cylinder('barrel', (0,.143,0), .0107, .202, 'metal', bevel=.0004)
profile('ejector_shroud',[(.043,.004),(.245,.004),(.245,-.023),(.236,-.028),(.056,-.028),(.043,-.021)], .022, 'body', .0013)
box('vent_rib',(0,.145,.0109),(.009,.198,.0062),'body',.00055)
for y in [.066,.103,.140,.177,.214]:
    box('rib_vents',(0,y,.011),(.0095,.022,.0021),'dark',.0002)
# Subtle dark inset along the underlug, distinct from the large painted face.
for side in [-1,1]:
    box('grooves',(side*.01115,.153,-.014),(.0005,.161,.002),'body2',.0002)
    box('core_frame',(side*.0114,.073,-.014),(.001,.028,.006),'dark',.0004)
    box('core_strip',(side*.012,.073,-.014),(.0005,.023,.0025),'core',.0002)
ring('muzzle_crown',.2457,0,.0108,.005, .002,'metal')
cylinder('barrel',(0,.24595,0),.00495,.0003,'dark')

# Open cylinder window: lower frame, top strap and rear shoulder.
profile('frame_lower',[(-.027,.008),(-.009,.012),(-.002,.005),(-.002,-.028),(.042,-.030),(.050,-.033),(.045,-.041),(.000,-.043),(-.022,-.056),(-.039,-.043)], .019, 'body', .001)
profile('frame_front',[(.041,.009),(.051,.009),(.053,-.028),(.046,-.035),(.039,-.030)],.021,'body',.0008)
profile('top_strap',[(-.025,.009),(-.016,.014),(.049,.014),(.052,.008),(-.022,.006)],.018,'body',.0005)
profile('recoil_shield',[(-.009,.006),(.001,.006),(.004,-.002),(.003,-.027),(-.005,-.032),(-.012,-.026)],.030,'body2',.001)
for side in [-1,1]:
    profile('grooves',[(-.028,-.015),(-.012,-.008),(-.004,-.015),(-.007,-.032),(-.025,-.044),(-.032,-.036)],.0005,'body2',.0002,x=side*.0098)

# A black, raked grip with three visible finger scallops and broad flat cheeks.
grip=[(-.027,-.032),(-.041,-.028),(-.055,-.044),(-.063,-.068),(-.074,-.101),(-.070,-.112),(-.040,-.115),
      (-.031,-.110),(-.028,-.103),(-.030,-.098),(-.023,-.093),(-.021,-.086),(-.024,-.081),
      (-.017,-.075),(-.015,-.069),(-.019,-.063),(-.014,-.057),(-.015,-.051),(-.024,-.047)]
profile('grip',grip,.029,'dark',.0016)
for side in [-1,1]:
    profile('grip_groove',[(-.036,-.045),(-.043,-.047),(-.060,-.099),(-.056,-.105),(-.040,-.106),(-.029,-.075)],.0007,'metal',.00045,x=side*.0146)
    # Recessed rubber panel overlay leaves a slim, stepped graphite perimeter.
    profile('grip_groove',[(-.037,-.049),(-.041,-.051),(-.056,-.098),(-.053,-.102),(-.042,-.103),(-.033,-.076)],.0006,'dark',.0003,x=side*.0151)
profile('grip_cap',[(-.073,-.108),(-.069,-.114),(-.041,-.117),(-.032,-.111)],.027,'dark',.0006)
# A small badge ties the black grip back to the game's skill-core language.
for side in [-1,1]:
    cylinder('core_frame_grip',(side*.0155,-.041,-.063),.0047,.0013,'body2','X',6)
    cylinder('core_grip',(side*.0163,-.041,-.063),.0025,.0008,'core','X',6)

# Rounded, faceted guard with an open center (not a filled rectangle).
outer=[(-.018,-.039),(-.014,-.053),(-.007,-.061),(.007,-.064),(.022,-.060),(.029,-.051),(.031,-.039)]
inner=[(-.012,-.040),(-.010,-.050),(-.004,-.055),(.007,-.058),(.019,-.054),(.023,-.048),(.025,-.040)]
for i in range(len(outer)-1):
    profile('trigger_guard',[outer[i],outer[i+1],inner[i+1],inner[i]],.008,'body',.00035)
profile('trigger',[(.002,-.038),(.007,-.039),(.008,-.045),(.005,-.051),(.001,-.054),(-.001,-.052),(.003,-.046)],.004,'metal',.00025)
profile('part_bolt',[(-.018,.000),(-.024,.003),(-.031,.011),(-.038,.016),(-.036,.018),(-.028,.016),(-.020,.011),(-.016,.006)],.006,'metal',.0005)
profile('cylinder_latch',[(-.018,-.001),(-.009,-.001),(-.007,-.005),(-.010,-.008),(-.020,-.007)],.002,'metal',.0003,x=-.011)
box('marker_accent',(.011,-.017,-.009),(.001,.007,.0025),'accent',.0002)

# Cylinder stays at the existing animation pivot. Long recessed flutes are
# actual faceted geometry, so they read from either side and in silhouette.
segments=60
verts=[]
for y in [-.002,.002,.030,.036,.040]:
    for i in range(segments):
        a=i*math.tau/segments
        phase=(i%10)/10
        inset=.0024*max(0,math.cos((phase-.5)*math.tau)) if .002<=y<=.030 else 0
        r=.0192-inset
        if y in [-.002,.040]:r-=.0007
        verts.append((r*math.cos(a),y,-.0115+r*math.sin(a)))
faces=[]
for k in range(4):
    for i in range(segments):
        j=(i+1)%segments;faces.append((k*segments+i,k*segments+j,(k+1)*segments+j,(k+1)*segments+i))
faces += [tuple(reversed(range(segments))),tuple(range(4*segments,5*segments))]
mesh=bpy.data.meshes.new('Fluted cylinder');mesh.from_pydata(verts,[],faces);mesh.update()
ob=bpy.data.objects.new('cylinder',mesh);bpy.context.collection.objects.link(ob)
bpy.ops.object.select_all(action='DESELECT');ob.select_set(True);bpy.context.view_layer.objects.active=ob
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
finish(ob,'cylinder','metal')
for y in [.001,.0375]:ring('cylinder_flutes',y,-.0115,.0193,.0176,.0015,'body2',30)
# Keep the original front/rear chamber faces, loader, rounds, crane and ejector.

# Tall front blade and notched rear sight share exactly the ADS sightline.
profile('part_irons_front',[(.229,.014),(.235,.024),(.242,.024),(.243,.014)],.0034,'dark',.0003)
box('part_irons_front_dot',(0,.2347,.0225),(.0017,.0005,.0016),'accent',.0001)
for side in [-1,1]:box('part_irons_rear',(side*.004,-.015,.021),(.0036,.008,.007),'dark',.0003)
box('part_irons_rear',(0,-.015,.0178),(.0115,.008,.002),'dark',.0003)

def accessor(values, kind, component=5126, target=None):
    width={'SCALAR':1,'VEC3':3,'VEC4':4}[kind]
    while len(data)%4:data.append(0)
    start=len(data);fmt='<'+str(width)+{5126:'f',5125:'I',5123:'H'}[component]
    for row in values:data.extend(struct.pack(fmt,*row))
    vi=len(doc['bufferViews']);view={'buffer':0,'byteOffset':start,'byteLength':len(data)-start}
    if target:view['target']=target
    doc['bufferViews'].append(view)
    a={'bufferView':vi,'componentType':component,'count':len(values),'type':kind}
    if kind=='VEC3':a.update(min=[min(v[k] for v in values) for k in range(3)],max=[max(v[k] for v in values) for k in range(3)])
    doc['accessors'].append(a);return len(doc['accessors'])-1

# Replace only exterior meshes. Transform each replacement into its original
# node's local frame, retaining all hierarchy, pivots and animation channels.
preserve={'crane_arm','cylinder_chambers','ejector_rod'}
for n in doc['nodes'][:41]:
    if 'mesh' in n and n['name'] not in preserve:n.pop('mesh')
material_ids={m['name']:i for i,m in enumerate(doc['materials'])}
for name,objects in groups.items():
    ni=names[name];local=world(ni).inverted()@C;normal_matrix=local.to_3x3().inverted().transposed()
    buckets={}
    for ob in objects:
        ob.data.calc_loop_triangles()
        for tri in ob.data.loop_triangles:
            mat=ob.data.materials[tri.material_index].name
            bucket=buckets.setdefault(mat,{'pos':[],'normal':[],'indices':[],'lookup':{}})
            normal=(normal_matrix@tri.normal).normalized()
            for vi in tri.vertices:
                p=local@ob.data.vertices[vi].co
                key=tuple(round(v,8) for v in (*p,*normal))
                if key not in bucket['lookup']:
                    bucket['lookup'][key]=len(bucket['pos']);bucket['pos'].append(tuple(p));bucket['normal'].append(tuple(normal))
                bucket['indices'].append((bucket['lookup'][key],))
    primitives=[]
    for mat,b in buckets.items():
        primitives.append({'attributes':{'POSITION':accessor(b['pos'],'VEC3',target=34962),'NORMAL':accessor(b['normal'],'VEC3',target=34962)},
                           'indices':accessor(b['indices'],'SCALAR',5123,34963),'material':material_ids[mat]})
    doc['nodes'][ni]['mesh']=len(doc['meshes']);doc['meshes'].append({'name':name,'primitives':primitives})
doc['nodes'][names['socket_muzzle']]['translation']=[0,0,-.2467]
doc['nodes'][names['socket_ads']]['translation']=[0,.024,.015]
doc.setdefault('extras',{})['modelRevision']='viper_longbarrel_v9'

def compact():
    global data
    used=sorted({n['mesh'] for n in doc['nodes'] if 'mesh' in n});remap={old:i for i,old in enumerate(used)}
    doc['meshes']=[doc['meshes'][i] for i in used]
    for n in doc['nodes']:
        if 'mesh' in n:n['mesh']=remap[n['mesh']]
    for animation in doc.get('animations',[]):
        used=sorted({c['sampler'] for c in animation['channels']});remap={old:i for i,old in enumerate(used)}
        animation['samplers']=[animation['samplers'][i] for i in used]
        for channel in animation['channels']:channel['sampler']=remap[channel['sampler']]
    refs=[]
    for m in doc['meshes']:
        for p in m['primitives']:
            refs += [(p['attributes'],k) for k in p['attributes']]
            if 'indices' in p:refs.append((p,'indices'))
    for a in doc.get('animations',[]):
        for s in a['samplers']:refs += [(s,'input'),(s,'output')]
    used=sorted({r[k] for r,k in refs});remap={old:i for i,old in enumerate(used)}
    doc['accessors']=[doc['accessors'][i] for i in used]
    for r,k in refs:r[k]=remap[r[k]]
    packed=bytearray();views=[];shared={}
    for a in doc['accessors']:
        v=doc['bufferViews'][a['bufferView']]
        width={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
        width *= {5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}[a['componentType']]
        start=v.get('byteOffset',0)+a.get('byteOffset',0);stride=v.get('byteStride',width)
        payload=b''.join(data[start+i*stride:start+i*stride+width] for i in range(a['count']))
        key=(payload,v.get('target'))
        if key not in shared:
            while len(packed)%4:packed.append(0)
            out={'buffer':0,'byteOffset':len(packed),'byteLength':len(payload)}
            if 'target' in v:out['target']=v['target']
            shared[key]=len(views);views.append(out);packed.extend(payload)
        a['bufferView']=shared[key];a.pop('byteOffset',None)
    doc['bufferViews']=views;data=packed

compact()
doc['buffers']=[{'byteLength':len(data)}]
raw=json.dumps(doc,separators=(',',':')).encode();raw+=b' '*((-len(raw))%4);data+=b'\0'*((-len(data))%4)
DEST.write_bytes(struct.pack('<III',0x46546c67,2,28+len(raw)+len(data))+struct.pack('<II',len(raw),0x4e4f534a)+raw+struct.pack('<II',len(data),0x004e4942)+data)
tris=sum(doc['accessors'][p.get('indices',p['attributes']['POSITION'])]['count']//3 for n in doc['nodes'] if 'mesh' in n for p in doc['meshes'][n['mesh']]['primitives'])
print(json.dumps({'file':str(DEST),'triangles':tris,'bytes':DEST.stat().st_size}))
if '--blend' in sys.argv:
    blend=Path(sys.argv[sys.argv.index('--blend')+1]).resolve()
    bpy.ops.wm.read_factory_settings(use_empty=True);bpy.ops.import_scene.gltf(filepath=str(DEST))
    bpy.context.scene.unit_settings.system='METRIC'
    bpy.context.scene['asset_note']='Viper v9 | +Y forward, +Z up | Original v8 reload controls preserved. Loader visibility is driven by anim_round_visibility in the game.'
    for ob in bpy.context.scene.objects:
        if ob.name.startswith(('loader_','reload_round_')):
            ob.hide_render=True;ob.hide_set(True)
    bpy.ops.object.select_all(action='DESELECT')
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                area.spaces.active.region_3d.view_location=(0,.065,-.035)
                area.spaces.active.region_3d.view_distance=.43
                area.spaces.active.region_3d.view_rotation=Vector((.7,.38,.25)).to_track_quat('Z','Y')
                area.spaces.active.region_3d.view_perspective='ORTHO'
                area.spaces.active.shading.color_type='MATERIAL'
                area.spaces.active.shading.show_cavity=True
    bpy.ops.wm.save_as_mainfile(filepath=str(blend))
