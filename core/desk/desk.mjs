// The video desk: a web page on this computer where a person and their AI plan, review and make videos together.
// It is a separate prebuilt download. This file installs it, starts it, and passes tool calls to it.
// Everything it serves listens on this computer only. Projects live in <desk>/data, away from the program, so an
// update never touches them.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, createReadStream, createWriteStream, existsSync, openSync, readFileSync, statfsSync, statSync, writeFileSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, extname, join, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { deskCheckUpdate } from './speech-check.mjs';
import { selectRenderBrowser, sameDeskBrowser } from './render-browser.mjs';
import { captionProblems, hasDialogue, prepareCaptions } from '../edit/motion-captions.mjs';
import { detectFfmpeg, findExecutable } from '../media/ffmpeg.mjs';
import { ensureDir, isFile, kitHome, renameWithRetry, writeJson } from '../util/fs.mjs';

/** @typedef {{version:string,url:string,sha256:string,bytes:number}} DeskRelease */
/** @typedef {{version:string,name:string,toolPrefix:string,ports:{web:number,api:number,mcp:number,preview:number}}} DeskAbout */

const GB = 1024 ** 3;
const WIN = process.platform === 'win32';
/** The download keeps everything in one folder, named after the second word of its public name. */
const INNER = 'Dandelion Studio'.split(' ')[1].toLowerCase();
/** It calls its own AI tools this_something. */
export const TOOL_PREFIX = `${INNER}_`;
export const deskRoot = () => resolve(process.env.DANDELION_DESK_ROOT || join(kitHome(), 'video-desk'));
const appDir = () => join(deskRoot(), 'app');
const dataDir = () => join(deskRoot(), 'data');
const logFile = () => join(deskRoot(), 'desk.log');
const pidFile = () => join(deskRoot(), 'running.json');

/** The one download this Kit version installs. Its exact bytes are pinned, so nothing else can run. @returns {DeskRelease} */
export function deskRelease() {
  return JSON.parse(readFileSync(process.env.DANDELION_DESK_RELEASE || new URL('./release.json', import.meta.url), 'utf8'));
}

/** What is installed, or null. @param {string} [folder] @returns {DeskAbout | null} */
export function installedDesk(folder = appDir()) {
  try {
    return JSON.parse(readFileSync(join(folder, `${INNER}.json`), 'utf8'));
  } catch {
    return null;
  }
}

/** Folders where people's tools are kept. An app opened from the Dock or the Start menu does not always see them. */
async function toolFolders() {
  const home = homedir();
  const ffmpeg = await detectFfmpeg().catch(() => null);
  return [
    ...(ffmpeg?.path ? [dirname(ffmpeg.path)] : []),
    ...(WIN
      ? [join(process.env.LOCALAPPDATA ?? join(home, 'AppData/Local'), 'Microsoft/WinGet/Links'), join(process.env.ProgramFiles ?? 'C:/Program Files', 'nodejs'), join(home, '.local/bin')]
      : ['/opt/homebrew/bin', '/usr/local/bin', join(home, '.local/bin'), join(home, '.cargo/bin')]),
  ];
}

/** This process's settings, with the tool folders added to the search path. */
async function deskEnv(checkOnly = false) {
  const env = { ...process.env };
  await selectRenderBrowser(env, checkOnly);
  const key = Object.keys(env).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH';
  env[key] = [...(await toolFolders()), env[key] ?? ''].join(delimiter);
  return env;
}

/** A real Node 22 or newer. Some apps run this Kit inside a Node of their own, which cannot start other programs. */
async function deskNode() {
  if (!process.versions.electron && Number(process.versions.node.split('.')[0]) >= 22) return process.execPath;
  const name = WIN ? 'node.exe' : 'node';
  for (const path of [findExecutable('node'), ...(await toolFolders()).map((folder) => join(folder, name))]) {
    if (!path || !isFile(path)) continue;
    const version = await new Promise((done) => {
      let text = '';
      const child = spawn(path, ['--version'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
      child.stdout.on('data', (chunk) => { text += chunk; });
      child.on('error', () => done(0));
      child.on('close', () => done(Number(/^v(\d+)/.exec(text)?.[1] ?? 0)));
    });
    if (version >= 22) return path;
  }
  throw new Error('The video desk needs Node 22 or newer. Install it from https://nodejs.org, then try again. The basic editor works without it.');
}

/** Run Node on one of the desk's own scripts and keep the end of what it says.
 * @param {string[]} args @param {{cwd:string,timeout?:number,log?:string}} options @returns {Promise<{code:number|null,output:string,browser?:string}>} */
async function runNode(args, { cwd, timeout = 60_000, log }) {
  const [node, env] = await Promise.all([deskNode(), deskEnv(args.includes('--check'))]);
  return new Promise((done, bad) => {
    const child = spawn(node, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const file = log ? createWriteStream(log) : null;
    let output = '';
    const add = (/** @type {Buffer} */ chunk) => { output = (output + chunk.toString('utf8')).slice(-32_000); file?.write(chunk); };
    child.stdout.on('data', add);
    child.stderr.on('data', add);
    const timer = setTimeout(() => child.kill(), timeout);
    child.on('error', (error) => { clearTimeout(timer); file?.end(); bad(error); });
    child.on('close', (code) => { clearTimeout(timer); file?.end(); done({ code, output, browser: env.CHROME_PATH }); });
  });
}

/** @param {string} file */
async function sha256(file) {
  const hash = createHash('sha256');
  await pipeline(createReadStream(file), hash);
  return hash.digest('hex');
}

/** Download the pinned release and check every byte. @param {DeskRelease} release @param {(text:string)=>void} say */
async function download(release, say) {
  const target = join(deskRoot(), `desk-${release.version}.tgz`);
  if (existsSync(target) && (await sha256(target)) === release.sha256) return target;
  const part = `${target}.part`;
  if (release.url.startsWith('file:')) await pipeline(createReadStream(fileURLToPath(release.url)), createWriteStream(part));
  else {
    const stop = new AbortController();
    let quiet = setTimeout(() => stop.abort(), 60_000);
    const answer = await fetch(release.url, { signal: stop.signal });
    if (!answer.ok || !answer.body) throw new Error(`The video desk could not be downloaded (${answer.status}). Try again in a few minutes.`);
    let got = 0;
    let told = 0;
    const meter = new Transform({
      transform(chunk, _encoding, next) {
        clearTimeout(quiet);
        quiet = setTimeout(() => stop.abort(), 60_000);
        got += chunk.length;
        const tenth = Math.floor((got / release.bytes) * 10);
        if (tenth > told) say(`Downloaded ${(told = tenth) * 10}%`);
        next(got > release.bytes ? new Error('The download is larger than it should be.') : null, chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(/** @type {any} */ (answer.body)), meter, createWriteStream(part));
    } catch (error) {
      if (stop.signal.aborted) throw new Error('The download stopped moving. Check the internet connection, then try again.');
      throw error;
    } finally {
      clearTimeout(quiet);
    }
  }
  if ((await sha256(part)) !== release.sha256) {
    await rm(part, { force: true });
    throw new Error('The download does not match this Kit version, so it was not installed. Try again.');
  }
  await renameWithRetry(part, target);
  return target;
}

/** Unpack beside the current app, swap, then carry the big tools over. Projects are elsewhere and are not touched.
 * @param {string} archive @param {DeskRelease} release */
async function unpack(archive, release) {
  const fresh = join(deskRoot(), 'new');
  await rm(fresh, { recursive: true, force: true });
  await mkdir(fresh, { recursive: true });
  // Names without a folder: one kind of tar reads the colon in C: as another computer's name.
  await new Promise((done, bad) => {
    const child = spawn('tar', ['-xzf', `../${basename(archive)}`], { cwd: fresh, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let text = '';
    child.stderr.on('data', (chunk) => { text = (text + chunk).slice(-2000); });
    child.on('error', bad);
    child.on('close', (code) => (code === 0 ? done(undefined) : bad(new Error(`The video desk could not be unpacked. ${text.trim()}`))));
  });
  const next = join(fresh, INNER);
  if (installedDesk(next)?.version !== release.version) throw new Error('The download is not the version this Kit expects.');
  const app = appDir();
  const tools = '.pipeline/.tools';
  const old = join(deskRoot(), 'old');
  await rm(old, { recursive: true, force: true });
  if (existsSync(app)) await renameWithRetry(app, old);
  await renameWithRetry(next, app);
  if (existsSync(join(old, tools))) {
    await mkdir(join(app, '.pipeline'), { recursive: true });
    await renameWithRetry(join(old, tools), join(app, tools));
  }
  await rm(old, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  await rm(fresh, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}

/** What is there, what is missing, and whether it runs. Changes nothing. @returns {Promise<Record<string, any>>} */
export async function deskStatus() {
  const release = deskRelease();
  const about = installedDesk();
  const base = { release: release.version, download_mb: Math.round(release.bytes / 1e6), available: Boolean(release.url) };
  if (!about) return { ...base, installed: false, ready: false, running: false, next: 'Tell the person the sizes, then call setup_video_desk.' };
  const { output, browser } = await runNode(['setup.mjs', '--check'], { cwd: appDir() });
  const check = JSON.parse(output.trim().split('\n').at(-1) ?? '{}');
  if (check.parts?.browser && !sameDeskBrowser(appDir(), browser)) {
    check.ready = false;
    check.parts.browser = false;
  }
  const speechUpdate = about.version === release.version && Boolean(deskCheckUpdate(appDir(), release));
  if (speechUpdate) {
    check.ready = false;
    check.missing = [...(check.missing ?? []), 'speech review update'];
  }
  const running = await isOurs(about);
  return {
    ...base,
    installed: true,
    version: about.version,
    ready: check.ready === true,
    update_waiting: about.version !== release.version || speechUpdate,
    missing: check.missing ?? [],
    parts: check.parts ?? {},
    running,
    page: pageUrl(about),
    agent_address: `http://localhost:${about.ports.mcp}/mcp`,
    projects_folder: dataDir(),
    ...(check.smart_app_control ? { windows_note: 'Windows Smart App Control is on. It may block the tools that make videos. Leave it on. If setup stops for that reason, the basic Dandelion video editor still works here.' } : {}),
    next: check.ready ? 'Call video_desk with action open.' : 'Call setup_video_desk to finish the setup.',
  };
}

/** True while a program with this number is running. @param {number} pid */
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return /** @type {any} */ (error).code === 'EPERM'; }
}

/** Download, unpack and set up. Safe to run again: finished parts are kept. @param {(text:string)=>void} [say] */
export async function setupDesk(say = () => {}) {
  const release = deskRelease();
  if (!release.url) throw new Error('The video desk is not part of this Kit version yet. The basic editor and video_editor still work.');
  await deskNode();
  ensureDir(deskRoot());
  // Two AI apps can each run this Kit. Only one of them sets the desk up.
  const lock = join(deskRoot(), 'setup.lock');
  const owner = Number(isFile(lock) ? readFileSync(lock, 'utf8') : 0);
  if (owner && owner !== process.pid && alive(owner)) throw new Error('Another app on this computer is setting up the video desk now. Wait for it to finish, then check with video_desk status.');
  writeFileSync(lock, String(process.pid));
  try {
    return await install(release, say);
  } finally {
    await rm(lock, { force: true });
  }
}

/** @param {DeskRelease} release @param {(text:string)=>void} say */
async function install(release, say) {
  const about = installedDesk();
  if (about?.version !== release.version) {
    const disk = statfsSync(deskRoot());
    const free = Number(disk.bavail) * Number(disk.bsize);
    const need = about ? 1.5 : 5;
    if (free < need * GB) throw new Error(`The video desk needs ${need} GB free, and ${(free / GB).toFixed(1)} GB is free. Nothing was changed.`);
    if (about) await stopDesk();
    say('Downloading the video desk');
    const archive = await download(release, say);
    say('Unpacking');
    await unpack(archive, release);
    await rm(archive, { force: true });
  }
  const update = deskCheckUpdate(appDir(), release);
  if (update) {
    if (about && await isOurs(about)) throw new Error('Finish any active videos and close the video desk before setup.');
    say('Updating the local speech check');
    await update();
  }
  say('Installing the video tools');
  const { code, output } = await runNode(['setup.mjs'], { cwd: appDir(), timeout: 60 * 60_000, log: join(deskRoot(), 'setup.log') });
  if (code !== 0) throw new Error(/Setup stopped: ([\s\S]+)$/.exec(output)?.[1].trim() ?? `The setup stopped. Its notes are in ${join(deskRoot(), 'setup.log')}.`);
  return deskStatus();
}

/** @param {DeskAbout} about @param {string} [project] */
const pageUrl = (about, project) => `http://localhost:${about.ports.web}/${project ? `projects/${encodeURIComponent(project)}` : ''}`;

/** This install's own keys. The person's key stays in the page; tool calls never carry it. */
function identity() {
  try {
    return JSON.parse(readFileSync(join(dataDir(), 'local.json'), 'utf8'));
  } catch {
    return null;
  }
}

/** True when the desk answering on its address is this install, not some other program. @param {DeskAbout} about */
async function isOurs(about) {
  const own = identity();
  if (!own?.agentToken) return false;
  try {
    const answer = await fetch(`http://localhost:${about.ports.api}/v1/me`, { headers: { authorization: `Bearer ${own.agentToken}` }, signal: AbortSignal.timeout(3000) });
    return answer.ok && (await answer.json()).id === own.userId;
  } catch {
    return false;
  }
}

/** The end of the desk's notes, for a person to read. */
function lastNotes() {
  try {
    return readFileSync(logFile(), 'utf8').trim().split('\n').slice(-6).join('\n');
  } catch {
    return '';
  }
}

/** @type {Promise<{about:DeskAbout,started:boolean}> | null} */
let starting = null;
/** Start the desk if it is not running. It keeps running after this chat ends. */
export function startDesk() {
  starting ??= start().finally(() => { starting = null; });
  return starting;
}
async function start() {
  const about = installedDesk();
  if (!about || !existsSync(join(appDir(), '.pipeline/.tools'))) throw new Error('The video desk is not set up yet. Call setup_video_desk first.');
  if (about.version === deskRelease().version && deskCheckUpdate(appDir(), deskRelease())) {
    throw new Error('Finish any active videos, close the video desk and call setup_video_desk for the speech check.');
  }
  if (await isOurs(about)) return { about, started: false };
  ensureDir(dataDir());
  const [node, env] = await Promise.all([deskNode(), deskEnv()]);
  const out = openSync(logFile(), 'w');
  // Started by its full path: the desk's main program then names the desk's folder, so it can be told apart from
  // every other program on the computer when the time comes to close it.
  const child = spawn(node, [join(appDir(), 'packages/local/dist/index.mjs')], {
    cwd: appDir(), detached: true, windowsHide: true, stdio: ['ignore', out, out],
    // An older computer can need an hour for half a minute of video. The desk's own limit is 45 minutes.
    env: { JOB_TIMEOUT_MINUTES: '240', ...env, CONTENTSKILLS_DATA: dataDir() },
  });
  closeSync(out);
  /** @type {{stopped:boolean}} */
  const state = { stopped: false };
  child.on('error', () => { state.stopped = true; });
  child.on('exit', () => { state.stopped = true; });
  child.unref();
  // Written now, not once it answers: a desk that is slow to answer can still be found and closed.
  await writeJson(pidFile(), { pid: child.pid, version: about.version });
  for (let waited = 0; waited < 120_000; waited += 500) {
    if (state.stopped) {
      await rm(pidFile(), { force: true });
      throw new Error(`The video desk did not start. Its last notes:\n${lastNotes()}`);
    }
    if (await isOurs(about) && await pageAnswers(about)) return { about, started: true };
    await new Promise((done) => setTimeout(done, 500));
  }
  await endProgram(/** @type {number} */ (child.pid));
  await stopLeftIn(deskRoot());
  await rm(pidFile(), { force: true });
  throw new Error(`The video desk is taking too long to start. Its last notes:\n${lastNotes()}`);
}
/** @param {DeskAbout} about */
async function pageAnswers(about) {
  try {
    return (await fetch(pageUrl(about), { signal: AbortSignal.timeout(5000) })).ok;
  } catch {
    return false;
  }
}

/** Stop the desk this install started. A video being made stops too. It says stopped only once the desk has ended. */
export async function stopDesk() {
  const about = installedDesk();
  if (!about) return { stopped: false };
  /** @type {{pid?:number}} */
  let running = {};
  try { running = JSON.parse(readFileSync(pidFile(), 'utf8')); } catch { /* started by hand, or not started */ }
  const answering = await isOurs(about);
  if (!answering && !running.pid) return { stopped: false };
  // Only a program that proves it is this desk is ended. The one answering at the desk's address proved it with this
  // install's own key. The saved number alone proves nothing: after a crash or a restart another program can have
  // it. So the saved number counts only when that program was started out of the desk's own folder.
  const listener = answering ? await listenerOn(about.ports.api) : 0;
  const saved = running.pid && (await startedFrom(running.pid, appDir())) ? running.pid : 0;
  const targets = [...new Set([listener, saved])].filter((pid) => pid && pid !== process.pid);
  if (!answering && !targets.length) {
    await rm(pidFile(), { force: true });
    return { stopped: false };
  }
  /** Closed means two things: those programs have ended, and nothing of ours answers at the desk's address. */
  const closed = async (/** @type {number} */ tries) => {
    for (let n = 0; n < tries; n++) {
      if (!targets.some(alive) && !(await isOurs(about))) return true;
      await new Promise((wait) => setTimeout(wait, 250));
    }
    return false;
  };
  for (const pid of targets) {
    if (WIN) await new Promise((next) => spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('close', next).on('error', next));
    else try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
  }
  let done = await closed(40);
  // Asking did not end it. On a small Windows computer the first way can fail and leave the main program running.
  if (!done) {
    for (const pid of targets) await endProgram(pid);
    done = await closed(12);
  }
  // A video in the middle of being made keeps starting programs. Look again until a look finds none. On Windows this
  // look also finds the desk's main program, by the folder it was started from.
  for (let looks = 0; looks < 4 && (await stopLeftIn(deskRoot())) > 0; looks++) await new Promise((wait) => setTimeout(wait, 500));
  if (!done) done = await closed(8);
  if (!done) throw new Error('The video desk did not close. It is still running on this computer. Restart the computer to end it, then try again.');
  await rm(pidFile(), { force: true });
  return { stopped: true };
}

/** True when a program was started out of a folder: the line that started it names that folder.
 * @param {number} pid @param {string} folder @returns {Promise<boolean>} */
function startedFrom(pid, folder) {
  const [command, args] = WIN
    ? ['powershell', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter ProcessId=${Number(pid)}).CommandLine`]]
    : ['ps', ['-ww', '-p', String(Number(pid)), '-o', 'command=']];
  return new Promise((done) => execFile(command, args, { windowsHide: true, timeout: 30_000 }, (error, out) => done(String(out ?? '').toLowerCase().includes(folder.toLowerCase()))));
}

/** End one program now. @param {number} pid */
async function endProgram(pid) {
  // Off Windows the desk leads its own group of programs, so its helpers end with it.
  if (!WIN) try { process.kill(-pid, 'SIGKILL'); } catch { /* not the leader of a group, or already gone */ }
  try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
  for (let tries = 0; tries < 20 && alive(pid); tries++) await new Promise((done) => setTimeout(done, 250));
}

/** The program listening on one of this computer's ports, or 0 when there is none. @param {number} port @returns {Promise<number>} */
function listenerOn(port) {
  const [command, args] = WIN
    ? ['powershell', ['-NoProfile', '-NonInteractive', '-Command', `(Get-NetTCPConnection -LocalPort ${Number(port)} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess`]]
    : ['lsof', ['-nP', '-t', `-iTCP:${Number(port)}`, '-sTCP:LISTEN']];
  return new Promise((done) => execFile(command, args, { windowsHide: true, timeout: 30_000 }, (error, out) => done(Number.parseInt(String(out ?? ''), 10) || 0)));
}

/** Windows only. Stopping a program and the ones it started misses any that began in that same moment. This finds what
 * still runs out of a folder (its own programs, and the video tools at work on its files), stops it, and says how many.
 * @param {string} folder @returns {Promise<number>} */
export function stopLeftIn(folder) {
  if (!WIN) return Promise.resolve(0);
  const tools = ['node.exe', 'ffmpeg.exe', 'ffprobe.exe', 'python.exe', 'pythonw.exe', 'uv.exe'].map((name) => `'${name}'`).join(',');
  const script = [
    `$folder = '${folder.replaceAll("'", "''")}'; $tools = @(${tools}); $me = ${process.pid}; $n = 0`,
    'Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.ProcessId -ne $me } | ForEach-Object {',
    "  $inside = $_.ExecutablePath -and $_.ExecutablePath.StartsWith($folder, 'OrdinalIgnoreCase')",
    "  $working = ($tools -contains $_.Name) -and $_.CommandLine -and ($_.CommandLine.IndexOf($folder, [StringComparison]::OrdinalIgnoreCase) -ge 0)",
    '  if ($inside -or $working) { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop; $n++ } catch { } }',
    '}; $n',
  ].join('\n');
  return new Promise((done) => execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 60_000 }, (error, out) => done(error ? 0 : Number.parseInt(out, 10) || 0)));
}

/** Where a person opens the desk, starting it when needed. @param {string} [project] */
export async function openDesk(project) {
  const { about, started } = await startDesk();
  return { page: pageUrl(about, project), started, projects_folder: dataDir() };
}

/** One call to the desk's own tools. It answers as the AI, never as the person: it cannot approve a video.
 * @param {string} method @param {Record<string, unknown>} params */
async function ask(method, params) {
  const { about } = await startDesk();
  const answer = await fetch(`http://localhost:${about.ports.mcp}/mcp`, {
    method: 'POST', signal: AbortSignal.timeout(180_000),
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const text = await answer.text();
  let message;
  try { message = JSON.parse(/^data: (.*)$/m.exec(text)?.[1] ?? text); } catch { throw new Error(`The video desk gave an answer this Kit cannot read (${answer.status}).`); }
  if (message.error) throw new Error(message.error.message);
  return message.result;
}

/** The desk's tools. With a name, one tool in full. @param {string} [name] */
export async function deskTools(name) {
  const { tools } = await ask('tools/list', {});
  if (!name) return tools.map((/** @type {any} */ tool) => ({ name: tool.name, about: String(tool.description ?? '').split('\n')[0].slice(0, 220) }));
  const found = tools.find((/** @type {any} */ tool) => tool.name === name);
  if (!found) throw new Error(`The video desk has no tool called ${name}. Use action tools to see the list.`);
  return { name: found.name, about: found.description, input: found.inputSchema };
}

/** @param {string} name @param {Record<string, unknown>} args */
export async function callDesk(name, args) {
  if ([TOOL_PREFIX + 'create_project', TOOL_PREFIX + 'save_storyboard'].includes(name) &&
      args.storyboard && typeof args.storyboard === 'object' && !Array.isArray(args.storyboard)) {
    args = structuredClone(args);
    await prepareCaptions(join(appDir(), '.pipeline'), args.storyboard);
  }
  const result = await ask('tools/call', { name, arguments: args });
  const content = /** @type {{type:string,text?:string,data?:string,mimeType?:string}[]} */ (result.content ?? []);
  return {
    isError: result.isError === true,
    text: content.filter((part) => part.type === 'text').map((part) => part.text).join('\n\n'),
    images: content.filter((part) => part.type === 'image' && part.data).map((part) => ({ data: String(part.data), mimeType: String(part.mimeType) })),
  };
}

/** One call to the desk's own address, as the AI. @param {string} path @param {Record<string, unknown>} [body] */
async function deskApi(path, body) {
  const { about } = await startDesk();
  const answer = await fetch(`http://localhost:${about.ports.api}${path}`, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(120_000),
    headers: { authorization: `Bearer ${identity().agentToken}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await answer.json().catch(() => null);
  if (!answer.ok) throw new Error(data?.error?.message ?? data?.message ?? `The video desk could not do that (${answer.status}).`);
  return data;
}

const KINDS = /** @type {Record<string, string>} */ ({
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.json': 'application/json',
});

/** Copy one of the person's files into a project. The file itself is not changed.
 * @param {string} project @param {string} path @param {'raw'|'assets'|'voice'} folder */
export async function addDeskFile(project, path, folder) {
  const source = resolve(path);
  if (!isFile(source)) throw new Error(`I could not find ${path} on this computer.`);
  const type = KINDS[extname(source).toLowerCase()];
  if (!type) throw new Error('Use a picture, a video or a sound file.');
  const name = basename(source, extname(source)).normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'file';
  const as = `${folder}/${name}${extname(source).toLowerCase()}`;
  const at = `/v1/projects/${encodeURIComponent(project)}`;
  const { file, upload } = await deskApi(`${at}/uploads`, { path: as, contentType: type });
  const sent = await fetch(upload.url, /** @type {any} */ ({
    method: 'PUT', duplex: 'half', body: Readable.toWeb(createReadStream(source)),
    headers: { ...upload.headers, 'content-length': String(statSync(source).size) },
  }));
  if (!sent.ok) throw new Error(`The file could not be copied into the project (${sent.status}).`);
  await deskApi(`${at}/files/${file.id}/complete`, {});
  return { project, file: as, use_in_storyboard: `projects/${project}/${as}`, bytes: statSync(source).size };
}

// The approval page itself can start a build. Read that job before starting or exporting anything.
export async function deskRenderStatus(project) {
  const at = '/v1/projects/' + encodeURIComponent(project);
  const current = await deskApi(at);
  const { jobs } = await deskApi(at + '/jobs');
  const latest = jobs.find(job => ['make', 'patch'].includes(job.kind));
  const status = !current.approval?.approved ? 'awaiting approval' :
    !latest ? 'no build' : latest.revision !== current.revision ? 'older revision' : latest.status;
  return { project, dialogue: hasDialogue(current.storyboard ?? {}), revision: current.revision, jobId: latest?.id, status, outputs: status === 'succeeded' ? latest.outputs : [] };
}

/** Read only this local app's own job receipts. */
async function readReceipt(files, path) {
  const file = files.find(item => item.path === path);
  if (!file?.url) throw new Error('Missing video checks. Review the latest full build on the desk.');
  const response = await fetch(file.url, { signal: AbortSignal.timeout(10000), redirect: 'error' });
  if (!response.ok) throw new Error('Could not read the video checks. Try again on the desk.');
  return response.json();
}

/** Save the finished video as a normal file the person can find. @param {string} project @param {string} [folder] */
export async function saveDeskVideo(project, folder) {
  const { outputs: files, dialogue } = await deskRenderStatus(project);
  const cut = files.find((/** @type {any} */ file) => file.path === 'out/cut.mp4');
  if (!cut?.url) throw new Error('This project has no finished video yet. It needs the person\'s approval on the page, then a make job that succeeds.');
  const [made, qa] = await Promise.all([readReceipt(files, 'out/make-status.json'), readReceipt(files, 'out/qa.json')]);
  if (made.running !== false || made.scale !== 1 || made.code !== 0 || made.qa !== 'PASS' || qa.status !== 'PASS') {
    throw new Error('This is a draft or the video checks did not pass. Review the current full video on the desk.');
  }
  const issues = captionProblems(await readReceipt(files, 'out/layout.json'), dialogue);
  if (issues.length) throw new Error('Review the spoken captions on the desk before saving.\n' + issues.join('\n'));
  const home = ensureDir(resolve(folder || join(kitHome(), 'finished-videos')));
  let target = join(home, `${project}.mp4`);
  for (let count = 2; existsSync(target); count++) target = join(home, `${project}-${count}.mp4`);
  const answer = await fetch(cut.url);
  if (!answer.ok || !answer.body) throw new Error(`The finished video could not be read (${answer.status}).`);
  const part = `${target}.part`;
  await pipeline(Readable.fromWeb(/** @type {any} */ (answer.body)), createWriteStream(part));
  await renameWithRetry(part, target);
  return { project, path: target, bytes: statSync(target).size, next: 'Show the person the file, then call offer_post with this path.' };
}
