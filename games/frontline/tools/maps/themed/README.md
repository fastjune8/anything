# Theme architecture rebuild

The three maps now use modelled architecture instead of wall signs and blockout facades. `shared/maps/architecture.js` is the authoring source: solid parts generate server collision and the same shapes generate the GLBs. Models use vertex tints, metre-scale UVs, embedded CC0 PBR tiles, at most six shared material families per model, and baked transforms. Runtime loading is entirely local; it does not contact an external asset service.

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

All decorative wall signs and text atlases are removed. Gameplay A/B/C markers remain. Horizontal authoring dimensions are baked at 0.7744 (12% smaller than the preceding 0.88 preview); player dimensions, jump, step height and vertical levels remain in metres. Spawn shields, bypass routes, standing-height portals, stairs, ramps, symmetric occupancy and capture-height rules are checked in `maprefresh.test.mjs`.

Circular machinery uses conservative collision strips up to 0.22m wide. Small surface trim, roof seams and fixtures above head height do not create separate collision. Perimeter parapets are visible; taller invisible safety boundaries prevent skill-assisted map escape. Model placement and collision must be changed together through the generator; the editor does not automatically bind a dragged GLB to its replacement colliders. Footprints are authored in `FOOTPRINTS`, not inferred from movable editor objects.

The WebGL review captures facade and connection views for each map, checks draw-call budgets and repeated map switching, and verifies capture HUD/server integration. Real GPU frame pacing and human multiplayer balance still require playtesting.

## Connection and indoor-lighting repair

The theatre portico now shares one depth plane with its piers and arches; the canopy reaches the hall, the fly tower rests on a flat roof, and windows no longer cross door outlines. Arcade spring points and embedded chimney feet are checked. The crane mast reaches the stay apex, the cabin sits above the header and the cable meets the jib. Turbine pipes terminate in their casings.

Shiftcore has a continuous 10.5m ceiling, full-height perimeter walls, six finite-range shadow-free lights, emissive reactor panels and softer viewmodel lighting. Roof rectangles are derived from the actual footprint. The tactical map omits the ceiling. Sun and sky visibility restore when switching outdoors.

`noImpact: true` is an explicit box-collider option for invisible safety boundaries. It preserves movement, ray distance and physical normal, but hitscan sends the existing -1 (no-effect) normal to clients. Anchor/legacy impact effects also check the tagged hit face; visible collision proxies retain decals. Match changes clear pooled bullet marks.

`maprepairs.test.mjs` checks structural bearings, crane connections, roof coverage, upper walls, projectile/movement blocking and impact suppression. The WebGL review includes oblique joint views, indoor lighting, actual decal-pool checks, outdoor/indoor switching and a real first-person core screenshot.

## Detailed surface pass

`detail_parts.mjs` adds stone window reveals, shutters, eaves and drains, segmented theatre arches and fluted columns, warehouse portal framing and roof vents, crane flanges and lattice, lighthouse railings, and turbine/reactor casing ribs, flanges and fasteners. `build_assets.mjs` bevels major edges with a 44-triangle chamfer and groups geometry by material. Small surface details do not alter gameplay collision; map JSON changes update only visual asset selection bounds.

The three ambientCG CC0 sources and exact hashes are recorded in `surfaces/sources.json`. Original source packs are **Bricks052**, **Concrete034** and **Metal032**; this pass does not bundle third-party building meshes. Their color maps are neutralized for vertex tinting, normals use OpenGL convention, and roughness is packed into the green channel. Baked maps are 512px; each GLB remains self-contained and offline. The runtime shares identical named materials across models. The checked-in tiles rebuild without Pillow or network access. To regenerate the tiles from downloaded 1K-JPG ZIPs, install Pillow and run `python3 import_surfaces.py /path/to/archives`.

Existing guards enforce 12,000 triangles, 2 MiB, 512px textures and six materials per model. `mapdetail.test.mjs` additionally raycasts the actual visual geometry through all types of open passage, checks source hashes and verifies finite UVs and embedded PBR maps. Browser review counts placed assets independently of material primitives, checks repeated map switching and captures the facade/close-up views.

## Courtyard facade/joint cleanup

Window panes now specify their outward facade normal. `facade_parts.mjs` builds a single sill, lintel and pair of jambs per pane; the transoms butt against the mullion and old trim is removed. Arcade frames face into the open gallery. Corner quoins/drains clear shutters, internal party-wall trim is omitted, the short terrace's top-floor windows clear the eaves, and the theatre's upper cornice clears window heads. Redundant pilasters beside the outer theatre doors are removed.

The arcade back wall's `renderHeight` ends at the roof slab underside. The slab fills exactly the same occupied volume as before; generated gameplay collision remains unchanged. The closed theatre doors have one joined frame and attached handles. Foundation pieces meet at their corners, rather than exposing coincident end faces on the wall.

`node tests/courtyardfit.test.mjs` checks 70 window assemblies, clearance from cornices/quoins/drains, a conservative exposed coplanar-box audit (including positive controls) and 4,301 wall/slab union samples. This audit checks box faces and masks buried joints; it is not a general arbitrary-mesh intersection solver. `node tests/courtyard.browser.test.mjs` captures ten oblique/front/interior views using the real renderer. Optional `COURTYARD_BASELINE=/path/to/previous/glbs` captures the same views before and after, into `COURTYARD_REVIEW_OUTPUT`.

## Character-scale compaction

All three layouts use `MAP_SCALE = .7744`, an additional 12% reduction on each horizontal axis from the preceding .88-sized preview (22.56% less footprint area). Occupied footprint bounds change from 102.08 × 76.56 to 89.83 × 67.37m for Courtyard, 105.60 × 79.20 to 92.93 × 69.70m for Aster, and 98.56 × 75.68 to 86.73 × 66.60m for Shiftcore. Buildings, collision, spawn/zone positions, safety boundaries, stairs and ramps are generated together. Character dimensions, speed, step height, cover heights and gallery levels are unchanged. Shiftcore's ceiling is lowered from 12.5 to 10.5m; wall height, hangers and lamps follow it, light intensity/range follow the shorter room, and indoor motes stay below the ceiling. Surface fixtures follow the scaled model faces.

`mapcompact.test.mjs` loads both the current runtime third-person GLB and the authored arcade v6 reference at scale 1, checks their height against the unchanged 1.75m × 0.70m player capsule, checks generated model bounds and light attachment, and walks 20 standing lanes through all four core portals with the actual movement solver. The authored v6 mesh remains a reference, not a new runtime rig integration. Full spawn, bypass, stair/ramp, symmetry and visual-passage checks remain in the other map suites.

`node tests/mapcompact.browser.test.mjs` captures overview, eye-level lane and character reference views for all maps using the actual renderer. Set `COMPACT_REVIEW_OUTPUT` for screenshots and optional `COMPACT_BASELINE` for before/after comparisons. A baseline contains the prior three map JSON files, `architecture.js`, `dressing.js`, `ambience.js`, and the prior GLBs under `assets/`. Overview cameras use identical world coordinates across versions. Only the core overview clips above 9.3m for review; gameplay retains its physical roof. The two character references use scale 1 and a fixed camera distance; character shots are inspection scenes, not multiplayer gameplay. Software WebGL checks loading and draw budgets, not real GPU frame pacing or human combat balance.
