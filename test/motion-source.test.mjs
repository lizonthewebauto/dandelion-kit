import { test } from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { requireMotionSource, verifyMotionChanges } from '../core/edit/motion-editor.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'kit-source-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const put = (file, text) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  const pointer = data => 'version https://git-lfs.github.com/spec/v1\noid sha256:' +
    createHash('sha256').update(data).digest('hex') + '\nsize ' + Buffer.byteLength(data) + '\n';
  git('init', '-q');
  put('library/a.mp4', pointer('first'));
  put('library/b.png', pointer('second'));
  put('library/readme.md', 'ordinary file');
  put('library/invalid.mp4', pointer('data') + 'extra\n');
  put('library/wrong-size.mp4', pointer('test').replace('size 4', 'size 3'));
  put('pipeline/other.mp4', pointer('other'));
  if (process.platform !== 'win32') put('library/new\nline.mp4', pointer('bad'));
  git('add', '.');
  git('-c', 'user.name=Kit', '-c', 'user.email=kit@example.org', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'fixture');
  const head = git('rev-parse', 'HEAD');
  return { root, put, git, verify: () => verifyMotionChanges(root, head) };
}

test('only the pinned version can run, and every library check rereads both assets', async t => {
  const { root, put, verify } = fixture(t);
  await assert.rejects(requireMotionSource(root), /version does not match/);
  await verify();
  put('library/a.mp4', 'first');
  put('library/b.png', 'second');
  await verify();
  put('library/b.png', 'change');
  await assert.rejects(verify(), /source has changes/);
  put('library/b.png', 'first');
  await assert.rejects(verify(), /source has changes/);
  rmSync(join(root, 'library/b.png'));
  await assert.rejects(verify(), /source has changes/);
});

test('unfamiliar paths, malformed pointers and other edits cannot pass as hydrated media', async t => {
  const { put, git, verify } = fixture(t);
  const invalid = [['library/readme.md', 'edit'], ['library/invalid.mp4', 'data'], ['library/wrong-size.mp4', 'test'], ['pipeline/other.mp4', 'other']];
  if (process.platform !== 'win32') invalid.push(['library/new\nline.mp4', 'bad']);
  for (const [name, text] of invalid) {
    put(name, text);
    await assert.rejects(verify(), /source has changes/);
    git('restore', '--', name);
  }
  git('mv', 'library/a.mp4', 'library/moved.mp4');
  await assert.rejects(verify(), /source has changes/);
});

test('one batch verifies both assets and fails closed on missing, truncated or extra output', async t => {
  const { put, verify } = fixture(t);
  put('library/a.mp4', 'first');
  put('library/b.png', 'second');
  const run = childProcess.execFile;
  let damage = (args, text) => text;
  const calls = t.mock.method(childProcess, 'execFile', (cmd, args, opts, cb) =>
    run(cmd, args, opts, (err, text, warnings) => cb(err, damage(args, text), warnings)));
  await verify();
  assert.equal(calls.mock.callCount(), 2);
  for (const command of ['diff', 'cat-file']) {
    const errors = [s => s.slice(0, -1), s => s + s];
    if (command === 'cat-file') errors.push(s => '', s => s.slice(s.indexOf('\n\n') + 2));
    for (const breakRecord of errors) {
      damage = (args, text) => args.includes(command) ? breakRecord(text) : text;
      await assert.rejects(verify(), /source has changes/);
    }
  }
});
