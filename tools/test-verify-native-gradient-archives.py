"""Negative controls for the independent native gradient archive checker."""
import copy
import json
from pathlib import Path
import runpy
import tempfile
import unittest
import zipfile

checker = runpy.run_path(str(Path(__file__).with_name('verify-native-gradient-archives.py')))


class NativeGradientArchives(unittest.TestCase):
    def test_archive_detects_lost_curves_part_flags_and_ingredient_order(self):
        curve = '0,0.8,0,0|0.4,0.35,0,0|1,0.2,0,0'
        source = {'filament_colour': ['#FFFFFF', '#000000', '#FF0000', '#00FF00', '#808080'],
                  'filament_is_mixed': ['0', '0', '0', '0', '1'],
                  'filament_mixed_components': ['', '', '', '', '1,2'],
                  'filament_mixed_sublayer_ratios': ['', '', '', '', '0.5,0.5'],
                  'filament_mixed_gradient': ['0', '0', '0', '0', '1'],
                  'filament_mixed_gradient_per_part': ['0', '0', '0', '0', '1'],
                  'filament_mixed_gradient_range': ['', '', '', '', '0.8,0.2'],
                  'filament_mixed_gradient_curve': ['', '', '', '', curve]}
        row = '1,2,1,1,50,0,g,w,m0,z2,xa0,xb0,d0,o0,u1,cm3,r1/0.8/0.2,rc' + curve.replace(',', ':') + ',rp1'
        target = {'filament_colour': source['filament_colour'][:4], 'mixed_filament_definitions': row}
        fixture = Path(__file__).resolve().parents[1] / 'web/tests/five-colours.3mf'
        with zipfile.ZipFile(fixture) as archive:
            entries = {name: archive.read(name) for name in archive.namelist()}
        def write(path, cfg):
            with zipfile.ZipFile(path, 'w') as archive:
                for name, data in entries.items():
                    if name != 'Metadata/project_settings.config':
                        archive.writestr(name, data)
                archive.writestr('Metadata/project_settings.config', json.dumps(cfg))
        with tempfile.TemporaryDirectory() as folder:
            a, b = Path(folder) / 'source.3mf', Path(folder) / 'target.3mf'
            write(a, source)
            write(b, target)
            self.assertGreater(checker['verify'](a, b)['triangles'], 0)
            self.assertGreater(checker['verify'](b, a)['triangles'], 0)
            with self.assertRaises(AssertionError):checker['verify'](b,b)
            self.assertGreater(checker['verify'](b,b,allow_same_format=True)['triangles'],0)
            for changed in [row.replace(',rp1', ''), row.replace('0.4:0.35', '0.4:0.5'),
                            row.replace('1,2,1,1,50', '2,1,1,1,50')]:
                with self.subTest(row=changed):
                    cfg = copy.deepcopy(target)
                    cfg['mixed_filament_definitions'] = changed
                    write(b, cfg)
                    with self.assertRaises(AssertionError):
                        checker['verify'](a, b)
                    with self.assertRaises(AssertionError):
                        checker['verify'](b, a)

    def test_material_loss_and_binding_changes_are_detected(self):
        source = Path(__file__).resolve().parents[1] / 'tests/fixtures/native-material-overrides/shared-gradient.3mf'
        with zipfile.ZipFile(source) as archive:
            entries = {name:archive.read(name) for name in archive.namelist()}
        name = 'Metadata/model_settings.config'
        original = entries[name].decode()
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder)/'changed.3mf'
            for changed in [original.replace('value="80%"','value="15%"'),
                            original.replace('material_id="shared &amp; &quot;gradient&quot;"','material_id="unused"'),
                            original.replace('id="unused"','id="different"')]:
                self.assertNotEqual(changed,original)
                with zipfile.ZipFile(output,'w') as archive:
                    for member,data in entries.items():archive.writestr(member,changed.encode() if member==name else data)
                with self.assertRaisesRegex(AssertionError,'material'):
                    checker['verify'](source,output,allow_same_format=True)

    def test_explicit_native_float_tolerance_keeps_the_default_and_rejects_larger_changes(self):
        import xml.etree.ElementTree as E
        source=Path(__file__).resolve().parents[1]/'tests/fixtures/native-material-overrides/shared-gradient.3mf'
        with zipfile.ZipFile(source) as archive:entries={n:archive.read(n) for n in archive.namelist()}
        member='3D/Objects/prusa-volumes.model'
        with tempfile.TemporaryDirectory() as folder:
            output=Path(folder)/'quantized.3mf'
            for amount in [3e-6,3e-5]:
                tree=E.fromstring(entries[member]);vertex=next(tree.iter('{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}vertex'))
                vertex.set('x',str(float(vertex.get('x'))+amount))
                with zipfile.ZipFile(output,'w') as archive:
                    for name,data in entries.items():archive.writestr(name,E.tostring(tree) if name==member else data)
                with self.assertRaisesRegex(AssertionError,'geometry'):checker['verify'](source,output,allow_same_format=True)
                if amount<1e-5:
                    result=checker['verify'](source,output,allow_same_format=True,coordinate_tolerance_mm=1e-5)
                    self.assertGreater(result['maximum_coordinate_error_mm'],1e-6)
                else:
                    with self.assertRaisesRegex(AssertionError,'geometry'):checker['verify'](source,output,allow_same_format=True,coordinate_tolerance_mm=1e-5)


if __name__ == '__main__':
    unittest.main()
