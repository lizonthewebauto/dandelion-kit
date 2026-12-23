// Judge the layers on screen. A tag in the plan cannot turn a line into an app demo.
const trim = piece => String(piece).split('/').at(-1) ?? '';
const marks = /^(?:underline-sweep|mark-circle|mark-arrow|callout-line|arrow-path|guides|frame-counter|beat-bars|letterbox|rule-caption)$/;
const labels = /^(?:label-tabs|big-word|slot-word|strip-word|ghost-stack|keyword-slam|hook-field|payoff-word|grotesk-stack|tag|credit)$/;

export function visualFamily(layer) {
  const name = trim(layer.piece);
  if (marks.test(name) || /scrim|backdrop/.test(name)) return 'mark';
  if (layer.dandelion_title || /^text\//.test(layer.piece) || labels.test(name)) return 'title';
  return name;
}

function frameAt(layouts, at) {
  let frame;
  for (const k of layouts) if (k.at <= at && (!frame || k.at >= frame.at)) frame = k;
  if (!frame) return 'full';
  // A custom clip rectangle overrides the name of the layout preset.
  if (frame.width < 972 || frame.height < 1728) return frame.y >= 320 ? 'lower inset' : 'inset';
  return frame.to || 'full';
}

// Keep coherent builds together. A new label, colour or 10px offset is not a new composition.
export function compositionProblems(board, layers) {
  if (board.creative_mode === 'calm') return [];
  const beats = board.visual_plan?.beats ?? [];
  const layouts = board.layouts ?? [];
  const issues = [];
  let run = 0, inset = 0, last = '', since = 0, insetStart = 0;
  for (const [i, b] of beats.entries()) {
    const end = beats[i + 1]?.at ?? board.footage?.duration ?? Infinity;
    const on = layers.filter(l => l.start < end && l.end > b.at && visualFamily(l) !== 'mark');
    const newLayers = on.filter(l => l.start >= b.at - .15 && l.start < end);
    const frame = frameAt(layouts, Math.min(end - .01, b.at + .3));
    const titleOnly = on.length && on.every(l => visualFamily(l) === 'title');
    const held = on.some(l => l.start < b.at - .15 && visualFamily(l) !== 'title');
    const format = titleOnly ? frame + ':' + on.map(l => l.dandelion_title ? 'flat' : trim(l.piece)).sort().join('/') : '';
    if (!format || !newLayers.length || format !== last) {
      run = 0;
      since = b.at;
    }
    if (format && newLayers.length && ++run === 3) {
      issues.push('From ' + since + 's the same title layout repeats. Let the speaker carry the turn or show the claim with a real comparison, example or demonstration.');
    }
    last = format;
    // A continuous proof sequence is one scene, including the mark and crop.
    const rail = (frame === 'lower inset' || frame === 'bottom') && !held && newLayers.some(l => visualFamily(l) === 'title');
    if (!rail) inset = 0;
    else {
      if (!inset) insetStart = b.at;
      if (++inset === 3) issues.push('From ' + insetStart + 's the speaker stays in the same lower box beneath changing titles. Return to full frame between inserts or let a key example take the screen.');
    }
  }
  return issues;
}
