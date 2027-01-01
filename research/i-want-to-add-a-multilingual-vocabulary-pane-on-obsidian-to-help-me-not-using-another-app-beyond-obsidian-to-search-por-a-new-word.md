# Multilingual Vocabulary Pane for Obsidian

**Research & implementation plan** — a sidebar vocabulary/dictionary pane so you never leave Obsidian to look up a word. Chinese-first: search by **pinyin** or **hanzi** and get full dictionary information, powered by a public dictionary.

*Access date: 2027-01-01*

---

## Overview

The goal: add a **vocabulary pane** to the Kaakatu plugin — a right-sidebar view with a search box where you type a word (in any language) and get a dictionary entry (pronunciation, part of speech, senses, examples). For Chinese specifically, the search box must accept **pinyin** (`ni3hao3`, `nihao`, or `nǐ hǎo`) *or* **hanzi** (`你好`) and return the same entry.

**Short answer: yes, this is very tractable, and the Chinese half is almost free.** A free, open, downloadable Chinese→English dictionary (CC-CEDICT, 125k+ entries, CC BY-SA) already encodes hanzi + pinyin + English gloss in a machine-parseable format, and MDBG's web dictionary proves that pinyin search is a solved problem (`ni3hao3` → `nihao` → 你好) [^1][^2]. Kaakatu already ships `pinyin-pro` (a dependency) for pinyin generation/conversion, which covers the normalization needed for tone-mark ↔ tone-number matching [^7]. The multilingual half reuses the same *provider abstraction* pattern already proven by three existing Obsidian dictionary plugins [^4][^5][^9].

---

## Key Concepts

| Concept | Definition |
|---|---|
| **CC-CEDICT** | The de-facto open Chinese→English dictionary (continuation of CEDICT, modelled on Jim Breen's EDICT). ~125,714 entries, one per line: `Traditional Simplified [pin1 yin1] /gloss/gloss/` [^1][^3]. |
| **CC-CEDICT line format** | `Traditional Simplified [tone-numbered pinyin] /sense1; sense2/sense3/`. Tone `5` = neutral tone; `ü` written as `u:` (e.g. `nu:3 ren2`); `Taiwan pr.` notes; `CL:` classifiers; `\|` cross-references [^3]. |
| **Pinyin normalization** | Canonicalizing pinyin input for lookup: strip tone marks, convert tone numbers ↔ marks, map `ü`↔`v`↔`u:`, remove spaces. E.g. `nǐ hǎo` → `ni3 hao3` → `nihao` [^2][^7]. |
| **`DefinitionProvider`** | The interface pattern from `obsidian-dictionary`: each dictionary source implements `{ name, query(word): Promise<Result> }`, letting sources be mixed, ordered, and toggled in settings [^4]. |
| **Sidebar `ItemView`** | An Obsidian right-sidebar pane registered via `registerView()`, the standard container for a dictionary/lookup UI [^4][^5]. |
| **Hybrid lookup** | Offline-first search over a bundled/downloaded dictionary, falling back to an online API/AI when the local source misses. |
| **Pinyin search** | Reverse lookup: user types pinyin → match against the `[pin yin]` field of CC-CEDICT entries (rather than converting pinyin *to* hanzi, which is ambiguous). |

---

## Findings

### 1. Public dictionary sources — what can power the pane

**Chinese (the hard case, and the good news):**

- **CC-CEDICT** is the canonical free source: downloadable, ~125k entries, covers simplified + traditional + pinyin + English gloss, licensed **CC BY-SA 4.0** (attribution + share-alike) [^1][^3]. It is the dictionary behind Pleco, MDBG, Hanping, and the CCI plugin audited earlier [^1].
- **MDBG** (mdbg.net) is the reference *web interface* over CC-CEDICT. It is not an official JSON API, but it demonstrates the exact search semantics to replicate: **"Pinyin words should be entered without spaces, either with or without tone numbers: `ni3hao3` or `nihao`. The character `ü` can be entered as `v`."** It also supports prefix scoping (`p:` = pinyin, `c:` = Chinese, `e:` = English) and `*` wildcards [^2].
- **Youdao** (有道) is the Chinese↔English API used by `obsidian-language-learner`, but it has no officially documented public API — integration means calling/parsing its web endpoint (fragile, ToS-gray) [^6]. Use only as an optional enhancement, not the foundation.

**Multilingual (the easy case):**

- **Free Dictionary API** (`dictionaryapi.dev`) — free, no key, returns phonetics + audio + POS + senses + examples + synonyms/antonyms. Covers many languages via code prefix (`/entries/en/hello`) but **not Chinese** [^8].
- **Wiktionary** — language-agnostic, covers Chinese too; the "Wiktionary Sidebar" plugin queries native editions per language [^9]. Heavier to parse than CC-CEDICT but the universal fallback.
- **Jisho** (Japanese), **altervista / openThesaurus / Systran** (European) — the provider list already wired in `obsidian-dictionary` [^4].

**Conclusion:** Chinese should be served **offline from CC-CEDICT** (fast, free, no network, full pinyin); other languages from one or two free online APIs (Free Dictionary API + Wiktionary) with an AI fallback (Kaakatu already has `src/ai.ts`).

### 2. Pinyin search — the technical recipe

Pinyin→entry lookup is a **normalization + substring match against the pinyin field**, not a hanzi-conversion problem (pinyin is ambiguous; a single pinyin maps to many characters). The concrete steps:

1. **Normalize the query** to tone-numbered, space-joined form. `pinyin-pro`'s `convert()` does exactly this and is already a Kaakatu dependency: `convert("pīn yīn", { format: "symbolToNum" })` → `"pin1 yin1"`, and `{ format: "toneNone" }` → `"pin yin"`; it also handles `ü` and erhua [^7].
2. **Normalize each CC-CEDICT pinyin field** the same way at index time (the dictionary stores `u:` for `ü` and tone `5` for neutral) [^3].
3. **Match** with a two-tier strategy mirroring MDBG: exact tone match first (`ni3hao3`), then tone-ignored match (`nihao`), then substring/prefix and initial-letters. `pinyin-pro`'s `match()` already supports full-pinyin, initial-letter, and mixed matching (`match("中文拼音", "zwp")`) [^2][^7].
4. **Build the index once** (parse the CC-CEDICT `.txt.gz`, produce a compact JSON with normalized-pinyin keys) — the plugin ships a tiny seed and downloads/indexes the full file on demand (the same pattern `obsidian-dictionary` and CCI use for their ~35 MB offline dictionaries) [^4].

### 3. How existing Obsidian plugins architect this

Three prior-art patterns, all converging on the same shape:

| Plugin | Approach | Reusable idea |
|---|---|---|
| **obsidian-dictionary** (phibr0) | Sidebar `ItemView` + a `DefinitionProvider`/`SynonymProvider` interface; 8+ API integrations; **experimental offline English & Chinese (~35 MB, downloaded on first use)**; frontmatter `lang` key; note template with `{{word}}`/`{{meanings}}` variables [^4]. | The provider abstraction + offline-download pattern + note-template variables. |
| **obsidian-multilingual-dictionary** (mambucodev) | 10 languages, **fully offline**, downloaded once, synonym popover + sidebar pane [^5]. | Offline-first UX; "download only the languages you need." |
| **obsidian-language-learner** (dashell7) | Sidebar `SearchPanel` + `PopupSearch` + `LearnPanel` views; providers = Youdao / Cambridge / Google / AI; IndexedDB local store + JSON export; word status (New/Familiar/Known/Learned/Ignore) [^6]. | The full "lookup + save + status" vocabulary-pane loop. |

The consistent lesson: **a sidebar `ItemView` with a pluggable provider list is the right shape, and offline dictionary download is already a proven pattern in this exact ecosystem** [^4][^5].

### 4. Recommended architecture for Kaakatu

A new **"Vocabulary" sidebar view** (`src/vocab.ts`, an Obsidian `ItemView` registered alongside the existing Sentence Mining view), built as a thin shell over a provider abstraction:

```
┌─────────────────────────────────────────────┐
│  [ search box: "nǐ hǎo" / "ni3hao3" / "你好"] │
├─────────────────────────────────────────────┤
│  result: hanzi · pinyin · POS · senses      │
│  [▶ read it to me]  [🌱 harvest as flashcard] │
├─────────────────────────────────────────────┤
│  provider order: CC-CEDICT → AI → Wiktionary │
└─────────────────────────────────────────────┘
```

```ts
interface DictionaryProvider {
  id: string;                    // 'cccedict' | 'freeDictApi' | 'wiktionary' | 'ai' | 'youdao'
  label: string;
  supports(lang: string): boolean;
  lookup(query: string, lang: string): Promise<Entry[]>;
}

interface Entry {
  headword: string;              // 你好
  surface?: string;              // traditional form
  reading: string;               // ni3 hao3  (normalized + display form)
  definitions: string[];         // /hello/hi/
  pos?: string;
  source: string;                // provenance for attribution
}
```

**Provider plan (mapped to Kaakatu's existing pieces):**

| Provider | Chinese | Multilingual | Source of truth |
|---|---|---|---|
| **CC-CEDICT (offline)** | ✅ primary | — | parsed `.txt.gz` → local JSON index [^1] |
| **Free Dictionary API** | — | ✅ primary | `dictionaryapi.dev` [^8] |
| **Wiktionary** | ✅ fallback | ✅ fallback | REST per-edition [^9] |
| **AI** (`src/ai.ts`) | ✅ fallback | ✅ fallback | existing `chatCompletion` [^6] |

**Reuses already in the codebase:**

- `pinyin-pro` (dependency) → query normalization + display pinyin + `match()` for pinyin search [^7].
- `src/tts.ts` → a "▶ read it to me" button that speaks the headword via the configured TTS provider.
- `src/cards.ts` → a "🌱 harvest" button that writes the looked-up word as a flashcard (closing the loop from lookup → study).
- `src/ai.ts` → AI fallback + AI-enriched entries (root/affix, examples, synonyms — the language-learner "深度释义" feature) [^6].
- `src/settings.ts` → declarative settings for provider order, default language, offline-dictionary download, note template.

### 5. Trade-offs, risks, and scope

| Risk | Severity | Mitigation |
|---|---|---|
| **CC-CEDICT is CC BY-SA** (share-alike) | Medium | Ship only a tiny seed; let the user download the full file on demand (the proven pattern [^4]); include attribution in the About page. Redistribution of a derived index may require sharing changes under BY-SA — document this. |
| **Dictionary size (~35 MB, 125k entries)** | Medium | Download on first use, parse lazily, store a compact normalized JSON in the plugin data blob or an indexed local file. |
| **Pinyin ambiguity** (one pinyin → many hanzi) | Low | Return *all* matching entries ranked by frequency (it's a lookup, not an IME). Exact-tone matches first, then tone-less. |
| **Youdao / Cambridge have no public API** | Medium | Make them optional community providers; don't depend on them. The offline CC-CEDICT path is the reliable foundation [^6]. |
| **No Node on mobile; CORS** | Medium | Pure-JS parsing + `requestUrl` (Obsidian's CORS-bypassing fetch). `pinyin-pro` is web-compatible [^7]. |
| **Scope creep toward a full LingQ reader** | High | v1 is **lookup-only** (search → entry → read/harvest). Word-status tracking + reading-mode highlighting stay separate backlog items. |

**Feasibility: high.** The Chinese core is a weekend-sized task given CC-CEDICT + pinyin-pro; the multilingual layer is a provider adapter.

---

## References

[^1]: *CC-CEDICT* — open Chinese↔English dictionary, CC BY-SA 4.0, 125,714 entries, downloadable `.txt.gz`. https://cc-cedict.org/wiki/ and https://www.mdbg.net/chinese/dictionary?page=cedict — **High** (primary source). Accessed 2027-01-01.

[^2]: *MDBG Chinese-English Dictionary* — reference web interface over CC-CEDICT; documents pinyin search semantics (`ni3hao3`/`nihao`, `ü`→`v`, `p:`/`c:`/`e:` prefixes, `*` wildcards). https://www.mdbg.net/chinese/dictionary — **High** (primary source). Accessed 2027-01-01.

[^3]: *CC-CEDICT V1 Syntax* (wiki) — line format `Trad Simp [pin1 yin1] /glosses/`, tone 5 neutral, `u:` for `ü`, Taiwan pr., CL classifiers. https://cc-cedict.org/wiki/format:syntax — **High** (primary source). Accessed 2027-01-01.

[^4]: *phibr0/obsidian-dictionary* — sidebar dictionary `ItemView`, `DefinitionProvider`/`SynonymProvider` abstraction, 8 API integrations, experimental offline English/Chinese (~35 MB), note-template variables. https://github.com/phibr0/obsidian-dictionary — **High** (primary source, cloned & audited). Accessed 2027-01-01.

[^5]: *mambucodev/obsidian-multilingual-dictionary* — 10-language fully-offline dictionary, per-language download, sidebar pane + synonym popover. https://github.com/mambucodev/obsidian-multilingual-dictionary — **High** (primary source). Accessed 2027-01-01.

[^6]: *dashell7/obsidian-language-learner* — sidebar Search/Learn panels, providers (Youdao/Cambridge/Google/AI), word status + IndexedDB. https://github.com/dashell7/obsidian-language-learner — **High** (primary source, cloned & audited). Accessed 2027-01-01.

[^7]: *zh-lx/pinyin-pro* — JS pinyin library (MIT, web-compatible): `convert()` (num↔symbol↔toneNone), `match()` (full/initial pinyin), `segment()`. Already a Kaakatu dependency. https://github.com/zh-lx/pinyin-pro — **High** (primary source, cloned & audited). Accessed 2027-01-01.

[^8]: *Free Dictionary API* (`dictionaryapi.dev`) — free, no-key multilingual dictionary (phonetics + audio + POS + senses + synonyms/antonyms); no Chinese. https://dictionaryapi.dev/ — **High** (primary source). Accessed 2027-01-01.

[^9]: *Wiktionary Sidebar — Obsidian Plugin* — right-click selection lookup into native Wiktionary editions (de/en/fr/it/sv/nl/es). https://community.obsidian.md/plugins/wiktionary-sidebar — **Medium/High** (official Obsidian directory). Accessed 2027-01-01.

---

## Directions

**Open questions to resolve before building:**

1. **License posture on the CC-CEDICT index.** Shipping a pre-built normalized JSON derived from CC-CEDICT arguably triggers BY-SA share-alike. Decide between (a) ship a tiny seed + download-and-index at runtime (cleanest, matches `obsidian-dictionary`/CCI precedent), or (b) ship the full index under the same CC BY-SA license with attribution.
2. **Index format & size.** CC-CEDICT is ~35 MB raw. Decide the compact form (split by initial letter, JSON records with normalized-pinyin keys) and where it lives (plugin data blob vs. a vault file the user controls).
3. **How much pinyin→hanzi ranking.** One pinyin maps to many words; confirm whether frequency ranking (from a word-frequency list) is wanted for v1, or whether returning all matches alphabetically is acceptable.
4. **Chinese↔other direction.** Confirm the pane is lookup *from* the target language (Chinese → English gloss) only, or also English → Chinese (CC-CEDICT supports `e:` reverse search too [^2]).

**Recommended next steps (v1 scope):**

1. **Spike the CC-CEDICT indexer** — parse the `.txt.gz` into a normalized JSON (headword, surface, reading, definitions), build a pinyin-normalized lookup key. Success: `nǐ hǎo`, `ni3hao3`, `nihao`, and `你好` all resolve to the same entry, fully offline.
2. **Build the `VocabularyView` sidebar** (`ItemView` + search box + result renderer) with a `DictionaryProvider` interface; wire CC-CEDICT as the first provider.
3. **Add the Free Dictionary API + AI providers** for the multilingual layer, reusing `src/ai.ts`.
4. **Add "▶ read it to me" and "🌱 harvest" actions** to the entry, reusing `src/tts.ts` and `src/cards.ts` so a lookup can become a flashcard in one tap.
5. **Land the settings** (provider order, default language, dictionary download, note template) and update `BACKLOG.md` + `MEMORY.md`.
