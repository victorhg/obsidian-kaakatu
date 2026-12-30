import { Plugin, WorkspaceLeaf } from "obsidian";
import { KaakatuView, VIEW_TYPE_KAAKATU } from "./view";

export default class KaakatuPlugin extends Plugin {
  async onload() {
    this.registerView(
      VIEW_TYPE_KAAKATU,
      (leaf: WorkspaceLeaf) => new KaakatuView(leaf)
    );

    this.addRibbonIcon("sprout", "Kaakatu — Language Garden Studio", () => {
      this.activateView();
    });

    this.addCommand({
      id: "open-kaakatu",
      name: "Open Kaakatu",
      callback: () => this.activateView(),
    });
  }

  async activateView() {
    const { workspace } = this.app;

    let leaf: WorkspaceLeaf | null =
      workspace.getLeavesOfType(VIEW_TYPE_KAAKATU)[0] ?? null;

    if (!leaf) {
      leaf = workspace.getRightLeaf(false);
    }

    if (!leaf) return;

    await leaf.setViewState({ type: VIEW_TYPE_KAAKATU, active: true });
    workspace.revealLeaf(leaf);
  }

  onunload() {}
}
