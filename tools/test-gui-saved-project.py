"""Negative controls for independent GUI save verification."""
import json
from pathlib import Path
import runpy
import tempfile
import unittest
import zipfile

helper = runpy.run_path(str(Path(__file__).with_name('check-gui-saved-project.py')))
source = Path(__file__).resolve().parents[1] / 'tests/fixtures/native-material-overrides/shared-gradient.3mf'


class GuiSavedProject(unittest.TestCase):
    def test_gui_inputs_only_declare_existing_override_values(self):
        fixtures = Path(__file__).resolve().parents[1] / 'tests/fixtures'
        prepare = runpy.run_path(str(fixtures / 'gui-project-save/prepare.py'))['prepare']
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / 'inputs'
            prepare(output)
            for name, folder in [('enum-vectors.3mf', 'cli-project-export'),
                                 ('painted-zones-part.3mf', 'native-painted-gradients'),
                                 ('fuzzy-painted-part.3mf', 'native-painted-gradients')]:
                with self.subTest(file=name), zipfile.ZipFile(fixtures / folder / name) as a, zipfile.ZipFile(output / name) as b:
                    key = 'Metadata/project_settings.config'
                    self.assertEqual({n: a.read(n) for n in a.namelist() if n != key},
                                     {n: b.read(n) for n in b.namelist() if n != key})
                    before, after = json.loads(a.read(key)), json.loads(b.read(key))
                    declarations = after.pop('different_settings_to_system')
                    before.pop('different_settings_to_system')
                    self.assertEqual(before, after)
                    if name == 'enum-vectors.3mf':
                        self.assertIn('nozzle_volume_type', declarations[-1].split(';'))
                        for keys in declarations[1:-1]:
                            self.assertTrue({'filament_volume_type', 'cooling_slowdown_logic', 'filament_z_hop_types'} <= set(keys.split(';')))
                    else:
                        self.assertTrue({'fuzzy_skin', 'fuzzy_skin_thickness', 'fuzzy_skin_point_distance'} <= set(declarations[0].split(';')))

    def rewrite(self, output, change):
        with zipfile.ZipFile(source) as before, zipfile.ZipFile(output, 'w') as after:
            for name in before.namelist():
                after.writestr(name, change(name, before.read(name)))
            # The real runtime supplies PNG data. These controls exercise the
            # archive/settings comparison, so only its PNG signature is needed.
            if 'Metadata/plate_1.png' not in before.namelist():
                after.writestr('Metadata/plate_1.png', b'\x89PNG\r\n\x1a\n')

    def test_unchanged_records_pass_and_lost_material_table_fails(self):
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / 'saved.3mf'
            self.rewrite(output, lambda name, data: data)
            self.assertGreater(helper['check'](source, output)['materials'], 0)
            self.rewrite(output, lambda name, data: data.replace(b'<materials version="1">', b'<materials version="2">')
                         if name == 'Metadata/model_settings.config' else data)
            with self.assertRaisesRegex(AssertionError, 'unsupported material'):
                helper['check'](source, output)

    def test_process_setting_loss_fails(self):
        def change(name, data):
            if name == 'Metadata/project_settings.config':
                settings = json.loads(data)
                settings['layer_height'] = '0.99'
                return json.dumps(settings).encode()
            return data
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary) / 'saved.3mf'
            self.rewrite(output, change)
            with self.assertRaisesRegex(AssertionError, 'profile settings changed'):
                helper['check'](source, output)

    def test_existing_output_is_rejected_before_launch(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            with self.assertRaisesRegex(AssertionError, 'fresh output'):
                helper['run'](root / 'must-not-launch.exe', root, source, [root / 'one.3mf', root / 'two.3mf'])
            self.assertFalse((root / 'verification.json').exists())


if __name__ == '__main__':
    unittest.main()
