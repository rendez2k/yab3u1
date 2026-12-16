"""Compare positive model extrusion by tool and feature in two text G-code files.

python tools/verify-slice-features.py original.gcode converted.gcode
This checks sliced behavior, not byte equality or print time. Custom start code,
wipe towers, skirts and brims are excluded. Use identical printer/process presets.
"""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import re


def summarize(path):
    totals = defaultdict(float)
    feature, tool, relative, previous = 'Custom', 0, False, 0.0
    for line in Path(path).read_text(encoding='utf-8').splitlines():
        marker = re.match(r';(?:TYPE:|\s*FEATURE:)\s*(.*)', line)
        if marker:
            feature = marker[1].strip()
        command = line.split(';', 1)[0].strip()
        if command == 'M83':
            relative = True
        elif command == 'M82':
            relative = False
        match = re.match(r'T(\d+)\b', command)
        if match and int(match[1]) < 255:
            tool = int(match[1])
        extrusion = re.search(r'\bE(-?[\d.]+)', command)
        if command.startswith('G92') and extrusion:
            previous = float(extrusion[1])
            continue
        if not re.match(r'G[0123]\b', command) or not extrusion:
            continue
        value = float(extrusion[1])
        delta = value if relative else value - previous
        previous = value
        if delta > 0 and re.search(r'\b[XY]-?[\d.]', command) and feature.lower() not in {'custom', 'wipe tower', 'prime tower', 'skirt/brim', 'skirt', 'brim'}:
            totals[f'{feature}|T{tool}'] += delta
    if not totals:
        raise ValueError('No model extrusion features found')
    return dict(sorted(totals.items()))


def compare(reference, converted, tolerance=0.25):
    before, after = summarize(reference), summarize(converted)
    assert before.keys() == after.keys(), 'The set of tool/feature combinations changed'
    differences = {key: after[key] - before[key] for key in before}
    largest = max(map(abs, differences.values()))
    assert largest <= tolerance, f'Model extrusion changed by up to {largest} mm: {differences}'
    return {'reference_sha256': sha256(Path(reference).read_bytes()).hexdigest(),
            'converted_sha256': sha256(Path(converted).read_bytes()).hexdigest(),
            'tolerance_mm': tolerance, 'maximum_extrusion_difference_mm': largest,
            'reference': before, 'converted': after}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('reference')
    parser.add_argument('converted')
    parser.add_argument('--tolerance', type=float, default=0.25)
    args = parser.parse_args()
    print(json.dumps(compare(args.reference, args.converted, args.tolerance), indent=2))
