import { requestUrl } from "obsidian";

export type AiProvider = "openai" | "deepseek" | "anthropic" | "local";

export interface AiConfig {
  provider: AiProvider;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Default endpoints + models when the user leaves base URL / model blank. */
export const PROVIDER_DEFAULTS: Record<
  AiProvider,
  { baseUrl: string; model: string }
> = {
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  deepseek: { baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  anthropic: {
    baseUrl: "https://api.anthropic.com/v1",
    model: "claude-3-5-haiku-latest",
  },
  local: { baseUrl: "http://localhost:11434/v1", model: "llama3.2" },
};

export function resolveAiConfig(
  provider: string,
  baseUrl: string,
  model: string,
  apiKey: string
): AiConfig {
  const p = (provider in PROVIDER_DEFAULTS ? provider : "openai") as AiProvider;
  const def = PROVIDER_DEFAULTS[p];
  return {
    provider: p,
    baseUrl: (baseUrl || "").trim() || def.baseUrl,
    model: (model || "").trim() || def.model,
    apiKey: apiKey || "",
  };
}

async function openAiCompatible(
  messages: ChatMessage[],
  cfg: AiConfig
): Promise<string> {
  const url = cfg.baseUrl.replace(/\/+$/, "") + "/chat/completions";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;

  const res = await requestUrl({
    url,
    method: "POST",
    headers,
    body: JSON.stringify({ model: cfg.model, messages }),
  });

  const data = res.json as any;
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(data?.error?.message ?? "Empty response from model");
  }
  return String(content).trim();
}

async function anthropic(
  messages: ChatMessage[],
  cfg: AiConfig
): Promise<string> {
  const url = cfg.baseUrl.replace(/\/+$/, "") + "/messages";
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n");
  const chat = messages.filter((m) => m.role !== "system");

  const res = await requestUrl({
    url,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": cfg.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: 1024,
      ...(system ? { system } : {}),
      messages: chat,
    }),
  });

  const data = res.json as any;
  const content = data?.content?.[0]?.text;
  if (!content) {
    throw new Error(data?.error?.message ?? "Empty response from model");
  }
  return String(content).trim();
}

/**
 * Send a chat completion to the configured provider and return the text.
 * Throws on network error or a provider error response.
 */
export async function chatCompletion(
  messages: ChatMessage[],
  cfg: AiConfig
): Promise<string> {
  if (cfg.provider === "anthropic") {
    return anthropic(messages, cfg);
  }
  return openAiCompatible(messages, cfg);
}

/** Translate text into the target language via the configured AI provider. */
export async function aiTranslate(
  text: string,
  targetName: string,
  cfg: AiConfig
): Promise<string> {
  const prompt =
    `Translate the following text into ${targetName}. ` +
    `Return only the translation — no quotes, no commentary:\n\n${text}`;
  return (await chatCompletion([{ role: "user", content: prompt }], cfg)).trim();
}

/**
 * Explain the grammar and usage of a phrase, written in the main language.
 * The model identifies the phrase's language itself.
 */
export async function aiExplainGrammar(
  phrase: string,
  mainLangName: string,
  cfg: AiConfig
): Promise<string> {
  const prompt =
    `Explain the grammar and usage of the following phrase. ` +
    `First identify its language, then cover: meaning, word-by-word ` +
    `breakdown, key grammar patterns, and register/tone. ` +
    `Write the explanation in ${mainLangName} and keep it concise.\n\nPhrase: ${phrase}`;
  return (await chatCompletion([{ role: "user", content: prompt }], cfg)).trim();
}

/** One-paragraph overview of what a set of flashcard sentences is about. */
export async function aiSummarizeCards(
  cards: string[],
  mainLangName: string,
  cfg: AiConfig
): Promise<string> {
  const prompt =
    `Here are sentences from language-learning flashcards. ` +
    `Summarize the themes and topics they cover in ONE paragraph, in ${mainLangName}. ` +
    `Give an overview of what the learner has been studying — do not translate.\n\n` +
    cards.join("\n");
  return (await chatCompletion([{ role: "user", content: prompt }], cfg)).trim();
}

/** Short difficulty label (Beginner / Intermediate / Advanced + level band). */
export async function aiAssessDifficulty(
  cards: string[],
  mainLangName: string,
  cfg: AiConfig
): Promise<string> {
  const prompt =
    `Assess the difficulty of these language-learning flashcards. ` +
    `Consider vocabulary range, grammar complexity, and sentence length. ` +
    `Reply in ${mainLangName} with a short label only, e.g. ` +
    `"Beginner (HSK 1-2)", "Intermediate (HSK 3-4)", "Advanced (HSK 5-6)", ` +
    `or the CEFR equivalent.\n\n` +
    cards.join("\n");
  return (await chatCompletion([{ role: "user", content: prompt }], cfg)).trim();
}

/** Identify the salient vocabulary in a sentence and wrap it in ==cloze==. */
export async function aiMakeCloze(
  sentence: string,
  cfg: AiConfig
): Promise<string | null> {
  // Ask for the word only — more reliable than asking for ==markers==.
  const prompt =
    `Identify the single most important vocabulary word or short phrase in the ` +
    `following sentence for a language learner to be tested on. ` +
    `Return ONLY that word or phrase, exactly as it appears in the sentence — no ` +
    `quotes, no explanation, no translation, no extra text.\n\nSentence: ${sentence}`;

  const word = (await chatCompletion([{ role: "user", content: prompt }], cfg))
    .trim()
    .replace(/==/g, "")
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .trim();

  if (word && sentence.includes(word)) {
    return sentence.replace(word, `==${word}==`);
  }

  // Retry: ask the model to mark the sentence itself.
  const retry =
    `Mark the key vocabulary word or phrase in this sentence by wrapping it in ` +
    `double equals signs, like this example:\n` +
    `Input: 他喜欢跑步。\nOutput: 他喜欢==跑步==。\n\n` +
    `Now do the same for: ${sentence}`;
  const marked = (
    await chatCompletion([{ role: "user", content: retry }], cfg)
  ).trim();

  return marked.includes("==") ? marked : null;
}
