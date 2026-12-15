// Opt in only with a verified media root and an existing recorded-video project.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderMotionSource } from '../core/edit/motion-prepare.mjs';
import { motionProjectPath } from '../core/edit/motion-editor.mjs';
import { requireProject } from '../server/store/project.mjs';
import { wordsOnTimeline } from '../core/edit/roughcut.mjs';
import { ffmpegLog } from '../core/render/run.mjs';
import { parseLoudnormJson } from '../core/render/audio.mjs';
import { probeMedia } from '../core/media/probe.mjs';

test('recorded-source cut renders normalized speech and keeps exact timed words', {
  skip: !process.env.DANDELION_CHECK_REAL_AUDIO_TRANSFER,
  timeout: 300000,
}, async () => {
  const root = process.env.DANDELION_MOTION_ROOT;
  const projectId = process.env.DANDELION_SOURCE_PROJECT_ID;
  assert.ok(root && projectId && process.env.DANDELION_KIT_HOME && process.env.DANDELION_MOTION_PROJECTS,
    'Select the source runtime, existing source project and approved media homes');
  const source = await requireProject(projectId);
  assert.ok(source.cut && source.transcript);
  const name = `normalized-transfer-${Date.now()}`;
  const folder = motionProjectPath(name, root);
  await renderMotionSource(source, folder);
  const clean = join(folder, 'edit/clean.mp4');
  const edl = JSON.parse(await readFile(join(folder, 'edit/edl.json'), 'utf8'));
  assert.equal(edl.audio.target.lufs, -14);
  assert.ok(Number.isFinite(Number(edl.audio.measured_input.input_i)));
  const actualWords = JSON.parse(await readFile(join(folder, 'edit/words.json'), 'utf8')).words;
  const expectedWords = wordsOnTimeline(source.transcript, source.cut.pieces)
    .map(w => ({ text: w.text, start: w.start_ms / 1000, end: w.end_ms / 1000 }));
  assert.deepEqual(actualWords, expectedWords);
  const output = parseLoudnormJson(await ffmpegLog([
    '-i', clean, '-af', 'loudnorm=I=-14:TP=-1:LRA=11:print_format=json', '-f', 'null', '-',
  ]));
  assert.ok(output);
  assert.ok(Math.abs(Number(output.input_i) + 14) <= 1, `Output loudness ${output.input_i} LUFS`);
  assert.ok(Number(output.input_tp) <= -0.5, `Output true peak ${output.input_tp} dBTP`);
  const media = await probeMedia(clean);
  const receipt = { at: new Date().toISOString(), source_project: projectId, output_project: name,
    output: clean, exact_words: expectedWords.length, measured_input: edl.audio.measured_input,
    measured_output: output, media, stage: 'recorded-source-clean-cut', full_motion_render: false, result: 'pass' };
  await writeFile(join(folder, 'normalized-transfer-receipt.json'), JSON.stringify(receipt, null, 2));
  console.log(JSON.stringify(receipt));
});
