# AGENTS.md

Guidelines for AI agents working in this repository.

## What this project is

An Obsidian community plugin ("Language Garden Studio") that plays YouTube
videos with a synced transcript and harvests phrases as Spaced Repetition
flashcards. See `PRD.md` for the product description and
`planning/obsidian-plugin-plan.html` for the full research/architecture plan.

## Git

- Repo lives at `/Users/victorhugogermano/Development/obsidian-kaakatu`.
- Make **small, focused commits** — one logical change per commit.
- Write **imperative, concise commit messages** (e.g. `Add transcript fetch`).
- Never commit build output (`main.js`, `dist/`, `node_modules/`). Use a
  `.gitignore`.
- Before committing, run `git status` and `git diff` to review exactly what
  changed.
- Do **not** force-push or rewrite shared history.

## Memory

- Keep durable decisions and context in `MEMORY.md` (create it if missing).
- Update `MEMORY.md` when: architecture changes, a key decision is made, or
  a non-obvious constraint is discovered.
- Keep it concise and factual — what and why, not prose.
- Cross-reference `PRD.md` and `planning/obsidian-plugin-plan.html` rather than
  duplicating them.

## Planning

- Store future plans, roadmaps, and speculation in `planning/` (e.g. the HTML
  research/analysis reports: `planning/obsidian-plugin-plan.html`,
  `planning/future-features.html`, `planning/mobile-and-ondevice-tts.html`).
- `BACKLOG.md` tracks actionable, prioritized work; `planning/` holds the
  deeper analysis behind those items.

## Changes

- Before editing, read the relevant files to understand current behavior.
- Prefer **small, targeted edits** over large rewrites.
- Keep TypeScript type-safe; respect the existing style (2-space indent,
  single quotes, semicolons).
- Do not modify files outside this repo unless explicitly asked.
- If you notice a bug, TODO, or follow-up idea unrelated to the current task,
  stash it as a note instead of fixing it inline.

## Verification

- Type-check / build before considering a change done (e.g. `npm run build`).
- The Obsidian plugin must ship `main.js`, `manifest.json`, and `styles.css`.
- Update `PRD.md` or `MEMORY.md` if the change affects the product or plan.
