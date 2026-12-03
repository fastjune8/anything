Official mannequin third-person slide

Open mannequin_slide.blend, scene Mannequin_Slide, armature Slide_mannequin.
Action Editor: TP_Slide_Enter / TP_Slide_Loop / TP_Slide_Exit.
These are editable pose-bone keys, authored through Blender MCP on TP v2.
The character mesh, first-person arms and gameplay physics are unchanged.

Edit existing actions in Blender and save. Run tools/blender/export_mannequin_slide.py
through Blender MCP to update content/animations/mannequin_slide_v1.json and the
evaluated Blender validation samples. FPS is 60; action custom property duration
controls the exported duration in seconds. Other bone translations/scales are
not exported; preserve joint lengths while editing.

Rebuild only when intentionally replacing the authored actions:
1. node tools/export-slide-basis.mjs
2. Blender MCP: tools/blender/build_mannequin_slide.py

Validate: node tests/slide.test.mjs; node tests/slide.browser.test.mjs
Review: node tools/review-slide.mjs <output-directory> --weapon=ar
Full context: docs/CHARACTER_ANIMATION.md section 18.

Visual reference (not imported motion):
https://www.youtube.com/watch?v=6Vudy5aey10&t=318s
Low pelvis and folded legs were adapted to an original weapon-ready mannequin pose.
