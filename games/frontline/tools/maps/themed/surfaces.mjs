import { WINDOW_GLASS } from '../../../shared/maps/windows.js';
// All names identify byte-identical materials across GLBs (mapassets shares them).
export const SURFACES = {
  plaster: { source:'stone', tile:1.5, metal:0, rough:.95, normal:.35 },
  brick: { source:'brick', tile:1.6, metal:0, rough:.95, normal:.65 },
  stone: { source:'stone', tile:1.1, metal:0, rough:.85, normal:.5 },
  metal: { source:'metal', tile:1.2, metal:.55, rough:.73, normal:.24 },
  roof: { source:'metal', tile:1.8, metal:.25, rough:.88, normal:.35 },
  wood: { source:'wood', tile:1.25, metal:0, rough:.9, normal:.4 },
  glazing: { tile:1, metal:.05, rough:.18, normal:0 },
  window_glazing: { tile:1, metal:WINDOW_GLASS.metalness, rough:WINDOW_GLASS.roughness, normal:0 },
  glass: { tile:1, metal:.3, rough:.25, normal:0 },
};
export function surfaceFor(p, id) {
  if(p.surface) return p.surface;
  if(p.color==='#344c4a') return 'glass';
  if(p.kind==='beam' || p.color==='#b99554' || p.color==='#667a76') return 'metal';
  if(p.kind==='ramp' || p.color==='#4c6662' || p.color==='#334342' || p.color==='#78908a') return 'roof';
  if(['turbine','reactor','transformer','machine_gate','dock_crane'].includes(id) && p.y>0) return 'metal';
  if(['town_house','town_block','theatre'].includes(id) && p.solid && p.kind==='box' && p.h>2 && ['#a47c54','#b89870'].includes(p.color)) return 'brick';
  if(p.color==='#ded1ad' || p.color==='#ddd1b2' || p.color==='#c7c2a2') return 'plaster';
  return 'stone';
}
