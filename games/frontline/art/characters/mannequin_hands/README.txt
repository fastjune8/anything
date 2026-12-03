Official Mannequin_Arcade_v4: repaired hand surface

The canonical Mannequin_Arcade_v4 directory is unchanged.
These derived source GLBs separate the four formerly fused fingers and soften
their webs. All source geometry outside the hands is retained exactly.

Rebuild through Blender MCP:
  tools/blender/repair_mannequin_hands.py
  tools/retarget_mannequin.py

hand_source.blend contains the editable hand geometry in source glTF axes.
For final game skin weights, rigs and editable reload controls, use:
  art/animations/reloads_v7/mannequin_reloads.blend

Runtime IDs remain mannequin_thirdperson_v_2 / mannequin_viewmodel_v_2.
Their handTopologyRevision and handSkinRevision are 1. The original joints,
weapon controls, reload durations and 26 support joints are preserved.
