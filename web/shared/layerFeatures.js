// Things a project asks for at a height rather than on a face: a filament swap,
// a pause or a tool change at a layer, and settings that hold between two heights
// of one object.  Bambu Studio, Orca and Snapmaker Orca keep them in one pair of
// files, PrusaSlicer in another; both are read and written here.
//
// File shapes follow the slicers' own 3MF readers (bbs_3mf.cpp, 3mf.cpp):
//   Bambu   Metadata/custom_gcode_per_layer.xml
//             <custom_gcodes_per_layer><plate><plate_info id/><layer top_z type
//             extruder color extra gcode/><mode value/></plate>
//   Prusa   Metadata/Prusa_Slicer_custom_gcode_per_print_z.xml
//             <custom_gcodes_per_print_z><code print_z type extruder color extra
//             gcode/><mode value/>
//   both    <objects><object id><range min_z max_z><option opt_key>value
// A range's object id is the 1-based position of the object in the slicer's own
// model list: build-item order in Bambu's family, resource order in PrusaSlicer.

import {normaliseVolumeSettings, exportVolumeSettings} from './volumeSettings.js';

export const BBL_LAYER_ACTIONS = "Metadata/custom_gcode_per_layer.xml";
export const PRUSA_LAYER_ACTIONS = "Metadata/Prusa_Slicer_custom_gcode_per_print_z.xml";
export const BBL_LAYER_RANGES = "Metadata/layer_config_ranges.xml";
export const PRUSA_LAYER_RANGES = "Metadata/Prusa_Slicer_layer_config_ranges.xml";

export const COLOUR_CHANGE = 0, PAUSE = 1, TOOL_CHANGE = 2, TEMPLATE = 3, CUSTOM = 4;
const MODES = ["SingleExtruder", "MultiAsSingle", "MultiExtruder"];
const HEADER = '<?xml version="1.0" encoding="utf-8"?>\n';
const decoder = new TextDecoder();

const unescape = (value) => String(value).replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#10;/g, "\n").replace(/&#13;/g, "\r")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");
const escape = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\n/g, "&#10;").replace(/\r/g, "&#13;");
const attr = (attributes, name) => {
  const match = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attributes);
  return match ? unescape(match[1]) : null;
};
const height = (value) => { const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : null; };
const trim = (n) => String(Math.round(n * 1e6) / 1e6);

function readItems(xml, tag, zName) {
  const items = [];
  for (const match of xml.matchAll(new RegExp(`<${tag}\\b([^>]*?)/?>`, "g"))) {
    const z = height(attr(match[1], zName));
    if (z === null) continue;
    const gcode = attr(match[1], "gcode") ?? "", colour = attr(match[1], "color") ?? "";
    let type = attr(match[1], "type"), extra = attr(match[1], "extra") ?? "";
    if (type === null) {
      // PrusaSlicer 2.2 and older stored the G-code itself instead of a type.
      type = gcode === "M600" ? COLOUR_CHANGE : gcode === "M601" ? PAUSE
        : gcode === "tool_change" ? TOOL_CHANGE : CUSTOM;
      extra = type === PAUSE ? colour : type === CUSTOM ? gcode : "";
    }
    type = Number(type);
    if (!Number.isInteger(type) || type < 0 || type > CUSTOM) continue;
    items.push({ z, type, extruder: Math.max(1, Number(attr(match[1], "extruder")) || 1),
                 color: colour, extra });
  }
  return items.sort((a, b) => a.z - b.z);
}

const readMode = (xml) => {
  const mode = /<mode\b[^>]*\bvalue="([^"]*)"/.exec(xml)?.[1];
  return MODES.includes(mode) ? mode : "SingleExtruder";
};

// Map of plate id -> {mode, items}.  PrusaSlicer has one bed, so its list is plate 1.
export function parseLayerActions(xml) {
  const plates = new Map();
  if (/<custom_gcodes_per_print_z\b/.test(xml)) {
    const items = readItems(xml, "code", "print_z");
    if (items.length) plates.set(1, { mode: readMode(xml), items });
    return plates;
  }
  const blocks = [...xml.matchAll(/<plate\b[^>]*>([\s\S]*?)<\/plate>/g)].map((m) => m[1]);
  if (!blocks.length && /<layer\b/.test(xml)) blocks.push(xml);
  for (const block of blocks) {
    const id = Number(/<plate_info\b[^>]*\bid="(\d+)"/.exec(block)?.[1] ?? 1);
    const items = readItems(block, "layer", "top_z");
    if (items.length && !plates.has(id)) plates.set(id, { mode: readMode(block), items });
  }
  return plates;
}

// Map of 1-based model index -> [{min, max, options}].
export function parseLayerRanges(xml) {
  const objects = new Map();
  for (const object of xml.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
    const index = Number(attr(object[1], "id"));
    if (!Number.isInteger(index) || index <= 0 || objects.has(index)) continue;
    const ranges = [];
    for (const range of object[2].matchAll(/<range\b([^>]*)>([\s\S]*?)<\/range>/g)) {
      const min = height(attr(range[1], "min_z")), max = height(attr(range[1], "max_z"));
      if (min === null || max === null || max <= min) continue;
      const options = {};
      for (const option of range[2].matchAll(/<option\b([^>]*?)(?:\/>|>([\s\S]*?)<\/option>)/g)) {
        const key = attr(option[1], "opt_key");
        if (key) options[key] = unescape(option[2] ?? "").trim();
      }
      ranges.push({ min, max, options });
    }
    if (ranges.length) objects.set(index, ranges);
  }
  return objects;
}

// `order` is the source's object ids in the order its slicer numbers them.
export function readLayerFeatures(entries, order) {
  const text = (name) => entries.has(name) ? decoder.decode(entries.get(name)) : "";
  const actions = parseLayerActions(text(BBL_LAYER_ACTIONS) || text(PRUSA_LAYER_ACTIONS));
  const ranges = new Map();
  for (const [index, list] of parseLayerRanges(text(BBL_LAYER_RANGES) || text(PRUSA_LAYER_RANGES))) {
    const objectId = order[index - 1];
    if (objectId !== undefined) ranges.set(String(objectId), list);
  }
  return { actions, ranges };
}

// Filaments a layer feature names, so an "unused filament" clean-up keeps them.
export function layerFeatureFilaments(features) {
  const used = new Set();
  for (const plate of features?.actions?.values() || []) {
    for (const item of plate.items) if (item.type === COLOUR_CHANGE || item.type === TOOL_CHANGE) used.add(item.extruder);
  }
  for (const list of features?.ranges?.values() || []) {
    for (const range of list) { const e = Number(range.options.extruder); if (e > 0) used.add(e); }
  }
  return used;
}

const family = (kind) => kind === "prusa" ? "prusa" : "bambu";

// What the destination should be told.  `mapping` is source filament -> output
// filament; `physical` is how many real reels the output has.
const hex = (value) => /^#[0-9a-f]{6}/i.test(value || "") ? value.slice(0, 7).toUpperCase() : null;

// A printer with spare tools need not stop for a filament swap: when everything
// on the plate prints from one filament, each new colour can sit in a free tool
// and the swap becomes a tool change.  Returns {colour: slot} and the reels to
// add, or null when it cannot be done for every change.
export function planToolSwaps(plate, { physical = [], used = [], reserved = [], capacity = 4 } = {}) {
  const changes = (plate?.items || []).filter((item) => item.type === COLOUR_CHANGE);
  if (!changes.length || plate.mode === "MultiExtruder" || new Set(used).size !== 1) return null;
  const slots = {}, added = {}, taken = new Set([...used, ...reserved]);
  const base = physical[used[0] - 1];
  for (const item of changes) {
    const colour = hex(item.color);
    if (!colour) return null;
    if (slots[colour]) continue;
    let slot = physical.findIndex((reel, i) => hex(reel?.color) === colour && (i + 1 === used[0] || !taken.has(i + 1))) + 1;
    if (!slot) {
      for (let i = 1; i <= capacity; i++) if (!taken.has(i)) { slot = i; break; }
      if (!slot) return null;
      added[slot] = { ...(base || {}), color: colour };
    }
    taken.add(slot); slots[colour] = slot;
  }
  return { slots, added };
}

export function planLayerActions(plate, { mapping = {}, physical = 1, toolSwaps = null } = {}) {
  const out = [], notes = [];
  const counts = { colourChanges: 0, pauses: 0, toolChanges: 0, dropped: 0, swapsAsTools: 0 };
  for (const item of plate?.items || []) {
    if (item.type === CUSTOM) { counts.dropped++; continue; }
    const next = { ...item };
    if (item.type === COLOUR_CHANGE && toolSwaps?.[hex(item.color)]) {
      out.push({ ...item, type: TOOL_CHANGE, extruder: toolSwaps[hex(item.color)], extra: "" });
      counts.swapsAsTools++; counts.toolChanges++;
      continue;
    }
    if (item.type === COLOUR_CHANGE || item.type === TOOL_CHANGE) {
      const mapped = Number(mapping[item.extruder] ?? item.extruder);
      if (!Number.isInteger(mapped) || mapped < 1) { counts.dropped++; continue; }
      next.extruder = mapped;
    }
    if (item.type === COLOUR_CHANGE) counts.colourChanges++;
    else if (item.type === PAUSE) counts.pauses++;
    else if (item.type === TOOL_CHANGE) counts.toolChanges++;
    out.push(next);
  }
  if (counts.dropped) notes.push(`${counts.dropped} custom G-code ${counts.dropped === 1 ? "entry was" : "entries were"} left out: it was written for the source printer.`);
  if (!out.length) return { plate: null, counts, notes };
  const mode = plate.mode === "MultiExtruder" ? "MultiExtruder" : physical > 1 || counts.swapsAsTools ? "MultiAsSingle" : "SingleExtruder";
  return { plate: { mode, items: out }, counts, notes };
}

// Height bands and mesh modifiers share these reviewed shell/infill meanings.
// Other cross-family options remain omissions reported to the caller.
const RANGE_COUNTS = new Set(['wall_loops', 'top_shell_layers', 'bottom_shell_layers']);
const RANGE_DENSITIES = new Set(['sparse_infill_density', 'skin_infill_density', 'skeleton_infill_density', 'infill_wall_overlap']);
const RANGE_LENGTHS = new Set(['sparse_infill_anchor', 'sparse_infill_anchor_max', 'prusa_infill_overlap_mm']);
const RANGE_PATTERNS = new Set(['sparse_infill_pattern', 'top_surface_pattern', 'bottom_surface_pattern', 'internal_solid_infill_pattern']);

function crossFamilyRangeSettings(settings, target, left) {
  const selected = {};
  for (const [key, value] of Object.entries(normaliseVolumeSettings(settings))) {
    if (key === 'extruder' || key === 'layer_height') continue;
    const count = RANGE_COUNTS.has(key), density = RANGE_DENSITIES.has(key);
    const length = RANGE_LENGTHS.has(key), pattern = RANGE_PATTERNS.has(key);
    if (!count && !density && !length && !pattern) { left.add(key); continue; }
    const number = Number(String(value).replace(/%$/, ''));
    const valid = pattern ? /^[a-z0-9_-]{1,40}$/i.test(String(value))
      : count ? /^\d+$/.test(String(value)) && number <= 1000
      : /^\d+(?:\.\d+)?%?$/.test(String(value)) && number <= (density ? 100 : 10000);
    if (!valid) throw Error(`Cannot preserve height-range setting ${key}=${value}.`);
    selected[key] = value;
  }
  return exportVolumeSettings(selected, target);
}

export function planLayerRanges(ranges, { mapping = {}, sourceKind = "bambu", target = "bambu" } = {}) {
  const same = family(sourceKind) === family(target), left = new Set();
  const out = [];
  for (const range of ranges || []) {
    const options = same ? {} : crossFamilyRangeSettings(range.options, target, left);
    for (const [key, value] of Object.entries(range.options)) {
      if (key === "extruder") {
        const source = Number(value);
        options.extruder = String(source > 0 ? Number(mapping[source] ?? source) : 0);
      } else if (key === "layer_height" || same) options[key] = value;
    }
    // Both slicers expect every range to say these two.
    if (!("extruder" in options)) options.extruder = "0";
    out.push({ min: range.min, max: range.max, options });
  }
  return { ranges: out, left: [...left].sort() };
}

export function writeLayerActions(target, plate) {
  const prusa = target === "prusa";
  const lines = plate.items.map((item) => {
    const gcode = item.type === TOOL_CHANGE ? "tool_change" : item.type === COLOUR_CHANGE && prusa ? "M600"
      : item.type === PAUSE && prusa ? "M601" : item.type === CUSTOM ? item.extra : "";
    return `<${prusa ? "code print_z" : "layer top_z"}="${trim(item.z)}" type="${item.type}" extruder="${item.extruder}"`
      + ` color="${escape(item.color)}" extra="${escape(item.extra)}" gcode="${escape(gcode)}"/>`;
  });
  const mode = `<mode value="${plate.mode}"/>`;
  if (prusa) return `${HEADER}<custom_gcodes_per_print_z>\n${lines.join("\n")}\n${mode}\n</custom_gcodes_per_print_z>\n`;
  return `${HEADER}<custom_gcodes_per_layer>\n<plate>\n<plate_info id="1"/>\n${lines.join("\n")}\n${mode}\n</plate>\n</custom_gcodes_per_layer>\n`;
}

// `objects` is [{index, ranges}], index being the 1-based place in the output's model list.
export function writeLayerRanges(objects) {
  const body = objects.map(({ index, ranges }) => ` <object id="${index}">\n`
    + ranges.map((range) => `  <range min_z="${trim(range.min)}" max_z="${trim(range.max)}">\n`
      + Object.entries(range.options).map(([key, value]) =>
        `   <option opt_key="${escape(key)}">${escape(value)}</option>\n`).join("")
      + "  </range>\n").join("")
    + " </object>\n").join("");
  return `${HEADER}<objects>\n${body}</objects>\n`;
}
