import {
  App,
  PluginSettingTab,
  SettingPage,
  SettingDefinitionItem,
} from "obsidian";
import type KaakatuPlugin from "./main";

export type CardFormat = "multi-line" | "single-line";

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
}

export const DEFAULT_SETTINGS: KaakatuSettings = {
  mainLanguage: "en",
  deckTag: "#flashcards",
  seedTags: "",
  notesFolder: "Kaakatu",
  cardFormat: "multi-line",
  includeSourceLink: true,
};

const LANGUAGES: Record<string, string> = {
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

export class KaakatuSettingTab extends PluginSettingTab {
  plugin: KaakatuPlugin;

  constructor(app: App, plugin: KaakatuPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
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
        desc: "Folder where Kaakatu video notes are stored (created if missing).",
        control: { type: "folder", key: "notesFolder", includeRoot: false },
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
        type: "page",
        name: "About",
        page: () => new AboutPage(this.plugin),
      },
    ];
  }

  getControlValue(key: string): unknown {
    return (this.plugin.settings as unknown as Record<string, unknown>)[key];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    (this.plugin.settings as unknown as Record<string, unknown>)[key] = value;
    await this.plugin.saveSettings();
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
