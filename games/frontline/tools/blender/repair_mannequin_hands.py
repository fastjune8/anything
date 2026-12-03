"""Run in Blender MCP. Separate the fused fingers of the official v4 source.

Only the hands are cut. The body, head and arm silhouette remain the v4 mesh.
Keep the original source immutable and export a reproducible derived source.
"""
from pathlib import Path
import bpy, bmesh, importlib.util, json, math
import numpy as np
from mathutils import kdtree

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'art/characters/mannequin_hands'
OUT.mkdir(parents=True, exist_ok=True)
spec = importlib.util.spec_from_file_location('retarget', ROOT / 'tools/retarget_mannequin.py')
rt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rt)

def slot(name, side, z):
    # Rounded web at the knuckles, then a 3.6mm gap between the fingers.
    radius = .0018
    center = .594
    outline = [(side * .68, z - radius), (side * .68, z + radius)]
    outline += [(side * (center + radius * math.cos(a)), z + radius * math.sin(a))
                for a in np.linspace(math.pi / 2, 3 * math.pi / 2, 13)]
    verts = [(x, y, zz) for y in (1.0, 1.11) for x, zz in outline]
    n = len(outline)
    faces = [tuple(reversed(range(n))), tuple(range(n, 2*n))]
    faces += [(i, (i+1)%n, (i+1)%n+n, i+n) for i in range(n)]
    geo = bpy.data.meshes.new(name);geo.from_pydata(verts, [], faces);geo.update()
    ob = bpy.data.objects.new(name, geo);bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new();bm.from_mesh(geo);bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces));bm.to_mesh(geo);bm.free()
    return ob

report = {}; scenes = []
for filename in ['mannequin_arcade_v4.glb', 'mannequin_arcade_arms_v4.glb']:
    source = rt.Glb(rt.SRC / filename)
    prim = source.j['meshes'][0]['primitives'][0]
    attrs = prim['attributes']
    positions = source.acc(attrs['POSITION']).astype(float)
    indices = source.acc(prim['indices']).reshape(-1, 3)
    scene = bpy.data.scenes.new('SourceHands_' + ('tp' if 'arms' not in filename else 'fp'))
    scenes.append(scene)
    bpy.context.window.scene = scene
    mesh_positions, mesh_indices = positions, indices
    if 'arms' in filename:
        # The FP source is open at the shoulders. Boolean operations on that
        # open surface can create cutter sheets. Extract its exact arm subset
        # from the repaired watertight TP source instead.
        tree=kdtree.KDTree(len(positions))
        for i,co in enumerate(positions):tree.insert(co,i)
        tree.balance()
        vertices=positions.tolist();faces=[f.tolist() for f in indices if np.max(abs(positions[f,0]))<=.585]
        remap={}
        for f in tp_idx.reshape(-1,3):
            if np.max(abs(tp_p[f,0]))<=.585:continue
            face=[]
            for i in f:
                if int(i) not in remap:
                    _,j,d=tree.find(tp_p[i])
                    if d<1e-7:remap[int(i)]=j
                    else:remap[int(i)]=len(vertices);vertices.append(tp_p[i].tolist())
                face.append(remap[int(i)])
            faces.append(face)
        used=sorted({i for f in faces for i in f});compact={v:i for i,v in enumerate(used)}
        mesh_positions=np.array(vertices)[used];mesh_indices=np.array([[compact[i] for i in f] for f in faces])
    geo = bpy.data.meshes.new(filename);geo.from_pydata(mesh_positions.tolist(), [], mesh_indices.tolist());geo.update()
    ob = bpy.data.objects.new('Official_v4_separated_fingers', geo);scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob;ob.select_set(True)
    for side in (() if 'arms' in filename else (-1, 1)):
        for z in (.0165, -.001, -.018):
            cutter = slot('Finger gap', side, z)
            modifier = ob.modifiers.new('Separate fingers', 'BOOLEAN');modifier.operation='DIFFERENCE';modifier.solver='EXACT';modifier.object=cutter
            bpy.ops.object.modifier_apply(modifier=modifier.name)
            bpy.data.objects.remove(cutter, do_unlink=True)
    bm = bmesh.new();bm.from_mesh(ob.data)
    # Add bendable surface inside the slots instead of a single long polygon.
    long_edges = [] if 'arms' in filename else [e for e in bm.edges if all(abs(v.co.x)>.585 for v in e.verts) and e.calc_length()>.008]
    if long_edges:bmesh.ops.subdivide_edges(bm, edges=long_edges, cuts=5, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bm.to_mesh(ob.data);bm.free();ob.data.update()
    # Round the cut rims locally; no body or arm vertex is moved.
    group=ob.vertex_groups.new(name='Finger gap rounding')
    selected=[]
    for v in ob.data.vertices:
        if 'arms' not in filename and abs(v.co.x)>.590 and min(abs(v.co.z-z) for z in (.0165,-.001,-.018))<.0045:selected.append(v.index)
    if selected:
        group.add(selected,.6,'REPLACE')
        smooth=ob.modifiers.new('Soft finger webs','SMOOTH');smooth.factor=.65;smooth.iterations=4;smooth.vertex_group=group.name
        bpy.ops.object.modifier_apply(modifier=smooth.name)
    for poly in ob.data.polygons:poly.use_smooth=True
    p=np.array([v.co[:] for v in ob.data.vertices],dtype=np.float32)
    normals=np.array([v.normal[:] for v in ob.data.vertices],dtype=np.float32)
    idx=np.array([i for face in ob.data.polygons for i in face.vertices],dtype=np.uint32).reshape(-1,1)
    tree=kdtree.KDTree(len(positions))
    for i,co in enumerate(positions):tree.insert(co,i)
    tree.balance();nearest=[tree.find(co)[1] for co in p]
    if 'arms' not in filename:tp_p, tp_idx = p.copy(), idx.copy()
    for name,accessor in list(attrs.items()):
        if name in ('POSITION','NORMAL'):continue
        a=source.j['accessors'][accessor]
        attrs[name]=source.add(source.acc(accessor)[nearest],a['componentType'],a['type'])
    attrs['POSITION']=source.add(p,5126,'VEC3',minmax=True)
    attrs['NORMAL']=source.add(normals,5126,'VEC3')
    prim['indices']=source.add(idx,5125,'SCALAR')
    source.j.setdefault('extras',{})['handTopologyRevision']=1
    source.save(OUT/filename)
    report[filename]={'originalVertices':len(positions),'vertices':len(p),'triangles':len(idx)//3,'gapWidthMetres':.0036}
    scene['source']='Mannequin_Arcade_v4; only finger gaps and their rims are repaired'
bpy.data.libraries.write(str(OUT/'hand_source.blend'),set(scenes),fake_user=True,compress=True)
(OUT/'topology_report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report))
