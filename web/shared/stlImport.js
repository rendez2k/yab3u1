// Plain STL files, opened as a one-colour project.
//
// An STL is only a list of triangles: no colours, no units, no plate. It is read as
// millimetres, its repeated corners are joined into one mesh, and it is wrapped as a
// small single-filament project so the rest of the app can treat it like any 3MF.
import { writeZip } from '../zip.js';

export const STL_MAX_TRIANGLES = 3_000_000;
export const STL_COLOUR = '#9AA3AD';
export const isStl = (file) => /\.stl$/i.test(String(file?.name || ''));

export class StlError extends Error {}

/** Triangles as a flat Float32Array of nine numbers each. */
export function readStl(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = data.length >= 84 ? view.getUint32(80, true) : -1;
  // A binary file's length is fixed by its triangle count; some start with "solid" too.
  if (count >= 0 && data.length === 84 + count * 50) {
    if (count > STL_MAX_TRIANGLES) throw new StlError(`this STL has ${count.toLocaleString()} triangles; the most that can be opened is ${STL_MAX_TRIANGLES.toLocaleString()}`);
    const out = new Float32Array(count * 9);
    for (let i = 0, at = 84; i < count; i += 1, at += 50) {
      for (let k = 0; k < 9; k += 1) out[i * 9 + k] = view.getFloat32(at + 12 + k * 4, true);
    }
    return out;
  }
  const text = new TextDecoder().decode(data);
  if (!/^\s*solid\b/i.test(text.slice(0, 256))) throw new StlError('this is not an STL file, or it is cut short');
  const numbers = [];
  const vertex = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g;
  let match;
  while ((match = vertex.exec(text)) !== null) {
    numbers.push(Number(match[1]), Number(match[2]), Number(match[3]));
    if (numbers.length > STL_MAX_TRIANGLES * 9) throw new StlError(`this STL has more than ${STL_MAX_TRIANGLES.toLocaleString()} triangles, which is too many to open`);
  }
  if (numbers.length % 9) throw new StlError('this STL ends in the middle of a triangle');
  return Float32Array.from(numbers);
}

/** Join repeated corners. Returns {points: Float32Array, faces: Uint32Array, dropped}. */
export function weld(triangles) {
  const count = triangles.length / 9;
  if (!count) throw new StlError('this STL has no triangles');
  for (let i = 0; i < triangles.length; i += 1) if (!Number.isFinite(triangles[i])) throw new StlError('this STL has a corner that is not a number');
  const bits = new Uint32Array(triangles.buffer, triangles.byteOffset, triangles.length);
  const ids = new Map(), points = [], faces = new Uint32Array(count * 3);
  let kept = 0;
  for (let i = 0; i < count; i += 1) {
    const corner = [0, 0, 0];
    for (let k = 0; k < 3; k += 1) {
      const at = i * 9 + k * 3;
      // -0 and 0 are the same place.
      const key = `${bits[at] === 0x80000000 ? 0 : bits[at]},${bits[at + 1] === 0x80000000 ? 0 : bits[at + 1]},${bits[at + 2] === 0x80000000 ? 0 : bits[at + 2]}`;
      let id = ids.get(key);
      if (id === undefined) { id = points.length / 3; ids.set(key, id); points.push(triangles[at], triangles[at + 1], triangles[at + 2]); }
      corner[k] = id;
    }
    // A triangle with two corners in one place has no area and only confuses a slicer.
    if (corner[0] === corner[1] || corner[1] === corner[2] || corner[0] === corner[2]) continue;
    faces.set(corner, kept * 3); kept += 1;
  }
  if (!kept) throw new StlError('this STL has no triangles with any area');
  return { points: Float32Array.from(points), faces: faces.subarray(0, kept * 3), dropped: count - kept };
}

const esc = (value) => String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (value) => String(Number(value.toFixed(5)));

/** The bytes of a one-object, one-filament 3MF for these STL bytes. */
export async function stlToProject(bytes, name = 'model') {
  const { points, faces, dropped } = weld(readStl(bytes));
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i += 3) for (let d = 0; d < 3; d += 1) {
    if (points[i + d] < min[d]) min[d] = points[i + d];
    if (points[i + d] > max[d]) max[d] = points[i + d];
  }
  const size = max.map((n, d) => n - min[d]);
  // Built in pieces: one string for a large mesh would be several hundred megabytes of joins.
  const enc = new TextEncoder(), parts = [], CHUNK = 20000;
  const title = esc(name);
  parts.push(enc.encode(`<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${title}</metadata><resources><object id="1" type="model"><mesh><vertices>`));
  for (let start = 0; start < points.length; start += CHUNK * 3) {
    let text = '';
    for (let i = start; i < Math.min(points.length, start + CHUNK * 3); i += 3) text += `<vertex x="${num(points[i])}" y="${num(points[i + 1])}" z="${num(points[i + 2])}"/>`;
    parts.push(enc.encode(text));
  }
  parts.push(enc.encode('</vertices><triangles>'));
  for (let start = 0; start < faces.length; start += CHUNK * 3) {
    let text = '';
    for (let i = start; i < Math.min(faces.length, start + CHUNK * 3); i += 3) text += `<triangle v1="${faces[i]}" v2="${faces[i + 1]}" v3="${faces[i + 2]}"/>`;
    parts.push(enc.encode(text));
  }
  // Centred on a 270 mm bed and resting on the plate; the layout step places it properly.
  const move = [135 - (min[0] + max[0]) / 2, 135 - (min[1] + max[1]) / 2, -min[2]].map(num).join(' ');
  parts.push(enc.encode(`</triangles></mesh></object></resources><build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 ${move}"/></build></model>`));
  let length = 0; for (const part of parts) length += part.length;
  const model = new Uint8Array(length); let at = 0; for (const part of parts) { model.set(part, at); at += part.length; }
  const config = `<config><object id="1"><metadata key="name" value="${title}"/><metadata key="extruder" value="1"/></object><plate><metadata key="plater_id" value="1"/><metadata key="plater_name" value="${title}"/><model_instance><metadata key="object_id" value="1"/><metadata key="instance_id" value="0"/></model_instance></plate></config>`;
  const settings = JSON.stringify({ filament_colour: [STL_COLOUR], filament_type: ['PLA'], layer_height: '0.2', nozzle_diameter: ['0.4'] });
  const files = [['3D/3dmodel.model', model], ['Metadata/model_settings.config', enc.encode(config)], ['Metadata/project_settings.config', enc.encode(settings)],
    ['[Content_Types].xml', enc.encode('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')],
    ['_rels/.rels', enc.encode('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r0" Target="/3D/3dmodel.model" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')]];
  const archive = await writeZip(files.map(([entry, data]) => ({ name: entry, data })));
  return { bytes: archive, triangles: faces.length / 3, points: points.length / 3, dropped, size };
}

/** A File the loaders accept, made from an STL File. Anything else is returned as it is. */
export async function projectFileFor(file) {
  if (!isStl(file)) return file;
  const name = String(file.name).replace(/\.stl$/i, '');
  const made = await stlToProject(new Uint8Array(await file.arrayBuffer()), name);
  const out = new File([made.bytes], `${name}.3mf`, { type: 'model/3mf' });
  out.yab3dDisplayName = name;
  out.yab3dStl = { triangles: made.triangles, dropped: made.dropped, size: made.size };
  return out;
}
