// 코드로 만드는 총의 모양 (등록 모델이 없을 때)
import * as THREE from 'three';
import { M, bx, cy, rearSight } from './shapes.js';

export const BUILD = {
  ar(g) { // 기본 돌격소총 (모델을 못 불러왔을 때의 코드 모양)
    bx(g, 0.045, 0.075, 0.2, 0, -0.01, 0, M.steel);
    bx(g, 0.05, 0.055, 0.24, 0, 0, -0.22, M.polymer);
    cy(g, 0.009, 0.2, 0, 0, -0.43, M.steel); cy(g, 0.012, 0.045, 0, 0, -0.545, M.steel);
    cy(g, 0.014, 0.16, 0, 0, 0.18, M.steel);
    const stock = bx(g, 0.04, 0.1, 0.1, 0, -0.02, 0.28, M.polymer);
    bx(g, 0.035, 0.09, 0.04, 0, -0.085, 0.07, M.polymer, 0.3);
    bx(g, 0.03, 0.012, 0.42, 0, 0.034, -0.1, M.steel);
    // 기본 가늠자/가늠쇠 (조준경은 무기고에서 단다)
    const irons = [...rearSight(g, 0.05, 0.08), bx(g, 0.004, 0.022, 0.004, 0, 0.051, -0.29, M.steel)];
    const mag = bx(g, 0.028, 0.15, 0.055, 0, -0.115, -0.04, M.steel, -0.12);
    return { mag, stock, irons, muzzleZ: -0.57, sightY: 0.058, hip: [0.19, -0.19, -0.42], adsZ: -0.2, gripZ: 0.07, supportZ: -0.24, optic: [0.04, 0], barrelY: 0, grip: [-0.0275, -0.24] };
  },
  mp5(g) {
    bx(g, 0.045, 0.06, 0.26, 0, -0.005, 0, M.steel);
    bx(g, 0.05, 0.055, 0.13, 0, -0.01, -0.19, M.polymer);
    cy(g, 0.009, 0.08, 0, -0.005, -0.29, M.steel); cy(g, 0.012, 0.2, 0, 0.03, -0.17, M.steel);
    const stock = bx(g, 0.035, 0.07, 0.18, 0, -0.005, 0.22, M.polymer);
    bx(g, 0.035, 0.09, 0.04, 0, -0.08, 0.06, M.polymer, 0.3);
    const irons = [bx(g, 0.004, 0.026, 0.004, 0, 0.045, -0.26, M.steel), ...rearSight(g, 0.05, 0.06)];
    const mag = new THREE.Group(); g.add(mag);
    bx(mag, 0.024, 0.09, 0.04, 0, -0.075, -0.06, M.steel, -0.15);
    bx(mag, 0.024, 0.08, 0.04, 0, -0.145, -0.08, M.steel, -0.4);
    return { mag, stock, irons, muzzleZ: -0.34, sightY: 0.056, hip: [0.18, -0.18, -0.4], adsZ: -0.2, gripZ: 0.06, supportZ: -0.19, optic: [0.034, -0.01], barrelY: -0.005, grip: [-0.0375, -0.19] };
  },
  m870(g) {
    bx(g, 0.045, 0.07, 0.2, 0, -0.005, 0, M.steel);
    cy(g, 0.011, 0.5, 0, 0.012, -0.35, M.steel); cy(g, 0.011, 0.4, 0, -0.014, -0.3, M.steel);
    bx(g, 0.05, 0.045, 0.16, 0, -0.02, -0.25, M.wood);
    const stock = bx(g, 0.04, 0.09, 0.28, 0, -0.04, 0.26, M.wood, -0.12);
    bx(g, 0.004, 0.008, 0.004, 0, 0.028, -0.59, M.steel);
    return { mag: null, stock, muzzleZ: -0.61, sightY: 0.036, hip: [0.19, -0.18, -0.42], adsZ: -0.2, gripZ: 0.12, supportZ: -0.25, optic: [0.03, 0.02], barrelY: 0.012, tube: [-0.014, -0.5] };
  },
  awm(g) {
    bx(g, 0.05, 0.07, 0.5, 0, -0.03, 0, M.olive);
    const stock = bx(g, 0.045, 0.11, 0.18, 0, -0.04, 0.33, M.olive);
    bx(g, 0.04, 0.08, 0.04, 0, -0.08, 0.13, M.olive, 0.4);
    cy(g, 0.016, 0.3, 0, 0.012, -0.02, M.steel); cy(g, 0.011, 0.55, 0, 0.012, -0.5, M.steel);
    bx(g, 0.03, 0.025, 0.05, 0, 0.012, -0.79, M.steel);
    const scope = new THREE.Group(); g.add(scope); // 스코프 (조준경 파츠에 따라 길이가 달라진다)
    cy(scope, 0.017, 0.28, 0, 0.065, 0, M.steel); cy(scope, 0.024, 0.07, 0, 0.065, -0.17, M.steel); cy(scope, 0.021, 0.05, 0, 0.065, 0.15, M.steel);
    cy(scope, 0.0195, 0.002, 0, 0.065, 0.176, M.glass);
    bx(g, 0.012, 0.03, 0.015, 0, 0.04, 0.07, M.steel); bx(g, 0.012, 0.03, 0.015, 0, 0.04, -0.07, M.steel);
    bx(g, 0.012, 0.012, 0.04, 0.035, 0.005, 0.1, M.steel);
    const mag = bx(g, 0.03, 0.06, 0.08, 0, -0.085, -0.02, M.steel);
    return { mag, stock, scope, muzzleZ: -0.82, sightY: 0.065, hip: [0.2, -0.19, -0.4], adsZ: -0.26, gripZ: 0.13, supportZ: -0.2, barrelY: 0.012 };
  },
  m249(g) {
    bx(g, 0.06, 0.09, 0.3, 0, 0, 0, M.steel);
    bx(g, 0.055, 0.02, 0.22, 0, 0.05, -0.02, M.steel);
    bx(g, 0.055, 0.05, 0.2, 0, -0.012, -0.25, M.polymer);
    cy(g, 0.012, 0.4, 0, 0.012, -0.47, M.steel); cy(g, 0.009, 0.3, 0, -0.015, -0.42, M.steel);
    const stock = bx(g, 0.045, 0.1, 0.22, 0, -0.01, 0.27, M.polymer);
    bx(g, 0.035, 0.09, 0.04, 0, -0.09, 0.09, M.polymer, 0.3);
    const irons = [bx(g, 0.004, 0.05, 0.004, 0, 0.045, -0.62, M.steel), ...rearSight(g, 0.068, 0.08)];
    const mag = bx(g, 0.09, 0.11, 0.12, -0.02, -0.105, -0.05, M.olive);
    return { mag, stock, irons, muzzleZ: -0.68, sightY: 0.074, hip: [0.2, -0.2, -0.42], adsZ: -0.24, gripZ: 0.09, supportZ: -0.26, optic: [0.06, -0.04], barrelY: 0.012, grip: [-0.037, -0.26] };
  },
  m9(g) {
    bx(g, 0.028, 0.03, 0.2, 0, 0.01, -0.03, M.steel);
    bx(g, 0.026, 0.02, 0.14, 0, -0.012, -0.02, M.polymer);
    bx(g, 0.03, 0.1, 0.045, 0, -0.07, 0.04, M.polymer, 0.2);
    bx(g, 0.008, 0.008, 0.05, 0, -0.04, -0.02, M.steel);
    const irons = [bx(g, 0.004, 0.006, 0.004, 0, 0.028, -0.12, M.steel), ...rearSight(g, 0.027, 0.06)];
    const mag = bx(g, 0.022, 0.1, 0.035, 0, -0.078, 0.042, M.steel, 0.2);
    return { mag, irons, muzzleZ: -0.14, sightY: 0.03, hip: [0.15, -0.15, -0.44], adsZ: -0.36, gripZ: 0.04, supportZ: 0.045, pistol: true, optic: [0.025, 0.03], barrelY: 0.01, small: 0.72 };
  },
  revolver(g) { // 리볼버 (모델을 못 불러왔을 때)
    cy(g, 0.011, 0.17, 0, 0.012, -0.1, M.steel);
    cy(g, 0.024, 0.05, 0, 0.004, 0.005, M.steel);
    bx(g, 0.026, 0.03, 0.08, 0, 0.008, 0.03, M.steel);
    bx(g, 0.03, 0.1, 0.042, 0, -0.065, 0.065, M.wood, 0.35);
    const irons = [bx(g, 0.004, 0.008, 0.004, 0, 0.026, -0.18, M.steel), ...rearSight(g, 0.026, 0.05)];
    return { irons, muzzleZ: -0.19, sightY: 0.03, hip: [0.15, -0.15, -0.44], adsZ: -0.36, gripZ: 0.06, supportZ: 0.065, pistol: true, optic: [0.025, 0.0], barrelY: 0.012, small: 0.72 };
  },
  knife(g) { // 칼: 손잡이 + 날 (끝이 앞 −z)
    bx(g, 0.022, 0.03, 0.11, 0, -0.01, 0.04, M.polymer);
    bx(g, 0.05, 0.012, 0.016, 0, -0.005, -0.02, M.steel);
    bx(g, 0.006, 0.032, 0.2, 0, 0.0, -0.13, M.steel);
    return { muzzleZ: -0.23, sightY: 0.02, hip: [0.18, -0.2, -0.4], adsZ: -0.4, gripZ: 0.04, supportZ: 0.04, pistol: true, barrelY: 0, small: 0.8 };
  },
};
BUILD.kunai = g => { // 듀얼 쿠나이 (한 자루 — 1인칭은 viewmodel.js 가 왼손에 하나 더). 끝이 앞 −z
  const blade = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), M.steel); blade.scale.set(0.026, 0.007, 0.1); blade.position.set(0, 0, -0.1); g.add(blade);
  const edge = new THREE.Mesh(new THREE.OctahedronGeometry(1, 0), M.glass); edge.scale.set(0.018, 0.0085, 0.085); edge.position.set(0, 0, -0.11); g.add(edge);
  cy(g, 0.011, 0.11, 0, 0, 0.035, M.polymer);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0045, 6, 14), M.steel); ring.position.set(0, 0, 0.11); ring.rotation.y = Math.PI / 2; g.add(ring);
  return { muzzleZ: -0.2, sightY: 0.02, hip: [0.2, -0.19, -0.42], adsZ: -0.4, gripZ: 0.035, supportZ: 0.035, pistol: true, barrelY: 0, small: 0.8 };
};
BUILD.mp5 = BUILD.mp5 || BUILD.ar; BUILD.akimbo = BUILD.m9; // 아킴보 = 권총 두 자루
