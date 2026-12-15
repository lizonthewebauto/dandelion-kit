import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function verifyMotionTransfer() {
  if (!process.env.DANDELION_KIT_HOME || !process.env.DANDELION_MOTION_PROJECTS) throw new Error('Use an approved external QA home and project folder.');
  const { openVideo, transcribeProject } = await import('../server/store/video.mjs');
  const { updateProject } = await import('../server/store/project.mjs');
  const { roughCut, wordsOnTimeline } = await import('../core/edit/roughcut.mjs');
  const { runMotionAction } = await import('../core/edit/motion-editor.mjs');
  const { transcribe } = await import('../core/transcribe/whisper.mjs');
  const { project: opened } = await openVideo({ path: fileURLToPath(new URL('../test/fixtures/speech-11s.mp4', import.meta.url)), title: 'Engineering source transfer' });
  const { project } = await transcribeProject(opened.id);
  assert.ok(project.transcript);
  const cut = roughCut(project.transcript, { duration_ms: project.media?.duration_ms });
  await updateProject(project.id, p => { p.cut = cut; p.cut_applied = true; });
  const expected = wordsOnTimeline(project.transcript, cut.pieces).map(w => ({ text: w.text, start: w.start_ms / 1000, end: w.end_ms / 1000 }));
  const result = await runMotionAction({ action: 'prepare', project: `native-transfer-${Date.now()}`, kit_project_id: project.id, theme: 'modern' });
  const sourceWords = JSON.parse(await readFile(join(result.project ? process.env.DANDELION_MOTION_PROJECTS : '', result.project, 'words.json'), 'utf8')).words;
  assert.deepEqual(sourceWords, expected);
  assert.equal(result.storyboard.overlays.length, 0, 'upstream placeholder copy never enters a customer edit');
  const heard = await transcribe(join(process.env.DANDELION_MOTION_PROJECTS, 'dandelion-motion-qa-13341/out/cut.mp4'), { engine: 'transformers', model: 'base' });
  const text = heard.words.map(w => w.text).join(' ').toLowerCase();
  for (const word of ['opening', 'move', 'three', 'steps', 'clearly', 'change', 'view']) assert.ok(text.includes(word), `The rendered narration is missing ${word}: ${text}`);
  const receipt = { at: new Date().toISOString(), source_transfer: 'pass', words: expected.length, duration_ms: cut.after_ms, project: result.project, heard_render: text };
  await writeFile(join(process.env.DANDELION_MOTION_PROJECTS, 'transfer-and-heard-receipt.json'), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify(receipt));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await verifyMotionTransfer();
