import { App, requestUrl } from "obsidian";
import { newStemmer, Stemmer } from "snowball-stemmers";
import { XMLParser } from "fast-xml-parser";
import { XzReadableStream } from "xz-decompress";
import { parseTar } from "nanotar";
import type { VocabEntry, DictionaryProvider } from "./vocab";

const OMW_BASE = "https://github.com/omwn/omw-data/releases/download/v1.4";
const EWN_URL =
  "https://github.com/globalwordnet/english-wordnet/releases/download/2025-edition/english-wordnet-2025.xml.gz";
const CACHE_DIR = ".obsidian/plugins/kaakatu/cache";

const POS_LABELS: Record<string, string> = {
  n: "noun",
  v: "verb",
  a: "adjective",
  s: "adjective",
  r: "adverb",
};

function mapPos(code?: string): string {
  if (!code) return "";
  return POS_LABELS[code] ?? code;
}

interface WordnetSense {
  /** Present only during parse/backfill; stripped before caching. */
  synsetId?: string;
  definition: string;
  pos: string;
}

interface WordnetConfig {
  id: string;
  langCode: string;
  label: string;
  url: string;
  /** Snowball algorithm name (e.g. "spanish"); omit for non-inflected scripts. */
  stemmer?: string;
}

function ensureArray<T>(v: T | T[] | undefined): T[] {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

function textOf(node: unknown): string {
  if (typeof node === "string") return node;
  if (node && typeof node === "object" && "#text" in (node as object)) {
    const t = (node as Record<string, unknown>)["#text"];
    return typeof t === "string" ? t : "";
  }
  return "";
}

/** "omw-es-00001740-a" → "00001740-a" (PWN offset + POS). */
function extractOffset(synsetId: string): string | null {
  const m = synsetId.match(/(\d+-[nvasr])$/);
  return m ? m[1] : null;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

async function gunzip(buffer: ArrayBuffer): Promise<string> {
  const ds = new DecompressionStream("gzip");
  const stream = new Blob([buffer]).stream().pipeThrough(ds);
  return new Response(stream).text();
}

/**
 * WN-LMF XML → word (lowercased, underscores→spaces) → senses.
 * OMW non-English wordnets carry no definitions; those are backfilled from
 * English WordNet by synset offset afterwards.
 */
function parseWnLmf(xml: string): Record<string, WordnetSense[]> {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    isArray: (name) =>
      ["LexicalEntry", "Sense", "Synset", "Definition"].includes(name),
  });
  const doc = parser.parse(xml) as any;
  const lexicon = doc.LexicalResource?.Lexicon;
  if (!lexicon) throw new Error("Invalid WN-LMF: missing Lexicon");

  const synsets = new Map<string, { definition: string; pos: string }>();
  for (const s of ensureArray(lexicon.Synset)) {
    const id = s["@_id"];
    if (typeof id !== "string") continue;
    const defs = ensureArray(s.Definition);
    const definition = defs.map(textOf).find((d) => d.length > 0) ?? "";
    synsets.set(id, {
      definition,
      pos: mapPos(s["@_partOfSpeech"] as string),
    });
  }

  const index: Record<string, WordnetSense[]> = Object.create(null);
  for (const e of ensureArray(lexicon.LexicalEntry)) {
    const lemma = e.Lemma;
    const writtenForm = lemma?.["@_writtenForm"];
    if (typeof writtenForm !== "string" || !writtenForm) continue;

    const word = writtenForm.toLowerCase().replace(/_/g, " ");
    for (const s of ensureArray(e.Sense)) {
      const synsetId = s["@_synset"] as string | undefined;
      const syn =
        typeof synsetId === "string" ? synsets.get(synsetId) : undefined;
      if (!syn) continue;
      if (!index[word]) index[word] = [];
      index[word].push({
        synsetId,
        definition: syn.definition,
        pos: syn.pos,
      });
    }
  }

  return index;
}

/**
 * Build a PWN-offset → English-definition map from Open English WordNet 2025.
 * Regex extraction over the ~89 MB XML — linear and low-memory, unlike a full
 * XML parse (~440 MB heap).
 */
async function fetchEnglishDefinitions(): Promise<Map<string, string>> {
  const res = await requestUrl({ url: EWN_URL });
  const xml = await gunzip(res.arrayBuffer);

  const defs = new Map<string, string>();
  const re = /<Synset id="([^"]+)"[^>]*>([\s\S]*?)<\/Synset>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const offset = extractOffset(m[1]);
    if (!offset) continue;
    const dm = m[2].match(/<Definition[^>]*>([\s\S]*?)<\/Definition>/);
    if (dm) defs.set(offset, decodeEntities(dm[1]));
  }
  return defs;
}

/** Fill empty senses with English definitions by synset offset. */
function backfill(
  index: Record<string, WordnetSense[]>,
  enDefs: Map<string, string>
): number {
  let filled = 0;
  for (const senses of Object.values(index)) {
    for (const s of senses) {
      if (s.definition) continue;
      const offset = s.synsetId ? extractOffset(s.synsetId) : null;
      if (!offset) continue;
      const def = enDefs.get(offset);
      if (def) {
        s.definition = def;
        filled++;
      }
    }
  }
  return filled;
}

/** WordNet/OMW provider: downloads WN-LMF, parses, stems, and looks up. */
export class WordnetProvider implements DictionaryProvider {
  readonly id: string;
  readonly label: string;
  readonly languages: string[];

  private index = new Map<string, WordnetSense[]>();
  private stemIndex = new Map<string, string[]>();
  private stemmer: Stemmer | null;
  private _loaded = false;
  private _count = 0;
  private loading: Promise<void> | null = null;
  private cachePath: string;

  constructor(private cfg: WordnetConfig) {
    this.id = cfg.id;
    this.label = cfg.label;
    this.languages = [cfg.langCode];
    this.stemmer = cfg.stemmer ? newStemmer(cfg.stemmer) : null;
    this.cachePath = `${CACHE_DIR}/wordnet-${cfg.langCode}.json`;
  }

  get loaded(): boolean {
    return this._loaded;
  }

  get count(): number {
    return this._count;
  }

  async ensureLoaded(app: App): Promise<void> {
    if (this._loaded) return;
    if (this.loading) return this.loading;
    this.loading = this.load(app);
    await this.loading;
  }

  private async load(app: App): Promise<void> {
    const adapter = app.vault.adapter;

    let senses: Record<string, WordnetSense[]>;
    if (await adapter.exists(this.cachePath)) {
      senses = JSON.parse(await adapter.read(this.cachePath));
    } else {
      const xml = await this.downloadXml();
      senses = parseWnLmf(xml);

      const enDefs = await fetchEnglishDefinitions();
      backfill(senses, enDefs);

      // Strip the synsetId (only needed during backfill) to keep the cache lean.
      for (const list of Object.values(senses)) {
        for (const s of list) delete s.synsetId;
      }

      if (!(await adapter.exists(CACHE_DIR))) await adapter.mkdir(CACHE_DIR);
      await adapter.write(this.cachePath, JSON.stringify(senses));
    }

    for (const [word, s] of Object.entries(senses)) {
      this.index.set(word, s);
      this._count++;
      if (this.stemmer) {
        const stem = this.stemmer.stem(word);
        if (!this.stemIndex.has(stem)) this.stemIndex.set(stem, []);
        this.stemIndex.get(stem)!.push(word);
      }
    }

    this._loaded = true;
  }

  private async downloadXml(): Promise<string> {
    const res = await requestUrl({ url: this.cfg.url });
    const xz = new XzReadableStream(new Blob([res.arrayBuffer]).stream());
    const tarBuffer = new Uint8Array(await new Response(xz).arrayBuffer());
    const files = parseTar(tarBuffer);
    const xml = files.find(
      (f) => f.name.endsWith(".xml") && f.type !== "directory" && f.text
    );
    if (!xml) {
      throw new Error(
        "No XML in archive: " + files.map((f) => f.name).join(", ")
      );
    }
    return xml.text;
  }

  /** Look up a word: direct → stemmed → prefix. */
  lookup(query: string): VocabEntry[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const direct = this.index.get(q);
    if (direct) return [this.toEntry(q, direct)];

    if (this.stemmer) {
      const stem = this.stemmer.stem(q);
      const lemmas = this.stemIndex.get(stem);
      if (lemmas?.length) {
        const sorted = [...lemmas].sort((a, b) => a.length - b.length);
        for (const lemma of sorted) {
          const senses = this.index.get(lemma);
          if (senses) return [this.toEntry(lemma, senses)];
        }
      }
    }

    return this.prefix(q);
  }

  private prefix(q: string): VocabEntry[] {
    const out: VocabEntry[] = [];
    for (const [word, senses] of this.index) {
      if (word.startsWith(q)) {
        out.push(this.toEntry(word, senses));
        if (out.length >= 20) break;
      }
    }
    return out;
  }

  private toEntry(word: string, senses: WordnetSense[]): VocabEntry {
    const definitions: string[] = [];
    const seen = new Set<string>();
    let pos = "";
    for (const s of senses) {
      if (s.definition && !seen.has(s.definition)) {
        seen.add(s.definition);
        definitions.push(s.definition);
      }
      if (!pos && s.pos) pos = s.pos;
      if (definitions.length >= 4) break;
    }
    return {
      headword: word,
      definitions,
      pos: pos || undefined,
      source: "wordnet",
    };
  }
}

/** Pilot: Spanish via Open Multilingual WordNet (English definitions backfilled). */
export const spanishProvider = new WordnetProvider({
  id: "wordnet-es",
  langCode: "es",
  label: "Español (OMW)",
  url: `${OMW_BASE}/omw-es-1.4.tar.xz`,
  stemmer: "spanish",
});
