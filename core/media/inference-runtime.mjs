// Current ONNX Runtime dropped Intel Mac binaries. Keep that platform on a pinned,
// separate CPU runtime instead of disabling speech or loading an incompatible binary.
import { createRequire } from 'node:module';
import { release } from 'node:os';

export function needsCompatibilityRuntime(platform = process.platform, arch = process.arch) {
  return platform === 'darwin' && arch === 'x64';
}

export function compatibilityRuntimeSupported(platform = process.platform, arch = process.arch, kernel = release()) {
  if (!needsCompatibilityRuntime(platform, arch)) return true;
  const [major, minor] = kernel.split('.').map(Number);
  return major > 22 || (major === 22 && minor >= 4); // The Intel ONNX binary's measured minimum is macOS 13.3.
}

export async function speechRuntime() {
  if (!compatibilityRuntimeSupported()) throw new Error('This CPU speech runtime needs macOS 13.3 or newer. An older Intel Mac needs whisper-cli and a ggml speech model.');
  return needsCompatibilityRuntime()
    ? import('@huggingface/transformers-compat')
    : import('@huggingface/transformers');
}

export async function faceRuntime() {
  if (!compatibilityRuntimeSupported()) throw new Error('CPU face tracking needs macOS 13.3 or newer on an Intel Mac.');
  if (!needsCompatibilityRuntime()) return import('onnxruntime-node');
  const require = createRequire(import.meta.url);
  const legacyRequire = createRequire(require.resolve('@huggingface/transformers-compat'));
  return legacyRequire('onnxruntime-node');
}
