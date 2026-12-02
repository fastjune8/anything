import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Bounded, visual-only ambience: one sign atlas, one fixture batch, one particle draw.
// No shadow-casting point lights, full-screen bloom, or particles at player eye height.
export function createAmbience(scene) {
  const root = new THREE.Group(); root.name = 'Map ambience'; scene.add(root);
  const resources = new Set();
  const own = value => { resources.add(value); return value; };
  const stats = { signs: 0, particles: 0, meshes: 0 };
  function clear() {
    root.clear();
    for (const r of resources) r.dispose();
    resources.clear();
    stats.signs = stats.particles = stats.meshes = 0;
  }
  function add(geometry, material) {
    const mesh = new THREE.Mesh(own(geometry), material); mesh.frustumCulled = true;
    root.add(mesh); stats.meshes++; return mesh;
  }
  function setMap(layout) {
    clear();
    if (!layout.presentation) return;
    const { theme, scale: s } = layout.presentation;
    const amber = theme === 'aster' ? '#efcf8a' : theme === 'courtyard' ? '#f5d897' : '#d5e3be';
    const signs = layout.signs || [];
    if (signs.length) {
      const cols = 4, cellW = 512, cellH = 256, rows = Math.ceil(signs.length / cols);
      const canvas = document.createElement('canvas'); canvas.width = cols * cellW; canvas.height = rows * cellH;
      const ctx = canvas.getContext('2d'), geos = [];
      signs.forEach((sg, i) => {
        const x = (i % cols) * cellW, y = Math.floor(i / cols) * cellH;
        ctx.fillStyle = theme === 'aster' ? '#343e36' : '#262e2d'; ctx.fillRect(x, y, cellW, cellH);
        ctx.fillStyle = amber; ctx.fillRect(x + 16, y + 16, 6, cellH - 32);
        ctx.strokeStyle = '#6f7970'; ctx.lineWidth = 2; ctx.strokeRect(x + 32, y + 14, cellW - 48, cellH - 28);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#f4f0de';
        ctx.font = 'bold 48px system-ui, sans-serif'; ctx.fillText(sg.text, x + cellW / 2, y + 104, cellW - 70);
        ctx.fillStyle = amber; ctx.font = '500 21px system-ui, sans-serif'; ctx.fillText(sg.sub, x + cellW / 2, y + 178, cellW - 65);
        const geo = new THREE.PlaneGeometry(sg.w, sg.w * 0.37);
        const uv = geo.attributes.uv;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, (x + 2 + uv.getX(k) * (cellW - 4)) / canvas.width,
          1 - (y + 2 + (1 - uv.getY(k)) * (cellH - 4)) / canvas.height);
        geo.rotateY(sg.yaw); geo.translate(sg.x, sg.y, sg.z); geos.push(geo);
      });
      const tex = own(new THREE.CanvasTexture(canvas)); tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      const material = own(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      add(mergeGeometries(geos), material); geos.forEach(g => g.dispose()); stats.signs = signs.length;
    }
    const lamps = (layout.lamps || []).map(l => new THREE.BoxGeometry(l.w, 0.045, l.d).translate(l.x, l.y, l.z));
    if (lamps.length) {
      const mat = own(new THREE.MeshBasicMaterial({ color: amber, toneMapped: false }));
      add(mergeGeometries(lamps), mat); lamps.forEach(g => g.dispose());
    }
    // Sparse motes float above rooftops (base y>=7.5m, vertical sway +/-0.35m).
    const count = theme === 'shiftcore' ? 40 : 64, points = [], phase = [];
    for (let i = 0; i < count; i++) {
      const a = i * 2.399963, r = 8 + (i * 17 % 35);
      points.push(Math.cos(a) * r * s, 7.5 + i % 9, Math.sin(a) * r * s); phase.push(i * 0.73);
    }
    const geo = own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geo.setAttribute('phase', new THREE.Float32BufferAttribute(phase, 1)); geo.computeBoundingSphere(); geo.boundingSphere.radius += 1;
    const mat = own(new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
      uniforms: { time: { value: 0 }, color: { value: new THREE.Color(amber) } },
      vertexShader: 'attribute float phase; uniform float time; void main(){ vec3 p=position; p.x+=sin(time*.14+phase)*.6; p.y+=sin(time*.19+phase)*.35; vec4 v=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; gl_PointSize=clamp(38./max(1.,-v.z),1.,2.5); }',
      fragmentShader: 'uniform vec3 color; void main(){float a=1.-smoothstep(.12,.5,length(gl_PointCoord-.5)); gl_FragColor=vec4(color,a*.18);}' }));
    const particles = new THREE.Points(geo, mat);
    particles.onBeforeRender = () => { mat.uniforms.time.value = performance.now() / 1000; };
    root.add(particles); stats.particles = count; stats.meshes++;
    if (theme === 'aster') {
      const sea = own(new THREE.MeshStandardMaterial({ color: '#6c8e80', roughness: 0.3, metalness: 0.2 }));
      // Sea stays outside the original playable perimeter; existing fall-prevention colliders remain.
      for (const q of [-1, 1]) {
        add(new THREE.PlaneGeometry(200, 500).rotateX(-Math.PI / 2).translate(q * (62 * s + 105), 0.04, 0), sea);
        add(new THREE.PlaneGeometry(124 * s + 10, 200).rotateX(-Math.PI / 2).translate(0, 0.04, q * (62 * s + 105)), sea);
      }
      const crane = own(new THREE.MeshStandardMaterial({ color: '#a8976e', roughness: 0.8 })), geos = [];
      for (const q of [-1, 1]) {
        geos.push(new THREE.BoxGeometry(1.5, 18, 1.5).translate(q * 77, 9, q * 62));
        geos.push(new THREE.BoxGeometry(22, 1, 1).translate(q * 70, 17, q * 62));
        geos.push(new THREE.BoxGeometry(0.1, 9, 0.1).translate(q * 61, 12, q * 62));
      }
      add(mergeGeometries(geos), crane); geos.forEach(g => g.dispose());
    }
  }
  return { setMap, stats, dispose() { clear(); scene.remove(root); } };
}
