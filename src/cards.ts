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
  /** The language being learned (detected from the captions). */
  targetLanguage?: string;
  /** Translation into the learner's main language (filled in when known). */
  translation?: string;
  /** Romanized pronunciation (pinyin / romaji / romanization). */
  pronunciation?: string;
}

/** Minimal identity of a video note (no phrase/offset needed). */
export interface VideoNoteMeta {
  videoId: string;
  videoTitle: string;
  channel?: string;
  targetLanguage?: string;
}

export interface CardOptions {
  deckTag: string;
  seedTags: string;
  cardFormat: CardFormat;
  includeSourceLink: boolean;
  audioOnQuestion: boolean;
  includeTranslation: boolean;
  includePronunciation: boolean;
  bidirectional: boolean;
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
export function buildFlashcard(
  seed: Seed,
  opts: CardOptions,
  audio?: string
): string {
  const baseBack: string[] = [];
  if (opts.includeTranslation && seed.translation) baseBack.push(seed.translation);
  if (opts.includePronunciation && seed.pronunciation) baseBack.push(seed.pronunciation);
  if (opts.includeSourceLink) baseBack.push(sourceLink(seed));

  // `:::` (single-line) / `??` (multi-line) make the card bidirectional — the
  // Spaced Repetition plugin then tests both recognition and production.
  const inlineSep = opts.bidirectional ? ":::" : "::";
  const multiSep = opts.bidirectional ? "??" : "?";

  if (opts.cardFormat === "single-line") {
    if (audio) baseBack.push(audio);
    return `${seed.phrase}${inlineSep}${baseBack.join(" ")}`;
  }

  const backParts = [...baseBack];
  if (!opts.audioOnQuestion && audio) backParts.push(audio);
  const frontParts = [seed.phrase];
  if (opts.audioOnQuestion && audio) frontParts.push(audio);
  return `${frontParts.join("\n")}\n${multiSep}\n${backParts.join("\n")}`;
}

/**
 * Build a flashcard's Markdown from raw pieces (phrase, translation, source
 * link). Used when harvesting from a note/selection, where there is no video.
 */
export function buildCardMarkdown(
  phrase: string,
  translation: string | undefined,
  pronunciation: string | undefined,
  sourceLinkText: string | undefined,
  cardFormat: CardFormat,
  audio?: string,
  audioOnQuestion = false
): string {
  const baseBack: string[] = [];
  if (translation) baseBack.push(translation);
  if (pronunciation) baseBack.push(pronunciation);
  if (sourceLinkText) baseBack.push(sourceLinkText);

  if (cardFormat === "single-line") {
    if (audio) baseBack.push(audio);
    return `${phrase}::${baseBack.join(" ")}`;
  }

  const backParts = [...baseBack];
  if (!audioOnQuestion && audio) backParts.push(audio);
  const frontParts = [phrase];
  if (audioOnQuestion && audio) frontParts.push(audio);
  return `${frontParts.join("\n")}\n?\n${backParts.join("\n")}`;
}

/**
 * Append a flashcard to a note (creating a minimal note if it doesn't exist).
 * Used by the "harvest selection" command.
 */
export async function appendCardToNote(
  vault: Vault,
  path: string,
  card: string,
  deckTag: string
): Promise<void> {
  const file = vault.getAbstractFileByPath(path);
  if (file instanceof TFile) {
    await vault.process(file, (content) => {
      const trimmed = content.replace(/\s+$/, "");
      return `${trimmed}\n\n${card}\n`;
    });
    return;
  }

  const tag = deckTag.replace(/^#+/, "");
  const body = `---\ntags:\n  - ${tag}\n---\n\n## Flashcards\n\n${card}\n`;
  await vault.create(path, body);
}

export function sanitizeFilename(title: string, videoId: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|#^\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return cleaned || videoId;
}

export function notePathFor(folder: string, meta: VideoNoteMeta): string {
  const name = sanitizeFilename(meta.videoTitle, meta.videoId);
  return folder ? `${folder}/${name}.md` : `${name}.md`;
}

function escapeYaml(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Frontmatter carrying the video provenance + deck/seed tags. */
function buildFrontmatter(meta: VideoNoteMeta, opts: CardOptions): string {
  const tags: string[] = [];
  const push = (t: string) => {
    const clean = t.trim().replace(/^#+/, "");
    if (clean && !tags.includes(clean)) tags.push(clean);
  };
  push(opts.deckTag);
  opts.seedTags.split(",").forEach(push);

  const lines = ["---", "tags:"];
  for (const t of tags) lines.push(`  - ${t}`);
  lines.push(
    `videoId: "${meta.videoId}"`,
    `title: "${escapeYaml(meta.videoTitle)}"`
  );
  if (meta.targetLanguage) {
    lines.push(`targetLanguage: "${escapeYaml(meta.targetLanguage)}"`);
  }
  lines.push(`url: "https://youtu.be/${meta.videoId}"`);
  if (meta.channel) {
    lines.push(`channel: "${escapeYaml(meta.channel)}"`);
  }
  lines.push("---");
  return lines.join("\n");
}

async function ensureFolder(vault: Vault, folder: string): Promise<void> {
  if (!folder) return;
  if (vault.getAbstractFileByPath(folder)) return;
  await vault.createFolder(folder);
}

const TRANSCRIPT_HEADING = "## Transcript";

/** Split note text into the part before its transcript section and the rest. */
function splitAtTranscript(content: string): { head: string; tail: string } {
  const lines = content.split("\n");
  const idx = lines.findIndex((l) => l.trim().startsWith(TRANSCRIPT_HEADING));
  if (idx === -1) return { head: content, tail: "" };
  return {
    head: lines.slice(0, idx).join("\n"),
    tail: lines.slice(idx).join("\n"),
  };
}

async function writeSeedNote(
  vault: Vault,
  folder: string,
  seed: Seed,
  opts: CardOptions,
  card: string
): Promise<string> {
  const path = notePathFor(folder, seed);

  const existing = vault.getAbstractFileByPath(path);
  if (existing instanceof TFile) {
    await vault.process(existing, (content) => {
      // Insert the card before any transcript section so it stays last.
      const { head, tail } = splitAtTranscript(content);
      const trimmed = head.replace(/\s+$/, "");
      return tail
        ? `${trimmed}\n\n${card}\n\n${tail}`
        : `${trimmed}\n\n${card}\n`;
    });
    return path;
  }

  await ensureFolder(vault, folder);
  const body = [
    buildFrontmatter(seed, opts),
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

/**
 * Persist a seed as a flashcard inside its video note (one note per video).
 * Creates the note on first harvest, appends to it afterwards. Returns the
 * note path so the caller can surface it.
 */
export async function appendSeed(
  vault: Vault,
  folder: string,
  seed: Seed,
  opts: CardOptions,
  audio?: string
): Promise<string> {
  return writeSeedNote(
    vault,
    folder,
    seed,
    opts,
    buildFlashcard(seed, opts, audio)
  );
}

/** Persist an AI-generated cloze (`==blank==`) as a flashcard in the video note. */
export async function appendClozeSeed(
  vault: Vault,
  folder: string,
  seed: Seed,
  opts: CardOptions,
  clozeText: string
): Promise<string> {
  return writeSeedNote(vault, folder, seed, opts, clozeText.trim());
}

/**
 * Save the full transcript into the video's note under its own "## Transcript"
 * section (creating the note if it doesn't exist yet). Replaces any existing
 * transcript section. Returns the note path.
 */
export async function appendTranscript(
  vault: Vault,
  folder: string,
  meta: VideoNoteMeta,
  opts: CardOptions,
  transcript: string
): Promise<string> {
  const path = notePathFor(folder, meta);
  const section = `## Transcript\n\n${transcript}\n`;

  const existing = vault.getAbstractFileByPath(path);
  if (existing instanceof TFile) {
    await vault.process(existing, (content) => {
      const { head } = splitAtTranscript(content);
      return `${head.replace(/\s+$/, "")}\n\n${section}`;
    });
    return path;
  }

  await ensureFolder(vault, folder);
  const body = [
    buildFrontmatter(meta, opts),
    "",
    `# ${meta.videoTitle}`,
    "",
    "## Flashcards",
    "",
    section,
  ].join("\n");
  await vault.create(path, body);
  return path;
}
