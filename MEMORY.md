# MEMORY.md

Durable decisions and context for this repository. Keep concise: what and why.

## Project

Obsidian community plugin **"Kaakatu — Language Garden Studio"** (id `kaakatu`)
that ports the Kaakatu
language-learning loop into Obsidian: YouTube video + synchronized transcript
("now playing" one phrase at a time) + shadowing + seed harvesting as Spaced
Repetition flashcards.

See `PRD.md` (product), `planning/obsidian-plugin-plan.html` (full research/plan), and
`BACKLOG.md` (tracked future work).

## Dev vault

- Path: `~/Vaults/off_vault/`
- Plugin installed at `~/Vaults/off_vault/.obsidian/plugins/kaakatu/`
- Deploy with `npm run deploy` (builds + copies `main.js`, `manifest.json`,
  `styles.css` into the vault). Reload the plugin in Obsidian after deploy.

## Architecture decisions

- **Compose, don't rebuild.** The plugin writes Markdown in
  `obsidian-spaced-repetition`'s native syntax (`::`, `:::`, `?`, `??`,
  `==cloze==` + `#flashcards` tag). SR owns scheduling/review; we never
  *modify* its `<!--SR:...-->` comments or `sr-*` frontmatter (we only read
  them for analysis, see `src/srs.ts`). PinyinPop stays a complementary
  reader; we self-generate pinyin later (P5).
- **Transcript fetch** (`src/transcript.ts`): InnerTube `youtubei/v1/player`
  POST with ANDROID client fingerprint + matching User-Agent, JSON3 first with
  XML fallback. Free, no API key. Supadata.ai is the planned paid fallback.
- **Tracking** (`src/view.ts`): 250 ms poll of `getCurrentTime()`, active
  segment = `time >= offset && time < nextOffset` (same as lang-garden).
- **Seed storage** (`src/cards.ts`): one note per video
  `<notesFolder>/<Video Title>.md`. Frontmatter carries `tags` (deck tag),
  `videoId`, `title`, `url`, `channel`; cards live under `## Flashcards`.
  Card = phrase + `?`/`::` + `obsidian://kaakatu?v=ID&t=SECONDS` source link.
  A `## Transcript` section (timestamped lines) can be saved via the Studio's
  "Save transcript" button and is always kept as the last section.
- **Deep link** (`src/main.ts`): `registerObsidianProtocolHandler("kaakatu", …)`
  → `obsidian://kaakatu?v=ID&t=SECONDS` opens the view and seeks (via
  `loadVideoById` + `pendingSeek` consumed in `onReady`).
- **Settings** (`src/settings.ts`): declarative `getSettingDefinitions()` (1.13+)
  — root is five navigable `SettingDefinitionPage`s (General, AI, Audio & TTS,
  Vocabulary, About) instead of a flat list; each row surfaces a `displayValue`
  and AI shows a `status: "warning"` when enabled but unconfigured.
- **Per-video harvest options** (`settings.videoOptions`, keyed by video id): two
  toggle buttons in the Studio toolbar (under the player) — **Cloze** (AI blanks
  the salient word via `aiMakeCloze` → `appendClozeSeed`) and **Both ways**
  (bidirectional cards, SR's `:::` single-line / `??` multi-line separators).
  **Hide translation** (`hideTranslation`, global) hides the inline transcript
  translation for comprehension checks.
- **Translation** (`src/translate.ts`): Google free endpoint
  (`translate.googleapis.com`, `sl=auto` → main language). Target language is
  detected from the caption track and written as `targetLanguage` frontmatter.
- **AI** (`src/ai.ts`): provider abstraction (`chatCompletion`) for OpenAI,
  DeepSeek, Anthropic (Messages API), and local (OpenAI-compatible). Key stored
  in `app.secretStorage` (id `kaakatu-api-key`), never in `data.json`.
- **Analyze note** (`src/analyze.ts`): offline n-gram vocabulary analysis (no
  pinyin), writes `Lang Review - <Note>.md` under `<notesFolder>/Analysis/`;
  optionally enriched with AI summary + difficulty. Also scans the whole vault
  for cards repeated across notes (exact + normalized near-duplicates).
- **SRS analysis** (`src/srs.ts`): reads `obsidian-spaced-repetition`'s
  scheduling data (note-level `sr-due`/`sr-ease`/`sr-interval` frontmatter and
  per-card `<!--SR:!...-->` comments, both SM-2 and FSRS forms) and writes an
  `SRS Report.md` surfacing burnout signals: overdue load, leeches (FSRS
  lapses ≥ 8), ease-hell cards (ease < 160), never-reviewed cards, per-note
  breakdown. Command: "Analyze spaced repetition data".
- **Vault health** (`src/health.ts` + `src/health-view.ts`): merges the SRS scan +
  duplicate scan + per-tag (deck) breakdown + never-reviewed notes +
  collection-wide recurring vocabulary into a verdict. Two surfaces:
  (1) a live `HealthView` dashboard (command/ribbon "Vault health") with
  click-through that jumps to the exact card line (`openFile(…, { eState: { line } })`
  + `setCursor` + `scrollIntoView`) and auto-refresh gated to flashcard-note
  changes (pauseable);
  (2) dated snapshots `Language Garden Health - YYYY-MM-DD.md` (command / Settings
  button / dashboard "Save snapshot") as an improvement history. Read-only: never
  modifies a note; only writes the one snapshot file per run. All scans filter
  to deck-tagged notes via `metadataCache` (`noteHasDeckTag` / `flashcardFiles`,
  zero file reads) in a **single pass**, and skip Kaakatu report filenames
  (`isKaakatuReport`). Card line numbers come from `parseFrontLines` /
  `parseSrComments`; `daysOverdue` parses dates as local (no UTC off-by-one);
  `cleanFront` keeps the inner cloze word (incl. `==1::word==`).
- **TTS** (`src/tts.ts`): browser speech (default) / Google / OpenAI-compatible
  providers, mirroring SR's `ttsProvider`/`ttsVoice`/`ttsBaseUrl`/`ttsApiKey`/
  `ttsModel` config. Browser speech produces no file (can't be embedded on cards).
  Card audio (`attachAudioToCards`, default off) is saved to `audioFolder`
  (blank = `<notesFolder>/audio/`) and is **never evicted** — if it outgrows
  `audioMaxCacheMb` the plugin warns (once/session) with a phrase-capacity
  estimate instead of deleting. The temporary playlist/read-aloud cache
  (`.obsidian/plugins/kaakatu/cache`) is the one evicted oldest-first at
  `audioMaxCacheMb`; `audioOnQuestion` puts card audio on the card's front.
- **Audio playlist** (`src/listen.ts`): scans the vault for flashcards, plays
  them as a review modal (reveal meaning, continuous / shadow play), and records
  clicks into `listenStats` (in `data.json`) for a future stats page.
- **Transcript language** (`src/transcript.ts`): native-language detection
  (auto-generated `asr` track, else title script) + Simplified preference +
  Hanzi validation (skip pinyin), plus a per-video language picker in the view.
- **Desktop-only** (`isDesktopOnly: true`) for v1.
- **Selection handling** (`src/main.ts`): `getSelectionText()` reads the current
  selection from source/live-preview via `editor.getSelection()` and falls back
  to `window.getSelection()` for reading view (where the editor selection is
  empty). All four selection commands (Read it to me, Harvest, Explain grammar,
  AI cloze) use it.
- **Vocabulary pane** (`src/vocab.ts`): right-sidebar dictionary view
  (`VIEW_TYPE_VOCAB`, ribbon "languages", commands "Open vocabulary" +
  "Look up selection in vocabulary"). Multilingual (provider registry + language dropdown): CC-CEDICT (125k
  entries) downloaded on first use (~4 MB gzip) and cached at
  `.obsidian/plugins/kaakatu/cache/cc-cedict.txt.gz`, indexed in-memory with
  hanzi + numbered-pinyin + toneless-pinyin keys. Pinyin normalization via
  `pinyin-pro` (`convert` symbol↔num, `ü`→`v`). Example sentences from Tatoeba
  (`api_v0/search?from=<iso3>&to=eng`, CC BY 2.0 FR), cached per lang:word. Headword /
  traditional / examples render through `MarkdownRenderer` so **PinyinPop**
  hover attaches. 🔊 = `TTS.speak`; 🌱 = `buildCardMarkdown` → `Vocabulary.md`.
- **WordNet provider** (`src/wordnet.ts`): `ja es fr pt it de` via Open Multilingual
  WordNet (OMW) WN-LMF `.tar.xz` (xz+tar → `fast-xml-parser`). Non-English OMW
  wordnets lack glosses, so senses are **backfilled by PWN offset** from
  `omw-en-1.4.tar.xz` (Princeton WordNet 3.0 — NOT Open English WordNet 2025,
  which renumbered offsets). English defs regex-extracted (low memory), shared
  across providers. OdeNet (de) uses sequential IDs + English `dc:description` / German `Definition` (parser prefers English). Snowball stemmers for `es/fr/pt/it/de`; none for `ja`. Cache at
  `wordnet-<lang>-v2.json`. `ja`/`it` ship native-language glosses.
- **AI dictionary provider** (`src/ai-dict.ts`): on-demand English definitions
  via the configured AI (`chatCompletion`), JSON-parsed with a plain-text fallback,
  cached per `lang:word` (memory). `ko hi sw` (no offline wordnet). Wired via
  `setAiResolver()` (set in `VocabView.onOpen`); one-time notice when AI isn't
  configured. `DictionaryProvider.lookup` is async.
- **Dictionary sources & chain** (`src/vocab-config.ts` + `sources` registry): 10
  languages, each a configurable ordered source list (offline-first, then AI).
  `vocabSources` setting with per-language checkboxes; `lookupChain()` tries each
  enabled source in order. Wiktionary was evaluated and dropped (Kaikki JSONL
  ~200 MB/language + deprecated; REST API scraper-ish) — ko/hi/sw stay AI-only.
- **Tooling:** esbuild (CJS), TypeScript via `tsc -noEmit -skipLibCheck`.
  `main.js` is git-ignored build output.

## Progress

- ✅ P0 scaffold (view, ribbon, command)
- ✅ P1 video player (YouTube IFrame API, responsive 16:9)
- ✅ P2 transcript fetch + now-playing text tracking
- ✅ P3 shadowing loop (toggleable ↺; seek → play → pause after +0.5s → 1s gap → repeat)
- ✅ P4 seed harvesting → SR Markdown (+ settings tab, video notes)
- ✅ P5 translation (Google free endpoint → main language, inline + card answers),
  target-language detection per video (`targetLanguage` frontmatter),
  and an About page in settings
- ✅ P6 AI configuration (`src/ai.ts` — OpenAI/DeepSeek/Claude/local client;
  provider/key/model settings, key in `SecretStorage`, test-connection action)
- ✅ P7 story feature (`src/story.ts` — StoryModal + AI generation + note;
  "Write a story" command + 🪶 feather ribbon; "Harvest selection" command).
  Form: "Write me a Story" title, prompt textarea, translate toggle,
  provider/model info line, and 3 auto-harvested flashcards.
- ✅ P8 AI grammar explanations + AI translation upgrade (`translateText()` routes
  to AI when `aiTranslate` is on, else Google; "Explain grammar for selection"
  command inserts a grammar callout)
- ✅ Analyze this flashcards note (`src/analyze.ts` — one note in, a "Lang Review"
  report out: card count, exact duplicates, recurring vocab via n-gram heuristic,
  dead "remove" markers, plus AI difficulty + one-paragraph summary)
- ✅ TTS playback + audio shadowing (`src/tts.ts` — browser/Google/OpenAI-compatible,
  settings + test, 🔊 loop button in the Studio)
- ✅ Audio on card answers (`attachAudioToCards` toggle, vault audio folder,
  size cap `audioMaxCacheMb` with oldest-first eviction)
- ✅ Audio on question side (`audioOnQuestion` — audio on the card's front)
- ✅ Audio playlists (`src/listen.ts` — review modal, reveal/continuous/shadow,
  click tracking into `listenStats`)
- ✅ Transcript language: native detection (asr + title script) + language picker
  (fixes wrong-track loads like pinyin / Arabic-translation)
- ✅ Sentence Mining (`src/read.ts` — side-panel view: extract sentences,
  PinyinPop hover, per-sentence 🌱 harvest; formerly “Read this note”, renamed so
  it doesn't collide with the TTS command).
- ✅ Read it to me (`src/main.ts` — `readSelection()`: read the selected text
  aloud via the configured TTS provider, with a persistent “reading…” notice
  that hides on finish). Uses `getSelectionText()` which falls back to
  `window.getSelection()` so it also works in reading view.
- ✅ Vocabulary pane (Chinese) (`src/vocab.ts` — search hanzi/pinyin → CC-CEDICT
  entry with pinyin + definitions, 🔊 read aloud, 🌱 harvest → `Vocabulary.md`,
  Tatoeba example sentences, PinyinPop hover, offline-cached dictionary)
- ✅ Vocabulary pane — multilingual WordNet (`src/wordnet.ts` + provider registry:
  zh/ja/es/fr/pt/it/de; English backfill from PWN 3.0, Snowball stemming, per-language
  cache).
- ✅ Vocabulary pane — AI provider (`src/ai-dict.ts`): on-demand English
  definitions for ko/hi/sw via the configured AI, cached per word.
- ✅ Vocabulary pane — per-language source choice (chain + `vocabSources` settings).
  Wiktionary dropped — ko/hi/sw stay AI-only.
- ✅ Translation hide toggle (`hideTranslation`) — hides the inline transcript
  translation for comprehension checks.
- ✅ Per-video harvest toggles (Studio toolbar) — AI cloze (`aiMakeCloze`) and
  bidirectional cards (`:::` / `??`), persisted per video in `videoOptions`.
- ✅ Save transcript to note (Studio button → own `## Transcript` section, kept last).
- ⬜ later: word-tracking, audio/TTS, exports (see `planning/future-features.html`)

## Gotchas

- `getRightLeaf(false)` returns `WorkspaceLeaf | null` (typed null check).
- YouTube IFrame API sets a fixed pixel size on its iframe; the responsive
  player uses the `padding-top: 56.25%` ratio + `width/height: 100% !important`.
- InnerTube may reject with no captions even when a video has them (rare from
  a local IP); wire Supadata as fallback if it recurs.
