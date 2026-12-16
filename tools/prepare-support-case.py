"""Prepare an automatic-support check from a saved single-object Prusa project.

The printable mesh stays unchanged. Clear support painting, disable the enforcer
as an empty modifier, and optionally move or disable the blocker. Source files
are never overwritten. This prepares a controlled test, not a printer-ready job.
"""
import argparse
import math
from pathlib import Path
import re
import xml.etree.ElementTree as ET
import zipfile

CORE = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02'
MODEL = '3D/3dmodel.model'
CONFIG = 'Metadata/Slic3r_PE_model.config'
PRINT = 'Metadata/Slic3r_PE.config'
ET.register_namespace('', CORE)
ET.register_namespace('slic3rpe', 'http://schemas.slic3r.org/3mf/2017/06')


def prepare(source, destination, offset_y=0, disable_blocker=False):
    source, destination = Path(source), Path(destination)
    if source.resolve() == destination.resolve():
        raise ValueError('The output must differ from the source')
    if not math.isfinite(offset_y):
        raise ValueError('The blocker offset must be finite')
    with zipfile.ZipFile(source) as archive:
        model, config = ET.fromstring(archive.read(MODEL)), ET.fromstring(archive.read(CONFIG))
        objects = model.findall(f'{{{CORE}}}resources/{{{CORE}}}object')
        if len(objects) != 1 or len(config.findall('object')) != 1:
            raise ValueError('This check requires one inline Prusa mesh object')
        mesh = objects[0].find(f'{{{CORE}}}mesh')
        if mesh is None:
            raise ValueError('This check requires an inline mesh')
        vertices, triangles = list(mesh.find(f'{{{CORE}}}vertices')), list(mesh.find(f'{{{CORE}}}triangles'))
        volumes = config.findall('.//volume')
        by_role = {}
        for volume in volumes:
            role = volume.find('metadata[@key="volume_type"]')
            by_role.setdefault(role.get('value') if role is not None else 'ModelPart', []).append(volume)
        if any(len(by_role.get(role, [])) != 1 for role in ['SupportBlocker', 'SupportEnforcer']):
            raise ValueError('This check requires one blocker and one enforcer')
        blocker, enforcer = by_role['SupportBlocker'][0], by_role['SupportEnforcer'][0]

        def indices(volume):
            return {int(face.get(key))
                    for face in triangles[int(volume.get('firstid')):int(volume.get('lastid'))+1]
                    for key in ['v1', 'v2', 'v3']}

        moved = indices(blocker)
        if any(moved & indices(volume) for volume in volumes if volume is not blocker):
            raise ValueError('The blocker shares vertices with another volume')
        for index in moved:
            vertices[index].set('y', str(float(vertices[index].get('y')) + offset_y))
        matrix = blocker.find('metadata[@key="matrix"]')
        if matrix is not None:
            values = matrix.get('value').split()
            if len(values) != 16:
                raise ValueError('Expected a 16-value Prusa source matrix')
            values[7] = str(float(values[7]) + offset_y)
            matrix.set('value', ' '.join(values))
        enforcer.find('metadata[@key="volume_type"]').set('value', 'ParameterModifier')
        if disable_blocker:
            blocker.find('metadata[@key="volume_type"]').set('value', 'ParameterModifier')
        for face in triangles:
            for key in list(face.attrib):
                if key.split('}')[-1] in ['custom_supports', 'paint_supports']:
                    del face.attrib[key]
        settings = archive.read(PRINT).decode('utf-8')
        for key in ['support_material', 'support_material_auto']:
            pattern = rf'^;?[ \t]*{key}[ \t]*=[^\r\n]*\r?$'
            settings, count = re.subn(pattern, f'; {key} = 1', settings, flags=re.M)
            if not count:
                settings += f'\n; {key} = 1\n'
        changed = {MODEL: ET.tostring(model, encoding='utf-8', xml_declaration=True),
                   CONFIG: ET.tostring(config, encoding='utf-8'), PRINT: settings.encode('utf-8')}
        with zipfile.ZipFile(destination, 'w', zipfile.ZIP_DEFLATED) as output:
            for name in archive.namelist():
                output.writestr(name, changed[name] if name in changed else archive.read(name))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source')
    parser.add_argument('destination')
    parser.add_argument('--blocker-offset-y', type=float, default=0)
    parser.add_argument('--disable-blocker', action='store_true')
    args = parser.parse_args()
    prepare(args.source, args.destination, args.blocker_offset_y, args.disable_blocker)
