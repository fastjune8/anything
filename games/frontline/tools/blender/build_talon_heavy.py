"""Build the heavy, graphite Talon v7, retaining the v6 akimbo reload rig byte for byte.

Blender 4.5+: blender -b --python tools/blender/build_talon_heavy.py
Optional: -- --blend /absolute/path/talon.blend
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
SOURCE = ROOT / 'content/guns/pt_talon_v_6.glb'
DEST = ROOT / 'content/guns/pt_talon_v_7.glb'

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
# Keep the game's six material slots, using a restrained dark factory finish.
def linear(hex_color):
    srgb=[int(hex_color[i:i+2],16)/255 for i in (0,2,4)]
    return [v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in srgb]
palette={'body':'454c52','body2':'30373d','dark':'171c21','metal':'69727a','accent':'9d342c','core':'4c8893'}
for m in doc['materials']:
    m['pbrMetallicRoughness']['baseColorFactor']=[*linear(palette[m['name']]),1]
    if m['name']=='core':
        m['emissiveFactor']=linear(palette['core'])
        m['extensions']={'KHR_materials_emissive_strength':{'emissiveStrength':1.2}}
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

def loop_profile(name, outer, inner, width, mat, bevel=.0005):
    # One welded guard with a true opening: no separate segment seams.
    n=len(outer);v=[]
    for x in [-width/2,width/2]:
        v += [(x,y,z) for y,z in outer]
        v += [(x,y,z) for y,z in inner]
    faces=[]
    for i in range(n):
        j=(i+1)%n
        faces += [(i,j,n+j,n+i),(2*n+j,2*n+i,3*n+i,3*n+j),
                  (j,i,2*n+i,2*n+j),(n+i,n+j,3*n+j,3*n+i)]
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(v,[],faces);mesh.update()
    ob=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(ob)
    bpy.ops.object.select_all(action='DESELECT');ob.select_set(True);bpy.context.view_layer.objects.active=ob
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
    return finish(ob,name,mat,bevel)

# Broad, uninterrupted upper silhouette. The forward shroud is fixed while
# the rear slide retains the original animated part_bolt hierarchy.
profile('compensator',[(.068,.019),(.195,.019),(.207,.012),(.208,-.011),(.200,-.022),(.069,-.022)],.035,'body',.0012)
profile('slide',[(-.058,.016),(-.052,.023),(.064,.023),(.071,.018),(.069,-.022),(-.057,-.022)],.036,'body',.0012)
box('top_rib',(0,.004,.0221),(.016,.109,.003),'body',.0007)
profile('barrel',[(.077,.019),(.186,.019),(.195,.016),(.195,.012),(.078,.012)],.021,'body',.0006)
# Visible support under the open slide keeps the reload silhouette connected.
cylinder('barrel',(0,.056,0),.0095,.062,'metal',sides=10,bevel=.0003)
# The visual muzzle is a dark recessed face bounded by a small steel crown.
ring('barrel_rings',.2087,0,.0092,.0063,.0016,'metal',12)
cylinder('bore',(0,.2089,0),.00625,.00025,'dark',sides=12)
for side in [-1,1]:
    # Long shallow side channel, rounded with deliberate low-poly facets.
    profile('comp_plate',[(.081,.013),(.191,.013),(.198,.010),(.198,.007),(.194,.004),(.080,.004),(.075,.006),(.076,.010)],.0005,'body2',.0002,x=side*.01765)
    profile('comp_plate',[(.082,.0053),(.190,.0053),(.194,.0061),(.082,.0064)],.0003,'metal',0,x=side*.0180)
    # The lower front frame is a large simple plane with a fine inset seam.
    box('comp_ports',(side*.01765,.140,-.0145),(.0005,.113,.001),'body2',.0001)
    # Rear serrations follow the reference's tall, slanted cadence.
    for y in [-.042,-.032,-.022,-.012,-.002]:
        profile('slide_cuts',[(y-.002,-.016),(y+.0002,-.016),(y+.005,.013),(y+.0028,.013)],.0006,'dark',0,x=side*.0181)
    profile('slide_plate',[(-.053,.019),(-.047,.020),(-.047,-.020),(-.054,-.020)],.0005,'body2',.0002,x=side*.0180)

# Visible breech/ejection detail on the right, with a satin inset below the top.
profile('ejection_port',[(.032,.0205),(.062,.0205),(.063,.011),(.059,.006),(.033,.006)],.001,'dark',.0003,x=.0181)
profile('ejection_port',[(.036,.008),(.057,.008),(.059,.011),(.036,.011)],.001,'metal',.0002,x=.0188)

# A continuous lower frame and a compact beavertail replace the fantasy claw.
profile('frame',[(-.077,-.011),(-.067,-.009),(-.057,-.011),(-.049,-.013),(.066,-.018),(.164,-.018),(.164,-.028),(.046,-.031),(.035,-.036),(-.006,-.036),(-.024,-.047),(-.048,-.039),(-.057,-.023),(-.074,-.020),(-.081,-.018),(-.081,-.015)],.030,'body2',.0008)
box('talon_edge',(0,.109,-.025),(.021,.100,.006),'body2',.0005)
# A very thin frame/slide separation line, with no oversized accessory rail.
for side in [-1,1]:
    box('pins',(side*.0153,.022,-.023),(.0008,.073,.001),'dark',.0001)

# Broad rubber grip: raked backstrap, a gentle palm swell, and inset panels.
grip=[(-.006,-.035),(-.024,-.043),(-.049,-.032),(-.059,-.039),(-.061,-.065),(-.069,-.104),(-.074,-.119),(-.068,-.125),(-.028,-.125),(-.024,-.118),(-.023,-.101),(-.017,-.068),(-.012,-.052)]
profile('grip',grip,.032,'dark',.0014)
for side in [-1,1]:
    panel=[(-.025,-.050),(-.049,-.043),(-.055,-.051),(-.058,-.079),(-.066,-.113),(-.061,-.118),(-.032,-.118),(-.028,-.111),(-.023,-.077),(-.020,-.058)]
    profile('grip_panel',panel,.0008,'body2',.0007,x=side*.01615)
    panel_inner=[(-.027,-.054),(-.047,-.049),(-.051,-.054),(-.054,-.079),(-.061,-.110),(-.058,-.113),(-.036,-.113),(-.033,-.108),(-.027,-.077),(-.024,-.060)]
    profile('grip_panel',panel_inner,.0006,'dark',.0005,x=side*.0169)
    # Flush, unbranded grip medallion; no glowing ring or large emblem.
    cylinder('core_grip_ring',(side*.0175,-.043,-.079),.0058,.0005,'body2','X',12)
    cylinder('core_grip_ring',(side*.01785,-.043,-.079),.0049,.0003,'dark','X',12)

# Magazine remains a separate animated object at its v6 insertion pivot.
profile('part_mag',[(-.014,-.030),(-.037,-.030),(-.068,-.122),(-.035,-.122)],.023,'metal',.0005)
profile('part_mag',[(-.071,-.120),(-.028,-.120),(-.027,-.128),(-.072,-.129)],.034,'dark',.0006)
profile('magwell',[(-.072,-.118),(-.026,-.118),(-.024,-.123),(-.073,-.123)],.034,'body2',.0005)

# A squared, rounded-corner guard and a curved, narrow trigger.
outer=[(-.020,-.033),(-.020,-.061),(-.016,-.066),(.034,-.066),(.043,-.061),(.045,-.035),(.037,-.029),(-.014,-.029)]
inner=[(-.014,-.035),(-.014,-.058),(-.012,-.060),(.031,-.060),(.037,-.057),(.038,-.038),(.033,-.035),(-.010,-.035)]
loop_profile('trigger_guard',outer,inner,.009,'body2',.0005)
profile('trigger',[(.001,-.032),(.007,-.034),(.010,-.044),(.009,-.052),(.002,-.058),(-.003,-.058),(.002,-.052),(.004,-.044)],.0045,'metal',.0003)

# Discreet ambidextrous controls read clearly in the mirrored akimbo instance.
for side in [-1,1]:
    cylinder('safety',(side*.0188,-.037,.012),.0048,.0016,'body2','X',10,.0003)
    profile('safety',[(-.044,.013),(-.046,.011),(-.040,.004),(-.035,.005),(-.037,.009)],.002,'metal',.0003,x=side*.020)
    cylinder('marker_accent',(side*.0195,-.030,.006),.0011,.0006,'accent','X',8)
    profile('pins',[(-.011,-.023),(.015,-.023),(.018,-.027),(-.012,-.027)],.002,'metal',.0003,x=side*.016)
    cylinder('pins',(side*.016,-.013,-.034),.0026,.001,'metal','X',8,.0002)
# Keep the skill slot as a tiny inset indicator beneath the rear shoulder.
box('core_frame',(0,-.064,-.023),(.006,.0015,.0028),'dark',.0002)
box('core_strip',(0,-.065,-.023),(.0028,.0005,.0010),'core',.0001)
profile('hammer',[(-.057,.000),(-.061,.005),(-.071,.013),(-.077,.014),(-.077,.010),(-.068,-.001),(-.060,-.005)],.006,'body2',.0004)

# Low rear notch and front blade aligned to the existing ADS sightline.
profile('part_irons_front',[(.190,.020),(.195,.029),(.201,.029),(.201,.020)],.0042,'dark',.0003)
box('part_irons_front_dot',(0,.1945,.0274),(.0016,.0005,.0016),'metal',.0001)
for side in [-1,1]:
    profile('part_irons_rear',[(-.054,.022),(-.052,.031),(-.046,.031),(-.045,.022)],.003,'dark',.0003,x=side*.0042)
box('part_irons_rear',(0,-.049,.0242),(.0115,.007,.002),'dark',.0003)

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
preserve=set()
for n in doc['nodes'][:38]:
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
doc['nodes'][names['socket_muzzle']]['translation']=[0,0,-.2095]
doc['nodes'][names['socket_ads']]['translation']=[0,.029,.048]
doc['nodes'][names['socket_optic']]['translation']=[0,.0228,0]
doc.setdefault('extras',{})['modelRevision']='talon_heavy_v7'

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
    bpy.context.scene['asset_note']='Talon v7 | +Y forward, +Z up | Original v6 reload controls and magazine pivot preserved. Two instances are created by the game for akimbo.'
    for ob in bpy.context.scene.objects:
        if ob.name.startswith(('loader_','reload_round_')):
            ob.hide_render=True;ob.hide_set(True)
    bpy.ops.object.select_all(action='DESELECT')
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                area.spaces.active.region_3d.view_location=(0,.060,-.040)
                area.spaces.active.region_3d.view_distance=.43
                area.spaces.active.region_3d.view_rotation=Vector((.7,.38,.25)).to_track_quat('Z','Y')
                area.spaces.active.region_3d.view_perspective='ORTHO'
                area.spaces.active.shading.color_type='MATERIAL'
                area.spaces.active.shading.show_cavity=True
    bpy.ops.wm.save_as_mainfile(filepath=str(blend))
