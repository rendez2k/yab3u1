import runpy
from pathlib import Path
import tempfile
import unittest

check = runpy.run_path(str(Path(__file__).with_name('check-height-range-toolpaths.py')))['check']


class HeightBandTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)

    def file(self, name, walls, infill, z=4):
        path = Path(self.directory.name) / name
        path.write_text(f'M83\nG1 Z{z}\n;TYPE:Perimeter\nG1 X1 E{walls}\n'
                        f';TYPE:Internal infill\nG1 X2 E{infill}\n', encoding='utf8')
        return path

    def test_detects_each_override_independently(self):
        result = check(self.file('full', 6, 8), self.file('walls', 2, 8), self.file('density', 6, 2))
        self.assertEqual(result['inner_wall_extrusion_mm'], 6)
        self.assertEqual(result['sparse_infill_extrusion_mm'], 8)

    def test_rejects_lost_wall_override(self):
        with self.assertRaisesRegex(AssertionError, 'wall count'):
            check(self.file('full', 2, 8), self.file('walls', 2, 8), self.file('density', 2, 2))

    def test_rejects_lost_density_override(self):
        with self.assertRaisesRegex(AssertionError, 'infill density'):
            check(self.file('full', 6, 2), self.file('walls', 2, 2), self.file('density', 6, 2))

    def test_ignores_changes_outside_the_height_band(self):
        with self.assertRaisesRegex(AssertionError, 'inside the height band'):
            check(self.file('full', 6, 8, z=10), self.file('walls', 2, 8, z=10), self.file('density', 6, 2, z=10))


if __name__ == '__main__':
    unittest.main()
