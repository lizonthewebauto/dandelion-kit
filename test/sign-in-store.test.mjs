// Where the Dandelion sign-in is kept: the system keychain when it works, a private file when it does not, the move of an
// old plain sign-in, and signing out. Every keychain here is a stand-in. Every token is fake. The kit folder is a temp folder.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTempDir } from '../core/util/fs.mjs';
import {
  authFilePath,
  clearRecord,
  hasSavedSignIn,
  migrateSignIn,
  readRecord,
  readTokens,
  resetSignInCache,
  setSecureStoreForTests,
  signInStoreStatus,
  updateRecord,
} from '../server/dandelion/auth-store.mjs';
import { linuxStore, macStore, systemStore, windowsStore } from '../server/dandelion/secure-store.mjs';

const URL_A = 'https://dandelion.example.test/api/mcp';
const KEY_A = new URL(URL_A).href;
const FAKE_TOKENS = { access_token: 'FAKE-access-token-for-tests-only', refresh_token: 'FAKE-refresh-token-for-tests-only', token_type: 'Bearer', saved_at: 1 };
const FAKE_CLIENT = { client_id: 'fake-client-id' };

/** A stand-in keychain in memory, with switches to make it fail. */
function fakeStore() {
  /** @type {Map<string, string>} */
  const entries = new Map();
  const s = {
    id: 'windows-credential-manager',
    label: 'Windows Credential Manager',
    entries,
    calls: { get: 0, set: 0, remove: 0 },
    failGet: false,
    failSet: false,
    /** Save something other than what was given, so the read back check fails. */
    garble: false,
    /** @param {string} a */
    async get(a) {
      s.calls.get += 1;
      if (s.failGet) throw new Error('fake keychain is locked');
      return entries.get(a) ?? null;
    },
    /** @param {string} a @param {string} v */
    async set(a, v) {
      s.calls.set += 1;
      if (s.failSet) throw new Error('fake keychain said no');
      entries.set(a, s.garble ? Buffer.alloc(32, 7).toString('base64') : v);
    },
    /** @param {string} a */
    async remove(a) {
      s.calls.remove += 1;
      entries.delete(a);
    },
  };
  return s;
}

/** @type {string} */
let home;
/** @type {string | undefined} */
let previousHome;

beforeEach(() => {
  previousHome = process.env.DANDELION_KIT_HOME;
  home = makeTempDir('kit-sign-in-test-');
  process.env.DANDELION_KIT_HOME = home;
});

afterEach(() => {
  setSecureStoreForTests(undefined);
  if (previousHome === undefined) delete process.env.DANDELION_KIT_HOME;
  else process.env.DANDELION_KIT_HOME = previousHome;
  rmSync(home, { recursive: true, force: true });
});

/** Write an auth.json the way 1.1.5 and older did. Returns its exact text. */
function writeLegacyFile(extra = {}) {
  const text = JSON.stringify({ version: 1, servers: { [KEY_A]: { client: FAKE_CLIENT, tokens: FAKE_TOKENS, note: 'keep me' } }, ...extra }, null, 2) + '\n';
  writeFileSync(authFilePath(), text, { mode: 0o600 });
  return text;
}

const fileText = () => readFileSync(authFilePath(), 'utf8');

// ---------------------------------------------------------------------------
// Picking the store
// ---------------------------------------------------------------------------

test('store selection: each system gets its own keychain, and other systems get none', () => {
  assert.equal(systemStore('win32')?.id, 'windows-credential-manager');
  assert.equal(systemStore('darwin')?.id, 'macos-keychain');
  assert.equal(systemStore('linux')?.id, 'linux-secret-service');
  assert.equal(systemStore('aix'), null);
  assert.equal(systemStore('freebsd'), null);
});

test('store selection: the test runner and DANDELION_KIT_SIGN_IN_STORE=file never touch the real keychain', async () => {
  const before = process.env.NODE_TEST_CONTEXT;
  try {
    process.env.NODE_TEST_CONTEXT = before ?? 'child';
    setSecureStoreForTests(undefined);
    await updateRecord(URL_A, () => ({ client: FAKE_CLIENT, tokens: FAKE_TOKENS }));
    assert.equal(signInStoreStatus(URL_A).where, 'file');
    assert.deepEqual(JSON.parse(fileText()).servers[KEY_A].tokens, FAKE_TOKENS);
  } finally {
    if (before === undefined) delete process.env.NODE_TEST_CONTEXT;
  }
  const previous = process.env.DANDELION_KIT_SIGN_IN_STORE;
  const ctx = process.env.NODE_TEST_CONTEXT;
  try {
    delete process.env.NODE_TEST_CONTEXT;
    process.env.DANDELION_KIT_SIGN_IN_STORE = 'file';
    setSecureStoreForTests(undefined);
    await updateRecord(URL_A, (r) => ({ ...r, tokens: { ...FAKE_TOKENS, saved_at: 2 } }));
    assert.equal(signInStoreStatus(URL_A).where, 'file');
  } finally {
    if (ctx !== undefined) process.env.NODE_TEST_CONTEXT = ctx;
    if (previous === undefined) delete process.env.DANDELION_KIT_SIGN_IN_STORE;
    else process.env.DANDELION_KIT_SIGN_IN_STORE = previous;
  }
});

test('keychain works: the tokens in auth.json are locked, the key is in the keychain, and it is read once per process', async () => {
  const store = fakeStore();
  setSecureStoreForTests(store);
  await updateRecord(URL_A, () => ({ client: FAKE_CLIENT, tokens: FAKE_TOKENS }));
  const text = fileText();
  assert.doesNotMatch(text, /FAKE-access-token|FAKE-refresh-token/, 'no token is readable in the file');
  const saved = JSON.parse(text);
  assert.equal(saved.servers[KEY_A].tokens, undefined);
  assert.ok(saved.servers[KEY_A].sealed?.data, 'the locked tokens are there');
  assert.deepEqual(saved.servers[KEY_A].client, FAKE_CLIENT, 'the client is not a secret and stays readable');
  assert.equal(saved.key_store.store, 'windows-credential-manager');
  assert.equal(store.entries.size, 1);
  for (const v of store.entries.values()) assert.doesNotMatch(v, /FAKE/, 'only a key is in the keychain');
  assert.deepEqual(await readTokens(URL_A), FAKE_TOKENS);
  // A fresh process reads the key once, then uses memory.
  resetSignInCache();
  const gets = store.calls.get;
  for (let i = 0; i < 5; i += 1) assert.deepEqual(await readTokens(URL_A), FAKE_TOKENS);
  assert.equal(store.calls.get - gets, 1);
  assert.equal(await hasSavedSignIn(URL_A), true);
  const status = signInStoreStatus(URL_A);
  assert.equal(status.where, 'keychain');
  assert.match(status.note, /Windows Credential Manager/);
  if (process.platform !== 'win32') assert.equal(statSync(authFilePath()).mode & 0o777, 0o600);
});

test('a key changed by another window is noticed and read again', async () => {
  const store = fakeStore();
  setSecureStoreForTests(store);
  await updateRecord(URL_A, () => ({ client: FAKE_CLIENT, tokens: FAKE_TOKENS }));
  // Another window signs out and in again: new key, new locked tokens. This process still has the old key in memory.
  const otherTokens = { ...FAKE_TOKENS, access_token: 'FAKE-second-access' };
  const cached = await readTokens(URL_A);
  assert.deepEqual(cached, FAKE_TOKENS);
  store.entries.clear();
  const saveCache = JSON.parse(fileText());
  resetSignInCache();
  await updateRecord(URL_A, () => ({ client: FAKE_CLIENT, tokens: otherTokens })); // makes a new key
  assert.notEqual(JSON.parse(fileText()).key_store.kid, saveCache.key_store.kid);
  assert.deepEqual(await readTokens(URL_A), otherTokens);
});

// ---------------------------------------------------------------------------
// Fallback
// ---------------------------------------------------------------------------

test('fallback: no keychain on this computer, so the tokens stay in the owner-only file and sign-in still works', async () => {
  setSecureStoreForTests(null);
  await updateRecord(URL_A, () => ({ client: FAKE_CLIENT, tokens: FAKE_TOKENS }));
  assert.deepEqual(JSON.parse(fileText()).servers[KEY_A].tokens, FAKE_TOKENS);
  assert.deepEqual(await readTokens(URL_A), FAKE_TOKENS);
  if (process.platform !== 'win32') assert.equal(statSync(authFilePath()).mode & 0o777, 0o600);
  const status = signInStoreStatus(URL_A);
  assert.equal(status.where, 'file');
  assert.match(status.note, /private file/);
  assert.match(status.note, /No system keychain/);
});

test('fallback: a keychain that fails never fails the sign-in, and status says the file is used', async () => {
  const store = fakeStore();
  store.failSet = true;
  setSecureStoreForTests(store);
  await updateRecord(URL_A, () => ({ client: FAKE_CLIENT, tokens: FAKE_TOKENS }));
  assert.deepEqual(JSON.parse(fileText()).servers[KEY_A].tokens, FAKE_TOKENS);
  assert.deepEqual(await readTokens(URL_A), FAKE_TOKENS);
  const status = signInStoreStatus(URL_A);
  assert.equal(status.where, 'file');
  assert.match(status.note, /did not work here/);
  assert.equal(store.entries.size, 0);
});

test('fallback: a keychain that gives back the wrong key is not used', async () => {
  const store = fakeStore();
  store.garble = true;
  setSecureStoreForTests(store);
  await updateRecord(URL_A, () => ({ client: FAKE_CLIENT, tokens: FAKE_TOKENS }));
  assert.deepEqual(JSON.parse(fileText()).servers[KEY_A].tokens, FAKE_TOKENS);
  assert.equal(signInStoreStatus(URL_A).where, 'file');
});

test('status words: plain, short, no dashes', async () => {
  const notes = [signInStoreStatus(URL_A).note];
  setSecureStoreForTests(null);
  await updateRecord(URL_A, () => ({ tokens: FAKE_TOKENS }));
  notes.push(signInStoreStatus(URL_A).note);
  setSecureStoreForTests(fakeStore());
  await updateRecord(URL_A, (r) => r);
  notes.push(signInStoreStatus(URL_A).note);
  for (const n of notes) {
    assert.ok(!n.includes(String.fromCharCode(0x2013)) && !n.includes(String.fromCharCode(0x2014)), n);
    assert.ok(n.split(/\s+/).length < 30, n);
  }
});

// ---------------------------------------------------------------------------
// Moving an old plain sign-in
// ---------------------------------------------------------------------------

test('move: an old plain sign-in is locked on first run, other fields are kept, and it still reads back', async () => {
  writeLegacyFile({ something_else: { a: 1 } });
  const store = fakeStore();
  setSecureStoreForTests(store);
  assert.deepEqual(await readTokens(URL_A), FAKE_TOKENS, 'the first read moves it and still answers');
  const text = fileText();
  assert.doesNotMatch(text, /FAKE-access-token|FAKE-refresh-token/);
  const saved = JSON.parse(text);
  assert.deepEqual(saved.servers[KEY_A].client, FAKE_CLIENT);
  assert.equal(saved.servers[KEY_A].note, 'keep me');
  assert.deepEqual(saved.something_else, { a: 1 });
  assert.equal(store.entries.size, 1);
  assert.equal(signInStoreStatus(URL_A).where, 'keychain');
  // A new process: reads with the key from the keychain.
  resetSignInCache();
  assert.deepEqual(await readRecord(URL_A), { client: FAKE_CLIENT, tokens: FAKE_TOKENS });
  assert.equal(await migrateSignIn(), 'nothing');
});

for (const [name, setup] of /** @type {[string, (s: ReturnType<typeof fakeStore>) => void][]} */ ([
  ['the keychain will not save', (s) => (s.failSet = true)],
  ['the keychain will not read', (s) => (s.failGet = true)],
  ['the key does not read back the same', (s) => (s.garble = true)],
])) {
  test(`move fails (${name}): the file is left exactly as it was and the sign-in still works`, async () => {
    const before = writeLegacyFile();
    const store = fakeStore();
    setup(store);
    setSecureStoreForTests(store);
    assert.equal(await migrateSignIn(), 'no-keychain');
    assert.equal(store.entries.size, 0, 'nothing is left in the keychain');
    assert.equal(fileText(), before, 'byte for byte the same');
    assert.ok(!existsSync(`${authFilePath()}.lock`), 'the lock is gone');
    assert.deepEqual(await readTokens(URL_A), FAKE_TOKENS);
    assert.equal(signInStoreStatus(URL_A).where, 'file');
  });
}

test('move fails while writing the file: the file is left as it was and the new key is taken back out', async (t) => {
  if (process.platform !== 'win32' && process.getuid?.() === 0) {
    t.skip('root can write anywhere, so the write cannot be made to fail here');
    return;
  }
  const before = writeLegacyFile();
  const store = fakeStore();
  setSecureStoreForTests(store);
  const { chmodSync } = await import('node:fs');
  // Windows will not replace a read-only file. On macOS and Linux a folder you cannot write to stops the new file.
  const target = process.platform === 'win32' ? authFilePath() : home;
  chmodSync(target, process.platform === 'win32' ? 0o444 : 0o500);
  try {
    // A read-only Windows file permits the lock but refuses the write. A read-only
    // POSIX home refuses the lock itself, so the existing safe result is busy.
    assert.equal(await migrateSignIn(), process.platform === 'win32' ? 'failed' : 'busy');
  } finally {
    chmodSync(target, process.platform === 'win32' ? 0o666 : 0o700);
  }
  assert.equal(fileText(), before, 'byte for byte the same');
  assert.equal(store.entries.size, 0, 'the key made for the failed move was removed');
  assert.deepEqual(await readTokens(URL_A), FAKE_TOKENS);
});

test('move: two kit windows starting at once move it once, with one key', async () => {
  writeLegacyFile();
  const storeFile = join(home, 'fake-keychain.json');
  const goFile = join(home, 'go');
  const child = fileURLToPath(new URL('./sign-in-child.mjs', import.meta.url));
  const env = { ...process.env, DANDELION_KIT_HOME: home };
  const runs = [0, 1].map(
    () =>
      new Promise((resolve, reject) => {
        const p = spawn(process.execPath, [child, home, storeFile, goFile], { env, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        let err = '';
        p.stdout.on('data', (c) => (out += c));
        p.stderr.on('data', (c) => (err += c));
        p.on('error', reject);
        p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`child failed: ${err}`))));
      }),
  );
  await new Promise((r) => setTimeout(r, 300));
  writeFileSync(goFile, 'go');
  const results = (await Promise.all(runs)).sort();
  assert.deepEqual(results, ['moved', 'nothing']);
  const keys = JSON.parse(readFileSync(storeFile, 'utf8'));
  assert.equal(Object.keys(keys).length, 1, 'one key');
  // This process reads it with the same stand-in keychain.
  const shared = {
    id: 'windows-credential-manager',
    label: 'Windows Credential Manager',
    /** @param {string} a */
    get: async (a) => JSON.parse(readFileSync(storeFile, 'utf8'))[a] ?? null,
    set: async () => {
      throw new Error('not expected');
    },
    remove: async () => {},
  };
  setSecureStoreForTests(shared);
  assert.deepEqual(await readTokens(URL_A), FAKE_TOKENS);
  assert.doesNotMatch(fileText(), /FAKE-access-token/);
});

test('move: two moves in one process at once also move it once', async () => {
  writeLegacyFile();
  const store = fakeStore();
  setSecureStoreForTests(store);
  const results = (await Promise.all([migrateSignIn(), migrateSignIn()])).sort();
  assert.deepEqual(results, ['moved', 'nothing']);
  assert.equal(store.entries.size, 1);
});

// ---------------------------------------------------------------------------
// Signing out
// ---------------------------------------------------------------------------

test('sign-out clears both places: the locked tokens in the file and the key in the keychain', async () => {
  const store = fakeStore();
  setSecureStoreForTests(store);
  await updateRecord(URL_A, () => ({ client: FAKE_CLIENT, tokens: FAKE_TOKENS }));
  assert.equal(store.entries.size, 1);
  await clearRecord(URL_A, true);
  assert.deepEqual(JSON.parse(fileText()).servers, {});
  assert.equal(JSON.parse(fileText()).key_store, undefined);
  assert.equal(store.entries.size, 0);
  assert.equal(await hasSavedSignIn(URL_A), false);
  assert.equal(signInStoreStatus(URL_A).where, 'none');
});

test('sign-out keeps the key while another Dandelion address still uses it', async () => {
  const store = fakeStore();
  setSecureStoreForTests(store);
  const URL_B = 'https://staging.example.test/api/mcp';
  await updateRecord(URL_A, () => ({ tokens: FAKE_TOKENS }));
  await updateRecord(URL_B, () => ({ tokens: { ...FAKE_TOKENS, access_token: 'FAKE-b' } }));
  await clearRecord(URL_A, true);
  assert.equal(store.entries.size, 1);
  assert.equal((await readTokens(URL_B))?.access_token, 'FAKE-b');
  await clearRecord(URL_B, true);
  assert.equal(store.entries.size, 0);
});

test('sign-out of a plain file sign-in clears the file, and leaves no key behind', async () => {
  setSecureStoreForTests(null);
  await updateRecord(URL_A, () => ({ client: FAKE_CLIENT, tokens: FAKE_TOKENS }));
  await clearRecord(URL_A, true);
  assert.deepEqual(JSON.parse(fileText()).servers, {});
  assert.doesNotMatch(fileText(), /FAKE/);
});

test('forgetting only the tokens keeps the client', async () => {
  setSecureStoreForTests(fakeStore());
  await updateRecord(URL_A, () => ({ client: FAKE_CLIENT, tokens: FAKE_TOKENS }));
  await clearRecord(URL_A, false);
  assert.deepEqual(await readRecord(URL_A), { client: FAKE_CLIENT });
});

// ---------------------------------------------------------------------------
// The system tools: the secret never goes on a command line
// ---------------------------------------------------------------------------

const SECRET = 'U0VDUkVULWZvci10ZXN0cy1vbmx5LTAxMjM0NTY3ODk=';

/** A stand-in for running a system tool. @param {(cmd: string, args: string[]) => {code: number, stdout?: string, stderr?: string}} answer */
function fakeRunner(answer) {
  /** @type {{cmd: string, args: string[], input?: string}[]} */
  const calls = [];
  /** @type {import('../server/dandelion/secure-store.mjs').Runner} */
  const run = async (cmd, args, options) => {
    calls.push({ cmd, args, input: options.input });
    const a = answer(cmd, args);
    return { code: a.code, stdout: a.stdout ?? '', stderr: a.stderr ?? '' };
  };
  return { run, calls };
}

/** Everything a process list could show, decoded. @param {{cmd: string, args: string[]}} c */
function visible(c) {
  const parts = [c.cmd, ...c.args];
  const i = c.args.indexOf('-EncodedCommand');
  if (i > -1) parts.push(Buffer.from(c.args[i + 1], 'base64').toString('utf16le'));
  return parts.join(' ');
}

test('Windows: Credential Manager through PowerShell, the secret only on stdin', async () => {
  const { run, calls } = fakeRunner((_c, args) => {
    const script = Buffer.from(args[args.indexOf('-EncodedCommand') + 1], 'base64').toString('utf16le');
    if (script.includes('::Read(')) return { code: 0, stdout: SECRET };
    return { code: 0 };
  });
  const s = windowsStore(run, 'Dandelion Studio TEST');
  await s.set('acct', SECRET);
  assert.equal(await s.get('acct'), SECRET);
  await s.remove('acct');
  assert.equal(calls.length, 3);
  for (const c of calls) {
    assert.match(c.cmd, /powershell\.exe$/i);
    assert.ok(!visible(c).includes(SECRET), 'the secret is not on the command line');
    assert.match(visible(c), /Dandelion Studio TEST\/acct/);
  }
  assert.equal(calls[0].input, SECRET);
  const missing = windowsStore(async () => ({ code: 3, stdout: '', stderr: '' }));
  assert.equal(await missing.get('acct'), null);
  const broken = windowsStore(async () => ({ code: 1, stdout: '', stderr: 'Add-Type is blocked' }));
  await assert.rejects(() => broken.get('acct'), /Windows Credential Manager/);
});

test('macOS: the Keychain through security, the secret only on stdin', async () => {
  const { run, calls } = fakeRunner((_c, args) => (args[0] === 'find-generic-password' ? { code: 0, stdout: `${SECRET}\n` } : { code: 0 }));
  const s = macStore(run, 'Dandelion Studio TEST');
  await s.set('acct', SECRET);
  assert.equal(await s.get('acct'), SECRET);
  await s.remove('acct');
  for (const c of calls) assert.ok(!visible(c).includes(SECRET));
  assert.deepEqual(calls[0].args, ['-i']);
  assert.match(String(calls[0].input), /^add-generic-password -U -a "acct" -s "Dandelion Studio TEST" -w "/);
  assert.ok(String(calls[0].input).includes(SECRET));
  assert.equal(await macStore(async () => ({ code: 44, stdout: '', stderr: '' })).get('acct'), null);
  await assert.rejects(() => macStore(async () => ({ code: 51, stdout: '', stderr: 'User interaction is not allowed.' })).get('acct'), /macOS Keychain/);
});

test('Linux: the Secret Service through secret-tool, the secret only on stdin', async () => {
  const { run, calls } = fakeRunner((_c, args) => (args[0] === 'lookup' ? { code: 0, stdout: SECRET } : { code: 0 }));
  const s = linuxStore(run, 'Dandelion Studio TEST');
  await s.set('acct', SECRET);
  assert.equal(await s.get('acct'), SECRET);
  await s.remove('acct');
  for (const c of calls) {
    assert.equal(c.cmd, 'secret-tool');
    assert.ok(!visible(c).includes(SECRET));
  }
  assert.equal(calls[0].input, SECRET);
  assert.equal(await linuxStore(async () => ({ code: 1, stdout: '', stderr: '' })).get('acct'), null);
  await assert.rejects(() => linuxStore(async () => ({ code: 1, stdout: '', stderr: 'Cannot autolaunch D-Bus without X11' })).get('acct'), /Linux keyring/);
});
