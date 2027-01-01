# Multilingual Dictionary — Language Plan

> **Status:** shipped — 7 offline languages (CC-CEDICT + WordNet/OdeNet) + 3 AI
> languages (ko/hi/sw), with per-language source choice. Wiktionary was evaluated
> and dropped (Kaikki JSONL ~200 MB/language + deprecated; REST API scraper-ish).

Reference: the Kaakatu website (`../lang-garden/`, `utils/languages.ts` + `constants/language-accents.ts`) — **10 target languages**.

## Reference languages

| # | Language | Code | Speech region | Script |
|---|---|---|---|---|
| 1 | Mandarin Chinese | `zh` | zh-CN | Hanzi |
| 2 | Japanese | `ja` | ja-JP | Kana/Kanji |
| 3 | Spanish | `es` | es-ES | Latin |
| 4 | French | `fr` | fr-FR | Latin |
| 5 | Portuguese | `pt` | pt-BR | Latin |
| 6 | Italian | `it` | it-IT | Latin |
| 7 | German | `de` | de-DE | Latin |
| 8 | Korean | `ko` | ko-KR | Hangul |
| 9 | Hindi | `hi` | hi-IN | Devanagari |
| 10 | Swahili | `sw` | sw-KE | Latin |

## Dictionary sources (provider types)

Every source implements the existing `DictionaryProvider` interface, so they are
interchangeable in the pane.

| Provider | Data | Offline | Cost | Notes |
|---|---|---|---|---|
| **CC-CEDICT** | hanzi + pinyin + English gloss | ✅ | free | `zh` only. ✅ shipped |
| **WordNet/OMW** | lemma → English definition (backfilled) | ✅ | free | `ja es fr pt it`. German is **not** in OMW v1.4 (`omw-de-1.4.tar.xz` → 404). ✅ Spanish pilot shipped |
| **OdeNet** | German wordnet (separate repo) | ✅ | free | `de`. Same WN-LMF parser, different URL |
| **Wiktionary (Kaikki)** | multilingual, incl. `ko hi sw` | ✅ | free | bigger download/parse; Swahili coverage is thin |
| **AI** | generated definitions, cached | ❌ (needs key) | per-query | reuses `src/ai.ts`; universal fallback |

## Per-language source matrix

`✅` = available; **bold** = recommended default. The user can enable/disable
each source per language — that's the point: **no single source is imposed.**

| Lang | CC-CEDICT | WordNet/OMW | OdeNet | Wiktionary | AI |
|---|---|---|---|---|---|
| zh | **✅** | — | — | ✅ | ✅ |
| ja | — | **✅** | — | ✅ | ✅ |
| es | — | **✅** | — | ✅ | ✅ |
| fr | — | **✅** | — | ✅ | ✅ |
| pt | — | **✅** | — | ✅ | ✅ |
| it | — | **✅** (dual) | — | ✅ | ✅ |
| de | — | ❌ | **✅** | ✅ | ✅ |
| ko | — | ❌ | — | **✅** | ✅ |
| hi | — | ❌ | — | **✅** | ✅ |
| sw | — | ❌ | — | ✅ | **✅** |

## User choice: per-language source chain

- **Settings → Vocabulary → Languages** lists each language with a toggle per
  available source.
- Lookup tries the enabled sources in a **fixed offline-first order**:
  `WordNet (or CC-CEDICT) → Wiktionary → AI`.
- A source that isn't downloaded yet is either downloaded on first use
  (WordNet/Wiktionary) or skipped (AI requires a configured key).
- (Future) drag-reorder the chain; v1 ships a fixed order with toggles.

```ts
interface VocabSource {
  id: string;         // "cccedict" | "wordnet-es" | "wiktionary" | "ai" | ...
  label: string;
  kind: "offline" | "ai";
}

interface KaakatuSettings {
  // language code → ordered enabled source ids (user-configurable)
  vocabSources: Record<string, string[]>;
}

// defaults
const DEFAULT_VOCAB_SOURCES = {
  zh: ["cccedict", "wiktionary", "ai"],
  ja: ["wordnet-ja", "wiktionary", "ai"],
  es: ["wordnet-es", "wiktionary", "ai"],
  fr: ["wordnet-fr", "wiktionary", "ai"],
  pt: ["wordnet-pt", "wiktionary", "ai"],
  it: ["wordnet-it", "wiktionary", "ai"],
  de: ["odenet", "wiktionary", "ai"],
  ko: ["wiktionary", "ai"],
  hi: ["wiktionary", "ai"],
  sw: ["ai", "wiktionary"],
};
```

## Rollout tiers

- **Tier 1 — WordNet configs + the source settings.** Add `ja fr pt it`
  providers (config objects only) and the per-language source-selection UI.
  Near-zero new logic; proves the user-choice model on languages that already
  have a good offline source.
- **Tier 2 — German + Wiktionary.** Add the `OdeNetProvider` (`de`, separate
  URL, same parser) and a `WiktionaryProvider` (Kaikki JSON → `VocabEntry`).
  Unlocks `de`, and `ko`/`hi` via Wiktionary.
- **Tier 3 — AI provider.** Add the `AiProvider` (reuse `src/ai.ts`, cache per
  word) and wire `sw` (and any language where the user disables offline
  sources). This is the universal fallback that makes every language work.

## Architecture changes

1. **Per-provider `speechRegion`** — the 🔊 button uses `TTS.detectLang()`
   (script-only, wrong for Latin/Devanagari). Pass the reference's region
   (`zh-CN`, `ja-JP`, `es-ES`, `fr-FR`, `pt-BR`, `it-IT`, `de-DE`, `ko-KR`,
   `hi-IN`, `sw-KE`) through to `TTS.speak`.
2. **Dual-source merge** for Italian (`omw-it` + `omw-iwn`) — or start with
   `omw-it` only and merge later.
3. **Tatoeba codes** per language (already parameterized): `cmn jpn spa fra
   por ita deu kor hin swh`.
4. **Optional readings** — `ja`/`ko`/`hi` have no WordNet reading; optionally
   fill via the existing `pronunciation()` (Google `dt=rm` romanization).
5. **Snowball stemmers** — `french`, `german`, `portuguese`, `italian`,
   `spanish`; none for `ja ko hi sw` (prefix match only).
