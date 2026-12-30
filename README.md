# 🌱 Kaakatu — Language Garden Studio

> **Grow the language you love. Plant a phrase. Grow a language.**

**Kaakatu — Language Garden Studio** is an [Obsidian](https://obsidian.md)
plugin that turns native YouTube content into personal language practice —
right inside your vault.

Kaakatu is where real speech takes root. Follow a YouTube video's transcript
in sync, loop phrases to practice shadowing, and harvest the phrases you want
to keep as **Spaced Repetition** flashcards.

---

## How it works

1. **Open the Studio** — run the `Open Kaakatu` command (or click the 🌱
   ribbon icon) to open the side panel.
2. **Paste a YouTube link** — the video loads with its transcript.
3. **Follow along** — the current phrase highlights and follows the video in
   real time, one phrase at a time.
4. **Shadow** — click ↺ to replay the current phrase and practice your
   pronunciation.
5. **Harvest** — select a phrase to turn it into a flashcard.
6. **Review** — the flashcard is scheduled by the
   [Spaced Repetition](https://github.com/st3v3nmw/obsidian-spaced-repetition)
   plugin and reviewed like any other card.

## Features

- 📺 **Embedded video player** — YouTube inside Obsidian, no tab switching.
- 🎯 **Synchronized transcript** — the spoken line follows the video in sync.
- 🔁 **Shadowing loop** — replay a phrase instantly.
- 🀄 **Chinese hover dictionary** — works with
  [PinyinPop](https://github.com/WooP18/Zhongwen-Vault) for tone-colored pinyin
  and CC-CEDICT definitions while you read.
- 🧠 **Spaced Repetition** — harvested phrases become flashcards in the
  [Spaced Repetition](https://github.com/st3v3nmw/obsidian-spaced-repetition)
  plugin (SM-2 / FSRS).

## Designed to compose

Kaakatu doesn't reinvent the wheel — it writes plain Markdown and lets your
existing plugins own their domain:

| Concern | Owner |
|---|---|
| Video, transcript, shadowing, harvesting | **Kaakatu** |
| Hover dictionary (editor & reading view) | **PinyinPop** |
| Scheduling, review UI, stats | **Spaced Repetition** |
| Storage | **Your vault** (Markdown files) |

## Installation

> Desktop only, Obsidian 1.4.0+.

### Manual (from source)

1. Clone this repository.
2. `npm install && npm run build`.
3. Copy `main.js`, `manifest.json`, and `styles.css` into
   `<vault>/.obsidian/plugins/kaakatu/`.
4. Enable **Kaakatu** in *Settings → Community plugins*.

### Via BRAT

Add `victorhg/kaakatu` as a beta plugin in
[BRAT](https://github.com/TfTHacker/obsidian42-brat).

## Development

```bash
npm install       # dependencies
npm run dev       # watch mode (rebuilds on change)
npm run build     # type-check + production bundle
npm run deploy    # build + copy into your dev vault
```

## Author

Created by [Victor Hugo Germano](https://github.com/victorhg).
