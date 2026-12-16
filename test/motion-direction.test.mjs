import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { creativeProblems } from '../core/edit/motion-creative.mjs';
import { saveMotionStoryboard } from '../core/edit/motion-editor.mjs';
import { attachMotionAsset } from '../core/edit/motion-assets.mjs';
import { inspectFrames } from '../core/edit/motion-inspect.mjs';
import { comparableResults, recordFeedback } from '../core/edit/motion-feedback.mjs';

const setup = t => {
  const root = mkdtempSync(join(tmpdir(), 'kit-direction-'));
  mkdirSync(join(root, 'projects'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  return root;
};
const shotBoard = () => {
  const beats = ['text/headline-slam','d3/bar-chart','three/panel-ring'].map((piece, i) =>
    ({ at: i * 3, kind: ['text','chart','object'][i], piece, said: ['Show the result', 'One two three', 'Turn the page'][i], idea: 'Idea ' + i, visual: 'Scene ' + i }));
  return { theme: 'modern', visual_plan: { beats }, shots: beats.map(b => ({ narration: b.said, duration: 3, candidates: [{ status: 'usable', visual: { piece: b.piece, props: b.kind === 'object' ? { word: 'PAGE' } : {} } }] })) };
};
test('rejected candidates, false promises, repeated graphics and uncovered tails fail', () => {
  const board = shotBoard();
  assert.deepEqual(creativeProblems(board), []);
  const words = board.visual_plan.beats.map(b => ({ text: b.said, start: b.at, end: b.at + .5 }));
  assert.deepEqual(creativeProblems(board, { words, shots: words.map(w => ({ end: w.start + 3 })) }), []);
  words[1].text = 'A completely different phrase';
  assert.match(creativeProblems(board, { words, shots: words.map(w => ({ end: w.start + 3 })) }).join(' '), /actual spoken phrase/);
  const unresolved = structuredClone(board);
  unresolved.shots[2].candidates[0].visual.props = {};
  assert.match(creativeProblems(unresolved).join(' '), /real panels/);
  const one = structuredClone(board);
  one.shots = [{ ...one.shots[0], duration: 9, candidates: one.shots.map(({ candidates }, i) => ({ ...candidates[0], status: i ? 'rejected' : 'usable' })) }];
  assert.match(creativeProblems(one).join(' '), /three meaningful/);
  const repeats = structuredClone(board);
  repeats.shots.forEach(s => { s.candidates[0].visual = { piece: 'd3/bar-chart', props: {} }; });
  assert.match(creativeProblems(repeats).join(' '), /repeats the same picture/);
  const pick = structuredClone(board);
  pick.shots[1].candidates.push(pick.shots[2].candidates[0]);
  Object.assign(pick.shots[1], { pick: 1 });
  assert.match(creativeProblems(pick).join(' '), /needs d3\/bar-chart/);
  board.shots[2].duration = 15;
  assert.match(creativeProblems(board).join(' '), /6.0 and 21.0/);
});
test('the actual saved shot includes motion, sound and a visible hook with stable history', async t => {
  const root = setup(t);
  const result = await saveMotionStoryboard(root, 'one', shotBoard());
  const { shots } = result.storyboard;
  assert.equal(result.direction.ready_for_check, true);
  assert.equal(shots[0].candidates[0].overlay[0].piece, 'overlays/picture-pop');
  assert.equal(shots[1].transition.name, 'strip_wipe');
  assert.equal(shots[1].sounds[0].name, 'tick');
  assert.equal((await saveMotionStoryboard(root, 'one', result.storyboard)).hash, result.hash);
  const two = await saveMotionStoryboard(root, 'two', shotBoard());
  assert.notEqual(two.storyboard.shots[1].transition.name, shots[1].transition.name);
  const calm = await saveMotionStoryboard(root, 'slower', { ...shotBoard(), creative_mode: 'calm', autoSounds: false });
  assert.equal(calm.storyboard.shots[1].transition, undefined);
  assert.equal(calm.storyboard.autoSounds, false);
});
test('real frame zero, small words and a static stretch stop delivery', () => {
  const frames = Buffer.alloc(96 * 128 * 16);
  const layout = { W: 1080, frames: [{ t: 0, texts: [['opening','PLAN',16], ['opening','STEP',16]] }, { t: .4, texts: [['opening','STEP',57]] }] };
  const result = inspectFrames(frames, layout);
  assert.match(result.revision_needed.join(' '), /almost blank/);
  assert.match(result.revision_needed.join(' '), /PLAN/);
  assert.doesNotMatch(result.revision_needed.join(' '), /STEP/);
  assert.match(result.revision_needed.join(' '), /holds from/);
});
test('a real local proof compiles to a marked detail and returns to the speaker', async t => {
  const root = setup(t);
  const file = join(root, 'detail.png');
  await sharp({ create: { width: 800, height: 400, channels: 3, background: '#069' } }).png().toFile(file);
  const { asset_url } = await attachMotionAsset(root, 'screen', file);
  const { beats } = shotBoard().visual_plan;
  const board = { footage: { duration: 9 }, dandelion_no_face: true, visual_plan: { beats: [
    { ...beats[0], piece: undefined }, { ...beats[1], kind: 'ui', proof: { asset_url, focus: { cx: .5, cy: .5, w: .4, h: .3 } } },
    { ...beats[2], kind: 'text', piece: undefined },
  ] } };
  const { storyboard, direction, hash } = await saveMotionStoryboard(root, 'screen', board);
  assert.deepEqual(direction.revision_needed, []);
  assert.equal(storyboard.overlays[1].props.src, asset_url);
  assert.equal(storyboard.overlays[2].piece, 'overlays/mark-circle');
  assert.equal(storyboard.overlays[2].offset * 2, storyboard.overlays[2].start);
  assert.match(storyboard.overlays[3].props.src, /detail-/);
  assert.equal(storyboard.layouts[0].focus, 0);
  assert.equal(storyboard.layouts[1].to, 'full');
  assert.equal((await saveMotionStoryboard(root, 'screen', storyboard)).hash, hash);
  await assert.rejects(() => saveMotionStoryboard(root, 'wrong-project', board), /asset_url/);
});
test('feedback uses matching distinct posts and never invents an observation', async t => {
  const root = setup(t);
  const audience = { account: 'demo', platform: 'shorts' };
  const add = (post_id, duration, drop_seconds) => recordFeedback(root, post_id, { hash: post_id, duration },
    { ...audience, post_id, views: 200, source: 'creator analytics', average_watch_seconds: 6.1, drop_seconds });
  await add('a', 9, 3);
  await add('b', 20, 3);
  await add('a', 9, 3.2);
  assert.deepEqual((await comparableResults(root, 'next', audience, 9))?.review_at, []);
  await add('c', 9, 3.1);
  const next = await saveMotionStoryboard(root, 'next', { ...shotBoard(), audience });
  assert.deepEqual(next.direction.feedback?.review_at, [3.15]);
  assert.equal((await comparableResults(root, 'next', { ...audience, account: 'different' }, 9))?.comparable_edits, 0);
  await assert.rejects(() => add('d', 9, 10), /measured/);
});
