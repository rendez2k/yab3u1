import runpy
from pathlib import Path
import tempfile
import unittest

HERE = Path(__file__).parent
paths = runpy.run_path(str(HERE/'verify-gradient-curves.py'))['paths']
prepare = runpy.run_path(str(HERE/'prepare-gradient-modifier-cases.py'))['prepare']
GCODE = '''M83
;TYPE:Outer wall
T0
G1 X1 Y1 Z1 E1
T1
G1 X2 Y1 E2
T2
G1 X3 Y1 E3
;TYPE:Sparse infill
G1 X4 Y1 E4
G1 E5
G1 X5 Y1 E-1
'''


class ModifierTools(unittest.TestCase):
    def test_existing_curve_checks_still_reject_an_extra_physical_tool(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory)/'case.gcode'
            file.write_text(GCODE)
            with self.assertRaisesRegex(AssertionError, 'extra tools'):
                paths(file)

    def test_modifier_measurements_keep_physical_overrides_and_exclude_stationary_extrusion(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory)/'case.gcode'
            file.write_text(GCODE)
            self.assertEqual([move[2:] for move in paths(file, expected_tools=None)], [(0,1.),(1,2.),(2,3.)])
            infill = paths(file, expected_tools=(2,), features=('sparse infill',))
            self.assertEqual(len(infill),1)
            self.assertEqual(infill[0][3],4.)

    def test_preparation_refuses_existing_output_before_reading_or_writing_sources(self):
        with tempfile.TemporaryDirectory() as directory:
            marker = Path(directory)/'keep.txt'
            marker.write_text('unchanged')
            with self.assertRaisesRegex(AssertionError, 'fresh output'):
                prepare(Path(directory)/'missing-source.3mf',Path(directory))
            self.assertEqual(marker.read_text(),'unchanged')


if __name__ == '__main__':
    unittest.main()
