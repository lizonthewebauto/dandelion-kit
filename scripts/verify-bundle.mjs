// Verify the packaged runtime against the source and optionally run its own CPU speech path.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function verifyBundle(file, source, unpack) {
  const root = resolve(source);
  const require = createRequire(pathToFileURL(join(root, 'package.json')));
  const Zip = createRequire(require.resolve('onnxruntime-node'))('adm-zip');
  const zip = new Zip(resolve(file));
  const expected = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const packaged = JSON.parse(zip.readAsText('package.json'));
  assert.equal(packaged.version, expected.version);
  assert.equal(packaged.dependencies['@huggingface/transformers-compat'], 'npm:@huggingface/transformers@3.8.1');
  let compared = 0;
  const walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) {
        const name = relative(root, path).replaceAll('\\', '/');
        const packed = zip.readFile(name);
        assert.ok(packed, `Missing runtime file: ${name}`);
        assert.equal(createHash('sha256').update(packed).digest('hex'), createHash('sha256').update(readFileSync(path)).digest('hex'), `Stale runtime file: ${name}`);
        compared++;
      }
    }
  };
  for (const dir of ['bin', 'core', 'server', 'assets']) walk(join(root, dir));
  const report = { version: expected.version, runtime_files_compared: compared, packaged_speech: 'not run' };
  if (unpack) {
    const destination = resolve(unpack);
    if (existsSync(destination)) throw new Error('Use a fresh bundle check folder; existing files are preserved.');
    mkdirSync(destination, { recursive: true });
    zip.extractAllTo(destination, false);
    const { transcribe } = await import(pathToFileURL(join(destination, 'core/transcribe/whisper.mjs')).href);
    const result = await transcribe(join(root, 'test/fixtures/speech-11s.mp4'), { engine: 'transformers', model: 'base' });
    const words = result.words.map(w => w.text).join(' ').toLowerCase();
    assert.match(words, /welcome/); assert.match(words, /reel/);
    report.packaged_speech = 'pass';
  }
  console.log(JSON.stringify(report));
  return report;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await verifyBundle(process.argv[2], process.argv[3], process.argv[4]);
