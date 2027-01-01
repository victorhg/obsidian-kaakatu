import { ItemView, WorkspaceLeaf, setIcon, MarkdownRenderer, Notice } from "obsidian";
import { fetchTranscript, TranscriptSegment, fetchVideoMeta, LanguageTrack } from "./transcript";
import { appendSeed, appendClozeSeed, appendTranscript, Seed, CardOptions, VideoNoteMeta } from "./cards";
import { aiMakeCloze } from "./ai";
import { TTS } from "./tts";
import { pronunciation } from "./pronunciation";
import type { VideoOptions } from "./settings";
import type KaakatuPlugin from "./main";

export const VIEW_TYPE_KAAKATU = "kaakatu-view";

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: (() => void) | undefined;
  }
}

/**
 * Extract a YouTube video id from a URL, a share URL, or a bare 11-char id.
 * Mirrors the regex set from Ka'aKatu Lang-Garden (lib/transcript/fetch.ts).
 */
export function extractVideoId(urlOrId: string): string | null {
  const trimmed = urlOrId.trim();
  if (!trimmed) return null;
  if (trimmed.length === 11) return trimmed;

  const patterns = [
    /(?:youtube\.com\/(?:[^/]+\/.+\/|(?:v|e(?:mbed)?|shorts|live)\/|.*[?&]v=)|youtu\.be\/)([^"&?/\s]{11})/i,
    /^[a-zA-Z0-9_-]{11}$/,
  ];
  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (match && match[1]) return match[1];
  }

  if (trimmed.includes("youtu")) {
    const match = trimmed.match(/([^"&?/\s]{11})/);
    if (match && match[1]) return match[1];
  }

  return null;
}

function fmtTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

/**
 * The "Fertilizer Ground" of Lang-Garden, ported to an Obsidian view.
 * Now-playing transcript follows the video one phrase at a time.
 */
export class KaakatuView extends ItemView {
  private player: any = null;
  private playerInnerEl: HTMLElement;
  private urlInput: HTMLInputElement;
  private nowPlayingEl: HTMLElement;
  private noticeEl: HTMLElement;

  private transcript: TranscriptSegment[] = [];
  private activeIndex = -1;
  private pollTimer: number | null = null;
  private loadedTranslations: Record<number, string> = {};

  private videoId: string | null = null;
  private videoTitle = "";
  private videoChannel = "";
  private targetLanguage = "";
  private pendingSeek: number | null = null;
  private availableLanguages: LanguageTrack[] = [];
  private selectedLang = "";
  private langSelectEl: HTMLSelectElement;

  private isShadowing = false;
  private shadowingOffset: number | null = null;
  private shadowTimer: number | null = null;
  private isAudioShadowing = false;
  private shadowingAudioOffset: number | null = null;

  private clozeToggleEl: HTMLButtonElement;
  private bidirectionalToggleEl: HTMLButtonElement;

  constructor(leaf: WorkspaceLeaf, private plugin: KaakatuPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_KAAKATU;
  }

  getDisplayText(): string {
    return "Kaakatu — Language Garden Studio";
  }

  getIcon(): string {
    return "sprout";
  }

  async onOpen() {
    const container = this.contentEl;
    container.empty();
    container.addClass("kaakatu-studio");

    const header = container.createDiv({ cls: "lg-header" });
    header.createEl("h4", { text: "Kaakatu — Language Garden Studio" });

    const form = container.createEl("form", { cls: "lg-url-form" });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      this.loadVideo();
    });

    this.urlInput = form.createEl("input", {
      type: "text",
      placeholder: "Paste a YouTube URL or video ID",
      cls: "lg-url-input",
    });
    const loadBtn = form.createEl("button", { text: "Load", cls: "lg-load-btn" });
    loadBtn.setAttribute("type", "submit");

    const playerWrap = container.createDiv({ cls: "lg-player" });
    this.playerInnerEl = playerWrap.createDiv({ cls: "lg-player-inner" });

    // Toolbar under the player: video actions + harvest-mode toggles.
    const toolbar = container.createDiv({ cls: "lg-toolbar" });

    const videoActions = toolbar.createDiv({ cls: "lg-video-actions" });

    this.langSelectEl = videoActions.createEl("select", { cls: "lg-lang-select" });
    this.langSelectEl.style.display = "none";
    this.langSelectEl.addEventListener("change", () => {
      void this.changeLanguage(this.langSelectEl.value);
    });

    const saveTranscriptBtn = videoActions.createEl("button", {
      cls: "lg-option-btn",
      type: "button",
      text: "Save transcript",
    });
    saveTranscriptBtn.setAttribute(
      "title",
      "Save the full transcript to this video's note"
    );
    saveTranscriptBtn.addEventListener("click", () => void this.saveTranscript());

    const harvestControls = toolbar.createDiv({ cls: "lg-harvest-controls" });
    harvestControls.createSpan({ cls: "lg-harvest-label", text: "Cards:" });

    this.clozeToggleEl = harvestControls.createEl("button", {
      cls: "lg-option-btn",
      type: "button",
      text: "Cloze",
    });
    this.clozeToggleEl.setAttribute(
      "title",
      "Harvest phrases as AI fill-in-the-blank cards (needs a configured AI provider)"
    );
    this.clozeToggleEl.addEventListener("click", () => void this.toggleAiCloze());

    this.bidirectionalToggleEl = harvestControls.createEl("button", {
      cls: "lg-option-btn",
      type: "button",
      text: "Both ways",
    });
    this.bidirectionalToggleEl.setAttribute(
      "title",
      "Harvest cards as recognition + production (:::) instead of recognition only"
    );
    this.bidirectionalToggleEl.addEventListener("click", () =>
      void this.toggleBidirectional()
    );

    this.noticeEl = container.createDiv({ cls: "lg-notice" });
    this.nowPlayingEl = container.createDiv({ cls: "lg-transcript" });
    this.renderNowPlaying();
  }

  async onClose() {
    this.stopTracking();
    this.stopShadowing();
    this.stopAudioShadowing();
    if (this.player && typeof this.player.destroy === "function") {
      this.player.destroy();
      this.player = null;
    }
  }

  private showNotice(text: string, kind: "info" | "error" = "info") {
    this.noticeEl.empty();
    this.noticeEl.createEl("p", { text, cls: `lg-notice-${kind}` });
  }

  private async loadVideo() {
    const raw = this.urlInput.value.trim();
    const id = extractVideoId(raw);
    if (!id) {
      this.showNotice("Could not extract a video ID from that URL.", "error");
      return;
    }
    await this.loadVideoById(id);
  }

  /**
   * Load a video by id, optionally seeking to startSeconds once ready.
   * Used by the URL form and by the obsidian://kaakatu protocol handler.
   */
  public async loadVideoById(id: string, startSeconds?: number) {
    this.stopShadowing();
    this.stopAudioShadowing();
    this.pendingSeek = startSeconds ?? null;

    this.transcript = [];
    this.loadedTranslations = {};
    this.activeIndex = -1;
    this.renderNowPlaying();
    this.showNotice(`Loading ${id}…`);

    this.videoId = id;
    this.videoTitle = id;
    this.videoChannel = "";
    this.targetLanguage = "";
    this.updateOptionToggles();

    await this.ensureYouTubeAPI();
    this.createPlayer(id);

    // Fetch title/author in parallel (best-effort; falls back to the id).
    void fetchVideoMeta(id).then((meta) => {
      this.videoTitle = meta.title;
      this.videoChannel = meta.channel;
    });

    try {
      const result = await fetchTranscript(id);
      this.transcript = result.segments;
      this.targetLanguage = result.languageName;
      this.availableLanguages = result.availableTracks;
      this.renderLanguageSelect(result.languageCode);
      if (this.transcript.length) {
        this.activeIndex = 0;
        this.renderNowPlaying();
        this.showNotice(
          `${this.transcript.length} transcript lines loaded (${result.languageName}).`,
          "info"
        );
      } else {
        this.showNotice("No captions available for this video.", "error");
      }
    } catch (err) {
      this.showNotice(
        err instanceof Error ? err.message : "Failed to fetch transcript.",
        "error"
      );
    }
  }

  /** Resolve once the YouTube IFrame API script has loaded (idempotent). */
  private ensureYouTubeAPI(): Promise<any> {
    return new Promise((resolve) => {
      if (window.YT && window.YT.Player) {
        resolve(window.YT);
        return;
      }
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        resolve(window.YT);
      };
      if (!document.getElementById("lg-youtube-api")) {
        const tag = document.createElement("script");
        tag.id = "lg-youtube-api";
        tag.src = "https://www.youtube.com/iframe_api";
        document.head.appendChild(tag);
      }
    });
  }

  private createPlayer(id: string) {
    if (this.player && typeof this.player.destroy === "function") {
      this.player.destroy();
      this.player = null;
    }
    this.stopTracking();

    // Build the <iframe> ourselves and pass the ELEMENT to YT.Player. Passing
    // an id string makes the widgetapi take Google's experimental sandboxed
    // srcdoc path, which is broken inside Obsidian's Electron (app://): the
    // frame ends up sandboxed without allow-scripts and the player never loads.
    this.playerInnerEl.empty();
    const iframe = document.createElement("iframe");
    iframe.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture");
    iframe.setAttribute("allowfullscreen", "");
    iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    iframe.setAttribute("frameborder", "0");
    iframe.src =
      `https://www.youtube.com/embed/${id}?enablejsapi=1&playsinline=1&rel=0` +
      `&origin=${encodeURIComponent(window.location.origin)}`;
    this.playerInnerEl.appendChild(iframe);

    // videoId lives in the iframe src above, so only events are needed here.
    this.player = new window.YT.Player(iframe, {
      events: {
        onReady: () => {
          if (this.pendingSeek !== null) {
            const t = this.pendingSeek;
            this.pendingSeek = null;
            if (this.player && typeof this.player.seekTo === "function") {
              this.player.seekTo(t, true);
            }
            if (this.player && typeof this.player.playVideo === "function") {
              this.player.playVideo();
            }
          }
          this.startTracking();
        },
        onStateChange: (e: any) => {
          // 1 = playing. Start/stop the tracking poll with playback.
          if (e.data === 1) this.startTracking();
          else this.stopTracking();
        },
      },
    });

    this.patchSendMessage();
  }

  /**
   * The widgetapi's sendMessage posts to the iframe with a target origin
   * derived from the iframe's own src (https://www.youtube.com). While the
   * iframe is still on about:blank during load it inherits Obsidian's
   * app://obsidian.md origin, so the target mismatches and throws an uncaught
   * DOMException on every 250 ms polling tick. Patch it to post with "*" so
   * the parent→iframe handshake (listening heartbeat + commands) never throws.
   */
  private patchSendMessage() {
    const player = this.player;
    if (!player || typeof player.sendMessage !== "function") return;

    const id = player.id;
    const getIframe =
      typeof player.getIframe === "function"
        ? player.getIframe.bind(player)
        : () => null;

    player.sendMessage = (msg: any) => {
      if (!msg) return;
      msg.id = msg.id ?? id;
      msg.channel = "widget";
      const iframe = getIframe();
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage(JSON.stringify(msg), "*");
      }
    };
  }

  // ── Text tracking ────────────────────────────────────────────────

  private startTracking() {
    this.stopTracking();
    this.pollTimer = window.setInterval(() => {
      if (this.player && typeof this.player.getCurrentTime === "function") {
        this.updateActiveSegment(this.player.getCurrentTime());
      }
    }, 250);
  }

  private stopTracking() {
    if (this.pollTimer !== null) {
      window.clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private updateActiveSegment(time: number) {
    const list = this.transcript;
    if (!list.length) return;

    let index = -1;
    for (let i = 0; i < list.length; i++) {
      const next = list[i + 1]?.offset ?? list[i].offset + (list[i].duration || 5);
      if (time >= list[i].offset && time < next) {
        index = i;
        break;
      }
    }
    if (index === -1 && time >= list[list.length - 1].offset) {
      index = list.length - 1;
    }

    if (index !== -1 && index !== this.activeIndex) {
      this.activeIndex = index;
      this.renderNowPlaying();
    }
  }

  private renderNowPlaying() {
    this.nowPlayingEl.empty();
    const seg = this.transcript[this.activeIndex];

    if (!seg) {
      const hint = this.transcript.length
        ? "Press play to follow along."
        : "Load a video to see the transcript.";
      this.nowPlayingEl.createEl("p", { text: hint, cls: "lg-empty" });
      return;
    }

    const card = this.nowPlayingEl.createDiv({ cls: "lg-np" });

    const header = card.createDiv({ cls: "lg-np-header" });
    header.createEl("div", {
      cls: "lg-np-label",
      text: this.targetLanguage ? `Now playing · ${this.targetLanguage}` : "Now playing",
    });

    const actions = header.createDiv({ cls: "lg-np-actions" });

    const plantBtn = actions.createEl("button", { cls: "lg-replay-btn" });
    plantBtn.setAttribute("type", "button");
    plantBtn.setAttribute("aria-label", "Plant this phrase as a flashcard");
    plantBtn.setAttribute("title", "Plant this phrase as a flashcard");
    setIcon(plantBtn, "sprout");
    plantBtn.addEventListener("click", () => void this.plantSeed());

    const isAudioLooping =
      this.isAudioShadowing && this.shadowingAudioOffset === seg.offset;
    const audioBtn = actions.createEl("button", { cls: "lg-replay-btn" });
    audioBtn.setAttribute("type", "button");
    audioBtn.setAttribute(
      "aria-label",
      isAudioLooping ? "Stop audio shadowing" : "Shadow with audio (loop)"
    );
    audioBtn.setAttribute(
      "title",
      isAudioLooping ? "Stop audio shadowing" : "Shadow with audio (loop)"
    );
    setIcon(audioBtn, "volume-2");
    if (isAudioLooping) audioBtn.addClass("lg-shadowing-active");
    audioBtn.addEventListener("click", () => this.toggleAudioShadowing(seg));

    const isLooping = this.isShadowing && this.shadowingOffset === seg.offset;

    const replayBtn = actions.createEl("button", { cls: "lg-replay-btn" });
    replayBtn.setAttribute("type", "button");
    replayBtn.setAttribute("aria-label", isLooping ? "Stop shadowing" : "Shadow this phrase (loop)");
    replayBtn.setAttribute("title", isLooping ? "Stop shadowing" : "Shadow this phrase (loop)");
    setIcon(replayBtn, "rotate-ccw");
    if (isLooping) replayBtn.addClass("lg-shadowing-active");
    replayBtn.addEventListener("click", () => this.toggleShadowing(seg));

    const textEl = card.createDiv({ cls: "lg-np-text" });
    // Render through Obsidian's MarkdownRenderer so PinyinPop's
    // registerMarkdownPostProcessor wraps the Chinese runs in hoverable spans.
    // Plain DOM (createEl) bypasses both the post-processor and the editor
    // extension, so PinyinPop would never attach its hover handlers.
    void MarkdownRenderer.render(this.app, seg.text, textEl, "", this);

    const translation = this.loadedTranslations[this.activeIndex];
    if (translation && !this.plugin.settings.hideTranslation) {
      card.createEl("div", { cls: "lg-np-translation", text: translation });
    }

    card.createEl("div", { cls: "lg-np-time", text: fmtTime(seg.offset) });

    void this.translateActiveSegment();
  }

  private toggleShadowing(seg: TranscriptSegment) {
    if (this.isShadowing && this.shadowingOffset === seg.offset) {
      this.stopShadowing();
    } else {
      this.startShadowing(seg);
    }
    this.renderNowPlaying();
  }

  /**
   * Shadowing loop: seek → play the phrase → pause after (duration + 0.5s) →
   * 1 s gap → repeat, until stopped. Mirrors lang-garden's
   * startShadowingItem().
   */
  private startShadowing(seg: TranscriptSegment) {
    this.stopShadowing();

    this.isShadowing = true;
    this.shadowingOffset = seg.offset;

    const loop = () => {
      if (!this.isShadowing || this.shadowingOffset !== seg.offset || !this.player) return;
      if (typeof this.player.seekTo === "function") this.player.seekTo(seg.offset, true);
      if (typeof this.player.playVideo === "function") this.player.playVideo();

      const playMs = ((seg.duration || 5) + 0.5) * 1000;
      this.shadowTimer = window.setTimeout(() => {
        if (!this.isShadowing || this.shadowingOffset !== seg.offset || !this.player) return;
        if (typeof this.player.pauseVideo === "function") this.player.pauseVideo();
        this.shadowTimer = window.setTimeout(loop, 1000);
      }, playMs);
    };

    loop();
  }

  private stopShadowing() {
    this.isShadowing = false;
    this.shadowingOffset = null;
    if (this.shadowTimer !== null) {
      window.clearTimeout(this.shadowTimer);
      this.shadowTimer = null;
    }
    if (this.player && typeof this.player.pauseVideo === "function") {
      this.player.pauseVideo();
    }
  }

  private toggleAudioShadowing(seg: TranscriptSegment) {
    if (this.isAudioShadowing && this.shadowingAudioOffset === seg.offset) {
      this.stopAudioShadowing();
    } else {
      this.stopAudioShadowing();
      this.isAudioShadowing = true;
      this.shadowingAudioOffset = seg.offset;
      void this.audioShadowLoop(seg);
    }
    this.renderNowPlaying();
  }

  /** Loop the TTS audio of a phrase with a 1s gap (audio shadowing). */
  private async audioShadowLoop(seg: TranscriptSegment) {
    while (this.isAudioShadowing && this.shadowingAudioOffset === seg.offset) {
      await TTS.speak(this.app, seg.text, this.plugin.settings);
      if (!this.isAudioShadowing || this.shadowingAudioOffset !== seg.offset) {
        break;
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  private stopAudioShadowing() {
    this.isAudioShadowing = false;
    this.shadowingAudioOffset = null;
    TTS.stop();
  }

  private renderLanguageSelect(selectedCode: string) {
    const sel = this.langSelectEl;
    if (!sel) return;
    sel.empty();

    if (this.availableLanguages.length <= 1) {
      sel.style.display = "none";
      return;
    }

    sel.style.display = "";
    for (const l of this.availableLanguages) {
      const opt = document.createElement("option");
      opt.value = l.code;
      opt.text = l.name || l.code;
      sel.appendChild(opt);
    }
    sel.value = selectedCode || this.availableLanguages[0]?.code || "";
  }

  private async changeLanguage(lang: string) {
    if (!this.videoId || !lang) return;
    this.selectedLang = lang;

    try {
      const result = await fetchTranscript(this.videoId, lang);
      this.transcript = result.segments;
      this.targetLanguage = result.languageName;
      this.loadedTranslations = {};
      this.activeIndex = 0;
      this.renderNowPlaying();
      this.showNotice(
        `${this.transcript.length} lines (${result.languageName}).`,
        "info"
      );
    } catch (err) {
      this.showNotice(
        err instanceof Error ? err.message : "Failed to fetch transcript.",
        "error"
      );
    }
  }

  /** Read the persisted harvest overrides for the current video. */
  private getVideoOptions(): VideoOptions {
    return (
      this.plugin.settings.videoOptions[this.videoId ?? ""] ?? {
        aiCloze: false,
        bidirectional: false,
      }
    );
  }

  /** Build the card options shared by seeding and transcript saving. */
  private getCardOptions(bidirectional: boolean): CardOptions {
    return {
      deckTag: this.plugin.settings.deckTag,
      seedTags: this.plugin.settings.seedTags,
      cardFormat: this.plugin.settings.cardFormat,
      includeSourceLink: this.plugin.settings.includeSourceLink,
      audioOnQuestion: this.plugin.settings.audioOnQuestion,
      includeTranslation: this.plugin.settings.includeTranslation,
      includePronunciation: this.plugin.settings.includePronunciation,
      bidirectional,
    };
  }

  private async setVideoOption(key: keyof VideoOptions, value: boolean) {
    if (!this.videoId) return;
    const opts = this.getVideoOptions();
    opts[key] = value;
    this.plugin.settings.videoOptions[this.videoId] = opts;
    await this.plugin.saveSettings();
    this.updateOptionToggles();
  }

  private async toggleAiCloze() {
    await this.setVideoOption("aiCloze", !this.getVideoOptions().aiCloze);
  }

  private async toggleBidirectional() {
    await this.setVideoOption(
      "bidirectional",
      !this.getVideoOptions().bidirectional
    );
  }

  private updateOptionToggles() {
    const opts = this.getVideoOptions();
    this.clozeToggleEl?.toggleClass("lg-option-active", opts.aiCloze);
    this.bidirectionalToggleEl?.toggleClass(
      "lg-option-active",
      opts.bidirectional
    );
  }

  /** Translate the active phrase into the main language for inline display. */
  private async translateActiveSegment() {
    const idx = this.activeIndex;
    if (idx < 0 || idx >= this.transcript.length) return;
    if (this.loadedTranslations[idx] !== undefined) return;

    const translation = await this.plugin.translateText(
      this.transcript[idx].text
    );

    // Only apply if we're still on the same segment (avoids races).
    if (this.activeIndex === idx) {
      this.loadedTranslations[idx] = translation;
      this.renderNowPlaying();
    }
  }

  /** Harvest the current phrase as a Spaced Repetition flashcard. */
  private async plantSeed() {
    const seg = this.transcript[this.activeIndex];
    if (!seg || !this.videoId) return;

    const working = new Notice("Kaakatu: planting seed…", 0);

    try {
      const phrase = seg.text.replace(/\s+/g, " ").trim();
      const idx = this.activeIndex;
      const videoOptions = this.getVideoOptions();

      const seed: Seed = {
        phrase,
        offset: seg.offset,
        videoId: this.videoId,
        videoTitle: this.videoTitle || this.videoId,
        channel: this.videoChannel || undefined,
        targetLanguage: this.targetLanguage || undefined,
      };

      const cardOptions = this.getCardOptions(videoOptions.bidirectional);

      // AI cloze mode: blank the salient word instead of a plain phrase card.
      if (videoOptions.aiCloze) {
        if (!this.plugin.getApiKey() && this.plugin.settings.aiProvider !== "local") {
          working.hide();
          new Notice(
            "Kaakatu: set an API key in Settings → Kaakatu → AI first.",
            8000
          );
          return;
        }
        const cloze = await aiMakeCloze(phrase, this.plugin.resolveAi());
        if (!cloze) {
          working.hide();
          new Notice(
            "Kaakatu: ✗ couldn't create a cloze for this phrase.",
            10000
          );
          return;
        }
        const path = await appendClozeSeed(
          this.app.vault,
          this.plugin.settings.notesFolder,
          seed,
          cardOptions,
          cloze
        );
        working.hide();
        new Notice(`Kaakatu: ✓ planted cloze → ${path}`, 8000);
        return;
      }

      let translation = "";
      if (this.plugin.settings.includeTranslation) {
        translation =
          this.loadedTranslations[idx] ??
          (await this.plugin.translateText(phrase));
      }
      seed.translation = translation || undefined;
      seed.pronunciation = this.plugin.settings.includePronunciation
        ? (await pronunciation(phrase)) || undefined
        : undefined;

      const audio = await TTS.generateCardAudio(
        this.app,
        seed.phrase,
        this.plugin.settings
      );

      const path = await appendSeed(
        this.app.vault,
        this.plugin.settings.notesFolder,
        seed,
        cardOptions,
        audio ?? undefined
      );

      working.hide();
      new Notice(`Kaakatu: ✓ planted "${seed.phrase}" → ${path}`, 8000);
    } catch (err) {
      working.hide();
      new Notice(
        `Kaakatu: ✗ failed to plant (${err instanceof Error ? err.message : err})`,
        10000
      );
    }
  }

  /** Save the full transcript into this video's note under its own section. */
  private async saveTranscript() {
    if (!this.videoId || !this.transcript.length) {
      new Notice("Kaakatu: load a video with captions first.", 8000);
      return;
    }

    const working = new Notice("Kaakatu: saving transcript…", 0);
    try {
      const transcriptText = this.transcript
        .map((s) => `[${fmtTime(s.offset)}] ${s.text}`)
        .join("\n");

      const meta: VideoNoteMeta = {
        videoId: this.videoId,
        videoTitle: this.videoTitle || this.videoId,
        channel: this.videoChannel || undefined,
        targetLanguage: this.targetLanguage || undefined,
      };

      const path = await appendTranscript(
        this.app.vault,
        this.plugin.settings.notesFolder,
        meta,
        this.getCardOptions(false),
        transcriptText
      );

      working.hide();
      new Notice(`Kaakatu: ✓ transcript saved → ${path}`, 8000);
    } catch (err) {
      working.hide();
      new Notice(
        `Kaakatu: ✗ transcript save failed (${err instanceof Error ? err.message : err})`,
        10000
      );
    }
  }
}
