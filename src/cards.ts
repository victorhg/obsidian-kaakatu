import { TFile, Vault } from "obsidian";
import type { CardFormat } from "./settings";

/** A phrase harvested from a video, ready to become a flashcard. */
export interface Seed {
  phrase: string;
  /** Seconds from video start. */
  offset: number;
  videoId: string;
  videoTitle: string;
  channel?: string;
}

export interface CardOptions {
  deckTag: string;
  cardFormat: CardFormat;
  includeSourceLink: boolean;
}

function fmtTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

/** Timestamped link that deep-links into Kaakatu via the Obsidian protocol. */
export function sourceLink(seed: Seed): string {
  return `[▶ ${fmtTime(seed.offset)}](obsidian://kaakatu?v=${seed.videoId}&t=${Math.floor(seed.offset)})`;
}

/** Build the flashcard Markdown in the Spaced Repetition plugin's syntax. */
export function buildFlashcard(seed: Seed, opts: CardOptions): string {
  const back = opts.includeSourceLink ? sourceLink(seed) : "";
  if (opts.cardFormat === "single-line") {
    return `${seed.phrase}::${back}`;
  }
  // Multi-line card: front, then the "?" separator on its own line, then back.
  return `${seed.phrase}\n?\n${back}`;
}

function sanitizeFilename(title: string, videoId: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|#^\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || videoId;
}

export function notePathFor(folder: string, seed: Seed): string {
  const name = sanitizeFilename(seed.videoTitle, seed.videoId);
  return folder ? `${folder}/${name}.md` : `${name}.md`;
}

function escapeYaml(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Frontmatter carrying the video provenance + the deck tag. */
function buildFrontmatter(seed: Seed, deckTag: string): string {
  const tag = deckTag.replace(/^#+/, "");
  const lines = [
    "---",
    "tags:",
    `  - ${tag}`,
    `videoId: "${seed.videoId}"`,
    `title: "${escapeYaml(seed.videoTitle)}"`,
    `url: "https://youtu.be/${seed.videoId}"`,
  ];
  if (seed.channel) {
    lines.push(`channel: "${escapeYaml(seed.channel)}"`);
  }
  lines.push("---");
  return lines.join("\n");
}

async function ensureFolder(vault: Vault, folder: string): Promise<void> {
  if (!folder) return;
  if (vault.getAbstractFileByPath(folder)) return;
  await vault.createFolder(folder);
}

/**
 * Persist a seed as a flashcard inside its video note (one note per video).
 * Creates the note on first harvest, appends to it afterwards. Returns the
 * note path so the caller can surface it.
 */
export async function appendSeed(
  vault: Vault,
  folder: string,
  seed: Seed,
  opts: CardOptions
): Promise<string> {
  const path = notePathFor(folder, seed);
  const card = buildFlashcard(seed, opts);

  const existing = vault.getAbstractFileByPath(path);
  if (existing instanceof TFile) {
    await vault.process(existing, (content) => {
      const trimmed = content.replace(/\s+$/, "");
      return `${trimmed}\n\n${card}\n`;
    });
    return path;
  }

  await ensureFolder(vault, folder);
  const body = [
    buildFrontmatter(seed, opts.deckTag),
    "",
    `# ${seed.videoTitle}`,
    "",
    "## Flashcards",
    "",
    card,
    "",
  ].join("\n");
  await vault.create(path, body);
  return path;
}
