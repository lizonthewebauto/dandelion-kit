// Browser review is read-only. All changes and renders use Dandelion's MCP gates.

/** @param {string | undefined} method @param {string | undefined} url */
export function allowsViewerRead(method, url) {
  if (method !== 'GET' && method !== 'HEAD') return false;
  let path;
  try {
    if (!url?.startsWith('/') || url.startsWith('//')) return false;
    path = decodeURIComponent(url.split(/[?#]/)[0]);
  }
  catch { return false; }
  // Match the upstream parser once, refusing ambiguous/hidden path segments.
  if (path.includes('\\') || path.split('/').some(part => part.startsWith('.'))) return false;
  if (path.startsWith('/api/')) {
    return method === 'GET' && (
      ['/api/settings', '/api/projects', '/api/whoami'].includes(path)
      || /^\/api\/projects\/[a-z0-9][a-z0-9-]{0,79}\/(review|storyboard|final)$/.test(path)
    );
  }
  return path === '/' || path === '/favicon.ico'
    || /^\/(dashboard|gallery|library|pipeline|projects|style)\//.test(path);
}

/** Replace upstream dispatch before publishing its port. Never delegate a write.
 * @param {import('node:http').Server} server
 */
export function guardReadOnlyViewer(server) {
  const handlers = server.listeners('request');
  if (handlers.length !== 1) throw new Error('The review server has an unexpected request handler.');
  const handler = handlers[0];
  server.removeAllListeners('request');
  server.on('request', (req, res) => {
    if (!allowsViewerRead(req.method, req.url)) {
      req.resume();
      res.writeHead(403, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ error: 'This review page is read-only. Ask your AI app to save notes, approve or render through Dandelion.' }));
      return;
    }
    handler.call(server, req, res);
  });
}
