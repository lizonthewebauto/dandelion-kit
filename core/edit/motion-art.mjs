import { createHash } from 'node:crypto';
import { readFile, mkdir, realpath, lstat } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { existsSync } from 'node:fs';
import { FONTS } from '../carousel/fonts.mjs';
import { atomicWriteFile } from '../util/fs.mjs';
import { hashFile } from '../util/hash.mjs';

const digest = value => createHash('sha256').update(value).digest('hex');
const palette = [
  ['#171521', '#F6FBEC', '#DEFF51'],
  ['#5120E8', '#FFFFFF', '#FFD4FF'],
  ['#FFDBB2', '#291D21', '#F24023'],
];

export async function projectAssets(dir) {
  const assets = join(dir, 'assets');
  await mkdir(assets, { recursive: true });
  if (!(await realpath(assets)).startsWith((await realpath(dir)) + sep)) throw new Error('Use a regular assets folder inside the edit.');
  return assets;
}

export async function titleLayer(dir, project, phrase, variant) {
  // Short, exact source phrases only. The bundled display font has a Latin character set.
  if (!phrase || !/^[\x20-\x7E\u00A0-\u00FF‘’“”]+$/.test(phrase) || phrase.length > 26) return;
  const [bg, ink, accent] = palette[variant];
  const { default: satori } = await import('satori');
  const { default: sharp } = await import('sharp');
  const text = phrase.toUpperCase();
  const fontSize = Math.min(90, Math.floor(768 / (text.length * .74)));
  if (fontSize < 42) return;
  /** @param {any} style @param {any} [children] */
  const cell = (style, children = undefined) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children } });
  const svg = await satori(cell({ width: 860, height: 146, alignItems: 'center', justifyContent: 'center',
    color: ink, background: bg, fontFamily: 'Inter', fontWeight: 800, fontSize, letterSpacing: -1, borderRadius: [22, 68, 5][variant] }, [
      cell({ height: 54, width: 13, borderRadius: 12, marginRight: 23, background: accent }),
      cell({ whiteSpace: 'nowrap', maxWidth: 760 }, text),
      cell({ left: 98, bottom: 9, width: [154, 253, 346][variant], height: 7, position: 'absolute', background: accent }),
    ]), { width: 860, height: 146, fonts: [{ name: 'Inter', weight: 800, data: await readFile(FONTS.Inter.files[2].path) }] });
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  const name = 'heading-' + digest(png).slice(0, 20) + '.png';
  const file = join(await projectAssets(dir), name);
  if (!existsSync(file)) await atomicWriteFile(file, png);
  return { piece: 'overlays/picture-pop', dandelion_title: true, dandelion_auto: true,
    props: { x: 110, y: 230, width: 860, height: 146, radius: 0, src: '/projects/' + project + '/assets/' + name, pop: .18, from: .94 } };
}

export async function attachment(dir, project, url) {
  const prefix = '/projects/' + project + '/assets/';
  const name = typeof url === 'string' && url.startsWith(prefix) ? url.slice(prefix.length) : '';
  if (!/^[a-f0-9]{16}-[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp|mp4|webm|mov|mkv|m4v)$/i.test(name)) throw new Error('Use the asset_url returned by attach for a real picture or clip in this edit.');
  const file = join(await projectAssets(dir), name);
  if (!existsSync(file) || !(await lstat(file)).isFile() || !(await hashFile(file)).startsWith(name.slice(0, 16))) throw new Error('The proof is missing or has changed. Attach the original again and review it.');
  return file;
}

// Still images use the actual attached crop. Video cards sample time-ordered frames without uploading footage.
export async function proofLayers(dir, project, proof, time, run, height = 620) {
  const input = await attachment(dir, project, proof.asset_url);
  const x = 122, y = 232, width = 836;
  const base = { dandelion_auto: true, dandelion_proof: proof.asset_url, ...time };
  if (/\.(png|jpe?g|webp)$/i.test(input)) {
    const { default: sharp } = await import('sharp');
    const picture = sharp(input);
    const meta = await picture.metadata();
    const scale = Math.min(width / meta.width, height / meta.height);
    const layers = [/** @type {any} */ ({ ...base, piece: 'overlays/picture-pop', props: { x, y, width, height, radius: 17, pop: .22, from: .86, src: proof.asset_url } })];
    if (proof.focus) {
      const { cx, cy, w, h } = proof.focus;
      if (![cx, cy, w, h].every(v => Number.isFinite(v) && v > 0 && v <= 1) ||
          cx - w / 2 < 0 || cy - h / 2 < 0 || cx + w / 2 > 1 || cy + h / 2 > 1) throw new Error('Give a focus box inside the supplied image in fractions cx, cy, w, h.');
      const sw = meta.width * scale, sh = meta.height * scale;
      // In footage.js the host overwrites props.at with start - offset and seeks elapsed + offset.
      // Match those two clocks so the mark really draws on later shots too.
      const markAt = time.start + .21;
      if (time.end - markAt < .55) throw new Error('Give the proof enough time for a viewer to see the marked detail.');
      layers.push({ ...base, start: markAt, offset: markAt / 2, piece: 'overlays/mark-circle', sound: null,
        props: { x: x + width / 2 + sw * (cx - .5), y: y + height / 2 + sh * (cy - .5), w: sw * w, h: sh * h, draw: .34 } });
      // Punch into a real detail using a high resolution crop after the mark lands.
      if (time.end - time.start >= 1.7 && w < .65 && h < .65) {
        const cw = Math.ceil(meta.width * Math.min(1, w * 1.45)), ch = Math.ceil(meta.height * Math.min(1, h * 1.65));
        const left = Math.max(0, Math.min(meta.width - cw, Math.round(meta.width * cx - cw / 2)));
        const top = Math.max(0, Math.min(meta.height - ch, Math.round(meta.height * cy - ch / 2)));
        const crop = await picture.extract({ left, top, width: cw, height: ch }).resize(1320, 960, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
        const name = 'detail-' + digest(crop).slice(0, 20) + '.png';
        const file = join(await projectAssets(dir), name);
        if (!existsSync(file)) await atomicWriteFile(file, crop);
        const at = time.start + .94;
        layers.forEach(l => { l.end = at; });
        layers.push({ ...base, start: at, piece: 'overlays/picture-pop', props: { x, y, width, height, src: '/projects/' + project + '/assets/' + name, pop: .24, from: .68, radius: 14 } });
      }
    }
    return layers;
  }
  const from = proof.from ?? 0;
  const info = JSON.parse(await run('ffprobe', ['-v','error','-select_streams','v:0','-show_entries','format=duration:stream=width,height','-of','json',input]));
  const available = Number(info.format?.duration) - from;
  if (!Number.isFinite(from) || from < 0 || !(available >= .5) || !info.streams?.[0]?.height) throw new Error('Choose a readable video segment at least half a second long.');
  const shape = Math.max(.4, Math.min(2, info.streams[0].width / info.streams[0].height));
  const fps = 12, frames = Math.max(1, Math.floor(Math.min(3, time.end - time.start, available) * fps));
  const sw = Math.round(Math.min(544, 544 * shape) / 2) * 2, sh = Math.round(sw / shape / 2) * 2;
  const name = 'motion-' + digest(JSON.stringify([proof.asset_url, from, frames])).slice(0, 20) + '.jpg';
  const file = join(await projectAssets(dir), name);
  if (!existsSync(file)) await run('ffmpeg', ['-v','error','-n','-ss',String(from),'-i',input,'-vf',
    'fps=12,scale=' + sw + ':' + sh + ':force_original_aspect_ratio=decrease,pad=' + sw + ':' + sh + ':(ow-iw)/2:(oh-ih)/2,tpad=stop_mode=clone:stop_duration=3,tile=6x6',
    '-frames:v','1','-q:v','2',file]);
  const w = Math.min(width, height * shape);
  return [{ ...base, piece: 'overlays/clip-cards', props: { cols: 6, rows: 6, frames, fps, shape, loop: false,
    clips: [{ x: x + (width - w) / 2, y: y + (height - w / shape) / 2, width: w, at: 0, src: '/projects/' + project + '/assets/' + name }] } }];
}
