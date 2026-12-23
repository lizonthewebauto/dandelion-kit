import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { detectFfmpeg } from '../core/media/ffmpeg.mjs';
import { creativeProblems } from '../core/edit/motion-creative.mjs';
import { motionHash, motionLibrary, motionProcess, motionScript, motionProjectPath, saveMotionStoryboard, validateMotionStoryboard } from '../core/edit/motion-editor.mjs';
import { motionJob } from '../server/tools/video_editor.mjs';
import { needsCompatibilityRuntime, compatibilityRuntimeSupported } from '../core/media/inference-runtime.mjs';

test('only Intel Macs select the separate compatibility runtime', () => {
  assert.equal(needsCompatibilityRuntime('darwin', 'x64'), true);
  assert.equal(needsCompatibilityRuntime('darwin', 'arm64'), false);
  assert.equal(needsCompatibilityRuntime('win32', 'x64'), false);
  assert.equal(compatibilityRuntimeSupported('darwin', 'x64', '22.4.0'), true);
  assert.equal(compatibilityRuntimeSupported('darwin', 'x64', '22.3.0'), false);
  assert.equal(compatibilityRuntimeSupported('darwin', 'x64', '21.6.0'), false);
});

const plan = () => ({
  title: 'Engineering test', theme: 'modern', plan: 'plan.json', footage: { file: 'footage.mp4', duration: 12 },
  visual_plan: { beats: ['text', 'chart', 'talk', 'diagram', 'text', 'object'].map((kind, i) => ({ said: 'Source line ' + i, idea: 'Explain line ' + i, visual: 'Picture for line ' + i, at: i * 2, kind,
    piece: ['text/headline-slam', 'd3/bar-chart', null, 'overlays/staircase', 'text/keyword-slam', 'three/panel-ring'][i] })) },
  layouts: [{ at: 4, to: 'card' }],
  overlays: [{ piece: 'text/headline-slam', start: 0, end: 2 }, { piece: 'd3/bar-chart', start: 2, end: 4 }, { piece: 'overlays/staircase', start: 6, end: 8 }, { piece: 'text/keyword-slam', start: 8, end: 10 }, { piece: 'three/panel-ring', props: { word: 'NEXT' }, start: 10, end: 12 }],
});

test('a caption and zoom edit fails the default creative gate', () => {
  assert.match(creativeProblems({ footage: { duration: 12 }, zooms: [{ start: 0, end: 12, scale: 1.1 }] }).join(' '), /visual_plan/);
  const boring = plan(); boring.visual_plan.beats.forEach(b => { b.kind = 'text'; }); boring.overlays = [];
  const result = creativeProblems(boring).join(' ');
  assert.match(result, /three meaningful/); assert.match(result, /three visual kinds/); assert.match(result, /third/); assert.match(result, /first second/);
});

test('an explained, varied sequence passes; long gaps and incomplete ideas fail', () => {
  assert.deepEqual(creativeProblems(plan()), []);
  const gap = plan(); gap.visual_plan.beats[2].at = 11;
  assert.match(creativeProblems(gap).join(' '), /new visual moment/);
  const incomplete = plan(); incomplete.visual_plan.beats[0].idea = '';
  assert.match(creativeProblems(incomplete).join(' '), /needs said, idea, visual/);
});

test('an explicit calm choice still needs a semantic plan', () => {
  const calm = { ...plan(), creative_mode: 'calm', overlays: [] };
  assert.deepEqual(creativeProblems(calm), []);
  assert.ok(creativeProblems({ creative_mode: 'calm' }).length);
});

test('free voice policy preserves recorded voice, uses a verified female default and refuses paid providers', () => {
  assert.equal(validateMotionStoryboard({}).voice.voice, 'af_maple');
  assert.equal(validateMotionStoryboard({ voice: { provider: 'recorded' } }).voice.provider, 'recorded');
  assert.throws(() => validateMotionStoryboard({ voice: { provider: 'elevenlabs' } }), /free local voice/);
  assert.throws(() => validateMotionStoryboard({ overlays: [{ props: { image: 'https://example.com/p.jpg' } }] }), /local project assets/);
  assert.doesNotThrow(() => validateMotionStoryboard({ shots: [{ narration: 'Say https://example.com clearly.' }] }));
});

test('screen recordings do not acquire a made-up face target or person effect', () => {
  assert.throws(() => validateMotionStoryboard({ dandelion_no_face: true, overlays: [{ behind: 'person' }] }), /No person/);
  assert.throws(() => validateMotionStoryboard({ dandelion_no_face: true, zooms: [{ scale: 1.1 }] }), /explicit cx and cy/);
  assert.throws(() => validateMotionStoryboard({ dandelion_no_face: true, layouts: [{ to: 'pip' }] }), /focus:0/);
  assert.doesNotThrow(() => validateMotionStoryboard({ dandelion_no_face: true, layouts: [{ to: 'pip', focus: 0 }], zooms: [{ scale: 1.1, cx: 0.5, cy: 0.5 }] }));
});

test('motion scripts use the FFmpeg picked by doctor and preserve their other settings', async t => {
  const ffmpeg = await detectFfmpeg();
  if (!ffmpeg.found || !ffmpeg.path) return t.skip('FFmpeg unavailable');
  const env = { PATH: 'other-bin', CONTENTSKILLS_JOBS: '1' };
  const result = await motionProcess(process.execPath, ['-e', 'console.log(JSON.stringify([process.env.PATH,process.env.CONTENTSKILLS_JOBS]))'], { env });
  assert.deepEqual(JSON.parse(result), [[dirname(ffmpeg.path), 'other-bin'].join(delimiter), '1']);
  assert.equal(env.PATH, 'other-bin');
  assert.match(await motionProcess('ffmpeg', ['-version'], { env }), /ffmpeg version/i);
});

test('the step runner finishes after async work despite an idle handle and preserves a failed QA exit code', async () => {
  const root = mkdtempSync(join(tmpdir(), 'motion-runner-'));
  mkdirSync(join(root, 'pipeline'));
  try {
    writeFileSync(join(root, 'pipeline/check.mjs'), 'await new Promise(r=>setTimeout(r,10)); console.log("checked"); setInterval(()=>{},1000);');
    assert.equal(await motionScript(root, 'check.mjs', [], { timeout: 3000 }), 'checked');
    writeFileSync(join(root, 'pipeline/make.mjs'), 'await new Promise(r=>setTimeout(r,10)); console.log("QA failed"); process.exitCode=1; setInterval(()=>{},1000);');
    await assert.rejects(() => motionScript(root, 'make.mjs', [], { timeout: 3000 }), /QA failed/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('storyboard writes preserve versions and save the real visual plan', async () => {
  const root = mkdtempSync(join(tmpdir(), 'motion-json-'));
  try {
    mkdirSync(join(root, 'projects'));
    const old = await saveMotionStoryboard(root, 'qa', plan());
    const next = plan(); next.title = 'Revised test';
    const changed = await saveMotionStoryboard(root, 'qa', next);
    assert.notEqual(old.hash, changed.hash);
    assert.equal(motionHash(old.storyboard), old.hash);
    assert.deepEqual(JSON.parse(readFileSync(join(root, 'projects/qa/history', `${old.hash}.json`), 'utf8')), old.storyboard);
    assert.deepEqual(JSON.parse(readFileSync(join(root, 'projects/qa/plan.json'), 'utf8')), next.visual_plan);
    assert.throws(() => motionProjectPath('../outside', root), /project name/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('catalog discovery searches shared entries and follows theme inheritance', () => {
  const root = mkdtempSync(join(tmpdir(), 'motion-library-'));
  const json = (path, data) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), JSON.stringify(data)); };
  try {
    mkdirSync(join(root, 'library/ui'), { recursive: true });
    json('library/themes/base/theme.json', { id: 'base' });
    json('library/themes/child/theme.json', { id: 'child', extends: 'base' });
    json('library/themes/base/d3/catalog.json', { id: 'd3', items: [{ piece: 'd3/chart', description: 'Animated chart' }] });
    json('library/_shared/common/overlays/catalog.json', { id: 'overlays', items: [{ piece: 'overlays/stat-card' }] });
    const result = motionLibrary(root, { theme: 'child', query: 'animated chart' });
    assert.equal(result.matches, 1); assert.equal(result.total_entries, 2);
    assert.equal(result.entries[0].piece, 'd3/chart');
    assert.throws(() => motionLibrary(root, { theme: '../../' }), /Choose one/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('fixed argument process execution preserves literal shell characters', async () => {
  const literal = 'a; $(secret) `command` and spaces';
  assert.equal(await motionProcess(process.execPath, ['-e', 'process.stdout.write(process.argv[1])', literal]), literal);
});

test('identical background calls join one job and completed work is not repeated', async () => {
  let started = 0;
  const start = async () => { started++; await new Promise(r => setTimeout(r, 15)); return { done: true }; };
  const [a, b] = await Promise.all([motionJob('dedupe-test', start), motionJob('dedupe-test', start)]);
  assert.deepEqual(a, { done: true }); assert.deepEqual(b, a); assert.equal(started, 1);
  assert.deepEqual(await motionJob('dedupe-test', start), a); assert.equal(started, 1);
});
