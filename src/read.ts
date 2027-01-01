import {
  ItemView,
  WorkspaceLeaf,
  MarkdownRenderer,
  Notice,
  TFile,
  setIcon,
} from "obsidian";
import { buildCardMarkdown, appendCardToNote } from "./cards";
import { TTS } from "./tts";
import { pronunciation } from "./pronunciation";
import type KaakatuPlugin from "./main";

export const VIEW_TYPE_READ = "kaakatu-read-view";

/**
 * Extract readable target-language sentences from a note. Handles both prose
 * and flashcard notes: takes the part before "::", keeps cloze words, and
 * splits on sentence-ending punctuation.
 */
export function extractSentences(content: string): string[] {
  const body = content.replace(/^---[\s\S]*?---/, "");
  const out: string[] = [];

  for (const raw of body.split("\n")) {
    const s = raw.trim();
    if (!s) continue;
    if (/^\[\[[^\]]*\]\]$/.test(s)) continue; // date header
    if (/^[═]+$/.test(s)) continue; // section divider
    if (/^<!--/.test(s)) continue; // SR comment
    if (/^#/.test(s)) continue; // heading
    if (/^>/.test(s)) continue; // blockquote translation

    let text = s.split("::", 1)[0];
    text = text.replace(/==/g, "");
    text = text.replace(/^[\s\d.*#•·\-]+/, "");

    for (const part of text.split(/[。！？!?.]+/)) {
      const p = part.trim();
      if (/[\u4e00-\u9fff]/.test(p)) out.push(p);
    }
  }

  return out;
}

/** Side-panel reading view: sentence-by-sentence, hoverable, harvestable. */
export class ReadView extends ItemView {
  private sentences: string[] = [];
  private sourcePath = "";
  private sourceName = "";
  private listEl: HTMLElement;

  constructor(leaf: WorkspaceLeaf, private plugin: KaakatuPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_READ;
  }

  getDisplayText(): string {
    return "Sentence Mining";
  }

  getIcon(): string {
    return "book-open";
  }

  async onOpen() {
    const container = this.contentEl;
    container.empty();
    container.addClass("kaakatu-read");

    const header = container.createDiv({ cls: "lg-header" });
    const heading = header.createDiv({ cls: "kaakatu-read-heading" });
    heading.createEl("h4", { text: "Sentence Mining" });
    heading.createEl("p", {
      text: "Harvest seeds for flashcards",
      cls: "kaakatu-read-subtext",
    });

    this.listEl = container.createDiv({ cls: "kaakatu-read-list" });
    this.renderEmpty();
  }

  async loadNote(file: TFile) {
    const content = await this.app.vault.read(file);
    this.sentences = extractSentences(content);
    this.sourcePath = file.path;
    this.sourceName = file.basename;
    this.renderList();
  }

  private renderEmpty() {
    this.listEl.empty();
    this.listEl.createEl("p", {
      text: "Open a note, then run “Sentence Mining”.",
      cls: "lg-empty",
    });
  }

  private renderList() {
    this.listEl.empty();
    if (!this.sentences.length) {
      this.renderEmpty();
      return;
    }

    const meta = this.listEl.createDiv({ cls: "kaakatu-read-meta" });
    meta.createEl("span", { text: this.sourceName, cls: "kaakatu-read-title" });
    meta.createEl("span", {
      text: `${this.sentences.length} sentences`,
      cls: "kaakatu-read-count",
    });

    for (const s of this.sentences) {
      const row = this.listEl.createDiv({ cls: "kaakatu-read-row" });

      const textEl = row.createDiv({ cls: "kaakatu-read-text" });
      // MarkdownRenderer so PinyinPop wraps the Chinese in hoverable spans.
      void MarkdownRenderer.render(this.app, s, textEl, this.sourcePath, this);

      const btn = row.createEl("button", {
        cls: "lg-replay-btn kaakatu-read-harvest",
      });
      btn.setAttribute("type", "button");
      btn.setAttribute("aria-label", "Harvest this sentence");
      btn.setAttribute("title", "Harvest this sentence as a flashcard");
      setIcon(btn, "sprout");
      btn.addEventListener("click", () => void this.harvest(s));
    }
  }

  private async harvest(sentence: string) {
    if (!this.sourcePath) return;

    const translation = this.plugin.settings.includeTranslation
      ? await this.plugin.translateText(sentence)
      : "";
    const pronunciationText = this.plugin.settings.includePronunciation
      ? await pronunciation(sentence)
      : "";
    const audio = await TTS.generateCardAudio(
      this.app,
      sentence,
      this.plugin.settings
    );
    const card = buildCardMarkdown(
      sentence,
      translation || undefined,
      pronunciationText || undefined,
      this.plugin.settings.includeSourceLink
        ? `[[${this.sourceName}]]`
        : undefined,
      this.plugin.settings.cardFormat,
      audio ?? undefined,
      this.plugin.settings.audioOnQuestion
    );

    try {
      await appendCardToNote(
        this.app.vault,
        this.sourcePath,
        card,
        this.plugin.settings.deckTag
      );
      new Notice(`Kaakatu: planted "${sentence.slice(0, 20)}…"`);
    } catch (err) {
      new Notice(
        `Kaakatu: failed — ${err instanceof Error ? err.message : err}`
      );
    }
  }
}
