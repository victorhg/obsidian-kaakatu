# Language-Agnostic Comprehensible Input for Obsidian

**Research & architecture plan** — evaluating whether [`davadev/obsidian_chinese_comprehensible_input`](https://github.com/davadev/obsidian_chinese_comprehensible_input) can be generalized into a language-agnostic reading plugin, and how that would look.

*Access date: 2027-01-01*

---

## Overview

**Chinese Comprehensible Input (CCI)** is a polished Obsidian community plugin that turns any Chinese note into a "comprehensible-input reading environment." It tokenizes text with a dictionary, annotates every word with characters / pinyin / English gloss, colors words by how well you know them, tracks exposure, schedules spaced repetition, and (optionally, via AI) generates stories, explains grammar, simplifies sentences, and writes mnemonics [^1].

The question posed: **is it feasible to build a language-agnostic version — same reading experience, but for Spanish, French, German, Japanese, Korean, etc.?**

**Short answer: yes, and it is more feasible than it first appears.** The plugin already isolates nearly all of its language-specific logic into two modules (`src/tokenizer/` and `src/dictionary/`), and the rest of the architecture — word-status taxonomy, exposure tracking, SRS scheduling, the CodeMirror annotation pipeline, the popup card, the AI services, the stats dashboard, and the sync/backup layer — is language-agnostic by design. The hard work is (1) defining a clean per-language abstraction, and (2) sourcing/importing dictionaries and morphology data per language. There is no existing Obsidian plugin that occupies this exact niche multi-lingually, so the gap is real.

---

## Key Concepts

| Concept | Definition |
|---|---|
| **Comprehensible input** | Language acquisition by consuming content slightly above your current level (Krashen's i+1), rather than drilling isolated vocabulary [^1]. |
| **Word status taxonomy** | The learner's judgement per word: `new / known / unknown / ignored`, plus "partial" sub-flavors (`meaningKnownPinyinUnknown`, etc.). Status drives color and how much annotation is shown [^1]. |
| **Known axes** | The three independent "do I know it" dimensions — characters, reading (pinyin), meaning — from which the coarse status is derived [^1]. |
| **Lattice tokenizer** | Dictionary-Trie-based word segmentation for unspaced CJK text: enumerate all dictionary substrings, find the best path, fall back to `Intl.Segmenter` [^1]. |
| **`DictionaryEntry`** | The Chinese dictionary record: `{ simplified, traditional, pinyin, pinyinTaiwan?, definitions[], hsk?{source, levels[]}, frequencyRank?, pos?, grammar? }` [^1]. |
| **Ruby annotation** | The "characters + reading/meaning stacked above" display (like furigana), rendered as a CodeMirror `Decoration.replace` / `RubyWidget` in 2-line and 3-line modes [^1]. |
| **Deinflection / text transform** | Yomitan's term for per-language morphology: reducing an inflected surface form to its base dictionary form ("running" → "run") [^2]. |
| **LanguagePack** | *(proposed — see Findings 4)* The single interface that would encapsulate everything language-specific: tokenization, lemmatization, dictionary format, reading gloss, proficiency levels, script variants, and feature flags. |

---

## Findings

### 1. What the plugin actually does and its architecture

CCI is best understood as four layers [^1]:

1. **Reader layer** — a custom CodeMirror 6 view (`ChineseTextFileView`) that strips YAML frontmatter, tokenizes the body, and decorates each word. Display modes are "2-line," "3-line," or "none," and the per-row content is configurable. Colors are driven by word status or by HSK level (a color-mode toggle).
2. **Knowledge layer** — a `VocabularyStore` of `WordRecord`s (status, axes, seen counts, SRS interval/ease/due). Exposure is tracked from popup opens, generated stories, and vault re-indexing (not from passive scrolling). Exposure *feeds stats but never auto-promotes* a word — status is always user-set [^1].
3. **AI layer** (optional, off by default, never required) — `StoryGenerator`, `ExplainService`, `PhraseExplainService`, `ProofreadService`, `SimplifyService`, `MnemonicService`, `EnhanceDictionaryService`. All are OpenAI-compatible/Ollama, structured-JSON with validation + one repair retry, and show cost [^1].
4. **Plumbing** — settings (declarative API), backups before version changes, an optional vault "sync mirror" (JSON files for users who don't sync `.obsidian/`), and conflict resolution across devices [^1].

The roadmap confirms the direction: local-first, privacy-by-default, mobile-first, minimal runtime dependencies. Notably, **text-to-speech (#67) and a local model (#184) are still unimplemented** — the plugin is read/annotate/SRS only today [^1].

### 2. Which parts are Chinese-specific (the generalization surface)

This is the crux. Auditing `src/dictionary/`, `src/tokenizer/`, and the docs, the language-coupled pieces are:

| Concern | Chinese-specific today | Language-agnostic need |
|---|---|---|
| **Tokenization** | Lattice + CC-CEDICT Trie (no spaces between words) [^1] | Whitespace split + **lemmatization/deinflection** for spaced languages; morphology for agglutinative ones. `Intl.Segmenter` is already the fallback and is language-agnostic. |
| **Dictionary schema** | `{simplified, traditional, pinyin, definitions, hsk}` [^1] | A normalized `LexEntry` (headword, surface forms, reading, definitions, POS, level, frequency) with per-language importers. |
| **Pronunciation gloss** | pinyin (with Taiwan-reading variant) [^1] | Per-language: romaji (ja), IPA/romanization (ko, ar, ru), or nothing (en). |
| **Script variants** | simplified / traditional + automatic detection [^1] | Per-language script/region variants (e.g. Serbian Cyrillic/Latin; traditional/simplified only for zh). |
| **Proficiency levels** | HSK [^1] | CEFR (most European langs), JLPT (ja), TOPIK (ko), etc. |
| **Radicals** | Kangxi radicals for characters (Unihan table) [^1] | CJK-only feature; kanji shares it, most scripts don't have radicals. |
| **Tones & tone mnemonics** | tone-number mnemonics, "垃圾 lè sè" Taiwan readings [^1] | Tonal languages only. |
| **Character/meaning split** | "characters known vs pinyin known" partial axis [^1] | The axes need generalizing: for an alphabet language "spelling/reading" replaces "characters/pinyin." |

Everything else — the status taxonomy (with generalized axes), exposure tracking + dedup, the SRS (interval/ease/due), the decoration pipeline, the popup card, the AI services (prompts are just text), the dashboard, and sync/backup — is already language-agnostic.

**Key insight:** the maintainer already centralized script-related behavior (`displayForms.ts`, `scriptDetect.ts`, `taiwanReading.ts`) and the tokenizer behind a service boundary. A generalization is mostly a matter of *lifting* those two modules behind an interface, not rewriting the plugin.

### 3. Prior art and the abstraction they converged on

**Yomitan** (the successor to Yomichan) is the strongest architectural precedent: a pop-up dictionary supporting **20+ languages** (Chinese, Japanese, Korean, Arabic, Russian, Finnish, Ancient Greek, and more), where "the level of support may vary depending on the extent to which **deinflections and text transforms** have been implemented" [^2][^3]. That phrasing is the model: **one reader, N language profiles, each contributing its own tokenizer/morphology + dictionary importer**, with graceful degradation when a language's morphology isn't fully covered.

The broader "read real text, tap a word, save it, track known words" space is crowded and validates the concept [^4][^12]:
- **LingQ** (paid, hosted) and **Lute** (open-source, self-hosted successor to Learning With Texts) — the canonical "import text → tap word → track known" readers [^4].
- **Lector, MiningCat, Allreads, WordHunter** — open-source LingQ-style readers with sentence-mining and Anki export [^9][^10].
- **Language Reactor** — same idea but for video subtitles (Netflix/YouTube), browser-only [^12].

Within Obsidian specifically, the gap is real — existing plugins cover *pieces* but not the full reading environment:
- **Huanmuyu (换母语)** — multi-language SRS, check-in calendar, graded reading, TTS; supports en/ja/ko/fr/zh/es/ar with TOPIK/JLPT bands [^5]. Closest overall, but it's a flashcard-first app, not an in-place word-annotation reader.
- **Obsidian Multilingual Dictionary** — offline dictionary popover for 10 languages; lookup only, no status/SRS/annotation [^6].
- **Language Learner** — multi-source dictionary (Youdao/Cambridge/YouGlish) + AI explanation + side panel; lookup/writing, not a reader [^7].
- **Word Peek** — hover/select lookup from offline MDX/MDD dictionaries; base-form lookup ("running" → "run") via per-language deinflection — a small but directly relevant precedent for the deinflection idea [^8].
- **obsidian-spaced-repetition** — general SRS but not language-token-aware [^11].

**Conclusion:** no existing Obsidian plugin does "in-place, status-colored, annotated reading with dictionary-aware tokenization + SRS" for arbitrary languages. The niche is open, and Yomitan proves the per-language-profile abstraction works at 20+ languages.

### 4. How a language-agnostic version would look (the plan)

#### 4.1 The core abstraction: a `LanguagePack`

Define one interface that owns every language-coupled behavior:

```ts
interface LanguagePack {
  id: string;                        // 'zh' | 'ja' | 'es' | 'fr' | 'de' | 'en' | ...
  name: string;
  script: 'latin' | 'cjk' | 'arabic' | ...;
  tokenize(text: string): Token[];           // segmentation + morphology
  lemmatize(surface: string): string[];      // base form(s) for dictionary lookup
  readingGloss(entry: LexEntry): string;     // pinyin / romaji / IPA / ''
  proficiency: LevelScheme[];                // HSK / JLPT / TOPIK / CEFR
  scriptVariants?: { id: string; label: string }[];  // simplified/traditional, etc.
  capabilities: {
    radicals: boolean;   // Kangxi-style component lookup
    tones: boolean;      // tone-aware mnemonics
    axes: 'logographic' | 'alphabetic';  // chars/pinyin vs spelling/meaning
  };
}
```

The normalized dictionary entry replaces `DictionaryEntry`'s Chinese fields:

```ts
interface LexEntry {
  headword: string;                 // canonical base form
  surfaces: string[];               // inflected/script variants
  reading: string;                  // language-appropriate gloss
  definitions: string[];            // typically English
  pos?: string[];
  level?: { scheme: string; level: string };
  frequencyRank?: number;
}
```

#### 4.2 Reuse vs. rebuild

| Component | Action |
|---|---|
| `WordRecord`, status taxonomy, exposure tracker, SRS scheduler | **Reuse as-is** (generalize only the axes labels: "characters/pinyin" → "spelling/reading"). |
| CodeMirror decoration pipeline + `RubyWidget` | **Reuse as-is** — it renders characters + reading + meaning generically. |
| Popup card, stats dashboard, sync mirror, backups | **Reuse as-is**. |
| AI services (story/explain/proofread/simplify/mnemonic/enhance) | **Reuse as-is** — they're prompt-text only; only the mnemonic/tone bits need capability gates. |
| `TokenizerService` | **Refactor** behind `LanguagePack.tokenize()`: keep the lattice/Trie path as the CJK pack, add whitespace + deinflection for spaced languages. |
| `DictionaryService` / `DictionaryTypes` / `hskMap` / `radicals` / `taiwanReading` / `scriptDetect` | **Refactor** into per-pack importers + capability flags. |
| Settings (`scriptVariant`, HSK color mode, etc.) | **Generalize** — settings become pack-dependent (a "script" selector only exists where `scriptVariants` is non-empty). |

#### 4.3 Phased rollout (recommended)

- **Phase 0 — Extract.** Fork/rename, introduce `LanguagePack`, port the existing Chinese behavior into a `zh` pack without regressions. This is the highest-risk refactor and should land first.
- **Phase 1 — Spaced/fusional languages.** Add Spanish, French, German, Italian, Portuguese, English. Tokenization via whitespace + `Intl.Segmenter`; dictionary via **Kaikki/Wiktionary** extracts (open-licensed, already structured, includes POS/frequency/IPA); levels via CEFR frequency bands. Deinflection needed for verbs (es/fr), compounds for German — the first real morphology work.
- **Phase 2 — Japanese.** Add `ja` using **JMdict** (open, CC BY-SA) + a lightweight deinflector. Japanese is the hardest "common" target: no spaces, and `Intl.Segmenter` word-boundary support for Japanese is weaker than dictionary-based segmentation. Either port a small lattice segmenter over JMdict (the plugin already has this machinery for Chinese) or accept lower accuracy initially.
- **Phase 3 — AI-assisted fallback.** For words/languages with no local dictionary, use the (already-optional) AI layer to supply glosses on tap, cached locally — matching the plugin's existing "AI is optional, everything else works without it" philosophy.
- **Phase 4 — Audio.** Add per-language TTS (natural alignment with the existing `TTS.speak` pipeline and the plugin's own roadmap #67 [^1]).

#### 4.4 Explicit non-goals for v1

Do **not** try to replicate the Chinese pack's *depth* (radicals, tone mnemonics, script conversion, Taiwan readings) for every language. Use the `capabilities` flags so a language simply omits features it doesn't support — the exact "support varies by deinflection coverage" model Yomitan uses [^2]. Agglutinative languages (Turkish, Korean, Finnish) and poly-synthetic ones are a long tail to be handled by the AI fallback, not hand-written morphology.

### 5. Trade-offs, risks, and scope

**Feasibility: high for a v1 covering spaced/fusional languages with open dictionaries; medium for Japanese; low for agglutinative/poly-synthetic without AI fallback.**

| Risk | Severity | Mitigation |
|---|---|---|
| **Dictionary data + licensing** | Medium | CC-CEDICT/JMdict are CC BY-SA (share-alike); Wiktionary/Kaikki also open. Ship only a tiny seed + a download button (the plugin's existing pattern) to stay compliant and small [^1]. |
| **Morphology quality** | High for inflected langs | `Intl.Segmenter` gives word *boundaries*, not *lemmas*. Naive lookup misses "corriendo" → "correr". Need lightweight per-language lemmatizers or the AI fallback. |
| **Runtime constraints** (Obsidian mobile, no Node) | High | Pure JS/WASM only; no `child_process`. The plugin already proves this is workable for CJK lattices; morphology must be similarly dependency-free. |
| **Scope creep** | High | Feature-capability flags per language; never promise the Chinese pack's full depth for every language. |
| **Dictionary import UX** | Medium | Normalize every source to `LexEntry` via a per-language importer; users drop a JSON shard (the plugin's `.cci-dictionary.json` pattern). |
| **Conflict with existing Obsidian plugins** | Low | Word Peek / Multilingual Dictionary cover lookup-only; the status-colored reader + SRS is unoccupied. |

---

## References

[^1]: *davadev/obsidian_chinese_comprehensible_input* — README, `docs/architecture.md`, `docs/word-states.md`, `docs/exposure.md`, `docs/srs.md`, `ROADMAP.md`, `src/dictionary/DictionaryTypes.ts`, `src/tokenizer/tokenizerTypes.ts`, `src/vocabulary/VocabularyTypes.ts`. https://github.com/davadev/obsidian_chinese_comprehensible_input — **High** credibility (primary source, cloned & audited). Accessed 2027-01-01.

[^2]: *Yomitan — Supported Languages* (official wiki): per-language deinflections/text transforms, 20+ languages. https://yomitan.wiki/supported-languages/ — **High** (primary project documentation). Accessed 2027-01-01.

[^3]: *yomidevs/yomitan* — pop-up dictionary browser extension, successor to Yomichan. https://github.com/yomidevs/yomitan — **High** (primary source). Accessed 2027-01-01.

[^4]: *Lute vs LingQ: open-source reader or polished app?* — Lumo Blog. https://lumolang.com/blog/lute-vs-lingq — **Medium** (vendor blog, but accurate on feature sets). Accessed 2027-01-01.

[^5]: *jiangzizhao/huanmuyu-plugin* — multi-language SRS/graded-reading/TTS Obsidian plugin (en/ja/ko/fr/zh/es/ar). https://github.com/jiangzizhao/huanmuyu-plugin — **High** (primary source). Accessed 2027-01-01.

[^6]: *mambucodev/obsidian-multilingual-dictionary* — offline dictionary popover, 10 languages. https://github.com/mambucodev/obsidian-multilingual-dictionary — **High** (primary source). Accessed 2027-01-01.

[^7]: *dashell7/obsidian-language-learner* — multi-source dictionary + AI explanation side panel. https://github.com/dashell7/obsidian-language-learner — **High** (primary source). Accessed 2027-01-01.

[^8]: *Word Peek — Obsidian Plugin* — hover/select lookup from offline MDX/MDD with base-form deinflection. https://community.obsidian.md/plugins/word-peek — **High** (official Obsidian directory). Accessed 2027-01-01.

[^9]: *linlin56/mining-cat* — open-source immersion/sentence-mining reader (EPUB/TXT/manga). https://github.com/linlin56/mining-cat — **High** (primary source). Accessed 2027-01-01.

[^10]: *heuwels/lector* — self-hosted LingQ-style reader with cloze practice + Anki. https://github.com/heuwels/lector — **High** (primary source). Accessed 2027-01-01.

[^11]: *st3v3nmw/obsidian-spaced-repetition* — general SRS for Obsidian (SM-2/FSRS). https://github.com/st3v3nmw/obsidian-spaced-repetition — **High** (primary source). Accessed 2027-01-01.

[^12]: *Comprehensible Input Apps Compared (2026)* — feature comparison incl. Language Reactor. https://comprehensibleinput.io/compare/ — **Medium** (aggregator). Accessed 2027-01-01.

---

## Directions

**Open questions to resolve before building:**

1. **Dictionary licensing strategy.** CC BY-SA sources (CC-CEDICT, JMdict) impose share-alike on derived data. Confirm whether a redistributable "normalized JSON shard" derived from them is acceptable, or whether the user must download the raw file themselves (the plugin's current approach sidesteps this by downloading CC-CEDICT on demand).
2. **Morphology library selection.** Can `Intl.Segmenter` + a small hand-written deinflector cover Spanish/French/German verbs well enough, or is a WASM lemmatizer (e.g. a compiled Hunspell/Simplemma port) warranted? This needs a timeboxed spike before committing.
3. **First language after Chinese.** Recommend **Spanish** (rich open Wiktionary data, moderate inflection, CEFR levels widely available) as the pilot pack to prove the abstraction end-to-end before tackling Japanese.
4. **Relationship to Kaakatu (this repo).** The language-agnostic reader and *Language Garden Studio* are complementary: Kaakatu already harvests SRS flashcards from YouTube transcripts and has a working `TTS.speak` pipeline — exactly the "TTS" and "sentence-mining" features the CCI roadmap still lists as unimplemented [^1]. A natural path is to build the `LanguagePack` reader as a *new sibling plugin* (or a reading view inside Kaakatu) and wire it to Kaakatu's existing TTS + phrase-harvesting rather than duplicate them.

**Recommended next steps:**

1. Spike: implement `LanguagePack` + the `es` pack (whitespace tokenizer + Wiktionary import + CEFR bands) against a fork of CCI. Success criteria: a Spanish note renders with status-colored annotations and tap-to-mark, with zero regressions to the Chinese pack.
2. Produce a short design doc for the `LexEntry` normalization + importer contract, mirroring `docs/architecture.md` in the source repo.
3. Validate the licensing question with a quick legal check on Kaikki/Wiktionary and JMdict redistribution before shipping any bundled dictionary.
