import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dispatchMotionAction } from '../server/tools/video_editor.mjs';

test('review reads new notes without a storyboard edit while renders still join', async () => {
  let notes = ['Move the title'];
  let hash = 'first';
  let builds = 0;
  const run = async args => {
    if (args.action === 'read') return { hash };
    if (args.action === 'review') return { notes: [...notes] };
    builds++;
    return { output: builds };
  };
  const review = { action: 'review', project: 'fresh-notes-regression' };
  assert.deepEqual(await dispatchMotionAction(review, run), { notes: ['Move the title'] });
  notes = ['Title fixed. Shorten the last shot'];
  assert.deepEqual(await dispatchMotionAction(review, run), { notes });
  const render = { action: 'render', project: 'fresh-notes-regression', quality: 'draft' };
  assert.deepEqual(await dispatchMotionAction(render, run), { output: 1 });
  assert.deepEqual(await dispatchMotionAction(render, run), { output: 1 });
  assert.equal(builds, 1);
  hash = 'revised';
  assert.deepEqual(await dispatchMotionAction(render, run), { output: 2 });
});
