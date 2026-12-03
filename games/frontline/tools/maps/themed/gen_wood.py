"""Original seamless 512px timber PBR tile. Standard-library only, no source images."""
import math, struct, zlib, hashlib, json
from pathlib import Path
N=512
root=Path(__file__).parent/'surfaces'
def png(name, rgb):
    def chunk(tag,data):
        return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data)&0xffffffff)
    raw=b''.join(b'\0'+bytes(rgb[y*N*3:(y+1)*N*3]) for y in range(N))
    data=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',N,N,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b'')
    (root/name).write_bytes(data)
    return hashlib.sha256(data).hexdigest()
heights=[]
for y in range(N):
    for x in range(N):
        u=x/N*math.tau;v=y/N*math.tau
        # Unequal growth rings and slow wandering grain, rather than repeated ribs.
        warp=2.8*math.sin(v)+1.3*math.sin(v*2+u)+.7*math.sin(v*5-u*2)
        rings=10*u+warp+1.6*math.sin(u*3)+.6*math.sin(u*7)
        grain=.6*math.sin(rings)+.2*math.sin(rings*4)+.14*math.sin(93*u+warp*4)
        grain+=.45*math.sin(u*2+math.sin(v))+.12*math.sin(171*u+117*v)
        heights.append(grain)
color=[];normal=[];orm=[]
clamp=lambda n:max(0,min(255,round(n)))
for y in range(N):
    for x in range(N):
        i=y*N+x;g=heights[i]
        tone=198+g*9
        color.extend([clamp(tone+8),clamp(tone),clamp(tone-15)])
        dx=heights[y*N+(x+1)%N]-heights[y*N+(x-1)%N]
        dy=heights[((y+1)%N)*N+x]-heights[((y-1)%N)*N+x]
        normal.extend([clamp(128-dx*3),clamp(128+dy*3),255])
        orm.extend([255,clamp(224+g*5),0])
outputs={f'wood-{name}.png':png(f'wood-{name}.png',data) for name,data in [('color',color),('normal',normal),('orm',orm)]}
(root/'wood-source.json').write_text(json.dumps({'author':'FRONTIER project','source':'tools/maps/themed/gen_wood.py','license':'Original project asset; no third-party inputs','outputs':outputs},indent=2)+'\n')
