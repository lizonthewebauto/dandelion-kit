import { join } from 'node:path';
import { readJson } from '../util/fs.mjs';

/** @param {any} board @param {any} [timeline] */
export function hasDialogue(board, timeline = undefined) {
  return Boolean(timeline?.words?.length || board.shots?.some(s => s.narration?.trim()) ||
    (board.footage && board.noVoice !== true));
}

// Change the proposed board only, before either editor previews or approves it.
// The pinned footage player uses the first matching span. Its ink tabs wipe in
// one word at a time, so the first frames of a short word can be entirely blank.
/** @param {string} root @param {any} board @param {any} [timeline] */
export async function prepareCaptions(root, board, timeline = undefined) {
  if (!hasDialogue(board, timeline)) return;
  const theme = board.theme ?? 'editorial';
  const missing = !board.captions;
  if (missing && typeof theme === 'string' && /^[a-z0-9-]+$/.test(theme)) {
    const catalog = await readJson(join(root, 'library/themes', theme, 'captions/catalog.json'));
    const styles = catalog?.items ?? [];
    board.captions = ['modern','tech'].includes(theme) ? (board.footage ? 'ink-tab' : 'block') :
      theme === 'fashion' ? 'outline-pop' : (styles.find(s => s.backed) ?? styles[0])?.id ?? 'box';
  }
  // Profile captions fade up from zero at each phrase. Keep the profile's
  // other settings, but let a steady native caption style draw the words.
  const profile = typeof board.style === 'string' || board.style?.captions;
  if (board.shots) {
    board.lead ??= 0;
    if (board.style?.captions) delete board.style.captions;
  }
  const spans = board.captionTrack ?? [];
  const hidden = spans.some(s => s.hide);
  if (hidden) {
    board.captionTrack = spans.filter(s => {
      if (!s.hide) return true;
      delete s.hide;
      return s.style || s.dy || s.tone;
    });
  }
  const duration = board.footage?.duration;
  if (!(duration > 0)) return;
  const wipes = ['ink-tab','coal-tab','letter-stagger'];
  const steady = { theme: 'fashion', style: 'outline-pop', profile: false };
  const track = board.captionTrack ?? [];
  const fill = missing || hidden || profile || wipes.includes(board.captions);
  let at = 0;
  // Preserve authored spans and placement. Fill only uncovered time.
  for (const span of [...track].sort((a,b) => a.start - b.start)) {
    if (fill && span.start > at) track.push({ start: at, end: span.start, ...steady });
    if (wipes.includes(span.style) || (fill && !span.style)) Object.assign(span, steady);
    else if (profile) span.profile = false;
    at = Math.max(at, span.end);
  }
  if (fill && at < duration) track.push({ start: at, end: duration, ...steady });
  if (track.length) board.captionTrack = track;
}

const clean = word => word.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function overlaps([l,t,r,b], [x,y,u,v]) {
  const area = Math.max(0, Math.min(r,u) - Math.max(l,x)) * Math.max(0, Math.min(b,v) - Math.max(t,y));
  return area > .15 * Math.max(1, (u-x)*(v-y));
}

// Native QA exempts hidden spans, skips placement on cutaways and allows a
// grace period at word starts. Check the actual sampled layout in those cases too.
export function captionProblems(layout, expected = false) {
  const words = layout?.words;
  if (!words?.length) return expected ? ['Missing timed words. Check the transcript before delivery.'] : [];
  const { W, H, frames, fps } = layout;
  if (!layout.captions || !frames?.length || !(W > 0 && H > 0 && fps > 0)) return ['Missing caption layout. Rebuild with visible captions.'];
  if (frames.some((f, n) => !Number.isFinite(f.t) || Math.abs(f.t * fps - n) >= .5)) {
    return ['Missing caption frames. Rebuild the complete layout before delivery.'];
  }
  const errors = new Map();
  let i = 0;
  for (const f of frames) {
    while (i + 1 < words.length && words[i + 1][1] <= f.t) i++;
    const [word, start, end] = words[i], next = words[i + 1];
    // The native phrase holds up to 600 ms. Leave longer silences alone.
    if (f.t < start || (f.t >= end && (!next || next[1] - end > .600001))) continue;
    const cap = f.caption;
    let issue;
    if (f.hidden || !cap?.text?.trim() || !cap.runs?.length || !cap.rect) issue = 'missing';
    else if (f.t < end && clean(word) && !cap.text.split(/\s+/).some(token => clean(token) === clean(word))) issue = 'out of sync';
    else if (!(cap.font * 360 / W >= 11)) issue = 'too small';
    else {
      const [l,t,r,b] = cap.rect;
      // The native vertical phone safe zone, with its six-pixel tolerance.
      if (W < H && (l < W*29/1080 || t < H*214/1920 || b > H*1666/1920 ||
          r > W*(b > H*1160/1920 ? 951 : 1051)/1080)) issue = 'outside the phone safe zone';
      else if (f.texts?.some(text => text[3] && overlaps(cap.rect, text[3]))) issue = 'covering graphic text';
    }
    if (issue && !errors.has(issue)) errors.set(issue, f.t);
  }
  if (frames.length / fps + 1e-6 < words.at(-1)[2]) errors.set('cut off', words.at(-1)[1]);
  return [...errors].map(([issue,t]) => 'Caption ' + issue + ' at ' + t.toFixed(2) + 's. Keep the spoken line visible and move any competing graphic.');
}
