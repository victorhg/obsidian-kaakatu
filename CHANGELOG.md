# Changelog

All notable changes to **Kaakatu — Language Garden Studio** are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/), and this
project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- The **Notes folder** and **Audio folder** settings are now free-text — type
  any path and it's created automatically if it doesn't exist yet (nested
  paths like `Languages/Chinese` work), instead of a picker limited to
  existing folders.

## [0.1.1] — 2027-01-01

### Added

- **Vault health dashboard** (live view + ribbon icon + command) — a single
  "how are my cards looking?" overview: per-tag (deck) breakdown, leeches,
  ease-hell cards, duplicates, never-reviewed cards, and recurring vocabulary.
  Clicking a card reference jumps to the exact card line, and the dashboard
  auto-refreshes as you review.
- **Dated vault-health snapshots** (`Language Garden Health - YYYY-MM-DD.md`)
  that double as a history of improvement — run from the Settings → General
  button, the "Save vault health snapshot" command, or the dashboard's
  "Save snapshot" button.
- **"Analyze spaced repetition data" command** — reads the Spaced Repetition
  plugin's scheduling data (both SM-2 and FSRS) to surface overdue load,
  leeches, and ease-hell cards across the whole vault.
- **Cross-note duplicate detection** — "Analyze this flashcards note" now
  reports cards repeated across notes (exact + normalized near-duplicates).
- **Save transcript button** — writes a timestamped `## Transcript` section
  into the video's note (always kept last).
- **Per-video AI cloze and bidirectional card toggles** — Cloze blanks the
  salient word; "Both ways" writes recognition + production cards.
- **Global "hide translation" toggle** for comprehension checks.

### Changed

- Studio header now shows only the video title; harvest controls live in a
  toolbar under the player.
- TTS audio cache folder is configurable (blank = `<notesFolder>/audio`).

### Fixed

- Studio toolbar layout after adding the save-transcript button.
- Card parsing now handles multi-line (`?` / `??`) cards and FSRS ISO
  timestamps correctly, so the analysis tools count every card.

## [0.1.0] — initial

- YouTube player + synchronized transcript + shadowing loop.
- Seed harvesting to Spaced Repetition Markdown (`::`, `:::`, `?`, `??`,
  `==cloze==`) with `obsidian://kaakatu?v=…&t=…` deep links.
- Translation (Google free endpoint) + native-language detection + About page.
- AI provider (OpenAI / DeepSeek / Claude / local): translation, grammar
  explanations, AI cloze, and story generation.
- Story feature ("Write a story") with harvest selection.
- TTS playback + audio on cards (size-capped cache) + audio playlist.
- Vocabulary pane (Chinese CC-CEDICT + multilingual WordNet + AI provider).
- Sentence Mining (read any note through the hover/harvest pipeline).
- "Analyze this flashcards note" report (duplicates, recurring vocabulary,
  AI summary + difficulty).
