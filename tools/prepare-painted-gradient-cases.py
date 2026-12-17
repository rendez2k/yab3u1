"""Prepare painted and fuzzy 3MF cases from the committed unequal-part source."""
import argparse
import copy
from hashlib import sha256
import json
from pathlib import Path
import xml.etree.ElementTree as E
import zipfile

CORE = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02'
E.register_namespace('', CORE)
E.register_namespace('p', 'http://schemas.microsoft.com/3dmanufacturing/production/2015/06')
q = lambda name: '{' + CORE + '}' + name


def prepare(source, output):
    assert not output.exists(), 'use a fresh output directory'
    original = source.read_bytes()
    with zipfile.ZipFile(source) as archive:
        entries = {name: archive.read(name) for name in archive.namelist()}
    mesh_path, settings_path = '3D/Objects/prusa-volumes.model', 'Metadata/model_settings.config'
    model = E.fromstring(entries[mesh_path])
    objects = model.findall(q('resources') + '/' + q('object'))
    assert len(objects) == 3, 'use the committed three-part source'
    project = json.loads(entries['Metadata/project_settings.config'])
    assert ',rp1' in project['mixed_filament_definitions']
    output.mkdir(parents=True)
    records = []

    def save(name, *, per_part=True, painted=None, fuzzy='none', fuzzy_paint=False, height=False):
        members = dict(entries)
        models = copy.deepcopy(model)
        config = E.fromstring(members[settings_path])
        owner = config.find('object')
        parts = {p.get('id'):p for p in owner.findall('part')}

        def setting(node, key, value):
            found = next((x for x in node.findall('metadata') if x.get('key') == key), None)
            if found is None:
                found = E.SubElement(node, 'metadata', key=key)
            found.set('value', str(value))

        for obj in models.findall(q('resources') + '/' + q('object')):
            before = next(o for o in objects if o.get('id') == obj.get('id'))
            vertices = [tuple(float(v.get(axis)) for axis in ['x','y','z'])
                        for v in obj.findall(q('mesh') + '/' + q('vertices') + '/' + q('vertex'))]
            low, high = [min(p[i] for p in vertices) for i in range(3)], [max(p[i] for p in vertices) for i in range(3)]
            for triangle in obj.findall(q('mesh') + '/' + q('triangles') + '/' + q('triangle')):
                points = [vertices[int(triangle.get(k))] for k in ['v1','v2','v3']]
                if painted == 'all':
                    triangle.set('paint_color', '2C')  # virtual filament 5
                if painted == 'zones':
                    if all(abs(p[0]-high[0]) < 1e-6 for p in points):
                        triangle.set('paint_color', '2C')
                    elif all(abs(p[0]-low[0]) < 1e-6 for p in points):
                        triangle.set('paint_color', '0C')  # physical filament 3
                if fuzzy_paint and not all(abs(p[2]-points[0][2]) < 1e-6 for p in points):
                    triangle.set('paint_fuzzy_skin', '4')
            assert E.tostring(obj.find(q('mesh') + '/' + q('vertices'))) == E.tostring(before.find(q('mesh') + '/' + q('vertices')))
            before_indices = [tuple(t.get(k) for k in ['v1','v2','v3']) for t in before.findall('.//' + q('triangle'))]
            after_indices = [tuple(t.get(k) for k in ['v1','v2','v3']) for t in obj.findall('.//' + q('triangle'))]
            assert before_indices == after_indices, 'printable topology changed'
            setting(parts[obj.get('id')], 'extruder', 3 if painted else 5)
            setting(parts[obj.get('id')], 'fuzzy_skin', fuzzy)
        setting(owner, 'extruder', 3 if painted else 5)
        settings = {**project, 'fuzzy_skin':'none', 'fuzzy_skin_thickness':'0.3', 'fuzzy_skin_point_distance':'0.6'}
        settings['different_settings_to_system'] = list(project['different_settings_to_system'])
        settings['different_settings_to_system'][0] = ';'.join(sorted(
            set(settings['different_settings_to_system'][0].split(';')) |
            {'fuzzy_skin', 'fuzzy_skin_thickness', 'fuzzy_skin_point_distance'}))
        if not per_part:
            settings['mixed_filament_definitions'] = settings['mixed_filament_definitions'].replace(',rp1', ',rp0')
        if height:
            ranges = E.Element('objects')
            obj = E.SubElement(ranges, 'object', id='1')
            band = E.SubElement(obj, 'range', min_z='4', max_z='12')
            for key, value in {'layer_height':'0.2','fuzzy_skin':'all'}.items():
                E.SubElement(band, 'option', opt_key=key).text = value
            members['Metadata/layer_config_ranges.xml'] = E.tostring(ranges, encoding='utf-8', xml_declaration=True)
        members[mesh_path] = E.tostring(models, encoding='utf-8', xml_declaration=True)
        members[settings_path] = E.tostring(config, encoding='utf-8', xml_declaration=True)
        members['Metadata/project_settings.config'] = json.dumps(settings).encode()
        file = name + '.3mf'
        with zipfile.ZipFile(output/file, 'w', zipfile.ZIP_DEFLATED) as archive:
            for path, data in members.items():
                archive.writestr(path, data)
        records.append({'file':file, 'target':'snapmaker', 'sha256':sha256((output/file).read_bytes()).hexdigest(),
                        'per_part':per_part, 'painted':painted, 'fuzzy':fuzzy, 'fuzzy_paint':fuzzy_paint, 'height':height})

    save('parts-reference')
    save('parts-object-control', per_part=False)
    save('painted-part', painted='all')
    save('painted-object-control', painted='all', per_part=False)
    save('painted-zones-part', painted='zones')
    save('fuzzy-external-part', fuzzy='external')
    save('fuzzy-external-object-control', fuzzy='external', per_part=False)
    save('fuzzy-all-part', fuzzy='all')
    save('fuzzy-painted-part', fuzzy_paint=True)
    save('painted-fuzzy-part', painted='all', fuzzy='external')
    save('fuzzy-height-part', height=True)
    assert source.read_bytes() == original, 'source changed'
    manifest = {'source_file':source.name, 'source_sha256':sha256(original).hexdigest(),
                'printable_geometry_unchanged':True, 'records':records}
    (output/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
    print(len(records), 'painted/fuzzy projects prepared')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('output',type=Path)
    args = parser.parse_args()
    prepare(args.source.resolve(),args.output.resolve())
