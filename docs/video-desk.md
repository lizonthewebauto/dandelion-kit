# The video desk

The video desk is a page on the person's own computer. They see every scene of a planned video, play it, leave notes, approve it and watch the finished result. Their AI does the work in the chat, through `video_desk`.

It comes from the same open-source project as the motion editor (MIT, see THIRD_PARTY_NOTICES.md), with Dandelion's name and look and our own preview clips. Nothing from any private editor is in it.

## Which editor to use

| The person wants | Use |
| --- | --- |
| To see scenes on a page, leave notes there and press approve | `video_desk` |
| A full edit without leaving the chat | `video_editor` |
| Simple captions on a clip | the basic editor (`render_reel`) |

The desk and `video_editor` keep separate projects. A project started in one does not move to the other.

## Set it up

`setup_video_desk` downloads one file of about 250 MB, checks it against the exact fingerprint saved in `core/desk/release.json`, unpacks it, then installs free video tools of about 2.5 GB. It needs 5 GB free, Node 22 or newer, ffmpeg and uv. It takes 10 to 20 minutes once. Setup ends by drawing a real test page, so a browser that cannot draw is found then and not halfway through a video.

Tell the person the sizes first. A running answer means the same setup is still going.

Updating uses the same tool. It swaps the program and keeps the projects and the big tools.

## Where things are

Everything is in `video-desk` inside the Kit's folder (`~/.dandelion-kit`). `DANDELION_DESK_ROOT` picks another place.

| Folder | What |
| --- | --- |
| `app` | The program. An update replaces it. |
| `data` | The person's projects, pictures and finished videos. Never touched by an update. |
| `desk.log`, `setup.log` | Notes from the last start and the last setup. |

The approval page can start a video. Check `render_status` with the project name and follow its job ID before making a new one. Only a full video from the current revision with passing checks is ready to save. A draft stays on the review page.

`save_video` copies a finished video to `finished-videos` in the Kit's folder, or to a folder the person names. It never writes over an older file.

## Who can do what

The desk listens on this computer only. It has two keys: one for the person's page and one for their AI. The AI's key cannot approve a storyboard, and the desk refuses to make a video that is not approved. The Kit only ever uses the AI's key.

It has no account, no paid voice and no posting. The voice is free, runs on the computer and is female by default. Finished videos go to `offer_post` like everything else.

## Known limits

- **Windows with Smart App Control on:** setup uses a Python build that Windows accepts. This was checked on a Windows 11 computer with Smart App Control on, from setup through a finished video. If Windows still blocks a tool, setup stops and says so. Leave Smart App Control on. The basic editor still works there.
- **Windows:** a full video was made on a fast Windows 11 laptop with the same video tools. It took about 10 minutes for a 32 second video. Through the Kit on a small Windows computer with four cores, setup, the tools and closing the desk in the middle of a video are checked. Expect a video to take an hour or more on a computer that small.
- **Macs:** keep the Kit's folder on the built-in drive. The browser that draws the videos does not work from a plug-in drive on new macOS versions. Setup checks for this.
- **Intel Macs:** setup has been checked on an Intel Mac. Making a video there has not been checked to the end. Expect it to be slow on an older one.
- **Linux:** not checked yet.
- **Small computers:** with fewer than eight cores the desk draws with half of them, and video work runs at low priority, so the computer stays usable. A video takes longer there. One video may run for up to 4 hours before the desk stops it.
- The desk keeps running after the chat ends, so the page stays open. `video_desk` with action `stop` closes it and stops any video being made.
