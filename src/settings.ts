import { App, PluginSettingTab, Setting } from "obsidian";
import type KaakatuPlugin from "./main";

export type CardFormat = "multi-line" | "single-line";

export interface KaakatuSettings {
  /** Tag that marks a note for the Spaced Repetition plugin (e.g. "#flashcards"). */
  deckTag: string;
  /** Vault folder where video notes are stored (empty = vault root). */
  notesFolder: string;
  /** How a harvested phrase is written as a flashcard. */
  cardFormat: CardFormat;
  /** Append a timestamped link back to the source video on the card's back. */
  includeSourceLink: boolean;
}

export const DEFAULT_SETTINGS: KaakatuSettings = {
  deckTag: "#flashcards",
  notesFolder: "Kaakatu",
  cardFormat: "multi-line",
  includeSourceLink: true,
};

export class KaakatuSettingTab extends PluginSettingTab {
  plugin: KaakatuPlugin;

  constructor(app: App, plugin: KaakatuPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Deck tag")
      .setDesc(
        "Tag that marks a note for the Spaced Repetition plugin. Should match " +
          "the flashcard tag configured there (default #flashcards)."
      )
      .addText((text) =>
        text
          .setPlaceholder("#flashcards")
          .setValue(this.plugin.settings.deckTag)
          .onChange(async (value) => {
            this.plugin.settings.deckTag = value.trim() || "#flashcards";
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Notes folder")
      .setDesc(
        "Folder where Kaakatu video notes are stored (created if missing). " +
          "Leave empty for the vault root."
      )
      .addText((text) =>
        text
          .setPlaceholder("Kaakatu")
          .setValue(this.plugin.settings.notesFolder)
          .onChange(async (value) => {
            this.plugin.settings.notesFolder = value.trim().replace(/^\/+|\/+$/g, "");
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Card format")
      .setDesc("How a harvested phrase is written as a flashcard.")
      .addDropdown((dropdown) =>
        dropdown
          .addOption("multi-line", "Multi-line (phrase / ? / answer)")
          .addOption("single-line", "Single-line (phrase::answer)")
          .setValue(this.plugin.settings.cardFormat)
          .onChange(async (value) => {
            this.plugin.settings.cardFormat = value as CardFormat;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Include source link")
      .setDesc(
        "Append a timestamped link back to the source video on the card's back."
      )
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.includeSourceLink)
          .onChange(async (value) => {
            this.plugin.settings.includeSourceLink = value;
            await this.plugin.saveSettings();
          })
      );
  }
}
