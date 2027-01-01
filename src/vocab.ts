import {
  App,
  ItemView,
  MarkdownRenderer,
  Notice,
  WorkspaceLeaf,
  requestUrl,
  setIcon,
} from "obsidian";
import { convert } from "pinyin-pro";
import { buildCardMarkdown, appendCardToNote } from "./cards";
import { TTS } from "./tts";
import {
  spanishProvider,
  japaneseProvider,
  frenchProvider,
  portugueseProvider,
  italianProvider,
  germanProvider,
} from "./wordnet";
import { AiProvider, setAiResolver } from "./ai-dict";
import { LANGUAGES, LanguageDef } from "./vocab-config";
import type KaakatuPlugin from "./main";

export const VIEW_TYPE_VOCAB = "kaakatu-vocab-view";

const DICT_URL =
  "https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz";
const CACHE_DIR = ".obsidian/plugins/kaakatu/cache";
const CACHE_PATH = `${CACHE_DIR}/cc-cedict.txt.gz`;

/** A dictionary entry, normalized across providers. */
export interface VocabEntry {
  /** Display form (simplified hanzi, or a lemma for other languages). */
  headword: string;
  /** Alternate surface form (e.g. traditional hanzi) when it differs. */
  surface?: string;
  /** Pronunciation/reading (pinyin). Absent for sources with no phonetics. */
  reading?: string;
  definitions: string[];
  pos?: string;
  /** Provenance (for attribution). */
  source: string;
}

/**
 * A dictionary backend: loads its own index, then answers synchronous lookups.
 * Step 1 has one provider (CC-CEDICT); WordNet/OMW providers plug in later.
 */
export interface DictionaryProvider {
  id: string;
  label: string;
  /** Language codes this provider serves (for future routing). */
  languages: string[];
  readonly loaded: boolean;
  readonly count: number;
  ensureLoaded(app: App): Promise<void>;
  lookup(query: string): Promise<VocabEntry[]>;
}

/** Raw CC-CEDICT record (internal to the CC-CEDICT provider). */
interface CedictEntry {
  traditional: string;
  simplified: string;
  pinyin: string; // raw tone-numbered; ü written as "u:"
  definitions: string[];
}

/** tone marks → tone numbers, ü/u: → v, flatten to alphanumerics. */
function toNumbered(input: string): string {
  let s = input.toLowerCase();
  if (/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/.test(s)) {
    s = convert(s, { format: "symbolToNum" });
  }
  return s
    .replace(/u:/g, "v")
    .replace(/ü/g, "v")
    .replace(/[^a-z0-9]/g, "");
}

function toToneless(input: string): string {
  return toNumbered(input).replace(/[0-9]/g, "");
}

/** Tone-numbered CC-CEDICT pinyin → tone-marked for display (ni3 hao3 → nǐ hǎo). */
function toDisplayPinyin(raw: string): string {
  const numbered = raw.toLowerCase().replace(/u:/g, "v").replace(/ü/g, "v");
  try {
    return convert(numbered, { format: "numToSymbol" }).replace(/5/g, "");
  } catch {
    return raw;
  }
}

/** Parse one CC-CEDICT line:  Trad Simp [pin1 yin1] /def1/def2/ */
function parseLine(line: string): CedictEntry | null {
  const m = line.match(/^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+\/(.+)\/$/);
  if (!m) return null;
  return {
    traditional: m[1],
    simplified: m[2],
    pinyin: m[3],
    definitions: m[4].split("/"),
  };
}

async function gunzip(buffer: ArrayBuffer): Promise<string> {
  const ds = new DecompressionStream("gzip");
  const stream = new Blob([buffer]).stream().pipeThrough(ds);
  return new Response(stream).text();
}

function toVocabEntry(e: CedictEntry): VocabEntry {
  return {
    headword: e.simplified,
    surface: e.traditional !== e.simplified ? e.traditional : undefined,
    reading: toDisplayPinyin(e.pinyin),
    definitions: e.definitions,
    source: "cccedict",
  };
}

/** CC-CEDICT provider: hanzi + pinyin → English gloss, fully offline. */
class CcedictProvider implements DictionaryProvider {
  readonly id = "cccedict";
  readonly label = "CC-CEDICT (Chinese)";
  readonly languages = ["zh", "zh-CN", "zh-TW"];

  private byHanzi = new Map<string, CedictEntry>();
  private byNumbered = new Map<string, CedictEntry[]>();
  private byToneless = new Map<string, CedictEntry[]>();
  private _loaded = false;
  private loading: Promise<void> | null = null;
  private _count = 0;

  get loaded(): boolean {
    return this._loaded;
  }

  get count(): number {
    return this._count;
  }

  async ensureLoaded(app: App): Promise<void> {
    if (this._loaded) return;
    if (this.loading) return this.loading;
    this.loading = this.load(app).catch((err) => {
      this.loading = null; // allow a retry on the next call
      throw err;
    });
    await this.loading;
  }

  private async load(app: App): Promise<void> {
    const adapter = app.vault.adapter;

    let buffer: ArrayBuffer;
    if (await adapter.exists(CACHE_PATH)) {
      buffer = await adapter.readBinary(CACHE_PATH);
    } else {
      const res = await requestUrl({ url: DICT_URL });
      buffer = res.arrayBuffer;
      if (!(await adapter.exists(CACHE_DIR))) {
        await adapter.mkdir(CACHE_DIR);
      }
      await adapter.writeBinary(CACHE_PATH, buffer);
    }

    const text = await gunzip(buffer);
    for (const line of text.split(/\r?\n/)) {
      if (!line || line.startsWith("#")) continue;
      const e = parseLine(line);
      if (!e) continue;
      this._count++;

      this.byHanzi.set(e.simplified, e);
      if (e.traditional !== e.simplified) this.byHanzi.set(e.traditional, e);

      const num = toNumbered(e.pinyin);
      if (!this.byNumbered.has(num)) this.byNumbered.set(num, []);
      this.byNumbered.get(num)!.push(e);

      const noTone = toToneless(e.pinyin);
      if (!this.byToneless.has(noTone)) this.byToneless.set(noTone, []);
      this.byToneless.get(noTone)!.push(e);
    }

    this._loaded = true;
  }

  /** Look up a word: exact hanzi → exact pinyin → toneless → prefix. */
  async lookup(query: string): Promise<VocabEntry[]> {
    const q = query.trim();
    if (!q) return [];

    const hanzi = this.byHanzi.get(q);
    if (hanzi) return [toVocabEntry(hanzi)];

    const seen = new Set<string>();
    const out: CedictEntry[] = [];
    const push = (arr: CedictEntry[] | undefined) => {
      if (!arr) return;
      for (const e of arr) {
        if (!seen.has(e.simplified)) {
          seen.add(e.simplified);
          out.push(e);
        }
      }
    };

    push(this.byNumbered.get(toNumbered(q)));
    push(this.byToneless.get(toToneless(q)));
    if (out.length) return out.slice(0, 50).map(toVocabEntry);

    return this.prefix(q);
  }

  private prefix(q: string): VocabEntry[] {
    const seen = new Set<string>();
    const out: CedictEntry[] = [];
    const low = q.toLowerCase();

    for (const [key, e] of this.byHanzi) {
      if (!key.startsWith(q)) continue;
      if (!seen.has(e.simplified)) {
        seen.add(e.simplified);
        out.push(e);
      }
      if (out.length >= 20) return out.map(toVocabEntry);
    }

    for (const [key, arr] of this.byToneless) {
      if (!key.startsWith(low)) continue;
      for (const e of arr) {
        if (!seen.has(e.simplified)) {
          seen.add(e.simplified);
          out.push(e);
        }
        if (out.length >= 20) return out.map(toVocabEntry);
      }
    }

    return out.map(toVocabEntry);
  }
}

// Source registry: source id → provider instance.
const ccedictProvider = new CcedictProvider();
const sources: Record<string, DictionaryProvider> = {
  cccedict: ccedictProvider,
  "wordnet-ja": japaneseProvider,
  "wordnet-es": spanishProvider,
  "wordnet-fr": frenchProvider,
  "wordnet-pt": portugueseProvider,
  "wordnet-it": italianProvider,
  "wordnet-de": germanProvider,
  "ai-zh": new AiProvider("zh"),
  "ai-ja": new AiProvider("ja"),
  "ai-es": new AiProvider("es"),
  "ai-fr": new AiProvider("fr"),
  "ai-pt": new AiProvider("pt"),
  "ai-it": new AiProvider("it"),
  "ai-de": new AiProvider("de"),
  "ai-ko": new AiProvider("ko"),
  "ai-hi": new AiProvider("hi"),
  "ai-sw": new AiProvider("sw"),
};

interface Example {
  text: string;
  translation: string;
}

const exampleCache = new Map<string, Example[]>();

function findEnglish(translations: unknown): string {
  if (!Array.isArray(translations)) return "";
  for (const group of translations) {
    if (!Array.isArray(group)) continue;
    for (const t of group) {
      if (
        t &&
        typeof t === "object" &&
        (t as { lang?: string }).lang === "eng" &&
        typeof (t as { text?: string }).text === "string"
      ) {
        return (t as { text: string }).text;
      }
    }
  }
  return "";
}

/** Example sentences from Tatoeba (CC BY 2.0 FR). Chinese → English for now. */
async function fetchExamples(word: string, from: string): Promise<Example[]> {
  const url =
    "https://tatoeba.org/en/api_v0/search" +
    `?from=${from}&to=eng&query=${encodeURIComponent(word)}`;
  const res = await requestUrl({ url });
  const data = res.json as {
    results?: Array<{ text?: string; translations?: unknown }>;
  };

  const out: Example[] = [];
  for (const r of data?.results ?? []) {
    const text = typeof r?.text === "string" ? r.text : "";
    const translation = findEnglish(r?.translations);
    if (text && translation) out.push({ text, translation });
    if (out.length >= 4) break;
  }
  return out;
}

/** Side-panel dictionary: search pinyin or hanzi, read aloud, harvest. */
export class VocabView extends ItemView {
  private inputEl: HTMLInputElement;
  private statusEl: HTMLElement;
  private resultsEl: HTMLElement;
  private langEl: HTMLSelectElement;
  private debounce = 0;

  constructor(leaf: WorkspaceLeaf, private plugin: KaakatuPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_VOCAB;
  }

  getDisplayText(): string {
    return "Vocabulary";
  }

  getIcon(): string {
    return "languages";
  }

  async onOpen() {
    const container = this.contentEl;
    container.empty();
    container.addClass("kaakatu-vocab");

    const header = container.createDiv({ cls: "lg-header" });
    const heading = header.createDiv({ cls: "kaakatu-read-heading" });
    heading.createEl("h4", { text: "Vocabulary" });
    heading.createEl("p", {
      text: "Look up a word",
      cls: "kaakatu-read-subtext",
    });

    this.langEl = header.createEl("select", { cls: "kaakatu-vocab-lang" });
    for (const lang of LANGUAGES) {
      const opt = this.langEl.createEl("option", { text: lang.label });
      opt.value = lang.id;
    }
    this.langEl.addEventListener("change", () => void this.onLanguageChanged());

    const form = container.createDiv({ cls: "kaakatu-vocab-form" });
    this.inputEl = form.createEl("input", {
      cls: "kaakatu-vocab-input",
      type: "text",
      placeholder: "你好 · nǐ hǎo · hola",
    });
    const btn = form.createEl("button", {
      cls: "kaakatu-vocab-search",
      text: "Search",
    });
    btn.setAttribute("type", "button");

    this.statusEl = container.createDiv({ cls: "kaakatu-vocab-status" });
    this.resultsEl = container.createDiv({ cls: "kaakatu-vocab-results" });

    this.inputEl.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        void this.runSearch();
      }
    });
    this.inputEl.addEventListener("input", () => {
      window.clearTimeout(this.debounce);
      this.debounce = window.setTimeout(() => void this.runSearch(), 250);
    });
    btn.addEventListener("click", () => void this.runSearch());

    // Wire the plugin's AI config into the AI dictionary provider.
    setAiResolver(() => {
      const hasAi =
        this.plugin.getApiKey() !== "" ||
        this.plugin.settings.aiProvider === "local";
      return hasAi ? this.plugin.resolveAi() : null;
    });

    this.renderStatus("Loading dictionary…");
    void this.initDictionary();
  }

  private async initDictionary() {
    const primary = this.primarySource();
    if (primary) await this.ensureLoaded(primary);
  }

  private activeLanguage(): LanguageDef {
    const id = this.langEl?.value;
    return LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0];
  }

  /** The enabled, ordered source ids for a language. */
  private sourcesFor(lang: LanguageDef): string[] {
    const configured = this.plugin.settings.vocabSources?.[lang.id];
    return configured !== undefined ? configured : lang.defaultEnabled;
  }

  /** The first source of the active language (drives the status line). */
  private primarySource(): DictionaryProvider | undefined {
    const lang = this.activeLanguage();
    return sources[this.sourcesFor(lang)[0]];
  }

  private statusFor(p: DictionaryProvider): string {
    return p.id.startsWith("ai-")
      ? "AI definitions · online (cached)"
      : `${p.count.toLocaleString()} words · ${p.label} · offline`;
  }

  private async ensureLoaded(p: DictionaryProvider): Promise<boolean> {
    if (p.loaded) return true;
    this.renderStatus(`Loading ${p.label}…`);
    try {
      await p.ensureLoaded(this.app);
      this.renderStatus(this.statusFor(p));
      return true;
    } catch (err) {
      this.renderStatus(
        `Dictionary failed — ${err instanceof Error ? err.message : err}`
      );
      return false;
    }
  }

  private async onLanguageChanged() {
    const primary = this.primarySource();
    if (primary) await this.ensureLoaded(primary);
    void this.runSearch();
  }

  /** Called from the "Look up selection" command with a pre-filled query. */
  async search(query: string) {
    if (!this.inputEl) return;
    this.inputEl.value = query;
    await this.runSearch();
  }

  private async runSearch() {
    const q = this.inputEl.value.trim();
    if (!q) {
      this.renderResults([], undefined);
      return;
    }

    const lang = this.activeLanguage();
    const ids = this.sourcesFor(lang);

    if (!ids.length) {
      this.renderStatus("No dictionary sources enabled (Settings → Vocabulary)");
      this.renderResults([], q);
      return;
    }

    // Load the primary source for the status line; don't abort the chain if it
    // fails — lookupChain() falls through to the next enabled source.
    const primary = sources[ids[0]];
    if (primary && !primary.loaded) {
      await this.ensureLoaded(primary);
    }

    this.renderResults(await this.lookupChain(ids, q), q);
  }

  /** Try each enabled source in order; first non-empty result wins. */
  private async lookupChain(ids: string[], q: string): Promise<VocabEntry[]> {
    for (const id of ids) {
      const provider = sources[id];
      if (!provider) continue;
      try {
        await provider.ensureLoaded(this.app);
        const results = await provider.lookup(q);
        if (results.length) return results;
      } catch {
        // try the next source
      }
    }
    return [];
  }

  private renderStatus(text: string) {
    this.statusEl.setText(text);
  }

  private renderResults(results: VocabEntry[], query: string | undefined) {
    this.resultsEl.empty();
    if (!results.length) {
      this.resultsEl.createEl("p", {
        text: query ? `No matches for “${query}”.` : "Type a word to look up.",
        cls: "lg-empty",
      });
      return;
    }

    let firstExpand: (() => void) | null = null;
    for (const e of results) {
      const expand = this.renderEntry(e);
      if (!firstExpand) firstExpand = expand;
    }

    // Auto-open examples when there's a single unambiguous match.
    if (results.length === 1 && firstExpand) firstExpand();
  }

  private renderEntry(e: VocabEntry): () => void {
    const row = this.resultsEl.createDiv({ cls: "kaakatu-vocab-row" });

    const head = row.createDiv({ cls: "kaakatu-vocab-head" });
    const wordEl = head.createDiv({ cls: "kaakatu-vocab-word" });
    const headwordEl = wordEl.createSpan({ cls: "kaakatu-vocab-headword" });
    void MarkdownRenderer.render(this.app, e.headword, headwordEl, "", this);
    if (e.surface) {
      const surfaceEl = wordEl.createSpan({ cls: "kaakatu-vocab-trad" });
      void MarkdownRenderer.render(this.app, e.surface, surfaceEl, "", this);
    }
    if (e.reading) {
      wordEl.createSpan({ cls: "kaakatu-vocab-pinyin", text: e.reading });
    }

    const actions = head.createDiv({ cls: "kaakatu-vocab-actions" });
    const speak = actions.createEl("button", { cls: "lg-replay-btn" });
    speak.setAttribute("type", "button");
    speak.setAttribute("aria-label", "Read this word");
    speak.setAttribute("title", "Read this word aloud");
    setIcon(speak, "volume-2");
    speak.addEventListener("click", () =>
      void TTS.speak(this.app, e.headword, this.plugin.settings)
    );

    const harvest = actions.createEl("button", { cls: "lg-replay-btn" });
    harvest.setAttribute("type", "button");
    harvest.setAttribute("aria-label", "Harvest this word");
    harvest.setAttribute("title", "Harvest as a flashcard");
    setIcon(harvest, "sprout");
    harvest.addEventListener("click", () => void this.harvest(e));

    row.createDiv({
      cls: "kaakatu-vocab-defs",
      text: e.definitions.slice(0, 4).join(" · "),
    });

    const exToggle = row.createEl("button", {
      cls: "kaakatu-vocab-examples-toggle",
      text: "Examples",
    });
    exToggle.setAttribute("type", "button");
    const exContainer = row.createDiv({ cls: "kaakatu-vocab-examples" });
    exContainer.style.display = "none";

    const expand = () => void this.toggleExamples(e, exToggle, exContainer);
    exToggle.addEventListener("click", expand);
    return expand;
  }

  private async toggleExamples(
    e: VocabEntry,
    toggle: HTMLElement,
    container: HTMLElement
  ) {
    if (container.style.display !== "none") {
      container.style.display = "none";
      toggle.setText("Examples");
      return;
    }

    container.style.display = "block";
    toggle.setText("Examples ▾");

    const from = this.activeLanguage().tatoeba;
    const cacheKey = `${from}:${e.headword}`;

    if (exampleCache.has(cacheKey)) {
      this.renderExamples(container, exampleCache.get(cacheKey)!);
      return;
    }

    container.empty();
    container.createEl("p", {
      text: "Loading examples…",
      cls: "kaakatu-vocab-examples-note",
    });

    try {
      const examples = await fetchExamples(e.headword, from);
      exampleCache.set(cacheKey, examples);
      container.empty();
      this.renderExamples(container, examples);
    } catch {
      container.empty();
      container.createEl("p", {
        text: "Couldn't load examples.",
        cls: "kaakatu-vocab-examples-note",
      });
    }
  }

  private renderExamples(container: HTMLElement, examples: Example[]) {
    if (!examples.length) {
      container.createEl("p", {
        text: "No example sentences found.",
        cls: "kaakatu-vocab-examples-note",
      });
      return;
    }

    for (const ex of examples) {
      const item = container.createDiv({ cls: "kaakatu-vocab-example" });
      const textEl = item.createDiv({ cls: "kaakatu-vocab-example-text" });
      void MarkdownRenderer.render(this.app, ex.text, textEl, "", this);
      if (ex.translation) {
        item.createDiv({ cls: "kaakatu-vocab-example-trans", text: ex.translation });
      }
    }
  }

  private async harvest(e: VocabEntry) {
    const card = buildCardMarkdown(
      e.headword,
      e.definitions.slice(0, 3).join("; "),
      e.reading,
      undefined,
      this.plugin.settings.cardFormat
    );

    const folder = this.plugin.settings.notesFolder;
    const path = folder ? `${folder}/Vocabulary.md` : "Vocabulary.md";

    try {
      await appendCardToNote(
        this.app.vault,
        path,
        card,
        this.plugin.settings.deckTag
      );
      new Notice(`Kaakatu: planted ${e.headword} → ${path}`);
    } catch (err) {
      new Notice(
        `Kaakatu: failed — ${err instanceof Error ? err.message : err}`
      );
    }
  }
}
