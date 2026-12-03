"""MCP/PIP crease supports for articulated reload fingers; run through Blender MCP."""
from pathlib import Path
root=Path(__file__).resolve().parents[2]
script=root/'tools/blender/build_joint_supports.py'
specs=[]
for finger in ['Thumb','Index','Middle','Ring','Little']:
    for k in [1,2]:
        parent='Hand' if k==1 else finger+'1'
        parents=[parent,'WristSupport'] if k==1 else [parent,finger+'1Support']
        specs.append((finger+str(k)+'Support',finger+str(k),parents))
exec(compile(script.read_text(),str(script),'exec'),{
    '__file__':str(script),'SUPPORT_OUT':root/'art/animations/reloads_v4',
    'SUPPORT_SOURCES':[('tp','hyperfps_thirdperson_v_9','hyperfps_thirdperson_v_10'),('fp','hyperfps_viewmodel_v_8','hyperfps_viewmodel_v_9')],
    'SUPPORT_SPECS':specs,'SUPPORT_MARKER':'fingerSupportVersion',
})
