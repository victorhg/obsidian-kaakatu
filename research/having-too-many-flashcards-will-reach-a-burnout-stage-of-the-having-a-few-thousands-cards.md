# Flashcard Burnout & Collection Reduction

**Research & feature analysis** — how Anki users detect being on a "burnout route," and the concrete techniques (and tools) for reducing the number of flashcards without losing what matters.

*Access date: 2027-01-01*

---

## Overview

**Burnout in spaced repetition is usually a configuration and hygiene problem, not a willpower problem.** The canonical failure mode is the "Anki death spiral": a learner adds 50+ cards a day, skips a day or two, returns to a wall of hundreds of overdue reviews, gets discouraged, skips more days, and quits [^9]. The community's consistent finding is that the *number* of cards is the primary driver of abandonment — "too many cards" and "too long cards" are the two reasons most people never form a long-term habit [^9].

The relevant insight for Kaakatu is that **a few thousand cards is not inherently a problem — it is the *wrong* few thousand cards that burn people out.** A deck that grows unbounded with low-frequency, duplicated, or poorly-formulated items taxes every future review session, while pruning the hardest ~10% and the dead weight can buy back a disproportionate amount of study time [^2][^10]. The productive framing is therefore not "stop adding cards" but "make the collection continuously cheaper to maintain": detect duplicates, surface leeches, prune by frequency/value, and reorganize so review effort tracks comprehension value [^10][^2].

---

## Key Concepts

| Concept | Definition |
|---|---|
| **Death spiral** | Adding many new cards → missing days → overdue pile grows → discouragement → more missed days → abandonment. Prevented primarily by capping daily new/review counts [^9]. |
| **Backlog / overdue pile** | Due reviews not yet answered. Reviews don't expire; they accumulate until answered. Anki's daily "Maximum reviews/day" hides — but does not clear — them [^11][^6]. |
| **Leech** | A card that keeps being forgotten after graduating. Anki counts *lapses* (a fail after the card entered review mode); at 8 lapses it tags the note `leech` and suspends it. Threshold and action are configurable [^4]. |
| **Ease hell** | Repeatedly failing a card lowers its ease multiplier, so it reappears more and more often — a spiral of repetition on specific words [^10]. |
| **Desired retention (FSRS)** | The probability-of-recall target Anki schedules toward (default 90%). Raising it shortens intervals and sharply increases review volume; above ~97% the workload can be overwhelming [^5][^13]. |
| **CMRR / optimal retention** | "Compute Minimum Recommended Retention" — the desired-retention value that minimizes workload-per-knowledge. Below it you forget and relearn too much; above it you review too often [^13]. |
| **Pruning** | Deliberately removing (suspending or deleting) low-value cards — leeches, rare words, duplicates, material you no longer care about [^2][^10]. |
| **Suspend vs. delete** | Suspend = reversible parking (card keeps its history, hidden from review until unsuspended); delete = permanent. The community default is "suspend first, delete on reflection" [^6][^3]. |
| **Note vs. card** | A note holds fields; a note type generates one or more cards. Duplicate *notes* and duplicate *cards* are different problems, and most dedup tools operate at the note level across note types/decks [^3][^14]. |
| **Frequency filter** | Pruning rule of thumb: the top ~1,000–5,000 words of a language unlock most of the comprehension in real content; low-frequency words cost the same review time for a fraction of the benefit [^10]. |

---

## Findings

### 1. How users detect they are on a "burnout route" — the warning signs

There is no universal "too many" card count; the useful threshold is time cost, not a number. The medical-student guidance is explicit: "You have too many reviews when their honest time cost repeatedly displaces required learning" [^11]. But practitioners agree on a consistent set of *signals*, both quantitative and emotional [^11][^9][^2]:

**Quantitative (from Anki's built-in stats):**

- **Retention drops below ~80%** while you keep up the pace — a sign of reviewing too fast or adding too fast [^11].
- **Mature retention far below desired retention.** FSRS responds to a gap (e.g. 82% actual vs. 90% target) by scheduling cards more frequently, which raises load until the target is met or lowered [^12].
- **A long tail of low-ease / high-difficulty cards** — the "leech signature." Low ease (e.g. `prop:ease<1.6`) marks cards that cost the most review time per unit of knowledge [^2][^9].
- **Review minutes dominated by "reviews" vs. "learning"** — if the time graph is all reviews and no new learning, load (too many new cards) rather than friction is primary [^11].
- **A daily review cap that is below your real load.** Anki's "Maximum reviews/day" hides cards without clearing them; if the congratulations screen keeps saying reviews were hidden, the pile is growing invisibly [^11][^7].

**Emotional / behavioral (often earlier and more reliable):**

- **Dreading opening the app** — psychological resistance is an early warning [^11].
- **Hitting "Again" reflexively** — a sign of cognitive fatigue, not genuine forgetting [^11].
- **Recognition substituting for recall** — grading a card "Good" because you recognized it (not produced it) feeds the scheduler a false success and lengthens intervals past the real forgetting point [^9].
- **Skipping 2+ days in a row** — the backlog has already become unsustainable [^11].
- **Reviews take ~2× longer than usual** — mental fatigue compounds review time [^11].

A hard week is normal; the burnout route is structural. J-Compass frames the dividing line crisply: burnout is "when the maintenance cost of the deck outgrows its learning return," which is *measurable* under FSRS — most of a session spent defending a retention target the learner never consciously chose [^9].

### 2. How the number of flashcards can actually be reduced

The community converges on a small set of levers, in rough priority order. The key conceptual shift: **pruning is not failure — it is the highest-leverage maintenance action available** [^2][^10].

**a) Cull leeches and low-ease cards.** Anki already flags leeches at 8 lapses (tag + suspend) [^4]. Practitioners recommend *lowering* the threshold to 4–6 lapses so problem cards surface before they rot through many sessions, and *processing* them weekly rather than letting them accumulate [^2][^9]. The decision framework for a flagged leech keys the disposition to root cause [^2]:

1. Is there an obvious reason (unclear wording, violates "one fact per card")? → **reformulate** it.
2. Missing context or memory interference with a similar card? → **add a supporting/disambiguating card**.
3. Asking the wrong question? → **reframe** it.
4. Non-critical? → **delete** it.
5. Valuable but no capacity now? → **suspend** it.
6. Critical and urgent? → **build a mnemonic**.

The efficiency math is the headline claim: SuperMemo's theory page finds that **removing the most difficult 10% of material can improve learning efficiency by up to 300%** — three times the material in the same time. Bjornstad notes the exact figure targets SM-11 and may not transfer exactly to Anki, but the qualitative point ("deleting the hardest material and adding average-difficulty material lets you learn more") is unassailable for any functional SRS [^2].

**b) Prune by word frequency.** For language learners specifically, the single highest-leverage rule is the frequency filter: keep the top ~1,000–5,000 words, and suspend/delete rare words that won't recur in your actual immersion ("words from a historical drama you'll never watch again") [^10]. FrequencyMan is the canonical add-on that sorts new cards by word-frequency lists so low-value words never enter the review queue in the first place [^15].

**c) Stop the bleed at the source.** Pause new cards (set new/day to 0) while behind; the manual is explicit that introducing new cards while behind "can make the backlog worse" [^5][^7]. A long-run sustainable setup is ~5–10 new cards/day (yielding a mature load of ~50–100 reviews/day), and only adding cards that pass a frequency check or recur in your own immersion [^10]. The ratio rule of thumb is dramatic: consistently learning 20 new cards/day tends to produce ~200 reviews/day once the deck matures [^11].

**d) Clear the backlog without resetting.** Resetting a deck because you're behind is "the worst possible thing you can do" — you still remember many cards and would waste weeks re-clicking "Easy" on them [^1][^7]. The principled recovery is: back up → stop new cards → build an overdue filtered deck (`is:due prop:due<=-7`) → do today's due cards plus a fixed extra batch each day (e.g. 100) sorted by *relative overdueness* (SM-2) or *ascending retrievability* (FSRS) so the most-forgotten cards come first [^7]. The math is simple and motivating: `days = overdue ÷ extra-per-day` (1,000 overdue at 100/day = 10 days) [^7].

**e) Reduce desired retention.** This is the fastest single-knob lever. Lowering FSRS "Desired Retention" (default 90%) lengthens intervals and drops review volume; the manual states plainly that "higher retention leads to shorter intervals and more reviews per day," and that above 90% workload climbs quickly [^5][^13]. FSRS can even *compute* the optimal retention (CMRR) that minimizes workload per unit of knowledge retained [^13].

**f) Recurring hygiene.** A maintenance cadence — daily (mark/edit bad cards), weekly (process leeches via `tag:leech`), monthly (find `added:60 prop:lapses>2`, delete empty cards, back up), twice-yearly (re-evaluate note types and whether you still care about whole categories) — keeps cruft from accumulating [^3].

### 3. Tools for analyzing, deduplicating, and reorganizing collections

Anki's **built-in duplicate detection only checks the first field within a single note type** [^14][^16]. This is a known gap that a whole ecosystem of add-ons fills — and it maps directly onto what Kaakatu would need to analyze its own seed notes:

| Add-on | What it does | Key capability |
|---|---|---|
| **Advanced Duplicate Finder** (AnkiWeb 2002896701) | Cross-deck, cross-note-type duplicate detection; compares multiple fields or two specific fields | Vocabulary mining / overlapping decks; tag, move, ignore, delete with Undo [^14] |
| **Note-Comparer-Anki** | Groups notes by deck/note type/tag, compares fields or manual conditions across groups | Pairwise field comparison across arbitrary groups [^16] |
| **Multi-Field Duplicate Remover** (1203306800) | Finds/removes duplicates across note types by a custom combination of fields | Cross-note-type matching with field mapping [^17] |
| **Deck Deduper** (906103182) | Single-field duplicate finder; keeps first, deletes rest | Simple, exact-match only, must back up first [^18] |
| **Automated Duplicate Remover** (141390688) | Configurable "keep" rule (oldest/newest/longest interval) before deleting | Keeps the most-mature card among duplicates [^19] |
| **FrequencyMan** | Sorts new cards by 50+ word-frequency lists and familiarity | Prevents low-value words entering review [^15] |

The common design patterns worth copying: (1) **scans are read-only** — tagging/deleting are explicit, confirmed actions that support Undo; (2) **"keep" rules** (oldest/newest/longest interval) decide *which* duplicate survives rather than deleting blindly; (3) **field mapping** lets the user define what "same" means across note types; and (4) **back-up-first** is mandatory before any bulk delete [^14][^18][^19].

### 4. Trade-offs of aggressive reduction

- **Suspend vs. delete.** Suspension preserves history and is reversible; deletion is final. The safe default (and Anki's own leech default) is suspend-first [^6][^3]. Export-to-backup before any large prune removes the psychological barrier to deleting [^3][^10].
- **Pruning sacrifices coverage for efficiency.** Deleting the hardest 10% means losing some genuinely-important-but-hard items. Bjornstad's mitigation is to tag critical cards `Critical` so they're excluded from mass deletions [^2].
- **Lowering retention trades recall for workload.** Dropping desired retention from 90% → 80% cuts reviews but means ~20% of due cards will be forgotten and relearned. This is the *right* trade when you're drowning, but it is a real trade [^13][^12].
- **Deleting mature cards is permanent but usually cheap to reverse.** A mature card you can answer instantly costs almost nothing to review and may be worth keeping; the expensive cards are the *unstable* ones (low ease, high lapses), not necessarily the old ones [^2][^9].
- **The "hoarding trap" is emotional, not rational.** "Deleting cards feels like failure" is the stated reason decks grow unbounded — but keeping dead weight taxes every future session [^10]. The concrete deletion test reframes it: *"Will I be kicking myself if I can't remember this later and know I deleted the card?"* If no, delete [^2][^9].
- **Reduction is a one-time vs. ongoing distinction.** Backlog-clearing is a one-time project; the durable win is *structural* — caps and hygiene habits that make overload impossible in the first place [^7][^10].

### 5. What this means for Kaakatu (phrase-harvesting from YouTube)

Kaakatu's situation is a specific, tractable case of the general problem. It harvests phrases from YouTube videos into `obsidian-spaced-repetition`-format seed notes (`src/cards.ts`), and its users face the same thousands-of-cards wall. But Kaakatu has two advantages: it *knows the provenance* of every card (which video, which phrase, which timestamp), and the SRS metadata (due date, ease, lapses) already lives in the note frontmatter that `obsidian-spaced-repetition` maintains.

Concrete feature directions, mapped to the findings above:

1. **Duplicate & near-duplicate detection (the highest-value "rearrange/reduce" feature).** The Anki ecosystem proves the pattern (read-only scan → explicit confirmed merge/delete with "keep" rules). For Kaakatu, near-duplicates are *structural*: the same phrase re-harvested from multiple videos, or two phrases that differ only by punctuation/capitalization. A "collection audit" view that clusters similar phrases (normalized by lowercasing, stripping diacritics, and fuzzy string/embedding distance) and lets the user merge or delete would attack the #1 cause of bloat [^14][^16][^17].
2. **Leech surfacing from SRS metadata.** Kaakatu doesn't schedule reviews itself, but it can read the `obsidian-spaced-repetition` frontmatter (lapses / ease / due) on each seed note and surface a "struggling cards" list (e.g. lapses ≥ N, or low ease) with the reformulate/suspend/delete decision flow [^2][^4]. This is the leech-detection idea applied to Markdown seeds.
3. **Frequency-based pruning recommendations.** Since Kaakatu already targets specific languages (pinyin-pro, CC-CEDICT work is planned), a frequency list could flag harvested phrases whose words fall outside the top ~5k, recommending suspension [^10][^15].
4. **Deck health dashboard (the "burnout route" detector).** Surface the warning signs from Finding 1 directly: review-load trend, overdue count, mature-retention estimate, leech count, duplication rate, and a "cards never reviewed / stale" list. The single most useful number is *time cost*: projected minutes/day of reviews vs. a user-set budget [^11][^7].
5. **Source-aware reorganization.** Because every seed knows its source video, Kaakatu can group/merge by video, detect "orphaned" seeds whose video was deleted, and offer bulk suspend/delete by source ("rare words from a video I'll never rewatch") — the frequency filter applied at the *source* level [^10].

The guiding principle from the research: **make the collection cheaper to maintain, continuously, rather than treating reduction as a one-time cleanup.** Read-only analysis with explicit, undoable, back-up-first mutations — and "suspend first, delete on reflection" as the default disposition — should carry straight over from the Anki add-on ecosystem to Kaakatu's seed notes [^3][^14].

---

## References

[^1]: Bjornstad, Soren — *Catching Up On Your Anki Reviews*. Control-Alt-Backspace. https://controlaltbackspace.org/catch-up/ — **High** (authoritative practitioner; author of the leech/maintenance series). Accessed 2027-01-01.

[^2]: Bjornstad, Soren — *Dealing with Leeches*. Control-Alt-Backspace. https://controlaltbackspace.org/leech/ — **High** (six-step leech framework; 300% efficiency figure). Accessed 2027-01-01.

[^3]: Bjornstad, Soren — *Maintaining Your Collection*. Control-Alt-Backspace. https://controlaltbackspace.org/maintaining-cards/ — **High** (daily/weekly/monthly hygiene cadence; note-type merging). Accessed 2027-01-01.

[^4]: Anki Manual — *Leeches*. https://docs.ankiweb.net/leeches.html — **High** (official docs; 8-lapse threshold, tag+suspend, re-warn at half threshold). Accessed 2027-01-01.

[^5]: Anki Manual — *Deck Options*. https://docs.ankiweb.net/deck-options.html — **High** (official docs; new-card/review limits; desired retention). Accessed 2027-01-01.

[^6]: Anki Manual — *Studying* (suspending, burying, falling behind). https://docs.ankiweb.net/studying.html — **High** (official docs). Accessed 2027-01-01.

[^7]: Fluent by Accident — *Anki Backlog: How to Clear Overdue Reviews Without Burnout*. https://fluentbyaccident.com/blog/anki-backlog/ — **Medium/High** (step-by-step verified against Anki 26.09; backlog math and cap-trap worked example). Accessed 2027-01-01.

[^8]: Anki FAQ — *Resetting progress in a deck*. https://docs.ankiweb.net/faqs/resetting-progress-in-a-deck — **High** (official; "worst possible thing you can do"). Accessed 2027-01-01.

[^9]: J-Compass — *When SRS Becomes Counterproductive*. https://j-compass.com/docs/japanese-learning/study-methodology/spaced-repetition/srs-burnout — **Medium/High** (heavily cites the Anki manual; three-symptom model; recognition-vs-recall). Accessed 2027-01-01.

[^10]: Metheus Blog — *How to Fix Anki Overload: Pruning, Limits & SRS Management*. https://metheus.app/blog/guides/fixing-anki-overload — **Medium** (vendor blog; clear frequency-filter and calibration guidance). Accessed 2027-01-01.

[^11]: AnkiQuiz — *How Many Anki Reviews per Day Is Too Many?*. https://www.ankiquiz.com/blog/how-many-anki-reviews-per-day-medical-school — **Low/Medium** (practitioner; useful "time cost, not count" framing and stats-based diagnosis). Accessed 2027-01-01.

[^12]: Anki Forums — *Best review setting for a deck* (FSRS). https://forums.ankiweb.net/t/best-review-setting-for-a-deck/41567 — **Medium** (FSRS maintainer response on lowering desired retention to cut load). Accessed 2027-01-01.

[^13]: open-spaced-repetition/fsrs4anki Wiki — *The Optimal Retention (CMRR)*. https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-optimal-retention — **High** (official FSRS team; workload-vs-retention curve and simulator). Accessed 2027-01-01.

[^14]: AnkiWeb — *Advanced Duplicate Finder* (add-on 2002896701). https://ankiweb.net/shared/info/2002896701 — **High** (add-on listing; cross-deck/cross-note-type, read-only scan + explicit confirmed actions). Accessed 2027-01-01.

[^15]: Rct567 — *FrequencyMan*. https://github.com/Rct567/FrequencyMan/ — **Medium** (50+ frequency lists; sorts new cards by frequency/familiarity). Accessed 2027-01-01.

[^16]: ramonamerong — *Note-Comparer-Anki*. https://github.com/ramonamerong/Note-Comparer-Anki — **Medium** (group-based field comparison; source). Accessed 2027-01-01.

[^17]: AnkiWeb — *Multi-Field Duplicate Remover* (add-on 1203306800). https://ankiweb.net/shared/info/1203306800 — **High** (add-on listing; cross-note-type matching via field mapping). Accessed 2027-01-01.

[^18]: AnkiWeb — *Deck Deduper* (add-on 906103182). https://ankiweb.net/shared/info/906103182 — **Medium** (add-on listing; single-field exact-match, back-up-first). Accessed 2027-01-01.

[^19]: AnkiWeb — *Automated Duplicate Remover* (add-on 141390688). https://ankiweb.net/shared/info/141390688 — **Medium** (add-on listing; "keep oldest/newest/longest interval" rules). Accessed 2027-01-01.

[^20]: Woehlke, Luise — *An Opinionated Guide to Using Anki Correctly*. LessWrong. https://www.lesswrong.com/posts/7Q7DPSk4iGFJd8DRk/an-opinionated-guide-to-using-anki-correctly — **Medium/High** (curated, 167 pts; "death spiral," daily limits, atomic cards). Accessed 2027-01-01.

---

## Directions

**Open questions to resolve before building:**

1. **Where does the SRS metadata live, exactly?** Kaakatu writes seeds in `obsidian-spaced-repetition` format. Before any "leech surfacing" feature, confirm the exact frontmatter keys that plugin maintains (due/ease/lapses/interval), and whether reading them is stable across that plugin's versions.
2. **Near-duplicate definition.** Decide the similarity function: exact-normalized (case/diacritic/punctuation-folded) is cheap and safe; fuzzy/embedding distance catches more but risks false positives and needs a review UI. The Anki pattern (read-only scan → explicit confirmed merge) should be the baseline.
3. **Frequency-list sourcing.** A pruning recommendation needs per-language frequency lists. Confirm reuse of existing planned dictionaries (CC-CEDICT has frequency ranks only partially) vs. a dedicated frequency list per target language.
4. **Does Kaakatu need its own SRS state, or only read the other plugin's?** This determines whether "retention" and "burnout" stats are computed from `obsidian-spaced-repetition` frontmatter (read-only, lower risk) or whether Kaakatu tracks its own review events.
5. **Suspend semantics in Markdown.** "Suspend" in Anki is a scheduler flag. For Kaakatu seeds, decide the Markdown equivalent (a `#kaakatu/suspended` tag the SRS plugin ignores? moving to an `_inactive` folder?), and whether it interoperates with `obsidian-spaced-repetition`.

**Recommended next steps (v1 scope):**

1. **Audit the seed-note frontmatter** that `obsidian-spaced-repetition` actually writes (due, ease, lapses) on a harvested phrase — this is the data foundation for every feature above.
2. **Build a read-only "Collection audit" view** — the minimum viable version of the duplicate/health analyzer: list total seeds, duplicate clusters (normalized string equality first), stale/never-reviewed seeds, and orphaned seeds (source video gone). No mutations yet.
3. **Add the leech surfacer** — parse lapses/ease from frontmatter and list "struggling" phrases with the reformulate/suspend/delete decision flow; mutations are explicit, back-up-first, and suspend-by-default.
4. **Add the burnout dashboard** — review-load trend and projected minutes/day vs. a user-set budget, surfacing the warning signs from Finding 1 (retention drop, leech count, overdue growth).
5. **Land a frequency-based pruning recommendation** once per-language frequency lists are confirmed, and update `BACKLOG.md` + `MEMORY.md`.
