# ContentSkills editing comparison

Checked December 15, 2026 against [Blotato ContentSkills source](https://github.com/blotato/contentskills/tree/e3e234cd48cd545a96ed61061bcf9731d7d590b7), its README, LICENSE, third-party notices and the Dandelion implementation. This document describes the integrated upgrade; release receipts must confirm which source and installers actually shipped.

## Two editing paths

The basic local editor keeps its existing transcript, breath-safe cut, source voice, captions, camera moves and sound mix. It now has distinct `stat-card` and `numbered-build` graphics. These cards use the existing JavaScript and ASS/FFmpeg path, with no extra motion runtime.

The full creative edit uses a separate, pinned MIT ContentSkills runtime. `setup_video_editor` installs it; `video_editor` exposes its library, source guides, cut transfer, storyboard history, checks, scene previews, approval, render, frames and review notes. The editor skill uses this richer path for full edits. A simple caption-and-zoom edit remains an explicit choice.

| Ability | ContentSkills reference | Free Dandelion upgrade |
| --- | --- | --- |
| Recorded speech and cuts | Local footage and transcription workflow | Keeps Dandelion's cut and exact timed words, then transfers the clean source to motion editing |
| Caption timing and camera | Animated words and camera/effect controls | Existing basic caption themes and camera moves; motion library adds richer compositions |
| Numbers and steps | Text pieces, lists and plotted charts | Basic stat and step cards; motion path adds chart and list components using reviewed data |
| Themes and app visuals | 17 themes and six UI kits | Catalog discovery includes shared and inherited pieces; read each component's source for supported props |
| Rich scenes | Charts, 3D, animation, lighting, picture effects and transitions | Available through the separate runtime; representative chart/title/3D scenes have render evidence, not every library combination |
| Voice and faceless video | Free downloaded Kokoro voice and script-to-video workflow | Local narration path with a female default; recorded voice remains available; paid voice providers are rejected |
| Sound | Local speech, effects and audio checks | Basic loudness mix retained; recorded-source transfer must preserve normalized audio and proof; final output runs QA |
| Person masking | Segmentation and picture effects | Motion library supplies these components; basic face-based caption placement remains separate; per-device/per-effect acceptance is required |
| B-roll and screen scenes | Local asset composition and scene workflows | Components can use reviewed local media; automatic stock search/download or universal B-roll insertion is not promised |
| Review and revisions | Local dashboard, previews and scene notes | Tool-based exact-version approval, history and fresh review reads; browser review must preserve those checks |
| Social posting and DM automation | Blotato publishing and DM workflows | Excluded from the added runtime; Dandelion keeps its existing posting companion and explicit post approval |

Library counts overlap across themes. A listed piece is not proof that all prop combinations work or that it renders on every computer. The agent must replace sample words and numbers, read the source, inspect rendered scenes and listen to the final sound.

## What the checks establish

The creative gate checks for a meaningful visual plan, an opening in the first second, regular visual changes and enough explanatory picture beats. It runs before approval and render. Saving a changed storyboard invalidates its prior approval, including after an earlier finished edit. A calm edit can be explicitly selected, but still needs a useful plan.

Native graphic tests and an actual 1080x1920 fixture establish that stat and step cards reach real decoded frames. The retained motion canary establishes a nine-second 1080x1920, 30 fps chart/title/3D scene with generated narration. That canary alone does not establish recorded-source audio transfer, every effect, every computer, fresh installation, installer delivery or customer acceptance.

Full acceptance also needs a recorded-source transfer and render, measured output audio, fresh review notes, browser restrictions, a passing integrated regression run and the actual published installers. Receipts should name the exact commit, commands, exit codes, output dimensions and any QA warnings. A source push does not update an already running MCP server.

## Limits and setup

The full runtime requires Node 22, git, uv, a suitable FFmpeg build, separate downloaded tools/models and at least 4 GB free before setup. These are separate from the basic editor's Node 20.9 requirement. Intel Mac inference uses its compatibility runtime and requires macOS 13.3 or newer. Older Intel macOS versions are not claimed. Graphics can use software rendering; GPU shader support remains device-specific. See [CLIENTS.md](../CLIENTS.md) for client and platform limits.

The editor runs on the person's computer. ChatGPT web cannot start this local stdio server itself. A supported hosted connection or tunnel still needs a running local machine unless a separate hosted renderer is built. Dandelion's posting server is not a cloud video editor. This change adds no hosted render workers, customer upload service or cloud spending.

Cards and charts do not verify spoken claims or data. Use real source facts and review the output. Basic step cards show one timed step label, not a running multi-item list. Basic stat cards are text cards, not plotted charts. No audience-engagement or performance result is guaranteed.

## License and ownership

ContentSkills code is MIT, copyright 2026 Blotato. The separately installed runtime retains its LICENSE and THIRD_PARTY_NOTICES. Its fonts, models, libraries and adapted shaders keep their own terms. The source author's footage, likeness and voice are not stock assets. Dandelion setup leaves author demo/gallery media and upstream agent/posting playbooks out of the sparse install.

The basic cards are Dandelion's own implementation. The full path installs the public MIT runtime and its required resources separately; it does not ship or call the private licensed ATHENA Reels Editing Engine, Viroll resources or ATHENA credentials. This is an editing integration, not a claim of complete ContentSkills parity.
