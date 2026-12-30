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
