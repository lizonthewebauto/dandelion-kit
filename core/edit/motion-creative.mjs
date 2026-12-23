// Keep this check on the rendered selection, never on the candidate pool.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { calendarWords } from './motion-beats.mjs';
import { hasDialogue } from './motion-captions.mjs';
import { compositionProblems, visualFamily } from './motion-composition.mjs';
import { pathToFileURL } from 'node:url';

const pictures = ['ui', 'diagram', 'chart', 'object', 'demo'];
const kinds = ['footage', ...pictures, 'text', 'talk'];
const fingerprint = v => JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);

export function chosen(shot) {
  const pool = shot.candidates ?? [];
  return Number.isInteger(shot.pick) && pool[shot.pick]?.status === 'usable'
    ? pool[shot.pick] : pool.find(c => c.status === 'usable');
}

// The production check uses the same pinned selector, voice durations and cuts as the player.
export async function resolveTimeline(root, dir, board) {
  if (board.footage) {
    const words = join(dir, 'words.json');
    return existsSync(words) ? JSON.parse(readFileSync(words, 'utf8')) : undefined;
  }
  if (!board.shots?.length || board.shots.some(s => !s.candidates?.length)) return;
  const src = join(root, 'pipeline/timeline.js');
  if (!existsSync(src)) return;
  const { buildTimeline } = await import(pathToFileURL(src).href);
  const file = join(dir, 'voice/voice.json');
  return buildTimeline(board, 'all', existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
}

/** @param {any} board @param {any} [timeline] */
export function selectedLayers(board, timeline = undefined) {
  if (board.footage) return { duration: board.footage.duration, layers: board.overlays ?? [] };
  let duration = 0;
  const layers = (board.shots ?? []).flatMap((shot, i) => {
    const start = duration;
    duration = timeline?.shots[i]?.end ?? (start + (shot.duration ?? Math.max(1.5, String(shot.narration ?? '').trim().split(/\s+/).length * 60 / (board.wordsPerMinute || 160) + .4)));
    const c = chosen(shot);
    return [c?.background, c?.visual, c?.overlay].flat().filter(x => x?.piece).map(x => ({ ...x, start, end: duration }));
  });
  return { duration, layers };
}

function cuesFor(layer) {
  const p = layer.props ?? {};
  const times = [p.typeAt, p.sendAt, p.postAt, p.pressAt, p.cutAt, p.sortAt, p.bAt, p.swapAt, p.note?.at];
  // These shared pieces start their movement at start-offset on the piece clock.
  const cue = layer.start - (layer.offset ?? 0);
  if (layer.piece === 'overlays/stat-card' && typeof p.value === 'string') times.push(1.35);
  if (layer.piece === 'overlays/venn-overlap' && p.mid) times.push(cue + 1.4);
  if (Array.isArray(p.times)) times.push(...p.times);
  for (const list of [p.lines, p.rows, p.items, p.clips]) if (Array.isArray(list)) times.push(...list.map(v => v?.at));
  return [layer.start, ...times.filter(Number.isFinite).map(t => t + layer.start - (layer.offset ?? 0))
    .filter(t => t > layer.start && t < layer.end)];
}

/** @param {any} board @param {any} [timeline] */
export function creativeProblems(board, timeline = undefined) {
  const beats = board.visual_plan?.beats;
  if (!Array.isArray(beats) || !beats.length) return ['Write visual_plan.beats from the actual words before choosing graphics.'];
  const problems = [];
  const { duration, layers } = selectedLayers(board, timeline);
  if (!Number.isFinite(duration) || duration <= 0) problems.push('Give the cut a valid running time.');
  for (const [i, beat] of beats.entries()) {
    if (![beat.said, beat.idea, beat.visual].every(s => typeof s === 'string' && s.trim()) || !Number.isFinite(beat.at)) problems.push('Visual beat ' + (i + 1) + ' needs said, idea, visual and at in seconds.');
    if (!kinds.includes(beat.kind) || beat.at < 0 || beat.at >= duration || (i > 0 && beat.at <= beats[i - 1].at)) problems.push('Check the kind and timing of beat ' + (i + 1) + ' against the cut.');
  }
  if (Array.isArray(timeline?.words) && timeline.words.length) {
    const clean = text => String(text).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    for (const [i, b] of beats.entries()) {
      const end = beats[i + 1]?.at ?? duration;
      const said = clean(calendarWords(b.said));
      const nearby = timeline.words.filter(w => w.end >= b.at - .65 && w.start <= end + .65);
      const actual = clean(calendarWords(nearby.map(w => w.text).join(' ')));
      if (said && !actual.includes(said)) problems.push('At ' + b.at + 's quote the actual spoken phrase in said or retime the picture to that phrase.');
    }
  }
  if (!board.footage) for (const [i, shot] of (board.shots ?? []).entries()) {
    if (!chosen(shot)) problems.push('Choose a usable candidate for shot ' + (i + 1) + '.');
  }
  const calm = board.creative_mode === 'calm';
  const graphics = layers.filter(l => l.piece && !/scrim|backdrop/.test(l.piece) && l.start >= 0 && l.start < duration && l.end > l.start);
  for (const g of graphics) {
    if (g.piece === 'three/panel-ring' && !g.props?.images?.some(Boolean) && !g.props?.word?.trim()) problems.push('Give the 3D ring real panels or a meaningful focal word.');
    if (g.piece === 'overlays/picture-pop' && !g.props?.src) problems.push('Attach the real picture for ' + g.start + 's. A placeholder cannot stand in for proof.');
    if (g.piece === 'overlays/clip-cards' && !g.props?.clips?.some(c => c.src)) problems.push('Choose a real video for the card at ' + g.start + 's.');
  }
  if (calm) return problems;
  problems.push(...compositionProblems(board, graphics));
  const changes = [];
  let last;
  for (const start of [...new Set(graphics.map(g => g.start))].sort((a,b) => a-b)) {
    const group = graphics.filter(g => g.start === start);
    const sig = fingerprint(group.map(g => [g.piece, g.props]));
    if (last === sig) {
      problems.push(start.toFixed(1) + 's repeats the same picture. Replace it with the next step, a detail or a real example.');
      continue;
    }
    last = sig;
    for (const g of group) changes.push(...cuesFor(g));
  }
  const distinct = [];
  for (const t of changes.sort((a,b) => a-b)) if (!distinct.length || t - distinct.at(-1) > .15) distinct.push(t);
  if (duration >= 8 && distinct.length < 3) problems.push('Use at least three meaningful visual moments in this video. Captions and zooms alone are not enough.');
  if (!(distinct[0] <= 1)) problems.push('Give the first second a designed opening, timed to the actual hook.');
  if (beats.length >= 6 && new Set(beats.map(b => b.kind)).size < 3) problems.push('Use at least three visual kinds, such as text, picture and talk.');
  let pictureCount = 0;
  for (const [i, b] of beats.entries()) {
    if (b.kind === 'talk') continue;
    // A delayed answer is timed to the word, not the start of the question.
    const reveal = g => g.piece === 'overlays/slot-word' && g.start >= b.at && g.start < (beats[i + 1]?.at ?? duration) &&
      timeline?.words?.some(w => Math.abs(w.start - g.start - .18) < .05 &&
        w.text.replace(/[.!?,;:]+$/, '').toLowerCase() === g.props?.word?.toLowerCase());
    const match = graphics.find(g => g.piece === b.piece && g.end > b.at &&
      (cuesFor(g).some(t => Math.abs(t - b.at) <= .55) || reveal(g)));
    if (!match) problems.push('At ' + b.at + 's the selected cut needs ' + (b.piece || 'a matching piece') + '. Place it or time an internal cue to those words.');
    else if (pictures.includes(b.kind)) {
      if (['mark', 'title'].includes(visualFamily(match))) problems.push('At ' + b.at + 's a label or mark alone cannot show the promised ' + b.kind + '. Point to the actual picture or mark this as text.');
      else pictureCount++;
    }
  }
  if (beats.length >= 4 && pictureCount < Math.ceil(beats.length / 3)) problems.push('At least a third of the beats need a picture that explains the idea. Use diagrams, objects, comparisons or real proof.');
  const authored = board.footage ? [...(board.layouts ?? []).map(k => k.at), ...(board.zooms ?? []).map(k => k.start)] : [];
  for (const [name, list] of [['plan', beats.flatMap(b => [b.at, ...(Array.isArray(b.moments) ? b.moments.map(m => m.at) : [])])], ['selected cut', [...distinct, ...authored]]]) {
    const times = [0, ...list, duration].filter(t => Number.isFinite(t) && t >= 0 && t <= duration).sort((a,b) => a-b);
    for (let i = 1; i < times.length; i++) if (times[i] - times[i-1] > 3.2 + 1e-6) {
      problems.push('Add a new visual moment in the ' + name + ' between ' + times[i-1].toFixed(1) + ' and ' + times[i].toFixed(1) + ' seconds. Follow the spoken point or reveal an attached detail.');
    }
  }
  return problems;
}

export function requireCreativePlan(board, timeline = undefined) {
  const problems = creativeProblems(board, timeline);
  if (hasDialogue(board, timeline) && (!board.captions || board.captionTrack?.some(s => s.hide))) {
    problems.push('Save again and review the visible captions from the first word through the last, including cutaways.');
  }
  if (problems.length) throw new Error('This edit needs a stronger visual plan:\n' + problems.join('\n'));
}
