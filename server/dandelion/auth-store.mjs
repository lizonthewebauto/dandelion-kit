// The Dandelion sign-in, saved on this computer.
//
// <kit home>/auth.json (mode 0600, written atomically) holds the OAuth client Dandelion gave us and the sign-in tokens.
// When the system keychain works (Windows Credential Manager, the macOS Keychain, or the Secret Service on Linux), the
// tokens in that file are locked with AES-256-GCM and the key lives only in the keychain. When there is no keychain
// (a Linux server with no keyring, a locked-down computer, a Mac over SSH), the tokens stay in the file, readable by
// you only, so signing in never fails for want of a keychain.
//
// Tokens are never logged, printed or returned by a tool.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { atomicWriteFile, ensureDir, kitHome } from '../../core/util/fs.mjs';
import * as log from '../../core/util/log.mjs';
import { systemStore } from './secure-store.mjs';

const FILE_VERSION = 1;
const SEAL_VERSION = 1;
/** A lock older than this is from a run that died. */
const LOCK_STALE_MS = 150_000;
/** How long to wait for another window that is writing the file. */
const LOCK_WAIT_MS = 90_000;
/** The move waits less: if another window is busy, the file keeps working and the move runs at the next start. */
const MOVE_WAIT_MS = 10_000;

/** The sign-in file. */
export function authFilePath() {
  return join(kitHome(), 'auth.json');
}

/** @param {string} serverUrl */
function keyFor(serverUrl) {
  try {
    return new URL(serverUrl).href;
  } catch {
    return serverUrl;
  }
}

/**
 * @typedef {import('@modelcontextprotocol/sdk/shared/auth.js').OAuthTokens & {saved_at?: number}} SavedTokens
 * @typedef {{v: number, kid: string, iv: string, tag: string, data: string}} Sealed
 * @typedef {object} ServerRecord          What callers see: the client and the tokens, already unlocked.
 * @property {import('@modelcontextprotocol/sdk/shared/auth.js').OAuthClientInformationMixed} [client]
 * @property {SavedTokens} [tokens]
 * @typedef {{client?: any, tokens?: SavedTokens, sealed?: Sealed, [k: string]: any}} StoredRecord
 * @typedef {{version: number, servers: Record<string, StoredRecord>, key_store?: {store: string, account: string, kid: string}, [k: string]: any}} AuthFile
 */

// ---------------------------------------------------------------------------
// Which store, and the key it holds
// ---------------------------------------------------------------------------

/** @type {import('./secure-store.mjs').SecureStore | null | undefined} */
let storeOverride;

/**
 * For tests: use this store instead of the real one. null means "no keychain here". undefined goes back to normal.
 * Also forgets the cached key and anything learned about the store.
 * @param {import('./secure-store.mjs').SecureStore | null | undefined} store
 */
export function setSecureStoreForTests(store) {
  storeOverride = store;
  resetSignInCache();
}

/** Forget the cached key and store health, as a fresh process would. */
export function resetSignInCache() {
  cachedKey = null;
  storeBroken = null;
  migrationChecked = '';
}

/**
 * The store to use. DANDELION_KIT_SIGN_IN_STORE=file keeps everything in the file. Under the Node test runner the real
 * keychain is never touched unless a test hands in its own store.
 * @returns {import('./secure-store.mjs').SecureStore | null}
 */
function pickStore() {
  if (storeOverride !== undefined) return storeOverride;
  if (String(process.env.DANDELION_KIT_SIGN_IN_STORE ?? '').toLowerCase() === 'file') return null;
  if (process.env.NODE_TEST_CONTEXT) return null;
  return systemStore();
}

/** The keychain entry name for this kit folder, so two kit folders never share a key. */
function keyAccount() {
  return `sign-in-key-${createHash('sha256').update(resolve(kitHome())).digest('hex').slice(0, 16)}`;
}

/** A short public fingerprint of a key, so a stale cached key is noticed. Not the key. @param {Buffer} key */
function kidOf(key) {
  return createHash('sha256').update('dandelion-kit-key-id:').update(key).digest('hex').slice(0, 16);
}

/** @type {{account: string, key: Buffer, kid: string, store: string} | null} */
let cachedKey = null;
/** Why and when the keychain last failed in this process, or null. Reads wait a minute before trying it again. */
/** @type {{message: string, at: number} | null} */
let storeBroken = null;
const RETRY_BROKEN_MS = 60_000;

/** @param {string | null} text */
function parseKey(text) {
  if (!text) return null;
  const key = Buffer.from(text.trim(), 'base64');
  return key.length === 32 ? key : null;
}

/**
 * The key from the keychain, read once per process (a PowerShell start is slow) and read again when the file says it changed.
 * @param {{wantKid?: string, create?: boolean}} [options]
 * @returns {Promise<{key: Buffer, kid: string, store: string, account: string, created: boolean} | null>}
 */
async function loadKey(options = {}) {
  const store = pickStore();
  if (!store) return null;
  const account = keyAccount();
  if (cachedKey && cachedKey.account === account && cachedKey.store === store.id && (!options.wantKid || options.wantKid === cachedKey.kid)) {
    return { ...cachedKey, created: false };
  }
  if (storeBroken && !options.create && Date.now() - storeBroken.at < RETRY_BROKEN_MS) return null;
  try {
    let key = parseKey(await store.get(account));
    let created = false;
    if (!key && options.create) {
      const fresh = randomBytes(32);
      await store.set(account, fresh.toString('base64'));
      // Read it back: only a key the keychain really gives back is used.
      key = parseKey(await store.get(account));
      if (!key || !key.equals(fresh)) {
        await store.remove(account).catch(() => {});
        throw new Error('the keychain did not give back the key it was given');
      }
      created = true;
    }
    if (!key) return null;
    cachedKey = { account, key, kid: kidOf(key), store: store.id };
    storeBroken = null;
    return { ...cachedKey, created };
  } catch (error) {
    storeBroken = { message: error instanceof Error ? error.message : String(error), at: Date.now() };
    log.warn('The system keychain did not work, so the Dandelion sign-in stays in the private file:', storeBroken.message);
    return null;
  }
}

/** @param {Buffer} key @param {string} aad @param {SavedTokens} tokens @returns {Sealed} */
function seal(key, aad, tokens) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const data = Buffer.concat([cipher.update(JSON.stringify(tokens), 'utf8'), cipher.final()]);
  return { v: SEAL_VERSION, kid: kidOf(key), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') };
}

/** @param {Buffer} key @param {string} aad @param {Sealed} sealed @returns {SavedTokens | null} */
function unseal(key, aad, sealed) {
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(sealed.iv, 'base64'));
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(Buffer.from(sealed.tag, 'base64'));
    const text = Buffer.concat([decipher.update(Buffer.from(sealed.data, 'base64')), decipher.final()]).toString('utf8');
    const tokens = JSON.parse(text);
    return tokens && typeof tokens === 'object' ? tokens : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// The file
// ---------------------------------------------------------------------------

/** @returns {{text: string | null, file: AuthFile}} */
function readFileState() {
  /** @type {string | null} */
  let text = null;
  try {
    text = readFileSync(authFilePath(), 'utf8');
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && parsed.servers && typeof parsed.servers === 'object') {
      return { text, file: { ...parsed, version: FILE_VERSION, servers: parsed.servers } };
    }
  } catch {
    // Missing or unreadable: same as empty.
  }
  return { text, file: { version: FILE_VERSION, servers: {} } };
}

/** @param {AuthFile} file */
async function writeFileState(file) {
  ensureDir(kitHome());
  await atomicWriteFile(authFilePath(), JSON.stringify(file, null, 2) + '\n', { mode: 0o600 });
  // writeFile only sets the mode on a new file and the umask can narrow it. Make it exact. (A no-op on Windows,
  // where the folder under your user profile is already private to you.)
  try {
    chmodSync(authFilePath(), 0o600);
  } catch {
    // Not supported here.
  }
}

/** @param {StoredRecord | undefined} r */
function hasPlainTokens(r) {
  return Boolean(r && r.tokens && typeof r.tokens === 'object');
}

/**
 * One writer at a time across every kit window on this computer: a lock folder next to auth.json.
 * Returns null when another window held it for too long (the caller decides what to do).
 * @param {number} [waitMs]
 */
async function takeLock(waitMs = LOCK_WAIT_MS) {
  ensureDir(kitHome());
  const lock = `${authFilePath()}.lock`;
  const end = Date.now() + waitMs;
  for (;;) {
    try {
      mkdirSync(lock);
      return () => rmSync(lock, { recursive: true, force: true });
    } catch (error) {
      if (/** @type {any} */ (error)?.code !== 'EEXIST') return null;
      try {
        if (Date.now() - statSync(lock).mtimeMs > LOCK_STALE_MS) {
          rmSync(lock, { recursive: true, force: true });
          continue;
        }
      } catch {
        continue; // It just went away.
      }
      if (Date.now() > end) return null;
      await new Promise((r) => setTimeout(r, 40));
    }
  }
}

// ---------------------------------------------------------------------------
// Moving an old plain sign-in into the keychain
// ---------------------------------------------------------------------------

let migrationChecked = '';

/**
 * Lock any plain tokens in auth.json with a key kept in the keychain. Runs once per process and kit folder.
 * The key is saved and read back, the tokens are locked and unlocked again to check, and only then is the file
 * rewritten (keeping every other field). If any step fails the file is left exactly as it was.
 * @returns {Promise<'moved'|'nothing'|'no-keychain'|'busy'|'failed'>}
 */
export async function migrateSignIn() {
  const first = readFileState();
  if (!Object.values(first.file.servers).some(hasPlainTokens)) return 'nothing';
  if (!pickStore()) return 'no-keychain';
  const release = await takeLock(MOVE_WAIT_MS);
  if (!release) return 'busy'; // Another window is writing. The file still works as it is; try again next start.
  /** @type {{key: Buffer, kid: string, store: string, account: string, created: boolean} | null} */
  let k = null;
  try {
    const { text, file } = readFileState(); // Read again: another window may have finished the move while we waited.
    if (!Object.values(file.servers).some(hasPlainTokens)) return 'nothing';
    const wantKid = file.key_store?.kid;
    k = await loadKey({ create: true, ...(wantKid ? { wantKid } : {}) });
    if (!k) return 'no-keychain';
    if (wantKid && k.kid !== wantKid) {
      // The file's other locked tokens use a key the keychain no longer has. Do not touch anything.
      k = null;
      return 'failed';
    }
    const next = /** @type {AuthFile} */ (JSON.parse(/** @type {string} */ (text)));
    for (const [id, record] of Object.entries(next.servers)) {
      if (!hasPlainTokens(record)) continue;
      const sealed = seal(k.key, id, /** @type {SavedTokens} */ (record.tokens));
      const back = unseal(k.key, id, sealed);
      if (JSON.stringify(back) !== JSON.stringify(record.tokens)) throw new Error('the locked sign-in did not read back the same');
      const { tokens: _plain, ...rest } = record;
      next.servers[id] = { ...rest, sealed };
    }
    next.key_store = { store: k.store, account: k.account, kid: k.kid };
    await writeFileState(next);
    log.info(`Moved the Dandelion sign-in into ${pickStore()?.label ?? 'the system keychain'}.`);
    return 'moved';
  } catch (error) {
    log.warn('Could not move the Dandelion sign-in into the system keychain. It stays in the private file:', error instanceof Error ? error.message : error);
    // A key made only for this try is not needed. Leave a key the file already used.
    if (k?.created) {
      await pickStore()
        ?.remove(k.account)
        .catch(() => {});
      cachedKey = null;
    }
    return 'failed';
  } finally {
    release();
  }
}

/** Run the move once per process and kit folder, before the first read. */
async function ready() {
  const home = resolve(kitHome());
  if (migrationChecked === home) return;
  migrationChecked = home;
  await migrateSignIn();
}

// ---------------------------------------------------------------------------
// Reading and writing one record
// ---------------------------------------------------------------------------

/**
 * Unlock one stored record.
 * @param {AuthFile} file @param {string} id
 * @returns {Promise<ServerRecord>}
 */
async function openRecord(file, id) {
  const stored = file.servers[id];
  if (!stored) return {};
  /** @type {ServerRecord} */
  const out = {};
  if (stored.client) out.client = stored.client;
  if (hasPlainTokens(stored)) {
    out.tokens = /** @type {SavedTokens} */ (stored.tokens);
  } else if (stored.sealed) {
    const k = await loadKey({ wantKid: stored.sealed.kid });
    const tokens = k && k.kid === stored.sealed.kid ? unseal(k.key, id, stored.sealed) : null;
    if (tokens) out.tokens = tokens;
  }
  return out;
}

/** The OAuth client Dandelion registered for us. Not a secret, so no keychain call. @param {string} serverUrl */
export function readClient(serverUrl) {
  return readFileState().file.servers[keyFor(serverUrl)]?.client;
}

/** The saved tokens, or undefined. @param {string} serverUrl @returns {Promise<SavedTokens | undefined>} */
export async function readTokens(serverUrl) {
  return (await readRecord(serverUrl)).tokens;
}

/** What is saved for one Dandelion address, unlocked. @param {string} serverUrl @returns {Promise<ServerRecord>} */
export async function readRecord(serverUrl) {
  await ready();
  return openRecord(readFileState().file, keyFor(serverUrl));
}

/** True when a sign-in is saved for this address and can be read. @param {string} serverUrl */
export async function hasSavedSignIn(serverUrl) {
  const t = (await readRecord(serverUrl)).tokens;
  return Boolean(t && (t.access_token || t.refresh_token));
}

/** One write at a time inside this process. */
let queue = Promise.resolve();

/**
 * Change what is saved for one address. Return the new record, or null to remove it.
 * Tokens go into the file locked with the keychain key, or plain (owner only) when there is no keychain.
 * When no locked sign-in is left in the file, the key is removed from the keychain too.
 * @param {string} serverUrl
 * @param {(current: ServerRecord) => ServerRecord | null} change
 */
export function updateRecord(serverUrl, change) {
  const run = async () => {
    await ready();
    const release = await takeLock();
    if (!release) log.warn('Another kit window kept the sign-in file busy. Saving anyway.');
    try {
      const { file } = readFileState();
      const id = keyFor(serverUrl);
      const current = await openRecord(file, id);
      const next = change(current);
      const old = file.servers[id] ?? {};
      // Keep any other fields the record holds. Only client, tokens and sealed are ours to change here.
      const { client: _c, tokens: _t, sealed: _s, ...extra } = old;
      if (next === null || (!next.client && !next.tokens)) {
        delete file.servers[id];
      } else {
        /** @type {StoredRecord} */
        const record = { ...extra };
        if (next.client) record.client = next.client;
        if (next.tokens) {
          const k = await loadKey({ create: true, ...(file.key_store?.kid ? { wantKid: file.key_store.kid } : {}) });
          if (k) {
            record.sealed = seal(k.key, id, next.tokens);
            file.key_store = { store: k.store, account: k.account, kid: k.kid };
          } else {
            record.tokens = next.tokens;
          }
        }
        file.servers[id] = record;
      }
      const anySealed = Object.values(file.servers).some((r) => r.sealed);
      const keyInfo = file.key_store;
      if (!anySealed) delete file.key_store;
      await writeFileState(file);
      if (!anySealed && keyInfo) {
        // Signed out everywhere: take the key out of the keychain too.
        const store = pickStore();
        if (store && store.id === keyInfo.store) {
          try {
            await store.remove(keyInfo.account);
          } catch (error) {
            log.warn('Could not remove the sign-in key from the system keychain:', error instanceof Error ? error.message : error);
          }
        }
        cachedKey = null;
      }
    } finally {
      release?.();
    }
  };
  const result = queue.then(run, run);
  queue = result.catch(() => {});
  return result;
}

/** Forget the saved sign-in for one address (the OAuth client too when `all`). @param {string} serverUrl @param {boolean} [all] */
export function clearRecord(serverUrl, all = true) {
  return updateRecord(serverUrl, (current) => (all ? null : current.client ? { client: current.client } : null));
}

/** Does the file exist at all? (For the permission test.) */
export function authFileExists() {
  return existsSync(authFilePath());
}

// ---------------------------------------------------------------------------
// Where the sign-in is, in plain words (doctor and dandelion_status)
// ---------------------------------------------------------------------------

const LABELS = /** @type {Record<string, string>} */ ({
  'windows-credential-manager': 'Windows Credential Manager',
  'macos-keychain': 'the macOS Keychain',
  'linux-secret-service': 'your Linux keyring (Secret Service)',
});

/**
 * @typedef {object} SignInStore
 * @property {'keychain'|'file'|'none'} where
 * @property {string} [store]   The keychain id, such as windows-credential-manager.
 * @property {string} note      One plain sentence.
 */

/**
 * Where the Dandelion sign-in is kept on this computer. Reads the file only; it does not open the keychain.
 * @param {string} serverUrl
 * @returns {SignInStore}
 */
export function signInStoreStatus(serverUrl) {
  const { file } = readFileState();
  const r = file.servers[keyFor(serverUrl)];
  if (hasPlainTokens(r)) {
    return {
      where: 'file',
      note: storeBroken
        ? 'Your Dandelion sign-in is in a private file that only you can open. The system keychain did not work here, so the file is used instead.'
        : 'Your Dandelion sign-in is in a private file that only you can open. No system keychain is in use here.',
    };
  }
  if (r?.sealed) {
    const store = file.key_store?.store ?? 'keychain';
    return { where: 'keychain', store, note: `Your Dandelion sign-in is locked with a key kept in ${LABELS[store] ?? 'the system keychain'}.` };
  }
  return { where: 'none', note: 'No Dandelion sign-in is saved on this computer.' };
}
