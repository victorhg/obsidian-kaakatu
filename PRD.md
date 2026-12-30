# PRD — Language Garden Studio (Obsidian Plugin)

## Project Description

**Language Garden Studio** is an Obsidian community plugin that brings the
immersive video-learning workflow of *Ka'aKatu Lang-Garden* into the vault.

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
2. **Text Tracking** — synchronized transcript with active-line highlight,
   auto-scroll, and click-to-seek.
3. **Shadowing** — loop a single segment (play → pause → gap → repeat),
   with optional playback rate.
4. **Seed Harvesting** — "+ Seed" writes a flashcard into the active note
   (target phrase, translation, pinyin, timestamped video link).

## Goals

- Desktop-first Obsidian plugin (`isDesktopOnly: true` for v1).
- Zero required configuration: the free InnerTube transcript path works
  out of the box; Supadata.ai is an optional user-provided API key.
- No backend, no accounts — the vault is the database.

## Non-Goals (v1)

- No new SRS engine, no dictionary, no cloud sync.
- No mobile support, no "Knowledge Islands"/garden metaphor.
- YouTube only (no Bilibili/other platforms yet).

## Roadmap (high level)

| Phase | Focus |
|---|---|
| P0 | Plugin scaffold (esbuild + manifest + empty view) |
| P1 | Video player (YouTube IFrame API) |
| P2 | Transcript fetch + text tracking |
| P3 | Shadowing loop |
| P4 | Seed harvesting → Spaced Repetition Markdown |
| P5 | Pinyin generation |
| P6 | Settings, cache, audio embeds, BRAT release |

See `obsidian-plugin-plan.html` for the full research and technical plan.
