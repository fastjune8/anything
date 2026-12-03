"""Run through Blender MCP. Preserve the web atlas and rigid weapon geometry.

HIGHNOON_SOURCE can point at the supplied HighNoon_WebGame folder. The master
is inspected only to identify disconnected low-poly components; it is not exported.
"""
import bpy, json, math, os, copy, hashlib
from pathlib import Path
from mathutils import Vector, Matrix, Quaternion

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(os.environ.get('HIGHNOON_SOURCE', '/Users/ggrim/Documents/Codex/2026-12-03/new-chat-7/outputs/HighNoon_WebGame'))
OUT = ROOT/'art/animations/highnoon_v1'
OUT.mkdir(parents=True, exist_ok=True)
SCRATCH = Path('/Users/ggrim/Documents/Codex/2026-12-03/fps-1-git-https-github-com/work/highnoon')
SCRATCH.mkdir(parents=True, exist_ok=True)
helpers = ROOT/'tools/blender/rebuild_reload_rigs.py'
scope = {'__file__': str(helpers)}
exec(compile(helpers.read_text().split('archive=zipfile.ZipFile')[0], str(helpers), 'exec'), scope)
read_glb, read_acc, sample, accessor, write_glb = [scope[k] for k in ['read_glb','read_acc','sample','accessor','write_glb']]
for previous in list(bpy.data.scenes):
    if previous.name.startswith(('HighNoon_Build','HighNoon_Animation')):
        for ob in list(previous.objects): bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.scenes.remove(previous)
scene = bpy.data.scenes.new('HighNoon_Build'); bpy.context.window.scene = scene
def append(file):
    with bpy.data.libraries.load(str(file), link=False) as (a,b): b.objects = [n for n in a.objects]
    for o in b.objects:
        if o: scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    return [o for o in b.objects if o and o.type == 'MESH']
web = append(SOURCE/'HighNoon_Web.blend')
body = next(o for o in web if o.name.startswith('HighNoon_Web_Body'))
flame = next(o for o in web if o.name.startswith('HighNoon_Web_FX'))
master = append(SOURCE.parent/'HighNoon_Master_MuzzleV4.blend')
def bounds(o):
    vs = [o.matrix_world@Vector(v) for v in o.bound_box]
    return [min(v[k] for v in vs) for k in range(3)]+[max(v[k] for v in vs) for k in range(3)]
masters = [(o.name, bounds(o)) for o in master]
def components(mesh):
    p = list(range(len(mesh.vertices)))
    def find(i):
        while p[i] != i: p[i] = p[p[i]]; i = p[i]
        return i
    for e in mesh.edges: p[find(e.vertices[0])] = find(e.vertices[1])
    result = {}
    for v in mesh.vertices: result.setdefault(find(v.index), []).append(v.index)
    return list(result.values())
groups = {}; semantic = {}; chain_weights = {}
for ids in components(body.data):
    vs = [body.matrix_world@body.data.vertices[i].co for i in ids]
    bb = [min(v[k] for v in vs) for k in range(3)]+[max(v[k] for v in vs) for k in range(3)]
    name = min(masters, key=lambda n: sum((a-b)**2 for a,b in zip(bb,n[1])))[0]
    key = 'body'
    if 'Magazine' in name or 'magazine' in name: key = 'part_mag'
    elif name.startswith('Bolt '): key = 'part_bolt'
    elif name.startswith('Scope '): key = 'part_scope'
    elif ' / link ' in name: key = 'ornament_chain'
    elif name.startswith('Curved suspended leather sling'): key = 'ornament_sling'
    groups.setdefault(key, set()).update(ids)
    semantic[name] = {'part':key, 'vertices':len(ids)}
    if key == 'ornament_chain':
        link = int(name.split(' / link ')[1][:2]); count = 30 if name.startswith('Fore-end') else 16
        for i in ids: chain_weights[i] = math.sin(math.pi*link/(count-1))

# +X/Z-up source -> +Y/Z-up Blender -> -Z/Y-up glTF; applied to vertices.
# Same physical grip/fore-end dimensions as the current AWM, no reflection.
R = Matrix.Rotation(math.pi/2, 3, 'Z')
origin = Vector((-2.45,0,1.64)); scale = .1
def game(v): return Vector((-v[1]*scale,(v[2]-origin.z)*scale,-(v[0]-origin.x)*scale))
def blender(v): return Vector((v[0],-v[2],v[1]))
mag_rest = game((-1.75,0,1.235)); bolt_rest = game((-1.55,.39,1.73))
for name in ['HighNoon_Atlas_PBR','HighNoon_Flame_PBR']:
    previous = bpy.data.materials.get(name)
    if previous: previous.name = 'Previous_'+name
material = body.data.materials[0].copy(); material.name = 'HighNoon_Atlas_PBR'; material['preservePBR'] = True
fxmat = material.copy(); fxmat.name = 'HighNoon_Flame_PBR'; fxmat['preservePBR'] = True
made = []; repaired = {}
def build(name, src, ids, pivot=None, fix=True):
    src.data.calc_loop_triangles(); old = src.data; selected = [t for t in old.loop_triangles if t.vertices[0] in ids]
    used = sorted({i for t in selected for i in t.vertices}); mapping = {v:i for i,v in enumerate(used)}
    pivot = pivot or Vector((0,0,0))
    verts = [blender(game(src.matrix_world@old.vertices[i].co)-pivot) for i in used]
    mesh = bpy.data.meshes.new(name); mesh.from_pydata(verts,[],[[mapping[i] for i in t.vertices] for t in selected]); mesh.update()
    uv = mesh.uv_layers.new(name='UVMap'); normals = []; bad = 0
    for i,t in enumerate(selected):
        mesh.polygons[i].use_smooth = old.polygons[t.polygon_index].use_smooth
        for k,l in enumerate(t.loops):
            uv.data[i*3+k].uv = old.uv_layers.active.data[l].uv
            n = old.corner_normals[l].vector.copy()
            if fix and n.dot(t.normal) < .05:
                n = t.normal.copy(); bad += 1
            normals.append(R@n)
    mesh.normals_split_custom_set(normals)
    ob = bpy.data.objects.new(name,mesh); scene.collection.objects.link(ob); ob.location = blender(pivot)
    ob.data.materials.append(fxmat if src == flame else material)
    ob['rigid'] = name not in ('ornament_chain','ornament_sling','fx_embers')
    repaired[name] = bad; made.append(ob)
    if name in ('ornament_chain','ornament_sling','fx_embers'):
        ob.shape_key_add(name='Basis'); sway = ob.shape_key_add(name='Sway')
        for j,vi in enumerate(used):
            srcv = src.matrix_world@old.vertices[vi].co
            if name == 'ornament_chain': w = chain_weights[vi]; delta = Vector((.0028*w,0,0))
            elif name == 'ornament_sling':
                w = math.sin(math.pi*max(0,min(1,(srcv.x+4.715)/1.89))); delta = Vector((.0025*w,0,.001*w))
            else:
                # Root stays seated in each brazier; flame tips alone move.
                w = max(0,min(1,(srcv.z-1.68)/.6)); delta = Vector((.0018*w,0,.0035*w))
            sway.data[j].co += delta
        sway.slider_min = -1; sway.slider_max = 1
    return ob
for name,ids in groups.items(): build(name,body,ids,mag_rest if name=='part_mag' else bolt_rest if name=='part_bolt' else None)
build('fx_embers',flame,set(range(len(flame.data.vertices))))
root = bpy.data.objects.new('HighNoon',None); scene.collection.objects.link(root)
root['weaponProfile'] = 'highnoon_pbr_v1'
for ob in made: ob.parent = root
sockets = {'hand_r':(0,-.096,.046),'hand_l':(0,-.034,-.39),'ads':(0,.078,.149),'muzzle':(0,0,-.873)}
for name,p in sockets.items():
    ob = bpy.data.objects.new('socket_'+name,None); scene.collection.objects.link(ob); ob.parent = root; ob.location = blender(p)
    ob.empty_display_type = 'ARROWS'; ob.empty_display_size = .025
    if name=='ads': ob['eye'] = .12
export_objects = [root]+list(root.children)
bpy.ops.object.select_all(action='DESELECT')
for ob in export_objects: ob.select_set(True)
bpy.context.view_layer.objects.active = root
static = SCRATCH/'highnoon-prepared.glb'
bpy.ops.export_scene.gltf(filepath=str(static),export_format='GLB',use_selection=True,use_active_scene=True,export_animations=False,export_extras=True,export_tangents=True,export_morph=True)
doc,data = read_glb(static.read_bytes()); names = {n.get('name'):i for i,n in enumerate(doc['nodes'])}
assert len(doc['meshes']) == 7, 'Only the seven selected low-poly parts may be exported'
for node in doc['nodes']:
    if 'mesh' in node: doc['meshes'][node['mesh']]['name'] = node['name']
old,olddata = read_glb((ROOT/'content/guns/sr_longbow_v_2.glb').read_bytes())
oldnames = {n.get('name'):i for i,n in enumerate(old['nodes'])}; oldanim = old['animations'][0]
parent = doc['nodes'][names['HighNoon']]
for n in old['nodes']:
    if n.get('name','').startswith('anim_'):
        n = copy.deepcopy(n); n.pop('children',None); n.pop('mesh',None)
        names[n['name']] = len(doc['nodes']); parent.setdefault('children',[]).append(len(doc['nodes'])); doc['nodes'].append(n)
drop = copy.deepcopy(doc['nodes'][names['part_mag']]); drop['name'] = 'discarded_part_mag'
names[drop['name']] = len(doc['nodes']); parent['children'].append(len(doc['nodes'])); doc['nodes'].append(drop)
doc['nodes'][names['anim_hand_l']]['translation'] = list(sockets['hand_l'])
doc['nodes'][names['anim_hand_r']]['translation'] = list(sockets['hand_r'])
mag_hand_shift = Vector((-.006,0,-.019))
doc['nodes'][names['anim_mag_contact']]['extras']['anchor'] = list(Vector((-.01,-.035333333,.014444444))+mag_hand_shift)
doc['nodes'][names['anim_grip']].setdefault('extras',{})['cycleDuration'] = 1.15
doc['nodes'][names['anim_grip']]['extras']['poleProfile'] = 'sr_longbow_v_2'
doc['nodes'][names['anim_grip']]['extras']['reloadSounds'] = [{'t':.22,'k':'magout'},{'t':.64,'k':'magin'},{'t':.82,'k':'boltback'},{'t':.91,'k':'boltfwd'}]
doc.setdefault('extras',{})['highnoonVersion'] = 1
doc['animations'] = []
duration = 2.8
def smooth(x,a,b):
    t = max(0,min(1,(x-a)/(b-a))); return t*t*(3-2*t)
def xyzw(q): return [q.x,q.y,q.z,q.w]
def cycle(f):
    # Left-side bolt: support hand operates it; firing hand stays on the grip.
    hold = smooth(f,.10,.24)*(1-smooth(f,.83,.98))
    lift = smooth(f,.24,.36)*(1-smooth(f,.72,.83))
    pull = smooth(f,.36,.50)*(1-smooth(f,.59,.72))
    q = Quaternion((0,0,1),-.62*lift); p = bolt_rest+Vector((0,0,.075*pull))
    knob = game((-1.48,.64,1.38))-bolt_rest
    target = p+q@knob+Vector((-.009,0,0))
    hand = Vector(sockets['hand_l']).lerp(target,hold)
    # Use the existing magazine side-grasp orientation for a small bolt knob.
    v = sample(old,olddata,oldanim,oldnames['anim_hand_l'],'rotation',.3)
    hq = Quaternion().slerp(Quaternion((v[3],*v[:3])),hold)
    return p,q,hand,hq,hold
def add_animation(name,duration,values):
    anim = {'name':name,'channels':[],'samplers':[]}; times = accessor(doc,data,[[i*duration/120] for i in range(121)],'SCALAR')
    for (node,prop),rows in values.items():
        si = len(anim['samplers']); anim['samplers'].append({'input':times,'output':accessor(doc,data,rows,'VEC4' if prop=='rotation' else 'VEC3'),'interpolation':'LINEAR'})
        anim['channels'].append({'sampler':si,'target':{'node':names[node],'path':prop}})
    doc['animations'].append(anim)
values = {}
mag_delta = mag_rest-Vector(old['nodes'][oldnames['part_mag']]['translation'])
for ch in oldanim['channels']:
    node = old['nodes'][ch['target']['node']]['name']; prop = ch['target']['path']; rows = []
    for i in range(121):
        f = i/120; v = sample(old,olddata,oldanim,oldnames[node],prop,f)
        held = sample(old,olddata,oldanim,oldnames['anim_mag_contact'],'translation',f)[0]
        if prop=='translation' and node in ('part_mag','discarded_part_mag','anim_hand_l'): v = list(Vector(v)+mag_delta)
        if node=='anim_hand_l' and prop=='translation': v = list(Vector(v)+mag_hand_shift*held)
        if node.startswith('anim_finger_l_Thumb') and prop=='rotation':
            k=int(node[-1])
            target = Quaternion((1,0,0),.4)@Quaternion((0,1,0),.6)@Quaternion((0,0,1),1.4) if k==1 else Quaternion((1,0,0),-.8 if k==2 else -.4)
            v=xyzw(Quaternion((v[3],*v[:3])).slerp(target,held))
        # This magazine is wider than the Longbow's. Fit the pads to its front
        # face, with DIP flexion coupled to PIP, instead of curling into its core.
        for finger,angles,spread in [('Index',(.6,.8,.46),.065),('Middle',(.6,1.,.45),.015),('Ring',(.5,1.,.6),-.025),('Little',(.4,.9,.555),-.075)]:
            if node.startswith('anim_finger_l_'+finger) and prop=='rotation':
                k=int(node[-1]); target=Quaternion((1,0,0),-angles[k-1])
                if k==1: target=target@Quaternion((0,0,1),spread)
                v=xyzw(Quaternion((v[3],*v[:3])).slerp(target,held))
        if node == 'anim_hand_r':
            v = list(sockets['hand_r']) if prop=='translation' else [0,0,0,1]
        if node == 'anim_hand_l' and f >= .71:
            p,q,h,hq,weight = cycle(max(0,min(1,(f-.71)/.29)))
            v = list(h) if prop=='translation' else xyzw(hq)
        if node == 'anim_hand_l' and f < .12 and prop=='translation':
            offset = Vector(sockets['hand_l'])-Vector((0,-.034,-.30))-mag_delta
            v = list(Vector(v)+offset*(1-smooth(f,0,.12)))
        if node == 'part_bolt':
            p,q,*_ = cycle(max(0,min(1,(f-.71)/.29)))
            v = list(p) if prop=='translation' else xyzw(q)
        rows.append(v)
    values[node,prop] = rows
add_animation('reload',2.8,values)
cycle_values = {key:[rows[0] for _ in range(121)] for key,rows in values.items()}
for i in range(121):
    p,q,h,hq,hold = cycle(i/120)
    for key,v in [(('part_bolt','translation'),list(p)),(('part_bolt','rotation'),xyzw(q)),(('anim_hand_l','translation'),list(h)),(('anim_hand_l','rotation'),xyzw(hq))]:cycle_values[key][i] = v
    for finger in ['Index','Middle','Ring','Little','Thumb']:
        for k in range(1,4):
            node = 'anim_finger_l_'+finger+str(k); key = (node,'rotation')
            a = values[key][0]; b = sample(old,olddata,oldanim,oldnames[node],'rotation',.3)
            cycle_values[key][i] = xyzw(Quaternion((a[3],*a[:3])).slerp(Quaternion((b[3],*b[:3])),hold))
add_animation('cycle',1.15,cycle_values)
dest = ROOT/'content/guns/sr_highnoon_v_1.glb'; write_glb(dest,doc,data)

# The exported runtime controls are reimported into an editable source scene.
# Each glTF clip becomes an NLA action, with object pivots and atlas links intact.
edit = bpy.data.scenes.new('HighNoon_Animation'); bpy.context.window.scene = edit; edit.render.fps = 60
# Free canonical object names before importing the editing scene. Otherwise a
# later Blender export would bind part_mag.001 instead of the runtime part_mag.
authored_meshes = [ob.data for ob in made]
for ob in list(scene.objects): bpy.data.objects.remove(ob,do_unlink=True)
bpy.data.scenes.remove(scene)
for mesh in authored_meshes:
    if mesh.users==0: bpy.data.meshes.remove(mesh)
for mat in [material,fxmat]:
    if mat.users==0: bpy.data.materials.remove(mat)
bpy.ops.import_scene.gltf(filepath=str(dest))
for ob in edit.objects:
    ad=ob.animation_data
    if not ad: continue
    for track in ad.nla_tracks:
        action=track.strips[0].action
        previous=bpy.data.actions.get(track.name)
        if previous and previous!=action: previous.name='Previous_'+track.name
        action.name=track.name
    reload=next((t.strips[0] for t in ad.nla_tracks if t.name=='reload'),None)
    if reload:
        ad.action=reload.action; ad.action_slot=reload.action_slot
edit.frame_start = 0; edit.frame_end = 168; edit.frame_set(0)
for ob in edit.objects:
    if ob.name == 'discarded_part_mag':
        for prop in ('hide_render','hide_viewport'):
            ob.driver_add(prop).driver.expression = 'not (58 <= frame <= 113)'
bpy.data.libraries.write(str(OUT/'highnoon_animation.blend'),{edit},fake_user=True,compress=True)
report = {'source':str(SOURCE),'sourceSha256':hashlib.sha256((SOURCE/'HighNoon_Web.glb').read_bytes()).hexdigest(),'basis':{'scale':scale,'origin':list(origin),'rotationZ':90,'negativeScale':False},'normalCornersRepaired':repaired,'components':semantic,'triangles':sum((doc['accessors'][p['indices']]['count']//3) for m in doc['meshes'] for p in m['primitives']),'meshes':len(doc['meshes']),'materials':len(doc['materials']),'bytes':dest.stat().st_size,'animations':['reload:2.8','cycle:1.15'],'sockets':sockets,'rigidParts':['body','part_scope','part_bolt','part_mag'],'notes':['No master triangles exported','UV atlas preserved per corner','No skin weights on weapon','Only flame/chain/sling have bounded morph targets','Old and replacement magazine share geometry']}
(OUT/'build_report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({k:v for k,v in report.items() if k!='components'}))
# A library contains the right scene but opens with an empty window. Reopen the
# isolated file and save its active scene/workspace as a normal editable .blend.
blend = OUT/'highnoon_animation.blend'
bpy.ops.wm.open_mainfile(filepath=str(blend))
bpy.context.window.scene = bpy.data.scenes['HighNoon_Animation']
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(blend),compress=True)
