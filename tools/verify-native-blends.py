"""Independent native recipe and per-triangle reference acceptance.

python tools/verify-native-blends.py source.3mf converted.3mf --plate 1
Uses JSON/ElementTree and the independent paint oracle, not the JS importer.
"""
import argparse
import json
from itertools import zip_longest
from pathlib import Path
import runpy
import zipfile

Archive = runpy.run_path(str(Path(__file__).with_name('verify-volume-colours.py')))['Archive']


def recipes(path):
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        if 'Metadata/project_settings.config' in names:
            cfg = json.loads(archive.read('Metadata/project_settings.config'))
            colors = cfg['filament_colour']
            physical = {i+1: c[:7].upper() for i, c in enumerate(colors)
                        if str((cfg.get('filament_is_mixed') or ['0']*len(colors))[i]) != '1'}
            result = {i: ('physical', c) for i, c in physical.items()}
            raw = cfg.get('mixed_filament_definitions', '')
            if raw:
                active = [r.split(',') for r in raw.split(';') if r and r.split(',')[2] != '0'
                          and 'd1' not in r.split(',')]
                for index, row in enumerate(active):
                    ids = next((v[1:] for v in row[5:] if v.startswith('g') and len(v)>1), '')
                    weights = next((v[1:] for v in row[5:] if v.startswith('w') and len(v)>1), '')
                    parts = list(zip(map(int, ids), map(float, weights.split('/')))) if ids and weights else [
                        (int(row[0]), 100-float(row[3 if len(row)==4 else 4])),
                        (int(row[1]), float(row[3 if len(row)==4 else 4]))]
                    result[len(colors)+index+1] = ('blend', tuple((physical[i], round(w/100, 10)) for i, w in parts))
                return 'snapmaker', result, cfg
            for index, flag in enumerate(cfg.get('filament_is_mixed', [])):
                if str(flag) == '1':
                    ids = map(int, cfg['filament_mixed_components'][index].split(','))
                    weights = map(float, cfg['filament_mixed_sublayer_ratios'][index].split(','))
                    result[index+1] = ('blend', tuple((physical[i], round(w, 10)) for i, w in zip(ids, weights)))
            return 'bambu', result, cfg
        cfg = json.loads(archive.read('Metadata/Prusa_Slicer_full_spectrum.json'))
        physical = {int(e['id']):e['color'][:7].upper() for e in cfg['physical_extruders']}
        result = {i:('physical',c) for i,c in physical.items()}
        for entry in cfg['virtual_extruders']:
            result[int(entry['id'])] = ('blend', tuple((physical[int(c['extruder'])], round(float(c['ratio']),10)) for c in entry['components']))
        return 'prusa', result, cfg


def verify(source, output, plate=1, allow_setting_omissions=False):
    kind, before, config = recipes(source)
    target, after, converted = recipes(output)
    assert sorted(before.values()) == sorted(after.values()), 'physical colours or recipe ingredients/shares changed'
    if kind == target == 'snapmaker':
        for key, value in config.items():
            if key.startswith(('mixed_', 'dithering_')) or key == 'adaptive_layer_height':
                assert converted.get(key) == value, f'{key} changed'
    if kind == target == 'bambu':
        for key, value in config.items():
            if key.startswith('filament_mixed_') or key == 'enable_mixed_color_sublayer':
                assert converted.get(key) == value, f'{key} changed'
    original, exported = Archive(source), Archive(output)
    maximum = 0
    setting_changes = set()
    try:
        count = 0
        for index, pair in enumerate(zip_longest(original.triangles(plate),exported.triangles(1))):
            assert all(item is not None for item in pair), 'triangle count changed'
            (points,attrs),(other,result) = pair
            count += 1
            error = max(abs(x-y) for p,q in zip(points,other) for x,y in zip(p,q))
            maximum = max(maximum,error)
            assert error<=1e-6, f'triangle {index} moved'
            assert attrs[0] == result[0] and attrs[2:4] == result[2:4], f'triangle {index} paint structure/controls changed'
            assert attrs[4][0] == result[4][0] and attrs[4][2] == result[4][2], f'triangle {index} control role changed'
            if attrs[4][1] != result[4][1]:
                setting_changes.add((attrs[4][1],result[4][1]))
                assert allow_setting_omissions, f'triangle {index} local settings changed: {attrs[4][1]} -> {result[4][1]}'
            assert tuple(before[id] for id in attrs[1]) == tuple(after[id] for id in result[1]), f'triangle {index} changed material/recipe'
        assert count, 'no triangles found'
        return {'triangles':count,'max_coordinate_error_mm':maximum,'recipes':sum(v[0]=='blend' for v in before.values()),
                'local_setting_changes':[{'source':dict(a),'output':dict(b)} for a,b in sorted(setting_changes)]}
    finally:
        original.zip.close()
        exported.zip.close()
        original.model.cache_clear()
        exported.model.cache_clear()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source')
    parser.add_argument('converted')
    parser.add_argument('--plate',type=int,default=1)
    parser.add_argument('--allow-setting-omissions',action='store_true',help='Report local-setting differences separately; geometry, roles, paint and recipe references remain strict')
    args = parser.parse_args()
    print(json.dumps(verify(args.source,args.converted,args.plate,args.allow_setting_omissions)))
