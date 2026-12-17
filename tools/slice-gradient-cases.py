"""Slice prepared gradient cases serially in isolated output directories."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import time


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('cases',type=Path);p.add_argument('output',type=Path)
    for target in ['bambu','orca','snapmaker']:p.add_argument('--'+target,type=Path,required=True)
    p.add_argument('--timeout',type=float,default=120)
    p.add_argument('--expect-error',help='Require each case to reject with this message and no G-code')
    p.add_argument('--only',nargs='+',help='Run selected manifest filenames in a fresh output directory')
    args=p.parse_args();cases=args.cases.resolve();out=args.output.resolve()
    assert not out.exists(),'use a fresh output directory to exclude stale G-code'
    out.mkdir(parents=True)
    records=json.loads((cases/'manifest.json').read_text())['records'];results=[]
    if args.only:
        assert set(args.only)<=set(r['file'] for r in records if 'target' in r),'unknown slice case'
        records=[r for r in records if r['file'] in args.only]
    engines={target:{'path':str(getattr(args,target).resolve()),
                     'sha256':sha256(getattr(args,target).read_bytes()).hexdigest(),
                     'dll_sha256':{p.name:sha256(p.read_bytes()).hexdigest()
                                   for p in sorted(getattr(args,target).resolve().parent.glob('*.dll'))}}
             for target in ['bambu','orca','snapmaker']}
    for record in records:
        if 'target' not in record:continue
        source=cases/record['file'];assert sha256(source.read_bytes()).hexdigest()==record['sha256'],'case changed since preparation'
        folder=out/source.stem;folder.mkdir();start=time.monotonic()
        command=[engines[record['target']]['path'],'--slice','1','--outputdir',str(folder),str(source)]
        with (folder/'cli.log').open('wb') as log:
            try:code=subprocess.run(command,cwd=folder,stdout=log,stderr=subprocess.STDOUT,timeout=args.timeout).returncode
            except subprocess.TimeoutExpired:code='timeout'
        gcode=folder/'plate_1.gcode'
        row={**record,'exit_code':code,'seconds':round(time.monotonic()-start,2),'gcode_exists':gcode.exists(),
             'gcode_sha256':sha256(gcode.read_bytes()).hexdigest() if gcode.exists() else None}
        results.append(row);(out/'runs.json').write_text(json.dumps({'engines':engines,'runs':results},indent=2)+'\n')
        print(record['file'],code,'G-code' if gcode.exists() else 'no G-code',flush=True)
    if args.expect_error:
        assert results and all(r['exit_code'] not in [0,'timeout'] and not r['gcode_exists'] for r in results), 'expected rejection without G-code'
        for record in results:
            log=(out/Path(record['file']).stem/'cli.log').read_text(encoding='utf8',errors='replace')
            assert args.expect_error in log, 'expected rejection message was not observed'
    else:
        assert results and all(r['exit_code']==0 and r['gcode_exists'] for r in results),'one or more slices failed; inspect runs.json and CLI logs'


if __name__=='__main__':main()
