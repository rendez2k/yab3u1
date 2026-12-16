"""Calibrate height-dependent material and subdivision checks against losses."""
from pathlib import Path
import runpy
import tempfile
import unittest
import json
import zipfile

compare=runpy.run_path(str(Path(__file__).with_name('verify-advanced-blends.py')))['slice_compare']
archive_compare=runpy.run_path(str(Path(__file__).with_name('verify-advanced-blends.py')))['archive_compare']
fixture=runpy.run_path(str(Path(__file__).with_name('test-verify-native-blends.py')))['fixture']


def gradient(path,enabled=True,reverse=False):
    lines=['M83','; FEATURE: Outer wall']
    for i in range(30):
        a=(.8-.6*i/29) if enabled else .5
        if reverse:a=1-a
        lines.extend([f'G1 Z{.2*(i+1):.5f}','T0',f'G1 X1 E{a}','T1',f'G1 Y1 E{1-a}'])
    lines.extend(['; FEATURE: Prime tower','G1 Z100','T0','G1 X1 E9999'])
    path.write_text('\n'.join(lines))


def subdivision(path,enabled=True):
    lines=['M83','; TYPE:Inner wall']
    for layer in range(1,31):
        for tool in (range(3) if enabled else [layer%3]):
            z=.2*layer+(.04*(tool-2) if enabled else 0)
            lines.extend([f'T{tool}',f'G1 Z{z:.5f}',f'G1 X1 E{[.25,.35,.4][tool]}'])
    path.write_text('\n'.join(lines))


class AdvancedMixing(unittest.TestCase):
    def test_archive_check_detects_reversed_gradient_and_lost_subdivision(self):
        with tempfile.TemporaryDirectory() as folder:
            a,b=Path(folder)/'a.3mf',Path(folder)/'b.3mf'
            fixture(a)
            with zipfile.ZipFile(a) as z:entries={n:z.read(n) for n in z.namelist()}
            cfg=json.loads(entries['Metadata/project_settings.config'])
            cfg.update(dithering_local_z_mode='1',mixed_filament_definitions='1,2,1,1,50,0,g,w,m0,z2,xa0,xb0,d0,o0,u1,cm3,r1/0.8/0.2')
            def save(path,settings):
                with zipfile.ZipFile(path,'w') as z:
                    for name,data in entries.items():z.writestr(name,json.dumps(settings) if name=='Metadata/project_settings.config' else data)
            save(a,cfg);save(b,cfg)
            self.assertEqual(archive_compare(a,b)['recipes'],1)
            save(b,{**cfg,'mixed_filament_definitions':cfg['mixed_filament_definitions'].replace('r1/0.8/0.2','r1/0.2/0.8')})
            with self.assertRaises(AssertionError):archive_compare(a,b)
            static={**cfg,'mixed_filament_definitions':cfg['mixed_filament_definitions'].split(',r1/')[0]}
            save(a,static);save(b,{**static,'dithering_local_z_mode':'0'})
            with self.assertRaises(AssertionError):archive_compare(a,b)

    def test_gradient_check_ignores_tower_and_detects_missing_or_reversed_gradient(self):
        with tempfile.TemporaryDirectory() as folder:
            a,b=Path(folder)/'a.gcode',Path(folder)/'b.gcode'
            gradient(a);gradient(b,enabled=False)
            result=compare(a,b,'gradient')
            self.assertLess(result['present']['model_z_mm'][1],10)
            gradient(a,enabled=False)
            with self.assertRaises(AssertionError):compare(a,b,'gradient')
            gradient(a,reverse=True)
            with self.assertRaises(AssertionError):compare(a,b,'gradient')

    def test_subdivision_check_detects_a_missing_third_tool_or_a_bad_control(self):
        with tempfile.TemporaryDirectory() as folder:
            a,b=Path(folder)/'a.gcode',Path(folder)/'b.gcode'
            subdivision(a);subdivision(b,enabled=False)
            self.assertEqual(compare(a,b,'subdivision')['present']['layers_with_three_tools'],29)
            a.write_text(a.read_text().replace('E0.4','E0.01'))
            with self.assertRaises(AssertionError):compare(a,b,'subdivision')
            subdivision(a)
            a.write_text(a.read_text().replace('T2','T1'))
            with self.assertRaises(AssertionError):compare(a,b,'subdivision')
            subdivision(a,enabled=False)
            with self.assertRaises(AssertionError):compare(a,b,'subdivision')
            subdivision(a);subdivision(b)
            with self.assertRaises(AssertionError):compare(a,b,'subdivision')


if __name__=='__main__':unittest.main()
