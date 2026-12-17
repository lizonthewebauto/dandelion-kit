# Third party notices

Dandelion Studio is MIT licensed (see LICENSE). It uses the components below. Each one keeps its own license.

## Bundled in this repository

| Component        | License     | Where                                                      |
| ---------------- | ----------- | ---------------------------------------------------------- |
| Anton            | SIL OFL 1.1 | assets/fonts, assets/font-licenses/Anton-OFL.txt           |
| Archivo Black    | SIL OFL 1.1 | assets/fonts, assets/font-licenses/ArchivoBlack-OFL.txt    |
| Fraunces         | SIL OFL 1.1 | assets/fonts, assets/font-licenses/Fraunces-OFL.txt        |
| IBM Plex Mono    | SIL OFL 1.1 | assets/fonts, assets/font-licenses/IBMPlexMono-OFL.txt     |
| Inter            | SIL OFL 1.1 | assets/fonts, assets/font-licenses/Inter-OFL.txt           |
| Instrument Serif | SIL OFL 1.1 | assets/fonts, assets/font-licenses/InstrumentSerif-OFL.txt |
| Montserrat       | SIL OFL 1.1 | assets/fonts, assets/font-licenses/Montserrat-OFL.txt      |
| Space Mono       | SIL OFL 1.1 | assets/fonts, assets/font-licenses/SpaceMono-OFL.txt       |

The fonts are unmodified upstream releases as published on Google Fonts (the `google/fonts` repository, `ofl/` folder). They are used as separate font files, are not modified and are not sold on their own. Each license text is the standard SIL OFL 1.1 with that font's own copyright line.

## Installed from npm when you first run the kit

| Package                                     | License                                                                                                     |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| @modelcontextprotocol/sdk                   | MIT                                                                                                         |
| @modelcontextprotocol/ext-apps              | MIT                                                                                                         |
| zod                                         | MIT                                                                                                         |
| @huggingface/transformers (transformers.js) | Apache-2.0                                                                                                  |
| onnxruntime-node                            | MIT                                                                                                         |
| satori                                      | MPL-2.0                                                                                                     |
| sharp                                       | Apache-2.0 (the libvips library it loads is LGPL-3.0 or later; it is linked dynamically and is not changed) |
| open                                        | MIT                                                                                                         |

Development only: typescript (Apache-2.0), prettier (MIT), @types/node (MIT).

## Downloaded on first use (not stored in this repository)

| Item                                                                | License              | Notes                                                                                                 |
| ------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------- |
| Whisper speech model, ONNX conversion `onnx-community/whisper-base` | MIT (OpenAI Whisper) | About 75 MB, fetched once into `~/.dandelion-kit/models`. Check the model card for the current terms. |
| YuNet face detection model (`face_detection_yunet_2023mar.onnx`)    | MIT (OpenCV Zoo)     | About 230 KB, fetched once into `~/.dandelion-kit/models`.                                            |

## Not shipped

ffmpeg is detected on your computer, or the kit shows the install command for your system. It is never included in this repository or in a release, so its license (LGPL or GPL depending on the build you install) applies to your own copy only.
# Optional motion editor and Intel Mac CPU runtime

The optional motion editor installs ContentSkills (Blotato) under its own MIT license at commit `e3e234cd48cd545a96ed61061bcf9731d7d590b7`. Its LICENSE and THIRD_PARTY_NOTICES stay with the installed source. Its fonts, models, art and dependencies retain their own licenses. Dandelion does not redistribute the private ATHENA Reels Editing Engine.

The video desk is a separate download published with Dandelion Studio releases. It is a changed copy of ContentSkills (Blotato, MIT) at commit `003a60a6f9135980ea519210d33c5bf113b76329`, with Dandelion's name, look and preview clips. Its LICENSE, NOTICE and THIRD_PARTY_NOTICES are inside the download.

Intel Mac speech uses a separate npm alias of `@huggingface/transformers` 3.8.1 (Apache-2.0), which includes ONNX Runtime Node 1.21.0 (MIT), the CPU release with Intel Mac binaries. Other platforms retain the current runtime. Optional Intel Mac local narration constrains Python ONNX Runtime to 1.23.2. These compatibility choices do not change customer voice or saved style preferences.
