import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkMotionPrerequisites } from '../core/edit/motion-setup.mjs';
import { motionProcess } from '../core/edit/motion-editor.mjs';

test('a missing prerequisite stops before later tools are run', async () => {
  const called = [];
  await assert.rejects(checkMotionPrerequisites(async command => {
    called.push(command);
    if (command === 'uv') throw new Error('not installed');
    return '';
  }), /Install uv first/);
  assert.deepEqual(called, ['git', 'uv']);
});

test('healthy local tools pass the real setup prerequisite check', { skip: !process.env.DANDELION_CHECK_REAL_PREREQUISITES }, async () => {
  await checkMotionPrerequisites();
  await assert.rejects(motionProcess('ffmpeg', ['--version']));
});
