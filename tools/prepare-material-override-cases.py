"""Prepare material serialization cases from the committed three-part project."""
import argparse
from pathlib import Path
import json,zipfile,xml.etree.ElementTree as E
from hashlib import sha256
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('source',type=Path);parser.add_argument('output',type=Path)
args=parser.parse_args();root=args.output;source=args.source
assert not root.exists(), 'use a fresh output directory'
root.mkdir(parents=True)
with zipfile.ZipFile(source) as z: base={n:z.read(n) for n in z.namelist()}
assert len(E.fromstring(base['Metadata/model_settings.config']).find('object').findall('part'))==3, 'use the three-part source'
assert ',rp1' in json.loads(base['Metadata/project_settings.config'])['mixed_filament_definitions'], 'use the per-part gradient source'
records=[]
for name,options in [('shared-gradient',{'extruder':'5','wall_filament':'0','wall_loops':'4','sparse_infill_density':'80%'}),('walls-one',{'extruder':'5','wall_loops':'1'}),('walls-four',{'extruder':'5','wall_loops':'4'}),('density-low',{'extruder':'5','sparse_infill_density':'15%'}),('density-high',{'extruder':'5','sparse_infill_density':'80%'}),('physical',{'extruder':'3'}),('feature-gradient',{'wall_filament':'5'}),('feature-local-control',{})]:
    members=dict(base);config=E.fromstring(members['Metadata/model_settings.config'])
    table=E.Element('materials',version='1');config.insert(0,table)
    material=E.SubElement(table,'material',id='shared & "gradient"')
    E.SubElement(material,'metadata',type='attribute',key='name',value='Cyan <mix> & literal &amp;')
    E.SubElement(material,'metadata',type='attribute',key='multiline',value='first\nsecond\tthird\rfourth')
    for key,value in options.items():E.SubElement(material,'metadata',type='config',key=key,value=value)
    unused=E.SubElement(table,'material',id='unused');E.SubElement(unused,'metadata',type='attribute',key='note',value='unassigned material')
    for part in config.find('object').findall('part'):
        part.set('material_id',material.get('id'))
        if name in ['feature-gradient','feature-local-control']:
            for key in ['extruder','wall_filament','sparse_infill_filament','solid_infill_filament']:
                item=next((m for m in part.findall('metadata') if m.get('key')==key),None)
                if item is None:item=E.SubElement(part,'metadata',key=key)
                item.set('value','5' if name=='feature-local-control' and key=='wall_filament' else '3')
    if name=='feature-local-control':
        config.remove(table)
        for part in config.find('object').findall('part'):part.attrib.pop('material_id')
    members['Metadata/model_settings.config']=E.tostring(config,encoding='utf-8',xml_declaration=True)
    path=root/(name+'.3mf')
    with zipfile.ZipFile(path,'w',zipfile.ZIP_DEFLATED) as z:
        for n,b in members.items():z.writestr(n,b)
    records.append({'file':path.name,'sha256':sha256(path.read_bytes()).hexdigest(),'target':'snapmaker','material_config':options})
(root/'manifest.json').write_text(json.dumps({'source':str(source),'source_sha256':sha256(source.read_bytes()).hexdigest(),'records':records},indent=2)+'\n')
