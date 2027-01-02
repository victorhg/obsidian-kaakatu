import { Plugin, WorkspaceLeaf, Notice, MarkdownView, TFile } from "obsidian";
import { KaakatuView, VIEW_TYPE_KAAKATU } from "./view";
import { ReadView, VIEW_TYPE_READ } from "./read";
import {
  KaakatuSettings,
  DEFAULT_SETTINGS,
  KaakatuSettingTab,
  LANGUAGES,
  PROVIDERS,
} from "./settings";
import {
  AiConfig,
  resolveAiConfig,
  aiTranslate,
  aiExplainGrammar,
  aiSummarizeCards,
  aiAssessDifficulty,
  aiMakeCloze,
} from "./ai";
import { StoryModal, StoryRequest, generateStory, saveStory } from "./story";
import { buildCardMarkdown, appendCardToNote } from "./cards";
import { translate } from "./translate";
import { TTS } from "./tts";
import { pronunciation } from "./pronunciation";
import { analyzeContent, saveAnalysis, parseFronts, findCollectionDuplicates } from "./analyze";
import { analyzeSrsCollection, saveSrsReport } from "./srs";
import { analyzeVaultHealth, saveVaultHealth } from "./health";
import { HealthView, VIEW_TYPE_HEALTH } from "./health-view";
import { ListenModal, ListenStats } from "./listen";
import { VocabView, VIEW_TYPE_VOCAB } from "./vocab";

export default class KaakatuPlugin extends Plugin {
  settings: KaakatuSettings;
  listenStats: ListenStats = {
    totalPlays: 0,
    totalReveals: 0,
    totalSkips: 0,
    totalShadows: 0,
    sessions: 0,
  };

  async onload() {
    await this.loadSettings();

    this.registerView(
      VIEW_TYPE_KAAKATU,
      (leaf: WorkspaceLeaf) => new KaakatuView(leaf, this)
    );

    this.registerView(
      VIEW_TYPE_READ,
      (leaf: WorkspaceLeaf) => new ReadView(leaf, this)
    );

    this.registerView(
      VIEW_TYPE_VOCAB,
      (leaf: WorkspaceLeaf) => new VocabView(leaf, this)
    );

    this.registerView(
      VIEW_TYPE_HEALTH,
      (leaf: WorkspaceLeaf) => new HealthView(leaf, this)
    );

    this.addRibbonIcon("sprout", "Kaakatu — Language Garden Studio", () => {
      this.activateView();
    });

    this.addRibbonIcon("feather", "Write a story", () => {
      void this.generateStoryFlow();
    });

    this.addRibbonIcon("headphones", "Audio playlist", () => {
      void this.openAudioPlaylist();
    });

    this.addRibbonIcon("languages", "Vocabulary", () => {
      void this.activateVocabView();
    });

    this.addRibbonIcon("heart-pulse", "Vault health", () => {
      void this.activateHealthView();
    });

    this.addCommand({
      id: "open-kaakatu",
      name: "Open Kaakatu",
      callback: () => this.activateView(),
    });

    this.addCommand({
      id: "generate-story",
      name: "Write a story",
      callback: () => void this.generateStoryFlow(),
    });

    this.addCommand({
      id: "harvest-selection",
      name: "Harvest selection as flashcard",
      callback: () => void this.harvestSelection(),
    });

    this.addCommand({
      id: "explain-grammar",
      name: "Explain grammar for selection",
      callback: () => void this.explainGrammar(),
    });

    this.addCommand({
      id: "ai-cloze",
      name: "AI cloze this phrase",
      callback: () => void this.aiClozeSelection(),
    });

    this.addCommand({
      id: "analyze-note",
      name: "Analyze this flashcards note",
      callback: () => void this.analyzeActiveNote(),
    });

    this.addCommand({
      id: "analyze-srs",
      name: "Analyze spaced repetition data",
      callback: () => void this.analyzeSrsData(),
    });

    this.addCommand({
      id: "vault-health",
      name: "Vault health",
      callback: () => void this.activateHealthView(),
    });

    this.addCommand({
      id: "save-vault-health",
      name: "Save vault health snapshot",
      callback: () => void this.saveVaultHealthSnapshot(),
    });

    this.addCommand({
      id: "read-this-note",
      name: "Sentence Mining",
      callback: () => void this.openReadView(),
    });

    this.addCommand({
      id: "read-it-to-me",
      name: "Read it to me",
      callback: () => void this.readSelection(),
    });

    this.addCommand({
      id: "audio-playlist",
      name: "Audio playlist",
      callback: () => void this.openAudioPlaylist(),
    });

    this.addCommand({
      id: "open-vocabulary",
      name: "Open vocabulary",
      callback: () => void this.activateVocabView(),
    });

    this.addCommand({
      id: "look-up-selection",
      name: "Look up selection in vocabulary",
      callback: () => void this.lookUpSelection(),
    });

    // Deep-link support: obsidian://kaakatu?v=VIDEO_ID&t=SECONDS opens the
    // Studio at the exact timestamp (used by the flashcard source links).
    this.registerObsidianProtocolHandler("kaakatu", async (params) => {
      const videoId = params.v;
      if (!videoId) return;

      const t = params.t ? parseFloat(params.t) : NaN;
      const startSeconds = Number.isFinite(t) && t >= 0 ? t : undefined;

      const view = await this.activateView();
      if (view) {
        await view.loadVideoById(videoId, startSeconds);
      }
    });

    this.addSettingTab(new KaakatuSettingTab(this.app, this));
  }

  async loadSettings() {
    const data = (await this.loadData()) as any;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
    this.listenStats = Object.assign(
      { totalPlays: 0, totalReveals: 0, totalSkips: 0, totalShadows: 0, sessions: 0 },
      data?.listenStats
    );
  }

  async saveSettings() {
    await this.saveData({ ...this.settings, listenStats: this.listenStats });
  }

  recordListenStat(key: "plays" | "reveals" | "skips" | "shadows") {
    if (key === "plays") this.listenStats.totalPlays++;
    else if (key === "reveals") this.listenStats.totalReveals++;
    else if (key === "skips") this.listenStats.totalSkips++;
    else if (key === "shadows") this.listenStats.totalShadows++;
    void this.saveSettings();
  }

  startListenSession() {
    this.listenStats.sessions++;
    void this.saveSettings();
  }

  private openAudioPlaylist() {
    new ListenModal(this.app, this).open();
  }

  getApiKey(): string {
    return this.app.secretStorage.getSecret("kaakatu-api-key") ?? "";
  }

  setApiKey(key: string): void {
    this.app.secretStorage.setSecret("kaakatu-api-key", key);
  }

  resolveAi(): AiConfig {
    return resolveAiConfig(
      this.settings.aiProvider,
      this.settings.aiBaseUrl,
      this.settings.aiModel,
      this.getApiKey()
    );
  }

  /**
   * Translate text into the main language. Uses the AI provider when
   * `aiTranslate` is enabled (and configured), otherwise the free Google endpoint.
   */
  async translateText(text: string): Promise<string> {
    const provider = this.settings.aiProvider;
    const hasAi =
      this.settings.aiTranslate &&
      (this.getApiKey() !== "" || provider === "local");

    if (hasAi) {
      try {
        const targetName =
          LANGUAGES[this.settings.mainLanguage] ?? this.settings.mainLanguage;
        const result = await aiTranslate(text, targetName, this.resolveAi());
        if (result) return result;
      } catch {
        // fall through to the Google endpoint
      }
    }

    return translate(text, this.settings.mainLanguage);
  }

  private async explainGrammar() {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) {
      new Notice("Kaakatu: open a note first.");
      return;
    }

    const selection = this.getSelectionText(view).trim();
    if (!selection) {
      new Notice("Kaakatu: select a phrase first.");
      return;
    }

    if (!this.getApiKey() && this.settings.aiProvider !== "local") {
      new Notice("Kaakatu: set an API key in Settings → Kaakatu → AI first.", 8000);
      return;
    }

    const working = new Notice("Kaakatu: explaining grammar…", 0);
    try {
      const mainName =
        LANGUAGES[this.settings.mainLanguage] ?? this.settings.mainLanguage;
      const explanation = await aiExplainGrammar(
        selection,
        mainName,
        this.resolveAi()
      );
      const block = `\n\n> [!NOTE] Grammar\n> ${explanation.replace(/\n/g, "\n> ")}`;
      view.editor.replaceSelection(selection + block);
      working.hide();
      new Notice("Kaakatu: ✓ Grammar explained", 8000);
    } catch (err) {
      working.hide();
      new Notice(
        `Kaakatu: ✗ Grammar failed — ${err instanceof Error ? err.message : err}`,
        12000
      );
    }
  }

  private async generateStoryFlow() {
    const provider = this.settings.aiProvider;
    if (!this.getApiKey() && provider !== "local") {
      new Notice("Kaakatu: set an API key in Settings → Kaakatu → AI first.");
      return;
    }

    const ai = this.resolveAi();
    new StoryModal(
      this.app,
      {
        providerName: PROVIDERS[ai.provider] ?? ai.provider,
        model: ai.model,
      },
      (req) => void this.runStoryGeneration(req)
    ).open();
  }

  private async runStoryGeneration(req: StoryRequest) {
    new Notice("Kaakatu: writing your story…");
    try {
      const story = await generateStory(
        this.resolveAi(),
        req,
        this.settings.mainLanguage
      );

      // Auto-harvest the first 3 sentences as Spaced Repetition flashcards.
      const cards = await Promise.all(
        story.sentences.slice(0, 3).map(async (s) =>
          buildCardMarkdown(
            s.text,
            this.settings.includeTranslation
              ? s.translation || undefined
              : undefined,
            this.settings.includePronunciation
              ? (await pronunciation(s.text)) || undefined
              : undefined,
            `[[${story.title}]]`,
            this.settings.cardFormat
          )
        )
      );

      const path = await saveStory(
        this.app.vault,
        this.settings.notesFolder,
        story,
        this.settings.deckTag,
        cards
      );
      new Notice(`Kaakatu: story saved → ${path}`);

      const file = this.app.vault.getAbstractFileByPath(path);
      if (file instanceof TFile) {
        await this.app.workspace.getLeaf(true).openFile(file);
      }
    } catch (err) {
      new Notice(
        `Kaakatu: story failed — ${err instanceof Error ? err.message : err}`
      );
    }
  }

  /**
   * Get the current text selection from a Markdown view, working in both
   * source/live-preview (editor selection) and reading view (DOM selection).
   */
  private getSelectionText(view: MarkdownView): string {
    const editorSel = view.editor?.getSelection() ?? "";
    if (editorSel.trim()) return editorSel;

    // Reading view: the editor selection isn't synced with the highlighted text.
    const domSel = window.getSelection();
    if (domSel && domSel.rangeCount > 0) {
      const text = domSel.toString();
      if (text.trim()) return text;
    }

    return "";
  }

  /** Read the selected text aloud with the configured TTS provider. */
  private async readSelection() {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) {
      new Notice("Kaakatu: open a note first.");
      return;
    }

    const selection = this.getSelectionText(view).trim();
    if (!selection) {
      new Notice("Kaakatu: select some text first.");
      return;
    }

    const reading = new Notice("Kaakatu: reading…", 0);
    try {
      await TTS.speak(this.app, selection, this.settings);
    } finally {
      reading.hide();
    }
  }

  private async harvestSelection() {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) {
      new Notice("Kaakatu: open a note to harvest from.");
      return;
    }

    const selection = this.getSelectionText(view).trim();
    if (!selection) {
      new Notice("Kaakatu: select a phrase first.");
      return;
    }

    const file = view.file;
    if (!file) return;

    const phrase = selection.replace(/\s+/g, " ").trim();
    const translation = this.settings.includeTranslation
      ? await this.translateText(phrase)
      : "";
    const pronunciationText = this.settings.includePronunciation
      ? await pronunciation(phrase)
      : "";
    const audio = await TTS.generateCardAudio(this.app, phrase, this.settings);

    const card = buildCardMarkdown(
      phrase,
      translation || undefined,
      pronunciationText || undefined,
      this.settings.includeSourceLink ? `[[${file.basename}]]` : undefined,
      this.settings.cardFormat,
      audio ?? undefined,
      this.settings.audioOnQuestion
    );

    try {
      await appendCardToNote(
        this.app.vault,
        file.path,
        card,
        this.settings.deckTag
      );
      new Notice(`Kaakatu: planted "${phrase}" → ${file.path}`);
    } catch (err) {
      new Notice(
        `Kaakatu: failed to plant — ${err instanceof Error ? err.message : err}`
      );
    }
  }

  private async aiClozeSelection() {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !view.file) {
      new Notice("Kaakatu: open a note first.");
      return;
    }

    const selection = this.getSelectionText(view).trim();
    if (!selection) {
      new Notice("Kaakatu: select a sentence first.");
      return;
    }

    if (!this.getApiKey() && this.settings.aiProvider !== "local") {
      new Notice("Kaakatu: set an API key in Settings → Kaakatu → AI first.", 8000);
      return;
    }

    const working = new Notice("Kaakatu: creating cloze…", 0);
    try {
      const cloze = await aiMakeCloze(selection, this.resolveAi());
      if (!cloze) {
        working.hide();
        new Notice(
          "Kaakatu: ✗ couldn't create a cloze — re-select the exact phrase and try again.",
          10000
        );
        return;
      }

      await appendCardToNote(
        this.app.vault,
        view.file.path,
        cloze,
        this.settings.deckTag
      );
      working.hide();
      new Notice("Kaakatu: ✓ cloze card created", 8000);
    } catch (err) {
      working.hide();
      new Notice(
        `Kaakatu: ✗ cloze failed — ${err instanceof Error ? err.message : err}`,
        12000
      );
    }
  }

  private async analyzeActiveNote() {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !view.file) {
      new Notice("Kaakatu: open a note to analyze.");
      return;
    }

    const file = view.file;
    const working = new Notice("Kaakatu: analysing note…", 0);

    try {
      const content = await this.app.vault.read(file);
      const analysis = analyzeContent(content);

      // Collection-wide duplicate scan (the phrase re-harvested across notes).
      try {
        analysis.collection = await findCollectionDuplicates(
          this.app,
          this.settings.deckTag
        );
      } catch {
        // Duplicate scan failed — still save the note-local analysis.
      }

      // AI enrichment (summary + difficulty) when a provider is configured.
      const hasAi =
        this.getApiKey() !== "" || this.settings.aiProvider === "local";
      if (hasAi) {
        try {
          const fronts = parseFronts(content);
          // Cap what we send to the model so a large note doesn't blow the
          // context window or burn tokens on hundreds of fronts.
          const MAX_AI_CARDS = 150;
          const aiSample =
            fronts.length > MAX_AI_CARDS
              ? [
                  ...fronts.slice(0, MAX_AI_CARDS),
                  `…and ${fronts.length - MAX_AI_CARDS} more cards`,
                ]
              : fronts;
          const mainName =
            LANGUAGES[this.settings.mainLanguage] ?? this.settings.mainLanguage;
          const config = this.resolveAi();
          const [summary, difficulty] = await Promise.all([
            aiSummarizeCards(aiSample, mainName, config),
            aiAssessDifficulty(aiSample, mainName, config),
          ]);
          analysis.summary = summary;
          analysis.difficulty = difficulty;
        } catch {
          // AI failed — still save the offline analysis.
        }
      }

      const path = await saveAnalysis(
        this.app.vault,
        this.settings.notesFolder,
        file.basename,
        analysis
      );

      const out = this.app.vault.getAbstractFileByPath(path);
      if (out instanceof TFile) {
        await this.app.workspace.getLeaf(true).openFile(out);
      }

      working.hide();
      new Notice(`Kaakatu: ✓ analysis → ${path}`, 8000);
    } catch (err) {
      working.hide();
      new Notice(
        `Kaakatu: ✗ analysis failed — ${err instanceof Error ? err.message : err}`,
        12000
      );
    }
  }

  private async analyzeSrsData() {
    const working = new Notice("Kaakatu: analysing spaced repetition data…", 0);
    try {
      const report = await analyzeSrsCollection(
        this.app,
        this.settings.deckTag
      );
      const path = await saveSrsReport(
        this.app.vault,
        this.settings.notesFolder,
        report
      );

      const out = this.app.vault.getAbstractFileByPath(path);
      if (out instanceof TFile) {
        await this.app.workspace.getLeaf(true).openFile(out);
      }

      working.hide();
      new Notice(
        `Kaakatu: ✓ SRS report → ${path} (${report.cardsTotal} cards, ${report.leeches.length} leeches)`,
        8000
      );
    } catch (err) {
      working.hide();
      new Notice(
        `Kaakatu: ✗ SRS analysis failed — ${err instanceof Error ? err.message : err}`,
        12000
      );
    }
  }

  async activateHealthView(): Promise<HealthView | null> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null =
      workspace.getLeavesOfType(VIEW_TYPE_HEALTH)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
    }
    if (!leaf) return null;

    await leaf.setViewState({ type: VIEW_TYPE_HEALTH, active: true });
    workspace.revealLeaf(leaf);
    return leaf.view instanceof HealthView ? leaf.view : null;
  }

  async saveVaultHealthSnapshot() {
    const working = new Notice("Kaakatu: analysing vault health…", 0);
    try {
      const health = await analyzeVaultHealth(
        this.app,
        this.settings.deckTag.replace(/^#+/, "")
      );
      const path = await saveVaultHealth(
        this.app.vault,
        this.settings.notesFolder,
        health
      );

      const out = this.app.vault.getAbstractFileByPath(path);
      if (out instanceof TFile) {
        await this.app.workspace.getLeaf(true).openFile(out);
      }

      working.hide();
      new Notice(`Kaakatu: ✓ Vault health → ${path}`, 8000);
    } catch (err) {
      working.hide();
      new Notice(
        `Kaakatu: ✗ Vault health failed — ${err instanceof Error ? err.message : err}`,
        12000
      );
    }
  }

  private async openReadView() {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || !view.file) {
      new Notice("Kaakatu: open a note to read.");
      return;
    }

    const readView = await this.activateReadView();
    if (readView) {
      await readView.loadNote(view.file);
    }
  }

  async activateVocabView(query?: string): Promise<VocabView | null> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null =
      workspace.getLeavesOfType(VIEW_TYPE_VOCAB)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
    }
    if (!leaf) return null;

    await leaf.setViewState({ type: VIEW_TYPE_VOCAB, active: true });
    workspace.revealLeaf(leaf);

    const view = leaf.view instanceof VocabView ? leaf.view : null;
    if (view && query) {
      await view.search(query);
    }
    return view;
  }

  private async lookUpSelection() {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view) {
      new Notice("Kaakatu: open a note first.");
      return;
    }

    const selection = this.getSelectionText(view).trim();
    if (!selection) {
      new Notice("Kaakatu: select a word first.");
      return;
    }

    await this.activateVocabView(selection);
  }

  async activateReadView(): Promise<ReadView | null> {
    const { workspace } = this.app;
    let leaf: WorkspaceLeaf | null =
      workspace.getLeavesOfType(VIEW_TYPE_READ)[0] ?? null;
    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
    }
    if (!leaf) return null;

    await leaf.setViewState({ type: VIEW_TYPE_READ, active: true });
    workspace.revealLeaf(leaf);
    return leaf.view instanceof ReadView ? leaf.view : null;
  }

  async activateView(): Promise<KaakatuView | null> {
    const { workspace } = this.app;

    let leaf: WorkspaceLeaf | null =
      workspace.getLeavesOfType(VIEW_TYPE_KAAKATU)[0] ?? null;

    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
    }

    if (!leaf) return null;

    await leaf.setViewState({ type: VIEW_TYPE_KAAKATU, active: true });
    workspace.revealLeaf(leaf);

    return leaf.view instanceof KaakatuView ? leaf.view : null;
  }

  onunload() {}
}
