#!/usr/bin/env python3
"""아케이드 마네킹(Mannequin_Arcade_v4)을 게임 캐릭터 뼈대(HyperFPS)로 옮긴다. glTF 변환이며 Blender MCP에서도 실행할 수 있다.

사용: python3 tools/retarget_mannequin.py   (numpy 필요, games/frontline 에서)

HyperFPS TP v10 / FP v9의 뼈 이름·방향·클립을 기반으로 공식 마네킹 v2를 만든다.
어깨·팔꿈치·손목 6개와 손가락 20개 보조 뼈에 실제 웨이트를 배분한다.
손가락 간 교차 웨이트·엄지 끝 관절·마네킹 체형의 그립과 팔꿈치 위치를 보정한다.
  3인칭: 마네킹 비율을 살린다. 키 1.60m 로 키우고 게임 뼈의 관절 위치를 마네킹 관절로 옮긴다.
         이동 키(translation)는 줄어든 다리 길이만큼 줄인다.
  1인칭: 관절 위치도 게임 것 그대로 (총·조준 위치가 달라지지 않게). 마네킹 팔 메시를 게임 관절에 맞춰 늘이고 돌린다.
"""
import json
import struct
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
CHARS = ROOT / 'content' / 'characters'
SRC = ROOT.parent.parent / 'Mannequin_Arcade_v4'
HEIGHT = 1.60  # 게임 캐릭터 키 (shared/hitbox.js)

CTYPE = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


class Glb:
    def __init__(self, path):
        b = Path(path).read_bytes()
        n = struct.unpack('<I', b[12:16])[0]
        self.j = json.loads(b[20:20 + n])
        self.bin = b[28 + n:]
        self.nodes = self.j['nodes']
        self.index = {x['name']: i for i, x in enumerate(self.nodes)}
        self.parent = {c: i for i, x in enumerate(self.nodes) for c in x.get('children', [])}
        self.data = {}  # accessor 번호 → 배열 (새로 쓸 때 이 값을 쓴다)

    def acc(self, i):
        if i not in self.data:
            a = self.j['accessors'][i]
            v = self.j['bufferViews'][a['bufferView']]
            t, c = CTYPE[a['componentType']], NCOMP[a['type']]
            off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
            size = t().itemsize * c
            stride = v.get('byteStride') or size
            raw = np.frombuffer(self.bin, np.uint8, stride * (a['count'] - 1) + size, off)
            rows = np.lib.stride_tricks.as_strided(raw, (a['count'], size), (stride, 1))
            self.data[i] = np.frombuffer(rows.tobytes(), t).reshape(a['count'], c).copy()
        return self.data[i]

    def add(self, arr, ctype, typ, minmax=False):
        a = {'componentType': ctype, 'type': typ, 'count': len(arr)}
        if minmax:
            a['min'], a['max'] = arr.min(0).tolist(), arr.max(0).tolist()
        self.j['accessors'].append(a)
        i = len(self.j['accessors']) - 1
        self.data[i] = np.ascontiguousarray(arr, CTYPE[ctype]).reshape(len(arr), NCOMP[typ])
        return i

    def local(self, i):
        x = self.nodes[i]
        qx, qy, qz, qw = x.get('rotation', [0, 0, 0, 1])
        R = np.array([[1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
                      [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
                      [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)]])
        M = np.eye(4)
        M[:3, :3] = R * np.array(x.get('scale', [1, 1, 1]))
        M[:3, 3] = x.get('translation', [0, 0, 0])
        return M

    def world(self, i):
        M = self.local(i)
        return self.world(self.parent[i]) @ M if i in self.parent else M

    def pos(self, name):
        return self.world(self.index[name])[:3, 3].copy()

    def save(self, path):
        """쓰이는 accessor 만 새 버퍼에 담는다 (갈아 끼운 옛 메시는 버린다)"""
        j = self.j
        used = []
        def ref(i):
            if i not in used:
                used.append(i)
            return used.index(i)
        # 먼저 값을 읽고 번호를 새로 매긴다
        for m in j['meshes']:
            for p in m['primitives']:
                p['attributes'] = {k: ref(v) for k, v in p['attributes'].items()}
                p['indices'] = ref(p['indices'])
        for s in j['skins']:
            s['inverseBindMatrices'] = ref(s['inverseBindMatrices'])
        for a in j.get('animations', []):
            for s in a['samplers']:
                s['input'], s['output'] = ref(s['input']), ref(s['output'])
        blob, views, accs = bytearray(), [], []
        for i in used:
            arr = self.acc(i)
            a = dict(j['accessors'][i])
            a.pop('byteOffset', None)
            a['bufferView'], a['count'] = len(views), len(arr)
            raw = arr.tobytes()
            views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(raw)})
            blob += raw + b'\0' * (-len(raw) % 4)
            accs.append(a)
        j['accessors'], j['bufferViews'], j['buffers'] = accs, views, [{'byteLength': len(blob)}]
        text = json.dumps(j, separators=(',', ':')).encode()
        text += b' ' * (-len(text) % 4)
        out = struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(blob)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(blob), b'BIN\0') + blob
        Path(path).write_bytes(out)
        print(f'저장: {path.name} ({len(out) / 1024:.0f}KB)')


SIDE = {'Left': 'L', 'Right': 'R'}
FINGER = {'Index': 'index', 'Middle': 'middle', 'Ring': 'ring', 'Little': 'pinky', 'Thumb': 'thumb'}


def lerp(a, b, t):
    return a + (b - a) * t


def mannequin_joints(m, k):
    """게임 뼈 이름 → 마네킹에서 그 관절의 자리 (게임 좌표가 아니라 마네킹 좌표 × k)"""
    P = lambda n: m.pos(n) * k
    out = {'Hips': P('pelvis'), 'Spine': P('spine'), 'Spine1': lerp(P('spine'), P('chest'), 0.5), 'Chest': P('chest'), 'Neck': P('neck'), 'Head': P('head')}
    for S, s in SIDE.items():
        out[f'{S}Shoulder'] = lerp(P(f'clavicle.{s}'), P(f'upper_arm.{s}'), 0.18)
        out[f'{S}UpperArm'] = P(f'upper_arm.{s}')
        out[f'{S}ForeArm'] = P(f'forearm.{s}')
        out[f'{S}Hand'] = P(f'hand.{s}')
        out[f'{S}ForeArmTwist'] = lerp(P(f'forearm.{s}'), P(f'hand.{s}'), 0.5)
        for F, f in FINGER.items():
            n = 2 if f == 'thumb' else 3
            for i in range(1, n + 1):
                out[f'{S}{F}{i}'] = P(f'{f}.0{i}.{s}')
        # The source thumb has two segments. Split its actual distal segment,
        # rather than extending the proximal segment beyond the mesh.
        prim = m.j['meshes'][0]['primitives'][0]['attributes']
        pos = m.acc(prim['POSITION']).astype(float) * k
        js, ws = m.acc(prim['JOINTS_0']), m.acc(prim['WEIGHTS_0'])
        source_joint = m.j['skins'][0]['joints'].index(m.index[f'thumb.02.{s}'])
        rows = np.any((js == source_joint) & (ws > .45), axis=1)
        axis = m.world(m.index[f'thumb.02.{s}'])[:3, 1]
        axis /= np.linalg.norm(axis)
        length = np.clip(np.quantile((pos[rows] - out[f'{S}Thumb2']) @ axis, .95), .018*k, .038*k)
        out[f'{S}Thumb3'] = out[f'{S}Thumb2'] + axis * length * .45
        if f'thigh.{s}' in m.index:
            for G, g in (('UpperLeg', 'thigh'), ('LowerLeg', 'shin'), ('Foot', 'foot'), ('Toe', 'toe')):
                out[f'{S}{G}'] = P(f'{g}.{s}')
    # Use one shared distal length: the source surface has sub-millimetre
    # asymmetry, but mirrored weapon grips require symmetric joint centres.
    out['RightThumb3'] = out['LeftThumb3'] * np.array([-1., 1., 1.])
    return out


def child_of(name):
    """뼈 방향을 정하는 다음 관절"""
    for S in SIDE:
        if name.startswith(S):
            part = name[len(S):]
            chain = {'Shoulder': 'UpperArm', 'UpperArm': 'ForeArm', 'ForeArm': 'Hand', 'ForeArmTwist': 'Hand', 'Hand': 'Middle1', 'UpperLeg': 'LowerLeg', 'LowerLeg': 'Foot', 'Foot': 'Toe'}
            if part in chain:
                return S + chain[part]
            if part[:-1] in FINGER and part[-1] in '12':
                return S + part[:-1] + str(int(part[-1]) + 1)
    return None


def skin_weights(m, game_index, joints_k, k, supports=False):
    """마네킹 웨이트 → 게임 뼈 웨이트 (정점 × 게임 관절). 보조 관절(트위스트·삼각근…)은 가까운 게임 뼈에 합친다"""
    prim = m.j['meshes'][0]['primitives'][0]['attributes']
    pos = m.acc(prim['POSITION']).astype(float) * k
    ji, jw = m.acc(prim['JOINTS_0']), m.acc(prim['WEIGHTS_0']).astype(float)
    names = [m.nodes[n]['name'] for n in m.j['skins'][0]['joints']]
    W = np.zeros((len(pos), len(game_index)))
    spine_t = np.clip((pos[:, 1] - joints_k['Spine'][1]) / (joints_k['Chest'][1] - joints_k['Spine'][1]), 0, 1)

    def targets(n):
        if n == 'pelvis': return [('Hips', 1)]
        if n == 'spine': return [('Spine', 1 - spine_t), ('Spine1', spine_t)]
        if n in ('chest', 'neck', 'head'): return [(n.capitalize(), 1)]
        if n.startswith('SOCKET'): return [('Chest', 1)]
        base, s = n[:-2], n[-1]
        S = 'Left' if s == 'L' else 'Right'
        simple = {'clavicle': 'Shoulder', 'shoulder_socket': 'UpperArm', 'deltoid': 'UpperArm', 'upper_arm': 'UpperArm', 'upper_arm_twist.01': 'UpperArm', 'forearm': 'ForeArm', 'hand': 'Hand', 'forearm_twist.02': 'ForeArmTwist', 'thigh': 'UpperLeg', 'shin': 'LowerLeg', 'foot': 'Foot', 'toe': 'Toe'}
        if supports and base == 'deltoid': return [(S + 'ShoulderSupport', 1)]
        if supports and base == 'elbow_volume': return [(S + 'ElbowSupport', 1)]
        if base in simple: return [(S + simple[base], 1)]
        if base == 'forearm_twist.01': return [(S + 'ForeArm', 0.5), (S + 'ForeArmTwist', 0.5)]
        if base == 'elbow_volume': return [(S + 'UpperArm', 0.5), (S + 'ForeArm', 0.5)]
        if base == 'scapula': return [('Chest', 0.6), (S + 'Shoulder', 0.4)]
        f, i = base.split('.')
        F = next(F for F, v in FINGER.items() if v == f)
        return [(f'{S}{F}{int(i)}', 1)]

    for slot in range(4):
        for b in np.unique(ji[:, slot]):
            rows = np.nonzero((ji[:, slot] == b) & (jw[:, slot] > 0))[0]
            if not len(rows): continue
            for name, share in targets(names[b]):
                s = share[rows] if isinstance(share, np.ndarray) else share
                col = game_index[name] if name in game_index else game_index['ViewmodelChest']  # 1인칭 뼈대의 몸통은 가슴 하나
                W[rows, col] += jw[rows, slot] * s
    return W


def isolate_finger_weights(W, positions, names, joints):
    """Finger pads must follow their own chain, not adjacent fingers.
    Source automatic weights crossed ring/little and index/middle phalanges.
    Assign distal vertices to the closest anatomical finger centreline and
    blend only adjacent joints of that chain, including the palm transition.
    """
    index = {name: i for i, name in enumerate(names)}
    for side in SIDE:
        digit_cols = [index[side+finger+str(k)] for finger in FINGER for k in (1,2,3)]
        candidates = np.nonzero(W[:, digit_cols].sum(1) > .48)[0]
        p = positions[candidates]
        rows = []
        for finger in FINGER:
            points = np.array([joints[side+finger+str(k)] for k in (1,2,3)])
            axis = points[-1]-points[-2];axis /= np.linalg.norm(axis)
            end = points[-1]+axis*(.017 if finger=='Thumb' else .015)
            chain = np.vstack([points,end])
            distance = np.full(len(p), np.inf)
            for a,b in zip(chain,chain[1:]):
                t = np.clip((p-a)@(b-a)/np.dot(b-a,b-a), 0, 1)
                distance = np.minimum(distance, np.linalg.norm(p-a-t[:,None]*(b-a),axis=1))
            rows.append(distance)
        owner = np.argmin(rows,axis=0)
        for fi,finger in enumerate(FINGER):
            selected = candidates[owner==fi]
            if not len(selected):continue
            points = np.array([joints[side+finger+str(k)] for k in (1,2,3)])
            axis=points[-1]-points[0];axis/=np.linalg.norm(axis)
            u=(positions[selected]-points[0])@axis
            knots=(points-points[0])@axis
            W[selected]=0
            # Narrow joint transitions preserve the phalanx volumes.
            b0=np.clip((u+.007)/.014,0,1)
            b1=np.clip((u-knots[1]+.005)/.010,0,1)
            b2=np.clip((u-knots[2]+.004)/.008,0,1)
            W[selected,index[side+'Hand']]=1-b0
            W[selected,index[side+finger+'1']]=b0*(1-b1)
            W[selected,index[side+finger+'2']]=b0*b1*(1-b2)
            W[selected,index[side+finger+'3']]=b0*b1*b2


def smooth_hand_weights(W, indices, names):
    """Smooth along real mesh edges, never across the gap between fingers."""
    faces=indices.reshape(-1,3)
    edges=np.vstack([faces[:,[0,1]],faces[:,[1,2]],faces[:,[2,0]]])
    edges=np.vstack([edges,edges[:,::-1]])
    degree=np.bincount(edges[:,0],minlength=len(W)).clip(1)
    hand_cols=[i for i,n in enumerate(names) if any(n==s+'Hand' or any(n.startswith(s+f) for f in FINGER) for s in SIDE)]
    mask=W[:,hand_cols].sum(1)>.65
    allowed=W>1e-6
    for _ in range(3):
        sums=np.zeros_like(W);np.add.at(sums,edges[:,0],W[edges[:,1]])
        W[mask]=W[mask]*.65+(sums/degree[:,None])[mask]*.35
        W[~allowed]=0
        W/=W.sum(1,keepdims=True)


def support_weights(W, names):
    """Move shared crease weights to the midpoint joints driven by charik.js.
    This changes weights only; the mannequin's vertices and proportions stay intact.
    """
    index = {name: i for i, name in enumerate(names)}
    specs = [('ShoulderSupport', 'UpperArm', ['Shoulder']),
             ('ElbowSupport', 'ForeArm', ['UpperArm']),
             ('WristSupport', 'Hand', ['ForeArm', 'ForeArmTwist'])]
    for finger in FINGER:
        for k in (1, 2):
            parent = 'Hand' if k == 1 else finger + '1'
            parents = [parent, 'WristSupport'] if k == 1 else [parent, finger + '1Support']
            specs.append((finger + str(k) + 'Support', finger + str(k), parents))
    counts = {}
    for side in SIDE:
        for helper, child, parents in specs:
            hi, ci = index[side + helper], index[side + child]
            pi = [index[side + n] for n in parents]
            parent = W[:, pi].sum(1)
            shared = np.minimum(W[:, ci], parent)
            W[:, ci] -= shared
            scale = np.divide(parent - shared, parent, out=np.ones_like(parent), where=parent > 1e-12)
            W[:, pi] *= scale[:, None]
            W[:, hi] += 2 * shared
            counts[side + helper] = int(np.count_nonzero(W[:, hi] > 1e-6))
    return counts


def top4(W):
    order = np.argsort(-W, axis=1)[:, :4]
    w = np.take_along_axis(W, order, 1)
    w /= w.sum(1, keepdims=True)
    order[w == 0] = 0
    return order.astype(np.uint8), w.astype(np.float32)


def rot_between(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)


def warp(W, pos, nrm, names, src, dst):
    """src 관절 자리에 만든 메시를 dst 관절 자리로: 뼈마다 (방향 돌리기 + 길이 방향으로 늘이기), 웨이트로 섞는다"""
    P, N = np.zeros_like(pos), np.zeros_like(nrm)
    A = {}
    def affine(name):
        if name not in A:
            c = child_of(name)
            if c and c in src:
                u, v = src[c] - src[name], dst[c] - dst[name]
                axis = u / np.linalg.norm(u)
                stretch = np.eye(3) + (np.linalg.norm(v) / np.linalg.norm(u) - 1) * np.outer(axis, axis)
                A[name] = rot_between(u, v) @ stretch
            else:  # 끝마디·몸통: 부모와 같은 변형
                up = None
                for p in src:
                    if child_of(p) == name: up = p; break
                A[name] = affine(up) if up and name[-1] == '3' else np.eye(3)
        return A[name]
    for i, name in enumerate(names):
        rows = np.nonzero(W[:, i])[0]
        if not len(rows): continue
        M = affine(name)
        P[rows] += W[rows, i, None] * ((pos[rows] - src[name]) @ M.T + dst[name])
        N[rows] += W[rows, i, None] * (nrm[rows] @ np.linalg.inv(M))
    P /= W.sum(1, keepdims=True)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    return P, N


def regions(old, names, kind):
    """옷으로 가리는 몸 영역(_REGION): 옛 몸에서 뼈마다 가장 많은 번호를 가져온다"""
    prim = old.j['meshes'][0]['primitives'][0]['attributes']
    ji, jw = old.acc(prim['JOINTS_0']), old.acc(prim['WEIGHTS_0'])
    reg = old.acc(prim['_REGION'])[:, 0].astype(int)
    main = ji[np.arange(len(ji)), jw.argmax(1)]
    table = {}
    for b in range(len(names)):
        r = reg[main == b]
        if len(r): table[b] = np.bincount(r).argmax()
    for b, n in enumerate(names):
        if b not in table:  # 정점이 없던 뼈(손가락 끝 등)는 같은 쪽 손의 번호
            side = next((s for s in SIDE if n.startswith(s)), None)
            h = names.index(f'{side}Hand') if side else None
            table[b] = table.get(h, 0)
    return table


def build(old_name, new_name, mannequin_file, kind):
    g = Glb(CHARS / f'{old_name}.glb')
    m = Glb(SRC / mannequin_file)
    skin = g.j['skins'][0]
    names = [g.nodes[n]['name'] for n in skin['joints']]
    game_index = {n: i for i, n in enumerate(names)}
    old_world = {i: g.world(i) for i in range(len(g.nodes))}
    old_pos = {n: old_world[g.index[n]][:3, 3].copy() for n in g.index}
    mprim = m.j['meshes'][0]['primitives'][0]
    raw = m.acc(mprim['attributes']['POSITION']).astype(float)
    nrm = m.acc(mprim['attributes']['NORMAL']).astype(float)

    if kind == 'tp':
        k = HEIGHT / raw[:, 1].max()
        J = mannequin_joints(m, k)
        new_pos = dict(J)
        hand_k = np.linalg.norm(J['RightMiddle1'] - J['RightHand']) / np.linalg.norm(old_pos['RightMiddle1'] - old_pos['RightHand'])
        for S in SIDE:  # 손바닥 그립: 손 크기에 맞춘 자리
            off = old_pos[f'{S}HandGrip'] - old_pos[f'{S}Hand']
            off[0] *= hand_k
            new_pos[f'{S}HandGrip'] = J[f'{S}Hand'] + off
        new_pos['WeaponRoot'] = new_pos['RightHandGrip']
        new_pos['LeftHandIK'] = new_pos['LeftHandGrip']
        new_pos['BackWeaponSocket'] = J['Chest'] + (old_pos['BackWeaponSocket'] - old_pos['Chest'])
        new_pos['HipWeaponSocket'] = J['Hips'] + (old_pos['HipWeaponSocket'] - old_pos['Hips'])
        new_pos['Root'] = old_pos['Root']
        move_k = (J['Hips'][1] - J['LeftFoot'][1]) / (old_pos['Hips'][1] - old_pos['LeftFoot'][1])
        W = skin_weights(m, game_index, J, k)
        P, N = raw * k, nrm
        print(f'3인칭: 배율 {k:.3f}, 이동 키·걸음 길이 배율 {move_k:.3f}, 손 배율 {hand_k:.3f}')
        for n in ('Hips', 'Chest', 'Neck', 'Head', 'RightUpperArm', 'RightHand'):
            print(f'  {n:14s} 높이 {old_pos[n][1]:.3f} → {new_pos[n][1]:.3f}')
    else:
        # 마네킹(정면 +Z, 캐릭터 오른쪽 -X) → 카메라 공간(정면 -Z, 오른쪽 +X): Y 축으로 180°, 위팔 관절 가운데를 맞춘다
        flip = np.array([-1.0, 1.0, -1.0])
        J = {n: p * flip for n, p in mannequin_joints(m, 1.0).items()}
        mid = lambda d: (d['LeftUpperArm'] + d['RightUpperArm']) / 2
        shift = mid(old_pos) - mid(J)
        J = {n: p + shift for n, p in J.items()}
        W = skin_weights(m, game_index, J, 1.0)
        new_pos = {}
        src = {n: J.get(n, old_pos[n]) for n in game_index}
        src['ViewmodelChest'] = old_pos['ViewmodelChest']
        dst = {n: old_pos[n] for n in game_index}
        isolate_finger_weights(W, raw * flip + shift, names, src)
        smooth_hand_weights(W, m.acc(mprim['indices']), names)
        P, N = warp(W, raw * flip + shift, nrm * flip, names, src, dst)
        # The blended non-uniform fit changes the surface tangent. Recompute
        # smooth normals from that surface, rather than blending rigid normals.
        faces=m.acc(mprim['indices']).reshape(-1,3)
        fn=np.cross(P[faces[:,1]]-P[faces[:,0]],P[faces[:,2]]-P[faces[:,0]])
        N=np.zeros_like(P)
        for corner in range(3):np.add.at(N,faces[:,corner],fn)
        N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-12)
        move_k = 1.0

    # Geometry fitting uses the original semantic joints. Only then distribute
    # the deformation weights onto the v10/v9 shoulder/elbow/wrist/finger supports.
    W = skin_weights(m, game_index, J, k if kind == 'tp' else 1.0, supports=True)
    isolate_finger_weights(W, P, names, new_pos if kind == 'tp' else old_pos)
    helpers = support_weights(W, names)

    # ── 뼈: 방향(월드 회전)은 그대로, 자리만 옮긴다 ──
    moved = {}
    def new_world(i):
        if i not in moved:
            M = old_world[i].copy()
            n = g.nodes[i]['name']
            parent = new_world(g.parent[i]) if i in g.parent else np.eye(4)
            if n in new_pos:
                M[:3, 3] = new_pos[n]
            else:
                M[:3, 3] = (parent @ g.local(i))[:3, 3]
            moved[i] = M
        return moved[i]
    old_local_t = {i: np.array(x.get('translation', [0, 0, 0]), float) for i, x in enumerate(g.nodes)}
    worlds = {i: new_world(i) for i in range(len(g.nodes))}
    new_local_t = {}
    for i in range(len(g.nodes)):
        parent = worlds[g.parent[i]] if i in g.parent else np.eye(4)
        new_local_t[i] = (np.linalg.inv(parent) @ worlds[i])[:3, 3]
    for i, x in enumerate(g.nodes):
        if new_pos:
            x['translation'] = [float(v) for v in new_local_t[i]]
    if new_pos:
        for a in g.j['animations']:
            for c in a['channels']:
                if c['target']['path'] != 'translation': continue
                i = c['target']['node']
                s = a['samplers'][c['sampler']]
                val = g.acc(s['output']).astype(float)
                s['output'] = g.add(new_local_t[i] + (val - old_local_t[i]) * move_k, 5126, 'VEC3')
        ibm = np.array([np.linalg.inv(worlds[n]).T.reshape(16) for n in skin['joints']])
        skin['inverseBindMatrices'] = g.add(ibm, 5126, 'MAT4')

    # ── 메시 ──
    old = Glb(CHARS / f'{old_name}.glb')
    table = regions(old, names, kind)
    ji, jw = top4(W)
    reg = np.array([table[b] for b in ji[:, 0]], np.float32)[:, None]
    idx = m.acc(mprim['indices'])
    prim = g.j['meshes'][0]['primitives'][0]
    prim['attributes'] = {
        'POSITION': g.add(P.astype(np.float32), 5126, 'VEC3', minmax=True),
        'NORMAL': g.add(N.astype(np.float32), 5126, 'VEC3'),
        'JOINTS_0': g.add(ji, 5121, 'VEC4'),
        'WEIGHTS_0': g.add(jw, 5126, 'VEC4'),
        '_REGION': g.add(reg, 5126, 'SCALAR'),
    }
    prim['indices'] = g.add(idx, m.j['accessors'][mprim['indices']]['componentType'], 'SCALAR')
    mat = dict(m.j['materials'][0])
    mat['name'] = 'MAT_Body_Neutral'
    g.j['materials'][prim['material']] = mat
    tris = len(idx) // 3
    print(f'  정점 {len(P)}, 삼각형 {tris}, y {P[:, 1].min():.3f} ~ {P[:, 1].max():.3f}')
    if kind == 'tp':
        g.nodes[g.index['LeftUpperArm']].setdefault('extras', {})['magazinePoles'] = {
            'ar_lancer_v_7': [-.15,-.4,.6], 'smg_hornet_v_5': [-.15,-.6,.6], 'sr_longbow_v_2': [-.15,-.4,.6]}
        for side in SIDE:
            g.nodes[g.index[side+'Thumb1']].setdefault('extras', {})['reloadFingerOffset'] = [-.125, -.25, -.25]
    g.j.setdefault('extras', {}).update(mannequinRuntimeVersion=2, mannequinSource=mannequin_file, skeletonSource=old_name, supportJointCount=26, weaponHoldInset=.035 if kind == 'tp' else 0)
    g.save(CHARS / f'{new_name}.glb')
    return {'source': mannequin_file, 'skeleton': old_name, 'output': new_name, 'helpers': helpers, 'vertices': len(P), 'triangles': tris}


if __name__ == '__main__':
    report = {
        'tp': build('hyperfps_thirdperson_v_10', 'mannequin_thirdperson_v_2', 'mannequin_arcade_v4.glb', 'tp'),
        'fp': build('hyperfps_viewmodel_v_9', 'mannequin_viewmodel_v_2', 'mannequin_arcade_arms_v4.glb', 'fp'),
    }
    out = ROOT / 'art/animations/reloads_v7'
    out.mkdir(parents=True, exist_ok=True)
    (out / 'mannequin_build_report.json').write_text(json.dumps(report, indent=2) + '\n')
    index = CHARS / 'index.json'
    ids = json.loads(index.read_text())
    add = [i for i in ('mannequin_thirdperson_v_2', 'mannequin_viewmodel_v_2') if i not in ids]
    if add:
        index.write_text(json.dumps(sorted(ids + add), ensure_ascii=False) + '\n')
