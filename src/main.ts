import { Plugin, WorkspaceLeaf } from "obsidian";
import { KaakatuView, VIEW_TYPE_KAAKATU } from "./view";
import {
  KaakatuSettings,
  DEFAULT_SETTINGS,
  KaakatuSettingTab,
} from "./settings";
import { AiConfig, resolveAiConfig } from "./ai";

export default class KaakatuPlugin extends Plugin {
  settings: KaakatuSettings;

  async onload() {
    await this.loadSettings();

    this.registerView(
      VIEW_TYPE_KAAKATU,
      (leaf: WorkspaceLeaf) => new KaakatuView(leaf, this)
    );

    this.addRibbonIcon("sprout", "Kaakatu — Language Garden Studio", () => {
      this.activateView();
    });

    this.addCommand({
      id: "open-kaakatu",
      name: "Open Kaakatu",
      callback: () => this.activateView(),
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
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings() {
    await this.saveData(this.settings);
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
