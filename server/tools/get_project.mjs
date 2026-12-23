import { requireProject } from '../store/project.mjs';
import { projectCardData, ensurePoster } from '../lib/data.mjs';
import { transcribeJob } from '../lib/jobs.mjs';
import { activeRender } from '../lib/render-jobs.mjs';
import { defineTool, ok, z } from '../lib/kit.mjs';

export const tool = defineTool({
  name: 'get_project',
  title: 'Project status',
  description:
    'Show the reel editor card for a project (each step with its button). Use it when the person asks to open, see or pick up a video project. Where a reel project stands: length, whether the words are ready, the rough cut, the look, the shot plan, and the draft and final renders. Also tells you the next step, and says so when a reel or its variants are still being built.',
  input: {
    words_from: z.number().int().nonnegative().optional().describe('Read up to 200 words from the original transcript. Start at 0. Use next_word to continue.'),
    project_id: z.string().describe('The id from open_video, for example p_3fa91c07.') },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  async run(args) {
    const project = await requireProject(args.project_id);
    if (project.type === 'video') await ensurePoster(project.id);
    const fresh = await requireProject(project.id);
    const job = transcribeJob(project.id);
    const data = projectCardData(fresh, {
      transcript_error: job?.error,
      transcribing: fresh.transcript_ready || !job || job.done ? undefined : job.progress,
    });
    if (args.words_from !== undefined && fresh.transcript) {
      const from = args.words_from;
      const all = fresh.transcript.words;
      const words = all.slice(from, from + 200).map(({ text, start_ms, end_ms }, i) => ({ index: from + i, text, start_ms, end_ms }));
      Object.assign(data, { source_words: words, next_word: from + words.length < all.length ? from + words.length : null });
    }
    const building = activeRender(project.id);
    return ok(building ? { ...data, rendering: { quality: building.quality, progress: building.progress, tool: building.tool } } : data);
  },
});
