// The three project targets, in the browser.
//
// Same contract as u1targets.py / u1spectrum.py, checked against them by
// web/tests/parity.test.mjs for the parts both implement (normalisation, recipe
// rows, virtual ids, palette prediction and validation).
//
// Snapmaker Orca: `mixed_filament_definitions`, physical arrays left at four --
// the length of filament_colour is how the slicer works out the id base.
// Bambu Studio: the palette grows, with Bambu's own mixed-filament arrays.
// PrusaSlicer: `Metadata/Prusa_Slicer_full_spectrum.json`, paint in
// `slic3rpe:mmu_segmentation`.
//
// A foreign target is a *portable colour project*: no U1 printer, process, start
// or end G-code goes into it.

import { norm } from "./colour.js";
import { mixHex } from "./mix.js";
import { mixFdmHex, FDM_MODEL } from './fdmMix.js';
import {validateRecipe, recipeParts, recipeColour, gradientCurve} from './blendRecipes.js';

export const TARGETS = ["snapmaker", "bambu", "orca", "prusa"];
// OrcaSlicer 2.5 uses native Bambu-family mixture arrays. Older Orca versions
// remain unsuitable for these blends; Snapmaker Orca keeps its own pair schema.
export const RECOLOUR_TARGETS = ["snapmaker", "bambu", "orca", "prusa"];
// Slicers built on OrcaSlicer open its project file as it is.  They are offered by
// name so the file is easy to find; what is written is the OrcaSlicer project.
export const ORCA_FAMILY = { creality: "Creality Print", flashforge: "Orca-Flashforge", qidi: "QIDI Studio",
  elegoo: "ElegooSlicer", anycubic: "Anycubic Slicer Next" };
export const engineTarget = (id) => (id in ORCA_FAMILY ? "orca" : id);
export const MAX_VISIBLE = 16;
export const MAX_BAMBU_VISIBLE = 24;
export const colourLimit = target => target === 'bambu' ? MAX_BAMBU_VISIBLE : MAX_VISIBLE;
export const MAX_RECIPES = MAX_VISIBLE - 4;

export const LABELS = {
  snapmaker: "Snapmaker Orca (U1 · native Full Spectrum)",
  bambu: "Bambu Studio (colour + native mixed filaments)",
  orca: "OrcaSlicer 2.5 (native colour mixing · RC)",
  prusa: "PrusaSlicer (colour + native Full Spectrum)",
};

export const APPLICATION = {
  snapmaker: "Snapmaker Orca",
  // Matches the pinned official profiles, including the H3C and P3C presets.
  bambu: "BambuStudio-02.09.02.62",
  // OrcaSlicer shares Bambu Studio's project schema but has its own identity; the
  // app name is written without inventing a build number.
  orca: "OrcaSlicer-2.5.0",
  prusa: "PrusaSlicer-2.9.6",
};

export const PAINT_ATTR = {
  snapmaker: "paint_color",
  bambu: "paint_color",
  orca: "paint_color",
  prusa: "slic3rpe:mmu_segmentation",
};

export const SUPPORT_ATTR = {
  snapmaker: "paint_supports",
  bambu: "paint_supports",
  orca: "paint_supports",
  prusa: "slic3rpe:custom_supports",
};

export const SEAM_ATTR = {
  snapmaker: "paint_seam",
  bambu: "paint_seam",
  orca: "paint_seam",
  prusa: "slic3rpe:custom_seam",
};

export const PRUSA_MODEL_CONFIG = "Metadata/Slic3r_PE_model.config";
export const PRUSA_SPECTRUM_JSON = "Metadata/Prusa_Slicer_full_spectrum.json";
export const PRUSA_PRINT_CONFIG = "Metadata/Slic3r_PE.config";

export class TargetError extends Error {}

export function normalise(target) {
  const name = String(target || "snapmaker").trim().toLowerCase();
  const aliases = {
    // "Snapmaker Orca" is the U1's own build; plain "OrcaSlicer" is its own
    // target, so the two must not be aliased together.
    "snapmaker orca": "snapmaker", u1: "snapmaker",
    orcaslicer: "orca", "orca slicer": "orca",
    "bambu studio": "bambu", "bambu studio 2.7": "bambu",
    prusaslicer: "prusa", "prusa slicer": "prusa",
  };
  const resolved = aliases[name] || name;
  if (!TARGETS.includes(resolved)) {
    throw new TargetError(`unknown target ${target}; choose one of `
      + TARGETS.join(", "));
  }
  return resolved;
}

export function virtualId(physical, index) {
  return physical + index + 1;
}

export function check(physical, recipes, maxVisible = MAX_VISIBLE) {
  if (physical < 1) {
    throw new TargetError("a Full Spectrum project needs at least one physical reel");
  }
  const maxRecipes = Math.max(0,maxVisible - physical);
  if (recipes.length > maxRecipes) {
    throw new TargetError(`${recipes.length} recipes would need `
      + `${physical + recipes.length} filament ids and this writer stops at `
      + `${maxVisible}; keep at most ${maxRecipes}`);
  }
  if (physical + recipes.length > maxVisible) {
    throw new TargetError(`${physical} reels plus ${recipes.length} recipes exceed `
      + `the ${maxVisible} ids supported for this output`);
  }
  recipes.forEach(recipe=>{try{validateRecipe(recipe,physical);}catch(e){throw new TargetError(e.message);}});
}

export function checkTypes(physicalTypes, recipes) {
  recipes.forEach((recipe, index) => {
    const first = String(physicalTypes[recipe.a - 1] ?? "").trim().toUpperCase();
    if (recipeParts(recipe).some(p=>String(physicalTypes[p.slot-1]??'').trim().toUpperCase()!==first))
      throw new TargetError(`recipe ${index+1}: only filaments of the same material can be mixed`);
  });
}

export function row(a, b, { enabled, custom, percent, deleted, stableId }) {
  return `${a},${b},${enabled ? 1 : 0},${custom ? 1 : 0},${percent},0,g,w,m2,z0,`
    + `xa0,xb0,d${deleted ? 1 : 0},o${custom ? 0 : 1},u${stableId}`;
}

/**
 * A blend as an explicit run of layers: which reel prints each layer of a short
 * repeat. Shares become whole layers; the repeat is the shortest that keeps
 * every share within about a point and a half, up to `maxLength` layers. Reels
 * are spread through the repeat so no reel prints more layers in a row than it
 * has to.
 */
export function layerPattern(parts, maxLength = 10) {
  let best = null;
  for (let n = parts.length; n <= maxLength; n += 1) {
    const counts = parts.map(p => Math.max(1, Math.floor(p.percent * n / 100)));
    while (counts.reduce((a, b) => a + b, 0) < n) {
      // Give the next layer to the reel furthest below its share.
      let pick = 0;
      parts.forEach((p, i) => { if (p.percent * n / 100 - counts[i] > parts[pick].percent * n / 100 - counts[pick]) pick = i; });
      counts[pick] += 1;
    }
    if (counts.reduce((a, b) => a + b, 0) !== n) continue;
    const error = Math.max(...parts.map((p, i) => Math.abs(p.percent - 100 * counts[i] / n)));
    if (!best || error < best.error - 1e-9) best = { counts, error, n };
    if (error <= 1.5) break;
  }
  if (!best) throw new MixError('this blend cannot be written as a run of layers');
  if (parts.length === 2) {
    // Two reels: the smaller share is spaced as evenly as whole layers allow.
    const minor = best.counts[0] < best.counts[1] ? 0 : 1, m = best.counts[minor], at = new Set();
    for (let k = 0; k < m; k += 1) at.add(Math.floor((k + 0.5) * best.n / m));
    return Array.from({ length: best.n }, (_, layer) => parts[at.has(layer) ? minor : 1 - minor].slot);
  }
  // Every ordering of so short a repeat can be tried. The best keeps each
  // reel's layers as evenly spaced as possible around the repeat.
  const left = best.counts.slice(), order = [], n = best.n;
  let chosen = null, lowest = Infinity;
  const cost = () => {
    // The longest run of one reel matters most: that is the visible stripe.
    let run = 1, longest = 1;
    for (let k = 1; k < 2 * n; k += 1) { run = order[k % n] === order[(k - 1) % n] ? run + 1 : 1; longest = Math.max(longest, run); }
    let total = longest * 10000;
    parts.forEach((_, i) => {
      const at = order.flatMap((slot, layer) => (slot === i ? [layer] : []));
      at.forEach((layer, k) => { const gap = (at[(k + 1) % at.length] - layer + n - 1) % n + 1; total += gap * gap; });
    });
    return total;
  };
  const place = () => {
    if (order.length === n) { const c = cost(); if (c < lowest) { lowest = c; chosen = order.slice(); } return; }
    for (let i = 0; i < parts.length; i += 1) {
      if (!left[i]) continue;
      left[i] -= 1; order.push(i); place(); order.pop(); left[i] += 1;
    }
  };
  // Start on the largest share: rotations of a repeat are the same repeat.
  const first = best.counts.indexOf(Math.max(...best.counts));
  left[first] -= 1; order.push(first); place();
  return chosen.map(i => parts[i].slot);
}

/**
 * The same repeat for the walls behind the outer one, started at a different
 * layer so that each outer stripe is backed by another reel wherever it can be.
 * Seen through a translucent outer wall the two mix in depth, which softens the
 * stripes. The shares are unchanged.
 */
export function backingPattern(pattern) {
  let best = pattern.slice(), most = -1;
  for (let shift = 1; shift < pattern.length; shift += 1) {
    const turned = pattern.map((_, i) => pattern[(i + shift) % pattern.length]);
    const differs = turned.filter((slot, i) => slot !== pattern[i]).length;
    // Most stripes backed by another reel; among equals, nearest to half a repeat.
    const score = differs * 100 - Math.abs(shift - pattern.length / 2);
    if (score > most) { most = score; best = turned; }
  }
  return best;
}

/**
 * Any blend as a layer-cycle row. With `inner`, a second repeat is added for the walls
 * behind the outer one. That form made Snapmaker Orca stop with an access violation when
 * slicing a painted model, so it is off unless asked for.
 */
export function wallPatternRow(recipe, stableId, maxLength = 10, { inner: withInner = false } = {}) {
  const parts = recipeParts(recipe).slice().sort((x, y) => x.slot - y.slot);
  if (parts.some(p => p.slot > 9)) throw new MixError('a layer-pattern blend can only use slots 1 to 9');
  const outer = layerPattern(parts, parts.length === 2 ? maxLength : Math.min(maxLength, 10)), inner = backingPattern(outer);
  const share = slot => Math.round(100 * outer.filter(s => s === slot).length / outer.length);
  return `1,2,1,1,${share(2)},0,g${parts.map(p => p.slot).join('')},w${parts.map(p => share(p.slot)).join('/')},m0,z0,`
    + `xa0,xb0,d0,o0,u${stableId},cm1,${outer.join('')}${withInner ? ',' + inner.join('') : ''}`;
}

/** One blend of three reels, as the slicer's explicit layer-cycle row. In such
 * a row the reels are named by slot number in the pattern itself, and the pair
 * at the front is always slots 1 and 2. */
export function patternRow(recipe, stableId) {
  const parts = recipeParts(recipe).slice().sort((x, y) => x.slot - y.slot);
  const pattern = layerPattern(parts);
  const share = slot => Math.round(100 * pattern.filter(s => s === slot).length / pattern.length);
  if (parts.some(p => p.slot > 9)) throw new MixError('a layer-pattern blend can only use slots 1 to 9');
  return `1,2,1,1,${share(2)},0,g${parts.map(p => p.slot).join('')},w${parts.map(p => share(p.slot)).join('/')},m0,z0,`
    + `xa0,xb0,d0,o0,u${stableId},cm1,${pattern.join('')}`;
}

export function definitions(physical, recipes) {
  check(physical, recipes);
  recipes.forEach(r=>validateRecipe(r,physical,'snapmaker'));
  const rows = [];
  let stable = 1;
  for (const recipe of recipes) {
    rows.push(recipe.c ? patternRow(recipe, stable) : row(recipe.a, recipe.b, { enabled: true, custom: true,
                                        percent: recipe.percent, deleted: false,
                                        stableId: stable }));
    stable += 1;
  }
  for (let a = 1; a <= physical; a += 1) {
    for (let b = a + 1; b <= physical; b += 1) {
      rows.push(row(a, b, { enabled: false, custom: false, percent: 50,
                            deleted: true, stableId: stable }));
      stable += 1;
    }
  }
  return rows;
}

export function palette(physicalColors, physicalTypes, recipes) {
  const physical = physicalColors.map((c) => norm(c) || "#FFFFFF");
  const virtual = recipes.map((recipe, index) => ({
    id: virtualId(physical.length, index),
    color: recipe.c||recipe.gradient ? recipeColour(recipe,physical) : (recipe.model===FDM_MODEL && norm(recipe.measuredColor)) || (recipe.model===FDM_MODEL ? mixFdmHex : mixHex)(physical[recipe.a - 1], physical[recipe.b - 1], recipe.percent),
    a: recipe.a, b: recipe.b, percent: recipe.percent,
    type: physicalTypes[recipe.a - 1] || "PLA",
  }));
  return { physical, virtual };
}

export function snapmakerConfig(cfg, physicalColors, physicalTypes, recipes) {
  check(physicalColors.length, recipes);
  checkTypes(physicalTypes, recipes);
  const colours = physicalColors.map((c) => norm(c) || "#FFFFFF");
  const total = colours.length;
  cfg.filament_colour = colours.map((c) => c + "FF");
  cfg.extruder_colour = colours.slice();
  cfg.filament_type = physicalTypes.map((t) => t || "PLA");
  cfg.nozzle_diameter = new Array(total).fill(cfg.nozzle_diameter?.[0] || "0.4");
  // Orca uses diameter count to validate filament presets. A leftover fourth
  // diameter in a three-colour project creates a phantom, unnamed preset.
  cfg.filament_diameter = new Array(total).fill("1.75");
  for (const key of BAMBU_ONLY_KEYS) delete cfg[key];
  if (!recipes.length) return cfg;
  Object.assign(cfg, {
    mixed_filament_definitions: definitions(colours.length, recipes).join(";"),
    mixed_color_layer_height_a: "0",
    mixed_color_layer_height_b: "0",
    mixed_filament_gradient_mode: "0",
    mixed_filament_advanced_dithering: "0",
    mixed_filament_height_lower_bound: "0.04",
    mixed_filament_height_upper_bound: "0.16",
    dithering_z_step_size: "0",
    dithering_local_z_mode: "0",
    dithering_step_painted_zones_only: "1",
    adaptive_layer_height: "0",
  });
  return cfg;
}

export const BAMBU_ONLY_KEYS = [
  "filament_is_mixed", "filament_mixed_components", "filament_mixed_sublayer_ratios",
  "filament_multi_colour", "filament_mixed_gradient",
  "filament_mixed_gradient_per_part", "filament_mixed_gradient_range",
  "filament_mixed_gradient_curve", "enable_mixed_color_sublayer",
];

/**
 * A portable Bambu-family colour project: the palette and (optionally) the
 * mixture definitions, and nothing about the printer.
 *
 * A logical colour is not a nozzle, and Bambu Studio's own GUI check
 * (`Plater::check_project_config`) rejects a project whose `nozzle_diameter` has
 * more than one entry while no `extruder_type` is given.  So no
 * `nozzle_diameter` is written at all: the user's printer and nozzle come from
 * their own profile in the destination slicer.
 */
export function bambuConfig(physicalColors, physicalTypes, recipes) {
  check(physicalColors.length, recipes, MAX_BAMBU_VISIBLE);
  checkTypes(physicalTypes, recipes);
  const table = palette(physicalColors, physicalTypes, recipes);
  const colours = table.physical.concat(table.virtual.map((v) => v.color));
  const types = physicalTypes.map((t) => t || "PLA")
    .concat(table.virtual.map((v) => v.type));
  const cfg = {
    from: "project",
    version: "2.7.0.62",
    filament_colour: colours.map((c) => c + "FF"),
    extruder_colour: colours.slice(),
    default_filament_colour: colours.slice(),
    filament_type: types,
    // The profile name follows the material; a PETG or ABS project must not be
    // relabelled as PLA.
    filament_settings_id: types.map((type) => `Generic ${type}`),
    filament_ids: new Array(colours.length).fill(""),
  };
  if (recipes.length) {
    Object.assign(cfg, {
      filament_is_mixed: [...new Array(table.physical.length).fill("0"),
                          ...new Array(recipes.length).fill("1")],
      filament_mixed_components: [...new Array(table.physical.length).fill(""),
                                  ...recipes.map((r) => recipeParts(r).map(p=>p.slot).join(','))],
      filament_mixed_sublayer_ratios: [...new Array(table.physical.length).fill(""),
        ...recipes.map((r) => recipeParts(r).map(p=>p.percent/100).join(','))],
      filament_multi_colour: colours.slice(),
      filament_mixed_gradient: [...table.physical.map(()=>"0"),...recipes.map(r=>r.gradient?'1':'0')],
      filament_mixed_gradient_per_part: [...table.physical.map(()=>"0"),...recipes.map(r=>r.gradient?.perPart?'1':'0')],
      filament_mixed_gradient_range: [...table.physical.map(()=>""),...recipes.map(r=>r.gradient?`${r.gradient.start/100},${r.gradient.end/100}`:'')],
      filament_mixed_gradient_curve: [...table.physical.map(()=>""),...recipes.map(gradientCurve)],
    });
  }
  return cfg;
}

export function prusaSpectrumJson(physicalColors, physicalTypes, recipes) {
  recipes.forEach(r=>validateRecipe(r,physicalColors.length,'prusa'));
  const table = palette(physicalColors, physicalTypes, recipes);
  return JSON.stringify({
    version: 1,
    physical_extruders: table.physical.map((colour, index) => ({
      id: index + 1, color: colour, kind: "physical",
      type: physicalTypes[index] || "PLA",
    })),
    virtual_extruders: table.virtual.map((v) => ({
      id: v.id, color: v.color, kind: "fullspectrum",
      components: [
        { extruder: v.a, ratio: Math.round((1 - v.percent / 100) * 1000) / 1000 },
        { extruder: v.b, ratio: Math.round((v.percent / 100) * 1000) / 1000 },
      ],
    })),
  }, null, 2);
}

export function attrsFor(target) {
  const name = normalise(target);
  return {
    paint: PAINT_ATTR[name],
    support: SUPPORT_ATTR[name],
    seam: SEAM_ATTR[name],
  };
}

export function modelNamespaces(target) {
  const base = 'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" '
    + 'xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" '
    + 'xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" ';
  return normalise(target) === "prusa"
    ? base + 'xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06" ' : base;
}

export function validate(target, cfg, physical, recipes, members = {}) {
  const problems = [];
  const name = normalise(target);
  const total = physical + recipes.length;
  check(physical, recipes, colourLimit(name));
  if (name !== "prusa" && !(members instanceof Object)) problems.push("bad members");
  const leaked = MACHINE_KEYS.filter((key) => key in cfg);
  if (leaked.length) {
    problems.push(`machine settings leaked into a portable project: `
      + leaked.slice(0, 4).join(", "));
  }
  if (name === "snapmaker") {
    for (const key of ["filament_colour", "filament_type", "nozzle_diameter"]) {
      if (!Array.isArray(cfg[key]) || cfg[key].length !== physical) {
        problems.push(`${key} must stay at ${physical} entries`);
      }
    }
    if (recipes.length) {
      const rows = String(cfg.mixed_filament_definitions || "").split(";");
      const visible = rows.filter((line) => {
        const tokens = line.split(",");
        return tokens.length >= 4 && tokens[2] === "1" && !tokens.includes("d1");
      });
      recipes.forEach((recipe, index) => {
        const tokens = (visible[index] || "").split(",");
        if (recipe.c ? (tokens[0] !== "1" || tokens[1] !== "2" || !/^[1-9]+$/.test(tokens[tokens.length - 1])
              || recipeParts(recipe).some(p => !tokens[tokens.length - 1].includes(String(p.slot))))
            : (tokens[0] !== String(recipe.a) || tokens[1] !== String(recipe.b)
            || tokens[4] !== String(recipe.percent))) {
          problems.push(`filament id ${physical + 1 + index} does not resolve to `
            + `recipe ${index + 1}`);
        }
      });
    }
    return problems;
  }
  for (const key of ["filament_colour", "filament_type"]) {
    if (!Array.isArray(cfg[key]) || cfg[key].length !== total) {
      problems.push(`${key} has ${(cfg[key] || []).length} entries, expected ${total}`);
    }
  }
  // A portable colour project names colours, not hardware: one nozzle per
  // logical filament is what Bambu Studio's own GUI check rejects.
  if ("nozzle_diameter" in cfg) {
    problems.push("nozzle_diameter is a printer setting and must not be inferred "
      + "from the colour palette");
  }
  if (recipes.length) {
    const mixed = cfg.filament_is_mixed || [];
    if (mixed.length !== total) problems.push("filament_is_mixed does not cover the palette");
    else if (mixed.slice(0, physical).some((v) => v !== "0")
             || mixed.slice(physical).some((v) => v !== "1")) {
      problems.push("the reels and the recipes are not marked consistently");
    }
    if (!cfg.filament_multi_colour) problems.push("filament_multi_colour is missing");
  } else {
    for (const key of ["filament_is_mixed", "filament_multi_colour"]) {
      if (key in cfg) problems.push(`${key} was written with no recipes`);
    }
  }
  if (name === "prusa") {
    if (!members[PRUSA_SPECTRUM_JSON]) {
      problems.push("the Prusa Full Spectrum description is missing");
    } else {
      const data = JSON.parse(members[PRUSA_SPECTRUM_JSON]);
      if ((data.physical_extruders || []).length !== physical) {
        problems.push("physical_extruders does not list every reel");
      }
      const ids = (data.virtual_extruders || []).map((v) => v.id);
      const expect = recipes.map((_, index) => virtualId(physical, index));
      if (JSON.stringify(ids) !== JSON.stringify(expect)) {
        problems.push(`virtual_extruders ids are ${ids}, expected ${expect}`);
      }
    }
    if (!members[PRUSA_MODEL_CONFIG]) {
      problems.push("the Prusa model structure is missing");
    }
  }
  return problems;
}

export const MACHINE_KEYS = [
  "printer_settings_id", "printer_model", "printer_variant", "print_settings_id",
  "print_compatible_printers", "printer_structure", "printer_technology",
  "printable_area", "printable_height", "nozzle_type", "nozzle_volume",
  "machine_start_gcode", "machine_end_gcode", "layer_change_gcode",
  "time_lapse_gcode", "pause_gcode", "change_filament_gcode",
  "before_layer_change_gcode", "printing_by_object_gcode",
  "filament_start_gcode", "filament_end_gcode",
];
