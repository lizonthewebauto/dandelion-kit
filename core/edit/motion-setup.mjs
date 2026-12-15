import { existsSync, realpathSync, statfsSync, readFileSync, statSync } from 'node:fs';
import { mkdir, symlink, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { MOTION_COMMIT, MOTION_SOURCE, motionRoot, motionProjects, motionProcess, motionScript, requireMotionSource, motionStatus } from './motion-editor.mjs';
import { writeJson } from '../util/fs.mjs';
import { needsCompatibilityRuntime, compatibilityRuntimeSupported } from '../media/inference-runtime.mjs';

/** Resolve only library LFS resources, with their pinned content hashes. Never fetch author demo media. */
export async function hydrateMotionAssets(root) {
  const files = (await motionProcess('git', ['ls-files', '-z', 'library'], { cwd: root, maxOutput: 4000000 })).split('\0').filter(Boolean);
  let hydrated = 0;
  for (const file of files) {
    const target = join(root, file);
    if (!existsSync(target) || statSync(target).size > 400) continue;
    const pointer = readFileSync(target, 'utf8');
    if (!pointer.startsWith('version https://git-lfs.github.com/spec/v1')) continue;
    const hash = pointer.match(/oid sha256:([a-f0-9]{64})/)?.[1];
    const bytes = Number(pointer.match(/size (\d+)/)?.[1]);
    if (!hash || !bytes || bytes > 100 * 1024 ** 2) throw new Error(`Invalid library asset receipt: ${file}`);
    const response = await fetch(`https://media.githubusercontent.com/media/blotato/contentskills/${MOTION_COMMIT}/${file.split('/').map(encodeURIComponent).join('/')}`, { signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error(`The library asset could not be fetched (${response.status}): ${file}`);
    const data = Buffer.from(await response.arrayBuffer());
    if (data.length !== bytes || createHash('sha256').update(data).digest('hex') !== hash) throw new Error(`The library asset checksum does not match: ${file}`);
    await writeFile(`${target}.part`, data); await rename(`${target}.part`, target);
    hydrated++;
  }
  return hydrated;
}

/** Check local tools before any download or install. */
export async function checkMotionPrerequisites(run = motionProcess) {
  for (const command of ['git', 'uv', 'ffmpeg']) {
    try { await run(command, command === 'ffmpeg' ? ['-version'] : ['--version']); }
    catch { throw new Error(`Install ${command} first, then run setup_video_editor again.`); }
  }
}

/** A separate open-source runtime, with no personal editor, account, hooks or posting skills. */
export async function setupMotionEditor() {
  if (!compatibilityRuntimeSupported()) throw new Error('The full motion setup on an Intel Mac needs macOS 13.3 or newer. Do not install an incompatible runtime on this system.');
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('The motion editor needs Node 22 or newer. The basic editor still works with Node 20.9.');
  const root = motionRoot(), media = motionProjects();
  await mkdir(resolve(root, '..'), { recursive: true });
  const disk = statfsSync(resolve(root, '..'));
  if (Number(disk.bavail) * Number(disk.bsize) < 4 * 1024 ** 3) throw new Error('The motion tools need 4 GB free before setup.');
  // These are local prerequisites, never package-manager or account changes.
  await checkMotionPrerequisites();
  if (!existsSync(join(root, '.git'))) {
    if (existsSync(root)) throw new Error('The motion folder already holds files. Keep them and choose a fresh DANDELION_MOTION_ROOT.');
    await motionProcess('git', ['clone', '--filter=blob:none', '--no-checkout', MOTION_SOURCE, root], { timeout: 600000, env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' } });
    // Non-cone mode leaves out root agent instructions and posting/automation playbooks.
    await motionProcess('git', ['sparse-checkout', 'set', '--no-cone', '/pipeline/', '/library/', '/dashboard/', '/settings/', '/templates/', '/docs/REFERENCE.md', '/LICENSE', '/THIRD_PARTY_NOTICES.md', '/package.json'], { cwd: root });
    await motionProcess('git', ['checkout', '--detach', MOTION_COMMIT], { cwd: root, timeout: 600000, env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' } });
  }
  await requireMotionSource(root);
  await hydrateMotionAssets(root);
  await mkdir(media, { recursive: true });
  const projects = join(root, 'projects');
  if (!existsSync(projects)) await symlink(media, projects, process.platform === 'win32' ? 'junction' : 'dir');
  if (realpathSync(projects) !== realpathSync(media)) throw new Error('The motion editor already uses another project folder. Keep it and set DANDELION_MOTION_PROJECTS to that folder.');
  if (!existsSync(join(root, 'settings/dandelion.json'))) await writeJson(join(root, 'settings/dandelion.json'), { me: { name: '', handle: '' }, voice: { provider: 'kokoro', voice: 'af_maple' } });
  if (needsCompatibilityRuntime()) {
    const voiceDir = join(root, '.tools/venv-voice'), python = join(voiceDir, 'bin/python');
    const override = join(root, '.tools/intel-voice-override.txt');
    await mkdir(join(root, '.tools'), { recursive: true });
    await writeFile(override, 'onnxruntime==1.23.2\n');
    if (!existsSync(python)) await motionProcess('uv', ['venv', '--python', '3.13', voiceDir], { timeout: 600000 });
    await motionProcess('uv', ['pip', 'install', '--python', python, '-r', join(root, 'pipeline/requirements-voice.txt'), '--override', override], { timeout: 1200000 });
  }
  // Lite installs the same visual library, effects, transitions, browser and local voice.
  // Dandelion supplies its existing cut and transcript, so a second speech model and author demo media are unnecessary.
  await motionScript(root, 'setup.mjs', ['--lite'], { timeout: 1800000 });
  return motionStatus();
}
