"""Check physical extrusion and continuous part domains in modifier projects."""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import runpy

paths = runpy.run_path(str(Path(__file__).with_name('verify-gradient-curves.py')))['paths']


def verify(directory, only=None):
    root = Path(directory)
    data = json.loads((root/'runs.json').read_text())
    by_name = {Path(row['file']).stem: row for row in data['runs']}
    chosen = only or list(by_name)
    assert set(chosen) <= by_name.keys(), 'missing requested case'
    required = set(chosen) | {'parts-reference', 'parts-object-control'}
    cache = {}
    for name in required:
        row = by_name[name]
        file = root/name/'plate_1.gcode'
        assert row['exit_code'] == 0 and row['gcode_exists'], name + ' failed slicing'
        assert sha256(file.read_bytes()).hexdigest() == row['gcode_sha256'], 'G-code changed after slicing'
        cache[name] = paths(file, expected_tools=None)
    origin = min(end['Y'] for _, end, _, _ in cache['parts-reference'])
    classify = lambda y: '25mm' if y-origin < 31.5 else '37.5mm' if y-origin < 70 else '12.5mm'

    def amounts(moves, band):
        totals = defaultdict(lambda: defaultdict(float))
        for start, end, tool, amount in moves:
            if band[0] < start['Z'] < band[1] and band[0] < end['Z'] < band[1] and classify(start['Y']) == classify(end['Y']):
                totals[classify(end['Y'])][tool] += amount
        assert set(totals) == {'25mm','37.5mm','12.5mm'}, 'missing measured part'
        return dict(totals)

    def shares(name, band=(5.,8.)):
        totals = amounts(cache[name], band)
        return {part: values[0]/sum(values.values()) for part, values in totals.items()}

    reference = shares('parts-reference')
    object_control = shares('parts-object-control')
    assert reference['37.5mm']-reference['25mm'] > .03
    assert reference['25mm']-reference['12.5mm'] > .10
    assert max(object_control.values())-min(object_control.values()) < .015
    results = []
    for name in chosen:
        if name in ['parts-reference','parts-object-control']:
            continue
        actual = shares(name)
        assert max(abs(actual[part]-reference[part]) for part in reference) < .025, name + ' lost its full-part gradient domain'
        results.append({'case':name, 'first_ingredient_share':actual, 'reference':reference})
        if name.endswith('physical-bottom'):
            before = amounts(cache[name], (1.,3.))
            assert all(set(values) == {2} for values in before.values()), name + ' ignored the physical filament override'
            results[-1]['physical_override_tools'] = {part:list(values) for part, values in before.items()}
        if name.endswith('introduced') or name == 'modifier-nested':
            before = amounts(cache[name], (1.,3.))
            assert all(set(values) == {2} for values in before.values()), name + ' changed the physical base assignment'
            assert all(set(values) <= {0,1} for values in amounts(cache[name], (5.,8.)).values()), name + ' failed to introduce the gradient'
            results[-1]['physical_base_retained'] = True
    if not only:
        assert len(by_name) == 12, 'expected the complete modifier corpus'
        for kind in ['modifier','height']:
            totals = {}
            for density in [15,80]:
                name = kind + '-density-' + str(density)
                moves = paths(root/name/'plate_1.gcode', expected_tools=None, features=('sparse infill','internal infill'))
                totals[density] = {part:sum(values.values()) for part, values in amounts(moves,(5.,8.)).items()}
            assert all(totals[80][part] > 2*totals[15][part] for part in reference), kind + ' ignored the infill-density modifier'
            results.append({'modifier_kind':kind, 'sparse_infill_extrusion':totals})
    return {'accepted_cases':len(chosen), 'comparisons':results,
            'gcode_sha256':{name:by_name[name]['gcode_sha256'] for name in required}}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory')
    parser.add_argument('--only', nargs='+')
    args = parser.parse_args()
    print(json.dumps(verify(args.directory,args.only),indent=2))
