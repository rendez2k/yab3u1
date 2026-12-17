from pathlib import Path
import json
import runpy
import tempfile
import unittest
import zipfile
import xml.etree.ElementTree as E

HERE = Path(__file__).parent
prepare = runpy.run_path(str(HERE/'prepare-painted-gradient-cases.py'))['prepare']
measure = runpy.run_path(str(HERE/'verify-painted-gradients.py'))['measure']


class PaintedGradientTools(unittest.TestCase):
    def test_preparation_keeps_geometry_and_source_bytes(self):
        source = HERE.parent/'tests/fixtures/native-gradient-modifiers/source.3mf'
        before = source.read_bytes()
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)/'cases'
            prepare(source,output)
            manifest = json.loads((output/'manifest.json').read_text())
            self.assertEqual(len(manifest['records']),11)
            with zipfile.ZipFile(source) as a:
                original = E.fromstring(a.read('3D/Objects/prusa-volumes.model'))
            geometry = lambda model:[(n.tag,tuple(sorted((k,v) for k,v in n.attrib.items() if k in ['x','y','z','v1','v2','v3'])))
                                    for n in model.iter() if n.tag.endswith(('}vertex','}triangle'))]
            for row in manifest['records']:
                with self.subTest(file=row['file']), zipfile.ZipFile(output/row['file']) as archive:
                    model = E.fromstring(archive.read('3D/Objects/prusa-volumes.model'))
                    self.assertEqual(geometry(original),geometry(model))
                    settings = json.loads(archive.read('Metadata/project_settings.config'))
                    overrides = set(settings['different_settings_to_system'][0].split(';'))
                    self.assertTrue({'fuzzy_skin', 'fuzzy_skin_thickness', 'fuzzy_skin_point_distance'} <= overrides)
                    if row['fuzzy_paint']:
                        self.assertTrue(any(n.get('paint_fuzzy_skin') == '4' for n in model.iter()))
            self.assertEqual(source.read_bytes(),before)

    def test_preparation_refuses_reused_output_before_reading_source(self):
        with tempfile.TemporaryDirectory() as directory:
            marker = Path(directory)/'keep.txt'
            marker.write_text('unchanged')
            with self.assertRaisesRegex(AssertionError,'fresh output'):
                prepare(Path(directory)/'missing.3mf',Path(directory))
            self.assertEqual(marker.read_text(),'unchanged')

    def test_part_measurement_retains_physical_zones_under_global_xy_translation(self):
        for dx,dy in [(0,0),(12,31),(-37.25,-12.5)]:
            moves = []
            for y in [0,38.5,77]:
                point = lambda x,yy:dict(X=x+dx,Y=yy+dy,Z=6.)
                moves.extend([(point(0,y),point(0,y+1),2,1.),
                              (point(25,y),point(25,y+1),0,.4),
                              (point(25,y+1),point(25,y+2),1,.6)])
            left,right = measure(moves,zone='left'),measure(moves,zone='right')
            self.assertTrue(all(tools == [2] for tools in left['tools'].values()))
            self.assertTrue(all(tools == [0,1] for tools in right['tools'].values()))
            self.assertTrue(all(abs(share-.4)<1e-12 for share in right['shares'].values()))


if __name__ == '__main__':
    unittest.main()
