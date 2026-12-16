"""Preparation must reject stale output and malformed profile snapshots before writes."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).with_name('prepare-snapmaker-native-gradients.mjs').resolve()


class PreparationGuards(unittest.TestCase):
    def test_existing_output_is_not_reused(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source, output = root / 'source', root / 'output'
            source.mkdir()
            output.mkdir()
            sentinel = output / 'manifest.json'
            sentinel.write_text('preserve this existing manifest')
            result = subprocess.run(['node', str(SCRIPT), str(source), str(output)], capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('fresh output directory', result.stderr)
            self.assertEqual(sentinel.read_text(), 'preserve this existing manifest')
            self.assertEqual(list(output.iterdir()), [sentinel])

    def test_flat_project_config_is_not_accepted_as_a_setup_snapshot(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source, output = root / 'source', root / 'output'
            source.mkdir()
            profile = root / 'profile.json'
            profile.write_text(json.dumps({'layer_height': '0.2', 'printer_model': 'X1C'}))
            result = subprocess.run(['node', str(SCRIPT), str(source), str(output), str(profile)],
                                    capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('BambuProfiles.setup snapshot', result.stderr)
            self.assertFalse(output.exists())


if __name__ == '__main__':
    unittest.main()
