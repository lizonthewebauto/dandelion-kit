// Transfer Dandelion's breath-safe cut and exact timed words to its motion runtime.
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { requireProject } from '../../server/store/project.mjs';
import { ffmpegLog } from '../render/run.mjs';
import { snapPieces } from '../render/filtergraph.mjs';
import { buildAudioMix, LOUDNESS } from '../render/audio.mjs';
import { wordsOnTimeline } from './roughcut.mjs';
import { motionLibrary, motionScript, motionProjectPath, saveMotionStoryboard } from './motion-editor.mjs';
import { writeJson } from '../util/fs.mjs';

// Keep this render and its measurements available even if a later graphics step fails.
export async function renderMotionSource(p, dir) {
  if (!p.cut?.pieces.length || !p.transcript) throw new Error('Open the video, read its transcript and make the rough cut first.');
  const work = Object.values(p.assets).find(a => a.kind === 'work');
  const audio = Object.values(p.assets).find(a => a.kind === 'audio');
  if (!work || !audio) throw new Error('The working video or source sound is missing. Open the source again.');
  await mkdir(join(dir, 'edit'), { recursive: true });
  const { segments, total_frames } = snapPieces(p.cut.pieces);
  const lines = [];
  lines.push(`[0:v]split=${segments.length}${segments.map((_, i) => `[v${i}]`).join('')}`);
  segments.forEach((s, i) => lines.push(`[v${i}]trim=start_frame=${s.src_frame}:end_frame=${s.src_frame + s.frames},setpts=PTS-STARTPTS[t${i}]`));
  lines.push(`${segments.map((_, i) => `[t${i}]`).join('')}concat=n=${segments.length}:v=1:a=0[clean]`);
  const mixed = await buildAudioMix({ dir: join(dir, 'edit'), audio_path: audio.path, segments, sfx: [], duration_ms: total_frames / 30 * 1000 });
  const graph = lines.join(';\n');
  await writeFile(join(dir, 'edit/cut-graph.txt'), graph);
  const clean = join(dir, 'edit/clean.mp4'), words = join(dir, 'edit/words.json');
  await ffmpegLog(['-y', '-i', work.path, '-i', mixed.file, '-/filter_complex', 'cut-graph.txt', '-map', '[clean]', '-map', '1:a:0', '-c:v', 'libx264', '-preset', 'fast', '-crf', '17', '-c:a', 'aac', '-b:a', '160k', clean], { cwd: join(dir, 'edit') });
  const timelineWords = wordsOnTimeline(p.transcript, p.cut.pieces);
  await writeJson(words, { words: timelineWords.map(w => ({ text: w.text, start: w.start_ms / 1000, end: w.end_ms / 1000 })) });
  await writeJson(join(dir, 'edit/edl.json'), { source: work.path, pieces: p.cut.pieces, duration: { before: p.cut.before_ms / 1000, after: total_frames / 30 }, audio: { target: LOUDNESS, measured_input: mixed.measured, normalized_file: mixed.file, sfx_used: mixed.sfx_used } });
  return { clean, words, timelineWords, total_frames };
}

export async function prepareMotionVideo(root, name, kitProjectId, theme) {
  motionLibrary(root, { theme, limit: 1 }); // Validate before touching files.
  const p = await requireProject(kitProjectId);
  const dir = motionProjectPath(name, root);
  if (existsSync(join(dir, 'storyboard.json'))) throw new Error('This motion project already has a storyboard. Read or save it; use a new name for another cut.');
  const { clean, words, timelineWords, total_frames } = await renderMotionSource(p, dir);
  let noFace = false;
  try {
    await motionScript(root, 'footage.mjs', [name, clean, words, '--theme', theme], { timeout: 600000 });
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('No face found in this video.')) throw error;
    // The real detector reported no face. Its missing-track age field prevents
    // the source player's placeholder head from being treated as a detection.
    noFace = true;
    const duration = total_frames / 30;
    await writeJson(join(dir, 'faces.json'), { duration, width: 1080, height: 1920, fps: 30, detected: false, track: [[0, 0, 0, 0, 0, 999], [duration, 0, 0, 0, 0, 999]], bounds: { x: 0, y: 0, w: 0, h: 0 }, note: 'The detector found no face. Missing observations have zero area and stale age; they are not face boxes.' });
    await copyFile(words, join(dir, 'words.json'));
    const captions = JSON.parse(await readFile(join(root, 'library/themes', theme, 'captions/catalog.json'), 'utf8')).items;
    await writeJson(join(dir, 'storyboard.json'), { title: p.title, theme, captions: (captions.find(c => c.backed) ?? captions[0]).id, plan: 'plan.json', footage: { file: 'footage.mp4', duration }, zooms: [], effects: [], transitions: [], overlays: [], dandelion_no_face: true });
  }
  const storyboard = JSON.parse(await readFile(join(dir, 'storyboard.json'), 'utf8'));
  // Never show the upstream starter's placeholder words or invented default data.
  storyboard.overlays = [];
  // Dandelion already made and retained its exact cut and editorial plan.
  storyboard.plan = 'plan.json';
  await writeJson(join(dir, 'dandelion-source.json'), { project_id: p.id, cut: p.cut, shot_plan: p.shot_plan ?? null });
  const result = await saveMotionStoryboard(root, name, storyboard);
  return { ...result, transcript: timelineWords, shot_plan: p.shot_plan, ...(noFace ? { note: 'No face was detected. Use full-frame graphics or screen layouts with focus:0, and explicit screen zoom targets.' } : {}), next: 'Use the actual words and shot plan to choose and time graphics from the library. Save the storyboard, check, sketch, inspect the pictures and show them for approval. No final video is built yet.' };
}
