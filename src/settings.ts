import {
  App,
  Notice,
  PluginSettingTab,
  SettingPage,
  SettingDefinitionItem,
} from "obsidian";
import type KaakatuPlugin from "./main";
import { chatCompletion } from "./ai";
import { TTS } from "./tts";
import { LANGUAGES as VOCAB_LANGUAGES } from "./vocab-config";

export type CardFormat = "multi-line" | "single-line";
export type TtsProvider = "browser" | "google" | "openai-compatible";

/** Per-video harvest overrides, keyed by YouTube video id. */
export interface VideoOptions {
  /** Make harvested cards fill-in-the-blank (AI picks the salient word). */
  aiCloze: boolean;
  /** Write cards as recognition + production (`:::`), not just recognition. */
  bidirectional: boolean;
}

export interface KaakatuSettings {
  /** Learner's base language, as a language code (e.g. "en"). Translation target. */
  mainLanguage: string;
  /** Tag that marks a note for the Spaced Repetition plugin (e.g. "#flashcards"). */
  deckTag: string;
  /** Extra tags applied to each seed note, comma-separated. */
  seedTags: string;
  /** Vault folder where video notes are stored (empty = vault root). */
  notesFolder: string;
  /** How a harvested phrase is written as a flashcard. */
  cardFormat: CardFormat;
  /** Append a timestamped link back to the source video on the card's back. */
  includeSourceLink: boolean;
  /** Include the main-language translation on the card's answer. */
  includeTranslation: boolean;
  /** Generate and include romanized pronunciation on the card's answer. */
  includePronunciation: boolean;
  /** Hide the inline translation on the video transcript (comprehension check). */
  hideTranslation: boolean;

  // ── AI configuration ────────────────────────────────────────────
  aiProvider: string;
  aiBaseUrl: string;
  aiModel: string;
  aiTranslate: boolean;
  aiGrammar: boolean;
  aiStory: boolean;

  // ── TTS (audio) ─────────────────────────────────────────────────
  ttsProvider: TtsProvider;
  ttsVoice: string;
  ttsBaseUrl: string;
  ttsApiKey: string;
  ttsModel: string;
  attachAudioToCards: boolean;
  audioFolder: string;
  audioMaxCacheMb: number;
  audioOnQuestion: boolean;
  listenModalWidth: number;
  listenModalHeight: number;
  listenFontSize: number;
  /** Language id → ordered enabled dictionary source ids (user-configurable). */
  vocabSources: Record<string, string[]>;
  /** Per-video harvest overrides, keyed by YouTube video id. */
  videoOptions: Record<string, VideoOptions>;
}

export const DEFAULT_SETTINGS: KaakatuSettings = {
  mainLanguage: "en",
  deckTag: "#flashcards",
  seedTags: "",
  notesFolder: "Kaakatu",
  cardFormat: "multi-line",
  includeSourceLink: true,
  includeTranslation: true,
  includePronunciation: false,
  hideTranslation: false,

  aiProvider: "openai",
  aiBaseUrl: "",
  aiModel: "",
  aiTranslate: false,
  aiGrammar: false,
  aiStory: false,

  ttsProvider: "google",
  ttsVoice: "",
  ttsBaseUrl: "http://localhost:8880/v1",
  ttsApiKey: "",
  ttsModel: "kokoro",
  attachAudioToCards: false,
  audioFolder: "",
  audioMaxCacheMb: 50,
  audioOnQuestion: false,
  listenModalWidth: 60,
  listenModalHeight: 60,
  listenFontSize: 22,
  vocabSources: {},
  videoOptions: {},
};

export const LANGUAGES: Record<string, string> = {
  en: "English",
  pt: "Portuguese",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
  ja: "Japanese",
  ko: "Korean",
  "zh-CN": "Chinese (Simplified)",
  "zh-TW": "Chinese (Traditional)",
  hi: "Hindi",
  sw: "Swahili",
  nl: "Dutch",
  ru: "Russian",
  ar: "Arabic",
};

export const PROVIDERS: Record<string, string> = {
  openai: "OpenAI",
  deepseek: "DeepSeek",
  anthropic: "Anthropic (Claude)",
  local: "Local (Ollama / LM Studio)",
};

export const TTS_PROVIDERS: Record<string, string> = {
  google: "Google Translate (free)",
  browser: "Browser speech (low quality)",
  "openai-compatible": "OpenAI-compatible server (AI)",
};

export class KaakatuSettingTab extends PluginSettingTab {
  plugin: KaakatuPlugin;

  constructor(app: App, plugin: KaakatuPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        type: "page",
        name: "General",
        desc: "Language, notes, and flashcard formatting.",
        displayValue: () =>
          LANGUAGES[this.plugin.settings.mainLanguage] ??
          this.plugin.settings.mainLanguage,
        items: [
          {
            name: "Main language",
            desc: "Your base language. Target-language phrases are translated into this language for the inline display and the flashcard answers.",
            control: { type: "dropdown", key: "mainLanguage", options: LANGUAGES },
          },
          {
            name: "Deck tag",
            desc: "Tag that marks a note for the Spaced Repetition plugin (default #flashcards).",
            control: { type: "text", key: "deckTag", placeholder: "#flashcards" },
          },
          {
            name: "Seed tags",
            desc: "Extra hashtags applied to each seed note, comma-separated (e.g. chinese, listening).",
            control: {
              type: "text",
              key: "seedTags",
              placeholder: "chinese, listening",
            },
          },
          {
            name: "Notes folder",
            desc: "Base folder where Kaakatu video notes are stored. Type any path — it's created automatically if it doesn't exist yet (nested paths like Languages/Chinese work). Leave empty for the vault root.",
            control: { type: "text", key: "notesFolder", placeholder: "Kaakatu" },
          },
          {
            name: "Card format",
            desc: "How a harvested phrase is written as a flashcard.",
            control: {
              type: "dropdown",
              key: "cardFormat",
              options: {
                "multi-line": "Multi-line (phrase / ? / answer)",
                "single-line": "Single-line (phrase::answer)",
              },
            },
          },
          {
            name: "Include source link",
            desc: "Append a timestamped link back to the source video on the card's back.",
            control: { type: "toggle", key: "includeSourceLink" },
          },
          {
            name: "Include translation",
            desc: "Include the main-language translation on the card's answer.",
            control: { type: "toggle", key: "includeTranslation" },
          },
          {
            name: "Hide translation",
            desc: "Hide the inline translation on the video transcript so you can test comprehension before checking the meaning.",
            control: { type: "toggle", key: "hideTranslation" },
          },
          {
            name: "Include pronunciation",
            desc: "Generate and include the romanized pronunciation on the card's answer (pinyin / romaji / romanization).",
            control: { type: "toggle", key: "includePronunciation" },
          },
          {
            name: "Vault health",
            desc: "Analyse every flashcard in the vault and save a dated snapshot (Language Garden Health - YYYY-MM-DD) that doubles as a history of improvement.",
            action: () => void this.plugin.saveVaultHealthSnapshot(),
          },
        ],
      },

      {
        type: "page",
        name: "AI",
        desc: "Translation, grammar, and story generation.",
        displayValue: () =>
          PROVIDERS[this.plugin.settings.aiProvider] ??
          this.plugin.settings.aiProvider,
        status: () =>
          (this.plugin.settings.aiTranslate ||
            this.plugin.settings.aiGrammar ||
            this.plugin.settings.aiStory) &&
          !this.plugin.getApiKey() &&
          this.plugin.settings.aiProvider !== "local"
            ? "warning"
            : null,
        items: [
          {
            name: "Provider",
            desc: "Which AI service to use for translation, grammar, and story generation.",
            control: { type: "dropdown", key: "aiProvider", options: PROVIDERS },
          },
          {
            name: "API key",
            desc: "Stored in the system keychain (never written to data.json). Leave blank to disable AI features.",
            render: (setting) => {
              setting.addText((text) => {
                text.inputEl.type = "password";
                text.setPlaceholder("sk-…");
                text.setValue(this.plugin.getApiKey());
                text.onChange((value) => this.plugin.setApiKey(value.trim()));
              });
            },
          },
          {
            name: "Base URL",
            desc: "Optional. Overrides the provider's default endpoint (e.g. a self-hosted gateway).",
            control: { type: "text", key: "aiBaseUrl", placeholder: "" },
          },
          {
            name: "Model",
            desc: "Optional. Overrides the provider's default model.",
            control: { type: "text", key: "aiModel", placeholder: "" },
          },
          {
            name: "Use AI for translation",
            desc: "Replace the free Google translation with the AI provider.",
            control: { type: "toggle", key: "aiTranslate" },
          },
          {
            name: "Use AI for grammar explanations",
            desc: "Explain the grammar of a harvested phrase.",
            control: { type: "toggle", key: "aiGrammar" },
          },
          {
            name: "Use AI for story generation",
            desc: "Generate level-constrained stories (Story feature).",
            control: { type: "toggle", key: "aiStory" },
          },
          {
            name: "Test connection",
            desc: "Send a short message to the configured model to verify the setup.",
            action: () => void this.testConnection(),
          },
        ],
      },

      {
        type: "page",
        name: "Audio & TTS",
        desc: "Text-to-speech and the audio playlist.",
        displayValue: () =>
          TTS_PROVIDERS[this.plugin.settings.ttsProvider] ??
          this.plugin.settings.ttsProvider,
        items: [
          {
            type: "group",
            heading: "Text-to-speech",
            items: [
              {
                name: "Provider",
                desc: "Google is the free default (real audio). OpenAI-compatible works with a local server (Kokoro) or OpenAI TTS.",
                control: {
                  type: "dropdown",
                  key: "ttsProvider",
                  options: TTS_PROVIDERS,
                },
              },
              {
                name: "Voice",
                desc: "Optional voice name (browser voice, or server voice id).",
                control: { type: "text", key: "ttsVoice", placeholder: "auto" },
              },
              {
                name: "Base URL",
                desc: "Server base URL (OpenAI-compatible provider only).",
                control: {
                  type: "text",
                  key: "ttsBaseUrl",
                  placeholder: "http://localhost:8880/v1",
                },
              },
              {
                name: "API key",
                desc: "Server API key, if required.",
                control: { type: "text", key: "ttsApiKey", placeholder: "" },
              },
              {
                name: "Model",
                desc: "Model name (e.g. kokoro, tts-1).",
                control: { type: "text", key: "ttsModel", placeholder: "kokoro" },
              },
              {
                name: "Attach audio to cards",
                desc: "Save the generated audio into the vault and embed it on harvested flashcards (opt-in; uses vault space).",
                control: { type: "toggle", key: "attachAudioToCards" },
              },
              {
                name: "Audio folder",
                desc: "Where card audio files are saved — type any path; it's created automatically if missing. Leave blank to use a subfolder of the notes folder.",
                control: { type: "text", key: "audioFolder", placeholder: "" },
              },
              {
                name: "Audio cache limit",
                desc: "Maximum size (MB) of the temporary playlist/read-aloud cache — evicted oldest-first. A short phrase clip is ~20 KB, so 50 MB ≈ 2,500 phrases. Embedded card audio is never deleted (you get a warning if it outgrows this size).",
                control: {
                  type: "slider",
                  key: "audioMaxCacheMb",
                  min: 10,
                  max: 500,
                  step: 10,
                },
              },
              {
                name: "Audio on question side",
                desc: "Put the audio embed on the card's front (audio-first recall) instead of the answer.",
                control: { type: "toggle", key: "audioOnQuestion" },
              },
              {
                name: "Test TTS",
                desc: "Play a short sample with the current provider.",
                action: () => void this.testTTS(),
              },
            ],
          },
          {
            type: "group",
            heading: "Playlist window",
            items: [
              {
                name: "Modal width",
                desc: "Width of the audio playlist window, as a % of the screen.",
                control: {
                  type: "slider",
                  key: "listenModalWidth",
                  min: 30,
                  max: 100,
                  step: 5,
                },
              },
              {
                name: "Modal height",
                desc: "Height of the audio playlist window, as a % of the screen.",
                control: {
                  type: "slider",
                  key: "listenModalHeight",
                  min: 30,
                  max: 100,
                  step: 5,
                },
              },
              {
                name: "Font size",
                desc: "Size of the phrase text inside the window (px).",
                control: {
                  type: "slider",
                  key: "listenFontSize",
                  min: 14,
                  max: 40,
                  step: 1,
                },
              },
            ],
          },
        ],
      },

      {
        type: "page",
        name: "Vocabulary",
        desc: "Dictionary sources per language.",
        displayValue: () => {
          const count = VOCAB_LANGUAGES.filter(
            (l) => this.enabledSources(l.id).length > 0
          ).length;
          return `${count} language${count === 1 ? "" : "s"}`;
        },
        items: VOCAB_LANGUAGES.map((lang) => ({
          name: lang.label,
          desc: "Dictionary sources (tried in order, offline first).",
          render: (setting) => {
            const controlEl = setting.controlEl;
            controlEl.empty();
            for (const source of lang.sources) {
              const label = controlEl.createEl("label", {
                cls: "kaakatu-vocab-source-toggle",
              });
              const checkbox = label.createEl("input", { type: "checkbox" });
              checkbox.checked = this.isSourceEnabled(lang.id, source.id);
              label.createSpan({ text: source.label });
              checkbox.addEventListener("change", () =>
                void this.setSourceEnabled(lang.id, source.id, checkbox.checked)
              );
            }
          },
        })),
      },

      {
        type: "page",
        name: "About",
        desc: "Project information and credits.",
        page: () => new AboutPage(this.plugin),
      },
    ];
  }

  getControlValue(key: string): unknown {
    return (this.plugin.settings as unknown as Record<string, unknown>)[key];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    if (
      (key === "notesFolder" || key === "audioFolder") &&
      typeof value === "string"
    ) {
      value = value.trim().replace(/^\/+|\/+$/g, "");
    }
    (this.plugin.settings as unknown as Record<string, unknown>)[key] = value;
    await this.plugin.saveSettings();
  }

  private enabledSources(langId: string): string[] {
    const configured = this.plugin.settings.vocabSources?.[langId];
    if (configured !== undefined) return configured;
    return VOCAB_LANGUAGES.find((l) => l.id === langId)?.defaultEnabled ?? [];
  }

  private isSourceEnabled(langId: string, sourceId: string): boolean {
    return this.enabledSources(langId).includes(sourceId);
  }

  private async setSourceEnabled(
    langId: string,
    sourceId: string,
    enabled: boolean
  ): Promise<void> {
    const lang = VOCAB_LANGUAGES.find((l) => l.id === langId);
    if (!lang) return;
    const current = new Set(this.enabledSources(langId));
    if (enabled) current.add(sourceId);
    else current.delete(sourceId);
    // Keep the canonical (offline-first) order regardless of toggle order.
    const ordered = lang.sources.map((s) => s.id).filter((id) => current.has(id));
    this.plugin.settings.vocabSources[langId] = ordered;
    await this.plugin.saveSettings();
  }

  private async testConnection() {
    const provider = this.plugin.settings.aiProvider;
    if (!this.plugin.getApiKey() && provider !== "local") {
      new Notice("Kaakatu: set an API key first.", 8000);
      return;
    }

    const working = new Notice("Kaakatu: testing AI connection…", 0);
    try {
      await chatCompletion(
        [{ role: "user", content: "Reply with exactly the word: ok" }],
        this.plugin.resolveAi()
      );
      working.hide();
      new Notice("Kaakatu: ✓ Connection confirmed", 8000);
    } catch (err) {
      working.hide();
      new Notice(
        `Kaakatu: ✗ Connection failed — ${err instanceof Error ? err.message : err}`,
        12000
      );
    }
  }

  private async testTTS() {
    new Notice("Kaakatu: testing TTS…");
    await TTS.speak(this.app, "Hello, this is Kaakatu.", this.plugin.settings);
  }
}

/** "About" page — project information drawn from the README. */
class AboutPage extends SettingPage {
  constructor(private plugin: KaakatuPlugin) {
    super();
    this.title = "About";
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass("kaakatu-about");

    containerEl.createEl("h2", { text: "Kaakatu — Language Garden Studio" });
    containerEl.createEl("p", {
      cls: "kaakatu-about-tagline",
      text: "Grow the language you love. Plant a phrase. Grow a language.",
    });

    const desc = containerEl.createEl("p");
    desc.setText(
      "Kaakatu turns native YouTube content into personal language practice — right inside your vault. Follow a video's transcript in sync, practice shadowing, and harvest phrases as Spaced Repetition flashcards."
    );

    containerEl.createEl("h3", { text: "Features" });
    const features = containerEl.createEl("ul");
    for (const f of [
      "Embedded video player",
      "Synchronized transcript (one phrase at a time)",
      "Shadowing loop with a 1s gap",
      "Harvest phrases as Spaced Repetition flashcards",
      "Translation into your main language",
      "Target-language detection per video",
      "PinyinPop integration for Chinese hover definitions",
      "AI configuration (OpenAI / DeepSeek / Claude / local)",
    ]) {
      features.createEl("li", { text: f });
    }

    containerEl.createEl("h3", { text: "Composes with" });
    const compose = containerEl.createEl("ul");
    for (const c of [
      "Spaced Repetition — scheduling & review of harvested flashcards",
      "PinyinPop — hover pinyin/definitions while reading",
    ]) {
      compose.createEl("li", { text: c });
    }

    containerEl.createEl("h3", { text: "Author" });
    const author = containerEl.createEl("p");
    author.createEl("span", { text: "Created by " });
    author.createEl("a", {
      text: "Victor Hugo Germano",
      href: "https://github.com/victorhg",
    });

    containerEl.createEl("h3", { text: "Version" });
    containerEl.createEl("p", { text: this.plugin.manifest.version });
  }
}
