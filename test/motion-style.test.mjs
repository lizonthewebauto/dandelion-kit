import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creativeProblems } from '../core/edit/motion-creative.mjs';
import { nativeBeat, scriptCues } from '../core/edit/motion-beats.mjs';
import { saveMotionStoryboard } from '../core/edit/motion-editor.mjs';

function story() {
  const lines = [
    ['text', 'Look at the result'], ['chart', '42% of replies'], ['talk', 'Now try this'],
    ['diagram', 'Pick, cut, save'], ['text', 'Done'], ['ui', 'Comment TRY'],
  ];
  const beats = lines.map(([kind, said], i) => ({ kind, at: i * 2, said, idea: 'Point ' + i, visual: 'Illustrate ' + said }));
  return { theme: 'modern', footage: { duration: 12 }, visual_plan: { beats } };
}

test('a script-aware save makes real timed native layers and preserves them on readback', async t => {
  const root = mkdtempSync(join(tmpdir(), 'kit-scenes-'));
  mkdirSync(join(root, 'projects'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const board = story();
  Object.assign(board.visual_plan.beats[1], { sound: { cue: 'tick' } });
  Object.assign(board.visual_plan.beats[3], { sound: { cue: null } });
  const saved = await saveMotionStoryboard(root, 'entry', board);
  assert.deepEqual(saved.direction.revision_needed, []);
  const [, number, arrow, steps, text, comment] = saved.storyboard.overlays;
  assert.equal(number.piece, 'overlays/stat-card');
  assert.ok(number.offset > 1.35);
  assert.equal(arrow.piece, 'overlays/mark-arrow');
  assert.deepEqual([number.props.value, number.props.suffix, number.props.label, number.sound], [42, '%', 'of replies', 'tick']);
  assert.equal(steps.piece, 'overlays/list');
  assert.equal(steps.props.numbered, false);
  assert.deepEqual(steps.props.items, ['Pick','cut','save']);
  assert.equal(steps.sound, null);
  assert.equal(text.piece, 'overlays/big-word');
  assert.deepEqual([comment.start, comment.props.lines[0].mark], [10, 'TRY']);
  assert.deepEqual(saved.storyboard.layouts, []);
  assert.equal((await saveMotionStoryboard(root, 'entry', saved.storyboard)).hash, saved.hash);
  const quiet = await saveMotionStoryboard(root, 'quiet', { ...board, creative_mode: 'calm' });
  assert.deepEqual(quiet.direction.revision_needed, []);
  assert.equal(quiet.storyboard.overlays, undefined);
});
test('unknown values, changing numbers, missing face space and hand-placed pieces stay manual', () => {
  const auto = (said, extra = {}, track = []) => nativeBeat({ at: 0, kind: 'chart', said, ...extra }, 2, 'modern', track);
  for (const line of ['About half', 'from 2 to 4 items', '3.5k readers', '125% higher', '-8% fewer']) assert.equal(auto(line), undefined);
  assert.equal(auto('7 seats', {piece: 'overlays/picture-pop'}), undefined);
  assert.equal(auto('7 seats', {}, [[0, .1, .1, .2, .3, 0]]), undefined);
  assert.equal(auto('Up to $20 each')?.props.prefix, 'Up to $');
  assert.equal(scriptCues([{start: 1.25, text: '55%'}])[0].at, 1.25);
});
test('same static text boxes and labels passed off as pictures fail even with three claimed kinds', () => {
  const board = story();
  const overlays = board.visual_plan.beats.map((b, i) => {
    const piece = i === 5 ? 'overlays/underline-sweep' : 'overlays/label-tabs';
    Object.assign(b, {piece});
    return {piece, props: {lines:[b.said],color: i%2 ? '#111111' : '#ffffff'}, start:b.at, end:b.at+2};
  });
  const layouts = overlays.map(({start}, i) => ({to:'full', at:start, x:180, y:500+i*8,width:720,height:1280}));
  const weak = { ...board, overlays, layouts };
  const problems = creativeProblems(weak).join(' ');
  assert.match(problems, /same title layout/);
  assert.match(problems, /same lower box/);
  assert.match(problems, /cannot show the promised ui/);
  assert.deepEqual(creativeProblems({ ...weak, creative_mode:'calm' }), []);
  assert.match(creativeProblems({ ...weak, creative_mode:'calm', overlays:[{piece:'overlays\/picture-pop', start:0, end:2}] }).join(' '), /Attach the real picture/);
});

test('the checklist follows spoken cues and never adds the sample title or invented steps', () => {
  const beat = { kind:'diagram', said:'Plan, draft, send', at:1 };
  const words = ['Plan,','draft,','send.'].map((text,i)=>({text,start:[1.25,1.75,2.5][i]}));
  const checklist = nativeBeat(beat, 3, 'fashion', [], words);
  assert.ok(checklist);
  assert.equal(checklist.piece, 'overlays/ui-checklist');
  assert.equal(checklist.props.title, '');
  assert.deepEqual(checklist.props.items.map(i => i.at), [.25,.75,1.5]);
  assert.equal(nativeBeat({...beat, steps:['Plan','spend']}, 3, 'fashion', [], words), undefined);
  assert.equal(nativeBeat(beat, 3, 'unknown', [], words), undefined);
});
