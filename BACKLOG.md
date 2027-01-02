# Backlog

Tracked future work for the Kaakatu Obsidian plugin. Check a box and bump the
item to the top "Done" section when it ships.

> See `planning/future-features.html` for the full competitive analysis and rationale,
> and `PRD.md` / `MEMORY.md` for the product and architecture context.

## Done

- [x] P0 — Plugin scaffold (view, ribbon, command)
- [x] P1 — Video player (YouTube IFrame API, responsive 16:9)
- [x] P2 — Transcript fetch + now-playing text tracking
- [x] P3 — Shadowing loop (1s gap)
- [x] P4 — Seed harvesting → Spaced Repetition Markdown
- [x] P5 — Translation + inline display + target-language detection + About page
- [x] P6 — AI configuration (OpenAI / DeepSeek / Claude / local)
- [x] P7 — Story feature (Write a story) + harvest selection
- [x] P8 — AI translation upgrade + grammar explanation command
- [x] Analyze this flashcards note — "Lang Review" report (duplicates, recurring
      vocab, dead markers, AI difficulty + summary)
- [x] TTS playback + audio shadowing (browser / Google / OpenAI-compatible)
- [x] Audio on card answers (attach mp3, size-capped cache)
- [x] Audio on question side (option — audio on the card's front)
- [x] Audio playlists (review modal: reveal meaning, continuous/shadow play,
      click tracking for a future stats page)
- [x] Vocabulary pane (Chinese) — CC-CEDICT lookup (hanzi/pinyin), Tatoeba
      example sentences, 🔊 read + 🌱 harvest, PinyinPop hover, offline-cached dictionary
- [x] Vocabulary pane — multilingual WordNet (ja/es/fr/pt/it/de; PWN 3.0 English backfill)
- [x] Vocabulary pane — AI provider (ko/hi/sw via configured AI)
- [x] Vocabulary pane — per-language source choice (chain model + settings)
- [x] Settings glow-up — closed navigable sections (General / AI / Audio & TTS /
      Vocabulary / About) with current-value summaries + AI warning indicator
- [x] Save transcript to note — Studio button writes a timestamped `## Transcript`
      section at the end of the video's seed note
- [x] Analyze note — cross-note duplicate detection (exact + normalized
      near-duplicates across the whole vault)
- [x] Analyze spaced repetition data — SRS report (overdue load, leeches,
      ease-hell cards, never-reviewed cards, per-note breakdown)
- [x] Vault health — live dashboard (view + ribbon + command) with click-through
      that jumps to the exact card line, auto-refresh, plus dated snapshots
      (`Language Garden Health - YYYY-MM-DD.md`) via command / settings button /
      dashboard button (read-only, single snapshot file per run, skips `Analysis/`)

> See `research/having-too-many-flashcards-will-reach-a-burnout-stage-of-the-having-a-few-thousands-cards.md`
> for the burnout/reduction research behind these analysis features.

---

## 🚀 Main-vault scale & correctness

> Plan: `planning/main-vault-scale-hardening.md` — make the vault-scanning
> features fast, accurate, and safe before connecting a 3,000-card primary vault.

- [x] Filter all scans to flashcard notes via `metadataCache` tags (zero-read),
      not every `.md` in the vault
- [x] Collapse Vault health's 3× vault pass into one pass over filtered notes
- [x] Gate/pause the Vault-health auto-refresh (only flashcard-note changes)
- [x] `collectPhrases` — filter to flashcard notes + `cachedRead`
- [x] `daysOverdue` — parse `YYYY-MM-DD` as local date (timezone fix)
- [x] `cleanFront` — keep the inner cloze word (incl. `==1::word==` numbered clozes)
- [x] "showing X of N" indicators on every capped table (view + snapshot)
- [x] Scope `isKaakatuReport` to known report filenames, not any `Analysis` folder
- [x] Sample AI fronts (≤150) before `aiSummarizeCards` / `aiAssessDifficulty`

## ✅ Audio safety — done

- [x] **Never delete card audio.** Card audio (`audioFolder`, embedded
      `![[tts_*.mp3]]`) is never evicted — the plugin warns (once per session,
      with a phrase-capacity estimate) when it outgrows the cap. The temporary
      playlist/read-aloud cache (`.obsidian/plugins/kaakatu/cache`) is now the
      one evicted oldest-first at `audioMaxCacheMb`.

## 🔴 High impact, low effort

- [x] **Read any note** — run any existing note/article/pasted text through the
      hover + harvest pipeline (reuses everything). *(Experimental — under evaluation)*
- [x] **Translation hide toggle** — hide the inline translation for a
      comprehension check (sentence-mode listening test).
- [x] **AI smart cloze** — AI picks the salient word(s) to blank out for a
      fill-in-the-blank card.
- [x] **Bidirectional cards** — recognition + production (`:::`), mostly a
      settings addition.

## 🟡 High impact, medium effort

> **Deferred:** Wiktionary provider — dropped (Kaikki JSONL ~200 MB/language and
> deprecated; the REST API is scraper-ish). ko/hi/sw stay AI-powered.
- [ ] **Word-level known/unknown highlighting** (LingQ-style) — blue / yellow /
      plain word tracking across all content.
- [ ] **Full-transcript list view** — dual-language columns + auto-scroll
      (vs. one-phrase now).
- [ ] **Deck export** — Anki `.apkg`, CSV, Markdown.
- [ ] **AI difficulty grading + coverage %** — tag content by HSK/JLPT/TOPIK/CEFR
      band; show "known words %" before watching.

## 🟢 Longer-term / stretch

- [ ] **More content sources** — podcasts (Whisper), Netflix subtitles, web
      articles, ebooks / PDFs.
- [ ] **AI tutor / voice conversation** — spoken AI partner (text model + TTS).
- [ ] **Shareable knowledge islands** — publish / fork themed decks. Islands =
      tags (`#travel`, `#work`); share via file bundle, not a hosted feed (no
      backend). v1: "Export island" (tag-scoped Markdown folder + audio) and
      "Import island" (copy in, strip scheduling so cards start fresh). See
      `research/knowledge-islands-and-micro-fluency.md`.
- [ ] **Level placement tests** — HSK / JLPT / TOPIK / CEFR quizzes.
- [ ] **Insights dashboard** — recall/lapse stats, streaks, coverage, listen stats.

> **Deferred (future):** native audio clips via ffmpeg/yt-dlp (video clip
> extraction) — revisit later; too heavy for now.

## ⚙️ Polish / release

- [ ] Transcript caching (avoid re-fetching videos)
- [ ] Per-video target-language override (auto-detected only for now)
- [ ] BRAT + community plugin submission
- [ ] Mobile support (currently `isDesktopOnly`)
- [ ] Vocabulary: unload/LRU loaded dictionaries (cap memory as more languages load)
- [ ] Vocabulary: disk-cache AI definitions (persist across reloads, save tokens)
- [ ] Vocabulary: note that examples need network ("offline" status is definitions-only)

---

**Next sprint recommendation:** word-tracking + coverage % (the “how much of this
video do I already know” signal) and full-transcript list view — both feed the
existing video + curated-note workflow.
