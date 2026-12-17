"""Prepare controlled modifier cases from the actual three-part native corpus.

python tools/prepare-gradient-modifier-cases.py <parts-custom-part.3mf> <fresh-output>
"""
import argparse
import copy
from hashlib import sha256
import json
from pathlib import Path
import uuid
import xml.etree.ElementTree as E
import zipfile

CORE = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02'
PRODUCTION = 'http://schemas.microsoft.com/3dmanufacturing/production/2015/06'
E.register_namespace('', CORE)
E.register_namespace('p', PRODUCTION)
q = lambda name: '{' + CORE + '}' + name


def prepare(source, output):
    assert not output.exists(), 'use a fresh output directory'
    original = source.read_bytes()
    with zipfile.ZipFile(source) as archive:
        entries = {name: archive.read(name) for name in archive.namelist()}
    mesh_path = '3D/Objects/prusa-volumes.model'
    model_path, settings_path = '3D/3dmodel.model', 'Metadata/model_settings.config'
    mesh = E.fromstring(entries[mesh_path])
    objects = mesh.findall(q('resources') + '/' + q('object'))
    assert len(objects) == 3, 'use the three-part corpus project'
    vertices = [tuple(float(v.get(axis)) for axis in ['x', 'y', 'z'])
                for obj in objects for v in obj.findall('.//' + q('vertex'))]
    low, high = [min(p[i] for p in vertices) for i in range(3)], [max(p[i] for p in vertices) for i in range(3)]
    project = json.loads(entries['Metadata/project_settings.config'])
    assert ',rp1' in project['mixed_filament_definitions']
    assert ',rc' in project['mixed_filament_definitions']
    original_meshes = {obj.get('id'): E.tostring(obj.find(q('mesh'))) for obj in objects}
    output.mkdir(parents=True)
    records = []

    def metadata(node, key, value):
        found = next((x for x in node.findall('metadata') if x.get('key') == key), None)
        if found is None:
            found = E.SubElement(node, 'metadata', key=key)
        found.set('value', str(value))

    def save(name, modifiers=(), height=(), physical_base=False, per_part=True):
        members = dict(entries)
        models, top, config = copy.deepcopy(mesh), E.fromstring(entries[model_path]), E.fromstring(entries[settings_path])
        resources, components, objcfg = models.find(q('resources')), top.find('.//' + q('components')), config.find('object')
        if physical_base:
            for node in [objcfg, *objcfg.findall('part')]:
                for key in ['extruder', 'wall_filament', 'sparse_infill_filament', 'solid_infill_filament']:
                    metadata(node, key, 3)
        for index, (bottom, ceiling, options) in enumerate(modifiers, 4):
            obj = E.SubElement(resources, q('object'), id=str(index), type='model')
            part_mesh = E.SubElement(obj, q('mesh'))
            verts, triangles = E.SubElement(part_mesh, q('vertices')), E.SubElement(part_mesh, q('triangles'))
            x0, y0, z0, x1, y1, z1 = low[0] - .1, low[1] - .1, low[2] + bottom, high[0] + .1, high[1] + .1, low[2] + ceiling
            for xyz in [(x0,y0,z0),(x1,y0,z0),(x1,y1,z0),(x0,y1,z0),(x0,y0,z1),(x1,y0,z1),(x1,y1,z1),(x0,y1,z1)]:
                E.SubElement(verts, q('vertex'), **dict(zip(['x','y','z'], map(str, xyz))))
            for face in [(0,2,1),(0,3,2),(4,5,6),(4,6,7),(0,1,5),(0,5,4),(1,2,6),(1,6,5),(2,3,7),(2,7,6),(3,0,4),(3,4,7)]:
                E.SubElement(triangles, q('triangle'), **dict(zip(['v1','v2','v3'], map(str, face))))
            E.SubElement(components, q('component'), {'{' + PRODUCTION + '}path':'/' + mesh_path,
                'objectid':str(index), '{' + PRODUCTION + '}UUID':str(uuid.uuid4()), 'transform':'1 0 0 0 1 0 0 0 1 0 0 0'})
            part = E.SubElement(objcfg, 'part', id=str(index), subtype='modifier_part')
            metadata(part, 'name', 'Controlled gradient modifier')
            for key, value in options.items():
                metadata(part, key, value)
        if height:
            ranges = E.Element('objects')
            owner = E.SubElement(ranges, 'object', id='1')
            for bottom, ceiling, options in height:
                band = E.SubElement(owner, 'range', min_z=str(bottom), max_z=str(ceiling))
                # Native range records include their nominal layer height even
                # when the modifier only changes density or filament choice.
                for key, value in {'layer_height':'0.2', **options}.items():
                    E.SubElement(band, 'option', opt_key=key).text = str(value)
            members['Metadata/layer_config_ranges.xml'] = E.tostring(ranges, encoding='utf-8', xml_declaration=True)
        for original_id, signature in original_meshes.items():
            assert E.tostring(resources.find(q('object') + "[@id='" + original_id + "']/" + q('mesh'))) == signature, 'printable geometry changed'
        members[mesh_path] = E.tostring(models, encoding='utf-8', xml_declaration=True)
        members[model_path] = E.tostring(top, encoding='utf-8', xml_declaration=True)
        members[settings_path] = E.tostring(config, encoding='utf-8', xml_declaration=True)
        settings = {**project, 'sparse_infill_density':'15%'}
        if not per_part:
            settings['mixed_filament_definitions'] = settings['mixed_filament_definitions'].replace(',rp1', ',rp0')
        members['Metadata/project_settings.config'] = json.dumps(settings).encode()
        file = name + '.3mf'
        with zipfile.ZipFile(output / file, 'w', zipfile.ZIP_DEFLATED) as archive:
            for path, content in members.items():
                archive.writestr(path, content)
        records.append({'file':file, 'sha256':sha256((output/file).read_bytes()).hexdigest(), 'target':'snapmaker',
                        'modifiers':modifiers, 'height_ranges':height, 'physical_base':physical_base, 'per_part':per_part})

    save('parts-reference')
    save('parts-object-control', per_part=False)
    for kind in ['modifier', 'height']:
        for density in [15, 80]:
            region = [(5, 9, {'sparse_infill_density':str(density) + '%'})]
            save(kind + '-density-' + str(density), **({'modifiers':region} if kind == 'modifier' else {'height':region}))
        region = [(0, 4, {'extruder':3})]
        save(kind + '-physical-bottom', **({'modifiers':region} if kind == 'modifier' else {'height':region}))
        region = [(4, 12, {'extruder':5})]
        save(kind + '-introduced', physical_base=True, **({'modifiers':region} if kind == 'modifier' else {'height':region}))
    save('modifier-nested', physical_base=True,
         modifiers=[(4,12,{'extruder':5}), (5,9,{'wall_filament':5,'sparse_infill_density':'80%'})])
    save('height-and-modifier', height=[(0,4,{'extruder':3})], modifiers=[(5,9,{'sparse_infill_density':'80%'})])
    assert sha256(source.read_bytes()).hexdigest() == sha256(original).hexdigest(), 'source changed'
    (output/'manifest.json').write_text(json.dumps({'source_file':source.name, 'source_sha256':sha256(original).hexdigest(),
        'printable_meshes_unchanged':True, 'records':records}, indent=2) + '\n')
    print(len(records), 'controlled modifier projects prepared')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    prepare(args.source.resolve(), args.output.resolve())
