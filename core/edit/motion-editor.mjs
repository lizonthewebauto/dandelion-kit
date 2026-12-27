// Dandelion's optional MIT motion editor. Never imports the private ATHENA editor.
import childProcess, { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { copyFile, lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join, relative, resolve, isAbsolute, sep } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { detectFfmpeg } from '../media/ffmpeg.mjs';
import { hashFile } from '../util/hash.mjs';
import { kitHome, writeJson } from '../util/fs.mjs';
import { requireCreativePlan, resolveTimeline } from './motion-creative.mjs';
import { directStoryboard } from './motion-director.mjs';
import { checkPreviewLayout, inspectMaster } from './motion-inspect.mjs';
import { recordFeedback } from './motion-feedback.mjs';
import { attachment } from './motion-art.mjs';
import { MOTION_GUIDE } from './motion-guide.mjs';
import { requireFreeSpace } from '../util/disk.mjs';

export const MOTION_COMMIT = 'e3e234cd48cd545a96ed61061bcf9731d7d590b7';
export const MOTION_SOURCE = 'https://github.com/blotato/contentskills.git';
export const MOTION_ACTIONS = Object.freeze(['status', 'library', 'guide', 'source', 'attach', 'prepare', 'read', 'save', 'check', 'sketch', 'approve', 'render', 'review', 'open_review', 'frames', 'voice', 'feedback']);
export const motionRoot = () => resolve(process.env.DANDELION_MOTION_ROOT || join(kitHome(), 'motion-editor', MOTION_COMMIT));
export const motionProjects = () => resolve(process.env.DANDELION_MOTION_PROJECTS || join(kitHome(), 'motion-projects'));

/** Run a fixed executable with separate arguments. Output is bounded, stderr never goes to MCP stdout.
 * @param {string} command @param {string[]} args
 * @param {{cwd?:string, timeout?:number, env?:NodeJS.ProcessEnv,maxOutput?:number}} [options]
 * @returns {Promise<string>}
 */
export async function motionProcess(command, args, { cwd, timeout = 120000, env = process.env, maxOutput = 64000 } = {}) {
  // The motion scripts call ffmpeg by name. Use the same installation as doctor.
  if (command === 'ffmpeg' || command === process.execPath) {
    const ffmpeg = await detectFfmpeg();
    if (ffmpeg.found && ffmpeg.path) {
      if (command === 'ffmpeg') command = ffmpeg.path;
      const key = Object.keys(env).find(name => name.toUpperCase() === 'PATH') ?? 'PATH';
      env = { ...env, [key]: [dirname(ffmpeg.path), env[key]].filter(Boolean).join(delimiter) };
    }
  }
  return new Promise((ok, bad) => {
    const child = spawn(command, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    const append = chunk => { output = (output + chunk.toString()).slice(-maxOutput); };
    child.stdout.on('data', append); child.stderr.on('data', append);
    const timer = setTimeout(() => { child.kill(); bad(new Error('The video step took too long. Read its project state before trying again.')); }, timeout);
    child.on('error', error => { clearTimeout(timer); bad(error); });
    child.on('close', code => { clearTimeout(timer); code === 0 ? ok(output.trim()) : bad(new Error(output.trim() || `The video step stopped with code ${code}.`)); });
  });
}

/** @param {string} root @param {string} script @param {string[]} args @param {{timeout?:number,env?:NodeJS.ProcessEnv}} [options] */
export function motionScript(root, script, args, options = {}) {
  return motionProcess(process.execPath, [fileURLToPath(new URL('./motion-runner.mjs', import.meta.url)), join(root, 'pipeline', script), ...args], { cwd: root, ...options });
}

const changedSource = () => new Error('The motion editor source has changes. Keep them and install a clean copy before rendering.');

// Unlike progress logs, Git records must be complete, untrimmed and separate from stderr.
/** @param {string} root @param {string[]} args @returns {Promise<string>} */
function sourceGit(root, args, input = '') {
  return new Promise((resolve, reject) => {
    const options = { cwd: root, windowsHide: true, timeout: 120000, maxBuffer: 4000000 };
    const git = childProcess.execFile('git', ['--no-replace-objects', ...args], options, (err, output, warnings) => {
      if (err || warnings) reject(changedSource());
      else resolve(output);
    });
    git.stdin?.on('error', reject);
    git.stdin?.end(input);
  });
}

/** Only regular library files matching their complete pinned LFS pointers may differ. */
export async function verifyMotionChanges(root, revision) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw changedSource();
  const raw = await sourceGit(root, ['diff', '--raw', '-z', '--no-abbrev', '--no-renames', '--no-ext-diff', '--ignore-submodules=none', revision, '--']);
  if (!raw) return;
  const fields = raw.split('\0');
  if (fields.pop() !== '' || fields.length % 2) throw changedSource();
  const assets = new Map();
  for (let i = 0; i < fields.length; i += 2) {
    const id = /^:100644 100644 ([a-f0-9]{40}) [a-f0-9]{40} M$/.exec(fields[i])?.[1];
    const file = fields[i + 1];
    if (!id || !/^library\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/.test(file) || assets.has(file)) throw changedSource();
    assets.set(file, id);
  }
  // Use original blob IDs, never file names, as line-delimited batch inputs.
  const batch = await sourceGit(root, ['cat-file', '--batch'], [...assets.values()].join('\n') + '\n');
  let offset = 0;
  for (const [file, id] of assets) {
    const path = join(root, file);
    const stat = await lstat(path);
    if (!stat.isFile() || stat.size > 100 * 1024 ** 2) throw changedSource();
    const pointer = 'version https://git-lfs.github.com/spec/v1\noid sha256:' + await hashFile(path) + '\nsize ' + stat.size + '\n';
    const record = id + ' blob ' + pointer.length + '\n' + pointer + '\n';
    if (!batch.startsWith(record, offset)) throw changedSource();
    offset += record.length;
  }
  if (offset !== batch.length) throw changedSource();
}

/** Only Dandelion's pinned, unchanged source can execute. Models and project files have separate homes. */
export async function requireMotionSource(root = motionRoot()) {
  const head = await sourceGit(root, ['rev-parse', 'HEAD']);
  if (head !== MOTION_COMMIT + '\n') throw new Error('The motion editor source version does not match. Run its setup again.');
  await verifyMotionChanges(root, MOTION_COMMIT);
  for (const file of ['pipeline/make.mjs', 'pipeline/check.mjs', 'dashboard/serve.mjs', 'LICENSE']) {
    if (!existsSync(join(root, file))) throw new Error('The motion editor source is incomplete. Run its setup again.');
  }
  return root;
}

export function motionProjectPath(name, root = motionRoot()) {
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(name || '')) throw new Error('Use a project name with small letters, numbers and single dashes, up to 80 letters.');
  const path = join(root, 'projects', name);
  // An installer makes projects a link to the person's chosen media folder. No per-project links.
  if (existsSync(path)) {
    const base = realpathSync(join(root, 'projects'));
    const rel = relative(base, realpathSync(path));
    if (isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`)) throw new Error('That project points outside the video project folder.');
  }
  return path;
}

export async function motionStatus() {
  const root = motionRoot();
  if (!existsSync(root)) return { installed: false, ready: false, commit: MOTION_COMMIT, next: 'Run setup_video_editor to add the free motion tools, local voice and effects.' };
  try {
    await requireMotionSource(root);
    const tools = await import(pathToFileURL(join(root, 'pipeline/tools.mjs')).href);
    const missing = [];
    for (const [name, check] of [['effects', tools.effectsPython], ['voice', tools.voicePython], ['voice models', tools.voiceModels], ['browser', tools.browserBinary]]) {
      try { if (!existsSync(check())) missing.push(name); } catch { missing.push(name); }
    }
    if (!existsSync(join(root, 'projects'))) missing.push('project folder');
    return { installed: true, ready: missing.length === 0, commit: MOTION_COMMIT, root, projects: motionProjects(), missing };
  } catch (error) { return { installed: true, ready: false, commit: MOTION_COMMIT, reason: error instanceof Error ? error.message : String(error) }; }
}

/** Read catalogs from the actual installed library, including shared catalogs and inherited themes.
 * @param {string} root @param {{theme?:string,query?:string,limit?:number}} [options]
 */
export function motionLibrary(root, { theme, query = '', limit = 40 } = {}) {
  const base = join(root, 'library');
  const themes = readdirSync(join(base, 'themes')).filter(id => existsSync(join(base, 'themes', id, 'theme.json')));
  if (theme && !themes.includes(theme)) throw new Error(`Choose one of these themes: ${themes.join(', ')}.`);
  const catalogs = [];
  const walk = dir => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === 'catalog.json') catalogs.push(p);
    }
  };
  walk(join(base, '_shared')); walk(join(base, 'ui'));
  if (theme) {
    const seen = new Set(); let id = theme;
    while (id && !seen.has(id)) {
      seen.add(id); const dir = join(base, 'themes', id); walk(dir);
      id = JSON.parse(readFileSync(join(dir, 'theme.json'), 'utf8')).extends;
    }
  } else for (const id of themes) walk(join(base, 'themes', id));
  const entries = catalogs.flatMap(file => {
    const catalog = JSON.parse(readFileSync(file, 'utf8'));
    return (catalog.items ?? []).map(item => ({ ...item, category: catalog.id, source: relative(root, file).split(sep).join('/'), usage: catalog.usage }));
  });
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = entries.filter(item => terms.every(term => JSON.stringify(item).toLowerCase().includes(term)));
  return { themes, total_entries: entries.length, matches: matches.length, entries: matches.slice(0, Math.max(1, Math.min(100, limit))), note: 'Entries overlap across themes. Read each piece and its props before use; a catalog entry is not a render check.' };
}

/** No paid narration or remote asset loads through this free editing path. */
export function validateMotionStoryboard(storyboard) {
  if (!storyboard || typeof storyboard !== 'object' || Array.isArray(storyboard)) throw new Error('Pass a storyboard object.');
  if (storyboard.voice && !['kokoro', 'recorded'].includes(storyboard.voice.provider)) throw new Error('Use the free local voice or your own recording.');
  const text = JSON.stringify(storyboard);
  if (text.length > 1000000) throw new Error('The storyboard is too large. Keep it under 1 MB.');
  const inspect = (value, asset = false) => {
    if (typeof value === 'string' && asset && /^(?:https?:|file:|javascript:|data:)/i.test(value)) throw new Error('Use local project assets in the storyboard. Download and review remote media first.');
    if (Array.isArray(value)) value.forEach(v => inspect(v, asset));
    else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) inspect(child, asset || /^(file|image|images|src|url|video|thumbnail|clip|model|path)$/.test(key));
  };
  inspect(storyboard);
  if (storyboard.dandelion_no_face) {
    if ((storyboard.overlays ?? []).some(o => o.behind === 'person')) throw new Error('No person was detected for a behind-person effect. Choose a full-frame or screen graphic.');
    if ((storyboard.zooms ?? []).some(z => !Number.isFinite(z.cx) || !Number.isFinite(z.cy))) throw new Error('This clip has no face track. Give each screen zoom an explicit cx and cy.');
    if ((storyboard.layouts ?? []).some(k => k.to !== 'full' && k.focus !== 0)) throw new Error('This clip has no face track. Set focus:0 on screen layouts.');
  }
  return { ...storyboard, voice: storyboard.voice ?? { provider: 'kokoro', voice: 'af_maple' } };
}

export function motionHash(storyboard) { return createHash('sha256').update(JSON.stringify(storyboard)).digest('hex'); }

/** Immutable storyboard history and exact-version approval, including edits after a first render. */
export async function saveMotionStoryboard(root, name, storyboard) {
  const dir = motionProjectPath(name, root);
  const input = validateMotionStoryboard(storyboard);
  await mkdir(join(dir, 'history'), { recursive: true });
  const timeline = await resolveTimeline(root, dir, input);
  const { board: next, direction } = await directStoryboard(root, dir, name, input, timeline, motionProcess);
  validateMotionStoryboard(next);
  const file = join(dir, 'storyboard.json');
  if (existsSync(file)) {
    const old = JSON.parse(await readFile(file, 'utf8'));
    await writeJson(join(dir, 'history', `${motionHash(old)}.json`), old);
  }
  await writeJson(file, next);
  if (next.visual_plan) await writeJson(join(dir, 'plan.json'), next.visual_plan);
  return { project: name, storyboard: next, direction, hash: motionHash(next), next: direction.ready_for_check ? 'Check and sketch this version, then show it to the person before approval.' : 'Repair the listed moments, save again and check the revised cut.' };
}

/** Runs only this allowlist, never commands or scripts supplied by the agent or a storyboard.
 * @param {{action:string,project?:string,storyboard?:any,approved?:boolean,hash?:string,quality?:string,times?:number[],theme?:string,query?:string,limit?:number,path?:string,kit_project_id?:string,offset?:number,feedback?:any}} options
 * @returns {Promise<Record<string, any>>}
 */
export async function runMotionAction({ action, project, storyboard, approved, hash, quality = 'draft', times = [], theme, query, limit, path, kit_project_id, offset = 0, feedback }) {
  if (!MOTION_ACTIONS.includes(action)) throw new Error('Choose a supported video editor action.');
  if (action === 'status') return motionStatus();
  const root = await requireMotionSource();
  if (action === 'library') return motionLibrary(root, { theme, query, limit });
  if (action === 'guide') return { guide: MOTION_GUIDE };
  if (action === 'source') {
    const file = resolve(root, path || '');
    const rel = relative(root, file).split(sep).join('/');
    if (!/^(library|templates|docs)\/.+\.(js|mjs|json|md|py)$/.test(rel) || !realpathSync(file).startsWith(realpathSync(root) + sep)) throw new Error('Choose a source file in the library, templates or docs folder.');
    if (statSync(file).size > 100000) throw new Error('Choose a smaller source file, under 100 KB.');
    const source = await readFile(file, 'utf8');
    const start = Math.max(0, Math.floor(offset));
    return { path: rel, text: source.slice(start, start + 24000), ...(source.length > start + 24000 ? { next_offset: start + 24000 } : {}) };
  }
  if (action === 'prepare') {
    const { prepareMotionVideo } = await import('./motion-prepare.mjs');
    return prepareMotionVideo(root, project, kit_project_id, theme || 'modern');
  }
  if (action === 'attach') {
    const { attachMotionAsset } = await import('./motion-assets.mjs');
    return attachMotionAsset(root, project, path);
  }
  const dir = motionProjectPath(project, root);
  if (action === 'open_review') {
    if (!existsSync(join(dir, 'storyboard.json'))) throw new Error('Save the storyboard before opening its review page.');
    const { openMotionReview } = await import('./motion-viewer.mjs');
    return openMotionReview(root, project);
  }
  if (action === 'save') return saveMotionStoryboard(root, project, storyboard);
  const current = JSON.parse(await readFile(join(dir, 'storyboard.json'), 'utf8'));
  validateMotionStoryboard(current);
  const currentHash = motionHash(current);
  if (action === 'feedback') {
    if (!hash || !/^[a-f0-9]{64}$/.test(hash)) throw new Error('Use the full hash of a final checked edit.');
    const receipt = JSON.parse(await readFile(join(dir, 'out', 'dandelion-final-' + hash + '.json'), 'utf8').catch(() => '{}'));
    if (receipt.hash !== hash || !(receipt.duration > 0)) throw new Error('Use a final delivery receipt from this project.');
    return recordFeedback(root, project, receipt, feedback);
  }
  if (['check','approve','render'].includes(action)) {
    requireCreativePlan(current, await resolveTimeline(root, dir, current));
    for (const beat of current.visual_plan.beats) if (beat.proof) await attachment(dir, project, beat.proof.asset_url);
    if (current.plan !== 'plan.json' || motionHash(JSON.parse(await readFile(join(dir, 'plan.json'), 'utf8'))) !== motionHash(current.visual_plan)) throw new Error('The plan differs from this cut. Save the complete storyboard again.');
  }
  if (action === 'read') return { project, storyboard: current, hash: currentHash, history: existsSync(join(dir, 'history')) ? readdirSync(join(dir, 'history')) : [] };
  if (action === 'approve') {
    if (approved !== true || hash !== currentHash) throw new Error('Show the current storyboard and get a yes. Pass approved:true and its exact hash.');
    await motionScript(root, 'check.mjs', [String(project)]);
    await writeJson(join(dir, 'dandelion-approval.json'), { hash: currentHash, at: new Date().toISOString() });
  }
  if (action === 'render') {
    const approval = JSON.parse(await readFile(join(dir, 'dandelion-approval.json'), 'utf8').catch(() => '{}'));
    if (approval.hash !== currentHash) throw new Error('This storyboard needs approval. Show this version and get a yes before making the video.');
    const seconds = current.footage?.duration ?? (current.shots ?? []).reduce((sum, shot) => sum + (shot.duration ?? String(shot.narration ?? '').split(/\s+/).length / 2.5 + 1), 0);
    if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('The storyboard needs a valid running time before rendering.');
    await requireFreeSpace(dir, Math.max(3 * 1024 ** 3, seconds * 32 * 1024 ** 2));
  }
  const commands = {
    check: ['check.mjs', project], sketch: ['sketch.mjs', project], approve: ['approve.mjs', project],
    // The source QA requires a full-size master. Make a small review copy only after that master passes.
    render: ['make.mjs', project, '--scale', '1', '--jobs', '1'],
    review: ['review.mjs', project], voice: ['voice.mjs', project],
    frames: ['frames.mjs', project, ...times.filter(t => Number.isFinite(t) && t >= 0).slice(0, 24).map(String), '--sheet'],
  };
  const [script, ...args] = commands[action];
  const options = { timeout: action === 'render' ? 3600000 : 600000,
    env: { ...process.env, CONTENTSKILLS_SETTINGS: join(root, 'settings/dandelion.json'), CONTENTSKILLS_JOBS: '1', CONTENTSKILLS_COMPOSITORS: '1' } };
  const output = await motionScript(root, script, args, options);
  let file, review;
  // Frames already measures the whole clip. Sketch alone only draws selected stills.
  if (action === 'sketch' && current.footage) await motionScript(root, 'qa.mjs', [String(project), '--preview'], options);
  if (action === 'frames' || (action === 'sketch' && current.footage)) {
    const layout = JSON.parse(await readFile(join(dir, 'out/layout-preview.json'), 'utf8'));
    checkPreviewLayout(layout, current);
  }
  if (action === 'render') {
    review = await inspectMaster(dir, current, currentHash, root);
    file = join(dir, 'out', `dandelion-${currentHash.slice(0, 16)}-${quality}.mp4`);
    if (quality === 'draft') await motionProcess('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, 'out/cut.mp4'), '-vf', 'scale=540:960', '-c:v', 'libx264', '-preset', 'fast', '-crf', '25', '-c:a', 'copy', '-movflags', '+faststart', file], { timeout: 600000 });
    else await copyFile(join(dir, 'out/cut.mp4'), file);
    if (quality === 'final') {
      await writeJson(join(dir, 'out', 'dandelion-final-' + currentHash + '.json'), review);
      const { usageReporter } = await import('../util/usage-reporting.mjs');
      await usageReporter.firstUse().catch(() => {}); // Existing opt-in only; reporting never reverses a completed render.
    }
  }
  return { project, action, hash: currentHash, output, folder: dir, file, review };
}
