"""Compare actual archives with ElementTree and the independent paint oracle.

python tools/verify-volume-colours.py source.3mf converted.3mf --plate 1
Checks every triangle's world coordinates, resolved filament, paint subdivision,
support paint and seam paint. It does not use the browser project reader.
"""
import argparse
from collections import Counter
from functools import lru_cache
from hashlib import sha256
import math
from pathlib import Path
import sys
import xml.etree.ElementTree as ET
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tests import upstream_paint as paint

CORE = '{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}'
IDENTITY = (1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0)
SETTING_NAMES = {'fill_density':'sparse_infill_density','perimeters':'wall_loops',
                 'top_solid_layers':'top_shell_layers','bottom_solid_layers':'bottom_shell_layers',
                 'fill_pattern':'sparse_infill_pattern','top_fill_pattern':'top_surface_pattern',
                 'bottom_fill_pattern':'bottom_surface_pattern','solid_infill_pattern':'internal_solid_infill_pattern',
                 'infill_overlap':'infill_wall_overlap','infill_anchor':'sparse_infill_anchor','infill_anchor_max':'sparse_infill_anchor_max'}
DESCRIPTORS = {'name','extruder','matrix','modifier','volume_type','source_file','source_object_id',
               'source_volume_id','source_offset_x','source_offset_y','source_offset_z','source_is_builtin_volume',
               'source_in_inches','source_in_meters'}


def volume_properties(node):
    values = metadata(node) if node is not None else {}
    role = ((node.get('subtype') if node is not None else None) or values.get('volume_type')
            or ('ParameterModifier' if values.get('modifier') == '1' else 'ModelPart'))
    role = {'ModelPart':'model','normal_part':'model','NegativeVolume':'negative',
            'negative_part':'negative','ParameterModifier':'modifier','modifier_part':'modifier',
            'SupportBlocker':'support_blocker','SupportEnforcer':'support_enforcer'}.get(role,role)
    settings = {('prusa_infill_overlap_mm' if k == 'infill_overlap' and not v.endswith('%')
                 else SETTING_NAMES.get(k,k)):v for k,v in values.items() if k not in DESCRIPTORS}
    if 'infill_wall_overlap' in settings:
        settings['infill_wall_overlap'] = settings['infill_wall_overlap'].rstrip('%')
    for key in ['top_surface_pattern','bottom_surface_pattern','internal_solid_infill_pattern']:
        if settings.get(key) == 'monotoniclines':settings[key] = 'monotonicline'
    for key in ['skin_infill_density','skeleton_infill_density']:
        if key in settings and settings[key].rstrip('%') == settings.get('sparse_infill_density','').rstrip('%'):
            del settings[key]
    for destination, keys in [('perimeter_extruder',['outer_wall_filament_id','inner_wall_filament_id']),
                              ('infill_extruder',['sparse_infill_filament_id']),
                              ('solid_infill_extruder',['internal_solid_filament_id','top_surface_filament_id','bottom_surface_filament_id'])]:
        if all(key in settings for key in keys) and len({settings[key] for key in keys}) == 1:
            settings[destination] = settings[keys[0]]
            for key in keys:del settings[key]
    return role, tuple(sorted(settings.items())), int(values.get('extruder','0')) if role == 'modifier' else None


def metadata(node):
    return {n.get('key'): n.get('value') for n in node.findall('metadata')}


def attribute(node, *names):
    return next((v for k, v in node.attrib.items() if k.split('}')[-1] in names), '')


def extruder(value, inherited):
    return int(value) if value and int(value) > 0 else inherited


def matrix(text):
    values = tuple(map(float, text.split())) if text else IDENTITY
    if len(values) != 12 or not all(map(math.isfinite, values)):
        raise ValueError('invalid transform')
    return values


def point(p, transforms):
    for m in transforms:
        p = tuple(p[0]*m[i] + p[1]*m[i+3] + p[2]*m[i+6] + m[i+9] for i in range(3))
    return p


class Archive:
    def __init__(self, path):
        self.model = lru_cache(maxsize=None)(self.model)
        self.zip = zipfile.ZipFile(path)
        self.main = self.model('3D/3dmodel.model')
        names = set(self.zip.namelist())
        config = ('Metadata/model_settings.config' if 'Metadata/model_settings.config' in names
                  else 'Metadata/Slic3r_PE_model.config')
        config_bytes = self.zip.read(config)
        # Some saved Orca projects use this known prefix for text/shape metadata
        # without declaring it. Bind it for XML inspection; never rewrite input.
        if b'slic3rpe:' in config_bytes and b'xmlns:slic3rpe=' not in config_bytes:
            config_bytes = config_bytes.replace(b'<config>', b'<config xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06">', 1)
        self.config = ET.fromstring(config_bytes)
        self.objects = {n.get('id'): n for n in self.config.findall('object')}

    def model(self, member):
        return ET.fromstring(self.zip.read(member))

    def items(self, plate):
        plates = self.config.findall('plate')
        wanted = None
        if plates:
            selected = plates[plate-1]
            wanted = {(m['object_id'], int(m.get('instance_id', 0)))
                      for m in map(metadata, selected.findall('model_instance'))}
        seen = Counter()
        for item in self.main.findall(f'{CORE}build/{CORE}item'):
            oid = item.get('objectid')
            index = seen[oid]
            seen[oid] += 1
            if item.get('printable') == '0' or wanted is not None and (oid, index) not in wanted:
                continue
            yield oid, matrix(item.get('transform'))

    def triangles(self, plate):
        for oid, transform in self.items(plate):
            meta = self.objects.get(oid)
            base = extruder(metadata(meta).get('extruder'), 1) if meta is not None else 1
            yield from self.walk('3D/3dmodel.model', oid, (transform,), base, meta)

    def walk(self, member, oid, transforms, base, meta=None, part_meta=None):
        model = self.model(member)
        obj = next(n for n in model.findall(f'{CORE}resources/{CORE}object') if n.get('id') == oid)
        components = obj.findall(f'{CORE}components/{CORE}component')
        parts = {p.get('id'): p for p in meta.findall('part')} if meta is not None else {}
        for c in components:
            part = parts.get(c.get('objectid'))
            assigned = extruder(metadata(part).get('extruder'), base) if part is not None else base
            path = attribute(c, 'path').lstrip('/') or member
            yield from self.walk(path, c.get('objectid'), (matrix(c.get('transform')),) + transforms, assigned, part_meta=part)
        mesh = obj.find(f'{CORE}mesh')
        if mesh is None:
            return
        vertices = [tuple(float(v.get(k)) for k in ('x','y','z'))
                    for v in mesh.findall(f'{CORE}vertices/{CORE}vertex')]
        ranges = meta.findall('volume') if meta is not None else []
        for index, t in enumerate(mesh.findall(f'{CORE}triangles/{CORE}triangle')):
            assigned = base
            volume_meta = part_meta
            for volume in ranges:
                if int(volume.get('firstid')) <= index <= int(volume.get('lastid')):
                    assigned = extruder(metadata(volume).get('extruder'), base)
                    volume_meta = volume
                    break
            geometry = tuple(point(vertices[int(t.get(k))], transforms) for k in ('v1','v2','v3'))
            value = attribute(t, 'paint_color', 'mmu_segmentation')
            topology, leaves = paint.parse(value) if value else (('leaf',), [0])
            states = tuple(n or assigned for n in leaves)
            properties = volume_properties(volume_meta)
            if properties[0] != 'model':
                topology, states = ('leaf',), ()
            yield geometry, (topology, states, attribute(t, 'paint_supports', 'custom_supports'),
                             attribute(t, 'paint_seam', 'custom_seam'), properties,
                             attribute(t, 'paint_fuzzy_skin', 'paint_fuzzy', 'fuzzy_skin'))


def compare(source, converted, plate=1, allow_xy_translation=False):
    original, output = Archive(source), Archive(converted)
    counts = Counter()
    try:
        expected, actual = list(original.triangles(plate)), list(output.triangles(1))
        assert len(expected) == len(actual), (len(expected), len(actual))
        assert expected, 'No triangles found'
        translation = tuple(actual[0][0][0][i] - expected[0][0][0][i]
                            if allow_xy_translation and i < 2 else 0 for i in range(3))
        maximum = 0
        for index, ((a, colours), (b, result)) in enumerate(zip(expected, actual)):
            assert colours == result, f'triangle {index} changed filament, paint, control role or local overrides'
            error = max(abs(x + translation[i] - y) for p,q in zip(a,b)
                        for i,(x,y) in enumerate(zip(p,q)))
            maximum = max(maximum, error)
            assert error <= 1e-6, f'triangle {index} moved by {error} mm'
            counts.update(colours[1])
        return {'triangles': len(expected), 'filament_leaves': dict(counts), 'max_coordinate_error_mm': maximum,
                'translation_mm': translation,
                'source_sha256': sha256(Path(source).read_bytes()).hexdigest(),
                'output_sha256': sha256(Path(converted).read_bytes()).hexdigest()}
    finally:
        original.zip.close()
        output.zip.close()
        original.model.cache_clear()
        output.model.cache_clear()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source')
    parser.add_argument('converted')
    parser.add_argument('--plate', type=int, default=1)
    parser.add_argument('--allow-xy-translation', action='store_true',
                        help='Allow one recorded XY plate offset; relative placement and all Z values must still match')
    args = parser.parse_args()
    print(compare(args.source, args.converted, args.plate, args.allow_xy_translation))
