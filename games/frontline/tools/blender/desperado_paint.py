"""데스페라도의 재질 새로 굽기: 원본의 단색 칸(4x4 색상표)을 부위로 읽어, 부위별 절차 재질(틈의 그을음 · 모서리 마모 ·
긁힘 · 얼룩 · 가죽 결)을 새 UV 에 색 / 거칠기·금속성 / 노멀 / 발광 텍스처로 굽는다.
발광부(불꽃·룬·렌즈)는 원본의 색과 발광을 그대로 옮긴다 (새 불꽃 효과·주변 번짐 없음).
좌표 단위는 원본(총 길이 12.4, +X 가 총구 · Z 가 위). paint_highnoon.py 가 사용한다.
"""
import bpy

SIZE = 2048
GLOW = 4.5  # 원본의 발광 세기

# 원본 색상표 칸 (열, 아래에서 센 행) → 부위
CELLS = {
    (0, 0): 'iron', (2, 0): 'blackiron', (1, 0): 'steel', (3, 0): 'brass', (0, 1): 'gilt',
    (1, 1): 'leather', (2, 1): 'stitch', (3, 1): 'pad',
}
# base 주 색 · edge 닳은 모서리 · tint 얼룩(변색) · grime 틈의 때 · rough · metal · wear 모서리 마모 · scratch 긁힘 · mottle 얼룩 양
LOOKS = {
    'iron':      dict(base='#2a2a2c', edge='#a59a90', tint='#35241d', grime='#080707', rough=0.44, metal=0.74, wear=0.95, scratch=0.55, mottle=0.50, grain=0.0),
    'blackiron': dict(base='#151516', edge='#6f6862', tint='#241711', grime='#040404', rough=0.58, metal=0.62, wear=0.70, scratch=0.30, mottle=0.45, grain=0.0),
    'steel':     dict(base='#555456', edge='#cfc6ba', tint='#443228', grime='#121011', rough=0.36, metal=0.82, wear=0.95, scratch=0.65, mottle=0.42, grain=0.0),
    'brass':     dict(base='#74492a', edge='#e0a866', tint='#2a1b10', grime='#120a05', rough=0.40, metal=0.78, wear=1.00, scratch=0.40, mottle=0.85, grain=0.0),
    'gilt':      dict(base='#a1713f', edge='#f6cf8c', tint='#4a2d17', grime='#1c1008', rough=0.32, metal=0.82, wear=0.90, scratch=0.25, mottle=0.55, grain=0.0),
    'leather':   dict(base='#422316', edge='#8d5a35', tint='#1d0e09', grime='#0e0704', rough=0.72, metal=0.00, wear=0.85, scratch=0.20, mottle=0.80, grain=1.0),
    'stitch':    dict(base='#8a6540', edge='#c79c6a', tint='#4a2c18', grime='#1a0e06', rough=0.78, metal=0.00, wear=0.40, scratch=0.00, mottle=0.50, grain=0.4),
    'pad':       dict(base='#231e1b', edge='#5c4a3c', tint='#34190f', grime='#080605', rough=0.82, metal=0.05, wear=0.75, scratch=0.35, mottle=0.70, grain=0.8),
}


def linear(hex_):
    def ch(i):
        c = int(hex_[i:i + 2], 16) / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (ch(1), ch(3), ch(5), 1.0)


class Graph:
    """노드 연결을 짧게 쓰기 위한 도우미. 값은 숫자·색(튜플) 또는 출력 소켓."""

    def __init__(self, mat):
        mat.use_nodes = True
        self.t = mat.node_tree
        self.t.nodes.clear()

    def node(self, kind, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def feed(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.t.links.new(value, socket)
        else:
            socket.default_value = value

    def math(self, op, a, b=0.0, clamp=False):
        n = self.node('ShaderNodeMath', operation=op, use_clamp=clamp)
        self.feed(n.inputs[0], a)
        self.feed(n.inputs[1], b)
        return n.outputs[0]

    def ramp(self, value, lo, hi, out_lo=0.0, out_hi=1.0):
        n = self.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        for i, v in enumerate((value, lo, hi, out_lo, out_hi)):
            self.feed(n.inputs[i], v)
        return n.outputs[0]

    def mix(self, a, b, f, mode='MIX'):
        n = self.node('ShaderNodeMix', data_type='RGBA', blend_type=mode, clamp_factor=True)
        self.feed(n.inputs[0], f)
        self.feed(n.inputs[6], a)
        self.feed(n.inputs[7], b)
        return n.outputs[2]

    def coords(self, scale):
        geo = self.node('ShaderNodeNewGeometry')
        n = self.node('ShaderNodeVectorMath', operation='MULTIPLY')
        self.feed(n.inputs[0], geo.outputs['Position'])
        n.inputs[1].default_value = scale
        return n.outputs[0]

    def noise(self, scale, detail=5.0, stretch=(1, 1, 1), rough=0.6):
        n = self.node('ShaderNodeTexNoise')
        self.feed(n.inputs['Vector'], self.coords(stretch))
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        return n.outputs['Fac']

    def cell_edges(self, scale, stretch=(1, 1, 1)):
        n = self.node('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE')
        self.feed(n.inputs['Vector'], self.coords(stretch))
        n.inputs['Scale'].default_value = scale
        return n.outputs['Distance']


def painted(mat, look):
    """부위 재질: 굽기마다 쓸 출력 소켓을 돌려준다."""
    g = Graph(mat)
    geo = g.node('ShaderNodeNewGeometry')
    ao_n = g.node('ShaderNodeAmbientOcclusion', samples=16)
    ao_n.inputs['Distance'].default_value = 0.22
    ao = ao_n.outputs['AO']
    # 모서리: 둥글린 법선과 원래 법선이 벌어지는 곳
    bevel = g.node('ShaderNodeBevel', samples=12)
    bevel.inputs['Radius'].default_value = 0.034
    dot = g.node('ShaderNodeVectorMath', operation='DOT_PRODUCT')
    g.feed(dot.inputs[0], bevel.outputs['Normal'])
    g.feed(dot.inputs[1], geo.outputs['Normal'])
    edge_raw = g.ramp(g.math('SUBTRACT', 1.0, dot.outputs['Value']), 0.012, 0.16)
    broken = g.ramp(g.noise(11.0, 4.0), 0.34, 0.66, 0.2, 1.25)  # 마모를 들쭉날쭉하게
    edge = g.math('MULTIPLY', edge_raw, broken, clamp=True)

    big = g.noise(1.5, 6.0, rough=0.7)
    fine = g.noise(14.0, 4.0)
    # 긁힘: 총 길이 방향으로 늘인 가는 선 + 비스듬한 선, 군데군데만
    s1 = g.ramp(g.cell_edges(1.0, (1.3, 11.0, 9.0)), 0.004, 0.022, 1.0, 0.0)
    s2 = g.ramp(g.cell_edges(1.0, (6.5, 8.0, 2.2)), 0.003, 0.016, 1.0, 0.0)
    scratch = g.math('MULTIPLY', g.math('MAXIMUM', s1, g.math('MULTIPLY', s2, 0.7)), g.ramp(g.noise(2.6, 2.0), 0.52, 0.66), clamp=True)
    grain_cells = g.cell_edges(17.0)

    stain = g.math('MULTIPLY', g.ramp(big, 0.42, 0.66), look['mottle'], clamp=True)
    color = g.mix(linear(look['base']), linear(look['tint']), stain)
    shade = g.ramp(fine, 0.3, 0.7, 0.82, 1.2)
    scale = g.node('ShaderNodeVectorMath', operation='SCALE')
    g.feed(scale.inputs[0], color)
    g.feed(scale.inputs['Scale'], shade)
    color = scale.outputs[0]
    if look['grain']:
        crease = g.ramp(grain_cells, 0.0, 0.09, 1.0, 0.0)
        color = g.mix(color, linear(look['grime']), g.math('MULTIPLY', crease, 0.55 * look['grain']))
        rubbed = g.math('MULTIPLY', g.ramp(g.noise(3.2, 3.0), 0.55, 0.72), 0.6 * look['grain'])
        color = g.mix(color, linear(look['edge']), rubbed)
    color = g.mix(color, linear(look['edge']), g.math('MULTIPLY', scratch, look['scratch']))
    # 그린 듯한 명암: 위를 보는 면은 밝고 따뜻하게, 아래를 보는 면은 어둡게
    up = g.node('ShaderNodeSeparateXYZ')
    g.feed(up.inputs[0], geo.outputs['Normal'])
    light = g.ramp(up.outputs['Z'], -1.0, 1.0, 0.68, 1.22)
    lit = g.node('ShaderNodeVectorMath', operation='SCALE')
    g.feed(lit.inputs[0], color)
    g.feed(lit.inputs['Scale'], light)
    color = lit.outputs[0]
    # 틈의 그을음
    cavity = g.ramp(ao, 0.35, 0.95, 1.0, 0.0)
    cavity = g.math('MULTIPLY', cavity, g.ramp(g.noise(4.0, 4.0), 0.3, 0.7, 0.7, 1.15), clamp=True)
    color = g.mix(color, linear(look['grime']), g.math('MULTIPLY', cavity, 0.92))
    # 닳은 모서리 (가장 마지막: 테두리가 살아야 형태가 읽힌다)
    worn = g.math('MULTIPLY', edge, g.math('MULTIPLY', look['wear'], g.ramp(ao, 0.25, 0.8)), clamp=True)
    color = g.mix(color, linear(look['edge']), worn)

    rough = g.math('ADD', look['rough'], g.math('MULTIPLY', stain, 0.2))
    rough = g.math('ADD', rough, g.math('MULTIPLY', cavity, 0.25))
    rough = g.math('ADD', rough, g.math('MULTIPLY', g.math('SUBTRACT', fine, 0.5), 0.35))
    rough = g.math('SUBTRACT', rough, g.math('MULTIPLY', worn, 0.2))
    rough = g.math('SUBTRACT', rough, g.math('MULTIPLY', scratch, 0.12), clamp=True)
    metal = g.math('SUBTRACT', look['metal'], g.math('MULTIPLY', cavity, 0.4))
    metal = g.math('SUBTRACT', metal, g.math('MULTIPLY', stain, 0.12 if look['metal'] > 0.1 else 0.0), clamp=True)
    orm = g.node('ShaderNodeCombineXYZ')
    orm.inputs[0].default_value = 1.0
    g.feed(orm.inputs[1], rough)
    g.feed(orm.inputs[2], metal)

    # 요철: 긁힘은 파이고, 쇠는 얽은 자국, 가죽은 결
    if look['grain']:
        height = g.ramp(grain_cells, 0.0, 0.12)
        strength = 0.55 * look['grain']
    else:
        pits = g.ramp(g.noise(24.0, 2.0), 0.28, 0.42)
        height = g.math('SUBTRACT', g.math('MULTIPLY', pits, 0.5), g.math('MULTIPLY', scratch, 0.8))
        height = g.math('ADD', height, g.math('MULTIPLY', big, 0.6))
        strength = 0.45
    bump = g.node('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    bump.inputs['Distance'].default_value = 0.03
    g.feed(bump.inputs['Height'], height)
    surf = g.node('ShaderNodeBsdfPrincipled')
    g.feed(surf.inputs['Normal'], bump.outputs['Normal'])
    return g, {'color': color, 'orm': orm.outputs[0], 'emit': (0, 0, 0, 1)}, surf.outputs[0]


def glowing(mat, base, emit):
    g = Graph(mat)
    surf = g.node('ShaderNodeBsdfPrincipled')
    orm = g.node('ShaderNodeCombineXYZ')
    orm.inputs[0].default_value, orm.inputs[1].default_value, orm.inputs[2].default_value = 1.0, 0.5, 0.0
    return g, {'color': base, 'orm': orm.outputs[0], 'emit': emit}, surf.outputs[0]


def cell_color(image, cell):
    w, h = image.size
    x, y = int((cell[0] + 0.5) / 4 * w), int((cell[1] + 0.5) / 4 * h)
    k = (y * w + x) * 4
    return tuple(image.pixels[k:k + 3])


def srgb_to_linear(c):
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c) + (1.0,)


def paint(objects):
    """objects: 원본 좌표의 메시들. 새 UV 와 구운 텍스처를 쓰는 재질 하나로 바꾼다."""
    images = {i.name: i for i in bpy.data.images}
    base_img = next(i for n, i in images.items() if 'base' in n)
    emit_img = next(i for n, i in images.items() if 'mission' in n)

    # 1) 원래 UV 의 칸으로 부위를 정한다
    keys = []
    face_cells = {}
    for o in objects:
        uv = o.data.uv_layers.active.data
        cells = []
        for p in o.data.polygons:
            u = sum(uv[i].uv.x for i in p.loop_indices) / p.loop_total
            v = sum(uv[i].uv.y for i in p.loop_indices) / p.loop_total
            cells.append((int(u * 4), int(v * 4)))
        face_cells[o.name] = cells
        keys += [c for c in dict.fromkeys(cells) if c not in keys]
    assert len(keys) <= 16, f'색상표 칸은 16개까지인데 {len(keys)}개'
    print('부위', len(keys), flush=True)
    built = []
    for cell in keys:
        mat = bpy.data.materials.new(f'src_{cell[0]}_{cell[1]}')
        if cell in CELLS:
            built.append((mat, *painted(mat, LOOKS[CELLS[cell]])))
        else:
            built.append((mat, *glowing(mat, srgb_to_linear(cell_color(base_img, cell)), srgb_to_linear(cell_color(emit_img, cell)))))
    for o in objects:
        o.data.materials.clear()
        for mat, *_ in built:
            o.data.materials.append(mat)
        for p, cell in zip(o.data.polygons, face_cells[o.name]):
            p.material_index = keys.index(cell)

    # 2) 새 UV: 세 물체를 한 장에
    for o in objects:
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name='UVMap')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0015, area_weight=0.0)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.0022)
    bpy.ops.object.mode_set(mode='OBJECT')
    print('UV 펼침', flush=True)

    # 3) 굽기
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        scene.cycles.device = 'GPU'
    except Exception as e:  # GPU 가 없으면 CPU 로 굽는다
        print('GPU 사용 불가:', e)
    scene.render.bake.margin = 8
    scene.render.bake.use_clear = False

    baked = {}
    for name, size, data, fill in (('color', SIZE, False, (0.03, 0.025, 0.022, 1)), ('orm', SIZE // 2, True, (1, 0.5, 0.5, 1)),
                                   ('normal', SIZE, True, (0.5, 0.5, 1, 1)), ('emit', SIZE // 2, False, (0, 0, 0, 1))):
        img = bpy.data.images.new(f'desperado_{name}', size, size, alpha=False)
        img.generated_color = fill
        if data:
            img.colorspace_settings.name = 'Non-Color'
        for mat, g, outputs, surf in built:
            for n in [n for n in g.t.nodes if n.bl_idname in ('ShaderNodeOutputMaterial', 'ShaderNodeEmission')]:
                g.t.nodes.remove(n)
            out = g.node('ShaderNodeOutputMaterial')
            if name == 'normal':
                g.t.links.new(surf, out.inputs['Surface'])
            else:
                em = g.node('ShaderNodeEmission')
                g.feed(em.inputs['Color'], outputs[name])
                g.t.links.new(em.outputs[0], out.inputs['Surface'])
            target = g.t.nodes.get('bake_target') or g.node('ShaderNodeTexImage', name='bake_target')
            target.image = img
            g.t.nodes.active = target
        bpy.ops.object.bake(type='NORMAL' if name == 'normal' else 'EMIT')
        img.pack()
        baked[name] = img
        print('구움:', name, size, flush=True)

    # 4) 구운 텍스처를 쓰는 재질 하나로
    final = bpy.data.materials.new('desperado_painted')
    g = Graph(final)
    out = g.node('ShaderNodeOutputMaterial')
    surf = g.node('ShaderNodeBsdfPrincipled')
    g.t.links.new(surf.outputs[0], out.inputs['Surface'])
    tex = {k: g.node('ShaderNodeTexImage', image=v) for k, v in baked.items()}
    g.feed(surf.inputs['Base Color'], tex['color'].outputs['Color'])
    sep = g.node('ShaderNodeSeparateColor')
    g.feed(sep.inputs[0], tex['orm'].outputs['Color'])
    g.feed(surf.inputs['Roughness'], sep.outputs['Green'])
    g.feed(surf.inputs['Metallic'], sep.outputs['Blue'])
    nm = g.node('ShaderNodeNormalMap')
    g.feed(nm.inputs['Color'], tex['normal'].outputs['Color'])
    g.feed(surf.inputs['Normal'], nm.outputs['Normal'])
    g.feed(surf.inputs['Emission Color'], tex['emit'].outputs['Color'])
    surf.inputs['Emission Strength'].default_value = GLOW
    final.use_backface_culling = False
    for o in objects:
        o.data.materials.clear()
        o.data.materials.append(final)
        for p in o.data.polygons:
            p.material_index = 0
