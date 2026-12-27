# Full free video editing

Owner request, December 15, 2026: Dandelion's default edits were too plain, with too little creative visual activity. The free lead magnet must use its editing capabilities in the actual workflow.

The basic ffmpeg editor keeps its cut, transcript, source voice, styles and caption path. The default creative workflow now transfers that clean cut and timed words to a separate MIT ContentSkills runtime pinned to `e3e234cd48cd545a96ed61061bcf9731d7d590b7`. Nothing from the private licensed ATHENA editor is shipped or imported.

## Runtime and tools

`setup_video_editor` installs a sparse, pinned public source checkout, local voice, effects and a render browser. Source, dependencies and media projects have separate homes. `DANDELION_MOTION_ROOT` selects the runtime; `DANDELION_MOTION_PROJECTS` selects the media folder. Default homes are under the person's Dandelion folder. ATHENA engineering QA uses the verified external content volume. The default install omits upstream agent instructions, posting playbooks and author/gallery footage. It requires Node 22, git, uv, ffmpeg and 4 GB free. The basic editor keeps its existing Node support.

`video_editor` exposes status, live library discovery, reference/component source reading, native-cut transfer, storyboard saving/history, validation, real sketch previews, exact-version approval, render, output checks, timestamp frames, review notes and optional local narration. Long jobs are joined by content hash. Storyboard edits invalidate approval even after an earlier final. No upload, posting or paid narration route is exposed by these tools.

Library coverage matches the earlier public snapshot used for ATHENA's upgrade: 17 themes and six UI visual kits, including shared and inherited components. The library supplies text, cards, charts, 3D, animation, captions, fonts, synthesized sound, lighting, picture effects, segmentation, signature moments and transitions. The five template source families are included. Catalog counts overlap across themes. A catalog entry is not proof of a valid prop combination or a successful render on a given computer.

## Creative defaults and enforcement

On a fresh install, start a full edit in chat unless the person wants the review page. The existing desk stays available. Do not move older projects between editors.

After the rough cut, read the original take with `get_project` and `words_from: 0`. Follow `next_word` until it is null. To remove a second take, pass `update_cut` an array in `drop_words`. Each entry needs the first and last source word indexes and the exact quote, for example `{"first":7,"last":9,"quote":"let me restart"}`. Indexes start at zero and include both ends. Check the joins. Restore any removal with its returned ID in `keep_ids`. The source file stays untouched.

Use the timed story cues to compare two treatments for the main idea. For recorded footage, give the editor the spoken words and what each beat means. Leave the layer open for a native choice. With enough space above the speaker, it can show a named date or day count, a number with its unit, progress, two ideas that overlap, a list of steps, a short answer or a reply bubble. Check the claim on the first visible frame. If a value or limit is unclear, check the source before adding the graphic.

Keep captions visible from the first spoken word through the last, including on graphics and during brief pauses. The editor checks the timed layout for missing words, overlap, small type and placement on a phone. Keep the hook, key facts, units and final ask readable. A small field hint or decorative grid footer can stay small when the main text is clear. Watch the finished file too. Play through each change and check the words and numbers against the voice.

For a spoken edit, keep a local word timing model installed. The chat editor uses a local Whisper CLI model or a cached Kit base or tiny model. It listens to the finished file in a separate step. Video Desk uses its own local listener. Finish active work, close the desk and run `setup_video_desk` after updating the Kit. The update checks the original Desk file before changing the speech check. It leaves your projects alone.

A difference can mean the listener missed a word. Listen there and check the source recording. Do not change a correct amount to match a guess. The check accepts forms such as "42%" and "forty two percent" within the same short time span. A missing unit, wrong value or missing word needs review. Read notes again with `video_editor` and action `review`, even if the storyboard stayed the same.

Check the actual layers. The repeated-layout check looks at speaker placement and title runs. A drawn mark alone cannot serve as an app demo. Use a real screenshot or recording for a product claim. Keep its source and point to the part that proves the claim.

The editor skill routes full edits through the motion path. Captions and zooms remain an explicit simple-edit option. Its executable creative gate requires a semantic visual plan, a first-second opening, meaningful moments at most 3.2 seconds apart, at least three visual kinds for six beats, and at least one-third explanatory picture beats. It checks before approval and render. The upstream plan check verifies that planned pieces exist and appear in the storyboard, plus placement and readability. Render runs output QA and propagates any failure. The person can explicitly choose a calm edit.

The agent still owns creative judgment: read the complete words, plan the visual meaning, choose relevant pieces, replace all sample data, inspect previews, listen to the output, and revise. These gates reject weak structure; they cannot prove taste, humor or engagement with an audience. There is no guaranteed performance claim.

### Direction and review in 1.4

The save path builds the actual storyboard before sketch and approval. A short source phrase can generate a local heading. Projects rotate through three visual treatments and corresponding modern shader reveals. The director places short sound accents and speaker punch-ins where the plan supports them. Existing custom layouts and explicit sound settings take priority. To keep custom opening artwork, set `hook_text:false`. The automatic heading font covers short Latin phrases. Use a manually designed title for other scripts.

On a recorded beat, `proof.asset_url` must identify an image or video attached to that project. A measured still focus box uses fractional image coordinates `cx,cy,w,h`. It draws a mark and can reveal a cropped detail. `proof.from` selects a clip segment. The moving insert plays up to three seconds at 12 frames a second in its own window. The original recording carries the audio. These tools cannot verify a factual claim or the right to use supplied media.

Check, approval and render now use the selected usable candidates and the pinned timeline, including available voice timings. The plan must describe the actual spoken phrases and pictured moments. A weak span triggers a revision request that identifies its location. Repair the underlying shot, save and preview again. Do not pad a gap with extra language or unrelated decorations. After the upstream checks, Dandelion inspects the first decoded picture, samples movement at 4 fps and tests the size of text labels reported by the renderer. An ornamental running timecode on modern D3 charts is excluded. Text embedded in screenshots, artwork, paths or video still needs a visual review. The master and report remain local if delivery is held.

`video_editor feedback` accepts a project, final hash and real, user-supplied per-post measurements. The local records use a hash of account, platform and post identifiers. A repeated post updates the existing observation. Set `audience:{platform,account}` on the next storyboard. The director compares up to 12 distinct previous edits with at least 100 views each and duration within 20 percent of the current cut. A reported drop in the same tenth of at least half the sample and at least two edits triggers a review and can change the framing or reveal. These are editing heuristics. They cannot establish causality. No analytics are guessed, fetched, uploaded or used across accounts.

## Older computers and browser access

The Intel Mac CPU path uses a separate Transformers 3.8.1 / ONNX Runtime 1.21.0 installation for speech and face inference. Its actual Mach-O minimum is macOS 13.3, checked before loading it. Windows keeps the current CPU runtime. The full motion setup needs Node 22 and uses a separate Python ONNX 1.23.2 pin for Intel local narration. Browser graphics use software rendering. Optional GPU shader support remains device-specific. Intel macOS 10.15 through 12 support needs a separate backend and is not claimed by this release.

ChatGPT web does not start this local stdio Kit directly. Supported connections use a hosted MCP endpoint or Secure MCP Tunnel, subject to OpenAI account/workspace support. A tunnel still runs on the user's computer. Dandelion's existing hosted posting MCP is not a hosted version of this renderer. A true cloud editor needs its own customer upload/storage boundary, job queue, isolated workers, retention and rendering budget. No such hosting or spend is added here. Never use Viroll's private app resources or the personal ATHENA renderer for that service.

Official connection reference, checked December 15, 2026: https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt .

## Shipping and checks

The plugin source ships through this repository. Desktop bundles must also be rebuilt and released for each supported platform, and existing hosts need their normal update and restart. A Git push alone does not update a running MCP server or an old desktop bundle. The install doc is unchanged by this addition. Verification receipts must distinguish unit/type checks, actual runtime readiness, real renders, visual/audio review, plugin source and each installer platform.

Public source: https://github.com/blotato/contentskills/tree/e3e234cd48cd545a96ed61061bcf9731d7d590b7 . The runtime retains the upstream MIT license and third-party notices; fonts, models and source media keep their individual licenses.
