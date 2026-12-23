// Run a completed pipeline step in its own process. Some upstream browser steps
// leave an idle socket alive after all work and QA have returned. Exit with the
// actual step's exit code after its top-level await completes, never before QA.
import { pathToFileURL, fileURLToPath } from 'node:url';
import { basename, dirname } from 'node:path';
import { selectRenderBrowser } from '../desk/render-browser.mjs';

export async function runMotionScript(script, args) {
  const allowed = ['make.mjs', 'qa.mjs', 'check.mjs', 'sketch.mjs', 'approve.mjs', 'review.mjs', 'frames.mjs', 'voice.mjs', 'footage.mjs', 'setup.mjs'];
  if (basename(dirname(script)) !== 'pipeline' || !allowed.includes(basename(script))) throw new Error('Unknown video step.');
  if (['make.mjs', 'qa.mjs', 'frames.mjs', 'sketch.mjs', 'review.mjs'].includes(basename(script))) await selectRenderBrowser(process.env);
  process.argv = [process.execPath, script, ...args];
  try { await import(pathToFileURL(script).href); }
  catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; }
  process.exit(process.exitCode ?? 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await runMotionScript(process.argv[2], process.argv.slice(3));
