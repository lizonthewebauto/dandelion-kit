// The Desk copies app/pipeline to its worker folders during setup and startup.
// Install only the reviewed listener change for this exact MIT release.
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renameWithRetry } from '../util/fs.mjs';

const archive = 'f6ed2bc04772e75b590de611be22403e947d46501a32489a480fe0823478be87';
const original = '31997eb7ec3423f64b66a2650a857c882e013f2446049fd9fc616fef3be1a33a';
const revised = 'e8a45be02ab029bf9fd6017b145511ffe510e337c483bb88f5eb322263fdaec7';
const digest = text => createHash('sha256').update(text).digest('hex');

export function deskCheckUpdate(app, release) {
  if (release.sha256 !== archive) return null;
  const folder = join(app, 'pipeline'), path = join(folder, 'qa.py');
  const stop = new Error('The video desk check has local changes. Keep them and use a clean install.');
  if (lstatSync(app).isSymbolicLink() || lstatSync(folder).isSymbolicLink() || !lstatSync(path).isFile()) throw stop;
  const source = readFileSync(path, 'utf8');
  if (digest(source) === revised) return null;
  if (digest(source) !== original) throw stop;
  const snippet = name => readFileSync(new URL(name, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const compare = snippet('../edit/speech_review.py').split("if __name__ ==")[0];
  const listener = snippet('./check_heard.py') + '\n\n';
  const contents = source.slice(0, source.indexOf('def transcribe(')) + compare + listener +
    source.slice(source.indexOf('# ---------- can it be read'));
  if (digest(contents) !== revised) throw stop;
  return async () => {
    const temp = path + '.' + randomUUID();
    try {
      await writeFile(temp, contents, { flag: 'wx' });
      if (digest(readFileSync(path)) !== original) throw stop;
      await renameWithRetry(temp, path);
    } finally {
      await rm(temp, { force: true });
    }
  };
}
