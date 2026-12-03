# Theme architecture rebuild

The three maps now use modelled architecture instead of wall signs and blockout facades. `shared/maps/architecture.js` is the authoring source: solid parts generate server collision and the same shapes generate the GLBs. Models use painted vertex colors, standard PBR, one shared material, no texture downloads, and baked transforms.

Run from `games/frontline`:

```sh
npm run maps:build
npm run check
npm run test:maps
```

`maps:build` rebuilds the 13 GLBs and three map JSON files. The previous `gen_v2_maps.mjs` entry point also generates the new layouts; `--blockout` explicitly restores the original PDF blockout for reference. Do not use that flag when preparing a normal release.

- **Courtyard:** attached houses with staggered roofs, a setback theatre with three arched bays, open arcades, stone paving, two upper galleries and an open colonnaded central court. Reflection symmetry across x remains.
- **Aster:** a stepped quay outline, visible water, pass-through gabled warehouses, loading cranes, wooden dock inlays, lighthouses and cargo cover. Rotation symmetry remains.
- **Shiftcore:** a cross-shaped power yard, twin turbine housings, radial reactor, vented transformers, entry portals and 4m galleries with ground underpasses. Rotation symmetry remains.

All decorative wall signs and text atlases are removed. Gameplay A/B/C markers remain. Horizontal authoring dimensions are baked at 0.88; player dimensions, jump, step height and vertical levels remain in metres. Spawn shields, bypass routes, standing-height portals, stairs, ramps, symmetric occupancy and capture-height rules are checked in `maprefresh.test.mjs`.

Circular machinery uses conservative collision strips up to 0.22m wide. Small surface trim, roof seams and fixtures above head height do not create separate collision. Perimeter parapets are visible; taller invisible safety boundaries prevent skill-assisted map escape. Model placement and collision must be changed together through the generator; the editor does not automatically bind a dragged GLB to its replacement colliders. Footprints are authored in `FOOTPRINTS`, not inferred from movable editor objects.

The WebGL review captures three views per map, checks draw-call budgets and repeated map switching, and verifies capture HUD/server integration. Real GPU frame pacing and human multiplayer balance still require playtesting.
