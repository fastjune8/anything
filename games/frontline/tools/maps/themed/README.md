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
- **Shiftcore:** an enclosed cross-shaped power hall, twin turbine housings, radial reactor, vented transformers, entry portals and 4m galleries with ground underpasses. Rotation symmetry remains.

All decorative wall signs and text atlases are removed. Gameplay A/B/C markers remain. Horizontal authoring dimensions are baked at 0.88; player dimensions, jump, step height and vertical levels remain in metres. Spawn shields, bypass routes, standing-height portals, stairs, ramps, symmetric occupancy and capture-height rules are checked in `maprefresh.test.mjs`.

Circular machinery uses conservative collision strips up to 0.22m wide. Small surface trim, roof seams and fixtures above head height do not create separate collision. Perimeter parapets are visible; taller invisible safety boundaries prevent skill-assisted map escape. Model placement and collision must be changed together through the generator; the editor does not automatically bind a dragged GLB to its replacement colliders. Footprints are authored in `FOOTPRINTS`, not inferred from movable editor objects.

The WebGL review captures three views per map, checks draw-call budgets and repeated map switching, and verifies capture HUD/server integration. Real GPU frame pacing and human multiplayer balance still require playtesting.

## Connection and indoor-lighting repair

The theatre portico now shares one depth plane with its piers and arches; the canopy reaches the hall, the fly tower rests on a flat roof, and windows no longer cross door outlines. Arcade spring points and embedded chimney feet are checked. The crane mast reaches the stay apex, the cabin sits above the header and the cable meets the jib. Turbine pipes terminate in their casings.

Shiftcore has a continuous 12.5m ceiling, full-height perimeter walls, six finite-range shadow-free lights, emissive reactor panels and softer viewmodel lighting. Roof rectangles are derived from the actual footprint. The tactical map omits the ceiling. Sun and sky visibility restore when switching outdoors.

`noImpact: true` is an explicit box-collider option for invisible safety boundaries. It preserves movement, ray distance and physical normal, but hitscan sends the existing -1 (no-effect) normal to clients. Anchor/legacy impact effects also check the tagged hit face; visible collision proxies retain decals. Match changes clear pooled bullet marks.

`maprepairs.test.mjs` checks structural bearings, crane connections, roof coverage, upper walls, projectile/movement blocking and impact suppression. The WebGL review includes oblique joint views, indoor lighting, actual decal-pool checks, outdoor/indoor switching and a real first-person core screenshot.
