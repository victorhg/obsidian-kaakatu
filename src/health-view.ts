import {
  ItemView,
  WorkspaceLeaf,
  TFile,
  TAbstractFile,
  MarkdownView,
  Notice,
} from "obsidian";
import { analyzeVaultHealth, saveVaultHealth, VaultHealth } from "./health";
import { noteHasDeckTag } from "./analyze";
import type KaakatuPlugin from "./main";

export const VIEW_TYPE_HEALTH = "kaakatu-health";

const MAX_VIEW_ROWS = 100;

export class HealthView extends ItemView {
  private resultsEl: HTMLElement;
  private refreshTimer: number | null = null;
  private running = false;
  private paused = false;

  constructor(leaf: WorkspaceLeaf, private plugin: KaakatuPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_HEALTH;
  }

  getDisplayText(): string {
    return "Vault health";
  }

  getIcon(): string {
    return "heart-pulse";
  }

  async onOpen() {
    const container = this.contentEl;
    container.empty();
    container.addClass("lg-health");

    const header = container.createDiv({ cls: "lg-header" });
    const heading = header.createDiv({ cls: "kaakatu-read-heading" });
    heading.createEl("h4", { text: "Vault health" });
    heading.createEl("p", {
      text: "How are my cards looking?",
      cls: "kaakatu-read-subtext",
    });

    const actions = header.createDiv({ cls: "lg-health-actions" });
    const refreshBtn = actions.createEl("button", {
      text: "Refresh",
      cls: "lg-health-btn",
    });
    const saveBtn = actions.createEl("button", {
      text: "Save snapshot",
      cls: "lg-health-btn",
    });
    const pauseBtn = actions.createEl("button", {
      text: "Pause auto-refresh",
      cls: "lg-health-btn",
    });
    refreshBtn.addEventListener("click", () => void this.refresh());
    saveBtn.addEventListener("click", () => void this.saveSnapshot());
    pauseBtn.addEventListener("click", () => {
      this.paused = !this.paused;
      pauseBtn.textContent = this.paused
        ? "Resume auto-refresh"
        : "Pause auto-refresh";
    });

    this.resultsEl = container.createDiv({ cls: "lg-health-results" });

    // Auto-refresh (debounced) only when a *flashcard* note changes, so
    // grading cards in Spaced Repetition updates the numbers live without
    // rescanning on every unrelated edit. Pause disables it entirely.
    const schedule = (file: TAbstractFile) => {
      if (this.paused) return;
      if (
        file instanceof TFile &&
        !noteHasDeckTag(file, this.app.metadataCache, this.deckTag())
      ) {
        return;
      }
      if (this.refreshTimer) window.clearTimeout(this.refreshTimer);
      this.refreshTimer = window.setTimeout(() => void this.refresh(), 2000);
    };
    this.registerEvent(this.app.vault.on("modify", schedule));
    this.registerEvent(this.app.vault.on("create", schedule));
    this.registerEvent(this.app.vault.on("delete", schedule));
    this.registerEvent(this.app.vault.on("rename", schedule));

    await this.refresh();
  }

  async onClose() {
    if (this.refreshTimer) window.clearTimeout(this.refreshTimer);
  }

  private deckTag(): string {
    return this.plugin.settings.deckTag.replace(/^#+/, "");
  }

  async refresh() {
    if (this.running) return;
    this.running = true;
    try {
      const health = await analyzeVaultHealth(this.app, this.deckTag());
      this.render(health);
    } catch (err) {
      this.resultsEl.empty();
      this.resultsEl.createEl("p", {
        text: `Analysis failed — ${err instanceof Error ? err.message : err}`,
        cls: "lg-health-muted",
      });
    } finally {
      this.running = false;
    }
  }

  async saveSnapshot() {
    try {
      const health = await analyzeVaultHealth(this.app, this.deckTag());
      const path = await saveVaultHealth(
        this.app.vault,
        this.plugin.settings.notesFolder,
        health
      );
      new Notice(`Kaakatu: ✓ snapshot → ${path}`, 8000);
    } catch (err) {
      new Notice(
        `Kaakatu: ✗ snapshot failed — ${err instanceof Error ? err.message : err}`,
        12000
      );
    }
  }

  private async openCard(path: string, line?: number) {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return;

    const leaf = this.app.workspace.getLeaf(true);
    await leaf.openFile(
      file,
      line !== undefined ? { eState: { line } } : undefined
    );

    // Jump the cursor to the exact card line (the Spaced Repetition plugin's
    // "jump to card" behaviour).
    if (line !== undefined && leaf.view instanceof MarkdownView) {
      leaf.view.editor.setCursor({ line, ch: 0 });
      leaf.view.editor.scrollIntoView({
        from: { line, ch: 0 },
        to: { line, ch: 0 },
      });
    }
  }

  private noteLink(
    container: HTMLElement,
    path: string,
    label?: string,
    line?: number
  ) {
    const name = label ?? (path.replace(/\.md$/, "").split("/").pop() ?? path);
    const a = container.createEl("a", { text: name, cls: "lg-health-note" });
    a.setAttribute("href", "#");
    a.addEventListener("click", (e) => {
      e.preventDefault();
      void this.openCard(path, line);
    });
    return a;
  }

  private section(title: string): HTMLElement {
    const sec = this.resultsEl.createDiv({ cls: "lg-health-section" });
    sec.createEl("h5", { text: title });
    return sec;
  }

  private render(h: VaultHealth) {
    this.resultsEl.empty();

    // Verdict banner.
    const banner = this.resultsEl.createDiv({ cls: "lg-health-banner" });
    banner.createEl("div", { text: h.verdict, cls: "lg-health-verdict" });
    const minutes = Math.round((h.srs.cardsDue * 10) / 60);
    banner.createEl("div", {
      text: `${h.srs.cardsTotal} cards · ${h.srs.cardsDue} due (~${minutes} min) · ${h.srs.cardsNew} new · ${h.srs.leeches.length} leeches · ${h.srs.lowEase.length} ease-hell`,
      cls: "lg-health-muted",
    });

    // Decks (by tag).
    if (h.decks.length) {
      const sec = this.section(`By tag`);
      const table = sec.createEl("table", { cls: "lg-health-table" });
      const head = table.createEl("thead").createEl("tr");
      for (const col of ["Tag", "Notes", "Cards", "Due", "Overdue", "Leeches"]) {
        head.createEl("th", { text: col });
      }
      const body = table.createEl("tbody");
      for (const d of h.decks) {
        const tr = body.createEl("tr");
        tr.createEl("td", { text: `#${d.tag}` });
        tr.createEl("td", { text: String(d.notes) });
        tr.createEl("td", { text: String(d.cards) });
        tr.createEl("td", { text: String(d.due) });
        tr.createEl("td", { text: String(d.overdue) });
        tr.createEl("td", { text: String(d.leeches) });
      }
    }

    // Leeches.
    if (h.srs.leeches.length) {
      const sec = this.section(`Leeches (${h.srs.leeches.length})`);
      for (const l of h.srs.leeches.slice(0, MAX_VIEW_ROWS)) {
        const row = sec.createDiv({ cls: "lg-health-row" });
        row.createSpan({ text: l.front ?? "—", cls: "lg-health-front" });
        row.createSpan({ text: `${l.lapses} lapses`, cls: "lg-health-muted" });
        this.noteLink(row, l.path, undefined, l.line);
      }
    }

    // Low ease (ease hell).
    if (h.srs.lowEase.length) {
      const sec = this.section(`Low ease (${h.srs.lowEase.length})`);
      for (const l of h.srs.lowEase.slice(0, MAX_VIEW_ROWS)) {
        const row = sec.createDiv({ cls: "lg-health-row" });
        row.createSpan({ text: l.front ?? "—", cls: "lg-health-front" });
        row.createSpan({ text: `ease ${l.ease}`, cls: "lg-health-muted" });
        this.noteLink(row, l.path, undefined, l.line);
      }
    }

    // Duplicates.
    const dupGroups = h.duplicates.exact.length + h.duplicates.near.length;
    if (dupGroups > 0) {
      const sec = this.section(`Duplicates (${dupGroups})`);
      const list = [
        ...h.duplicates.exact.map((g) => ({
          text: g.text,
          locations: g.locations,
        })),
        ...h.duplicates.near.map((g) => ({
          text: g.samples.join(" / "),
          locations: g.locations,
        })),
      ];
      for (const d of list.slice(0, MAX_VIEW_ROWS)) {
        const row = sec.createDiv({ cls: "lg-health-row" });
        row.createSpan({ text: d.text, cls: "lg-health-front" });
        const files = row.createDiv({ cls: "lg-health-files" });
        for (const loc of d.locations) {
          this.noteLink(files, loc.path, undefined, loc.line);
        }
      }
    }

    // Never reviewed.
    if (h.unreviewedNotes.length) {
      const sec = this.section(`Never reviewed (${h.unreviewedNotes.length})`);
      for (const n of h.unreviewedNotes.slice(0, MAX_VIEW_ROWS)) {
        const row = sec.createDiv({ cls: "lg-health-row" });
        this.noteLink(row, n.path);
        row.createSpan({ text: `${n.cards} cards`, cls: "lg-health-muted" });
      }
    }

    // Recurring vocabulary.
    if (h.vocabulary.length) {
      const sec = this.section("Recurring vocabulary");
      const table = sec.createEl("table", { cls: "lg-health-table" });
      const head = table.createEl("thead").createEl("tr");
      head.createEl("th", { text: "Word" });
      head.createEl("th", { text: "Cards" });
      const body = table.createEl("tbody");
      for (const v of h.vocabulary.slice(0, 40)) {
        const tr = body.createEl("tr");
        tr.createEl("td", { text: v.word });
        tr.createEl("td", { text: String(v.count) });
      }
    }

    // Per note.
    if (h.srs.notes.length) {
      const sec = this.section("Per note");
      for (const n of h.srs.notes.slice(0, MAX_VIEW_ROWS)) {
        const row = sec.createDiv({ cls: "lg-health-row" });
        this.noteLink(row, n.path);
        row.createSpan({
          text: `${n.cards} cards · ${n.due} due · ${n.overdue} overdue · ${n.leeches} leeches`,
          cls: "lg-health-muted",
        });
      }
    }
  }
}
