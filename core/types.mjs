// Shared shapes for Dandelion Studio. Every other module builds against these definitions.
// Changing a field here needs a note in CHANGELOG.md.
// Units: time in whole milliseconds (suffix _ms), sizes in pixels, ratios as plain numbers, ids as strings.

// ---------------------------------------------------------------------------
// Closed lists (frozen so every module imports the same values)
// ---------------------------------------------------------------------------

/** Every tool the kit server registers. server/index.mjs registers exactly these; widgets may call only these. */
export const TOOL_NAMES = Object.freeze([
  'video_editor',
  'setup_video_editor',
  'video_desk',
  'setup_video_desk',
  'analyze_samples',
  'save_style',
  'list_styles',
  'doctor',
  'usage_reporting',
  'open_video',
  'get_project',
  'list_projects',
  'rough_cut',
  'update_cut',
  'pick_look',
  'plan_shots',
  'update_shot_plan',
  'render_reel',
  'check_reel',
  'make_variants',
  'make_carousel',
  'update_slides',
  'make_image',
  'export',
  'offer_post',
  'set_channel_copy',
  'connect_dandelion',
  'dandelion_status',
  'send_to_dandelion',
  'approve_post',
  'skip_post',
  'read_asset',
  'open_path',
]);

/** Tools only widgets call. They carry _meta.ui.visibility: ["app"]. */
export const APP_ONLY_TOOLS = Object.freeze([
  'update_cut',
  'update_shot_plan',
  'update_slides',
  'set_channel_copy',
  'read_asset',
]);

/** The eight cards, served as ui://dandelion-kit/v<kit version>/<id>.html. */
export const WIDGET_IDS = Object.freeze([
  'kit-project',
  'kit-cut-review',
  'kit-look-picker',
  'kit-shot-plan',
  'kit-preview',
  'kit-carousel',
  'kit-export',
  'kit-post',
]);

/** Social apps the kit writes for. The ids match Dandelion's platform ids. */
export const CHANNEL_IDS = Object.freeze([
  'instagram',
  'tiktok',
  'youtube',
  'linkedin',
  'x',
  'threads',
  'facebook',
  'pinterest',
]);

/** The five looks a reel can have. The first one is the default. */
export const LOOK_IDS = Object.freeze([
  'karaoke-clean',
  'bold-value',
  'minimal-educator',
  'editorial-luxe',
  'storytime-energy',
]);

/** The eight caption themes. The first one is the default. */
export const CAPTION_THEMES = Object.freeze([
  'karaoke-highlight',
  'karaoke-pill',
  'one-word-pop',
  'bold-stroke',
  'clean-minimal',
  'editorial-serif',
  'box-caption',
  'mono-terminal',
]);

/** What a beat is about, decided from its sentence. */
export const BEAT_KINDS = Object.freeze([
  'number-stat',
  'list-step',
  'contrast',
  'instruction',
  'question',
  'story',
  'emotional',
  'cta',
  'claim',
  'default',
]);

/** Treatments the ffmpeg render path can draw in v1. */
export const TREATMENTS = Object.freeze([
  'face',
  'punch-in',
  'hold-wide',
  'text-emphasis',
  'hook-card',
  'cta-end',
]);

/** The twelve carousel and image layouts. */
export const LAYOUT_IDS = Object.freeze([
  'cover',
  'list',
  'steps',
  'stat',
  'comparison',
  'quote',
  'checklist',
  'myth-fact',
  'before-after',
  'cta',
  'photo-hero',
  'framework',
]);

/** Image sizes the carousel renderer supports. The first one is the default. */
export const IMAGE_SIZES = Object.freeze({
  portrait: { id: 'portrait', width: 1080, height: 1350 },
  square: { id: 'square', width: 1080, height: 1080 },
  story: { id: 'story', width: 1080, height: 1920 },
});

/** The sound effects the first-party synth makes (one WAV each in ~/.dandelion-kit/sfx). */
export const SFX_NAMES = Object.freeze([
  'tap',
  'submit',
  'pop',
  'whoosh',
  'ding',
  'riser',
  'bass-hit',
  'snap',
  'page',
  'complete',
]);

/** Speech engines, in the order the kit prefers them when more than one is available. */
export const TRANSCRIBE_ENGINES = Object.freeze(['whisper-cli', 'transformers', 'ffmpeg']);

/** Kinds of social content the post offer accepts. */
export const POST_KINDS = Object.freeze(['text', 'image', 'carousel', 'video', 'thread']);

/** Result of one check on a finished reel. */
export const CHECK_STATUSES = Object.freeze(['pass', 'warn', 'stop']);

/** Kinds of file a project can register for read_asset. */
export const ASSET_KINDS = Object.freeze([
  'source',
  'work',
  'proxy',
  'audio',
  'frame',
  'thumb',
  'caption',
  'output',
  'slide',
  'sample',
]);

// ---------------------------------------------------------------------------
// Assets and projects
// ---------------------------------------------------------------------------

/**
 * A file registered in a project. read_asset only serves files registered here.
 * @typedef {object} Asset
 * @property {string} id            Short stable id, for example "a_3f9c".
 * @property {string} path          Absolute path on disk.
 * @property {string} mime          For example "video/mp4" or "image/jpeg".
 * @property {number} bytes
 * @property {typeof ASSET_KINDS[number]} kind
 * @property {string} [label]       Human label shown in cards.
 */

/**
 * Facts about a media file, from ffprobe.
 * @typedef {object} MediaInfo
 * @property {number} duration_ms
 * @property {number} fps           Average frames per second.
 * @property {number} width
 * @property {number} height
 * @property {boolean} has_audio
 * @property {number} [audio_rate]  Sample rate in Hz.
 * @property {string} [video_codec]
 */

/**
 * One kit project (a video edit or a carousel). Stored at ~/.dandelion-kit/projects/<id>/project.json.
 * @typedef {object} Project
 * @property {string} id
 * @property {'video'|'carousel'} type
 * @property {string} title
 * @property {number} created_at      Unix ms.
 * @property {number} updated_at      Unix ms.
 * @property {string} [source_path]   Original video path the person gave.
 * @property {string} [source_hash]   Content hash used to skip repeated ingest work.
 * @property {MediaInfo} [media]      Facts about the work copy.
 * @property {Record<string, Asset>} assets  Registry keyed by asset id.
 * @property {boolean} transcript_ready
 * @property {Transcript} [transcript]
 * @property {CutPlan} [cut]
 * @property {boolean} cut_applied
 * @property {string} [look_id]       One of LOOK_IDS.
 * @property {string} [caption_theme] One of CAPTION_THEMES.
 * @property {string} [accent]        Accent color, "#RRGGBB".
 * @property {import('zod').infer<typeof import('./style/schema.mjs').overridesSchema>} [look_overrides] Saved video changes.
 * @property {ShotPlan} [shot_plan]
 * @property {Record<string, RenderResult>} [renders]  Keyed by "draft", "final" or a variant id.
 * @property {Variant[]} [variants]
 * @property {string} [style_name] Saved style used for this project.
 * @property {CarouselTokens} [carousel_tokens] Resolved image choices at render time.
 * @property {CarouselSpec} [carousel]
 * @property {FaceSample[]} [face_samples]  One entry per sampled frame (every 500 ms), in time order.
 */

/**
 * The head box found in one sampled frame of the work copy, or null when no face was found there.
 * @typedef {object} FaceSample
 * @property {number} t_ms            Time in the work copy.
 * @property {{x:number,y:number,w:number,h:number}|null} box  Pixels in the 1080x1920 frame.
 */

/**
 * What doctor reports. It is a status, never an error, so isError stays false.
 * @typedef {object} DoctorReport
 * @property {Record<string, any>} [motion_editor] Full motion runtime readiness and any missing tools.
 * @property {{installed:string, latest:string|null, available:boolean, checked:boolean, action:string, guide:string}} [updates] Running version and public release check.
 * @property {boolean} ok                  True when a reel can be edited on this machine right now.
 * @property {{found:boolean, path?:string, version?:string, has_ass:boolean, has_loudnorm:boolean, has_whisper:boolean, install_hint?:string}} ffmpeg
 * @property {{version:string, ok:boolean}} node   ok when the version satisfies package.json engines.
 * @property {{free_bytes:number, ok:boolean}} disk  ok when at least 3 GB is free.
 * @property {{dir:string, whisper:boolean, yunet:boolean, speech_problem?:string}} models  Which model files are already downloaded, and why speech cannot run here if it cannot.
 * @property {string} home                 The kit home folder (DANDELION_KIT_HOME or ~/.dandelion-kit).
 * @property {DandelionState} dandelion
 * @property {SignInStore} [sign_in]       Where the Dandelion sign-in is kept on this computer.
 * @property {string[]} next_steps         Plain sentences, in order.
 */

/**
 * Where the Dandelion sign-in is kept. "keychain": the tokens in auth.json are locked with a key held by the system
 * keychain. "file": the tokens are in auth.json, readable by the owner only, because no keychain works here.
 * @typedef {object} SignInStore
 * @property {'keychain'|'file'|'none'} where
 * @property {string} [store]              windows-credential-manager, macos-keychain or linux-secret-service.
 * @property {string} note                 One plain sentence for the person.
 */

// ---------------------------------------------------------------------------
// Transcript
// ---------------------------------------------------------------------------

/**
 * One spoken word with its time span.
 * @typedef {object} Word
 * @property {string} text
 * @property {number} start_ms
 * @property {number} end_ms
 * @property {number} [conf]          0 to 1, when the engine gives one.
 */

/**
 * A run of words (a sentence or a phrase).
 * @typedef {object} Segment
 * @property {number} start_ms
 * @property {number} end_ms
 * @property {string} text
 * @property {number} first_word      Index into Transcript.words.
 * @property {number} last_word       Index into Transcript.words, inclusive.
 */

/**
 * @typedef {object} Transcript
 * @property {Word[]} words           Times strictly non-decreasing.
 * @property {Segment[]} segments
 * @property {string} language        For example "en".
 * @property {'precise'|'coarse'} quality  "coarse" when only the ffmpeg whisper filter was available.
 * @property {typeof TRANSCRIBE_ENGINES[number]} engine
 */

// ---------------------------------------------------------------------------
// Rough cut
// ---------------------------------------------------------------------------

/**
 * A stretch of the source that stays in the reel.
 * @typedef {object} Piece
 * @property {string} id
 * @property {number} src_start_ms    Start in the work copy.
 * @property {number} src_end_ms
 * @property {number} out_start_ms    Start in the cut timeline.
 * @property {number} out_end_ms
 * @property {number} first_word      Index into Transcript.words.
 * @property {number} last_word
 */

/**
 * A stretch the rough cut proposes to remove. The person can keep it from the card.
 * @typedef {object} RemovedSpan
 * @property {string} id
 * @property {'filler'|'stutter'|'silence'|'restart'|'phrase-filler'|'manual'} kind
 * @property {number} src_start_ms
 * @property {number} src_end_ms
 * @property {string} text            The words removed (empty for silence).
 * @property {boolean} keep           True when the person chose to keep it.
 */

/**
 * @typedef {object} CutPlan
 * @property {'gentle'|'standard'|'punchy'} preset
 * @property {Piece[]} pieces
 * @property {RemovedSpan[]} removed
 * @property {number} before_ms       Duration before the cut.
 * @property {number} after_ms        Duration after the cut.
 */

// ---------------------------------------------------------------------------
// Looks and shot plan
// ---------------------------------------------------------------------------

/**
 * One look (a named bundle of pacing, caption, camera and sound defaults).
 * @typedef {object} Look
 * @property {typeof LOOK_IDS[number]} id
 * @property {string} name
 * @property {string} summary                 One plain sentence for the picker card.
 * @property {typeof CAPTION_THEMES[number]} caption_theme
 * @property {'calm'|'standard'|'bold'|'chaos'} camera_aggression
 * @property {number} cut_every_ms_min        Shortest time between visual changes.
 * @property {number} cut_every_ms_max
 * @property {number} sfx_per_minute          Sound effect budget.
 * @property {{min:number,target:number,max:number}} [density_per_10s]  Visual changes per rolling 10 s; the governor's 4/6/8 when absent.
 * @property {{saturation:number,contrast:number,warmth:number}} grade
 * @property {string} accent                  Default accent color, "#RRGGBB".
 */

/**
 * One beat of the reel: a sentence or idea with the way it is shown.
 * @typedef {object} Beat
 * @property {string} id
 * @property {typeof BEAT_KINDS[number]} kind
 * @property {number} out_start_ms            In the cut timeline.
 * @property {number} out_end_ms
 * @property {number} first_word
 * @property {number} last_word
 * @property {string} text                    The spoken words.
 * @property {typeof TREATMENTS[number]} treatment
 * @property {string} [wanted_treatment]      Richer treatment a later path could draw.
 * @property {string} [rendered_as]           What v1 draws instead, for example "face".
 * @property {string} [screen_text]           Short on-screen text (3 to 7 words), never a copy of the caption.
 * @property {number[]} emphasis_words        Indexes into Transcript.words.
 */

/**
 * One caption cue, in the cut timeline.
 * @typedef {object} CaptionCue
 * @property {number} start_ms
 * @property {number} end_ms
 * @property {number[]} word_indexes          Indexes into Transcript.words.
 * @property {string} text
 * @property {number} [active_word]           Position inside word_indexes that is highlighted, per-word cues.
 */

/**
 * One camera move on a stretch of the cut timeline.
 * @typedef {object} CameraMove
 * @property {number} out_start_ms
 * @property {number} out_end_ms
 * @property {'wide'|'punch-in'|'micro-punch'|'creep'} kind
 * @property {number} zoom_from            1 means no zoom.
 * @property {number} zoom_to
 */

/**
 * One sound effect cue.
 * @typedef {object} SfxCue
 * @property {number} out_ms
 * @property {typeof SFX_NAMES[number]} name
 * @property {number} gain_db              Relative to speech, usually -12.
 */

/**
 * The hook (the first two seconds).
 * @typedef {object} Hook
 * @property {string} text                 On-screen hook text, at most 9 words, no dashes.
 * @property {string} formula              Id of the hook formula used.
 * @property {number} score                0 to 100, pass at 70 or more.
 * @property {'given'|'auto'} source        "given" when the agent or person wrote the hook; "auto" when the kit built it from the words in the video (a fallback, never to be shown as a verdict).
 * @property {{text:string,formula:string,score:number}[]} candidates
 */

/**
 * Everything the renderer needs. The render is built once from this.
 * @typedef {object} ShotPlan
 * @property {import('zod').infer<typeof import('./style/schema.mjs').overridesSchema>} [look_overrides] Video choices included in the cache hash.
 * @property {string} look_id
 * @property {string} caption_theme
 * @property {string} accent
 * @property {number} seed                 Same seed and inputs give the same plan.
 * @property {number} duration_ms          Length of the cut timeline.
 * @property {Beat[]} beats
 * @property {CaptionCue[]} captions
 * @property {CameraMove[]} camera
 * @property {SfxCue[]} sfx
 * @property {Hook} hook
 * @property {{x:number,y:number}|null} [caption_anchor]  Pixel anchor in the 1080x1920 frame, null when unknown.
 * @property {string} hash                 Content hash of the fields above, used by the render cache.
 */

// ---------------------------------------------------------------------------
// Render and checks
// ---------------------------------------------------------------------------

/**
 * One check on a finished file.
 * @typedef {object} Check
 * @property {string} id                   For example "loudness" or "captions-safe-zone".
 * @property {typeof CHECK_STATUSES[number]} status
 * @property {string} label                Plain words.
 * @property {number|string|boolean|null} measured
 * @property {number|string|null} limit
 * @property {string} [fix]                What to change when the check is not a pass.
 */

/**
 * @typedef {object} RenderResult
 * @property {string} file                 Absolute path of the mp4.
 * @property {'draft'|'final'} quality
 * @property {string} plan_hash            ShotPlan.hash used for this render.
 * @property {number} duration_ms
 * @property {number} bytes
 * @property {Check[]} checks
 * @property {string} [variant_id]
 * @property {number} rendered_at          Unix ms.
 */

/**
 * A variant of the same speech with different creative choices.
 * @typedef {object} Variant
 * @property {string} id
 * @property {{hook_text:string, opening:'hook-card'|'cold-open', caption_theme:string, pace:'gentle'|'standard'|'punchy'}} axes
 * @property {RenderResult} [render]
 */

/**
 * What export writes. summary.md lists the files in plain words; source-map.json maps each output to its plan hash.
 * @typedef {object} ExportResult
 * @property {string} dir                  Absolute folder path.
 * @property {{path:string, bytes:number, kind:'video'|'image'|'caption'|'doc'}[]} files
 * @property {string} summary_path
 * @property {string} source_map_path
 */

// ---------------------------------------------------------------------------
// Carousels and images
// ---------------------------------------------------------------------------

/**
 * Brand settings read from brand.json.
 * @typedef {object} BrandConfig
 * @property {string} name
 * @property {string} handle               For example "@yourname".
 * @property {"top"|"bottom"|"off"} [branding_position] Name, logo and handle placement. Defaults to top.
 * @property {{bg:string,fg:string,accent:string,muted:string}} colors  "#RRGGBB" values.
 * @property {{heading:string,body:string}} fonts  Font family names from assets/fonts.
 * @property {string} [logo]               Path to a logo image.
 */

/**
 * One slide: a layout plus its fields. The fields are checked against the layout's schema and budgets.
 * @typedef {object} SlideSpec
 * @property {typeof LAYOUT_IDS[number]} layout
 * @property {Record<string, any>} fields
 */

/**
 * @typedef {object} CarouselSpec
 * @property {string} title
 * @property {SlideSpec[]} slides
 * @property {BrandConfig} [brand]
 * @property {keyof typeof IMAGE_SIZES} [size]
 * @property {{file:string, thumb:string, width:number, height:number}[]} [rendered]  Filled after rendering.
 */

// ---------------------------------------------------------------------------
// Posting
// ---------------------------------------------------------------------------

/**
 * The words for one channel.
 * @typedef {object} ChannelCopy
 * @property {string} [caption]
 * @property {string} [title]
 * @property {string} [description]
 * @property {string[]} [hashtags]
 */

/**
 * Limits for one channel, from Dandelion's public rules.
 * @typedef {object} ChannelLimits
 * @property {number} [caption_max]
 * @property {number} [title_max]
 * @property {number} [description_max]
 * @property {number} [hashtags_max]
 * @property {number} [hashtags_ideal]
 */

/**
 * One format a platform accepts (for example an Instagram reel or a Pinterest pin).
 * @typedef {object} PlatformFormat
 * @property {string} id                   For example "reel", "carousel", "short", "pin".
 * @property {string} label
 * @property {('video'|'image'|'text')[]} accepts
 * @property {string} [aspect]             For example "9:16" or "4:5".
 * @property {number} [maxSeconds]
 * @property {number} [idealSeconds]
 * @property {number} [maxImages]
 */

/**
 * One platform's rules, as served by GET https://dandelionapp.io/api/kit/platform-rules.
 * @typedef {object} PlatformRule
 * @property {string} name
 * @property {PlatformFormat[]} formats
 * @property {ChannelLimits} limits
 * @property {string} style                One short paragraph on how the words should read there.
 */

/**
 * The whole rules document. Fetched live with a 1-day disk cache; assets/platform-rules.snapshot.json is the fallback.
 * @typedef {object} PlatformRules
 * @property {Record<string, PlatformRule>} platforms  Keyed by CHANNEL_IDS.
 * @property {string} [fetched_at]         ISO time of the live fetch; absent for the bundled snapshot.
 */

/**
 * One Dandelion job (one piece of content going to one channel), as the post card shows it after a send.
 * @typedef {object} PostJob
 * @property {string} id                   Dandelion job id.
 * @property {string} channel_id           Dandelion channel id.
 * @property {typeof CHANNEL_IDS[number]} platform
 * @property {string} handle
 * @property {'preparing'|'review'|'scheduled'|'posting'|'posted'|'skipped'|'failed'} status   preparing: Dandelion is not done and the words are not saved, so it cannot be approved.
 * @property {string} [post_at]            ISO time when scheduled.
 * @property {ChannelCopy} copy
 * @property {string[]} checks             Plain sentences from Dandelion's review.checks that must be fixed first.
 */

/**
 * What send_to_dandelion recorded on the bundle.
 * @typedef {object} SentBundle
 * @property {string} brand_id
 * @property {string} content_id           Dandelion library item id.
 * @property {'library'|'review'} mode
 * @property {PostJob[]} jobs              Empty in library mode or when no channel can post.
 * @property {number} sent_at              Unix ms.
 */

/**
 * The offer to post: content plus a draft for each channel.
 * @typedef {object} PostBundle
 * @property {string} id
 * @property {typeof POST_KINDS[number]} kind
 * @property {string[]} files              Absolute paths of images or videos (empty for text only).
 * @property {string} [text]               The original text the agent wrote.
 * @property {string} [project_id]
 * @property {Record<string, {copy: ChannelCopy, copy_source?: 'authored'|'starter'|'missing', guidance?: string, format?: string, limits: ChannelLimits, warnings: string[]}>} channels  Keyed by CHANNEL_IDS.
 * @property {string} [offer_prompt] Default all-connected-channel review offer.
 * @property {string} [scope_note] Local preview coverage and companion handoff.
 * @property {'live'|'cached'|'snapshot'} rules_source  Where the limits came from.
 * @property {SentBundle} [sent]           Set after send_to_dandelion.
 * @property {number} created_at           Unix ms.
 */

/**
 * What the post card needs to know about the Dandelion account.
 * @typedef {object} DandelionState
 * @property {boolean} connected
 * @property {{id:string,name:string}} [workspace]
 * @property {string} [plan]
 * @property {{used:number,limit:number,resets_at?:string}} [usage]  Monthly AI actions.
 * @property {{id:string,name:string}[]} [brands]
 * @property {{id:string,brand_id:string,platform:string,handle:string,can_post:boolean}[]} [channels]
 * @property {{platform:string,url:string}[]} [connect_links]
 */

// ---------------------------------------------------------------------------
// Tool results
// ---------------------------------------------------------------------------

/**
 * What every kit tool returns. The text is always readable on its own.
 * @typedef {object} ToolResult
 * @property {({type:'text', text:string}|{type:'image',data:string,mimeType:string})[]} content
 * @property {Record<string, any>} [structuredContent]   Under 50 KB. Media goes through read_asset.
 * @property {boolean} [isError]
 */

/**
 * One chunk from read_asset.
 * @typedef {object} AssetChunk
 * @property {string} data                 Base64.
 * @property {string} mime
 * @property {number} total                Total bytes of the file.
 * @property {boolean} has_more
 */

export {};

/** @typedef {import('./style/schema.mjs').StyleInput} StyleInput */
/** @typedef {import('./style/schema.mjs').CarouselTokens} CarouselTokens */

/**
 * A saved style. Each part holds only the fields the person chose.
 * @typedef {StyleInput & {version:1, name:string, slug:string, created_at:string, updated_at:string}} SavedStyle
 */
/** @typedef {import('zod').infer<typeof import('./style/schema.mjs').videoSchema>} VideoStyle */
/** @typedef {import('./style/schema.mjs').LookOverrides} LookOverrides */
/**
 * Local facts read from one sample image.
 * @typedef {object} SampleImage
 * @property {string} path
 * @property {number} width
 * @property {number} height
 * @property {{hex:string,share:number}[]} palette
 * @property {string} bg_hex
 * @property {string} text_hex
 * @property {string} accent_hex
 * @property {'dark'|'mid'|'light'} brightness
 * @property {'muted'|'normal'|'vivid'} saturation
 * @property {'flat'|'gradient'|'busy'} background
 * @property {number} whitespace_ratio
 * @property {number} busyness
 */

/**
 * Local facts read from one video sample, with speech kept separate from cut confidence.
 * @typedef {object} SampleVideo
 * @property {string} path
 * @property {number} duration_ms
 * @property {number} width
 * @property {number} height
 * @property {number} fps
 * @property {number[]} cut_times_ms
 * @property {{p25:number,median:number,p75:number}} shot_ms
 * @property {number} cuts_per_10s
 * @property {number|null} words_per_minute
 * @property {{median:number,p90:number}|null} pause_ms
 * @property {number|null} loudness_lufs
 * @property {{saturation:number,contrast:number,warmth:number}} grade
 * @property {'measured'|'unavailable'} speech
 * @property {string} [speech_note]
 * @property {'ok'|'low'} confidence
 * @property {string} confidence_note
 * @property {number} [word_count]
 */
