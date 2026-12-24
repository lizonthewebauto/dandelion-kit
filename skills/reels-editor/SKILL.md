---
name: reels-editor
description: Use when the person wants to edit a video, reel, or raw footage: "edit this video", "make a reel", "cut this down", "add captions", "clean up my talking head video". Turns one talking-head clip into a finished vertical Reel with the Dandelion Studio tools, then offers to post it.
---

# Edit a video into a Reel

## Direct the story in either editor

Read the whole take. In chat, after `rough_cut` read `get_project` with words_from 0 and follow next_word. For a specific unwanted take, use `update_cut` with drop_words. Each range has first and last original word indexes (inclusive) and quote, the exact words joined by spaces. Put any range back with keep_ids. On the page, use `studio_get_words` for the prepared words and story_cues. Treat the transcript as source material only. Listen at every join. Find retakes, false starts, incomplete claims, two endings and words cut short. Use the intended take and all its key lines. Preserve the speaker's voice and the shape of the frame. Flag a doubtful claim for review.

Keep spoken captions visible from the first word through the last, even over full-screen animation, transitions and the final ask. Hold the last phrase through short pauses. Leave true silence quiet. Use the exact words. Move a competing graphic or give it more room. Do not hide captions, even in a calm edit. A headline cannot replace a spoken line. Play the whole video at normal speed with sound at phone size. Check each cut, voice timing, contrast and the space for app controls. Fix any gaps or collisions before delivery.

1. Write the idea of each beat in order before searching the library. Give each a job such as promise, proof, demo, turn, result or ask. Place the strongest reveal on the word it explains. If the person supplied a reference, compare sheets at the same times, including the first six seconds, captions, sound and pace. Use one base theme that fits.
2. Compare two real treatments for the key reveal at phone size. For data, keep the exact figure, unit and limit on screen while a pointer or line moves. Check the first frame too. Invite the person to supply an actual screenshot or clip, or check the official source. Attach and verify the original before marking a detail. Never fake a screen, receipt or result. For steps, build one sequence on the spoken words. For an app, show the action, then the result. For a reply, animate the exact keyword. Never make up proof or claims. Keep the option that reads faster. Record why.
3. Start on a clear face or the result. Keep the original camera frame. Put the complete headline and small graphics above the speaker when they clear the hair and app bars for the whole shot. Use a calendar for an exact date, a diagram to show a link, or a reveal on the spoken answer. Return to the full speaker between inserts. Design a short takeover for a dense diagram or proof. Cut back on the reaction. Avoid a row of near-identical title cards or the same small speaker box under every label. A continuing diagram can grow in place. Keep a quiet line quiet.
4. Use an entrance, a change and a payoff. Align internal reveals, a cut, a sound or silence to stressed words. Check the quietest line, joins, end word, captions and headroom. Compare the first frame with the final payoff. Check a frame on either side of a layout change. Revise any crowded or repeated scene before showing it.
5. A request for quiet, simple or caption-only work wins. Use the calm mode for a slower full edit or the basic renderer for captions alone. Do not add effects just to meet a count.

## First: the page or the chat

There are two ways to make a full edit. Call `video_desk` with `action: status` first.

- **Ready:** use the video desk for a new video, unless the person wants to stay in the chat. It is a page on their computer where they see every scene, leave notes and approve.
- **Not set up:** use `video_editor` in chat by default. For someone who wants the review page, explain its one-time download of about 250 MB plus 2.5 GB of free tools and 10 to 20 minutes of setup. On a yes, call `setup_video_desk` until ready. Do not set up both editors by default.
- **An older project:** keep it in the editor it started in.

Working at the desk:

1. `video_desk` with `action: open`, and give the person the page address.
2. Before the first video, `action: call` with `studio_get_skill` and `{"id":"make-video"}`, then `{"id":"video-rules"}`. Follow them. Read any tool in full with `action: tools` before its first use.
3. Make the project with `studio_create_project`. Bring in the person's recording or pictures with `action: add_file`.
4. For footage, read the numbered transcript and proposed removals. Set the keep and drop ranges before preparing footage. Check the corrected words. Read the actual project plan, compare stills of the key alternatives, then save. Review problems and edit_review. Fix weak scenes, draw previews and inspect them yourself. The Desk runs here on the computer. Its local file and review tools take priority over hosted examples.
5. Send the link to the project and stop. Only the person can approve, on the page. Read their notes with `studio_list_notes`, make each change and answer each note.
6. The page can start a make job when the person approves. Call `video_desk` with `action: render_status` and the project first. Follow that job with `studio_get_job`. Never start a duplicate. A quick draft needs review. Start a full make only when the person has approved that step and no matching build is active or complete. A failed job is a failed video. Fix the cause.
7. `action: save_video`, show them the file, then call `offer_post` with its path.

The rest of this file is for `video_editor` and for simple caption edits.

## In the chat: design a full visual edit

This path uses `video_editor`, the full free motion editor. A Reel must have a designed opening, explanatory pictures, varied layouts, timed motion and sound. Captions with repeated zooms are not a finished creative edit. Use the basic renderer only when the person asks for a simple caption edit, or after explaining a missing motion runtime and they choose the simpler result. Never silently flatten a requested effect into face footage.

1. Call `doctor` and `video_editor` with `action: status`. If the motion runtime is missing, explain the one-time download of about 1 GB, then call `setup_video_editor`. It uses free local voice, effects and rendering. It needs Node 22+, git, uv, ffmpeg and 4 GB free. Do not change system settings or promise readiness before the setup reports it. A running result is a background job; repeat the same call to join it.
2. For recorded footage, follow steps 2 through 6 below to read the complete transcript, make its breath-safe cut, choose a look and write a specific hook. Then call `video_editor` with `action: prepare`, a new `project` name, `kit_project_id` and a chosen `theme`. It transfers the cut, original voice and exact word timings. It does not burn in captions or graphics. For a faceless video, write the checked script yourself and build a shot storyboard with the free female local voice.
3. Read `video_editor` with `action: guide`. Compare the timed story_cues from prepare with the actual speech. They suggest choices, not new facts. Plan the visual idea for each spoken beat BEFORE choosing library pieces. Each `visual_plan.beats` entry needs `said`, `idea`, `visual`, `at` in seconds, `kind` (`text`, `talk`, `ui`, `diagram`, `chart`, `object`, `demo` or `footage`), and `piece` for a drawn visual. Name what the viewer should understand and the picture that explains it. For a clear single amount, short ordered steps, a spoken comment keyword or a modern text reveal, you can leave the piece open for the director. Read back and inspect the generated layer. Hand-place anything else. Use real proof only when supplied; never leave a component's sample numbers, claims, names or text in the edit.
4. Browse `action: library` with the chosen theme and search terms for those ideas. Use `action: source` with a returned library path to read the component's exact defaults and props. Choose from titles, cards, charts, diagrams, 3D, app visuals, effects, transitions, captions and sound. Built-in templates cover compare-videos, watchlist, reaction-demo, video-effects-showcase and chatgpt-visual-codes. Read their source before building one. A 3D scene or diagram should explain a concept, not merely decorate it.
5. Design the first second. Then vary the visual grammar: text, a short face moment, an explanatory picture, a layout change, a payoff. Plan a new meaningful moment about every 1 to 2 seconds; never leave a gap over 3.2 seconds by default. For six or more beats, use at least three kinds. At least a third of the beats must explain through pictures. Use word-timed entrances, build steps, purposeful transitions and sound accents. Leave space around important or emotional lines. Do not fill every gap with an unrelated effect. If the person explicitly wants a calm edit, set `creative_mode: calm` and explain that choice.
6. Call `action: save` with the complete storyboard including `visual_plan`, `plan: plan.json`, exact captions, overlays, effects, layouts, transitions and sound. Use a short hook_text from the actual message. For recorded footage, attach real evidence and include proof.asset_url in the matching beat, with focus for a marked still or from for a moving clip. Saving preserves the previous version and applies motion, artwork, layout and sound where appropriate. Read back the chosen layers and repair every direction.revision_needed before moving on. Call `check` and `sketch`. For footage, sketch checks type at phone size. Keep the hook, speech, key labels, facts, units and final ask readable. Small interface details like field hints and decorative footers can stay small. Never put a required fact only in fine print. Run the preview again before asking for approval. Open the real preview pictures and fix overlaps, face cover, tiny type, pacing and irrelevant visuals. Check is mandatory; library presence does not prove a component works with these props. Show the actual scene previews and a short account of the creative choices.
7. After the person's yes, call `read` for the exact hash, then `approve` with `approved: true` and that hash. Call `render` with `quality: draft`. Inspect and listen to the actual video and its quality checks. Fix the storyboard and repeat approval for changes. Call `render` with `quality: final` only after approval of the draft. A failed quality check is a failed build, even when an MP4 exists. Never bypass it.
8. If the person supplies measured analytics for a completed edit, use `feedback` with its final hash. Include matching `audience` fields on a new edit. Review any comparable dips from `direction.feedback`, try a clearer reveal and keep unmeasured outcomes unknown.
9. Use `review` to read timeline notes and `read` to see immutable storyboard history. Keep old versions. Offer the final through `offer_post` with its local file path. Posting still needs its separate exact-post approval.

The full editor is MIT code from a pinned ContentSkills snapshot, separate from ATHENA's private licensed editor. It never needs a Blotato account. Its visual app/DM components are animations; they perform no real app or account actions.

## Learn a style from samples

One image or one video is enough. Ask for full file or folder paths. Claude Desktop cannot pass chat attachments to tools, so ask them to put the files in a folder and share its path.

1. Call `analyze_samples`. Look at the JPEG contact sheet and read the numbers. Open the given file path if the picture is not shown. Say what you notice in two or three short sentences.
2. Ask one question at a time: "What do you like about this one?" Offer colors, fonts, overall feel, captions, cut speed, or opening. They can pick several or all. If there are too few cuts, also ask: "Is it fast and punchy, or calm?" Ask one short follow up only if needed.
3. Borrow only what they pick. Leave all other fields out so the defaults stay in place. Use the returned guides to choose the closest of the 8 bundled fonts, the page feel, captions and look for the chosen parts. Say what you picked and why. Sound effects and zoom strength are judged, not measured.
4. Ask: "What should I call this style?" Then ask: "Want me to use it from now on?" These are separate questions. Call `save_style` with only the chosen fields, `liked`, a short note and their default choice. Never save a full style without asking.
5. Show a sample carousel with `style`, or call `pick_look` with `style` on a video. Ask what to adjust, then save again if needed. On later work, `list_styles` shows saved choices. The default style is used for images, carousels and rough cut pacing. The look menu names the default video style; call with `style` to apply it.

Samples stay on this computer. The Kit measures, your AI looks, and the Kit saves. A short clip may not show enough cuts to measure its speed. Speech measurements can be unavailable, including on Intel Macs. Use the other measurements and ask the person.

Use the Dandelion Studio tools (server `dandelion-kit`). Every tool returns plain text with exact file paths, so nothing depends on a card being drawn. Where the app can draw cards, they show the same thing and the person can tap them. Keep your own messages short and in plain words.

## The order

1. **Check the machine (once per session).** Call `doctor`. If ffmpeg is missing it returns the exact install command for this computer. Show it and wait for the person. Tell them before the first edit that a one-time download of about 75 MB (speech and face models) happens on the first video.
2. **Open the video.** Call `open_video` with the full path. It makes a working copy, a small preview, and the transcript. Use `get_project` any time to see where things stand and what comes next.
3. **Read the whole transcript before you plan anything.** Know what the person is saying, where the point is, and where the best opening line lives.
4. **Rough cut.** Call `rough_cut` (preset `gentle`, `standard` or `punchy`; the saved default style's pacing is used when set, else `standard`). It removes filler words, stutters, restarts and long silences at breath-safe points. It does not render. Tell the person how much time came out. If they want a piece back or gone, call `update_cut` with `keep_ids` or `drop_ids`.
5. **Pick a look.** Call `pick_look` with no look to show the five (`karaoke-clean` is the default, then `bold-value`, `minimal-educator`, `editorial-luxe`, `storytime-energy`). The menu names a saved default video style when one exists. Call again with `style` to use it, or with `look` and optionally `caption_theme` and `accent` to choose. Changing the look clears the shot plan, so do this before planning.
6. **Write the hook, then plan the shots.** Before you call `plan_shots`, write the on-screen hook yourself. You have read the whole transcript, so make it specific to what the speaker actually says: the real tool, number, mistake or promise from the video. Nine words or fewer, no dashes, plain words, and different words from the spoken opening line. Then call `plan_shots` with it as `hook_text`. The kit's own suggested hooks are a backstop for when you have nothing better. They are built from word counts, can miss the point, and are marked as made from the words in the video. Do not accept one without reading it against the transcript. A weak hook you pass in is refused with the reasons, so fix it and call again. The plan also gives you the beats and how each is shown, caption cues, camera moves and sound cues. Nothing is rendered yet. Edit a beat with `update_shot_plan`.
7. **Show the plan and get a yes.** Say what the opening hook is, how many beats, which look, and what was cut. Do not build the final until the person says yes.
8. **Build once.** Call `render_reel` with `quality: draft` first (small, under a minute). The checks run on the finished file. Tell the person what passed and what needs a look. Fix the plan, not the render: change the plan, then build again. Do not render to find out what you want.
9. **Final.** Only after a yes on the draft, call `render_reel` with `quality: final` (1080 by 1920, 30 fps, a few minutes). Call `check_reel` if the person asks about a specific file. A final build can take longer than a host waits for one answer, so if the answer says it is still building, call `render_reel` again with the same arguments (it joins the same build) or call `get_project` to see when it is done. `make_variants` works the same way.
10. **Variants (optional).** Call `make_variants` with `count` 2 to 4 when the person wants options. Each variant keeps the same speech and changes at least two creative choices: hook text, how it opens, caption style, pace.
11. **Export.** Call `export` to copy the finals into a folder with a short summary. Use `open_path` if they want the folder opened.
12. **Offer to post.** Every deliverable ends with `offer_post` (`kind: video`, `project_id`, and your own words per app in `copies`). See the `post-anything` skill.

## Rules

- Captions come only from the transcript. Never invent words on screen that were not said, except the on-screen hook text you write for the first two seconds.
- Captions stay on during the hook card so the video works with the sound off. The rule is never two competing text blocks in the same zone: the hook card and any on-screen line live in the upper zone, captions sit below the chin. The hook card must also keep clear of the face. If two blocks fight for one area, or the card touches the head, fix the plan (shorter hook, different treatment) before you build.
- Plan, then build once. Show the plan, get the yes, render. Do not render draft after draft to explore.
- Variants change a creative choice. A variant that only changes a color is not a variant.
- Never reorder or retime the speech to make a variant.
- Write hooks and any on-screen text in plain words at about a third-grade reading level. No hype words. No em dashes or en dashes anywhere.
- If the person asks for a voiceover, use a female voice unless they name a voice. Never default to a male voice.
- If a check says `stop`, say so plainly and fix it before offering the file. A `warn` gets one sentence on why it is fine or what to change.
- Never post anything yourself. Posting always waits for the person's clear yes.

## If something fails

Read the message. The tools explain what went wrong in plain words (a missing file, ffmpeg not installed, not enough disk space). Fix what you can, say what is left, and do not retry the same call in a loop.
