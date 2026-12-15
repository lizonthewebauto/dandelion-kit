import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { allowsViewerRead, guardReadOnlyViewer } from '../core/edit/motion-viewer-guard.mjs';

test('viewer permits only explicit read APIs and static review assets', () => {
  for (const path of ['/api/settings', '/api/projects', '/api/whoami', '/api/projects/demo/review', '/api/projects/demo/storyboard', '/api/projects/demo/final']) {
    assert.equal(allowsViewerRead('GET', path), true, path);
    assert.equal(allowsViewerRead('HEAD', path), false, path);
  }
  for (const path of ['/', '/favicon.ico', '/pipeline/review/?project=demo', '/pipeline/storyboard/', '/dashboard/', '/library/themes/demo/theme.json', '/projects/demo/out/cut.mp4']) {
    assert.equal(allowsViewerRead('GET', path), true, path);
    assert.equal(allowsViewerRead('HEAD', path), true, path);
  }
});

test('viewer rejects all writes and unknown APIs, including action routes', () => {
  for (const path of ['/api/projects/demo/approve', '/api/projects/demo/make', '/api/projects/demo/apply', '/api/projects/demo/trim', '/api/projects/demo/review/marks', '/api/projects/demo/review/marks/m1/apply', '/api/projects/demo/review/undo', '/api/new-action']) {
    for (const method of ['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS']) {
      assert.equal(allowsViewerRead(method, path), false, `${method} ${path}`);
    }
  }
  for (const path of ['/api/projects', '/api/projects/demo/final', '/projects/demo/storyboard.json', '/dashboard/']) {
    for (const method of ['POST', 'PATCH', 'DELETE']) assert.equal(allowsViewerRead(method, path), false);
  }
  for (const path of ['/settings/user.json', '/projects/.hidden/file', '/projects/demo/%2e%2e/file', '/pipeline/%ZZ', '/pipeline/a%5cb']) {
    assert.equal(allowsViewerRead('GET', path), false, path);
  }
});

test('real HTTP guard refuses writes before dispatch and retains media reads', async () => {
  const dispatched = [];
  const server = createServer((req, res) => {
    dispatched.push(`${req.method} ${req.url}`);
    res.writeHead(200, { 'content-type': 'text/plain', 'accept-ranges': 'bytes' });
    res.end('read result');
  });
  guardReadOnlyViewer(server);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  try {
    assert.equal(await (await fetch(`${base}/api/projects/demo/review`)).text(), 'read result');
    assert.equal((await fetch(`${base}/projects/demo/out/cut.mp4`, { headers: { Range: 'bytes=0-9' } })).status, 200);
    for (const action of ['approve', 'make', 'apply', 'trim', 'final', 'review/marks']) {
      const response = await fetch(`${base}/api/projects/demo/${action}`, { method: 'POST', body: '{}' });
      assert.equal(response.status, 403, action);
      assert.match((await response.json()).error, /read-only/);
    }
    assert.equal((await fetch(`${base}/api/projects/demo/apply`)).status, 403);
    assert.deepEqual(dispatched, ['GET /api/projects/demo/review', 'GET /projects/demo/out/cut.mp4']);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve(undefined)));
  }
});

test('guard refuses an unexpected upstream dispatcher shape', () => {
  const empty = createServer();
  assert.throws(() => guardReadOnlyViewer(empty), /unexpected request handler/);
  const multiple = createServer(() => {});
  multiple.on('request', () => {});
  assert.throws(() => guardReadOnlyViewer(multiple), /unexpected request handler/);
});
