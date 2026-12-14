// What the original file asks the printer to do, as short tags for the Model step.
//
// A model arrives with its designer's print settings: whether supports are on, the layer
// height, a brim, pauses and so on. They matter before any colour decision (a file with
// supports off does not need a slot kept for a support material), and until now they were
// only visible deep in the export options.

const on = value => ['1', 'true'].includes(String(value ?? '').trim().toLowerCase());
const number = value => { const n = parseFloat(String(value ?? '').replace('%', '')); return Number.isFinite(n) ? n : null; };
const tidy = value => String(value ?? '').replace(/[_()]/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * @param source {settings, supportsPainted, negativeVolumes, customLayerActions, printer, objectSettings}
 * @returns [{id, label, detail, tone}] where tone is 'alert' (something the print relies on)
 *          or 'info'. An empty list when the file states nothing.
 */
export function sourceTags(source = {}) {
  const s = source.settings || {}, tags = [], add = (id, label, detail, tone = 'info') => tags.push({ id, label, detail, tone });
  // Supports: the file's own switch, plus enforcers painted on the model.
  const supportStated = s.enable_support !== undefined && s.enable_support !== null && s.enable_support !== '';
  const prusa = s.support_material !== undefined ? on(s.support_material) : null;
  const supports = supportStated ? on(s.enable_support) : prusa;
  if (source.supportsPainted) add('supports', 'Painted supports', 'The model has support areas painted on it. They only print with supports switched on.', 'alert');
  else if (supports === true) add('supports', `Supports on${s.support_type ? ` · ${tidy(s.support_type).split(' ')[0]}` : ''}`, 'The file was saved with supports switched on.', 'alert');
  else if (supports === false) add('supports', 'No supports', 'The file was saved with supports off: the designer meant it to print without them.');
  const layer = number(s.layer_height);
  if (layer) add('layer', `${layer} mm layers`, 'The layer height the file was saved with.');
  const raft = number(s.raft_layers);
  if (raft > 0) add('raft', `Raft · ${raft} layer${raft === 1 ? '' : 's'}`, 'The file prints on a raft.', 'alert');
  const brim = String(s.brim_type ?? '').toLowerCase(), brimWidth = number(s.brim_width);
  if (brim && !['no_brim', 'auto_brim'].includes(brim)) add('brim', `Brim${brimWidth ? ` · ${brimWidth} mm` : ''}`, 'The file adds a brim round the model.', 'alert');
  const infill = number(s.sparse_infill_density ?? s.fill_density);
  if (infill !== null) add('infill', `${infill}% infill`, 'The infill density the file was saved with.');
  const walls = number(s.wall_loops ?? s.perimeters);
  if (walls) add('walls', `${walls} wall${walls === 1 ? '' : 's'}`, 'The number of walls the file was saved with.');
  if (s.ironing_type && !/^no /i.test(String(s.ironing_type))) add('ironing', 'Ironing', 'Top surfaces are ironed smooth.', 'alert');
  if (s.fuzzy_skin && String(s.fuzzy_skin).toLowerCase() !== 'none') add('fuzzy', 'Fuzzy skin', 'The surface is given a rough texture.', 'alert');
  if (source.customLayerActions) add('pauses', 'Pauses or layer actions', 'The file carries pauses, colour changes or custom commands at set heights. Pauses, colour changes and tool changes are carried over; custom G-code is left out.', 'alert');
  if (source.filamentModifiers > 0) add('modifier', 'Colour set by a modifier', 'Part of the model, such as a logo, takes its colour from a modifier volume instead of paint. The preview shows it face by face, so its edge can look stepped; the slicer draws the exact boundary.');
  if (source.negativeVolumes) add('cutouts', 'Cut-out parts', 'Some parts subtract from the model instead of adding to it.', 'alert');
  const own = (source.objectSettings || []).length;
  if (own) add('objects', `${own} object${own === 1 ? '' : 's'} with own settings`, 'Some objects override the file-wide print settings.');
  if (source.printer) add('printer', `Made for ${tidy(source.printer).replace(/\s+0\.\d+\s*nozzle$/i, '')}`, 'The printer the file was last saved for.');
  return tags;
}
