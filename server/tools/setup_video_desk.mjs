import { deskStatus, setupDesk } from '../../core/desk/desk.mjs';
import { defineTool, ok } from '../lib/kit.mjs';

/** The one setup this process runs. Calls join it, even when the host gives up waiting.
 * @type {{stage:string, work:Promise<{data?:any, error?:Error}>} | null} */
let job = null;

export const tool = defineTool({
  name: 'setup_video_desk',
  title: 'Set up the video desk',
  description:
    'Install the video desk: a page on this computer where the person sees every scene, leaves notes, approves, and gets the finished video, while you do the work through video_desk. Before the first call, tell the person the sizes and get a yes: about 250 MB to download, then about 2.5 GB of free video tools, 5 GB free space, 10 to 20 minutes, once. Needs Node 22 or newer, ffmpeg and uv. No account, no paid voice, nothing uploaded. Also updates an older desk and keeps every project. A running answer means it is still working: call again to read the same setup.',
  input: {},
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  async run(_args, ctx) {
    if (!job) {
      const mine = { stage: 'Starting', work: /** @type {Promise<{data?:any, error?:Error}>} */ (Promise.resolve({})) };
      mine.work = setupDesk((text) => { mine.stage = text; }).then((data) => ({ data }), (error) => ({ error }));
      job = mine;
    }
    const current = job;
    const pause = /** @type {Promise<null>} */ (new Promise((done) => { setTimeout(() => done(null), 20_000).unref?.(); }));
    const ended = await Promise.race([current.work, pause]);
    if (!ended) {
      ctx.progress(0.5, current.stage);
      return ok({ state: 'running', stage: current.stage }, `Still setting up: ${current.stage}. Tell the person what is happening, then call setup_video_desk again to check.`);
    }
    job = null;
    if (ended.error) throw ended.error;
    const data = ended.data ?? (await deskStatus());
    return ok(data, JSON.stringify(data, null, 2));
  },
});
