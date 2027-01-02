# Main Vault — Scale & Correctness Hardening

Prepare Kaakatu to connect to a large main vault (~3,000+ flashcards, a year of
SRS history, and lots of non-flashcard content) without slow scans, false
positives, or data loss.

*Draft: 2027-01-01*

---

## Goal

Make the three vault-scanning features (Vault health, SRS analysis, duplicate
detection, audio playlist) **fast and accurate on a big vault** — and make the
audio cache **never delete permanent card audio** — before recommending the
plugin for a primary vault.

## Why (current behaviour at scale)

| # | Problem | Where | Effect on a big vault |
|---|---|---|---|
| 1 | Scans **every `.md` file** in the vault, and Vault health reads them **3× per run** | `src/health.ts`, `src/analyze.ts`, `src/srs.ts` | 9,000 file reads per health refresh |
| 2 | `HealthView` re-scans the vault on **every** `modify`/`create`/`delete`/`rename` (2s debounce) | `src/health-view.ts` | Health tab open ⇒ full vault scan while you grade cards |
| 3 | `collectPhrases` uses uncached `vault.read()` on every file | `src/listen.ts` | Slow playlist open |
| 4 | `parseFrontLines` matches `::` / `==` / bare `?` in **any** note | `src/analyze.ts` | Dataview fields + `==highlight==` + paragraphs pollute Duplicates / Never-reviewed / `#(untagged)` |
| 5 | `enforceAudioCap` evicts oldest files in the **card audio folder** | `src/tts.ts` | ~50 MB cap silently deletes your oldest cards' audio, breaking embeds |
| 6 | `YYYY-MM-DD` parsed as UTC, compared to local midnight | `src/srs.ts` `daysOverdue` | UTC-3 ⇒ "due today" counted as overdue |
| 7 | SM-2 comments carry no `lapses` | `src/srs.ts` | Leeches under-report for SM-2 (pre-FSRS) cards |
| 8 | `cleanFront` deletes the cloze word, keeps only punctuation | `src/analyze.ts` | Pure-cloze cards hidden; vocab counts wrong |
| 9 | Tables capped at 100/200/60 with no "showing X of N" | `src/health-view.ts`, `src/health.ts` | Silent truncation at 3k cards |
| 10 | `isKaakatuReport` skips **any** folder named `Analysis` | `src/analyze.ts` | A real `Work/Analysis/` folder gets ignored |
| 11 | AI summary/difficulty sends all fronts | `src/main.ts`, `src/ai.ts` | Context blowout / token waste on 500+ card notes |

## Proposed improvements

### A. Filter scans to flashcard notes only (highest leverage)

Filter the candidate set in `analyzeVaultHealth`, `findCollectionDuplicates`,
`analyzeSrsCollection`, and `collectPhrases` to notes that actually contain
flashcards, using `app.metadataCache.getFileCache(file)?.frontmatter?.tags`
(**zero file reads**):

- Keep a note if its frontmatter tags include the deck tag (`#flashcards`,
  normalized, from `settings.deckTag`).
- Also keep notes under `settings.notesFolder` (Kaakatu's own output).
- Optional: additionally keep notes containing `<!--SR:` (the Spaced
  Repetition marker) for decks that use a custom flashcard tag — accept one
  extra `cachedRead` only for those.

This one change fixes #1 (read ~80–95% fewer files), #4 (no more Dataview /
highlight false positives), and most of #2 (scans become cheap enough to keep
the auto-refresh). It requires threading `app` (or `metadataCache`) into the
currently `vault`-only functions.

### B. Collapse Vault health's 3× pass into 1 pass

`analyzeVaultHealth` currently calls `analyzeSrsCollection` +
`findCollectionDuplicates` + its own loop. After A, refactor so a single loop
over the filtered files computes SRS stats, duplicate keys, tags, and
vocabulary together. Lower priority once A lands.

### C. Gate / pause the Health auto-refresh

Keep the live refresh, but make it cheap and controllable:

- Refresh only when a **flashcard** note changes (check the changed file's
  `metadataCache` tags in the event handler).
- Add a **Pause** toggle to the header, and skip refresh while paused or while
  the view isn't visible.

### D. Stop evicting permanent card audio

Split the two uses of the TTS cache:

- **Card audio** (`audioFolder`, embedded `![[tts_*.mp3]]`) → never evict; the
  cap should warn, not delete (or `0` = unlimited).
- **Playlist/read-aloud cache** (`.kaakatu-tts/` plugin dir) → keep the
  size-capped oldest-first eviction.

### E. Accuracy fixes

1. **`daysOverdue`** — parse `YYYY-MM-DD` as *local* date (split on `-`, build
   `new Date(y, m-1, d)`) so "due today" is not counted overdue.
2. **`cleanFront`** — remove the `==`/`^[...]` *markers* but keep the inner
   word (replace `==x==` with `x`), so cloze cards stay visible and contribute
   to vocabulary.
3. **Cap indicators** — append `_showing X of N_` under every capped table in
   both the view and the snapshot.
4. **`isKaakatuReport`** — scope the `Analysis` check to
   `<notesFolder>/Analysis/` (or the known report filenames only), not any
   folder named `Analysis`.
5. **AI sampling** — pass at most ~150 fronts to `aiSummarizeCards` /
   `aiAssessDifficulty`, with a `_…and N more_` note.
6. **Leeches for SM-2** — treat `ease < 160` as the SM-2 leech proxy (already
   surfaced as "low ease"); document that SM-2 has no lapse count.

## Implementation order

1. **A** (metadataCache tag filter) — biggest win, unblocks everything.
2. **D** (audio eviction split) — the only data-loss risk; do early.
3. **E1–E4** (timezone, cloze, caps, report-folder scope) — small, makes the
   numbers trustworthy.
4. **C** (pause/gate auto-refresh) — comfort while reviewing.
5. **B** (single pass) — final perf polish.
6. **E5, E6** — AI sampling + SM-2 leech note.

## Open questions

1. **Custom flashcard tags.** If the main vault's Spaced Repetition uses a tag
   other than `#flashcards`, should Kaakatu read the SR plugin's
   `flashcardTags` from its `data.json`, or expose a "scan these extra tags"
   setting? (Proposal: read SR's `data.json` setting, fall back to
   `deckTag`.)
2. **Audio cap behaviour.** Warn-and-never-evict vs. `0 = unlimited` vs. move
   old card audio to an `_inactive/` subfolder instead of deleting?
3. **Auto-refresh scope.** Keep it live-but-gated (C), or make the Health tab
   refresh on-demand only with a manual button? (Proposal: live, gated, with
   pause.)

## Acceptance criteria

- Opening Vault health on a 3,000-note vault reads only flashcard notes and
  finishes in ~1–2 s.
- A note full of Dataview fields and `==highlights==` (untagged) produces zero
  Duplicates / Never-reviewed entries.
- Grading cards in Spaced Repetition while Health is open does not trigger a
  full-vault rescan.
- Attaching audio to cards never deletes an older card's audio file.
- A card due today is reported "due", not "overdue", in UTC-3.
- Every capped table says how many rows it is showing.
