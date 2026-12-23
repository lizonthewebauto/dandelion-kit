// The video desk: installing the pinned download, starting it, and passing work to it. A small stand-in plays the
// real desk, with the same folder, the same addresses and the same rules about who may do what.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const home = mkdtempSync(join(tmpdir(), 'kit desk '));
process.env.DANDELION_KIT_HOME = home;
process.env.DANDELION_DESK_RELEASE = join(home, 'release.json');
const desk = await import('../core/desk/desk.mjs');
const { tool } = await import('../server/tools/video_desk.mjs');
const INNER = desk.TOOL_PREFIX.slice(0, -1);
const freePort = () => new Promise((done) => { const server = createServer().listen(0, '127.0.0.1', () => { const { port } = /** @type {any} */ (server.address()); server.close(() => done(port)); }); });
const ports = { web: await freePort(), api: await freePort(), mcp: await freePort(), preview: await freePort() };

const SETUP = `
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
const ready = existsSync('.pipeline/.tools/big-tool');
if (process.argv.includes('--check')) { console.log(JSON.stringify({ missing: [], parts: { tool: ready }, ready, smart_app_control: false })); process.exit(0); }
if (existsSync('../fail')) { console.error('\\nSetup stopped: a video tool did not install.'); process.exit(1); }
mkdirSync('.pipeline/.tools', { recursive: true });
if (!ready) writeFileSync('.pipeline/.tools/big-tool', String(Date.now()));
console.log('ready');
`;
const SERVER = `
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const { ports } = JSON.parse(readFileSync('${INNER}.json', 'utf8'));
const data = process.env.CONTENTSKILLS_DATA;
const file = join(data, 'local.json');
if (!existsSync(file)) writeFileSync(file, JSON.stringify({ userId: 'u1', userToken: 'person', agentToken: 'helper' }));
const own = JSON.parse(readFileSync(file, 'utf8'));
let stored = null;
const listen = (name, handle) => createServer(async (req, res) => {
  const parts = []; for await (const part of req) parts.push(part);
  const answer = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  handle(req, Buffer.concat(parts), answer, res);
}).listen(ports[name], '127.0.0.1');
listen('web', (req, body, answer, res) => { res.end('<h1>desk</h1>'); });
listen('api', (req, body, answer, res) => {
  if (req.url === '/put') { stored = body; return answer(200, {}); }
  if (req.url === '/made-status') return answer(200, {running:false,scale:1,code:0,qa:'PASS'});
  if (req.url === '/draft-status') return answer(200, {running:false,scale:.5,code:0,qa:'PASS'});
  if (req.url === '/qa') return answer(200, {status:'PASS'});
  if (req.url.startsWith('/layout/')) return answer(200, {
    W:1080, H:1920, fps:30, captions:true, words:[['Hello',0,.03]],
    frames:[{t:0, cutaway:true, hidden:req.url.endsWith('/hidden'), caption:{text:'Hello',font:60,runs:[{}],rect:[100,1100,900,1200]}}]
  });
  if (req.url === '/cut') { res.end(stored ?? 'finished video'); return; }
  if (req.headers.authorization !== 'Bearer ' + own.agentToken) return answer(401, { error: { message: 'no' } });
  if (req.url === '/v1/me') return answer(200, { id: own.userId });
  if (req.url.endsWith('/uploads')) { const { path } = JSON.parse(body); return answer(200, { file: { id: 'f1', path }, upload: { url: 'http://localhost:' + ports.api + '/put', method: 'PUT', headers: { 'content-type': 'video/mp4' } } }); }
  if (req.url.endsWith('/files/f1/complete')) return answer(200, {});
  const key = req.url.split('/')[3];
  if (req.url.endsWith('/jobs')) {
    const file = (path, route) => ({path, url:'http://localhost:' + ports.api + route});
    const outputs = [file('out/cut.mp4','/cut'),file('out/make-status.json',key === 'draft' ? '/draft-status' : '/made-status'),file('out/qa.json','/qa'),file('out/layout.json','/layout/' + key)];
    return answer(200, {jobs:key==='new' ? [] : [{id:'j1',kind:'make',status:'succeeded',revision:1,outputs}]});
  }
  if (req.url === '/v1/projects/' + key) return answer(200, { revision:key==='stale'?2:1, approval:{approved:key!=='waiting'} });
  answer(404, { error: { message: 'There is no project with that name.' } });
});
listen('mcp', (req, body, answer, res) => {
  const { method, params } = JSON.parse(body);
  const result = method === 'tools/list'
    ? { tools: [{ name: '${INNER}_start_job', description: 'Start a job.\\nMore about it.', inputSchema: { type: 'object' } }] }
    : params.arguments.storyboard ? {content:[{ type:'text', text:JSON.stringify(params.arguments) }]}
    : params.arguments.kind === 'make' ? { isError: true, content: [{ type: 'text', text: 'The person has not approved this storyboard.' }] }
    : { content: [{ type: 'text', text: 'started ' + params.arguments.kind }, { type: 'image', mimeType: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' }] };
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  res.end('event: message\\ndata: ' + JSON.stringify({ jsonrpc: '2.0', id: 1, result }) + '\\n\\n');
});
`;

/** Pack a stand-in desk and point the Kit at it. @param {string} version */
function release(version) {
  const source = mkdtempSync(join(home, 'pack-'));
  const inner = join(source, INNER);
  mkdirSync(join(inner, 'packages/local/dist'), { recursive: true });
  writeFileSync(join(inner, `${INNER}.json`), JSON.stringify({ version, name: 'Test desk', toolPrefix: desk.TOOL_PREFIX, ports }));
  writeFileSync(join(inner, 'setup.mjs'), SETUP);
  writeFileSync(join(inner, 'packages/local/dist/index.mjs'), SERVER);
  execFileSync('tar', ['-czf', 'desk.tgz', INNER], { cwd: source });
  const file = join(source, 'desk.tgz');
  const bytes = readFileSync(file);
  const about = { version, url: pathToFileURL(file).href, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
  writeFileSync(join(home, 'release.json'), JSON.stringify(about));
  return about;
}
const run = (/** @type {any} */ args) => tool.run({ folder: 'assets', ...args }, { progress() {} });
const app = join(home, 'video-desk/app');
after(async () => { await desk.stopDesk().catch(() => {}); rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

test('a Kit with no desk release yet says so and changes nothing', async () => {
  writeFileSync(join(home, 'release.json'), JSON.stringify({ version: '0.0.0', url: '', sha256: '', bytes: 0 }));
  assert.equal((await desk.deskStatus()).available, false);
  await assert.rejects(desk.setupDesk(), /not part of this Kit version/);
  assert.equal(existsSync(join(home, 'video-desk')), false);
});

test('only the exact pinned download is installed', async () => {
  const about = release('1.0.0');
  writeFileSync(join(home, 'release.json'), JSON.stringify({ ...about, sha256: '0'.repeat(64) }));
  await assert.rejects(desk.setupDesk(), /does not match/);
  assert.equal(existsSync(app), false);
  await assert.rejects(run({ action: 'open' }), /not set up yet/);
});

test('setup installs it, and status says it is ready', async () => {
  release('1.0.0');
  const stages = /** @type {string[]} */ ([]);
  const status = await desk.setupDesk((text) => stages.push(text));
  assert.equal(status.ready, true);
  assert.equal(status.version, '1.0.0');
  assert.equal(status.running, false);
  assert.ok(stages.includes('Unpacking'));
  assert.equal(existsSync(join(home, 'video-desk/setup.lock')), false);
});

test('opening it twice starts it once', async () => {
  const [first, second] = await Promise.all([run({ action: 'open' }), run({ action: 'open', project: 'made' })]);
  assert.equal(first.data?.page, `http://localhost:${ports.web}/`);
  assert.equal(second.data?.page, `http://localhost:${ports.web}/projects/made`);
  assert.equal((await run({ action: 'open' })).data?.started, false);
  assert.equal((await run({ action: 'status' })).data?.running, true);
});

test('the desk tools can be listed, read in full and run', async () => {
  const listed = await run({ action: 'tools' });
  assert.deepEqual(listed.data?.tools, [{ name: `${INNER}_start_job`, about: 'Start a job.' }]);
  assert.deepEqual((await run({ action: 'tools', tool: `${INNER}_start_job` })).data?.tools.input, { type: 'object' });
  await assert.rejects(run({ action: 'tools', tool: 'nothing' }), /no tool called nothing/);
  const ran = await run({ action: 'call', tool: `${INNER}_start_job`, arguments: { kind: 'stills' } });
  assert.equal(ran.text, 'started stills');
  assert.equal(ran.images?.[0].mimeType, 'image/jpeg');
});

test('desk proposals repair hidden captions before review, preserving the revision and caller input', async () => {
  for (const name of ['create_project','save_storyboard']) {
    const args = {name:'demo',expectedRevision:2,storyboard:{theme:'modern',footage:{duration:2},captionTrack:[{start:1,end:2,hide:true}]}};
    const result = await run({ action:'call', tool:INNER + '_' + name, arguments:args });
    const saved = JSON.parse(String(result.text));
    assert.equal(saved.expectedRevision, 2);
    assert.equal(saved.storyboard.captions, 'ink-tab');
    assert.equal(saved.storyboard.captionTrack[0].style, 'outline-pop');
    assert.equal(args.storyboard.captionTrack[0].hide, true);
  }
});

test('a video the person has not approved is refused, and the refusal is passed on as a failure', async () => {
  const refused = await run({ action: 'call', tool: `${INNER}_start_job`, arguments: { kind: 'make' } });
  assert.equal(refused.isError, true);
  assert.match(String(refused.text), /has not approved/);
});

test('a tool call never carries the key that stands for the person', () => {
  const code = readFileSync(new URL('../core/desk/desk.mjs', import.meta.url), 'utf8');
  assert.equal(code.includes('userToken'), false);
});

test('a file goes into a project and the finished video comes out, never over an older one', async () => {
  const take = join(home, 'My take (1).MP4');
  writeFileSync(take, 'a recording');
  const added = await run({ action: 'add_file', project: 'made', path: take, folder: 'raw' });
  assert.equal(added.data?.use_in_storyboard, 'projects/made/raw/My-take-1.mp4');
  assert.equal((await run({ action: 'render_status', project: 'made' })).data?.jobId, 'j1');
  for (const project of ['stale','waiting']) await assert.rejects(run({ action: 'save_video', project }), /no finished video yet/);
  await assert.rejects(run({ action: 'save_video', project: 'draft' }), /draft/);
  await assert.rejects(run({ action: 'save_video', project: 'hidden' }), /Caption missing/);
  const saved = await run({ action: 'save_video', project: 'made' });
  assert.equal(readFileSync(saved.data?.path, 'utf8'), 'a recording');
  const again = await run({ action: 'save_video', project: 'made' });
  assert.match(again.data?.path, /made-2\.mp4$/);
  await assert.rejects(run({ action: 'save_video', project: 'new' }), /no finished video yet/);
  await assert.rejects(run({ action: 'add_file', project: 'made', path: join(home, 'release.txt') }), /could not find/);
  await assert.rejects(run({ action: 'add_file', project: 'made' }), /needs the path/);
});

test('an update keeps the projects and the big tools, and closes the old desk first', async () => {
  const tools = join(app, '.pipeline/.tools/big-tool');
  const before = readFileSync(tools, 'utf8');
  const keys = readFileSync(join(home, 'video-desk/data/local.json'), 'utf8');
  release('1.1.0');
  assert.equal((await desk.deskStatus()).update_waiting, true);
  const status = await desk.setupDesk();
  assert.equal(status.version, '1.1.0');
  assert.equal(status.running, false);
  assert.equal(readFileSync(tools, 'utf8'), before);
  assert.equal(readFileSync(join(home, 'video-desk/data/local.json'), 'utf8'), keys);
  for (const left of ['old', 'new']) assert.equal(existsSync(join(home, 'video-desk', left)), false);
  assert.equal((await run({ action: 'open' })).data?.started, true);
});

test('stop closes it, and a setup that fails says why in plain words', async () => {
  assert.equal((await run({ action: 'stop' })).data?.stopped, true);
  assert.equal((await desk.deskStatus()).running, false);
  writeFileSync(join(home, 'video-desk/fail'), '');
  await assert.rejects(desk.setupDesk(), /^Error: a video tool did not install\.$/);
  assert.ok(statSync(join(home, 'video-desk/setup.log')).size > 0);
});

test('stop ends the desk and leaves another program alone, even when the saved program number is that other program', async () => {
  await desk.openDesk();
  assert.equal((await desk.deskStatus()).running, true);
  // After a crash or a restart the saved number can belong to something else on the computer.
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true });
  try {
    const file = join(home, 'video-desk/running.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), pid: other.pid }));
    assert.equal((await run({ action: 'stop' })).data?.stopped, true);
    assert.equal((await desk.deskStatus()).running, false);
    await assert.rejects(fetch(`http://127.0.0.1:${ports.api}/v1/me`));
    assert.equal(other.exitCode, null, 'the other program was ended');
    assert.doesNotThrow(() => process.kill(/** @type {number} */ (other.pid), 0));
  } finally {
    other.kill();
  }
});

test('on Windows, stop still ends the desk when the first way of ending it does nothing', { skip: process.platform !== 'win32' }, async () => {
  await desk.openDesk();
  // A stand-in for the Windows tool that ends a program and the ones it started: it runs, and ends nothing.
  const fake = mkdtempSync(join(tmpdir(), 'kit fake '));
  const system = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32');
  writeFileSync(join(fake, 'taskkill.exe'), readFileSync(join(system, 'where.exe')));
  const before = process.env.PATH;
  process.env.PATH = `${fake};${before}`;
  try {
    assert.equal((await run({ action: 'stop' })).data?.stopped, true);
  } finally {
    process.env.PATH = before;
    rmSync(fake, { recursive: true, force: true });
  }
  assert.equal((await desk.deskStatus()).running, false);
  await assert.rejects(fetch(`http://127.0.0.1:${ports.api}/v1/me`));
});

test('stop leaves a saved program number alone when nothing of ours is running', async () => {
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', windowsHide: true });
  try {
    const file = join(home, 'video-desk/running.json');
    writeFileSync(file, JSON.stringify({ pid: other.pid, version: '1.0.0' }));
    assert.equal((await run({ action: 'stop' })).data?.stopped, false);
    assert.equal(existsSync(file), false);
    assert.equal(other.exitCode, null, 'the other program was ended');
    assert.doesNotThrow(() => process.kill(/** @type {number} */ (other.pid), 0));
  } finally {
    other.kill();
  }
});

test('on Windows, a program still at work in a folder is stopped, and one outside it is left alone', { skip: process.platform !== 'win32' }, async () => {
  const { spawn } = await import('node:child_process');
  const folder = mkdtempSync(join(tmpdir(), 'desk-left-'));
  const other = mkdtempSync(join(tmpdir(), 'desk-other-'));
  const wait = "setInterval(() => {}, 1000)";
  const inside = spawn(process.execPath, ['-e', wait, join(folder, 'video.mp4')], { stdio: 'ignore', windowsHide: true });
  const outside = spawn(process.execPath, ['-e', wait, join(other, 'video.mp4')], { stdio: 'ignore', windowsHide: true });
  try {
    const gone = new Promise((done) => inside.once('exit', done));
    assert.equal(await desk.stopLeftIn(folder), 1);
    await gone;
    assert.equal(outside.exitCode, null);
    assert.equal(await desk.stopLeftIn(folder), 0);
  } finally {
    inside.kill(); outside.kill();
    rmSync(folder, { recursive: true, force: true }); rmSync(other, { recursive: true, force: true });
  }
});

