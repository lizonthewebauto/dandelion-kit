// Local observations only. Account labels and post IDs never go into public artifacts.
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { readJson, writeJson } from '../util/fs.mjs';

const digest = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const statsFile = root => join(root, 'projects', '.dandelion-observations.json');
const scopeFor = audience => [audience?.account, audience?.platform].every(v => typeof v === 'string' && v.trim())
  ? digest([audience.account.trim(), audience.platform.trim().toLowerCase()]) : null;

export async function recordFeedback(root, project, receipt, data) {
  const scope = scopeFor(data);
  if (!scope || !data?.post_id?.trim() || !data?.source?.trim() || !Number.isInteger(data.views) || data.views < 1 ||
      !Number.isFinite(data.average_watch_seconds) || data.average_watch_seconds < 0 ||
      (data.drop_seconds != null && !(Number.isFinite(data.drop_seconds) && data.drop_seconds >= 0 && data.drop_seconds < receipt.duration))) {
    throw new Error('Use measured platform analytics for one post. Include account, platform, post_id, source, views, average_watch_seconds and optionally drop_seconds.');
  }
  const file = statsFile(root);
  const prior = (await readJson(file)) ?? [];
  const post = digest([scope, data.post_id.trim()]);
  const row = { scope, post, project, hash: receipt.hash, duration: receipt.duration, source: data.source, views: data.views,
    watch: data.average_watch_seconds, drop: data.drop_seconds, recorded: new Date().toISOString() };
  await writeJson(file, [row, ...prior.filter(item => item.post !== post)].slice(0, 500));
  return { recorded: true, project, hash: receipt.hash, updated: prior.some(item => item.post === post) };
}

export async function comparableResults(root, project, audience, duration) {
  const scope = scopeFor(audience);
  if (!scope || !duration) return;
  const rows = (await readJson(statsFile(root))) ?? [];
  const seen = new Set();
  const sample = rows.filter(row => {
    if (row.project === project || row.scope !== scope || row.views < 100 ||
        Math.abs(row.duration / duration - 1) > .2 || seen.has(row.hash)) return false;
    seen.add(row.hash);
    return true;
  }).slice(0, 12);
  if (sample.length < 2) return { comparable_edits: sample.length, review_at: [] };
  const bins = new Map();
  for (const row of sample) if (Number.isFinite(row.drop)) {
    const bin = Math.floor(row.drop / row.duration * 10);
    bins.set(bin, (bins.get(bin) ?? 0) + 1);
  }
  const review_at = [...bins].filter(([, count]) => count >= Math.max(2, sample.length / 2))
    .map(([bin]) => +(duration * (bin + .5) / 10).toFixed(2));
  return { comparable_edits: sample.length,
    average_watch_seconds: +(sample.reduce((sum, r) => sum + r.watch, 0) / sample.length).toFixed(2),
    review_at, note: 'Reported dips repeat near these seconds in comparable edits. Inspect the argument and test a different reveal. No causal claim.' };
}
