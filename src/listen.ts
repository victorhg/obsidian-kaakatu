import { App, Modal, setIcon } from "obsidian";
import { TTS } from "./tts";
import { flashcardFiles } from "./analyze";
import type KaakatuPlugin from "./main";

export interface ListenStats {
  totalPlays: number;
  totalReveals: number;
  totalSkips: number;
  totalShadows: number;
  sessions: number;
}

export interface Phrase {
  front: string;
  back: string;
}

/** Extract flashcard fronts + backs from a note (single-line `::` and cloze `==`). */
function parseFlashcards(content: string): Phrase[] {
  const result: Phrase[] = [];
  const body = content.replace(/^---[\s\S]*?---/, "");

  for (const raw of body.split("\n")) {
    const s = raw.trim();
    if (!s) continue;
    if (/^\[\[[^\]]*\]\]$/.test(s)) continue;
    if (/^[═]+$/.test(s)) continue;
    if (/^<!--/.test(s)) continue;
    if (/^#/.test(s)) continue;
    if (/^>/.test(s)) continue;

    if (s.includes("::")) {
      const idx = s.indexOf("::");
      const front = s
        .slice(0, idx)
        .replace(/==/g, "")
        .replace(/^[\s\d.*#•·\-]+/, "")
        .trim();
      const back = s.slice(idx + 2).trim();
      if (/[\u4e00-\u9fff]/.test(front)) result.push({ front, back });
    } else if (s.includes("==")) {
      const front = s
        .replace(/==/g, "")
        .replace(/^[\s\d.*#•·\-]+/, "")
        .trim();
      if (/[\u4e00-\u9fff]/.test(front)) result.push({ front, back: "" });
    }
  }

  return result;
}

async function collectPhrases(app: App, deckTag: string): Promise<Phrase[]> {
  const phrases: Phrase[] = [];
  for (const file of flashcardFiles(app, deckTag)) {
    const content = await app.vault.cachedRead(file);
    phrases.push(...parseFlashcards(content));
  }
  return phrases;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Audio-first review modal: hear each phrase, reveal the meaning, shadow it. */
export class ListenModal extends Modal {
  private phrases: Phrase[] = [];
  private index = 0;
  private playing = false;
  private reveal = false;
  private shadow = false;

  private counterEl: HTMLElement;
  private phraseEl: HTMLElement;
  private backEl: HTMLElement;
  private playBtn: HTMLButtonElement;
  private revealBtn: HTMLButtonElement;
  private shadowBtn: HTMLButtonElement;
  private resizeObserver: ResizeObserver | null = null;
  private resizeTimer: number | null = null;

  constructor(app: App, private plugin: KaakatuPlugin) {
    super(app);

    // Apply the configured modal size + font (mirrors the SR plugin).
    this.modalEl.setCssProps({
      width: `${this.plugin.settings.listenModalWidth}%`,
      height: `${this.plugin.settings.listenModalHeight}%`,
    });
    this.modalEl.style.setProperty(
      "--kaakatu-listen-font",
      `${this.plugin.settings.listenFontSize}px`
    );

    // Persist manual window resizes back to settings (debounced).
    this.resizeObserver = new ResizeObserver(() => this.onModalResize());
    this.resizeObserver.observe(this.modalEl);
  }

  private onModalResize() {
    if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      const parent = this.modalEl.parentElement;
      if (!parent) return;
      const w = Math.round((this.modalEl.offsetWidth / parent.offsetWidth) * 100);
      const h = Math.round(
        (this.modalEl.offsetHeight / parent.offsetHeight) * 100
      );
      if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
        this.plugin.settings.listenModalWidth = w;
        this.plugin.settings.listenModalHeight = h;
        void this.plugin.saveSettings();
      }
    }, 400);
  }

  async onOpen() {
    this.phrases = await collectPhrases(
      this.app,
      this.plugin.settings.deckTag
    );
    this.plugin.startListenSession();

    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("kaakatu-listen");
    contentEl.createEl("h2", { text: "Audio Playlist" });

    if (!this.phrases.length) {
      contentEl.createEl("p", { text: "No flashcards found in the vault." });
      return;
    }

    this.counterEl = contentEl.createEl("div", { cls: "kaakatu-listen-counter" });
    this.phraseEl = contentEl.createEl("div", { cls: "kaakatu-listen-phrase" });
    this.backEl = contentEl.createEl("div", { cls: "kaakatu-listen-back" });
    this.backEl.style.display = "none";

    const controls = contentEl.createDiv({ cls: "kaakatu-listen-controls" });

    const prevBtn = controls.createEl("button", { cls: "lg-replay-btn" });
    setIcon(prevBtn, "chevron-left");
    prevBtn.addEventListener("click", () => this.prev());

    this.playBtn = controls.createEl("button", { cls: "lg-replay-btn" });
    this.playBtn.addEventListener("click", () => this.togglePlay());

    const nextBtn = controls.createEl("button", { cls: "lg-replay-btn" });
    setIcon(nextBtn, "chevron-right");
    nextBtn.addEventListener("click", () => this.next());

    this.revealBtn = controls.createEl("button", { cls: "lg-replay-btn" });
    setIcon(this.revealBtn, "eye");
    this.revealBtn.setAttribute("aria-label", "Reveal meaning");
    this.revealBtn.addEventListener("click", () => this.toggleReveal());

    this.shadowBtn = controls.createEl("button", { cls: "lg-replay-btn" });
    setIcon(this.shadowBtn, "repeat");
    this.shadowBtn.setAttribute("aria-label", "Shadow (loop)");
    this.shadowBtn.addEventListener("click", () => this.toggleShadow());

    this.render();
  }

  onClose() {
    this.playing = false;
    TTS.stop();
    if (this.resizeTimer !== null) window.clearTimeout(this.resizeTimer);
    this.resizeObserver?.disconnect();
  }

  private render() {
    if (!this.phraseEl || !this.phrases.length) return;

    const p = this.phrases[this.index];
    this.phraseEl.setText(p.front);
    this.backEl.setText(p.back);
    this.backEl.style.display = this.reveal && p.back ? "" : "none";
    this.counterEl.setText(`${this.index + 1} / ${this.phrases.length}`);

    setIcon(this.playBtn, this.playing ? "pause" : "play");
    this.shadowBtn.toggleClass("lg-shadowing-active", this.shadow);
    this.revealBtn.toggleClass("lg-shadowing-active", this.reveal);
  }

  private togglePlay() {
    if (this.playing) {
      this.playing = false;
      TTS.stop();
      this.render();
    } else {
      this.playing = true;
      this.plugin.recordListenStat("plays");
      this.render();
      void this.playLoop();
    }
  }

  private async playLoop() {
    while (this.playing && this.index < this.phrases.length) {
      const phrase = this.phrases[this.index];
      await TTS.speak(this.app, phrase.front, this.plugin.settings);
      if (!this.playing) break;

      if (this.shadow) {
        await sleep(1000);
      } else {
        this.index++;
        this.render();
      }
    }

    this.playing = false;
    this.render();
  }

  private toggleReveal() {
    this.reveal = !this.reveal;
    if (this.reveal) this.plugin.recordListenStat("reveals");
    this.render();
  }

  private toggleShadow() {
    this.shadow = !this.shadow;
    if (this.shadow) this.plugin.recordListenStat("shadows");
    this.render();
  }

  private next() {
    TTS.stop();
    this.playing = false;
    if (this.index + 1 < this.phrases.length) {
      this.index++;
      this.plugin.recordListenStat("skips");
    }
    this.render();
  }

  private prev() {
    TTS.stop();
    this.playing = false;
    if (this.index > 0) this.index--;
    this.render();
  }
}
