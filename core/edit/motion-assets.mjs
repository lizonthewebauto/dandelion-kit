import { copyFile, mkdir, lstat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, extname, join, resolve, sep } from 'node:path';
import { realpath } from 'node:fs/promises';
import { hashFile } from '../util/hash.mjs';
import { requireFreeSpace } from '../util/disk.mjs';
import { motionProjectPath } from './motion-editor.mjs';

/** Local assets for B-roll, proof, music and custom graphics. Originals stay in place. */
export async function attachMotionAsset(root, project, path) {
  const source = resolve(path || '');
  if (!['.mp4', '.mov', '.webm', '.m4v', '.mkv', '.jpg', '.jpeg', '.png', '.webp', '.gif', '.wav', '.mp3', '.m4a', '.aac', '.aiff', '.flac'].includes(extname(source).toLowerCase())) throw new Error('Choose a local image, video or sound file. Code and other files cannot be attached.');
  const stat = await lstat(source);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Choose a regular media file, not a folder or file link.');
  if (stat.size > 1024 ** 3) throw new Error('Use a media asset under 1 GB. Keep the original and make a smaller working clip first.');
  const dir = join(motionProjectPath(project, root), 'assets');
  await mkdir(dir, { recursive: true });
  if (!(await realpath(dir)).startsWith((await realpath(motionProjectPath(project, root))) + sep)) throw new Error('The asset folder points outside this edit. Keep its files and use a regular project folder.');
  const hash = await hashFile(source);
  const name = `${hash.slice(0, 16)}-${basename(source).replace(/[^a-zA-Z0-9._-]/g, '-').slice(-100)}`;
  const target = join(dir, name);
  if (!existsSync(target)) { await requireFreeSpace(dir, stat.size + 3 * 1024 ** 3); await copyFile(source, target); }
  if (await hashFile(target) !== hash) throw new Error('The media copy does not match its source. Keep the original and check storage.');
  return { project, file: target, asset_url: `/projects/${project}/assets/${name}`, bytes: stat.size, sha256: hash, note: 'Copied into this local edit. The source is preserved. Nothing was uploaded or posted.' };
}
