# Theme architecture rebuild

The three maps now use modelled architecture instead of wall signs and blockout facades. `shared/maps/architecture.js` is the authoring source: solid parts generate server collision and the same shapes generate the GLBs. Models use vertex tints, metre-scale UVs, embedded CC0 PBR tiles, at most six shared material families per model, and baked transforms. Runtime loading is entirely local; it does not contact an external asset service.

Run from `games/frontline`:

```sh
npm run maps:build
npm run check
npm run test:maps
```

`maps:build` rebuilds the 36 GLBs and three map JSON files. The previous `gen_v2_maps.mjs` entry point also generates the new layouts; `--blockout` explicitly restores the original PDF blockout for reference. Do not use that flag when preparing a normal release.

- **Courtyard:** attached houses with staggered roofs, a setback theatre with three arched bays and a tall recessed entrance, matching brick perimeter walls, limestone paving, two upper galleries and an open colonnaded central court. Reflection symmetry across x remains.
- **Aster:** a stepped quay outline, visible water, pass-through gabled warehouses, loading cranes, wooden dock inlays, lighthouses and cargo cover. Rotation symmetry remains.
- **Shiftcore:** an enclosed cross-shaped power hall, twin turbine housings, radial reactor, vented transformers, entry portals and 4m galleries with ground underpasses. Rotation symmetry remains.

All decorative wall signs and text atlases are removed. Gameplay A/B/C markers remain. Horizontal authoring dimensions are baked at 0.7744 (12% smaller than the preceding 0.88 preview); player dimensions, jump, step height and vertical levels remain in metres. Spawn shields, bypass routes, standing-height portals, stairs, ramps, symmetric occupancy and capture-height rules are checked in `maprefresh.test.mjs`.

Circular machinery uses conservative collision strips up to 0.22m wide. Small surface trim, roof seams and fixtures above head height do not create separate collision. Perimeter parapets are visible; taller invisible safety boundaries prevent skill-assisted map escape. Model placement and collision must be changed together through the generator; the editor does not automatically bind a dragged GLB to its replacement colliders. Footprints are authored in `FOOTPRINTS`, not inferred from movable editor objects.

The WebGL review captures facade and connection views for each map, checks draw-call budgets and repeated map switching, and verifies capture HUD/server integration. Real GPU frame pacing and human multiplayer balance still require playtesting.

## December 5 harbor glass visibility and lantern overlap

Warehouse glass uses a shared blue-grey tint, 42% opacity, low roughness and stronger environment reflection. The exported GLB and missing-model fallback use the same `WINDOW_GLASS` values; each pane remains one independently sorted sheet and still disappears when shot. No extra glass overlay is introduced.

Lighthouse lantern glazing now has open ends: the opaque tower top and roof already supply its floor and ceiling. Removing the coincident transparent caps eliminates the triangular depth flicker seen from inside. Lantern shells also retain independent sorting instead of batching separate lighthouses around one shared centre. `mapdetail.test.mjs` checks the absence of transparent caps while preserving the vertical enclosure; collision and lamp animation are unchanged.

## December 5 fixtures and breakable warehouse windows

All four Shiftcore galleries/balconies omit the detached diagonal braces beneath their decks; the full-height supporting columns remain. Courtyard's four benches and their colliders rotate 180 degrees. Gantry and turbine side pipes use constant-bore quarter-circle elbows tangent to adjacent straight runs. Gantry elbow collision follows sixteen overlapping round segments, preventing tiny firing gaps between chord caps. `mapfixtures.test.mjs` covers the reversed placements, tangent connections and 260 placed elbow hit probes.

The 32 clear warehouse panes in Aster are breakable. The first hitscan bullet stops at glass and emits one authoritative `glass` event, with a positional synthesized crack/tinkle and a bounded pool of falling triangular shards. Subsequent bullets and players pass through the empty opening. Opaque architectural decorations retain their existing behavior. Each pane keeps its own sortable mesh; both the GLB path and missing-model fallback use the same stable pane IDs. Glass suppresses opaque bullet decals.

Each room owns its collider array and broken-window set; the shared map cache stays intact. Late joins restore broken panes silently, and rematches restore every pane. Server navigation refreshes when glass breaks. `windowbreak.test.mjs` checks every pane from both sides, target/cover occlusion, room isolation, actual server damage before/after, multiplayer events, late joins and rematches. `windowbreak.browser.test.mjs` checks real client gunfire, hidden panes/collision, shard cleanup, sound playback, fallback rendering and state restoration.

## December 4 moving-window and handrail repair

Warehouse windows render as individual, two-sided sheets instead of transparent boxes with front/back skins. Each pane is exported as a separate primitive and kept as a separate sortable mesh in the world renderer. `District_window_glazing` uses one draw pass, no depth writes and modest roughness. Window collision and the existing clear stone reveals remain unchanged. `mapdetail.test.mjs` checks one plane per pane and eight independent primitives per warehouse.

The upper and lower stair rails in Courtyard/Aster and the sloping top rails in Shiftcore now generate finite cylinder ray colliders. `rayBeam` evaluates the circular authored section after undoing horizontal map compaction, including end caps and mirrored/rotated placements; it never treats the broad bounding box as a solid wall. `rayOnly` keeps these shot bounds out of movement/support/vault queries. Existing posts and traversal keep their previous collision; bullets, projectiles and line-of-sight rays now hit the visible rails while gaps stay open. If a GLB fails to load, the fallback draws the same round rail.

`rails.test.mjs` exercises all 20 placed rails with 200 visual-versus-hitscan probes and 200 clear-space probes, checks targets behind the rails, axial end caps and rotation/mirroring, and compares movement state frame-for-frame against the previous colliders. It runs in `npm run check` and `npm run test:maps`. The turbine grille's movement-only, bullet-transparent behavior remains covered separately.

## December 4 turbine grille collision

The four open turbine grilles support players at the visible bar tops (y=7.845m). A thin circular, invisible collision surface covers each opening and overlaps the existing rim. It is excluded from GLB generation, so the bars, interior glow and recessed plate remain visible.

`noRaycast` marks movement-only collision in the shared map schema/build pipeline. Movement and vault support use it normally; `rayWorld` skips it, keeping shots and other ray-based actions on their existing paths. The grille also uses `noImpact` to suppress accidental marks on the invisible support. Ordinary invisible boundaries still stop shots. Bullets through the opening hit the original plate at y=6.55m and retain decals there.

`grate.test.mjs` covers all four grilles with 256 fast falls, 128 walk/crouch/slide/jump crossings, 768 vertical/oblique shot comparisons against the original collision, and a target behind a movement-only surface. It also checks rotated/mirrored content flags and the visible bar/support alignment. It runs in both `npm run check` and `npm run test:maps`.

## December 4 harbor fixtures and window reveals

Both harbor decks omit the four hanging diagonal braces whose lower ends did not meet a support. Existing columns carry the deck. Warehouse ridge-vent housings and their overhanging caps now belong to the shared solid recipe, producing eight matching colliders across the four warehouses. Players stop against them, can land on the caps, and shots hit the housing instead of passing through to targets behind it.

The 32 warehouse windows retain one transparent pane and one continuous reveal without cross-bars. Their stone liners extend 0.025 authored metres inward from the wall opening so the jamb, lintel and sill faces no longer coincide with the wall's aperture faces. The frame members still meet edge-to-edge.

`maprepairs.test.mjs` covers 36 vent face/top rays, targets behind cover, 16 walking/crouching approaches with non-solid controls, and landings on every cap. `mapdetail.test.mjs` checks the clean deck underside at the four former brace locations, warehouse reveal overlap/duplicate controls and the existing 144 clear window sightlines. Regenerate through `npm run maps:build` and validate with `npm run check`.

## December 4 surface overlap and ramp-vault repair

Courtyard perimeter edge strips are partitioned into disjoint rectangles with exactly the same occupied union, so adjacent caps no longer share exposed top faces. Masonry caps own their top surfaces, stair nosings wrap the tread edge, and redundant gallery/landing trim is removed. Bench supports, planter rims and facade cornice ends also clear their neighbouring faces. The shared stair-nosing fix also regenerates the harbor stairs; walkable collision and player dimensions are unchanged.

Vault obstacle detection still excludes bare slopes, but clearance and landing support now evaluate their actual `rampTop`. Previously vaults over Shiftcore railing posts ignored the ramp and aimed below it, allowing the animation and subsequent sprint/crouch movement to enter the wedge. The shared solver now chooses a supported landing on both client and server.

`courtyardfit.test.mjs` audits 3,630 placed boxes, including generated step treads and inter-model joints, and checks that every perimeter partition cell preserves the old wall union. The audit is conservative and limited to exposed box faces. `vault.test.mjs`, included in `npm run check`, exercises both ramps and all 24 railing posts across approach angles and crouch timings: 2,616 vault paths, 261,600 frames and 640 actual slide starts. Flat barriers, low ceilings, window vaults and bare slopes retain dedicated guards. Manual browser automation additionally checked live client/server state while pressing sprint and crouch during a vault on each ramp.

## December 4 courtyard and harbor refinement

All three freestanding shopping arcades and their generated collision are removed. The theatre entrance grows from 4.4 × 3.3 to 5.2 × 4.7 authored metres (horizontal dimensions still use `MAP_SCALE`), with a recessed stone reveal, tall double leaves and an upper fanlight. The large white facade patch becomes brick continuous with the side wings.

The four harbor warehouses retain one transparent closed pane per opening (32 total), now surrounded by one continuous reveal spanning the wall thickness. Inside/outside duplicate frames and all crossbars are removed from these windows. Opaque residential windows retain their existing detailing.

The courtyard perimeter is generated as `theme_town_perimeter`, sharing the exact `District_brick` and stone materials, tint and UV scale used by buildings. Its masonry collision matches the original boundary footprint; the taller invisible safety walls remain. Asset selection extents round outward to 0.1mm so Float32 mesh rounding cannot put authored collision outside the selection box.

The pale ground overlays are removed. `client/js/world/paving.js` generates original seeded limestone paving with unequal courses, varied stone widths, subtle edge wear, normal and roughness maps. Ambience owns and disposes every generated resource when changing maps; no downloaded inputs are used.

`mapdetail.test.mjs` checks 144 inside/outside rays through the warehouse openings. `maprefresh.test.mjs` checks clear former arcade sites and ground/high perimeter blocking alongside existing route, movement and symmetry checks. `mapart.browser.test.mjs` checks actual shared brick materials, floor PBR maps, absence of overlays, repeated map switching and gameplay integration.

## December 3 photo feedback (1–24)

This earlier revision addressed the numbered photos through `furnishings.js` and the existing architecture source; the December 4 pass above supersedes its arcade, entrance and warehouse-window treatment. New solid components generate their visual meshes and collision together. `MAP_SCALE=.7744`, character scale, movement constants, capture zones and the 10.5m core ceiling stay unchanged.

| Photos | Current result |
| --- | --- |
| 1 | Brick spawn walls with stone caps on both sides |
| 2, 8 | Matching house windows on every side; attached houses have centred 3 / 4 / 3 storeys with cornice clearance |
| 3 | Lower three-bay shopping arcade, with a door and shop windows |
| 4 | Open stone well, timber winding spindle, rope and bucket |
| 5 | One wide double-leaf theatre entrance, clear of portico piers |
| 6, 7 | Stone steps/terraces and slatted timber benches with metal arms |
| 9, 10 | Warehouse wall openings with transparent, closed glazing and matching inside/outside frames |
| 11 | Lighthouse exterior boards removed; a pedestal-mounted lantern and concentric lens rings inside |
| 12, 15 | Timber cargo crates with planks, diagonal braces, straps and fasteners |
| 13, 14, 16 | Metal loading stairs/platforms and framed corrugated harbor bulkheads |
| 17, 19, 22 | Horizontal gate headers and round pipework with flanges; circular collision profiles |
| 18 | Four animated double-sided control cabinets with server-authoritative screen failure |
| 20, 24 | Recessed turbine glow under open grilles and a pulsing blue reactor chamber |
| 21, 23 | Both core spawn blockers removed; metal gallery/ramp surfaces, anti-slip strips and railings |

The 512px timber tile is an original deterministic project asset, with no downloaded inputs. Regenerate with `python3 tools/maps/themed/gen_wood.py` before `npm run maps:build`. Source information and output hashes are in `surfaces/wood-source.json`; the three existing ambientCG CC0 attributions remain in `surfaces/sources.json`. The 12,000 triangle / 2MiB / six-material limits apply to all 35 models.

Control screens use four shared 768×128 canvas textures updated at at most 10Hz while visible. A bullet hitting a display produces 0.65 seconds of static and bounded sparks, plus a short synthesized electrical fault sound, then leaves the cabinet dark. The cabinet's physical cover remains. Metal frames, bases, intervening walls and non-piercing player hits do not trigger the display. Broken IDs go to all players, late joins restore them without replaying the effect, and rematches clear them. Completed dark screens stop texture updates.

The reactor uses one additional finite-range light (seven interior lights total), with no point-light shadows or full-screen bloom. Turbine and reactor pulses use local transparent shader surfaces and a small number of rings. All dynamic textures, materials and geometry are disposed on map changes.

`npm run check` includes `mapfeedback.test.mjs`: 24 face rays, frame/base misses, occlusion, real WebSocket shots, observer agreement, late joins, repeat-hit suppression and rematch restoration. `npm run test:feedback` also runs the real browser renderer and input-to-server-to-screen path. Photo review options:

```sh
FEEDBACK_OUTPUT=/absolute/output/screenshots \
FEEDBACK_BASELINE=/absolute/baseline/games/frontline \
FEEDBACK_VIDEO=1 node tests/mapfeedback.browser.test.mjs
```

The baseline is a source/assets snapshot from before this revision. Before/after pairs use identical cameras, chosen to correspond to the numbered photos, not to reproduce the exact original mouse pose. Optional `FEEDBACK_PHOTOS=1,2,3` captures only those stills. The normal run records all 24 pairs, actual changing dashboard pixels, the fault/dark states, repeated map-switch memory, and the real game HUD after firing at a panel. The optional silent WebM shows the reactor, turbine and panel failure in 120 explicitly timestamped frames (960×600, 12fps, 10 seconds), so software rendering stalls cannot truncate the final scene. It is an effect review, not a real-time performance recording. `FEEDBACK_VIDEO_ONLY=1` regenerates just the clip. Use `mapart.browser.test.mjs` for capture-HUD, interior-light and decal integration checks.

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
