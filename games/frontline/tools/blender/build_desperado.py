"""데스페라도(저격소총 신화 스킨) 만들기.

원본 art/gunskins/high_noon/HighNoon_Web.glb (통짜 모델) 를 롱보우(sr_longbow_v_2) 좌표에 맞추고
탄창을 따로 떼어 content/gunskins/sr_desperado_v_1.glb 로 내보낸다. 손 위치·조준·장전 클립은 롱보우 것을 그대로 쓴다
(client/js/gunskinmodels.js 가 겉모양만 바꾼다).

실행: Blender -b --factory-startup --python tools/blender/build_desperado.py
"""
import os
import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'art/gunskins/high_noon/HighNoon_Web.glb')
OUT = os.path.join(ROOT, 'content/gunskins/sr_desperado_v_1.glb')

S, OFF_Z, OFF_Y = 0.1, -0.24, -0.17      # 원본(총구 +X, 길이 12.4) → 롱보우(길이 1.23 m)
MAG_ORIGIN = Vector((0.0, 0.062, -0.04))  # 롱보우 part_mag 의 원점 (Blender 좌표)
MAG_X, MAG_TOP = (-2.35, -1.2), 1.2       # 원본에서 탄창 조각이 모두 들어가는 범위

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
body = bpy.data.objects['HighNoon_Web_Body']
fx = bpy.data.objects['HighNoon_Web_FX']
for o in (body, fx):
    world = o.matrix_world.copy()
    o.parent = None
    o.data.transform(world)
    o.matrix_world = Matrix.Identity(4)


def mag_vertices(mesh):
    """같은 자리의 정점을 이어 조각을 나누고, 범위 안에 통째로 들어가는 조각의 정점 번호를 모은다."""
    parent = list(range(len(mesh.vertices)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    first = {}
    for v in mesh.vertices:
        key = tuple(round(c, 3) for c in v.co)
        parent[find(v.index)] = find(first.setdefault(key, v.index))
    for e in mesh.edges:
        parent[find(e.vertices[0])] = find(e.vertices[1])
    groups = {}
    for v in mesh.vertices:
        groups.setdefault(find(v.index), []).append(v)
    picked = set()
    for vs in groups.values():
        if all(MAG_X[0] <= v.co.x <= MAG_X[1] and v.co.z <= MAG_TOP for v in vs):
            picked.update(v.index for v in vs)
    return picked


def keep_only(obj, keep):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in keep], context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()


picked = mag_vertices(body.data)
assert picked, '탄창 조각을 찾지 못했습니다'
mag = body.copy()
mag.data = body.data.copy()
bpy.context.scene.collection.objects.link(mag)
keep_only(mag, picked)
keep_only(body, set(range(len(body.data.vertices))) - picked)

fit = Matrix(((0, -S, 0, 0), (S, 0, 0, -OFF_Z), (0, 0, S, OFF_Y), (0, 0, 0, 1)))
for o in (body, fx, mag):
    o.data.transform(fit)
mag.data.transform(Matrix.Translation(-MAG_ORIGIN))
mag.location = MAG_ORIGIN

for o in list(bpy.context.scene.objects):
    if o not in (body, fx, mag):
        bpy.data.objects.remove(o)
for o, name in ((body, 'skin_body'), (fx, 'skin_fx'), (mag, 'skin_mag')):
    o.name = o.data.name = name

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=False, export_tangents=False)
print('mag vertices', len(picked), '→', OUT)
