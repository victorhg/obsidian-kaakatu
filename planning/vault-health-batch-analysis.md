# Vault Health — Batch Analysis Plan

**How are my cards looking?** A single, vault-wide view of deck health that
answers the burnout question across *all* files, not one note.

*Draft: 2027-01-01*

---

## Goal

Today we can answer "how is this one note looking?" (`Analyze this flashcards
note`) and we can dump raw SRS scheduling data vault-wide (`SRS Report.md`).
What's missing is the thing the user actually asks: **"how are my cards
looking?"** — one place that merges every burnout/health signal (review load,
struggling cards, duplication, staleness, coverage) into a single readable
verdict, recomputed on demand and (later) live.

## Current state

| Piece | Where | Covers |
|---|---|---|
| Card-front parsing (single-line, cloze, multi-line `?`/`??`) | `src/analyze.ts` `parseFronts` | all card formats |
| Cross-note duplicate scan (exact + normalized) | `src/analyze.ts` `findCollectionDuplicates` | whole vault |
| SRS scheduling parse (SM-2 + FSRS, note + card level) | `src/srs.ts` | whole vault |
| SRS aggregation (due/overdue/leeches/low-ease/per-note) | `src/srs.ts` `analyzeSrsCollection` | whole vault |
| `SRS Report.md` (markdown snapshot) | `src/srs.ts` `saveSrsReport` | static |
| Custom views (pattern to reuse) | `src/vocab.ts`, `src/read.ts`, `src/view.ts` | `ItemView` |

So the *parsers already scan the whole vault* — the gap is not "can we batch
scan" but **"the results are split across two static reports and don't tell a
combined story, don't break down by deck, don't flag staleness, and can't be
watched over time."**

## Proposed solution

A **Vault Health** feature with one data model and three escalating surfaces:

```
VaultHealth (single computed snapshot)
├── scope          notes scanned / scheduled / cards total
├── decks[]        per-deck: notes, cards, due, overdue, leeches, lowEase
├── review         due, overdue, new, projectedMinPerDay
├── struggling[]   leeches + ease-hell cards (unified "hard card" list)
├── bloat[]        exact/near duplicates + never-reviewed/stale cards
└── coverage       recurring vocabulary across the whole collection
```

**Three surfaces, same model:**

1. **`Vault Health.md`** — one command merges the existing two reports, adds
   deck breakdown + stale detection + collection-wide vocabulary, and leads
   with a human-readable verdict line (e.g. *"197 cards · 4 due · 110 ease-hell ·
   2 duplicate groups — deck is bloated but not overloaded"*).
2. **Health dashboard view** (an `ItemView`, like `VocabView`) — the same
   numbers rendered live, with rows that deep-link to the offending notes.
3. **History & trends** — persist a snapshot per run into `data.json` (the
   `listenStats` pattern) so we can show deltas ("+40 due since last week",
   "leeches up 3").

Recommendation: land **1 first** (reuses everything we have, immediate value),
then **2**, then **3**. Each phase is shippable independently.

## Metrics & sources

| Metric | Source | Burnout signal |
|---|---|---|
| Cards / notes total | `parseFronts` count + file count | collection size |
| **Deck breakdown** | frontmatter `tags` (deck tag + seed tags) | organization; find the hot deck |
| Due / overdue / new | `analyzeSrsCollection` | review load now |
| **Projected min/day** | `cardsDue × secondsPerCard` (config, default ~10 s) | the "time cost" threshold from the research |
| Leeches | FSRS `lapses ≥ 8` | struggling cards |
| Ease-hell | ease < 160 (SM-2) / difficulty ≥ 8.2 (FSRS) | struggling cards |
| Duplicates / near-dupes | `findCollectionDuplicates` | bloat |
| **Never-reviewed / stale** | `isNew` + file `mtime` older than N days | bloat |
| **Recurring vocabulary** | n-gram across all fronts (today it's single-note) | coverage |

New vs. today: deck breakdown, projected time, stale detection, collection-wide
vocabulary, and the merged verdict — all thin layers over existing parsers.

## Phased implementation

**Phase 1 — `Vault Health.md` report (markdown).**
- New `src/health.ts`: `analyzeVaultHealth(vault)` calls the existing
  `analyzeSrsCollection` + `findCollectionDuplicates`, adds deck breakdown
  (group notes by frontmatter `tags`), stale detection (`isNew` + `mtime`),
  collection-wide recurring vocabulary (promote the n-gram helper out of
  `analyze.ts`), and a `verdict` string.
- `buildVaultHealthNote()` + `saveVaultHealth()` → `Analysis/Vault Health.md`.
- New command **"Vault health"**; keep the existing two commands as-is.
- *Success:* one command, one document, all five signal groups present.

**Phase 2 — Health dashboard view (live).**
- New `src/health-view.ts` `ItemView` (`VIEW_TYPE_HEALTH`), reusing the
  `VocabView` scaffold (ribbon icon + command + view registration).
- Renders the same `VaultHealth` model; rows link to notes
  (`[[note]]` / `openFile`); refresh button + auto-refresh on
  `vault.on("modify"|"delete"|"rename")` (debounced).
- *Success:* no command needed to "see how cards are looking"; it updates live.

**Phase 3 — History & trends.**
- Persist `healthHistory[]` (timestamp + compact counters) into `data.json`
  beside `listenStats`; render a small sparkline/delta in the dashboard and a
  `## Trends` section in the report.
- *Success:* "am I getting worse or better?" is answerable, not just "how bad
  is it now."

## Open questions

1. **Deck definition.** "Deck" for the breakdown = the `#flashcards` tag only,
   or each distinct seed tag as its own deck? (Proposal: primary deck tag +
   optional seed-tag sub-grouping, matching how the SR plugin treats decks.)
2. **Stale threshold.** What counts as "never reviewed / stale" — cards with
   no `sr-*` data, or cards unreviewed for N days? (Proposal: both, with N =
   30 configurable.)
3. **Seconds-per-card for projected time.** Default 10 s (the research's
   assumption) or read from SR stats? (Proposal: a setting, default 10.)
4. **Live dashboard vs static report priority.** Phase 2 is more work; confirm
   it's wanted before building, or ship Phase 1 and decide after.

## Recommended next step

Ship **Phase 1** (`src/health.ts` + "Vault health" command). It's a thin merge
of code we already have, and it directly answers "how are my cards looking?"
in one document. Then decide on the live dashboard (Phase 2) based on whether
the static report feels like enough.
