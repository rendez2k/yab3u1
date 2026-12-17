"""Measure independent painted/fuzzy domains, physical paint and fuzzy toolpaths."""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import runpy

paths = runpy.run_path(str(Path(__file__).with_name('verify-gradient-curves.py')))['paths']


def measure(moves, *, zone=None, band=(5.,8.)):
    origin = min(end['Y'] for _,end,_,_ in moves)
    xmin = min(end['X'] for _,end,_,_ in moves)
    xmax = max(end['X'] for _,end,_,_ in moves)
    classify = lambda y: '25mm' if y-origin < 31.5 else '37.5mm' if y-origin < 70 else '12.5mm'
    totals = defaultdict(lambda:defaultdict(float))
    samples = defaultdict(list)
    for start,end,tool,amount in moves:
        if not (band[0] < start['Z'] < band[1] and band[0] < end['Z'] < band[1]):
            continue
        if classify(start['Y']) != classify(end['Y']):
            continue
        if zone == 'right' and min(start['X'],end['X']) < xmax-.4:
            continue
        if zone == 'left' and max(start['X'],end['X']) > xmin+.4:
            continue
        key = classify(end['Y'])
        totals[key][tool] += amount
        samples[key].append((end['X'],end['Y']))
    assert set(totals) == {'25mm','37.5mm','12.5mm'}, 'missing measured part'
    return {'shares':{part:values[0]/sum(values.values()) for part,values in totals.items()},
            'tools':{part:sorted(tool for tool,value in values.items() if value > 0) for part,values in totals.items()},
            'samples':dict(samples), 'x_bounds':[xmin,xmax]}


def verify(directory, only=None):
    root = Path(directory)
    manifest = json.loads((root/'runs.json').read_text())
    runs = {Path(row['file']).stem:row for row in manifest['runs']}
    chosen = only or list(runs)
    required = set(chosen) | {'parts-reference','parts-object-control'}
    cache = {}
    for name in required:
        row = runs[name]
        file = root/name/'plate_1.gcode'
        assert row['exit_code'] == 0 and row['gcode_exists'], name+' failed slicing'
        assert sha256(file.read_bytes()).hexdigest() == row['gcode_sha256'], 'G-code changed after slicing'
        cache[name] = paths(file,expected_tools=None)
    reference = measure(cache['parts-reference'])
    control = measure(cache['parts-object-control'])
    shares = reference['shares']
    assert shares['37.5mm']-shares['25mm'] > .03
    assert shares['25mm']-shares['12.5mm'] > .10
    assert max(control['shares'].values())-min(control['shares'].values()) < .015
    results = []
    for name in chosen:
        actual = measure(cache[name],zone='right' if name == 'painted-zones-part' else None)
        if name.endswith('object-control'):
            assert max(actual['shares'].values())-min(actual['shares'].values()) < .02, name+' changed object-domain control'
        elif name != 'parts-reference':
            assert max(abs(actual['shares'][part]-shares[part]) for part in shares) < .04, name+' lost its independent part domain'
        result = {'case':name,'first_ingredient_share':actual['shares'],'physical_tools':actual['tools']}
        if name == 'painted-zones-part':
            physical = measure(cache[name],zone='left')
            assert all(tools == [2] for tools in physical['tools'].values()), 'physical paint was overwritten'
            assert all(tools == [0,1] for tools in actual['tools'].values()), 'painted gradient zone was lost'
            result['opposite_physical_zone_tools'] = physical['tools']
        if name.startswith('fuzzy-') or name == 'painted-fuzzy-part':
            # Compare texture against smooth outer walls, not G-code bytes or
            # the random displacement sequence. Every part must have many
            # extra points and outward displacement beyond ordinary walls.
            texture = {}
            for part,points in actual['samples'].items():
                ordinary = reference['samples'][part]
                low,high = min(x for x,y in ordinary),max(x for x,y in ordinary)
                outside = sum(x < low-.03 or x > high+.03 for x,y in points)
                assert len(points) > 2*len(ordinary), name+' lost fuzzy subdivisions on '+part
                assert outside > 20, name+' lost fuzzy surface displacement on '+part
                texture[part] = {'vertices':len(points),'smooth_vertices':len(ordinary),'outward_displaced_vertices':outside}
            result['texture'] = texture
        results.append(result)
    if only is None:
        assert len(chosen) == 11, 'expected the complete painted/fuzzy corpus'
    return {'accepted_cases':len(chosen),'comparisons':results,
            'gcode_sha256':{name:runs[name]['gcode_sha256'] for name in required}}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    parser.add_argument('--only',nargs='+')
    args = parser.parse_args()
    print(json.dumps(verify(args.directory,args.only),indent=2))
