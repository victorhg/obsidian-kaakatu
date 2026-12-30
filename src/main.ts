import { Plugin, WorkspaceLeaf } from "obsidian";
import { GardenStudioView, VIEW_TYPE_LANGUAGE_GARDEN } from "./view";

export default class LanguageGardenPlugin extends Plugin {
  async onload() {
    this.registerView(
      VIEW_TYPE_LANGUAGE_GARDEN,
      (leaf: WorkspaceLeaf) => new GardenStudioView(leaf)
    );

    this.addRibbonIcon("sprout", "Language Garden Studio", () => {
      this.activateView();
    });

    this.addCommand({
      id: "open-language-garden-studio",
      name: "Open Language Garden Studio",
      callback: () => this.activateView(),
    });
  }

  async activateView() {
    const { workspace } = this.app;

    let leaf: WorkspaceLeaf | null =
      workspace.getLeavesOfType(VIEW_TYPE_LANGUAGE_GARDEN)[0] ?? null;

    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
    }

    if (!leaf) return;

    await leaf.setViewState({ type: VIEW_TYPE_LANGUAGE_GARDEN, active: true });
    workspace.revealLeaf(leaf);
  }

  onunload() {}
}
