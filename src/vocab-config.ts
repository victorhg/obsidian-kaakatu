/** A toggleable dictionary source for a language (offline-first order). */
export interface SourceDef {
  id: string;
  label: string;
}

/** A target language with its available sources and default enabled chain. */
export interface LanguageDef {
  id: string;
  label: string;
  /** ISO 639-3 code used for Tatoeba example sentences. */
  tatoeba: string;
  /** All toggleable sources, ordered offline-first (then AI). */
  sources: SourceDef[];
  /** Source ids enabled by default. */
  defaultEnabled: string[];
}

function w(label: string, id: string): SourceDef {
  return { id, label };
}

export const LANGUAGES: LanguageDef[] = [
  {
    id: "zh",
    label: "中文",
    tatoeba: "cmn",
    sources: [w("CC-CEDICT", "cccedict"), w("AI", "ai-zh")],
    defaultEnabled: ["cccedict"],
  },
  {
    id: "ja",
    label: "日本語",
    tatoeba: "jpn",
    sources: [w("WordNet", "wordnet-ja"), w("AI", "ai-ja")],
    defaultEnabled: ["wordnet-ja"],
  },
  {
    id: "es",
    label: "Español",
    tatoeba: "spa",
    sources: [w("WordNet", "wordnet-es"), w("AI", "ai-es")],
    defaultEnabled: ["wordnet-es"],
  },
  {
    id: "fr",
    label: "Français",
    tatoeba: "fra",
    sources: [w("WordNet", "wordnet-fr"), w("AI", "ai-fr")],
    defaultEnabled: ["wordnet-fr"],
  },
  {
    id: "pt",
    label: "Português",
    tatoeba: "por",
    sources: [w("WordNet", "wordnet-pt"), w("AI", "ai-pt")],
    defaultEnabled: ["wordnet-pt"],
  },
  {
    id: "it",
    label: "Italiano",
    tatoeba: "ita",
    sources: [w("WordNet", "wordnet-it"), w("AI", "ai-it")],
    defaultEnabled: ["wordnet-it"],
  },
  {
    id: "de",
    label: "Deutsch",
    tatoeba: "deu",
    sources: [w("WordNet", "wordnet-de"), w("AI", "ai-de")],
    defaultEnabled: ["wordnet-de"],
  },
  {
    id: "ko",
    label: "한국어",
    tatoeba: "kor",
    sources: [w("AI", "ai-ko")],
    defaultEnabled: ["ai-ko"],
  },
  {
    id: "hi",
    label: "हिन्दी",
    tatoeba: "hin",
    sources: [w("AI", "ai-hi")],
    defaultEnabled: ["ai-hi"],
  },
  {
    id: "sw",
    label: "Kiswahili",
    tatoeba: "swh",
    sources: [w("AI", "ai-sw")],
    defaultEnabled: ["ai-sw"],
  },
];

export function languageById(id: string): LanguageDef | undefined {
  return LANGUAGES.find((l) => l.id === id);
}
