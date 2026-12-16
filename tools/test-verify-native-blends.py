"""Calibrate the independent recipe checker against deliberate losses."""
import json
from pathlib import Path
import runpy
import tempfile
import unittest
import zipfile

verify = runpy.run_path(str(Path(__file__).with_name('verify-native-blends.py')))['verify']


def fixture(path, percent=50, assigned=3, unbound=False):
    cfg = {'filament_colour':['#FFFFFF','#000000'],
           'mixed_filament_definitions':f'1,2,0,1,50,0,g,w,m2,z0,xa0,xb0,d1,o0,u1;1,2,1,1,{percent},0,g,w,m2,z0,xa0,xb0,d0,o0,u2'}
    model = '<model xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources><build><item objectid="1"/></build></model>'
    config = f'<config><object id="1"><metadata key="extruder" value="{assigned}"/>' + ('<slic3rpe:shape/>' if unbound else '') + '</object></config>'
    with zipfile.ZipFile(path,'w') as archive:
        archive.writestr('3D/3dmodel.model',model)
        archive.writestr('Metadata/model_settings.config',config)
        archive.writestr('Metadata/project_settings.config',json.dumps(cfg))


class IndependentBlends(unittest.TestCase):
    def test_known_unbound_native_metadata_is_inspected_without_changing_source(self):
        with tempfile.TemporaryDirectory() as folder:
            a,b=Path(folder)/'a.3mf',Path(folder)/'b.3mf'
            fixture(a,unbound=True);fixture(b)
            original=a.read_bytes()
            self.assertEqual(verify(a,b)['recipes'],1)
            self.assertEqual(a.read_bytes(),original)

    def test_wrong_ratios_and_flattened_virtual_assignments_are_detected(self):
        with tempfile.TemporaryDirectory() as folder:
            a,b=Path(folder)/'a.3mf',Path(folder)/'b.3mf'
            fixture(a)
            fixture(b,percent=25)
            with self.assertRaises(AssertionError):verify(a,b)
            fixture(b,assigned=1)
            with self.assertRaises(AssertionError):verify(a,b)


if __name__ == '__main__':unittest.main()
