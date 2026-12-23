import { applyChoices } from '../../core/edit/roughcut.mjs';
import { ProjectError, requireProject, updateProject } from '../store/project.mjs';
import { cutData } from '../lib/data.mjs';
import { defineTool, fail, ok, z } from '../lib/kit.mjs';

export const tool = defineTool({
  name: 'update_cut',
  title: 'Change the rough cut',
  description:
    'Used by the rough cut card. Keep some of the removed pieces (keep_ids) or take them out again (drop_ids), then rebuild the cut. Ids come from rough_cut, for example r3.',
  input: {
    project_id: z.string(),
    drop_words: z.array(z.object({
      first: z.number().int().nonnegative(),
      last: z.number().int().nonnegative(),
      quote: z.string().trim().min(1).max(2000),
    })).max(20).default([]).describe('For an extra take, give the first and last original word indexes (inclusive) and their exact words joined with spaces. Read get_project with words_from first.'),
    keep_ids: z.array(z.string()).default([]).describe('Pieces to put back in the reel.'),
    drop_ids: z.array(z.string()).default([]).describe('Pieces to take out.'),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  async run(args) {
    const current = await requireProject(args.project_id);
    if (!current.cut || !current.transcript) return fail('There is no rough cut yet. Run rough_cut first.');
    const known = new Set(current.cut.removed.map((r) => r.id));
    const unknown = [...args.keep_ids, ...args.drop_ids].filter((id) => !known.has(id));
    if (unknown.length) return fail(`This cut has no piece called ${unknown.join(', ')}.`);
    const { project } = await updateProject(args.project_id, (p) => {
      const cut = /** @type {NonNullable<typeof p.cut>} */ (p.cut);
      if (!p.transcript || !cut) throw new ProjectError('Run rough_cut first.');
      const words = p.transcript.words;
      for (const { first, last, quote } of args.drop_words ?? []) {
        const text = words.slice(first, last + 1).map(w => w.text).join(' ');
        if (first > last || !words[last] || text !== quote) {
          throw new ProjectError('That word range does not match the source. Read get_project with words_from and check both ends.');
        }
        const id = 'words-' + first + '-' + last;
        const prior = cut.removed.find(r => r.id === id);
        if (prior) prior.keep = false;
        else cut.removed.push({ id, kind: 'manual', text, keep: false, src_start_ms: words[first].start_ms, src_end_ms: words[last].end_ms });
      }
      p.cut = applyChoices(p.transcript, cut, { keep_ids: args.keep_ids, drop_ids: args.drop_ids });
      if (!p.cut.pieces.length) throw new ProjectError('Keep at least one spoken line.');
      for (const r of p.cut.removed) {
        if (r.kind === 'manual' && !r.keep && p.cut.pieces.some(part => part.src_start_ms < r.src_end_ms && part.src_end_ms > r.src_start_ms)) {
          throw new ProjectError('That edit would cut a word short or leave a tiny fragment. Check the words on each side.');
        }
      }
      p.cut_applied = true;
      delete p.shot_plan;
    });
    return ok(cutData(project));
  },
});
