import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { detectFaces } from '../core/render/facezone.mjs';
import { needsCompatibilityRuntime } from '../core/media/inference-runtime.mjs';

test('Intel Mac: the pinned CPU face model executes on real decoded frames', { skip: !needsCompatibilityRuntime() }, async () => {
  const source = fileURLToPath(new URL('./fixtures/speech-11s.mp4', import.meta.url));
  const samples = await detectFaces(source, { interval_ms: 2000 });
  assert.ok(samples.length >= 5);
  assert.ok(samples.every(sample => Number.isFinite(sample.t_ms)));
});
