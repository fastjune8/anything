// Visual-only architecture. All additions are shallow surface details or above head height.
// Coordinates below refer to the PDF blockout; the same horizontal scale is applied once.
export function dressLayout(layout, presentation) {
  if (!presentation) return layout;
  const { theme, scale: s } = presentation;
  const boxes = [], signs = [], lamps = [];
  const B = (x, y, z, w, h, d, mat = 'metal', tint) => {
    boxes.push({ x: x * s, y, z: z * s, w: w * s, h, d: d * s, mat, tint,
      noCollide: true, noShadow: true, decor: true });
  };
  const sign = (x, y, z, text, sub, w = 5, yaw = 0) => signs.push({ x: x * s, y, z: z * s, text, sub, w: w * s, yaw });
  const lamp = (x, y, z, w, d) => lamps.push({ x: x * s, y, z: z * s, w: w * s, d: d * s });
  const trim = theme === 'aster' ? 0xc1b38f : theme === 'courtyard' ? 0xa7a49a : 0x9baba4;
  // A solid building keeps its silhouette and hitboxes; windows are shallow opaque panels on its face.
  const facade = (x, z, w, d, h, title, sub, face = -1) => {
    const fz = z + face * (d / 2 + 0.05);
    B(x, h - 0.2, z, w + 0.14, 0.22, d + 0.14, 'concrete', trim);
    B(x, 0.02, fz, w - 0.12, 0.32, 0.12, 'metal');
    const n = Math.max(1, Math.floor(w / 3.4));
    for (let i = 0; i < n; i++) {
      const u = x - w / 2 + w * (i + 0.5) / n;
      B(u, 0.8, fz, Math.min(2.2, w / n - 0.5), 1.6, 0.07, 'metal', 0x596b63);
      B(u, 0.8, fz + face * 0.04, 0.08, 1.6, 0.04, 'concrete', trim);
      if (h > 6) B(u, 4.8, fz, 1.5, 1.4, 0.08, 'metal', 0x61746a);
    }
    for (const dx of [-w / 2 + 0.12, w / 2 - 0.12]) B(x + dx, 0.35, fz, 0.18, h - 0.65, 0.13, 'concrete', trim);
    B(x, 2.7, fz + face * 0.22, w - 0.25, 0.14, 0.6, theme === 'aster' ? 'wood' : 'metal');
    sign(x, 3.55, fz + face * 0.12, title, sub, Math.min(w - 0.5, 7), face < 0 ? Math.PI : 0);
    lamp(x, 2.68, fz + face * 0.18, w - 0.8, 0.08);
    B(x, h + 0.008, z, w - 0.12, 0.025, d - 0.12, theme === 'aster' ? 'wood' : 'metal', theme === 'aster' ? 0xe2bb83 : 0x738279);
    B(x, h + 0.04, z, Math.min(w * 0.4, 3), 0.32, Math.min(d * 0.4, 2), 'metal');
  };
  const edge = (x, z, w, d, y) => {
    for (const q of [-1, 1]) {
      B(x + q * (w / 2 - 0.13), y + 0.015, z, 0.12, 0.025, d - 0.12, 'concrete', 0xe5cf91);
      B(x, y + 0.015, z + q * (d / 2 - 0.13), w - 0.12, 0.025, 0.12, 'concrete', 0xe5cf91);
    }
  };
  if (theme === 'courtyard') {
    for (const q of [-1, 1]) {
      facade(q * 40, -17.5, 6, 15, 5.5, '골목상점', 'DISTRICT / MARKET', -1);
      facade(q * 20.5, -20.5, 7, 17, 5.5, '문화상회', 'CULTURE / GOODS', -1);
      // Cafe signs sit on the continuous north wall; entrances remain entirely clear.
      sign(q * 36, 2.55, 10.12, '마당 카페', 'COURTYARD COFFEE', 7);
      B(q * 36, 3.35, 10.2, 13.6, 0.12, 0.6, 'wood');
      lamp(q * 36, 3.3, 10.42, 9, 0.08);
      edge(q * 22, 24, 18, 14, 3.5);
      sign(q * 17, 4.3, 17.88, '문화관', 'ROOF / 03', 4.5, Math.PI);
      // Ground markings stay flush and never add a collider.
      for (let z = -40; z < -35; z += 1.5) B(q * 26, 0.012, z, 3, 0.02, 0.35, 'concrete', 0xd8c99b);
    }
    facade(0, 36, 16, 14, 8, '골목극장', 'COURTYARD / THEATRE');
    facade(0, -22.5, 20, 25, 7, '배송센터', 'DELIVERY LANE / 24', -1);
    // Signal tower: inset vertical panels, crown bands and a quiet beacon above the fight.
    for (const q of [-1, 1]) {
      B(q * 3.04, 0.5, 0, 0.08, 4.8, 6.7, 'concrete', 0xb5b4a3);
      B(0, 5.55, q * 4.04, 5.8, 0.18, 0.08, 'metal');
      lamp(0, 5.75, q * 4.09, 4.8, 0.07);
    }
    for (const q of [-1, 1]) sign(q * 3.12, 4.45, 0, 'C / 중정', 'CULTURE COURT', 4.2, q * Math.PI / 2);
    sign(0, 4.5, 4.12, 'C', 'CULTURE COURT', 3.4);
    sign(0, 4.5, -4.12, 'C', 'CULTURE COURT', 3.4, Math.PI);
  } else if (theme === 'aster') {
    for (const q of [-1, 1]) {
      facade(q * -27, q * 18, 14, 16, 9, '아스테르', 'ASTER / ASSEMBLY', -q);
      facade(q * -40, q * -1, 6, 8, 5, q === 1 ? '어시장' : '공방', 'HARBOR MARKET', -q);
      facade(q * -23.5, q * -12, 9, 6, 5, '항만 창고', 'PORT STORAGE', -q);
      sign(q * -15.5, 2.5, q * -34.12, '해안 작업장', 'COASTAL WORKSHOP', 7, q === 1 ? Math.PI : 0);
      B(q * -15.5, 3.45, q * -34.2, 10.5, 0.12, 0.6, 'wood');
      lamp(q * -15.5, 3.4, q * -34.42, 7, 0.08);
      edge(q * -16, q * 14, 8, 12, 3);
      // Cornices on the chapel's existing wall runs, avoiding its four offset doors.
      B(q * 4.5, 4.82, q * 9.65, 14.7, 0.12, 0.94, 'concrete', 0xd4c7a6);
      sign(q * 4.5, 3.8, q * 9.83, 'C', 'ASTER COURT', 3.2, q === 1 ? 0 : Math.PI);
      for (let z = -12; z <= 12; z += 6) {
        // Mooring motifs on top of the existing sea wall, beyond the traversable edge.
        B(q * 53, 1.12, z, 0.5, 0.38, 0.5, 'metal');
      }
    }
    for (const q of [-1, 1]) sign(q * 2.12, 3.0, 0, 'C', 'ASTER', 3.4, q * Math.PI / 2);
    // Bell base remains exactly 4.5m; the decorative face is flush with its collider.
    for (const q of [-1, 1]) {
      B(0, 3.95, q * 3.05, 3.9, 0.25, 0.1, 'wood');
      lamp(0, 4.25, q * 3.09, 2.7, 0.06);
      sign(0, 2.8, q * 3.12, '✦', 'ASTER', 2.6, q === 1 ? 0 : Math.PI);
    }
  } else if (theme === 'shiftcore') {
    for (const q of [-1, 1]) sign(q * 3.14, 4.1, 0, 'C / CORE', 'GROUND CONTROL', 4.8, q * Math.PI / 2);
    for (const q of [-1, 1]) {
      // Engine casing seams and ventilation slats sit against the existing 7m block.
      for (const side of [-1, 1]) {
        B(q * -30 + side * 5.04, 0.4, q * 0.5, 0.08, 5.9, 15.8, 'metal', 0x8a9890);
        for (let z = -6; z <= 6; z += 2) B(q * -30 + side * 5.1, 2.6, q * (0.5 + z), 0.06, 2.6, 0.6, 'concreteDark');
      }
      sign(q * -30, 4.3, q * -8.12, 'ENGINE / 01', 'SHIFT POWER SYSTEMS', 7, q === 1 ? Math.PI : 0);
      for (let x = -33; x <= -27; x += 3) B(q * x, 7.03, q * 0.5, 1.2, 0.5, 12, 'metal');
      // Fixed low strips at the gallery and ramp edges, no light walls across sightlines.
      edge(q * -19, q * -14.5, 8, 37, 4);
      for (let x = -41; x <= -25; x += 4) B(q * x, 5.02, q * -25.7, 1.8, 0.06, 0.35, 'concrete', 0xe6c477);
      lamp(q * -19, 6.25, q * 0, 0.08, 7);
      sign(q * -22.3, 5.2, q * -19, 'GALLERY', '04 / BALCONY', 4, q * Math.PI / 2);
      sign(q * -30, 3.25, q * 12.08, 'PUMP / 02', 'TRANSFER ROUTE', 6, q === 1 ? 0 : Math.PI);
      for (const side of [-1, 1]) {
        B(side * 3.04, 0.45, q * 2.7, 0.08, 5.1, 0.5, 'concrete', 0xb6bab0);
        lamp(side * 3.09, 4.7, q * 2.7, 0.07, 0.5);
      }
      B(0, 5.8, q * 4.05, 5.9, 0.18, 0.1, 'concrete', 0xc5cabb);
      sign(0, 4.2, q * 4.13, 'C / CORE', 'GROUND CONTROL', 4.6, q === 1 ? 0 : Math.PI);
      lamp(0, 5.6, q * 4.11, 5.4, 0.08);
    }
  }
  // Architectural edges identify the real landings and stair treads without changing step heights.
  for (const b of layout.boxes) if (!b.noCollide && b.h > 0.2 && b.h <= 3.5 && (b.w < 1 || b.d < 1) && b.mat === 'concreteDark') {
    boxes.push({ ...b, y: b.y + b.h + 0.012, h: 0.018, mat: 'concrete', tint: 0xddce9b, noCollide: true, noShadow: true, decor: true });
  }
  return { ...layout, boxes: [...layout.boxes, ...boxes], signs, lamps };
}
