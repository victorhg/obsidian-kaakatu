# PRD — Kaakatu — Language Garden Studio (Obsidian Plugin)

## Project Description

**Kaakatu** is an Obsidian community plugin that brings the immersive
video-learning workflow of the Kaakatu website into the vault.

It lets a learner paste a YouTube video, follow its transcript in sync
(text tracking), loop phrases for pronunciation practice (shadowing), and
harvest selected phrases as **Spaced Repetition** flashcards — all inside a
single Obsidian side-panel view.

The plugin deliberately does **not** rebuild scheduling or dictionaries.
Instead it composes with the existing Obsidian ecosystem:

- **obsidian-spaced-repetition** — owns flashcard parsing, scheduling (FSRS /
  SM-2-OSR), and review UI. Our plugin only *writes* Markdown in the syntax
  that plugin understands (`::`, `:::`, `?`, `??`, `==cloze==` + a
  `#flashcards` tag).
- **PinyinPop** — provides hover pinyin/definitions while reading notes. Our
  plugin self-generates pinyin for the Studio view and card answers.

## Core Features

1. **Video Player** — embeds the YouTube IFrame API; play/pause/seek.
2. **Text Tracking** — synchronized transcript (one phrase at a time) following
   playback.
3. **Shadowing** — loop a single phrase (play → pause → 1s gap → repeat).
4. **Seed Harvesting** — plant phrases as Spaced Repetition flashcards (phrase,
   translation, target language, deep link back to the source moment).
5. **Translation** — target → main language, inline and in card answers
   (Google free, or the configured AI provider).
6. **AI** — configuration (OpenAI / DeepSeek / Claude / local) powering
   translation, grammar explanations, and story generation.
7. **Story** — generate a level-constrained story and harvest from it.
8. **Analysis** — “Analyze this flashcards note” → a “Lang Review” report.
9. **Read any note** *(experimental)* — sentence-by-sentence reading + harvest.

## Goals

- Desktop-first Obsidian plugin (`isDesktopOnly: true` for v1).
- Zero required configuration: the free InnerTube transcript path works
  out of the box; Supadata.ai is an optional user-provided API key.
- No backend, no accounts — the vault is the database.

## Non-Goals (v1)

- No new SRS engine, no dictionary, no cloud sync.
- No mobile support, no "Knowledge Islands"/garden metaphor.
- No other video sources yet (Bilibili, Netflix, etc.).

## Roadmap

**Shipped:** video player · transcript tracking · shadowing · seed harvesting →
SRS · translation · target-language detection · deep links · AI config · story
generation · AI grammar · note analysis · (experimental) read-any-note.

**Next:** see `BACKLOG.md` for the backlog and `planning/future-features.html` for the
full competitive analysis.
