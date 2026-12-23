// Materialize the suggested direction before preview. Never rewrite an approved cut at render time.
import { join } from 'node:path';
import { readJson, writeJson } from '../util/fs.mjs';
import { chosen, creativeProblems, selectedLayers } from './motion-creative.mjs';
import { comparableResults } from './motion-feedback.mjs';
import { prepareCaptions } from './motion-captions.mjs';
import { nativeBeat } from './motion-beats.mjs';
import { proofLayers, titleLayer } from './motion-art.mjs';

const hand = list => (list ?? []).filter(item => !item.dandelion_auto);
const firstPhrase = s => {
  const words = String(s ?? '').trim().split(/\s+/);
  let out = '';
  for (const word of words.slice(0, 5)) {
    if (out && (out + ' ' + word).length > 23) break;
    out = (out + ' ' + word).trim();
  }
  return out;
};
const cue = { chart: 'tick', object: 'swish', ui: 'click', demo: 'shutter', diagram: 'pop', text: 'stamp' };
const revision = item => ({ ...item, dandelion_auto: true });

async function chooseVariant(root, project) {
  const file = join(root, 'projects', '.dandelion-directions.json');
  const recent = (await readJson(file)) ?? [];
  const known = recent.find(row => row.project === project);
  if (known) return known.variant;
  const variant = [0, 1, 2].find(id => !recent.slice(0, 2).some(r => r.variant === id)) ?? 0;
  await writeJson(file, [{ project, variant }, ...recent].slice(0, 24));
  return variant;
}

function animateShots(board, timeline, beats, variant, findings, log) {
  let transitionAt = -10, soundAt = -10;
  for (const [i, shot] of board.shots.entries()) {
    const selected = chosen(shot);
    if (!selected) continue;
    const at = timeline?.shots[i]?.start ?? beats[i]?.at;
    if (!Number.isFinite(at)) continue;
    const beat = beats.find(b => Math.abs(b.at - at) <= .55);
    const focus = findings.some(t => Math.abs(t - at) <= 1.55);
    if (shot.transition?.dandelion_auto) shot.transition = undefined;
    if (i > 0 && board.theme === 'modern' && !shot.transition && board.shader_transitions !== false &&
        at - transitionAt > 5 && beat && (focus || ['chart','diagram','demo','ui'].includes(beat.kind))) {
      shot.transition = revision({ name: ['strip_wipe', 'slot_open', 'card_punch'][variant], seconds: .36 });
      transitionAt = at;
      log.push('Reveal the ' + beat.kind + ' at ' + at.toFixed(2) + 's with ' + shot.transition.name + '.');
    }
    shot.sounds = hand(shot.sounds);
    if (!board.autoSounds || shot.sounds.length || !beat || at - soundAt < 1.2 || (board.sounds ?? []).some(s => Math.abs(s.at - at) < .65)) continue;
    const name = beat.sound === undefined ? cue[beat.kind] : beat.sound?.cue;
    if (name) {
      shot.sounds.push(revision({ name, gain: -23, at: i ? .37 : .08 }));
      soundAt = at;
    }
  }
}

function animateFootage(board, beats, duration, findings, log) {
  const layouts = hand(board.layouts), zooms = hand(board.zooms);
  board.layouts = [...layouts];
  board.zooms = [...zooms];
  // Give a real screen insert breathing room, then cut back to the whole speaker.
  if (!layouts.length) for (const [i, b] of beats.entries()) {
    if (!b.proof) continue;
    const end = beats[i + 1]?.at ?? duration;
    if (!beats[i - 1]?.proof) board.layouts.push(revision({ at: b.at, to: 'bottom', focus: board.dandelion_no_face ? 0 : 1, ramp: b.at ? .24 : 0, backdrop: '#171521', sound: null }));
    if (end < duration && !beats[i + 1]?.proof) board.layouts.push(revision({ at: end, to: 'full', ramp: .26 }));
  }
  if (board.dandelion_no_face || layouts.length || zooms.length) return;
  let previous = -5;
  for (const [i, b] of beats.entries()) {
    const end = beats[i + 1]?.at ?? duration;
    if (b.proof || end - b.at < .9 || b.at - previous < 4) continue;
    const focus = findings.some(t => t >= b.at && t < end);
    if (i && b.kind !== 'talk' && !focus) continue;
    board.zooms.push(revision({ start: b.at, end, scale: focus ? 1.115 : 1.075, ramp: .24 }));
    log.push('Tighten framing on the speaker at ' + b.at.toFixed(2) + 's.');
    previous = b.at;
  }
}

export async function directStoryboard(root, dir, project, input, timeline, run) {
  const board = structuredClone(input);
  await prepareCaptions(root, board, timeline);
  const beats = board.visual_plan?.beats ?? [];
  if (!Array.isArray(beats)) throw new Error('Use an array for visual_plan.beats.');
  if (beats.length) board.plan = 'plan.json';
  const { duration } = selectedLayers(board, timeline);
  const log = [];
  const feedback = await comparableResults(root, project, board.audience, duration);
  const findings = feedback?.review_at ?? [];
  if (board.creative_mode === 'calm') {
    board.visuals = 'minimal';
    board.autoSounds ??= false;
  }
  if (beats.length && board.creative_mode !== 'calm') {
    const variant = await chooseVariant(root, project);
    board.autoSounds ??= !board.sounds?.length;
    const opening = beats[0];
    const first = chosen(board.shots?.[0] ?? {});
    if (first?.overlay) first.overlay = hand([first.overlay].flat());
    if (board.footage) {
      for (const b of beats) if (board.overlays?.some(o => (o.dandelion_title || o.dandelion_native) && o.dandelion_auto && o.start === b.at && o.piece === b.piece)) b.piece = undefined;
      board.overlays = hand(board.overlays);
    }
    const wantsTitle = board.hook_text !== false && !opening.proof && (board.hook_text ||
      (first && !first.overlay?.length) || (board.footage && opening.kind === 'text' && !board.overlays.some(l => l.start <= .55)));
    if (wantsTitle) {
      const phrase = board.hook_text || firstPhrase(opening.said);
      const layer = await titleLayer(dir, project, phrase, variant);
      if (layer) {
        layer.props.pop = 0;
        if (first) first.overlay = [...(first.overlay ?? []), layer];
        else if (board.footage) {
          board.overlays.push({ ...layer, start: 0, end: Math.min(2.1, beats[1]?.at ?? duration) });
          if (opening.kind === 'text' && !opening.piece) opening.piece = layer.piece;
        }
        log.push('Open on the source phrase "' + phrase + '". Inspect its position at phone size.');
      } else log.push('Choose a supported short hook or design the first frame manually.');
    }
    if (board.footage) {
      const faces = await readJson(join(dir, 'faces.json'));
      for (const [i, beat] of beats.entries()) {
        const end = beats[i + 1]?.at ?? duration;
        const occupied = board.overlays.some(o => o.start < end && o.end > beat.at);
        const native = !occupied && nativeBeat(beat, end, board.theme, faces?.track, timeline?.words);
        if (native) {
          board.overlays.push(native);
          beat.piece = native.piece;
          log.push('Show ' + native.piece + ' for "' + beat.said + '" at ' + beat.at + 's. Check the words, timing and face clearance.');
        } else if (beat.proof) {
          if (!(beat.at >= 0 && end > beat.at && end <= duration)) throw new Error('Check proof timing against the cut.');
          const layers = await proofLayers(dir, project, beat.proof, { start: beat.at, end }, run);
          beat.piece = layers[0].piece;
          board.overlays.push(...layers);
          log.push('Show the attached ' + (beat.proof.focus ? 'detail' : 'media') + ' at ' + beat.at + 's.');
        } else if (!occupied && beat.kind === 'text' && !beat.piece && i && end - beat.at >= 1) {
          const layer = await titleLayer(dir, project, beat.label || firstPhrase(beat.said), (variant + i) % 3);
          if (layer) {
            board.overlays.push({ ...layer, start: beat.at, end });
            beat.piece = layer.piece;
            log.push('Fill the missing text cue at ' + beat.at + 's. Confirm the phrase against the recording.');
          }
        }
      }
      for (const b of beats) {
        if (!b.sound || !Object.hasOwn(b.sound, 'cue')) continue;
        const hit = board.overlays.find(o => o.piece === b.piece && o.start === b.at);
        if (hit && hit.sound === undefined) hit.sound = b.sound.cue;
      }
      board.overlays.sort((a,b) => a.start - b.start);
      animateFootage(board, beats, duration, findings, log);
    } else if (board.shots) {
      board.lead ??= 0;
      if (beats.some(b => b.proof)) throw new Error('Use proof with recorded footage. For a narrated shot, place the attached picture directly in its candidate overlay.');
      animateShots(board, timeline, beats, variant, findings, log);
    }
  }
  const problems = creativeProblems(board, timeline);
  return { board, direction: { changes: log, feedback, revision_needed: problems, ready_for_check: !problems.length } };
}
