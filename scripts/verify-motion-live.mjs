// Opt-in real render canary. The caller supplies an approved external media folder.
import assert from 'node:assert/strict';
import { existsSync, realpathSync } from 'node:fs';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { motionLibrary, motionRoot, runMotionAction } from '../core/edit/motion-editor.mjs';

export async function verifyMotionLive() {
const media = process.env.DANDELION_MOTION_PROJECTS;
if (!media || !existsSync(media)) throw new Error('Set DANDELION_MOTION_PROJECTS to the verified external QA media folder.');
const root = motionRoot();
if (!existsSync(join(root, 'projects'))) await symlink(media, join(root, 'projects'), process.platform === 'win32' ? 'junction' : 'dir');
assert.equal(realpathSync(join(root, 'projects')), realpathSync(media));
await mkdir(join(root, 'settings'), { recursive: true });
await writeFile(join(root, 'settings/dandelion.json'), JSON.stringify({ me: { name: '', handle: '' }, voice: { provider: 'kokoro', voice: 'af_maple' } }));
const withEffects = process.argv.includes('--effects');
const project = withEffects ? 'dandelion-effects-qa-140' : 'dandelion-motion-qa-140';
const beats = [
  { said: 'Make the opening move.', idea: 'A designed opening', visual: 'Title arrives over staggered strips', at: 0, kind: 'text', piece: 'text/headline-slam' },
  { said: 'Show three steps clearly.', idea: 'Explain a sequence', visual: 'Three labeled columns build', at: 3, kind: 'chart', piece: 'd3/bar-chart' },
  { said: 'Then change the view.', idea: 'Change perspective', visual: 'Cards rotate through a three dimensional ring', at: 6, end: 9, kind: 'object', piece: 'three/panel-ring' },
];
const storyboard = {
  hook_text: 'Opening move', title: 'Dandelion engineering canary: motion, data and depth', theme: 'modern', captions: 'heavy', plan: 'plan.json',
  voice: { provider: 'kokoro', voice: 'af_maple' }, visual_plan: { beats },
  shots: [
    { id: 'opening', duration: 3, narration: beats[0].said, candidates: [{ status: 'usable', visual: { piece: 'text/headline-slam', props: { lines: ['MAKE IT', 'MOVE'], kicker: '', note: '', labels: [], foot: '' } } }] },
    { id: 'explain', duration: 3, narration: beats[1].said, candidates: [{ status: 'usable', visual: { piece: 'd3/bar-chart', props: { title: 'THREE STEPS', unit: '', note: false, index: '', label: '', items: [{ label: '', value: 1 }, { label: '', value: 2 }, { label: '', value: 3 }] } } }] },
    { id: 'perspective', duration: 3, narration: beats[2].said, candidates: [{ status: 'usable', visual: { piece: 'three/panel-ring', props: { count: 6, word: 'VIEW', images: [] } } }] },
  ],
};
if (withEffects) {
  /** @type {any} */ (storyboard.shots[1]).transition = { name: 'strip_wipe', seconds: 0.4 };
  /** @type {any} */ (storyboard.shots[2].candidates[0]).effect = { name: 'zoom_blur', amount: 0.18, where: 'in', seconds: 0.3 };
}
/** @type {{at:string,engineering_fixture:boolean,library:any,steps:any[]}} */
const receipt = { at: new Date().toISOString(), engineering_fixture: true, library: motionLibrary(root, { query: 'chart', limit: 2 }), steps: [] };
const record = async action => {
  console.log(`Running ${action}`);
  const result = await runMotionAction({ action, project, quality: 'final' });
  receipt.steps.push({ action, result });
  await writeFile(join(media, withEffects ? 'effect-creative-transition-receipt.json' : 'motion-creative-live-receipt.json'), JSON.stringify(receipt, null, 2));
  return result;
};
await runMotionAction({ action: 'save', project, storyboard });
await record('check');
await record('voice');
await record('sketch');
const current = await runMotionAction({ action: 'read', project });
// This is a labeled engineering fixture, not approval of a customer's creative work.
await runMotionAction({ action: 'approve', project, hash: current.hash, approved: true });
await record('render');
console.log(JSON.stringify({ passed: true, effects: withEffects, receipt: join(media, withEffects ? 'effect-creative-transition-receipt.json' : 'motion-creative-live-receipt.json') }));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await verifyMotionLive();
