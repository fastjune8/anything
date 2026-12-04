"""하이눈(데스페라도) 모델에 desperado_paint.py 의 재질을 입힌다.
입력: art/animations/highnoon_v1/highnoon_unpainted.glb (integrate_highnoon.py / export_highnoon.py 의 결과, 원본 색상표 텍스처)
출력: content/guns/sr_highnoon_v_2.glb
Blender 로는 새 UV·탄젠트·텍스처만 만들고, GLB 는 직접 고쳐 쓴다 — 정점 위치·노멀·모프·소켓·클립·extras 는 그대로다.
실행: Blender -b --factory-startup --python-exit-code 1 --python tools/blender/paint_highnoon.py
"""
import bpy, json, struct, sys, tempfile
from pathlib import Path
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
from desperado_paint import paint, GLOW

SRC = ROOT / 'art/animations/highnoon_v1/highnoon_unpainted.glb'
OUT = ROOT / 'content/guns/sr_highnoon_v_2.glb'
SCALE, FORE, UP = 0.1, 2.45, 1.64  # integrate_highnoon.py 의 원본 → 게임 좌표 변환

COMPS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
FMT = {5120: 'b', 5121: 'B', 5122: 'h', 5123: 'H', 5125: 'I', 5126: 'f'}

raw = SRC.read_bytes()
jlen = struct.unpack_from('<I', raw, 12)[0]
doc = json.loads(raw[20:20 + jlen])
blob = raw[28 + jlen:]


def view_bytes(i):
    v = doc['bufferViews'][i]
    return blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]


def unpack(vi, offset, count, n, f, stride=None):
    size = n * struct.calcsize(f)
    v = doc['bufferViews'][vi]
    stride = stride or v.get('byteStride', size)
    start = v.get('byteOffset', 0) + offset
    return [struct.unpack_from('<%d%s' % (n, f), blob, start + k * stride) for k in range(count)]


def read(i):
    a = doc['accessors'][i]
    n, f = COMPS[a['type']], FMT[a['componentType']]
    if 'bufferView' in a:
        rows = unpack(a['bufferView'], a.get('byteOffset', 0), a['count'], n, f)
    else:
        rows = [(0,) * n] * a['count']
    s = a.get('sparse')  # 모프 타깃은 바뀐 정점만 담겨 있다
    if s:
        si, sv = s['indices'], s['values']
        where = unpack(si['bufferView'], si.get('byteOffset', 0), s['count'], 1, FMT[si['componentType']])
        what = unpack(sv['bufferView'], sv.get('byteOffset', 0), s['count'], n, f)
        for (k,), row in zip(where, what):
            rows[k] = row
    return rows


# 게임(glTF) ↔ 원본 좌표
def to_src(p, t):
    return Vector((-(p[2] + t[2]) / SCALE - FORE, -(p[0] + t[0]) / SCALE, (p[1] + t[1]) / SCALE + UP))


def dir_src(n):
    return Vector((-n[2], -n[0], n[1]))


def dir_game(v):
    return (-v[1], v[2], -v[0])


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
tmp = Path(tempfile.mkdtemp())
for im in doc['images']:
    if im['name'] in ('HighNoon_base', 'HighNoon_emission'):
        f = tmp / (im['name'] + '.png')
        f.write_bytes(view_bytes(im['bufferView']))
        img = bpy.data.images.load(str(f))
        img.name = im['name']
        img.pack()

parts = []  # (mesh index, 원본 정점 번호 목록, 물체)
done = set()
for node in doc['nodes']:
    mi = node.get('mesh')
    if mi is None or mi in done:  # 버린 탄창은 같은 메시를 쓴다
        continue
    done.add(mi)
    assert 'rotation' not in node and 'scale' not in node
    prim, = doc['meshes'][mi]['primitives']
    pos, nor, uv = (read(prim['attributes'][k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0'))
    index = [r[0] for r in read(prim['indices'])]
    t = node.get('translation', (0, 0, 0))
    welded, remap, verts = {}, [], []
    for p in pos:
        k = tuple(round(c, 7) for c in p)
        if k not in welded:
            welded[k] = len(verts)
            verts.append(to_src(p, t))
        remap.append(welded[k])
    mesh = bpy.data.meshes.new(node['name'])
    mesh.from_pydata(verts, [], [[remap[index[i + k]] for k in range(3)] for i in range(0, len(index), 3)])
    mesh.update()
    assert len(mesh.loops) == len(index)
    layer = mesh.uv_layers.new(name='UVMap')
    for li, vi in enumerate(index):
        layer.data[li].uv = (uv[vi][0], 1 - uv[vi][1])
    for p in mesh.polygons:
        p.use_smooth = True
    mesh.normals_split_custom_set([dir_src(nor[vi]) for vi in index])
    ob = bpy.data.objects.new(node['name'], mesh)
    scene.collection.objects.link(ob)
    parts.append((mi, index, ob))

paint([ob for _, _, ob in parts])

# 새 UV·탄젠트로 정점을 다시 나눈다
fresh = {}  # accessor 번호 → (값 목록, componentType, type)
checked = agree = 0
for mi, index, ob in parts:
    mesh = ob.data
    mesh.calc_tangents(uvmap='UVMap')
    layer = mesh.uv_layers.active.data
    prim, = doc['meshes'][mi]['primitives']
    seen, order, uvs, tans, new_index = {}, [], [], [], []
    for li, vi in enumerate(index):
        loop = mesh.loops[li]
        u = (layer[li].uv.x, 1 - layer[li].uv.y)
        g = Vector(dir_game(loop.tangent)).normalized()
        w = 1.0 if loop.bitangent_sign >= 0 else -1.0
        key = (vi, round(u[0], 6), round(u[1], 6), round(g.x, 3), round(g.y, 3), round(g.z, 3), w)
        if key not in seen:
            seen[key] = len(order)
            order.append(vi)
            uvs.append(u)
            tans.append((g.x, g.y, g.z, w))
        new_index.append(seen[key])
    # 탄젠트 방향 확인: cross(N,T)*w 는 텍스처의 위쪽(-v)이어야 한다
    pos = read(prim['attributes']['POSITION'])
    for i in range(0, len(new_index), 3):
        a, b, c = new_index[i:i + 3]
        e1, e2 = (Vector(pos[order[k]]) - Vector(pos[order[a]]) for k in (b, c))
        d1, d2 = ((uvs[k][0] - uvs[a][0], -(uvs[k][1] - uvs[a][1])) for k in (b, c))
        det = d1[0] * d2[1] - d2[0] * d1[1]
        if abs(det) < 1e-9:
            continue
        upward = (e2 * d1[0] - e1 * d2[0]) / det
        n = Vector(dir_game(mesh.loops[i].normal))
        side = n.cross(Vector(tans[a][:3])) * tans[a][3]
        checked += 1
        agree += upward.dot(side) > 0
    for name, acc in prim['attributes'].items():
        if name == 'TEXCOORD_0':
            fresh[acc] = (uvs, 5126, 'VEC2')
        elif name == 'TANGENT':
            fresh[acc] = (tans, 5126, 'VEC4')
        else:
            old = read(acc)
            fresh[acc] = ([old[v] for v in order], doc['accessors'][acc]['componentType'], doc['accessors'][acc]['type'])
    for target in prim.get('targets', []):
        assert 'TANGENT' not in target
        for acc in target.values():
            old = read(acc)
            fresh[acc] = ([old[v] for v in order], 5126, 'VEC3')
    fresh[prim['indices']] = ([(i,) for i in new_index], 5125 if len(order) > 65535 else 5123, 'SCALAR')
    print(ob.name, '정점', len(order), flush=True)
print('탄젠트 방향 일치', agree, '/', checked)
assert agree > checked * 0.97

images = []
for key, label in (('color', 'base'), ('orm', 'orm'), ('normal', 'normal'), ('emit', 'emission')):
    img = bpy.data.images['desperado_' + key]
    f = tmp / (label + '.jpg')
    img.filepath_raw = str(f)
    img.file_format = 'JPEG'
    img.save(quality=92)
    images.append(('HighNoon_' + label, f.read_bytes()))

out, views = bytearray(), []


def add_view(data, target=None):
    while len(out) % 4:
        out.append(0)
    views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data), **({'target': target} if target else {})})
    out.extend(data)
    return len(views) - 1


targets = {}
for m in doc['meshes']:
    for p in m['primitives']:
        targets[p['indices']] = 34963
        for a in p['attributes'].values():
            targets[a] = 34962
accessors = []
for i, a in enumerate(doc['accessors']):
    rows, ctype, kind = fresh[i] if i in fresh else (read(i), a['componentType'], a['type'])
    flat = [x for r in rows for x in r]
    data = struct.pack('<%d%s' % (len(flat), FMT[ctype]), *flat)
    b = {'bufferView': add_view(data, targets.get(i)), 'componentType': ctype, 'count': len(rows), 'type': kind}
    if a.get('normalized'):
        b['normalized'] = True
    if 'min' in a:
        n = COMPS[kind]
        stored = [struct.unpack_from('<%d%s' % (n, FMT[ctype]), data, k * n * struct.calcsize(FMT[ctype])) for k in range(len(rows))]
        b['min'] = [min(r[c] for r in stored) for c in range(n)]
        b['max'] = [max(r[c] for r in stored) for c in range(n)]
    accessors.append(b)
doc['accessors'] = accessors
doc['images'] = [{'name': n, 'mimeType': 'image/jpeg', 'bufferView': add_view(d)} for n, d in images]
doc['textures'] = [{'sampler': 0, 'source': i} for i in range(4)]
for m in doc['materials']:
    m['pbrMetallicRoughness'] = {'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 1}}
    m['normalTexture'] = {'index': 2}
    m['emissiveTexture'] = {'index': 3}
    m['emissiveFactor'] = [1, 1, 1]
    m['extensions'] = {'KHR_materials_emissive_strength': {'emissiveStrength': GLOW}}
while len(out) % 4:
    out.append(0)
doc['bufferViews'] = views
doc['buffers'] = [{'byteLength': len(out)}]
text = json.dumps(doc, separators=(',', ':')).encode()
text += b' ' * (-len(text) % 4)
OUT.write_bytes(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(out)) + struct.pack('<II', len(text), 0x4E4F534A) + text
                + struct.pack('<II', len(out), 0x004E4942) + bytes(out))
print('내보냄', OUT, OUT.stat().st_size, '바이트')
