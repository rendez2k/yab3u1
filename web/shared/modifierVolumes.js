// Is a point inside a modifier volume?
//
// A modifier that names a filament recolours the part of the model it overlaps. To show
// that in the preview, each face of the model is asked whether its middle lies inside the
// modifier. Modifier meshes are small (a slab or a letter shape, tens of triangles), so a
// plain ray count is enough; three rays vote, because such meshes are not always closed.

const RAYS = [[0.5773, 0.5774, 0.5772], [-0.8018, 0.2673, 0.5345], [0.1231, -0.9847, 0.1232]];

function crosses(origin, direction, a, b, c) {
  // Möller–Trumbore: does the ray from `origin` pass through triangle abc ahead of it?
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const p = [direction[1] * e2[2] - direction[2] * e2[1], direction[2] * e2[0] - direction[0] * e2[2], direction[0] * e2[1] - direction[1] * e2[0]];
  const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
  if (Math.abs(det) < 1e-12) return false;
  const inv = 1 / det, t = [origin[0] - a[0], origin[1] - a[1], origin[2] - a[2]];
  const u = (t[0] * p[0] + t[1] * p[1] + t[2] * p[2]) * inv;
  if (u < 0 || u > 1) return false;
  const q = [t[1] * e1[2] - t[2] * e1[1], t[2] * e1[0] - t[0] * e1[2], t[0] * e1[1] - t[1] * e1[0]];
  const v = (direction[0] * q[0] + direction[1] * q[1] + direction[2] * q[2]) * inv;
  if (v < 0 || u + v > 1) return false;
  return (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * inv > 1e-9;
}

/**
 * @param triangles [[a, b, c], ...] in the same space as the points to be tested.
 * @returns {box, inside(point)}; a volume with no triangles contains nothing.
 */
export function volumeTester(triangles) {
  const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const triangle of triangles) for (const point of triangle) for (let axis = 0; axis < 3; axis += 1) {
    if (point[axis] < box.min[axis]) box.min[axis] = point[axis];
    if (point[axis] > box.max[axis]) box.max[axis] = point[axis];
  }
  const inside = (point) => {
    if (!triangles.length) return false;
    for (let axis = 0; axis < 3; axis += 1) if (point[axis] < box.min[axis] || point[axis] > box.max[axis]) return false;
    let votes = 0;
    for (const ray of RAYS) {
      let hits = 0;
      for (const [a, b, c] of triangles) if (crosses(point, ray, a, b, c)) hits += 1;
      if (hits % 2 === 1) votes += 1;
    }
    return votes >= 2;
  };
  return { box, inside };
}
