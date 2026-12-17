"""Verify projects saved through the GUI without invoking a CLI exporter.

Save the source and each preceding output through GUI Save As, then run:
python tools/check-gui-saved-project.py <fork.exe> <fresh-output> <source.3mf> <saved-1.3mf> <saved-2.3mf>
"""
import argparse
import json
from pathlib import Path
import runpy
import subprocess
import time
import zipfile

helpers = runpy.run_path(str(Path(__file__).with_name('check-cli-project-roundtrip.py')))


def check(source, saved):
    with zipfile.ZipFile(saved) as archive:
        assert archive.testzip() is None, 'corrupt saved archive'
        assert {'3D/3dmodel.model', 'Metadata/model_settings.config', 'Metadata/project_settings.config'} <= set(archive.namelist())
        thumbnails = [name for name in archive.namelist() if name.startswith('Metadata/plate_') and name.endswith('.png')]
        assert thumbnails, 'missing plate thumbnail'
        for name in thumbnails:
            assert archive.read(name).startswith(b'\x89PNG\r\n\x1a\n'), 'invalid PNG thumbnail'
    result = helpers['verify'](source, saved, allow_same_format=True, coordinate_tolerance_mm=1e-5)
    assert max(abs(v) for v in result['xy_translation_mm']) <= 1e-5, 'absolute bed placement changed'
    before, after = helpers['profile'](source), helpers['profile'](saved)
    # The GUI serializes the same doubles with additional digits. The archive
    # oracle above compares parsed recipe ingredients, curves and part flags.
    before.pop('mixed_filament_definitions', None)
    after.pop('mixed_filament_definitions', None)
    assert before == {key: after.get(key) for key in before}, 'profile settings changed'
    assert helpers['height_ranges'](source) == helpers['height_ranges'](saved), 'height-range overrides changed'
    return {**result, 'profile': before, 'height_ranges': helpers['height_ranges'](source), 'thumbnails': thumbnails}


def run(executable, output, source, saved, timeout=240):
    executable, output, source = (Path(p).resolve() for p in (executable, output, source))
    saved = [Path(p).resolve() for p in saved]
    assert len(saved) >= 2, 'test at least two GUI save/reload rounds'
    assert not output.exists(), 'use a fresh output directory'
    assert len(set([source, *saved])) == len(saved) + 1, 'use separate input and output files'
    output.mkdir(parents=True)
    digest = helpers['digest']
    receipt = {'boundary': 'independent checks of GUI-produced files; no CLI export',
               'source': source.name, 'source_sha256': digest(source),
               'executable_sha256': digest(executable),
               'dll_sha256': digest(executable.parent / 'Snapmaker_Orca.dll'), 'saves': [], 'slices': []}
    try:
        for path in saved:
            receipt['saves'].append({'file': path.name, **check(source, path)})
        for index, path in enumerate([source, *saved]):
            folder = output / f'slice-{index}'
            folder.mkdir()
            started = time.monotonic()
            with (folder / 'cli.log').open('wb') as log:
                result = subprocess.run([str(executable), '--slice', '1', '--outputdir', str(folder), str(path)],
                                        cwd=folder, stdout=log, stderr=subprocess.STDOUT, timeout=timeout)
            gcode = folder / 'plate_1.gcode'
            receipt['slices'].append({'file': path.name, 'exit_code': result.returncode,
                                      'seconds': round(time.monotonic() - started, 2),
                                      'gcode_sha256': digest(gcode) if gcode.exists() else None,
                                      'gcode_bytes': gcode.stat().st_size if gcode.exists() else 0})
            assert result.returncode == 0 and gcode.exists() and gcode.stat().st_size > 0, 'saved project failed slicing'
        assert digest(source) == receipt['source_sha256'], 'input changed'
    finally:
        (output / 'verification.json').write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf8')
    print(source.name, len(saved), 'GUI-produced saves and', len(saved) + 1, 'slices PASS')
    return receipt


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('slicer', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('source', type=Path)
    parser.add_argument('saved', type=Path, nargs='+')
    args = parser.parse_args()
    run(args.slicer, args.output, args.source, args.saved)
