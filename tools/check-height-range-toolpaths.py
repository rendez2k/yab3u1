"""Slice prepared height bands and check isolated wall and infill loss controls.

python -B tools/check-height-range-toolpaths.py cases engines.json
engines.json maps prusa/bambu/orca/snapmaker to absolute executable paths.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import runpy
import subprocess
import time
import xml.etree.ElementTree as E
import zipfile

paths = runpy.run_path(str(Path(__file__).with_name('verify-gradient-curves.py')))['paths']
compare_archives = runpy.run_path(str(Path(__file__).with_name('verify-volume-colours.py')))['compare']
digest = lambda file: sha256(Path(file).read_bytes()).hexdigest()


def amount(file, features):
    moves = paths(file, expected_tools=None, features=features)
    total = sum(e for a, b, _, e in moves if 3 < a['Z'] < 7 and 3 < b['Z'] < 7)
    assert total > 0, 'no measured paths strictly inside the height band'
    return total


def check(present, walls, density):
    wall_features = ('perimeter', 'inner wall')
    infill_features = ('internal infill', 'sparse infill')
    full_wall, lost_wall = [amount(file, wall_features) for file in (present, walls)]
    full_infill, lost_infill = [amount(file, infill_features) for file in (present, density)]
    assert full_wall > lost_wall + 0.25, 'height-range wall count had no measured effect'
    assert full_infill > lost_infill + 0.25, 'height-range infill density had no measured effect'
    return {'inner_wall_extrusion_mm': full_wall, 'without_wall_override_mm': lost_wall,
            'sparse_infill_extrusion_mm': full_infill, 'without_density_override_mm': lost_infill,
            'measured_z_mm': [3, 7], 'minimum_difference_mm': 0.25}


def verify(directory):
    directory = Path(directory).resolve()
    runs = json.loads((directory / 'slice-runs.json').read_text())
    for row in runs:
        source = directory / row['file']
        filename = 'output.gcode' if row['target'] == 'prusa' else 'plate_1.gcode'
        gcode = directory / 'slices' / source.stem / filename
        assert digest(source) == row['sha256'], 'input changed after slicing'
        assert row['exit_code'] == 0 and digest(gcode) == row['gcode_sha256'], 'slice failed or G-code changed'
    comparisons = {}
    for target in ('prusa', 'bambu', 'orca', 'snapmaker'):
        source = directory / f'{target}-present.3mf'
        with zipfile.ZipFile(source) as archive:
            name = 'Metadata/Prusa_Slicer_layer_config_ranges.xml' if target == 'prusa' else 'Metadata/layer_config_ranges.xml'
            ranges = E.fromstring(archive.read(name)).findall('./object/range')
        assert len(ranges) == 1 and ranges[0].attrib == {'min_z':'2', 'max_z':'8'}
        options = {node.attrib['opt_key']:node.text for node in ranges[0]}
        expected = {'extruder':'0', 'layer_height':'0.2'}
        expected.update({'perimeters':'6', 'fill_density':'65%', 'fill_pattern':'grid'} if target == 'prusa' else
                        {'wall_loops':'6', 'sparse_infill_density':'65%', 'sparse_infill_pattern':'grid'})
        assert options == expected, 'height-range semantics changed'
        geometry = compare_archives(directory / 'source-with-height-band.3mf', source, allow_xy_translation=True)
        filename = 'output.gcode' if target == 'prusa' else 'plate_1.gcode'
        files = [directory / 'slices' / f'{target}-{suffix}' / filename for suffix in ('present', 'lost-walls', 'lost-density')]
        comparisons[target] = {**check(*files), 'archive':geometry}
        for control in (1, 2):
            try:
                check(files[control], files[1], files[2])
            except AssertionError:
                continue
            raise AssertionError('toolpath oracle accepted a lost override')
    (directory / 'toolpath-checks.json').write_text(json.dumps(comparisons, indent=2)+'\n')
    print('12 slices, four archive comparisons, four wall checks, four density checks and eight oracle loss controls PASS')
    return comparisons


def run(directory, engine_file):
    directory = Path(directory).resolve()
    engines = {key: Path(value).resolve() for key, value in json.loads(Path(engine_file).read_text()).items()}
    assert set(engines) == {'prusa', 'bambu', 'orca', 'snapmaker'}
    records = json.loads((directory / 'manifest.json').read_text())['records']
    records = [row for row in records if 'target' in row]
    output = directory / 'slices'
    output.mkdir()

    def slice_one(row):
        source, engine = directory / row['file'], engines[row['target']]
        assert digest(source) == row['sha256'], 'input changed'
        folder = output / source.stem
        folder.mkdir()
        gcode = folder / ('output.gcode' if row['target'] == 'prusa' else 'plate_1.gcode')
        command = [str(engine), '--export-gcode', '--output', str(gcode), str(source)] if row['target'] == 'prusa' else [str(engine), '--slice', '1', '--outputdir', str(folder), str(source)]
        started = time.monotonic()
        with (folder / 'cli.log').open('wb') as log:
            result = subprocess.run(command, cwd=folder, stdout=log, stderr=subprocess.STDOUT, timeout=240)
        return {**row, 'exit_code': result.returncode, 'seconds': round(time.monotonic()-started, 2),
                'gcode_sha256': digest(gcode) if gcode.exists() else None,
                'engine_sha256': digest(engine), 'engine': str(engine), 'command': command}

    with ThreadPoolExecutor(max_workers=4) as pool:
        runs = list(pool.map(slice_one, records))
    (directory / 'slice-runs.json').write_text(json.dumps(runs, indent=2)+'\n')
    return verify(directory)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory')
    parser.add_argument('engines', nargs='?')
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args()
    if args.verify_only:
        verify(args.directory)
    else:
        assert args.engines, 'provide engines.json or --verify-only'
        run(args.directory, args.engines)
