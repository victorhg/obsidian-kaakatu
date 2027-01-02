import { App, TFile, Vault } from "obsidian";
import { flashcardFiles, splitSingleLineFront } from "./analyze";

/**
 * Reads and analyses scheduling data written by the "Spaced Repetition"
 * community plugin (st3v3nmw/obsidian-spaced-repetition). Two places hold SRS
 * state, both inside the note's Markdown:
 *
 *  1. Note-level schedule (whole-note review) lives in frontmatter:
 *       sr-due: "2024-01-01"
 *       sr-ease: 250
 *       sr-interval: 4
 *
 *  2. Card-level schedule (flashcards) lives in HTML comments after each card:
 *       SM-2  (default): <!--SR:!2024-01-01,4,270-->
 *       FSRS:            <!--SR:!fsrs,<dueISO>,<interval>,<stability>,<difficulty>,<state>,<reps>,<lapses>,<learningSteps>,<lastReviewISO>-->
 *       Suspended card:  <!--SR:!2024-01-01,4,270,suspended-->
 *       New (unreviewed) card uses the sentinel due date "2000-01-01".
 */

/** Algorithms the Spaced Repetition plugin can schedule with. */
export type SrAlgorithm = "SM-2" | "FSRS";

export interface SrCardSchedule {
  algorithm: SrAlgorithm;
  /** Raw due string (YYYY-MM-DD for SM-2, ISO timestamp for FSRS). */
  due: string;
  interval: number;
  /** Ease in the 130–370 legacy scale (SM-2 direct; FSRS derived from difficulty). */
  ease: number;
  /** FSRS only: stability (days). */
  stability?: number;
  /** FSRS only: difficulty in [1, 10]. */
  difficulty?: number;
  /** FSRS only: state enum (0 new, 1 learning, 2 review, 3 relearning). */
  state?: number;
  /** FSRS only: total review repetitions. */
  reps?: number;
  /** FSRS only: number of lapses (the leech signal). */
  lapses?: number;
  /** The card front this schedule belongs to (best effort). */
  front?: string;
  /** 0-based line of the card front, for "jump to card" navigation. */
  line?: number;
  suspended: boolean;
  /** True when the card has never been reviewed (sentinel due date / new state). */
  isNew: boolean;
}

export interface SrNoteSchedule {
  due: string;
  ease: number;
  interval: number;
}

export interface SrNoteAnalysis {
  path: string;
  /** Note-level schedule (whole-note review), if any. */
  note?: SrNoteSchedule;
  /** Per-card schedules parsed from `<!--SR:!...-->` comments. */
  cards: SrCardSchedule[];
}

export interface SrCollectionReport {
  notesScanned: number;
  notesScheduled: number;
  cardsTotal: number;
  cardsNew: number;
  cardsDue: number;
  cardsOverdue: number;
  /** Cards failing repeatedly (FSRS lapses >= threshold, or SM-2 ease hell). */
  leeches: { path: string; front?: string; line?: number; lapses: number; ease: number }[];
  /** Cards with ease < 160 (the "ease hell" signature). */
  lowEase: { path: string; front?: string; line?: number; ease: number }[];
  /** Per-note summary rows. */
  notes: {
    path: string;
    cards: number;
    due: number;
    overdue: number;
    leeches: number;
  }[];
}

const NEW_CARD_DUE = "2000-01-01";
const LOW_EASE_THRESHOLD = 160;
const LEECH_LAPSE_THRESHOLD = 8;

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** FSRS difficulty → legacy ease (inverse of the plugin's easeToDifficulty). */
export function difficultyToEase(difficulty: number): number {
  const d = clamp(difficulty, 1, 10);
  return Math.round(130 + ((10 - d) / 9) * 240);
}

/** Days between today (start of day) and a YYYY-MM-DD / ISO date. >0 = overdue. */
function daysOverdue(dueStr: string): number {
  // Parse YYYY-MM-DD as a LOCAL date (new Date("YYYY-MM-DD") is UTC midnight,
  // which shifts "due today" into "overdue" for negative UTC offsets).
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dueStr);
  let due: Date;
  if (m) {
    due = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  } else {
    due = new Date(dueStr);
    if (Number.isNaN(due.getTime())) return 0;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.floor((today.getTime() - due.getTime()) / 86400000);
}

/** Extract the card front from a single line, ignoring any SR comment. */
function frontOfLine(line: string): string | null {
  const s = line.replace(/<!--SR:!.*?-->/g, "").trim();
  if (!s) return null;
  const single = splitSingleLineFront(s);
  if (single !== null) return single.trim();
  if (s.includes("??")) return s.split("??", 1)[0].trim();
  if (s.includes("==")) return s;
  return null;
}

/**
 * Collect `(lineIndex, front)` for every card front, including multi-line
 * cards where the front is the line immediately above a bare `?`/`??`.
 */
function collectFronts(content: string): { index: number; front: string }[] {
  const lines = content.split("\n");
  const fronts: { index: number; front: string }[] = [];
  let prev = "";
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].replace(/<!--SR:!.*?-->/g, "").trim();
    if (!s) continue;
    if (s === "?" || s === "??") {
      if (prev) fronts.push({ index: i, front: prev });
      prev = "";
      continue;
    }
    const f = frontOfLine(s);
    if (f !== null) fronts.push({ index: i, front: f });
    prev = s;
  }
  return fronts;
}

/** Parse one card-schedule segment (the text between `!` separators). */
function parseCardSegment(
  segment: string,
  fallbackFront?: string
): SrCardSchedule | null {
  const parts = segment.split(",");
  if (!parts.length) return null;

  if (parts[0] === "fsrs") {
    // !fsrs,<dueISO>,<interval>,<stability>,<difficulty>,<state>,<reps>,<lapses>,<learningSteps>,<lastReviewISO|->
    // Due and last-review are ISO timestamps (e.g. "2027-01-06T17:16:34.897Z"),
    // stability/difficulty are floats, the rest are ints.
    const dueIso = parts[1] ?? "";
    const interval = parseFloat(parts[2]);
    const stability = parseFloat(parts[3]);
    const difficulty = parseFloat(parts[4]);
    const state = Number(parts[5]);
    const reps = Number(parts[6]);
    const lapses = Number(parts[7]);
    const dueDate = new Date(dueIso);
    const hasDue = !Number.isNaN(dueDate.getTime());
    const isNew = state === 0 || reps === 0 || !hasDue;
    return {
      algorithm: "FSRS",
      due: hasDue ? dueDate.toISOString() : NEW_CARD_DUE,
      interval: Number.isFinite(interval) ? interval : 0,
      ease: difficultyToEase(Number.isFinite(difficulty) ? difficulty : 5.5),
      stability: Number.isFinite(stability) ? stability : undefined,
      difficulty: Number.isFinite(difficulty) ? difficulty : undefined,
      state: Number.isFinite(state) ? state : undefined,
      reps: Number.isFinite(reps) ? reps : undefined,
      lapses: Number.isFinite(lapses) ? lapses : undefined,
      front: fallbackFront,
      suspended: parts.includes("suspended"),
      isNew,
    };
  }

  // SM-2: !<due>,<interval>,<ease>[,suspended]
  const due = parts[0] ?? NEW_CARD_DUE;
  const interval = Number(parts[1]);
  const ease = Number(parts[2]);
  const suspended = parts.includes("suspended");
  return {
    algorithm: "SM-2",
    due,
    interval: Number.isFinite(interval) ? interval : 0,
    ease: Number.isFinite(ease) ? ease : 250,
    front: fallbackFront,
    suspended,
    isNew: due === NEW_CARD_DUE,
  };
}

/** Parse all `<!--SR:!...-->` comments in a note into card schedules. */
export function parseSrComments(content: string): SrCardSchedule[] {
  const cards: SrCardSchedule[] = [];
  const fronts = collectFronts(content);

  const commentRe = /<!--SR:!(.*?)-->/g;
  let match: RegExpExecArray | null;
  while ((match = commentRe.exec(content)) !== null) {
    // A comment can hold multiple sibling cards: !card1!card2...
    const segments = match[1].split("!").filter(Boolean);
    if (!segments.length) continue;

    const commentIndex = content.slice(0, match.index).split("\n").length - 1;
    let front: string | undefined;
    let frontLine: number | undefined;
    for (const f of fronts) {
      if (f.index <= commentIndex) {
        front = f.front;
        frontLine = f.index;
      } else break;
    }

    for (const seg of segments) {
      const card = parseCardSegment(seg, front);
      if (card) {
        if (frontLine !== undefined) card.line = frontLine;
        cards.push(card);
      }
    }
  }
  return cards;
}

/** Parse the note-level schedule from frontmatter text (`sr-*` keys). */
export function parseSrFrontmatter(content: string): SrNoteSchedule | undefined {
  const fm = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return undefined;

  const get = (key: string): string | undefined => {
    const m = new RegExp(`^${key}:\\s*(.+?)\\s*$`, "m").exec(fm[1]);
    return m ? m[1].trim().replace(/^["']|["']$/g, "") : undefined;
  };

  const due = get("sr-due");
  if (due === undefined) return undefined;
  return {
    due,
    ease: Number(get("sr-ease")) || 250,
    interval: Number(get("sr-interval")) || 0,
  };
}

export function analyzeSrsInFile(content: string, path: string): SrNoteAnalysis {
  return {
    path,
    note: parseSrFrontmatter(content),
    cards: parseSrComments(content),
  };
}

/**
 * Accumulate one note's SRS scheduling data into the collection report.
 * Returns the note's due/overdue/leech counts for callers that also want a
 * per-note breakdown (used by the single-pass Vault health scan).
 */
export function accumulateSrsNote(
  a: SrNoteAnalysis,
  report: SrCollectionReport
): { due: number; overdue: number; leeches: number } | null {
  if (!a.note && a.cards.length === 0) return null;

  report.notesScheduled++;
  let due = 0;
  let overdue = 0;
  let noteLeeches = 0;

  for (const card of a.cards) {
    if (card.suspended) continue;
    report.cardsTotal++;
    if (card.isNew) {
      report.cardsNew++;
      continue;
    }

    const od = daysOverdue(card.due);
    if (od >= 0) due++;
    if (od > 0) overdue++;

    const lapses = card.lapses ?? 0;
    const isLeech = card.algorithm === "FSRS" && lapses >= LEECH_LAPSE_THRESHOLD;
    if (isLeech) {
      noteLeeches++;
      report.leeches.push({
        path: a.path,
        front: card.front,
        line: card.line,
        lapses,
        ease: card.ease,
      });
    }
    if (card.ease < LOW_EASE_THRESHOLD) {
      report.lowEase.push({
        path: a.path,
        front: card.front,
        line: card.line,
        ease: card.ease,
      });
    }
  }

  // A note-level schedule counts as one due/overdue item.
  if (a.note && !a.cards.length) {
    report.cardsTotal++;
    const od = daysOverdue(a.note.due);
    if (od >= 0) due++;
    if (od > 0) overdue++;
  }

  if (a.cards.length || a.note) {
    report.cardsDue += due;
    report.cardsOverdue += overdue;
    report.notes.push({
      path: a.path,
      cards: a.cards.length,
      due,
      overdue,
      leeches: noteLeeches,
    });
    return { due, overdue, leeches: noteLeeches };
  }
  return null;
}

/**
 * Scan flashcard notes for Spaced Repetition scheduling data and aggregate the
 * burnout signals: overdue load, leeches, and ease-hell cards.
 */
export async function analyzeSrsCollection(
  app: App,
  deckTag: string
): Promise<SrCollectionReport> {
  const files = flashcardFiles(app, deckTag);
  const report: SrCollectionReport = {
    notesScanned: files.length,
    notesScheduled: 0,
    cardsTotal: 0,
    cardsNew: 0,
    cardsDue: 0,
    cardsOverdue: 0,
    leeches: [],
    lowEase: [],
    notes: [],
  };

  for (const file of files) {
    const content = await app.vault.cachedRead(file);
    accumulateSrsNote(analyzeSrsInFile(content, file.path), report);
  }

  report.notes.sort(
    (a, b) => b.overdue - a.overdue || b.leeches - a.leeches || b.cards - a.cards
  );
  report.leeches.sort((a, b) => b.lapses - a.lapses);
  report.lowEase.sort((a, b) => a.ease - b.ease);
  return report;
}

const MAX_ROWS = 200;

export function buildSrsReportNote(r: SrCollectionReport): string {
  const lines: string[] = [];
  lines.push("# SRS Report");
  lines.push("");
  lines.push(`Generated by Kaakatu`);
  lines.push("");

  lines.push(
    `**${r.cardsTotal} cards · ${r.cardsDue} due · ${r.cardsOverdue} overdue · ${r.leeches.length} leeches · ${r.lowEase.length} low-ease**`
  );
  lines.push("");

  lines.push(
    `Scanned ${r.notesScanned} notes, ${r.notesScheduled} with scheduling data, ${r.cardsNew} never reviewed.`
  );
  lines.push("");

  if (r.leeches.length) {
    lines.push("## Leeches");
    lines.push("");
    lines.push(
      `Cards failed at least ${LEECH_LAPSE_THRESHOLD} times (FSRS). SM-2 cards don't store a lapse count — use "Low ease" below to spot struggling SM-2 cards.`
    );
    lines.push("");
    lines.push("| Card | Note | Lapses | Ease |");
    lines.push("|---|---|---|---|");
    for (const l of r.leeches.slice(0, MAX_ROWS)) {
      lines.push(
        `| ${l.front ?? "—"} | [[${l.path.replace(/\.md$/, "")}]] | ${l.lapses} | ${l.ease} |`
      );
    }
    if (r.leeches.length > MAX_ROWS) {
      lines.push("");
      lines.push(`_showing ${MAX_ROWS} of ${r.leeches.length}_`);
    }
    lines.push("");
  }

  if (r.lowEase.length) {
    lines.push("## Low ease (ease hell)");
    lines.push("");
    lines.push("Cards with ease below 160 that keep resurfacing. Candidates for rewriting or removal.");
    lines.push("");
    lines.push("| Card | Note | Ease |");
    lines.push("|---|---|---|");
    for (const l of r.lowEase.slice(0, MAX_ROWS)) {
      lines.push(
        `| ${l.front ?? "—"} | [[${l.path.replace(/\.md$/, "")}]] | ${l.ease} |`
      );
    }
    if (r.lowEase.length > MAX_ROWS) {
      lines.push("");
      lines.push(`_showing ${MAX_ROWS} of ${r.lowEase.length}_`);
    }
    lines.push("");
  }

  if (r.cardsOverdue) {
    lines.push("## Overdue");
    lines.push("");
    lines.push(`${r.cardsOverdue} cards are past their due date.`);
    lines.push("");
  }

  if (r.notes.length) {
    lines.push("## Per note");
    lines.push("");
    lines.push("| Note | Cards | Due | Overdue | Leeches |");
    lines.push("|---|---|---|---|---|");
    for (const n of r.notes.slice(0, MAX_ROWS)) {
      lines.push(
        `| [[${n.path.replace(/\.md$/, "")}]] | ${n.cards} | ${n.due} | ${n.overdue} | ${n.leeches} |`
      );
    }
    if (r.notes.length > MAX_ROWS) {
      lines.push("");
      lines.push(`_showing ${MAX_ROWS} of ${r.notes.length}_`);
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("Generated by Kaakatu");
  return lines.join("\n");
}

export async function saveSrsReport(
  vault: Vault,
  folder: string,
  report: SrCollectionReport
): Promise<string> {
  const dir = folder ? `${folder}/Analysis` : "Analysis";
  if (!vault.getAbstractFileByPath(dir)) {
    await vault.createFolder(dir);
  }

  const path = `${dir}/SRS Report.md`;
  const content = buildSrsReportNote(report);

  const existing = vault.getAbstractFileByPath(path);
  if (existing instanceof TFile) {
    await vault.modify(existing, content);
  } else {
    await vault.create(path, content);
  }
  return path;
}
