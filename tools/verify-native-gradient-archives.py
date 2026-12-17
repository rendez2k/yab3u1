"""Independently compare native Bambu/Orca and Snapmaker-fork gradient archives.

Uses zipfile/JSON and the triangle oracle, without the converter's JS parser.
Accepts a global XY bed translation; retains Z, topology, paint and part roles.
"""
import argparse
from hashlib import sha256
from itertools import zip_longest
import json
import math
from pathlib import Path
import runpy
import zipfile
import xml.etree.ElementTree as E

_helpers = runpy.run_path(str(Path(__file__).with_name('verify-native-blends.py')))


def anchors(text, separator=','):
    if not text:
        return ()
    result = []
    for segment in text.split('|'):
        fields = segment.split(separator)
        assert len(fields) in (2, 4), 'invalid anchor fields'
        tangent = lambda s: None if not s or s.lower() == 'nan' else float(s)
        x, y = (float(v) for v in fields[:2])
        result.append((max(0, min(1, x)), max(.1, min(.9, y)),
                       tangent(fields[2]) if len(fields) == 4 else None,
                       tangent(fields[3]) if len(fields) == 4 else None))
    return tuple(sorted(result))


def gradients(kind, cfg):
    result = {}
    if kind == 'bambu':
        for i, mixed in enumerate(cfg.get('filament_is_mixed', [])):
            if str(mixed) != '1':
                continue
            get = lambda name: cfg[name][i]
            result[i + 1] = (str(get('filament_mixed_gradient')) == '1',
                             tuple(map(float, get('filament_mixed_gradient_range').split(','))),
                             anchors(get('filament_mixed_gradient_curve')),
                             str(get('filament_mixed_gradient_per_part')) == '1')
    else:
        assert kind == 'snapmaker'
        virtual_id = len(cfg['filament_colour'])
        for text in cfg['mixed_filament_definitions'].split(';'):
            row = text.split(',')
            if len(row) < 5 or row[2] == '0' or 'd1' in row:
                continue
            r = next(v[1:].split('/') for v in row[5:] if v.startswith(('r0/', 'r1/')))
            curve = next((v[2:] for v in row[5:] if v.startswith('rc')), '')
            virtual_id += 1
            result[virtual_id] = (
                r[0] == '1', tuple(map(float, r[1:])), anchors(curve, ':'), 'rp1' in row)
    return result


def materials(path):
    with zipfile.ZipFile(path) as archive:
        if 'Metadata/model_settings.config' not in archive.namelist():
            return {}, []
        config = E.fromstring(archive.read('Metadata/model_settings.config'))
    tables = config.findall('materials')
    assert len(tables) <= 1, 'duplicate material table'
    records = {}
    for table in tables:
        assert table.get('version') == '1', 'unsupported material table'
        for material in table:
            key = material.get('id')
            assert key and key not in records, 'duplicate material identity'
            values = {(v.get('type'),v.get('key')):v.get('value') for v in material}
            assert len(values) == len(material), 'duplicate material key'
            records[key] = values
    bindings = [part.get('material_id', '') for owner in config.findall('object') for part in owner.findall('part')]
    assert all(not key or key in records for key in bindings), 'undefined material binding'
    return records, bindings if any(bindings) else []


def verify(source, output, *, allow_same_format=False, coordinate_tolerance_mm=1e-6):
    assert math.isfinite(coordinate_tolerance_mm) and coordinate_tolerance_mm>0, 'invalid coordinate tolerance'
    assert materials(source) == materials(output), 'material records, sharing or bindings changed'
    kind, before, cfg = _helpers['recipes'](source)
    target, after, converted = _helpers['recipes'](output)
    if allow_same_format:
        assert kind == target == 'snapmaker', 'expected two Snapmaker archives'
    else:
        assert {kind, target} == {'bambu', 'snapmaker'}, 'expected one native-array and one Snapmaker archive'
    assert before == after, 'recipe ingredients/order or virtual references changed'
    curves = gradients(kind, cfg)
    assert curves == gradients(target, converted), 'curve anchors, tangents, ranges or part domains changed'
    a, b = _helpers['Archive'](source), _helpers['Archive'](output)
    offset = None
    count = 0
    maximum = 0.
    try:
        for pair in zip_longest(a.triangles(1), b.triangles(1)):
            assert all(item is not None for item in pair), 'triangle count changed'
            (points, attrs), (other, actual) = pair
            if offset is None:
                offset = (other[0][0] - points[0][0], other[0][1] - points[0][1], 0.)
            error = max(abs(p[i] + offset[i] - q[i]) for p, q in zip(points, other) for i in range(3))
            maximum = max(maximum, error)
            assert error <= coordinate_tolerance_mm, 'relative geometry or Z changed'
            assert attrs == actual, 'paint, defaults, controls or local settings changed'
            count += 1
        assert count, 'no triangles'
        return {'triangles': count, 'materials':len(materials(source)[0]), 'gradients': len(curves), 'xy_translation_mm': offset[:2],
                'maximum_coordinate_error_mm': maximum, 'coordinate_tolerance_mm':coordinate_tolerance_mm,
                'source_sha256': sha256(Path(source).read_bytes()).hexdigest(),
                'output_sha256': sha256(Path(output).read_bytes()).hexdigest()}
    finally:
        a.zip.close()
        b.zip.close()
        a.model.cache_clear()
        b.model.cache_clear()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source')
    parser.add_argument('output')
    parser.add_argument('--same-format',action='store_true',help='Compare two native Snapmaker archives explicitly')
    args = parser.parse_args()
    print(json.dumps(verify(args.source, args.output,allow_same_format=args.same_format), indent=2))
