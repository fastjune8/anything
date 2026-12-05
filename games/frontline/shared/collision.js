// 서버/클라이언트 공용 충돌 판정 (THREE 의존 없음)
const NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export function normalOf(i) { return NORMALS[i] || NORMALS[2]; }

export function rayBox(o, d, b, maxT) {
  let tmin = 0, tmax = maxT, n = -1;
  // X
  if (Math.abs(d.x) < 1e-9) { if (o.x < b.minX || o.x > b.maxX) return null; }
  else {
    let t1 = (b.minX - o.x) / d.x, t2 = (b.maxX - o.x) / d.x, nn = 1;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; nn = 0; }
    if (t1 > tmin) { tmin = t1; n = nn; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (Math.abs(d.y) < 1e-9) { if (o.y < b.minY || o.y > b.maxY) return null; }
  else {
    let t1 = (b.minY - o.y) / d.y, t2 = (b.maxY - o.y) / d.y, nn = 3;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; nn = 2; }
    if (t1 > tmin) { tmin = t1; n = nn; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (Math.abs(d.z) < 1e-9) { if (o.z < b.minZ || o.z > b.maxZ) return null; }
  else {
    let t1 = (b.minZ - o.z) / d.z, t2 = (b.maxZ - o.z) / d.z, nn = 5;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; nn = 4; }
    if (t1 > tmin) { tmin = t1; n = nn; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (n < 0) return null; // 박스 내부에서 시작
  return { t: tmin, n };
}

// ───── 경사로 ─────
// 경사로 충돌 박스: 보통 박스에 ramp = { axis: 'x'|'z', up: 1|-1 } 가 붙은 것. minY = 바닥, maxY = 높은 쪽 꼭대기.
// 윗면은 axis 방향으로 up 쪽이 높아지는 평면. 그 아래는 꽉 차 있다 (쐐기 모양).
const rampU = (c, x, z) => (c.ramp.axis === 'x' ? x : z);
const rampLen = c => (c.ramp.axis === 'x' ? c.maxX - c.minX : c.maxZ - c.minZ);
// (x, z) 에서 경사로 윗면 높이 (범위 밖이면 가까운 끝)
export function rampHeight(c, x, z) {
  const lo = c.ramp.axis === 'x' ? c.minX : c.minZ, len = rampLen(c);
  let f = (rampU(c, x, z) - lo) / len;
  if (c.ramp.up < 0) f = 1 - f;
  return c.minY + (c.maxY - c.minY) * Math.min(1, Math.max(0, f));
}
// 반지름 r 인 발이 (x, z) 에 있을 때 발밑 경사로의 가장 높은 곳 (발이 닿는 높이)
export function rampTop(c, x, z, r) {
  const hiX = c.ramp.axis === 'x' ? (c.ramp.up > 0 ? Math.min(x + r, c.maxX) : Math.max(x - r, c.minX)) : x;
  const hiZ = c.ramp.axis === 'z' ? (c.ramp.up > 0 ? Math.min(z + r, c.maxZ) : Math.max(z - r, c.minZ)) : z;
  return rampHeight(c, hiX, hiZ);
}
// 광선과 쐐기: 박스 범위를 지나는 구간에서, 윗면 평면 아래에 있는 첫 지점
export function rayRamp(o, d, c, maxT) {
  let tmin = 0, tmax = maxT, n = -1;
  for (const [ax, lo, hi, nLo, nHi] of [['x', c.minX, c.maxX, 1, 0], ['y', c.minY, c.maxY, 3, 2], ['z', c.minZ, c.maxZ, 5, 4]]) {
    if (Math.abs(d[ax]) < 1e-9) { if (o[ax] < lo || o[ax] > hi) return null; continue; }
    let t1 = (lo - o[ax]) / d[ax], t2 = (hi - o[ax]) / d[ax], nn = nLo;
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t; nn = nHi; }
    if (t1 > tmin) { tmin = t1; n = nn; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  // 윗면 아래쪽: f(t) = y - 윗면높이 <= 0  (f 는 t 에 대해 1차식)
  const k = (c.maxY - c.minY) / rampLen(c), lo = c.ramp.axis === 'x' ? c.minX : c.minZ, hi = c.ramp.axis === 'x' ? c.maxX : c.maxZ;
  const ou = c.ramp.axis === 'x' ? o.x : o.z, du = c.ramp.axis === 'x' ? d.x : d.z;
  const A = c.ramp.up > 0 ? o.y - c.minY - k * (ou - lo) : o.y - c.minY - k * (hi - ou);
  const B = c.ramp.up > 0 ? d.y - k * du : d.y + k * du;
  if (Math.abs(B) < 1e-12) { if (A > 0) return null; }
  else if (B > 0) { tmax = Math.min(tmax, -A / B); }
  else { const t = -A / B; if (t > tmin) { tmin = t; n = 2; } } // 윗면으로 들어감 (위를 향한 면으로 친다)
  if (tmin > tmax || n < 0) return null;
  return { t: tmin, n };
}

// A finite round rail in its authored space. Horizontal map compaction makes
// the world section elliptical; transform the ray, keeping its world-distance t.
// The enclosing AABB is only metadata, never a solid wall across the rail gaps.
export function rayBeam(o, d, c, maxT) {
  const b=c.beam,s=b.scaleXZ,dx=b.dx/s,dy=b.dy,dz=b.dz/s,len=Math.hypot(dx,dy,dz);
  if(len<1e-9)return null;
  const ux=dx/len,uy=dy/len,uz=dz/len,half=len/2;
  const px=(o.x-(c.minX+c.maxX)/2)/s,py=o.y-(c.minY+c.maxY)/2,pz=(o.z-(c.minZ+c.maxZ)/2)/s;
  const vx=d.x/s,vy=d.y,vz=d.z/s,pu=px*ux+py*uy+pz*uz,vu=vx*ux+vy*uy+vz*uz;
  const rx=px-pu*ux,ry=py-pu*uy,rz=pz-pu*uz,wx=vx-vu*ux,wy=vy-vu*uy,wz=vz-vu*uz;
  const C=rx*rx+ry*ry+rz*rz-b.r*b.r;
  if(C<0&&Math.abs(pu)<half)return null; // Match rayBox's inside-origin convention.
  let best=maxT,normal=null;
  const take=(t,nx,ny,nz)=>{
    if(t<0||t>=best)return;
    best=t;nx/=s;nz/=s;
    normal=Math.abs(nx)>Math.abs(ny)&&Math.abs(nx)>Math.abs(nz)?(nx>0?0:1):Math.abs(ny)>Math.abs(nz)?(ny>0?2:3):(nz>0?4:5);
  };
  const A=wx*wx+wy*wy+wz*wz,B=rx*wx+ry*wy+rz*wz,disc=B*B-A*C;
  if(A>1e-12&&disc>=0) {
    const t=(-B-Math.sqrt(disc))/A;
    if(Math.abs(pu+t*vu)<=half+1e-9)take(t,rx+t*wx,ry+t*wy,rz+t*wz);
  }
  if(Math.abs(vu)>1e-12)for(const q of [-1,1]) {
    const t=(q*half-pu)/vu,x=rx+t*wx,y=ry+t*wy,z=rz+t*wz;
    if(x*x+y*y+z*z<=b.r*b.r+1e-10)take(t,q*ux,q*uy,q*uz);
  }
  return normal===null?null:{t:best,n:normal};
}

export function rayWorld(o, d, colliders, maxT = 400) {
  let best = maxT, n = -1, noImpact = false, windowId;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.noRaycast) continue; // Movement-only grilles keep their open firing lines.
    const h = c.beam ? rayBeam(o, d, c, best) : c.ramp ? rayRamp(o, d, c, best) : rayBox(o, d, c, best);
    if (h && h.t < best) { best = h.t; n = h.n; noImpact = !!c.noImpact; windowId=c.windowId; }
  }
  if (d.y < -1e-6) { // 지면
    const t = -o.y / d.y;
    if (t > 0 && t < best) { best = t; n = 2; noImpact = false; windowId=undefined; }
  }
  return { t: best, n, ...(noImpact ? { noImpact: true } : {}), ...(windowId!==undefined?{windowId}:{}) };
}

// Legacy/anchor FX carry a face normal rather than a collider id. Match the actual
// hit face with room for the server's 0.01m position rounding. Visible proxies
// (sandbags, tree trunks, model collision) keep their normal impact effects.
export function allowsImpact(point, n, colliders) {
  if(n<0 || n>5) return false;
  const axis=['x','x','y','y','z','z'][n], face=['maxX','minX','maxY','minY','maxZ','minZ'][n];
  const onFace=c=>Math.abs(point[axis]-c[face])<=.025 &&
    point.x>=c.minX-.025 && point.x<=c.maxX+.025 &&
    point.y>=c.minY-.025 && point.y<=c.maxY+.025 &&
    point.z>=c.minZ-.025 && point.z<=c.maxZ+.025;
  const hidden=colliders.some(c=>c.noImpact && onFace(c));
  return !hidden || colliders.some(c=>!c.noImpact && onFace(c));
}
