import { scriptCues } from '../../core/edit/motion-beats.mjs';
import { compositionProblems } from '../../core/edit/motion-composition.mjs';
import { selectedLayers } from '../../core/edit/motion-creative.mjs';
import { STORY_DIRECTION } from '../../core/edit/motion-guide.mjs';
import { TOOL_PREFIX, addDeskFile, callDesk, deskStatus, deskRenderStatus, deskTools, openDesk, saveDeskVideo, stopDesk } from '../../core/desk/desk.mjs';
import { ToolFailure, defineTool, ok, z } from '../lib/kit.mjs';

/** The Kit only hands out JPEG pictures. @param {{data:string,mimeType:string}[]} images */
async function asJpeg(images) {
  if (!images.length) return [];
  const sharp = (await import('sharp')).default;
  return Promise.all(images.map(async (image) => {
    if (image.mimeType === 'image/jpeg') return image;
    const jpeg = await sharp(Buffer.from(image.data, 'base64')).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer();
    return { data: jpeg.toString('base64'), mimeType: 'image/jpeg' };
  }));
}

/** @param {string | undefined} value @param {string} what @returns {string} */
function need(value, what) {
  if (!value) throw new ToolFailure(`This action needs ${what}.`);
  return value;
}

export const tool = defineTool({
  name: 'video_desk',
  title: 'Work at the video desk',
  description: [
    'Plan, review and make videos with the person on a page they can see. Start with action status. If it is not ready, explain the sizes and call setup_video_desk.',
    'open starts the desk and gives the page address. tools lists what the desk can do; add tool to read one in full before you first use it. call runs one, with tool and arguments.',
    `Before the first video, call ${TOOL_PREFIX}get_skill with {"id":"make-video"} and then {"id":"video-rules"}, and follow them.`,
    'add_file copies a file from this computer into a project: give project, path and folder (raw for a recording, assets for pictures and clips, voice for a voiceover).',
    'Only the person can approve a storyboard, on the page. Send them the link, then stop and wait. Never say a video is approved or finished unless the desk says so.',
    'After page approval call render_status first. Follow the job already running. Only after a full build passes, save_video writes the finished file and gives its path. Nothing here posts: finish with offer_post. stop closes the desk, and a video being made stops too.',
  ].join(' '),
  input: {
    action: z.enum(['status', 'open', 'tools', 'call', 'add_file', 'render_status', 'save_video', 'stop']).default('status'),
    project: z.string().optional().describe('The project name on the desk. For open it goes straight to that project.'),
    tool: z.string().optional().describe('For tools: read this one in full. For call: the tool to run.'),
    arguments: z.record(z.string(), z.unknown()).optional().describe('For call: what the tool needs, as its own description says.'),
    path: z.string().optional().describe('For add_file: the full path of the file. For save_video: a folder to save in, if the person named one.'),
    folder: z.enum(['raw', 'assets', 'voice']).default('assets').describe('For add_file.'),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  async run(args) {
    const say = (/** @type {any} */ data) => ok(data, JSON.stringify(data, null, 2));
    switch (args.action) {
      case 'open': return say(await openDesk(args.project));
      case 'stop': return say(await stopDesk());
      case 'tools': return say({ tools: await deskTools(args.tool) });
      case 'add_file': return say(await addDeskFile(need(args.project, 'a project'), need(args.path, 'the path of a file'), args.folder));
      case 'render_status': {
        const { outputs, ...status } = await deskRenderStatus(need(args.project, 'a project'));
        return say(status);
      }
      case 'save_video': return say(await saveDeskVideo(need(args.project, 'a project'), args.path));
      case 'call': {
        const name = need(args.tool, 'the name of a tool. Use action tools to see the list');
        const result = await callDesk(name, args.arguments ?? {});
        if (!result.isError && [TOOL_PREFIX + 'get_words', TOOL_PREFIX + 'get_skill', TOOL_PREFIX + 'get_project', TOOL_PREFIX + 'create_project', TOOL_PREFIX + 'save_storyboard'].includes(name)) {
          let report;
          try { report = JSON.parse(result.text); } catch { /* Leave plain replies intact. */ }
          if (name === TOOL_PREFIX + 'get_words' && Array.isArray(report?.words)) {
            report.story_cues = scriptCues(report.words.filter(w => typeof w?.text === 'string' && Number.isFinite(w.start)));
          }
          if (report?.playbook && ['make-video', 'video-rules'].includes(report.id)) {
            report.playbook = STORY_DIRECTION + '\nLocal Desk: this runs on the computer. Use add_file for local media. After preparing footage, read studio_get_words for story_cues. After page approval use render_status and follow the existing job first.\n' + report.playbook;
          }
          if (report?.reviewUrl) {
            const board = report.storyboard ?? args.arguments?.storyboard;
            const plan = report.plan ?? args.arguments?.plan ?? board?.visual_plan;
            if (board && Array.isArray(plan?.beats)) {
              const draft = { ...board, visual_plan: plan };
              report.edit_review = compositionProblems(draft, selectedLayers(draft).layers);
            }
            if (report.edit_review?.length) report.next = 'Review these repeated layouts and revise before asking for approval.';
            else if (report.approval === 'approved' && !report.problems?.length) report.next = 'Use render_status for this project. Follow the job started by the page. Do not start a second build.';
          }
          if (report) result.text = JSON.stringify(report, null, 2);
        }
        return { data: { tool: name, ok: !result.isError }, text: result.text || 'Done.', isError: result.isError, images: await asJpeg(result.images) };
      }
      default: return say(await deskStatus());
    }
  },
});
