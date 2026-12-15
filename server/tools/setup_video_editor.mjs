import { setupMotionEditor } from '../../core/edit/motion-setup.mjs';
import { defineTool, ok } from '../lib/kit.mjs';
import { motionJob } from './video_editor.mjs';

export const tool = defineTool({
  name: 'setup_video_editor', title: 'Set up the full video editor',
  description: 'Install the pinned free MIT motion editor, local voice, effects and render browser. Needs Node 22+, git, uv, ffmpeg and 4 GB free. Downloads about 1 GB once. Tell the person the download size before starting. No account, paid voice, author demo footage or posting setup. A running result means call again to read the same setup job. The basic Dandelion editor remains available.',
  input: {},
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  async run() { const data = await motionJob('setup-motion-editor', setupMotionEditor); return ok(data, JSON.stringify(data, null, 2)); },
});
