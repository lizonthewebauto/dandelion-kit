// Engineering fixtures only. Run verify-motion-live and verify-motion-transfer first.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { motionProcess, runMotionAction } from '../core/edit/motion-editor.mjs';

const media = process.env.DANDELION_MOTION_PROJECTS;
if (!media) throw new Error('Use the external engineering media folder.');
const { project } = JSON.parse(await readFile(join(media, 'transfer-and-heard-140.json'), 'utf8'));
if (!/^creative-transfer-\d+$/.test(project)) throw new Error('Choose the new engineering footage transfer.');
const clip = join(media, 'dandelion-motion-qa-140/out/cut.mp4');
const still = join(media, project, 'chart.png');
await motionProcess('ffmpeg', ['-v','error','-y','-ss','4.6','-i',clip,'-frames:v','1',still]);
const image = await runMotionAction({ action: 'attach', project, path: still });
const demo = await runMotionAction({ action: 'attach', project, path: clip });
const { storyboard } = await runMotionAction({ action: 'read', project });
storyboard.hook_text = 'Dandelion Kit';
storyboard.visual_plan = { beats: [
  { at: 0, kind: 'text', said: 'Welcome to the Dandelion Kit.', idea: 'Introduce the tool', visual: 'Show its name' },
  { at: 2.1, kind: 'demo', said: 'I will show you how to turn one video into a short reel.', idea: 'A finished example', visual: 'Play a clip from the example edit', proof: { asset_url: demo.asset_url, from: .5 } },
  { at: 5.1, kind: 'text', said: 'First, drop in your clip.', idea: 'Use the first clip', visual: 'Highlight the action', label: 'Drop in your clip' },
  { at: 7.7, kind: 'demo', said: 'Then pick a look.', idea: 'Inspect the look', visual: 'Circle a detail of the example frame', proof: { asset_url: image.asset_url, focus: { cx: .5, cy: .45, w: .58, h: .32 } } },
] };
const revision = await runMotionAction({ action: 'save', project, storyboard });
assert.deepEqual(revision.direction.revision_needed, []);
await runMotionAction({ action: 'check', project });
await runMotionAction({ action: 'sketch', project });
await runMotionAction({ action: 'approve', project, approved: true, hash: revision.hash });
const result = await runMotionAction({ action: 'render', project, quality: 'final' });
const receipt = { project, at: new Date().toISOString(), file: result.file, review: result.review, changes: revision.direction.changes };
await writeFile(join(media,'proof-140.json'), JSON.stringify(receipt, null, 2));
console.log(JSON.stringify(receipt));
