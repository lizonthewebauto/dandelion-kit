import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sameDeskBrowser, selectRenderBrowser } from '../core/desk/render-browser.mjs';

test('leave a chosen browser alone and never use an unrelated Desk draw receipt', async t => {
  const app = mkdtempSync(join(tmpdir(), 'desk browser '));
  t.after(() => rmSync(app, { recursive: true, force: true }));
  const env = { CHROME_PATH: join(app, 'chosen browser') };
  await selectRenderBrowser(env);
  assert.equal(env.CHROME_PATH, join(app, 'chosen browser'));
  assert.equal(sameDeskBrowser(app, env.CHROME_PATH), false);
  const proof = join(app, '.pipeline/.tools/browser-ok');
  mkdirSync(join(app, '.pipeline/.tools'), { recursive: true });
  writeFileSync(env.CHROME_PATH, '');
  writeFileSync(proof, realpathSync(process.execPath));
  assert.equal(sameDeskBrowser(app, env.CHROME_PATH), false);
  writeFileSync(proof, realpathSync(env.CHROME_PATH));
  assert.equal(sameDeskBrowser(app, env.CHROME_PATH), true);
  assert.equal(sameDeskBrowser(app, undefined), true);
});

test('status changes no files and the Mac launcher uses an isolated render profile', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'mac render '));
  const previous = process.env.DANDELION_KIT_HOME;
  process.env.DANDELION_KIT_HOME = dir;
  t.after(() => {
    if (previous === undefined) delete process.env.DANDELION_KIT_HOME;
    else process.env.DANDELION_KIT_HOME = previous;
    rmSync(dir, { recursive: true, force: true });
  });
  /** @type {NodeJS.ProcessEnv} */
  const status = {};
  /** @type {NodeJS.ProcessEnv} */
  const render = {};
  await selectRenderBrowser(status, true);
  assert.equal(existsSync(join(dir, 'cache')), false);
  await selectRenderBrowser(render);
  assert.equal(status.CHROME_PATH, render.CHROME_PATH);
  if (!render.CHROME_PATH) {
    assert.equal(existsSync(join(dir, 'cache')), false);
    return;
  }
  assert.equal(process.platform, 'darwin');
  assert.equal(statSync(render.CHROME_PATH).mode & 0o777, 0o700);
  const body = readFileSync(render.CHROME_PATH, 'utf8');
  assert.match(body, /--incognito/);
  assert.match(body, /--use-mock-keychain/);
  assert.match(body, /--user-data-dir=\$profile/);
  assert.doesNotMatch(body, /--no-sandbox|--password-store|--disable-web-security/);
});
