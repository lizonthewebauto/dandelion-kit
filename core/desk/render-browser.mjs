// The Mac headless shell can open the player and then hang on its first picture.
// In background sessions, a regular Chrome can also wait for the login keychain.
// Use a verified local Chrome with a disposable profile for these render jobs only.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { atomicWriteFile, kitHome } from '../util/fs.mjs';

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const requirement = 'anchor apple generic and identifier "com.google.Chrome" and certificate leaf[subject.OU] = "EQHXZ8M8AV"';

// Most pipeline calls supply a fresh profile and remove it on close. The
// storyboard screenshot supplies none, so give that call its own profile too.
// Pass all arguments through untouched, including the Desk network guard.
const launch = `#!/bin/sh
set -eu
set -- '${chrome}' --headless --incognito --no-first-run --disable-sync --disable-background-networking --no-default-browser-check --use-mock-keychain "$@"
for flag do
  case "$flag" in --user-data-dir=?*) exec "$@" ;; esac
done
profile=$(/usr/bin/mktemp -d -t dandelion-render)
trap '/bin/rm -rf -- "$profile"' EXIT
"$@" "--user-data-dir=$profile"
`;

/** @param {NodeJS.ProcessEnv} env @param {boolean} [checkOnly] */
export async function selectRenderBrowser(env, checkOnly = false) {
  if (env.CHROME_PATH || process.platform !== 'darwin' || !existsSync(chrome)) return;
  const signature = spawnSync('/usr/bin/codesign', ['--verify', '-R=' + requirement, chrome], { stdio: 'ignore', timeout: 5000 });
  if (signature.status !== 0) return; // Leave the packaged browser in charge.
  const launcher = resolve(kitHome(), 'cache', 'mac-render-chrome');
  // Desktop extensions need not preserve the executable bit. Materialize
  // only this Kit's own fixed launcher before starting a renderer.
  if (!checkOnly) await atomicWriteFile(launcher, launch, { mode: 0o700 });
  env.CHROME_PATH = launcher;
}

/** A successful test of a different browser must not make this one ready. */
export function sameDeskBrowser(app, selected) {
  if (!selected) return true;
  try {
    return readFileSync(join(app, '.pipeline/.tools/browser-ok'), 'utf8').trim() === realpathSync(selected);
  } catch { return false; }
}
