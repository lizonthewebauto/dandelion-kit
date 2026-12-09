// Not a test file. One "kit window" for the two-window move test in sign-in-store.test.mjs.
// It uses a stand-in keychain kept in a JSON file, so two processes share it. It never touches the real keychain.
//   node test/sign-in-child.mjs <kit home> <fake keychain file> <go file>
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const [home, storeFile, goFile] = process.argv.slice(2);
process.env.DANDELION_KIT_HOME = home;

/** @returns {Record<string, string>} */
const load = () => (existsSync(storeFile) ? JSON.parse(readFileSync(storeFile, 'utf8')) : {});
const fileStore = {
  id: 'windows-credential-manager',
  label: 'Windows Credential Manager',
  /** @param {string} a */
  async get(a) {
    return load()[a] ?? null;
  },
  /** @param {string} a @param {string} s */
  async set(a, s) {
    writeFileSync(storeFile, JSON.stringify({ ...load(), [a]: s }));
  },
  /** @param {string} a */
  async remove(a) {
    const all = load();
    delete all[a];
    writeFileSync(storeFile, JSON.stringify(all));
  },
};

const store = await import('../server/dandelion/auth-store.mjs');
store.setSecureStoreForTests(fileStore);
// Start together.
while (!existsSync(goFile)) await new Promise((r) => setTimeout(r, 5));
const result = await store.migrateSignIn();
process.stdout.write(result);
