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

---

## 🔴 High impact, low effort

- [x] **Read any note** — run any existing note/article/pasted text through the
      hover + harvest pipeline (reuses everything). *(Experimental — under evaluation)*
- [ ] **Translation hide toggle** — hide the inline translation for a
      comprehension check (sentence-mode listening test).
- [ ] **AI smart cloze** — AI picks the salient word(s) to blank out for a
      fill-in-the-blank card.
- [ ] **Bidirectional cards** — recognition + production (`:::`), mostly a
      settings addition.

## 🟡 High impact, medium effort

- [ ] **Vocabulary pane — multilingual** — extend to the 10 Kaakatu reference
      languages (`planning/multilingual-dictionary-languages.md`). Ships a
      **per-language source choice** (WordNet / Wiktionary / AI, offline-first
      fallback) so each user picks their own source. Tiers: (1) WordNet configs
      for ja/fr/pt/it + source settings, (2) German via OdeNet + Wiktionary
      provider, (3) AI provider for ko/hi/sw.
      (Chinese CC-CEDICT + Spanish WordNet pilots shipped — see Done.)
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
- [ ] **Shareable knowledge islands** — publish / fork themed decks (from Kaakatu web).
- [ ] **Level placement tests** — HSK / JLPT / TOPIK / CEFR quizzes.
- [ ] **Insights dashboard** — recall/lapse stats, streaks, coverage, listen stats.

> **Deferred (future):** native audio clips via ffmpeg/yt-dlp (video clip
> extraction) — revisit later; too heavy for now.

## ⚙️ Polish / release

- [ ] Transcript caching (avoid re-fetching videos)
- [ ] Per-video target-language override (auto-detected only for now)
- [ ] BRAT + community plugin submission
- [ ] Mobile support (currently `isDesktopOnly`)

---

**Next sprint recommendation:** word-tracking + coverage % (the “how much of this
video do I already know” signal) and full-transcript list view — both feed the
existing video + curated-note workflow.
