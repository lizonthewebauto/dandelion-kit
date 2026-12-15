// The local storyboard, gallery and timestamp review pages. Lives only with its MCP parent.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { guardReadOnlyViewer } from './motion-viewer-guard.mjs';

const viewers = new Map();
export async function openMotionReview(root, project) {
  let viewer = viewers.get(root);
  if (!viewer || viewer.child.exitCode !== null || viewer.child.signalCode !== null) {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), root, '--serve'], {
      windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    const port = await new Promise((ok, bad) => {
      const timer = setTimeout(() => { child.kill(); bad(new Error('The review page did not start.')); }, 15000);
      child.once('error', error => { clearTimeout(timer); bad(error); });
      child.once('message', message => {
        clearTimeout(timer);
        const port = /** @type {any} */ (message)?.port;
        if (!Number.isInteger(port) || port < 1 || port > 65535) { child.kill(); bad(new Error('The review page returned no local port.')); }
        else ok(port);
      });
      child.once('exit', () => { clearTimeout(timer); bad(new Error('The review page stopped before it was ready.')); });
    });
    viewer = { child, port }; viewers.set(root, viewer);
    child.unref(); child.channel?.unref();
    process.once('exit', () => child.kill());
  }
  const base = `http://127.0.0.1:${viewer.port}`;
  return { review_url: `${base}/pipeline/review/?project=${project}`, storyboard_url: `${base}/pipeline/storyboard/?project=${project}`, library_url: `${base}/dashboard/`, note: 'These pages are read-only and run on this computer. Ask your AI app to save notes, approve or render through Dandelion. Keep the Kit open while you review. They are not a cloud link.' };
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[3] === '--serve') {
  const root = process.argv[2];
  const { requireMotionSource } = await import('./motion-editor.mjs');
  await requireMotionSource(root);
  const { start } = await import(pathToFileURL(join(root, 'dashboard/serve.mjs')).href);
  const { server, port } = await start(0);
  guardReadOnlyViewer(server);
  process.send?.({ port });
  process.once('disconnect', () => { server.close(); server.closeAllConnections?.(); process.exit(0); });
}
