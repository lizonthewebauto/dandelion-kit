import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { detectFfmpeg } from '../media/ffmpeg.mjs';
import { captionProblems, hasDialogue } from './motion-captions.mjs';
import { chosen } from './motion-creative.mjs';
import { writeJson } from '../util/fs.mjs';

// Decode actual output, including t=0. Ignore the lower caption band for motion.
export function inspectFrames(frames, layout, calm = false, charts = new Set()) {
  const errors = [], width = 96, size = width * 128;
  if (frames.length < size || frames.length % size) throw new Error('Could not decode complete pictures for the final review.');
  const first = [...frames.subarray(0, size)].sort((a,b) => a-b);
  const contrast = first[Math.floor(first.length * .995)] - first[Math.floor(first.length * .005)];
  if (contrast < 24) errors.push('The first frame is almost blank. Put a visible hook or a real picture on frame zero and recheck.');
  if (!calm) {
    let last = 0;
    for (let i = 1; i < frames.length / size; i++) {
      let d = 0;
      for (let j = i * size; j < (i + 1) * size; j++) d += Math.abs(frames[j] - frames[j - size]);
      if (d / size > 1.75) last = i;
      if (i - last === 14) errors.push('The image holds from ' + (last / 4).toFixed(2) + 's for over three seconds. Reveal an additional detail, cut closer or shorten the hold.');
    }
  }
  const labels = inspectLabels(layout, charts);
  return { first_frame_luma_range: contrast, samples: frames.length / size, measured_labels: labels.count,
    revision_needed: [...errors, ...labels.issues].slice(0, 12) };
}

// Measure the largest visible size so a small entrance can grow to a readable label.
function inspectLabels(layout, charts) {
  const errors = [], seen = new Map();
  if (!layout?.frames?.length || !layout.W) throw new Error('Missing layout report. Check text placement and rebuild.');
  for (const f of layout.frames) for (const [label, text, px] of f.texts ?? []) {
    if (String(text).trim().length < 2 || !Number.isFinite(px)) continue;
    // The modern D3 template burns an ornamental running timecode into its bottom right corner.
    // Exclude that exact decoration only. Axis labels, numbers and authored captions still count.
    if (charts.has(label) && /^\d\d:\d\d:\d\d$/.test(text)) continue;
    const key = JSON.stringify([label, text]);
    if ((seen.get(key)?.px ?? -1) < px) seen.set(key, { px, label, text, at: f.t });
  }
  const tiny = new Set();
  for (const s of seen.values()) if (s.px * 360 / layout.W < 11 && !tiny.has(s.label)) {
    tiny.add(s.label);
    errors.push(s.at.toFixed(2) + 's ' + s.label + ' shows small type "' + s.text.slice(0, 42) + '". Enlarge it or use a cropped detail and remove the small duplicate.');
  }
  return { count: seen.size, issues: errors };
}

function chartLabels(board) {
  return new Set((board.shots ?? []).filter(s => board.theme === 'modern' && chosen(s)?.visual?.piece?.startsWith('d3/')).map(s => s.id));
}

// MCP hides multiline exceptions. Keep the full report on disk and show the first fix in chat.
function requireClear(issues, message) {
  if (!issues.length) return;
  const first = issues[0].replace(/\s+/g, ' ').trim().slice(0, 260);
  throw new Error(message + ' ' + first + (issues.length > 1 ? ' Plus ' + (issues.length - 1) + ' more.' : ''));
}

export function checkPreviewLayout(layout, board) {
  const issues = captionProblems(layout, hasDialogue(board));
  issues.push(...inspectLabels(layout, chartLabels(board)).issues);
  requireClear(issues, 'Fix the preview before approval.');
}

export async function inspectMaster(dir, board, hash) {
  const output = join(dir, 'out');
  const ffmpeg = await detectFfmpeg();
  const result = spawnSync(ffmpeg.path ?? 'ffmpeg', ['-v','error','-i',join(output,'cut.mp4'),'-an','-vf','fps=4:start_time=0:round=up,scale=96:172,crop=96:128:0:0,format=gray','-f','rawvideo','pipe:1'],
    { windowsHide: true, timeout: 600000, maxBuffer: 128 * 1024 * 1024 });
  if (result.status !== 0) throw new Error('Could not inspect the full video. ' + (result.error?.message ?? String(result.stderr).slice(-350)));
  const layout = JSON.parse(await readFile(join(output, 'layout.json'), 'utf8'));
  const qa = JSON.parse(await readFile(join(output, 'qa.json'), 'utf8'));
  const charts = chartLabels(board);
  const review = { hash, duration: qa.duration, ...inspectFrames(result.stdout, layout, board.creative_mode === 'calm', charts) };
  review.revision_needed.push(...captionProblems(layout, hasDialogue(board)));
  if (qa.status !== 'PASS') review.revision_needed.push('Address the output audit before delivery.');
  await writeJson(join(output,'dandelion-review-' + hash + '.json'), review);
  requireClear(review.revision_needed, 'Review the retained master. Save a revision and get fresh approval before delivery.');
  return review;
}
