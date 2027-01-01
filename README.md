# 🌱 Kaakatu — Language Garden Studio

> **Grow the language you love. Plant a phrase. Grow a language.**

**Kaakatu — Language Garden Studio** is an [Obsidian](https://obsidian.md)
plugin that turns native YouTube content into personal language practice —
right inside your vault.

Kaakatu is where real speech takes root. Paste a YouTube link, follow the
transcript in sync, shadow phrases to practice pronunciation, and harvest the
phrases you want to keep as **Spaced Repetition** flashcards — each one tied
back to the exact moment it was spoken.

---

## How it works

1. **Open the Studio** — run the `Open Kaakatu` command (or click the 🌱
   ribbon icon) to open the side panel.
2. **Paste a YouTube link** — the video loads with its transcript.
3. **Follow along** — the current phrase is shown one at a time and follows
   the video, translated into your main language.
4. **Shadow** — click ↺ to loop the current phrase (play → pause → 1s gap →
   repeat) for pronunciation practice.
5. **Harvest** — click 🌱 to plant the phrase as a flashcard.
6. **Review** — the flashcard is scheduled by the
   [Spaced Repetition](https://github.com/st3v3nmw/obsidian-spaced-repetition)
   plugin; its answer links straight back to the source moment.

## Features

- 📺 **Embedded video player** — YouTube inside Obsidian, no tab switching.
- 🎯 **Synchronized transcript** — one phrase at a time, following playback.
- 🔁 **Shadowing loop** — toggleable phrase loop with a 1-second gap.
- 🌱 **Seed harvesting** — plant phrases as Spaced Repetition flashcards with
  translation and a deep link back to the exact moment.
- 🌐 **Translation** — target-language phrases are translated into your main
  language (free Google, or your AI provider), shown inline and in card answers.
- 🏷️ **Target-language detection** — each note is tagged with the language it
  came from, so you can learn several languages in parallel.
- 🔗 **Deep links** — `obsidian://kaakatu?v=…&t=…` opens the Studio at the exact
  timestamp.
- 🧠 **Spaced Repetition** — harvested phrases become flashcards in the
  [Spaced Repetition](https://github.com/st3v3nmw/obsidian-spaced-repetition)
  plugin (SM-2 / FSRS).
- 🀄 **Chinese hover dictionary** — works with
  [PinyinPop](https://github.com/WooP18/Zhongwen-Vault) for tone-colored pinyin
  and CC-CEDICT definitions while you read.
- 🤖 **AI configuration** — bring your own OpenAI / DeepSeek / Claude / local
  model for translation, grammar explanations, story generation, and analysis.
- 📖 **Story generation** — “Write a story” generates a level-constrained story
  (with optional translation and auto-harvested flashcards).
- 📊 **Note analysis** — “Analyze this flashcards note” produces a concise
  “Lang Review” report: duplicates, recurring vocabulary, and an AI summary +
  difficulty rating.
- 📖 **Read any note** *(experimental)* — read a note sentence-by-sentence and
  harvest phrases from it.

## Commands

| Command | What it does |
|---|---|
| Open Kaakatu | Open the video Studio |
| Write a story | Generate a level-constrained AI story |
| Harvest selection as flashcard | Plant the selected text as a flashcard |
| Explain grammar for selection | Insert an AI grammar explanation |
| Analyze this flashcards note | Generate a “Lang Review” report |
| Read this note | Open a note in the reading view *(experimental)* |

## Designed to compose

Kaakatu doesn't reinvent the wheel — it writes plain Markdown and lets your
existing plugins own their domain:

| Concern | Owner |
|---|---|
| Video, transcript, shadowing, harvesting, translation | **Kaakatu** |
| Hover dictionary (editor & reading view) | **PinyinPop** |
| Scheduling, review UI, stats | **Spaced Repetition** |
| AI text generation | **Your key** (OpenAI / DeepSeek / Claude / local) |
| Storage | **Your vault** (Markdown files) |

## How seeds are stored

Each video gets **one note** in your configured folder. Harvested phrases are
appended as flashcards in the Spaced Repetition plugin's Markdown syntax:

```markdown
---
tags:
  - flashcards
videoId: "3Fyj49uxQgM"
title: "Chinese Vlog"
targetLanguage: "Chinese"
url: "https://youtu.be/3Fyj49uxQgM"
---

# Chinese Vlog

## Flashcards

你好吗？
?
How are you?
[▶ 0:42](obsidian://kaakatu?v=3Fyj49uxQgM&t=42)
```

## Settings

| Setting | Default | Description |
|---|---|---|
| Main language | English | Translation target for inline display + card answers |
| Deck tag | `#flashcards` | Tag that marks a note for the Spaced Repetition plugin |
| Seed tags | *(empty)* | Extra hashtags applied to every seed note |
| Notes folder | `Kaakatu` | Where video notes are stored |
| Card format | Multi-line | `phrase / ? / answer` or `phrase::answer` |
| Include source link | On | Append the timestamped deep link to the answer |
| **AI → Provider / Key / Model** | OpenAI | Provider, key (stored in the keychain), and model |
| **AI → feature toggles** | Off | Use AI for translation, grammar, story |

## AI configuration

Kaakatu can use your own AI provider for enhanced features. In
*Settings → Kaakatu → AI*:

1. Pick a **provider**: OpenAI, DeepSeek, Anthropic (Claude), or a local
   OpenAI-compatible server (Ollama / LM Studio).
2. Paste your **API key** — it's stored in the system keychain, never in
   `data.json`.
3. Optionally override the **base URL** and **model**.
4. Click **Test connection** to verify the setup.

Requests go through Obsidian's network layer and stay on your machine — no
third-party server, no telemetry.

## Installation

> Desktop only, Obsidian 1.13.0+.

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

## References & data sources

- **Multilingual dictionary** *(planned — vocabulary pane)* — the offline
  WordNet/OMW dictionaries, the WN-LMF parsing approach, and the
  lookup/stemmer design are drawn from
  [obsidian-multilingual-dictionary](https://github.com/mambucodev/obsidian-multilingual-dictionary)
  by [mambucodev](https://github.com/mambucodev) (MIT).
- **Chinese dictionary data** — [CC-CEDICT](https://cc-cedict.org/) (CC BY-SA 4.0),
  via the same distribution MDBG uses.
- **Pinyin generation** — [pinyin-pro](https://github.com/zh-lx/pinyin-pro) (MIT).

## Author

Created by [Victor Hugo Germano](https://github.com/victorhg).

## License

[MIT + NO CLAUDE License (MITNC-1.0)](https://mitnc.net/license)
([LICENSE](./LICENSE))
