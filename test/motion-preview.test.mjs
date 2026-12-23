import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPreviewLayout, inspectFrames } from '../core/edit/motion-inspect.mjs';
import { motionJob } from '../server/tools/video_editor.mjs';
import { friendlyError } from '../server/lib/kit.mjs';

const sample = (px, text = 'Leave a reply') => ({
  W: 1080, frames: [{t: 1.5, texts: [['overlays/ui-comment', text, px]]}],
});
const graphic = Buffer.alloc(96 * 128);
graphic.fill(255, graphic.length / 2);

test('the preview and export flag the same small label and accept the phone limit', () => {
  const small = sample(32);
  const output = inspectFrames(graphic, small);
  assert.equal(output.revision_needed.length, 1);
  assert.throws(() => checkPreviewLayout(small, {}), /1\.50s.*ui-comment.*Leave a reply/);
  const legible = sample(33);
  assert.doesNotThrow(() => checkPreviewLayout(legible, {}));
  assert.deepEqual(inspectFrames(graphic, legible).revision_needed, []);
});

test('the preview allows an entrance that grows to full size and still checks speech', () => {
  const moving = sample(12);
  moving.frames.push({ t: 2, texts: [['overlays/ui-comment', 'Leave a reply', 52]] });
  assert.doesNotThrow(() => checkPreviewLayout(moving, {}));
  assert.throws(() => checkPreviewLayout(moving, {footage: {duration: 3}}), /Missing timed words/);
});

test('the caller gets a short fix and time even for multiline graphic text', async () => {
  const result = await motionJob('preview-size', async () => checkPreviewLayout(sample(28, 'Check\nthis'), {}))
    .then(() => assert.fail('expected a small label failure'), error => friendlyError(error));
  assert.match(result.text, /1\.50s.*Check this.*[Ee]nlarge/);
  assert.doesNotMatch(result.text, /\n|kit log/);
});

test('a native layout failure names the problem without showing the process log', async () => {
  const result = await motionJob('preview-layout', async () => {
    throw new Error('Fix the storyboard first:\n  - Raise the panel by 20 px.\n    at private/path');
  }).then(() => assert.fail('expected a layout failure'), error => friendlyError(error));
  assert.equal(result.text, 'Fix the storyboard first. Raise the panel by 20 px.');
  assert.match(friendlyError(new Error('process failed\n    at private/path')).text, /kit log/);
});
