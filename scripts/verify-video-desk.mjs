// Use the Kit the way an AI app does: set the video desk up, make a project, get refused without approval, approve as
// the person on the page would, make the video, and save it. Makes a real video, so it takes a while.
//   DANDELION_KIT_HOME=<a test folder> node scripts/verify-video-desk.mjs
// DANDELION_DESK_RELEASE can name a release file that points at a build on this computer.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { TOOL_PREFIX } from '../core/desk/desk.mjs';

/** How many programs are running out of a folder, with the browser named in CHROME_PATH when there is one. @param {string} folder */
function runningFrom(folder) {
  const list = process.platform === 'win32'
    ? execFileSync('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID } | ForEach-Object { $_.CommandLine }"], { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26 })
    : execFileSync('ps', ['-axww', '-o', 'command='], { encoding: 'utf8', maxBuffer: 1 << 26 });
  return list.split('\n').filter((line) => line.includes(folder) || (process.env.CHROME_PATH && line.includes(process.env.CHROME_PATH))).length;
}

/** How many of the desk's own addresses still have a program listening. The main program does not carry the folder's
 * name, so counting programs by folder misses it. @param {string} desk */
async function stillListening(desk) {
  const { ports } = JSON.parse(readFileSync(join(desk, `${TOOL_PREFIX.slice(0, -1)}.json`), 'utf8'));
  const open = (/** @type {number} */ port) => new Promise((done) => {
    const socket = connect(port, '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); done(1); });
    socket.once('error', () => done(0));
  });
  return (await Promise.all(Object.values(ports).map(open))).reduce((sum, one) => sum + one, 0);
}

async function main() {
  const home = process.env.DANDELION_KIT_HOME;
  if (!home) throw new Error('Name a test folder in DANDELION_KIT_HOME first.');
  const say = (/** @type {string} */ text) => console.log(`${new Date().toISOString().slice(11, 19)} ${text}`);
  const client = new Client({ name: 'video-desk-check', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../bin/kit.mjs', import.meta.url)), 'serve'], env: /** @type {any} */ ({ ...process.env, DANDELION_KIT_TELEMETRY: '0', DANDELION_KIT_NO_BROWSER: '1' }), stderr: 'ignore' }));
  const use = async (/** @type {string} */ name, /** @type {any} */ args = {}) => {
    const result = /** @type {any} */ (await client.callTool({ name, arguments: args }, undefined, { timeout: 240_000 }));
    return { failed: result.isError === true, text: result.content.filter((/** @type {any} */ c) => c.type === 'text').map((/** @type {any} */ c) => c.text).join('\n'), images: result.content.filter((/** @type {any} */ c) => c.type === 'image').length, data: result.structuredContent };
  };
  const must = async (/** @type {string} */ name, /** @type {any} */ args) => { const got = await use(name, args); if (got.failed) throw new Error(`${name} ${JSON.stringify(args)}: ${got.text.slice(0, 1500)}`); return got; };
  const call = (/** @type {string} */ tool, /** @type {any} */ input = {}) => must('video_desk', { action: 'call', tool: TOOL_PREFIX + tool, arguments: input });
  try {
    for (let last = ''; ; ) {
      const now = await must('setup_video_desk', {});
      if (now.data.state !== 'running') { assert.equal(now.data.ready, true, now.text); break; }
      if (now.data.stage !== last) say((last = now.data.stage));
    }
    say('set up');
    const open = await must('video_desk', { action: 'open' });
    assert.ok((await fetch(open.data.page)).ok);
    say(`page: ${open.data.page}`);
    for (const id of ['make-video', 'video-rules']) assert.ok((await call('get_skill', { id })).text.length > 2000, id);
    const tools = (await must('video_desk', { action: 'tools' })).data.tools;
    say(`${tools.length} desk tools, both playbooks read`);
    const name = `check-${Date.now().toString(36)}`;
    await call('create_project', { name });
    const follow = async (/** @type {string} */ started, /** @type {string} */ what) => {
      const job = /"jobId":\s*"([^"]+)"/.exec(started)?.[1];
      if (!job) throw new Error(`no job in ${started.slice(0, 400)}`);
      for (;;) {
        const now = (await call('get_job', { jobId: job })).text;
        if (/"status":\s*"succeeded"/.test(now)) return say(`${what} done`);
        if (/"status":\s*"(failed|cancell?ed)"/.test(now)) throw new Error(`${what}: ${now.slice(-2500)}`);
        await new Promise((done) => setTimeout(done, 3000));
      }
    };
    await follow((await call('start_job', { name, kind: 'example', example: 'faceless-ai-voice' })).text, 'example');
    const early = await use('video_desk', { action: 'call', tool: `${TOOL_PREFIX}start_job`, arguments: { name, kind: 'make' } });
    assert.equal(early.failed, true, 'an unapproved video was accepted');
    say(`without approval: ${early.text.slice(0, 160)}`);
    await assert.rejects(must('video_desk', { action: 'save_video', project: name }), /no finished video yet/);
    // What the approve button on the page does. The Kit itself never reads this key.
    const { userToken } = JSON.parse(readFileSync(join(home, 'video-desk/data/local.json'), 'utf8'));
    const api = JSON.parse(readFileSync(join(home, `video-desk/app/${TOOL_PREFIX.slice(0, -1)}.json`), 'utf8')).ports.api;
    const person = (/** @type {string} */ path, /** @type {any} */ body = undefined) => fetch(`http://localhost:${api}/v1/projects/${name}${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${userToken}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const { revision } = await (await person('')).json();
    assert.ok((await person('/approval', { revision })).ok);
    // Closing the desk in the middle of a video must stop the work too, or the computer stays busy with nobody to tell.
    const halfway = /"jobId":\s*"([^"]+)"/.exec((await call('start_job', { name, kind: 'make' })).text)?.[1];
    for (let tries = 0; tries < 200 && !/"step":\s*"Combine/.test((await call('get_job', { jobId: halfway })).text); tries++) await new Promise((done) => setTimeout(done, 3000));
    await new Promise((done) => setTimeout(done, 10_000));
    const desk = join(home, 'video-desk', 'app');
    const busy = runningFrom(desk);
    assert.ok(busy > 1, `the video was not being made (${busy} programs running)`);
    assert.equal((await must('video_desk', { action: 'stop' })).data.stopped, true);
    await new Promise((done) => setTimeout(done, 3000));
    assert.equal(runningFrom(desk), 0, 'programs were left running after the desk closed');
    assert.equal(await stillListening(desk), 0, 'the desk still answers after it closed');
    say(`closed halfway: ${busy} programs running before, none after`);
    await follow((await call('start_job', { name, kind: 'make' })).text, 'video');
    const saved = await must('video_desk', { action: 'save_video', project: name });
    say(`saved ${saved.data.path} (${(saved.data.bytes / 1e6).toFixed(1)} MB)`);
    const offer = await must('offer_post', { kind: 'video', text: 'A test video from the video desk.', files: [saved.data.path] });
    assert.ok(offer.text.length > 100);
    say('offered for posting');
    assert.equal((await must('video_desk', { action: 'stop' })).data.stopped, true);
    await new Promise((done) => setTimeout(done, 3000));
    assert.equal(runningFrom(desk), 0, 'programs were left running after the desk closed');
    assert.equal(await stillListening(desk), 0, 'the desk still answers after it closed');
    say('closed. Nothing is left running. All good.');
  } finally {
    await client.close();
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
