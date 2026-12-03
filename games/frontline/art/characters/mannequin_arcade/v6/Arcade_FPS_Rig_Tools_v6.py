"""Optional Blender Arcade FPS v6 Rig panel. Open this text in Blender and press Run Script.
The rig itself, its constraints, drivers and poses work without running this file.
"""
import bpy

def fps_rig(context):
    return context.scene.objects.get('FPS_ViewRig') or context.scene.objects.get('FPS_Rig')

def keyed(context,pb):
    if context.scene.tool_settings.use_keyframe_insert_auto:
        for path in ['location','rotation_euler','["Weapon_Follow"]']:
            pb.keyframe_insert(path,frame=context.scene.frame_current,group=pb.name)

class FPS_OT_preset(bpy.types.Operator):
    bl_idname='fps_rig.preset';bl_label='Create action from FPS preset';bl_options={'REGISTER','UNDO'}
    action: bpy.props.StringProperty()
    def execute(self,context):
        rig=fps_rig(context)
        name=self.action.replace('FPS_','FP_') if rig and rig.name=='FPS_ViewRig' else self.action
        src=bpy.data.actions.get(name)
        if not rig or not src:return {'CANCELLED'}
        act=src.copy();act.name='ANIM_'+self.action.removeprefix('FPS_');act.use_fake_user=True
        rig.animation_data_create();rig.animation_data.action=act;rig.animation_data.action_slot=act.slots[0]
        context.scene.frame_start=1;context.scene.frame_end=max(48,int(act.frame_range[1]));context.scene.frame_set(1)
        rig.update_tag();context.view_layer.update();return {'FINISHED'}

class FPS_OT_hand_space(bpy.types.Operator):
    bl_idname='fps_rig.hand_space';bl_label='Hand grip space';bl_options={'REGISTER','UNDO'}
    side: bpy.props.EnumProperty(items=[('L','Left',''),('R','Right','')])
    mode: bpy.props.EnumProperty(items=[('FREE','Release, preserving pose',''),('MATCH','Move free hand to grip',''),('ATTACH','Follow grip','')])
    def execute(self,context):
        rig=fps_rig(context)
        if not rig:return {'CANCELLED'}
        pb=rig.pose.bones['CTRL_hand_ik.'+self.side]
        deps=context.evaluated_depsgraph_get();evalrig=rig.evaluated_get(deps)
        held=evalrig.pose.bones[pb.name].matrix.copy()
        grip=evalrig.pose.bones['CTRL_grip.'+self.side].matrix.copy()
        if self.mode=='ATTACH':pb['Weapon_Follow']=1.
        else:
            pb['Weapon_Follow']=0.;rig.update_tag();context.view_layer.update()
            pb.matrix=held if self.mode=='FREE' else grip
        rig.update_tag();context.view_layer.update();keyed(context,pb);return {'FINISHED'}

class FPS_OT_select(bpy.types.Operator):
    bl_idname='fps_rig.select_control';bl_label='Select control'
    bone: bpy.props.StringProperty()
    def execute(self,context):
        rig=fps_rig(context)
        if not rig:return {'CANCELLED'}
        if context.object and context.object.mode!='OBJECT':bpy.ops.object.mode_set(mode='OBJECT')
        bpy.ops.object.select_all(action='DESELECT');rig.select_set(True);context.view_layer.objects.active=rig
        bpy.ops.object.mode_set(mode='POSE')
        for b in rig.data.bones:b.select=False
        b=rig.data.bones[self.bone];b.select=True;rig.data.bones.active=b
        return {'FINISHED'}

class FPS_OT_view(bpy.types.Operator):
    bl_idname='fps_rig.view';bl_label='Switch FPS view'
    first: bpy.props.BoolProperty()
    def execute(self,context):
        frame=context.scene.frame_current
        context.window.scene=bpy.data.scenes['FPS_FirstPerson' if self.first else 'FPS_Workspace']
        context.window.scene.frame_set(frame)
        if context.area and context.area.type=='VIEW_3D':context.area.spaces.active.region_3d.view_perspective='CAMERA'
        return {'FINISHED'}

class FPS_PT_rig(bpy.types.Panel):
    bl_label='FPS Rig';bl_idname='FPS_PT_rig';bl_space_type='VIEW_3D';bl_region_type='UI';bl_category='FPS Rig'
    def draw(self,context):
        layout=self.layout;rig=fps_rig(context)
        if not rig:
            layout.label(text='Open FPS_Workspace or FPS_FirstPerson');return
        row=layout.row(align=True)
        row.operator('fps_rig.view',text='1P Camera').first=True
        row.operator('fps_rig.view',text='3P Body').first=False
        layout.label(text='New action from preset')
        for title,name in [('T Pose','FPS_00_TPose'),('Lancer rifle','FPS_01_Rifle_Ready'),('Pistol','FPS_02_Pistol_Ready'),('Melee','FPS_03_Melee_Ready'),('Rifle ADS','FPS_04_Rifle_ADS'),('Arms lowered','FPS_07_Arms_Lowered'),('Hornet SMG','FPS_05_SMG_Ready'),('Viper revolver','FPS_06_Revolver_Ready'),('Rifle motion','FPS_10_Control_Check'),('Pistol motion','FPS_11_Pistol_Check'),('Melee motion','FPS_12_Melee_Check'),('SMG motion','FPS_13_SMG_Check'),('Revolver motion','FPS_14_Revolver_Check')]:
            layout.operator('fps_rig.preset',text=title).action=name
        row=layout.row(align=True)
        for title,name in [('Stock pivot','CTRL_shoulder'),('Weapon','CTRL_weapon'),('Recoil','CTRL_recoil')]:row.operator('fps_rig.select_control',text=title).bone=name
        row=layout.row(align=True)
        row.operator('fps_rig.select_control',text='Shoulder R').bone='CTRL_shoulder_socket.R'
        row.operator('fps_rig.select_control',text='Shoulder L').bone='CTRL_shoulder_socket.L'
        layout.prop(rig.pose.bones['CTRL_weapon'],'["Guide_Profile"]',text='Weapon profile (0–4)')
        layout.label(text='-1 Hide / 0 AR / 1 Talon / 2 Fang / 3 SMG / 4 Viper')
        for side,label in [('R','Right / Primary'),('L','Left / Support')]:
            box=layout.box();box.label(text=label);pb=rig.pose.bones['CTRL_hand_ik.'+side]
            row=box.row(align=True)
            row.operator('fps_rig.select_control',text='Free Hand').bone=pb.name
            row.operator('fps_rig.select_control',text='Grip Anchor').bone='CTRL_grip.'+side
            row=box.row(align=True)
            for mode,title in [('FREE','Release'),('MATCH','Match Grip'),('ATTACH','Attach')]:
                op=row.operator('fps_rig.hand_space',text=title);op.side=side;op.mode=mode
            box.prop(pb,'["Weapon_Follow"]',text='Weapon Follow',slider=True)
            box.prop(pb,'["Grip"]',text='Grip',slider=True)
            box.prop(pb,'["Curl_index"]',text='Index / Trigger',slider=True)
            box.prop(pb,'["Curl_thumb"]',text='Thumb',slider=True)
        layout.label(text='Auto Key on: space buttons insert keys.')
        layout.label(text='Match Grip before Attach to avoid a jump.')

CLASSES=(FPS_OT_preset,FPS_OT_hand_space,FPS_OT_select,FPS_OT_view,FPS_PT_rig)
def register():
    for cls in CLASSES:
        previous=getattr(bpy.types,cls.__name__,None)
        if previous:bpy.utils.unregister_class(previous)
        bpy.utils.register_class(cls)
def unregister():
    for cls in reversed(CLASSES):
        previous=getattr(bpy.types,cls.__name__,None)
        if previous:bpy.utils.unregister_class(previous)
register()
