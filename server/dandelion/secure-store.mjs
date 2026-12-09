// The system keychain on this computer: Windows Credential Manager, the macOS Keychain, or the Secret Service (libsecret)
// on Linux. It holds one small random key per kit folder. That key locks the Dandelion sign-in saved in auth.json.
//
// No extra packages: each store is reached through a tool the system already has (PowerShell, `security`, `secret-tool`).
// A secret never goes on a command line, where other programs can read it. It goes in on stdin and comes back on stdout.
import { spawn } from 'node:child_process';
import { join } from 'node:path';

/** The name every entry is saved under. Do not change it: saved keys are found by it. */
export const SERVICE = 'Dandelion Studio';

/**
 * @typedef {object} SecureStore
 * @property {'windows-credential-manager'|'macos-keychain'|'linux-secret-service'|string} id
 * @property {string} label                                     Plain name for the person, such as "Windows Credential Manager".
 * @property {(account: string) => Promise<string|null>} get     null when there is no entry. Throws when the store does not work.
 * @property {(account: string, secret: string) => Promise<void>} set
 * @property {(account: string) => Promise<void>} remove        No error when there is no entry.
 */

/**
 * @typedef {object} RunResult
 * @property {number|null} code
 * @property {string} stdout
 * @property {string} stderr
 */

/** @typedef {(command: string, args: string[], options: {input?: string, timeoutMs?: number}) => Promise<RunResult>} Runner */

/** How long one call to a system tool may take. A keyring that waits for an unlock prompt counts as "not there". */
const TIMEOUT_MS = 60_000;

/**
 * Run a system tool with stdin, stdout and stderr as pipes. Output is never logged.
 * @type {Runner}
 */
export function runTool(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    /** @type {import('node:child_process').ChildProcess} */
    let child;
    try {
      child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, shell: false });
    } catch (error) {
      reject(error);
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error(`${command} did not answer in time`));
    }, options.timeoutMs ?? TIMEOUT_MS);
    timer.unref?.();
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (c) => (stdout += c));
    child.stderr?.on('data', (c) => (stderr += c));
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    child.stdin?.on('error', () => {});
    child.stdin?.end(options.input ?? '');
  });
}

/** @param {string} what @param {RunResult} r */
function failed(what, r) {
  // stderr from these tools never holds the secret, but keep it short anyway.
  return new Error(`${what} failed (exit ${r.code}): ${String(r.stderr).trim().slice(0, 200)}`);
}

// ---------------------------------------------------------------------------
// Windows: Credential Manager through PowerShell
// ---------------------------------------------------------------------------

/** The C# bridge to CredReadW, CredWriteW and CredDeleteW in advapi32. Built once per PowerShell run. */
const WIN_TYPES = `
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class DandelionCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public int CredentialBlobSize; public IntPtr CredentialBlob; public int Persist;
    public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredWriteW(ref CREDENTIAL c, int flags);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredReadW(string target, int type, int flags, out IntPtr c);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredDeleteW(string target, int type, int flags);
  [DllImport("advapi32.dll")] static extern void CredFree(IntPtr p);
  public static string Read(string target) {
    IntPtr p;
    if (!CredReadW(target, 1, 0, out p)) { int e = Marshal.GetLastWin32Error(); if (e == 1168) return null; throw new System.ComponentModel.Win32Exception(e); }
    try {
      CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(p, typeof(CREDENTIAL));
      byte[] b = new byte[c.CredentialBlobSize];
      if (c.CredentialBlobSize > 0) Marshal.Copy(c.CredentialBlob, b, 0, c.CredentialBlobSize);
      return Encoding.UTF8.GetString(b);
    } finally { CredFree(p); }
  }
  public static void Write(string target, string user, string secret) {
    byte[] b = Encoding.UTF8.GetBytes(secret);
    CREDENTIAL c = new CREDENTIAL();
    c.Type = 1; c.TargetName = target; c.UserName = user; c.Persist = 2; c.CredentialBlobSize = b.Length;
    c.CredentialBlob = Marshal.AllocHGlobal(b.Length);
    try {
      Marshal.Copy(b, 0, c.CredentialBlob, b.Length);
      if (!CredWriteW(ref c, 0)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
    } finally { Marshal.FreeHGlobal(c.CredentialBlob); }
  }
  public static void Delete(string target) {
    if (!CredDeleteW(target, 1, 0)) { int e = Marshal.GetLastWin32Error(); if (e != 1168) throw new System.ComponentModel.Win32Exception(e); }
  }
}`;

/** A PowerShell single-quoted string. @param {string} s */
function psQuote(s) {
  return `'${String(s).replace(/'/g, "''")}'`;
}

/**
 * The PowerShell script for one action. It holds the entry name but never the secret: that comes on stdin.
 * @param {'get'|'set'|'remove'} action
 * @param {string} target
 */
export function windowsScript(action, target) {
  const lines = [
    "$ErrorActionPreference = 'Stop'",
    `Add-Type -TypeDefinition @'\n${WIN_TYPES}\n'@`,
    `$target = ${psQuote(target)}`,
  ];
  if (action === 'get') {
    lines.push('$v = [DandelionCred]::Read($target)', 'if ($null -eq $v) { exit 3 }', '[Console]::Out.Write($v)');
  } else if (action === 'set') {
    lines.push('$s = [Console]::In.ReadToEnd()', `[DandelionCred]::Write($target, ${psQuote(SERVICE)}, $s)`);
  } else {
    lines.push('[DandelionCred]::Delete($target)');
  }
  return lines.join('\n');
}

function powershellPath() {
  const root = process.env.SystemRoot || process.env.windir;
  return root ? join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : 'powershell.exe';
}

/**
 * @param {Runner} [run]
 * @param {string} [service]
 * @returns {SecureStore}
 */
export function windowsStore(run = runTool, service = SERVICE) {
  const target = (/** @type {string} */ account) => `${service}/${account}`;
  /** @param {'get'|'set'|'remove'} action @param {string} account @param {string} [input] */
  const call = (action, account, input) => {
    // -EncodedCommand keeps quoting simple. It is base64 of the script, which has no secret in it.
    const encoded = Buffer.from(windowsScript(action, target(account)), 'utf16le').toString('base64');
    return run(powershellPath(), ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { input });
  };
  return {
    id: 'windows-credential-manager',
    label: 'Windows Credential Manager',
    async get(account) {
      const r = await call('get', account);
      if (r.code === 3) return null;
      if (r.code !== 0) throw failed('Reading Windows Credential Manager', r);
      return r.stdout;
    },
    async set(account, secret) {
      const r = await call('set', account, secret);
      if (r.code !== 0) throw failed('Saving to Windows Credential Manager', r);
    },
    async remove(account) {
      const r = await call('remove', account);
      if (r.code !== 0) throw failed('Removing from Windows Credential Manager', r);
    },
  };
}

// ---------------------------------------------------------------------------
// macOS: the login Keychain through /usr/bin/security
// ---------------------------------------------------------------------------

/** A word for `security -i`, which splits its input on spaces and honors double quotes. @param {string} s */
function secQuote(s) {
  return `"${String(s).replace(/(["\\])/g, '\\$1')}"`;
}

/**
 * @param {Runner} [run]
 * @param {string} [service]
 * @returns {SecureStore}
 */
export function macStore(run = runTool, service = SERVICE) {
  const security = '/usr/bin/security';
  return {
    id: 'macos-keychain',
    label: 'the macOS Keychain',
    async get(account) {
      const r = await run(security, ['find-generic-password', '-a', account, '-s', service, '-w'], {});
      if (r.code === 44) return null; // errSecItemNotFound
      if (r.code !== 0) throw failed('Reading the macOS Keychain', r);
      return r.stdout.replace(/\n$/, '');
    },
    async set(account, secret) {
      // "security -i" reads its command from stdin, so the secret is never in the process list.
      // The caller reads the entry back to check it, because -i does not always pass on a failure in its exit code.
      const line = `add-generic-password -U -a ${secQuote(account)} -s ${secQuote(service)} -w ${secQuote(secret)}\n`;
      const r = await run(security, ['-i'], { input: line });
      if (r.code !== 0 || /error/i.test(r.stderr)) throw failed('Saving to the macOS Keychain', r);
    },
    async remove(account) {
      const r = await run(security, ['delete-generic-password', '-a', account, '-s', service], {});
      if (r.code !== 0 && r.code !== 44) throw failed('Removing from the macOS Keychain', r);
    },
  };
}

// ---------------------------------------------------------------------------
// Linux: the Secret Service (GNOME Keyring, KWallet and others) through secret-tool from libsecret
// ---------------------------------------------------------------------------

/**
 * @param {Runner} [run]
 * @param {string} [service]
 * @returns {SecureStore}
 */
export function linuxStore(run = runTool, service = SERVICE) {
  const attrs = (/** @type {string} */ account) => ['service', service, 'account', account];
  return {
    id: 'linux-secret-service',
    label: 'your Linux keyring (Secret Service)',
    async get(account) {
      const r = await run('secret-tool', ['lookup', ...attrs(account)], {});
      // secret-tool exits 1 with nothing on stderr when there is no entry.
      if (r.code === 1 && !r.stdout && !r.stderr.trim()) return null;
      if (r.code !== 0) throw failed('Reading the Linux keyring', r);
      return r.stdout.replace(/\n$/, '');
    },
    async set(account, secret) {
      // secret-tool store reads the secret from stdin.
      const r = await run('secret-tool', ['store', `--label=${service} sign-in key`, ...attrs(account)], { input: secret });
      if (r.code !== 0) throw failed('Saving to the Linux keyring', r);
    },
    async remove(account) {
      const r = await run('secret-tool', ['clear', ...attrs(account)], {});
      if (r.code !== 0 && r.code !== 1) throw failed('Removing from the Linux keyring', r);
    },
  };
}

/**
 * The system store for this computer, or null when there is none to try.
 * @param {NodeJS.Platform} [platform]
 * @returns {SecureStore | null}
 */
export function systemStore(platform = process.platform) {
  if (platform === 'win32') return windowsStore();
  if (platform === 'darwin') return macStore();
  if (platform === 'linux') return linuxStore();
  return null;
}
