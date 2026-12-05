# HUD 의 흰색 총 실루엣을 게임 총 모델(content/guns/*.glb)에서 옆모습으로 뽑는다 → client/img/guns/<무기 id>.png
# 실행: python3 tools/hud/silhouettes.py   (numpy, Pillow 필요). 총 모델이 바뀌면 다시 돌린다.
import json, os, struct
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'client/img/guns')
W = 480  # 화면 표시 최대 폭(150px)의 3배 남짓

def load(p):
    b=open(p,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); bin_=b[20+n+8:]; return j,bin_
def acc(j,bin_,i):
    a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]
    dt={5126:'f4',5123:'u2',5125:'u4',5121:'u1',5122:'i2',5120:'i1'}[a['componentType']]
    nc={'SCALAR':1,'VEC3':3}[a['type']]; sz=np.dtype(dt).itemsize*nc
    st=v.get('byteStride',sz); off=v.get('byteOffset',0)+a.get('byteOffset',0)
    raw=np.frombuffer(bin_,np.uint8,count=st*(a['count']-1)+sz,offset=off)
    idx=(np.arange(a['count'])[:,None]*st+np.arange(sz)).ravel()
    r=raw[idx].view(dt).reshape(a['count'],nc).astype(float)
    if a.get('normalized'): r/=np.iinfo(dt).max
    return r
def mat(n):
    if 'matrix' in n: return np.array(n['matrix']).reshape(4,4).T
    x,y,z,w=n.get('rotation',[0,0,0,1]); R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
    M=np.eye(4); M[:3,:3]=R*np.array(n.get('scale',[1,1,1])); M[:3,3]=n.get('translation',[0,0,0]); return M
def tris(p):
    j,b=load(p); out=[]; names=[]
    def walk(i,P):
        n=j['nodes'][i]; M=P@mat(n); names.append(n.get('name'))
        if 'mesh' in n:
            for pr in j['meshes'][n['mesh']]['primitives']:
                v=acc(j,b,pr['attributes']['POSITION']); v=v@M[:3,:3].T+M[:3,3]
                ix=acc(j,b,pr['indices']).astype(int).ravel() if 'indices' in pr else np.arange(len(v))
                out.append(v[ix].reshape(-1,3,3))
        for c in n.get('children',[]): walk(c,M)
    for r in j['scenes'][j.get('scene',0)]['nodes']: walk(r,np.eye(4))
    return np.concatenate(out),names,j.get('extensionsRequired')

def silhouette(model):
    t = tris(os.path.join(ROOT, f'content/guns/{model}.glb'))[0]
    v = t.reshape(-1, 3)
    order = np.argsort(v.max(0) - v.min(0))[::-1]
    ax = order[0] if order[0] != 1 else order[1]  # 가장 긴 가로축 = 총열 방향
    pts = t[:, :, [ax, 1]]
    if ax == 2:
        pts[:, :, 0] *= -1  # 총구가 오른쪽
    lo, hi = pts.reshape(-1, 2).min(0), pts.reshape(-1, 2).max(0)
    k = (W * 4 - 16) / (hi[0] - lo[0])
    h = int((hi[1] - lo[1]) * k) + 16
    mask = Image.new('L', (W * 4, h), 0)
    d = ImageDraw.Draw(mask)
    for tr in pts:
        d.polygon([(8 + (x - lo[0]) * k, h - 8 - (y - lo[1]) * k) for x, y in tr], fill=255)
    return mask.resize((W, h // 4), Image.LANCZOS)

def white(mask):
    im = Image.new('RGBA', mask.size, (255, 255, 255, 0))
    im.putalpha(mask)
    return im

def akimbo(mask):  # 권총 두 자루를 겹쳐서 (뒤의 것은 흐리게, 앞의 것 둘레는 비운다)
    from PIL import ImageChops, ImageFilter
    dx, dy = mask.width // 4, mask.height // 6
    size = (mask.width + dx, mask.height + dy)
    back, front = Image.new('L', size, 0), Image.new('L', size, 0)
    back.paste(mask.point(lambda a: a * 11 // 20), (dx, 0))
    front.paste(mask, (0, dy))
    gap = front.filter(ImageFilter.MaxFilter(13))
    return ImageChops.lighter(ImageChops.subtract(back, gap), front)

def kunai():  # 모델 파일이 없어 직접 그린다: 고리 손잡이 + 마름모 날, 두 자루
    mask = Image.new('L', (1920, 640), 0)
    d = ImageDraw.Draw(mask)
    for ox, oy in ((0, 40), (240, 360)):
        d.ellipse((ox + 40, oy + 50, ox + 240, oy + 190), outline=255, width=44)
        d.rectangle((ox + 220, oy + 90, ox + 640, oy + 150), fill=255)
        d.rectangle((ox + 640, oy + 60, ox + 700, oy + 180), fill=255)
        d.polygon([(ox + 700, oy + 90), (ox + 960, oy + 0), (ox + 1640, oy + 120), (ox + 960, oy + 240), (ox + 700, oy + 150)], fill=255)
    return mask.crop(mask.getbbox()).resize((480, 168), Image.LANCZOS)

os.makedirs(OUT, exist_ok=True)
for w in json.load(open(os.path.join(ROOT, 'content/weapons.json'))):
    if not w.get('model'):
        mask = kunai()
    else:
        mask = silhouette(w['model'])
        if w['kind'] == 'akimbo':
            mask = akimbo(mask)
    white(mask).save(os.path.join(OUT, f"{w['id']}.png"), optimize=True)
    print(w['id'], mask.size)
