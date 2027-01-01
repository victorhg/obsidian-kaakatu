import { Notice } from "obsidian";
import { chatCompletion } from "./ai";
import type { AiConfig } from "./ai";
import type { VocabEntry, DictionaryProvider } from "./vocab";

/**
 * AI-backed dictionary provider: defines a word on demand via the configured
 * AI provider, cached per word. This is the universal fallback for languages
 * with no offline wordnet (ko / hi / sw), and later a per-language source
 * option for every language.
 */

type AiResolver = () => AiConfig | null;

let resolver: AiResolver = () => null;
let warned = false;

/** Wire the plugin's AI config into the provider (set once the view opens). */
export function setAiResolver(fn: AiResolver): void {
  resolver = fn;
}

const cache = new Map<string, VocabEntry[]>();

const LANG_NAMES: Record<string, string> = {
  ko: "Korean",
  hi: "Hindi",
  sw: "Swahili",
};

function buildPrompt(langName: string, word: string): string {
  return (
    `You are a concise dictionary. Define the ${langName} word "${word}" in English. ` +
    `Return a JSON object with a "definitions" array of 1 to 4 short English definitions. ` +
    `Return ONLY valid JSON, nothing else.`
  );
}

/** Extract a JSON object/array from a model reply (handles code fences). */
function extractJson(s: string): string | null {
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();
  const brace = s.match(/\{[\s\S]*\}/);
  if (brace) return brace[0];
  const arr = s.match(/\[[\s\S]*\]/);
  if (arr) return arr[0];
  return null;
}

function parseDefinitions(raw: string): string[] {
  const json = extractJson(raw);
  if (json) {
    try {
      const obj = JSON.parse(json) as unknown;
      const list = Array.isArray(obj)
        ? obj
        : (obj as { definitions?: unknown }).definitions;
      if (Array.isArray(list)) {
        return list
          .filter((d): d is string => typeof d === "string" && d.trim().length > 0)
          .slice(0, 4);
      }
    } catch {
      // fall through to the plain-text path
    }
  }

  return raw
    .split(/\n+/)
    .map((l) => l.replace(/^[-•*\d.)\s]+/, "").trim())
    .filter((l) => l.length > 0)
    .slice(0, 4);
}

export class AiProvider implements DictionaryProvider {
  readonly id: string;
  readonly label: string;
  readonly languages: string[];
  readonly loaded = true;
  readonly count = 0;

  constructor(private langCode: string, label: string) {
    this.id = `ai-${langCode}`;
    this.label = label;
    this.languages = [langCode];
  }

  async ensureLoaded(): Promise<void> {
    // Nothing to download — definitions are generated on demand.
  }

  async lookup(query: string): Promise<VocabEntry[]> {
    const ai = resolver();
    if (!ai) {
      if (!warned) {
        warned = true;
        new Notice(
          "Kaakatu: configure an AI provider (Settings → Kaakatu → AI) to look up this language.",
          10000
        );
      }
      return [];
    }

    const q = query.trim();
    if (!q) return [];

    const key = `${this.langCode}:${q.toLowerCase()}`;
    const cached = cache.get(key);
    if (cached) return cached;

    const langName = LANG_NAMES[this.langCode] ?? this.langCode;
    try {
      const raw = await chatCompletion(
        [{ role: "user", content: buildPrompt(langName, q) }],
        ai
      );
      const definitions = parseDefinitions(raw);
      if (!definitions.length) return [];

      const entry: VocabEntry = { headword: q, definitions, source: "ai" };
      cache.set(key, [entry]);
      return [entry];
    } catch {
      return [];
    }
  }
}

export const koreanProvider = new AiProvider("ko", "한국어 (AI)");
export const hindiProvider = new AiProvider("hi", "हिन्दी (AI)");
export const swahiliProvider = new AiProvider("sw", "Kiswahili (AI)");
