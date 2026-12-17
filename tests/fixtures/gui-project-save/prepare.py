"""Declare the controlled fixture overrides for native GUI preset loading."""
import argparse
import json
from pathlib import Path
import zipfile


def prepare(output):
    assert not output.exists(), 'use a fresh output directory'
    fixtures = Path(__file__).resolve().parent.parent
    output.mkdir(parents=True)
    for folder, name, process, filament, printer in [
        ('native-painted-gradients', 'painted-zones-part.3mf',
         ['fuzzy_skin', 'fuzzy_skin_thickness', 'fuzzy_skin_point_distance'], [], []),
        ('native-painted-gradients', 'fuzzy-painted-part.3mf',
         ['fuzzy_skin', 'fuzzy_skin_thickness', 'fuzzy_skin_point_distance'], [], []),
        ('cli-project-export', 'enum-vectors.3mf', [],
         ['filament_volume_type', 'cooling_slowdown_logic', 'filament_z_hop_types'], ['nozzle_volume_type']),
    ]:
        source = fixtures / folder / name
        original = source.read_bytes()
        with zipfile.ZipFile(source) as archive:
            members = {key: archive.read(key) for key in archive.namelist()}
        settings = json.loads(members['Metadata/project_settings.config'])
        declarations = settings['different_settings_to_system']
        count = len(settings['filament_colour'])
        assert len(declarations) == count + 2
        for index, keys in [(0, process), *[(i + 1, filament) for i in range(count)], (count + 1, printer)]:
            declarations[index] = ';'.join(sorted(set(filter(None, declarations[index].split(';'))) | set(keys)))
        members['Metadata/project_settings.config'] = json.dumps(settings).encode()
        with zipfile.ZipFile(output / name, 'w', zipfile.ZIP_DEFLATED) as archive:
            for key, value in members.items():
                archive.writestr(key, value)
        assert source.read_bytes() == original


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    prepare(parser.parse_args().output)
