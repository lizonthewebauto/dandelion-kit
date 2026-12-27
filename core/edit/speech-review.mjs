// A second, independent listen to the completed MP4. No storyboard text, hints or
// transcript enter the listener process. Use only models already on this device.
import { execFile, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { engineStatus, transformersModelStatus, transcribe } from '../transcribe/whisper.mjs';

const self = fileURLToPath(import.meta.url);
const comparator = fileURLToPath(new URL('./speech_review.py', import.meta.url));

async function listen(video, language) {
  const models = transformersModelStatus();
  const engine = (await engineStatus()).find(e => e.available && (e.id === 'whisper-cli' ||
    (e.id === 'transformers' && (models.base || models.tiny))));
  if (!engine) throw new Error('No local word timing model. Transcribe the recording before final review.');
  const { words } = await transcribe(video, { engine: engine.id, language, model: models.base ? 'base' : 'tiny' });
  return { engine: engine.id, heard: words.map(w => [w.text, w.start_ms / 1000, w.end_ms / 1000]) };
}

if (process.argv[1] === self) {
  const result = await listen(process.argv[2], process.argv[3]);
  process.stdout.write(JSON.stringify(result));
}

export async function reviewSpeech(root, video, captions, language = 'en') {
  const { effectsPython } = await import(pathToFileURL(join(root, 'pipeline/tools.mjs')).href);
  const { stdout } = await promisify(execFile)(process.execPath, [self, video, language],
    { timeout: 600000, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
  const { heard, engine } = JSON.parse(stdout);
  const result = spawnSync(effectsPython(), ['-I', '-X', 'utf8', comparator], {
    input: JSON.stringify({ heard, captions }), encoding: 'utf8', windowsHide: true, timeout: 15000,
  });
  if (result.status !== 0) throw new Error('Could not compare the spoken words. Check the local video tools.');
  const { issue } = JSON.parse(result.stdout);
  return { engine, heard_words: heard.length, caption_words: captions.length, issue };
}
