"""Regression checks for the independent sliced-extrusion comparator."""
from pathlib import Path
import runpy
import tempfile
import unittest

verifier = runpy.run_path(str(Path(__file__).with_name('verify-slice-features.py')))


class SliceFeatures(unittest.TestCase):
    def test_relative_and_absolute_moves_exclude_stationary_and_custom_extrusion(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'sample.gcode'
            path.write_text('M82\nG92 E0\nG1 X1 E50\n;TYPE:Perimeter\n'
                            'G92 E0\nG1 X2 E2\nG1 E1\nG1 E2\n'
                            'M83\nT1000\nG1 X3 E3\nT1\n; FEATURE: Inner wall\n'
                            'G1 X4 E4\n;TYPE:Wipe tower\nG1 X5 E100\n'
                            '; FEATURE: Prime tower\nG1 X6 E200\n')
            self.assertEqual(verifier['summarize'](path), {'Inner wall|T1': 4.0, 'Perimeter|T0': 5.0})

    def test_lost_feature_or_changed_extrusion_is_detected(self):
        with tempfile.TemporaryDirectory() as directory:
            a, b = [Path(directory) / name for name in ['a.gcode','b.gcode']]
            a.write_text('M83\n;TYPE:Perimeter\nG1 X1 E10\n')
            for changed in ['M83\n;TYPE:Perimeter\nG1 X1 E11\n',
                            'M83\n;TYPE:Solid infill\nG1 X1 E10\n']:
                b.write_text(changed)
                with self.assertRaises(AssertionError):verifier['compare'](a, b)


if __name__ == '__main__':
    unittest.main()
