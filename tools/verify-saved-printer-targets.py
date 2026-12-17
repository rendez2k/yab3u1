"""Independently check and slice production-worker and browser group downloads.

python -B tools/verify-saved-printer-targets.py worker-output browser-output bambu.exe snapmaker.exe
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import runpy
import subprocess
import time
import zipfile

HERE = Path(__file__).parent
geometry = runpy.run_path(str(HERE / 'verify-volume-colours.py'))['compare']
gradients = runpy.run_path(str(HERE / 'verify-native-gradient-archives.py'))['verify']
features = runpy.run_path(str(HERE / 'verify-slice-features.py'))['summarize']
digest = lambda file: sha256(Path(file).read_bytes()).hexdigest()


def run(worker_output, browser_output, bambu, snapmaker):
    root, browser = Path(worker_output).resolve(), Path(browser_output).resolve()
    receipt = json.loads((root / 'verification.json').read_text(encoding='utf8'))
    jobs, checks = [], []
    engines = {'bambu': Path(bambu).resolve(), 'snapmaker': Path(snapmaker).resolve()}
    sliced = root / 'slices'
    sliced.mkdir()
    for case_index, case in enumerate(receipt['cases']):
        source = Path(case['source']).resolve()
        assert digest(source) == case['source_sha256'], 'source changed'
        for row in case['exports']:
            if 'skipped' in row:
                continue
            output = root / case['folder'] / row['file']
            assert digest(output) == row['sha256'], 'worker output changed'
            check = geometry(source, output, allow_xy_translation=True) if case_index == 0 else gradients(source, output)
            checks.append({'boundary':'production worker','file':row['file'],**check})
            jobs.append({'file':output, 'name':f'worker-{case_index}-{row["id"]}', 'target':row['target'],
                         'expected_tools':1 if case_index == 0 else 4})
    extracted = root / 'browser-exports'
    extracted.mkdir()
    cube = Path(receipt['cases'][0]['source']).resolve()
    thumbnails = []
    from PIL import Image
    import io
    for archive_index, archive in enumerate(sorted(browser.glob('*.zip'))):
        with zipfile.ZipFile(archive) as bundle:
            assert 'export-report.txt' in bundle.namelist()
            for index, name in enumerate(n for n in bundle.namelist() if n.endswith('.3mf')):
                assert Path(name).name == name, 'nested or unsafe output name'
                output = extracted / f'{archive_index}-{index}.3mf'
                output.write_bytes(bundle.read(name))
                check = geometry(cube, output, allow_xy_translation=True)
                checks.append({'boundary':'browser download','file':name,'sha256':digest(output),**check})
                with zipfile.ZipFile(output) as native:
                    cfg = json.loads(native.read('Metadata/project_settings.config'))
                    pngs = [n for n in native.namelist() if n.endswith('.png') and n.startswith('Metadata/plate_')]
                    assert pngs, 'browser export omitted its rendered thumbnail'
                    for png in pngs:
                        with Image.open(io.BytesIO(native.read(png))) as image:
                            image.load()
                            assert len(set(image.convert('RGBA').get_flattened_data())) > 1, 'blank thumbnail'
                            thumbnails.append({'file':name,'member':png,'size':[image.width,image.height]})
                target = 'bambu' if str(cfg['printer_settings_id']).startswith('Bambu') else 'snapmaker'
                jobs.append({'file':output,'name':f'browser-{archive_index}-{index}','target':target,'expected_tools':1})
    assert len(jobs) == 12, 'expected six worker exports and six browser exports'

    def slice_one(job):
        folder = sliced / job['name']
        folder.mkdir()
        engine = engines[job['target']]
        started = time.monotonic()
        with (folder / 'cli.log').open('wb') as log:
            result = subprocess.run([str(engine),'--slice','1','--outputdir',str(folder),str(job['file'])],
                                    cwd=folder,stdout=log,stderr=subprocess.STDOUT,timeout=240)
        gcode = folder / 'plate_1.gcode'
        record = {'file':job['name'],'target':job['target'],'exit_code':result.returncode,
                  'seconds':round(time.monotonic()-started,2),'engine_sha256':digest(engine),
                  'project_sha256':digest(job['file']),'gcode_sha256':digest(gcode) if gcode.exists() else None}
        if result.returncode == 0 and gcode.exists():
            amounts = features(gcode)
            tools = {key.split('|T')[-1] for key in amounts}
            assert len(tools) == job['expected_tools'], 'model tool count changed'
            record.update(model_tools=sorted(tools),feature_extrusion_mm=amounts,
                          header=gcode.read_text(encoding='utf8').splitlines()[:2])
        return record

    with ThreadPoolExecutor(max_workers=2) as pool:
        runs = list(pool.map(slice_one, jobs))
    result = {'archives':checks,'browser_thumbnails':thumbnails,'slices':runs}
    (root / 'independent-checks.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf8')
    assert all(row['exit_code']==0 and row['gcode_sha256'] for row in runs), 'one or more slices failed; inspect logs'
    print(f'{len(checks)} archive checks, {len(thumbnails)} nonblank browser thumbnails and {len(runs)} native slices PASS')
    return result


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ('worker_output','browser_output','bambu','snapmaker'):
        parser.add_argument(name)
    args=parser.parse_args()
    run(args.worker_output,args.browser_output,args.bambu,args.snapmaker)
