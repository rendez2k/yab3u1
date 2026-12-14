// Stray specks of colour (experimental).
//
// Painted models often carry tiny patches of a colour that nobody meant: a few faces
// left behind by a fill, narrower than the nozzle can draw. Each one still costs a
// filament change on every layer it touches. This finds patches of one colour that are
// narrower than a printed line and wholly surrounded by a single other colour, and
// paints them to match their surroundings.
//
// It works on a finished export and only changes paint. Only faces painted whole are
// considered: a face whose paint is subdivided is left alone and stops a patch from
// being judged, so nothing next to fine detail is touched.
import * as paint from './paint.js';

export const SPECK_PATH = 'Metadata/YAB3D_speck_cleanup.json';
// Widest speck removed, in millimetres. About one printed line of a 0.4 mm nozzle.
export const SPECK_WIDTH = { min: 0.2, max: 2, standard: 0.5 };
const SETTINGS = 'Metadata/model_settings.config';
const enc = new TextEncoder(), dec = new TextDecoder();
const PAINT = /\s((?:slic3rpe:)?(?:mmu_segmentation|paint_color))="([0-9A-Fa-f]*)"/;

/**
 * Which faces to repaint. `faces` are {points, state}; state is the filament a face prints
 * in, or null when its paint is subdivided. Returns a Map of face index to new state.
 */
export function findSpecks(faces, maxWidth = SPECK_WIDTH.standard) {
  return surveyPatches(faces, maxWidth).changes;
}

/**
 * Every patch of one colour, and which of them are specks. Returns the repaint map
 * `changes` and `patches`: {state, area, width, members, speck, into}.
 */
export function surveyPatches(faces, maxWidth = SPECK_WIDTH.standard) {
  const ids = new Map(), key = p => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)},${Math.round(p[2] * 1e4)}`;
  const id = p => { const k = key(p); if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  const corners = faces.map(f => f.points.map(id));
  const parent = faces.map((_, i) => i), find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  // Every edge with the faces on it, whatever their colour.
  const edges = new Map();
  faces.forEach((face, i) => {
    for (let k = 0; k < 3; k += 1) {
      const a = corners[i][k], b = corners[i][(k + 1) % 3];
      if (a === b) continue;
      const name = a < b ? `${a}|${b}` : `${b}|${a}`;
      let edge = edges.get(name);
      if (!edge) edges.set(name, edge = { faces: [], length: Math.hypot(...face.points[k].map((v, d) => v - face.points[(k + 1) % 3][d])) });
      edge.faces.push(i);
    }
  });
  for (const edge of edges.values()) for (let x = 0; x < edge.faces.length; x += 1) for (let y = x + 1; y < edge.faces.length; y += 1) {
    const p = edge.faces[x], q = edge.faces[y];
    if (faces[p].state !== null && faces[p].state === faces[q].state) parent[find(p)] = find(q);
  }
  const patches = new Map();
  const patch = i => { const root = find(i); if (!patches.has(root)) patches.set(root, { area: 0, outline: 0, around: new Set(), open: false, members: [] }); return patches.get(root); };
  faces.forEach((face, i) => {
    if (face.state === null) return;
    const [p, q, r] = face.points, u = q.map((v, d) => v - p[d]), w = r.map((v, d) => v - p[d]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], here = patch(i);
    here.area += Math.hypot(...n) / 2; here.members.push(i);
  });
  for (const edge of edges.values()) {
    const roots = new Set(edge.faces.map(i => faces[i].state === null ? null : find(i)));
    for (const i of edge.faces) {
      if (faces[i].state === null) continue;
      const here = patch(i), others = edge.faces.filter(j => j !== i && (faces[j].state === null || find(j) !== find(i)));
      const lone = edge.faces.length === 1;
      if (!others.length && !lone) continue;           // an edge inside the patch
      here.outline += edge.length;
      // An open mesh edge or a neighbour with fine paint: the surroundings are not known.
      if (lone || others.some(j => faces[j].state === null)) here.open = true;
      for (const j of others) if (faces[j].state !== null) here.around.add(faces[j].state);
    }
    void roots;
  }
  const changes = new Map(), list = [];
  for (const here of patches.values()) {
    // Four times the area over the outline is a disc's diameter, and twice a long band's width.
    const width = here.outline > 0 ? 4 * here.area / here.outline : Infinity;
    const speck = !here.open && here.around.size === 1 && here.outline > 0 && width < maxWidth;
    const into = speck ? [...here.around][0] : null;
    if (speck) for (const i of here.members) changes.set(i, into);
    list.push({ state: faces[here.members[0]].state, area: here.area, width, members: here.members, speck, into });
  }
  return { changes, patches: list };
}

export function speckProblem({ width }) {
  return Number.isFinite(width) && width >= SPECK_WIDTH.min && width <= SPECK_WIDTH.max ? '' : `Choose a speck width from ${SPECK_WIDTH.min} to ${SPECK_WIDTH.max} mm.`;
}

function partFilaments(entries) {
  const own = new Map(), text = dec.decode(entries.get(SETTINGS));
  const filament = body => /<metadata(?: type="[^"]*")? key="extruder" value="(\d+)"/.exec(body)?.[1];
  for (const object of text.matchAll(/<object\b[^>]*>([\s\S]*?)<\/object>/g)) {
    // A part without its own filament prints in its object's.
    const inherited = filament(object[1].replace(/<part\b[\s\S]*?<\/part>/g, ''));
    for (const m of object[1].matchAll(/<part\b([^>]*)>([\s\S]*?)<\/part>/g)) {
      const id = /\bid="([^"]+)"/.exec(m[1])?.[1], subtype = /\bsubtype="([^"]+)"/.exec(m[1])?.[1] || 'normal_part';
      const extruder = filament(m[2]) || inherited;
      if (id && subtype === 'normal_part' && extruder) own.set(id, Number(extruder));
    }
  }
  return own;
}

/** One mesh object's faces: {points, state, mixed}. `mixed` lists the filaments of a face with fine paint. */
function readFaces(body, base) {
  const vertices = [];
  for (const v of body.matchAll(/<vertex\b([^>]*)\/>/g)) {
    const x = /\bx="([^"]+)"/.exec(v[1]), y = /\by="([^"]+)"/.exec(v[1]), z = /\bz="([^"]+)"/.exec(v[1]);
    vertices.push([Number(x?.[1]), Number(y?.[1]), Number(z?.[1])]);
  }
  const faces = [], V1 = /\bv1="(\d+)"/, V2 = /\bv2="(\d+)"/, V3 = /\bv3="(\d+)"/;
  for (const m of body.matchAll(/<triangle\b([^>]*?)\/>/g)) {
    const points = [V1, V2, V3].map(key => vertices[Number(key.exec(m[1])?.[1])]);
    const found = PAINT.exec(m[1]);
    let state = base, mixed = null;
    if (found && found[2]) {
      const node = paint.decode(found[2]);
      if (node.kind === 'leaf') state = node.state === 0 ? base : node.state;
      else { state = null; mixed = [...new Set(paint.walkStates(node).map(leaf => leaf || base))]; }
    }
    // A face with a missing corner cannot be placed: treat it as unknown ground.
    faces.push(points.some(p => !p || !p.every(Number.isFinite)) ? { points: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], state: null, mixed: null } : { points, state, mixed });
  }
  return faces;
}

const numbers = text => String(text || '').trim().split(/\s+/).map(Number);
/** A 3MF transform as a function on a point. */
function mover(text) {
  const m = numbers(text);
  if (m.length !== 12 || m.some(n => !Number.isFinite(n))) return p => p;
  return p => [p[0] * m[0] + p[1] * m[3] + p[2] * m[6] + m[9], p[0] * m[1] + p[1] * m[4] + p[2] * m[7] + m[10], p[0] * m[2] + p[1] * m[5] + p[2] * m[8] + m[11]];
}
/** Where each mesh object sits on the plate: `member|id` to a function on a point. */
function placements(entries) {
  const root = entries.get('3D/3dmodel.model'), out = new Map();
  if (!root) return out;
  const text = dec.decode(root), items = new Map();
  for (const m of text.matchAll(/<item\b([^>]*)\/>/g)) {
    const id = /\bobjectid="([^"]+)"/.exec(m[1])?.[1];
    if (id && !items.has(id)) items.set(id, mover(/\btransform="([^"]+)"/.exec(m[1])?.[1]));
  }
  for (const m of text.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
    const parent = /\bid="([^"]+)"/.exec(m[1])?.[1], place = items.get(parent) || (p => p);
    if (m[2].includes('<triangle')) out.set(`3D/3dmodel.model|${parent}`, place);
    for (const c of m[2].matchAll(/<component\b([^>]*)\/>/g)) {
      const path = (/\bp:path="([^"]+)"/.exec(c[1])?.[1] || '/3D/3dmodel.model').replace(/^\//, '');
      const id = /\bobjectid="([^"]+)"/.exec(c[1])?.[1], local = mover(/\btransform="([^"]+)"/.exec(c[1])?.[1]);
      if (id && !out.has(`${path}|${id}`)) out.set(`${path}|${id}`, p => place(local(p)));
    }
  }
  return out;
}

/**
 * What the paint of a finished export looks like, without changing it: how much of the
 * surface each filament covers, in how many patches and between which heights, and the
 * specks a clean-up at this width would repaint.
 */
export function inspectPaint(entries, { width = SPECK_WIDTH.standard } = {}) {
  const problem = speckProblem({ width });
  if (problem) throw Error(problem);
  if (!entries.has(SETTINGS)) throw Error('The paint check needs a Bambu, Orca or Snapmaker project.');
  const own = partFilaments(entries), places = placements(entries), colours = new Map();
  const colour = state => { if (!colours.has(state)) colours.set(state, { filament: state, area: 0, patches: 0, specks: 0, lowest: Infinity, highest: -Infinity }); return colours.get(state); };
  const report = { schema: 'yab3d-paint-check', version: 1, maxWidthMm: width, faces: 0, fineFaces: 0, area: 0, specks: 0, speckFaces: 0, colours: [], examples: [] };
  for (const [name, data] of entries) {
    if (!/^3D\/.*\.model$/i.test(name)) continue;
    for (const m of dec.decode(data).matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
      const id = /\bid="([^"]+)"/.exec(m[1])?.[1];
      if (!own.has(id) || !m[2].includes('<triangle')) continue;
      const faces = readFaces(m[2], own.get(id)), place = places.get(`${name}|${id}`) || (p => p);
      const heights = faces.map(face => face.points.map(p => place(p)[2]));
      report.faces += faces.length;
      faces.forEach((face, i) => {
        if (face.state !== null) return;
        report.fineFaces += 1;
        const [p, q, r] = face.points, u = q.map((v, d) => v - p[d]), w = r.map((v, d) => v - p[d]);
        report.area += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
        for (const state of face.mixed || []) { const c = colour(state); c.lowest = Math.min(c.lowest, ...heights[i]); c.highest = Math.max(c.highest, ...heights[i]); }
      });
      for (const patch of surveyPatches(faces, width).patches) {
        const c = colour(patch.state);
        c.area += patch.area; c.patches += 1; report.area += patch.area;
        for (const i of patch.members) { c.lowest = Math.min(c.lowest, ...heights[i]); c.highest = Math.max(c.highest, ...heights[i]); }
        if (!patch.speck) continue;
        c.specks += 1; report.specks += 1; report.speckFaces += patch.members.length;
        if (report.examples.length < 12) report.examples.push({ filament: patch.state, into: patch.into, widthMm: Number(patch.width.toFixed(3)), heightMm: Number(Math.min(...patch.members.flatMap(i => heights[i])).toFixed(2)) });
      }
    }
  }
  let palette = [];
  try { palette = [].concat(JSON.parse(dec.decode(entries.get('Metadata/project_settings.config'))).filament_colour || []); } catch { palette = []; }
  for (const c of colours.values()) c.colour = palette[c.filament - 1] || null;
  report.colours = [...colours.values()].sort((a, b) => a.filament - b.filament).map(c => ({ ...c, share: report.area > 0 ? c.area / report.area : 0,
    lowest: Number.isFinite(c.lowest) ? c.lowest : null, highest: Number.isFinite(c.highest) ? c.highest : null }));
  return report;
}

/** Rewrite exported entries in place. */
export function applySpeckCleanup(entries, { width = SPECK_WIDTH.standard } = {}) {
  const problem = speckProblem({ width });
  if (problem) throw Error(problem);
  if (!entries.has(SETTINGS)) throw Error('Speck clean-up needs a native slicer project.');
  const own = partFilaments(entries);
  const report = { schema: 'yab3d-speck-cleanup', version: 1, maxWidthMm: width, meshes: 0, faces: 0, specks: 0, facesRepainted: 0, validation: { sliced: false, printed: false } };
  for (const [name, data] of entries) {
    if (!/^3D\/.*\.model$/i.test(name)) continue;
    const before = dec.decode(data);
    const after = before.replace(/<object\b([^>]*)>([\s\S]*?)<\/object>/g, (whole, attrs, body) => {
      const id = /\bid="([^"]+)"/.exec(attrs)?.[1];
      if (!own.has(id) || !body.includes('<triangle')) return whole;
      const faces = readFaces(body, own.get(id));
      report.meshes += 1; report.faces += faces.length;
      const { changes, patches } = surveyPatches(faces, width);
      if (!changes.size) return whole;
      report.facesRepainted += changes.size;
      report.specks += patches.filter(patch => patch.speck).length;
      let index = -1;
      return `<object${attrs}>${body.replace(/<triangle\b([^>]*?)\/>/g, (triangle, tri) => {
        index += 1;
        if (!changes.has(index)) return triangle;
        const text = paint.encode({ kind: 'leaf', state: changes.get(index) }), found = PAINT.exec(tri);
        return found ? `<triangle${tri.replace(found[0], ` ${found[1]}="${text}"`)}/>` : `<triangle${tri} paint_color="${text}"/>`;
      })}</object>`;
    });
    if (after !== before) entries.set(name, enc.encode(after));
  }
  entries.set(SPECK_PATH, enc.encode(JSON.stringify(report, null, 2)));
  return report;
}
