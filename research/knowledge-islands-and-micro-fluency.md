# Knowledge Islands & Micro-Fluency — Shareable Decks for the Obsidian Plugin

**Research** — what Kaakatu's "Knowledge Islands" (and the related "micro-fluency" idea) mean, and how the Obsidian plugin could let users create and share themed decks without a backend or accounts.

*Access date: 2027-01-01*

---

## Overview

Kaakatu's web product is built around a **garden metaphor**, and its most distinctive social idea is **"Shared abundance"**: learners cultivate themed collections called **Knowledge Islands** (`#Travel`, `#Work`, `#Food`) and — if they choose — publish them so *"Public Islands let learners adopt each other's collections"* [^1]. The Obsidian plugin ports the *harvest → spaced-repetition* core but explicitly treats the garden metaphor and community sharing as non-goals for v1 [^2][^3].

This research connects two threads:

1. **Knowledge Islands** are themed folders/tags over harvested phrases — the *organizing + sharing* layer of the garden metaphor [^1][^2].
2. **Micro-fluency** is the pedagogical idea that *automaticity in a narrow, real-world domain* (e.g. "restaurant phrases") is an achievable goal — "you don't always need many thousands of words" — and that **sentence mining** (harvesting phrases from real content) is the key technique to build it [^4].

The conclusion for the plugin: **an "island" is already representable as a tag** (the plugin already writes `#flashcards` + `seedTags`), and a shareable island maps cleanly onto **file-based export/import** — package all cards with a given tag into a Markdown bundle, and let another user drop it into their vault. No backend, no accounts, consistent with the "vault is the database" principle [^3].

---

## Key Concepts

| Concept | Definition |
|---|---|
| **Knowledge Island** | A themed collection of seeds (phrases) by topic — `#Travel`, `#Work`, `#Food`, `#DailyLife`, `#Restaurant Phrases`. A seed can live in several islands at once; on a public garden, islands make the collection browsable [^1][^2]. |
| **Garden metaphor** | Gardener (you) · Garden (your target language) · Fertilizer Ground (YouTube videos) · Seeds (timestamped phrases) · Germinating Bed (inbox for unplanted seeds) · Watering (daily SRS) · Bloom (long-term mastery) [^1]. |
| **Shared abundance** | Kaakatu's belief that "gardens can feed other gardens" — public islands let learners adopt each other's collections [^1]. |
| **Micro-fluency** | Automaticity — using the vocab/grammar you *already have* quickly, with no translation and little effort. You can be "micro-fluent" at 500 / 1,000 / 2,000 words; it's an achievable goal in months, not the distant "10,000-word macro-fluency" [^4]. |
| **Acquisition vs. learning** | Krashen's distinction: "acquisition" (automatic, unconscious) vs. theoretical "learning". Micro-fluency ≈ acquisition; it comes from predictive brain networks, not memorized rules [^4]. |
| **Sentence mining** | Harvesting phrases from real, interesting content and reviewing them — the exact loop the plugin automates, and the technique the micro-fluency author cites as central [^4]. |
| **Deck sharing (Anki)** | The reference model: a public directory (AnkiWeb shared decks) + private `.apkg` export. Scheduling is **not** shared — a downloaded deck starts fresh for each learner [^5][^6]. |

---

## Findings

### 1. Knowledge Islands are themed collections over harvested phrases — i.e. tags

Kaakatu's own docs define an island as *"a themed folder inside your garden, like 'Daily Vlog' or 'Restaurant Phrases'"* that *"holds related seeds, so review stays on one topic instead of one long random list."* A seed can belong to several islands at once, and islands are what make a *public* garden browsable by other learners [^2].

In Obsidian, this maps one-to-one onto **tags** (or folders). The plugin already writes a deck tag (`#flashcards`) plus optional `seedTags` (`chinese, listening`) onto every harvested note [^3]. So the *data model for islands already exists* — an island is just a tag, and "which seeds are in my `#travel` island?" is already answerable by the Spaced Repetition plugin's deck-by-tag review and by the Vault-health "By tag" breakdown. What's missing is (a) a first-class "island" concept in the UI, and (b) any way to **share** an island.

### 2. Micro-fluency is the pedagogical why — islands are micro-fluency domains

Duncan Parrish's micro-fluency essay argues that fluency should be pursued in **achievable slices**, not as a single distant mountain: *"it's often better to have micro-fluency at a few hundred words than a poor command of thousands."* Automaticity is the goal, and it is built by *extensive + intensive* listening/reading and **sentence mining** — repeatedly harvesting and reviewing phrases from real content [^4].

Each Knowledge Island is, in effect, a **micro-fluency domain**: "Restaurant Phrases" = automaticity in ordering food; "Travel" = automaticity in transit interactions. This gives the island concept real pedagogical weight rather than being pure gamification — and it suggests the plugin's value prop: *help users reach micro-fluency in the specific domains they actually consume* (their YouTube channels), one themed island at a time.

### 3. How decks are shared today (Anki and Obsidian)

**Anki** is the established reference [^5][^6]:
- **Public directory** — AnkiWeb's "shared decks" (upload via the Share button; others browse/download). Good for reach, public by nature.
- **Private `.apkg`** — export a deck to a single file and hand it to a study group.
- **Scheduling is stripped** — a downloaded deck imports as *new* cards; the recipient's review history is their own (so you don't inherit the author's schedule or "mess up" anyone's stats).

**Obsidian** has no first-party "share a deck" for its SRS plugins. The three relevant plugins — **Decks** (FSRS, tag `#decks`), **Flashcards** (writes into Anki), and **Flashcard Studio** — each schedule or sync cards, but none offer a publish/fork feature [^7]. Sharing in Obsidian today means **Obsidian Publish** (paid, publishes notes), **Git/GitHub** (manual), or **file export** (Markdown/CSV/JSON).

### 4. A shareable "Knowledge Island" in a no-backend plugin

The plugin's PRD is explicit: **no backend, no accounts, the vault is the database** [^3]. So a hosted "community feed" (Kaakatu's `/community`) is out of scope. But a **file-based island exchange** is natural and cheap, because cards are already plain Markdown + tags:

- **Export island** — choose a tag (e.g. `#travel`), and package every note carrying it into a self-contained bundle (a folder, a single Markdown file, or a `.zip`). Include audio embeds (`![[tts_*.mp3]]`) so cards keep their sound.
- **Import / "fork" island** — drop the bundle into the vault; the recipient's notes arrive with the island tag so they immediately review in that theme. SRS scheduling starts fresh (the Anki precedent — don't carry the author's schedule).
- **Interchange formats** — Markdown folder is the most Obsidian-native; TSV/`.apkg` would target Anki users; JSON would be a lossless "Kaakatu island" format. Kaakatu's own web export already offers Anki TSV + Markdown, with `.apkg` on its roadmap [^2].

This reuses the existing "Deck export" backlog item and extends it with the island/theme framing. The heavy lift is small: tag-scoped selection + bundling attachments + a tiny import command.

### 5. Trade-offs and open questions

| Decision | Options | Lean |
|---|---|---|
| Island primitive | tag vs. folder vs. explicit frontmatter `island:` | **tag** (already used; a seed can be in several islands) |
| Sharing transport | hosted community vs. file bundle | **file bundle** (no backend) |
| Interchange format | Markdown folder / single `.md` / TSV / `.apkg` / JSON | **Markdown folder** first, `.apkg` later |
| Scheduling on import | keep author's schedule vs. reset | **reset** (Anki precedent) |
| Attachments | strip vs. bundle audio | **bundle** (or warn if missing) |
| Germinating Bed | inbox note vs. "save seed without planting" | an `Inbox`/bed note (separate, lower priority) |

---

## References

[^1]: *Ka'aKatu — About* — the garden metaphor, Knowledge Islands, and "Shared abundance" ("Public Islands let learners adopt each other's collections"). https://kaakatu.com/about — **High** (primary product source). Accessed 2027-01-01.

[^2]: *Ka'aKatu — Help Center* — definitions of Knowledge Islands, Germinating Bed, Watering, public gardens/community, and Export Garden (Anki TSV / Markdown; `.apkg` on roadmap). https://kaakatu.com/help — **High** (primary product source). Accessed 2027-01-01.

[^3]: *PRD — Kaakatu — Language Garden Studio (Obsidian plugin)* — "No backend, no accounts — the vault is the database"; garden metaphor and Knowledge Islands listed as v1 non-goals. (local file, this repo) — **High** (primary). Accessed 2027-01-01.

[^4]: Parrish, Duncan — *What is Micro-Fluency and Why Should You Aim for It?*. I'm Learning Mandarin. https://imlearningmandarin.com/what-is-micro-fluency-and-why-should-you-aim-for-it/ — **Medium/High** (practitioner guest post; defines micro-fluency/automaticity, sentence mining). Accessed 2027-01-01.

[^5]: *Anki Docs — Sharing Decks Publicly* — AnkiWeb shared-deck directory and update/delete flow. https://docs.ankiweb.net/manual/contrib — **High** (official docs). Accessed 2027-01-01.

[^6]: *How to Share a Flashcard Deck With Your Study Group* — Jambo Cards blog. https://jambo.cards/blog/how-to-share-a-flashcard-deck — **Medium** (clear summary of shared directory vs. private `.apkg`, scheduling not shared). Accessed 2027-01-01.

[^7]: *Obsidian community plugins — Decks / Flashcards / Flashcard Studio* — the main SRS plugins; none offer deck publishing/forking. https://community.obsidian.md/plugins/decks · https://community.obsidian.md/plugins/flashcards-obsidian · https://community.obsidian.md/plugins/flashcard-studio — **High** (plugin directory). Accessed 2027-01-01.

---

## Directions

**Open questions to resolve before building:**

1. **Island primitive.** Confirm islands = tags (not folders, not new frontmatter). A tag lets a seed live in several islands and already drives SR deck review and the Vault-health "By tag" view.
2. **Bundle format.** Markdown folder vs. single `.md` vs. JSON vs. `.apkg` for v1. (Recommend: Markdown folder with a manifest + audio; `.apkg` later.)
3. **Attachment handling.** How to bundle `![[tts_*.mp3]]` (and images) so imported cards keep working; or warn/omit.
4. **Scheduling on import.** Confirm the Anki precedent (reset scheduling) vs. carrying it — reset is simpler and correct (each learner's schedule is personal).
5. **Germinating Bed.** Whether a "save seed without planting" inbox is a prerequisite for islands or a separate feature.

**Recommended next steps (v1 scope):**

1. **"Export island"** — command/settings: pick a tag, write all notes carrying it (+ their audio embeds) into a dated folder under the vault (or a `.zip`), with a small manifest (tag, language, count, date).
2. **"Import island"** — pick a bundle, copy notes into the vault (preserving the island tag), stripping any `<!--SR:...-->` scheduling comments so imported cards start fresh.
3. **Island view** — surface islands (distinct non-deck tags) as a list with card counts, reusing the Vault-health "By tag" aggregation, so "how many phrases do I have in #travel?" is one click.
4. **Germinating Bed** (later) — an inbox note where harvested seeds land before being tagged into an island.
5. Update `BACKLOG.md` + `MEMORY.md`; keep the web app's hosted community/`/community` feed explicitly out of scope (no backend).
