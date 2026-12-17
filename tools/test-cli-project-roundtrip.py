"""Checks for the actual-file CLI export acceptance harness."""
from hashlib import sha256
import json
from pathlib import Path
import runpy
import tempfile
import unittest
import zipfile

helper=runpy.run_path(str(Path(__file__).with_name('check-cli-project-roundtrip.py')))

class CliProjectExport(unittest.TestCase):
    def test_enum_case_preserves_geometry_and_nondefault_named_vector_values(self):
        root=Path(__file__).resolve().parents[1]
        source=root/'tests/fixtures/native-material-overrides/shared-gradient.3mf'
        case=root/'tests/fixtures/cli-project-export/enum-vectors.3mf'
        with zipfile.ZipFile(source) as a,zipfile.ZipFile(case) as b:
            self.assertEqual({n:a.read(n) for n in a.namelist() if n!='Metadata/project_settings.config'},
                             {n:b.read(n) for n in b.namelist() if n!='Metadata/project_settings.config'})
        values=helper['profile'](case)
        self.assertEqual(values['nozzle_volume_type'],['standard','high_flow','standard','high_flow'])
        self.assertEqual(values['cooling_slowdown_logic'],['consistent_surface','uniform_cooling','consistent_surface','uniform_cooling'])
        self.assertEqual(values['filament_z_hop_types'],['nil','Slope Lift','Normal Lift','Spiral Lift'])

    def test_existing_output_is_rejected_without_launch_or_mutation(self):
        with tempfile.TemporaryDirectory() as temporary:
            root=Path(temporary);source=root/'source.3mf';source.write_bytes(b'source bytes')
            before=sha256(source.read_bytes()).hexdigest()
            with self.assertRaisesRegex(AssertionError,'fresh output'):
                helper['run'](root/'must-not-launch.exe',root,[source])
            self.assertEqual(sha256(source.read_bytes()).hexdigest(),before)
            self.assertFalse((root/'roundtrips.json').exists())

    def test_height_range_snapshot_detects_lost_overrides(self):
        root=Path(__file__).resolve().parents[1]
        source=root/'tests/fixtures/native-gradient-modifiers/height-and-modifier.3mf'
        before=helper['height_ranges'](source)
        self.assertTrue(before)
        with tempfile.TemporaryDirectory() as temporary:
            output=Path(temporary)/'lost-height-range.3mf'
            with zipfile.ZipFile(source) as a,zipfile.ZipFile(output,'w') as b:
                for name in a.namelist():
                    if name!='Metadata/layer_config_ranges.xml':b.writestr(name,a.read(name))
            self.assertNotEqual(before,helper['height_ranges'](output))

if __name__=='__main__':unittest.main()
