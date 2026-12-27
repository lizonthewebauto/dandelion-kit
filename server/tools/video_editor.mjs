import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MOTION_ACTIONS, runMotionAction } from '../../core/edit/motion-editor.mjs';
import { defineTool, ok, z } from '../lib/kit.mjs';

// Calls join the same job even when the host times out. Completed writes are not repeated.
const jobs = new Map();
export async function motionJob(key, start) {
  let job = jobs.get(key);
  if (!job) {
    job = { state: 'running', result: null, error: null, promise: null };
    job.promise = Promise.resolve().then(start).then(result => { job.state = 'done'; job.result = result; }, error => { job.state = 'failed'; job.error = error.message; });
    jobs.set(key, job);
  }
  await Promise.race([job.promise, new Promise(resolve => { const timer = setTimeout(resolve, 1000); timer.unref?.(); })]);
  if (job.state === 'failed') {
    jobs.delete(key);
    // Only the first native storyboard finding belongs in chat. Keep process logs private.
    const finding = /^Fix the storyboard first:\r?\n  - ([^\r\n]+)/.exec(job.error);
    throw new Error(finding ? 'Fix the storyboard first. ' + finding[1].slice(0, 320) : job.error);
  }
  return job.state === 'done' ? job.result : { state: 'running', job: key, next: 'Call again with the same arguments to read this job. Do not start a second build.' };
}

export const tool = defineTool({
  name: 'video_editor', title: 'Edit with motion graphics',
  description: 'The full free video editor: themes, charts, 3D, animation, app visuals, effects, transitions, faceless local narration and recorded-video editing. Start with status and guide. Read the words and story_cues before searching the library. Save builds clear spoken numbers, steps and replies. Inspect the actual layers. Save an actual storyboard. Inspect changes, repair direction.revision_needed, check the selected cut and show real sketches. Use feedback only with measured analytics for a delivered final. Only approve after their yes, passing the exact hash returned by read. Render needs that approval and runs output checks. Read and fix review notes; edits keep history and need fresh approval. Uses a separate MIT runtime installed by setup_video_editor. Long jobs return running; repeat the same call to join. No uploads or posting.',
  input: {
    action: z.enum(/** @type {[string, ...string[]]} */ (/** @type {unknown} */ (MOTION_ACTIONS))),
    project: z.string().optional(),
    kit_project_id: z.string().optional().describe('For prepare: the existing Dandelion video project with its rough cut and transcript.'),
    path: z.string().optional().describe('For source: a library, template or guide source file. For attach: a local image, B-roll, proof or sound file supplied by the person.'),
    offset: z.number().int().nonnegative().default(0).describe('For source: continue at next_offset when the previous answer has one.'),
    storyboard: z.record(z.string(), z.unknown()).optional(),
    feedback: z.object({
      platform: z.string().min(1), account: z.string().min(1), post_id: z.string().min(1), source: z.string().min(1),
      views: z.number().int().positive(), average_watch_seconds: z.number().nonnegative(), drop_seconds: z.number().nonnegative().optional(),
    }).optional().describe('For feedback only, real measured post analytics for the final hash. Stored locally.'),
    approved: z.boolean().optional(), hash: z.string().optional(),
    quality: z.enum(['draft', 'final']).default('draft'),
    theme: z.string().optional(), query: z.string().optional(), limit: z.number().int().min(1).max(100).default(40),
    times: z.array(z.number().nonnegative()).max(24).default([]),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  async run(args) {
    const answer = async data => {
      const result = ok(data, JSON.stringify(data, null, 2));
      if (data.folder && ['sketch', 'frames', 'render'].includes(args.action)) {
        const path = join(data.folder, args.action === 'sketch' ? 'out/sketch/storyboard.jpg' : args.action === 'frames' ? 'out/frames/sheet.jpg' : 'out/qa.png');
        if (existsSync(path)) {
          const sharp = (await import('sharp')).default;
          const jpeg = await sharp(await readFile(path)).resize({ width: 1440, withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
          result.images = [{ data: jpeg.toString('base64'), mimeType: 'image/jpeg' }];
        }
      }
      return result;
    };
    // Review notes can change without a new storyboard hash. Read them fresh.
    if (['status', 'library', 'guide', 'source', 'read', 'review', 'save', 'approve', 'open_review', 'feedback'].includes(args.action)) return answer(await runMotionAction(args));
    // Include the on-disk storyboard version so a revised video never joins a stale job.
    const current = ['prepare', 'attach'].includes(args.action) ? { hash: args.kit_project_id ?? args.path } : await runMotionAction({ action: 'read', project: args.project });
    const key = createHash('sha256').update(JSON.stringify({ ...args, version: current.hash })).digest('hex');
    return answer(await motionJob(key, () => runMotionAction(args)));
  },
});
