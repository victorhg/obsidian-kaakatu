import { TFile, Vault } from "obsidian";
import {
  findCollectionDuplicates,
  parseFronts,
  recurringVocabulary,
  isKaakatuReport,
  CollectionDupReport,
} from "./analyze";
import {
  analyzeSrsCollection,
  parseSrComments,
  parseSrFrontmatter,
  SrCollectionReport,
} from "./srs";

/**
 * Vault-wide "how are my cards looking?" snapshot. Merges the SRS scheduling
 * scan, the duplicate scan, and three extras the existing reports lack:
 * a per-tag (deck) breakdown, a list of notes whose cards were never reviewed,
 * and collection-wide recurring vocabulary.
 */
export interface DeckStats {
  tag: string;
  notes: number;
  cards: number;
  due: number;
  overdue: number;
  leeches: number;
}

export interface VaultHealth {
  generatedAt: string;
  /** Local YYYY-MM-DD snapshot date — used for the filename and header. */
  dateKey: string;
  srs: SrCollectionReport;
  duplicates: CollectionDupReport;
  /** Notes that contain cards but no scheduling data at all. */
  unreviewedNotes: { path: string; cards: number }[];
  decks: DeckStats[];
  vocabulary: { word: string; count: number }[];
  verdict: string;
}

/** Local YYYY-MM-DD key for the snapshot filename. */
export function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

/** Assumed seconds per review, used to project daily time cost (from research). */
const SECONDS_PER_CARD = 10;

/** Extract frontmatter `tags` (list or inline) and normalize off `#` prefixes. */
function parseFrontmatterTags(content: string): string[] {
  const fm = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) return [];
  const tags: string[] = [];
  const lines = fm[1].split("\n");
  let inTags = false;
  for (const line of lines) {
    const m = /^tags:\s*(.*)$/.exec(line);
    if (m) {
      inTags = true;
      const val = m[1].trim();
      if (val && !val.startsWith("-")) {
        tags.push(...val.replace(/^\[|\]$/g, "").split(/[,\s]+/));
      }
      continue;
    }
    if (inTags) {
      const li = /^\s*-\s*(.+?)\s*$/.exec(line);
      if (li) tags.push(li[1]);
      else inTags = false;
    }
  }
  return tags
    .map((t) => t.replace(/^["']|["']$/g, "").replace(/^#+/, "").trim())
    .filter(Boolean);
}

/**
 * Read-only scan. Never modifies any note; the only write is the single
 * report file created by `saveVaultHealth`.
 */
export async function analyzeVaultHealth(
  vault: Vault,
  deckTag = "flashcards"
): Promise<VaultHealth> {
  const [srs, duplicates] = await Promise.all([
    analyzeSrsCollection(vault),
    findCollectionDuplicates(vault),
  ]);

  const files = vault.getMarkdownFiles().filter((f) => !isKaakatuReport(f.path));
  const perNote = new Map(
    srs.notes.map((n) => [
      n.path,
      { due: n.due, overdue: n.overdue, leeches: n.leeches },
    ])
  );

  const decks = new Map<string, DeckStats>();
  const unreviewedNotes: { path: string; cards: number }[] = [];
  const allFronts: string[] = [];

  for (const file of files) {
    const content = await vault.cachedRead(file);
    const fronts = parseFronts(content);
    if (!fronts.length) continue;

    allFronts.push(...fronts);
    const hasSchedule =
      parseSrComments(content).length > 0 || parseSrFrontmatter(content) !== undefined;
    if (!hasSchedule) {
      unreviewedNotes.push({ path: file.path, cards: fronts.length });
    }

    const tags = parseFrontmatterTags(content).filter(
      (t) => t.toLowerCase() !== deckTag.toLowerCase()
    );
    const tagList = tags.length ? tags : ["(untagged)"];
    const s = perNote.get(file.path);
    for (const tag of tagList) {
      const d = decks.get(tag) ?? {
        tag,
        notes: 0,
        cards: 0,
        due: 0,
        overdue: 0,
        leeches: 0,
      };
      d.notes++;
      d.cards += fronts.length;
      if (s) {
        d.due += s.due;
        d.overdue += s.overdue;
        d.leeches += s.leeches;
      }
      decks.set(tag, d);
    }
  }

  const deckList = [...decks.values()].sort(
    (a, b) => b.cards - a.cards || b.overdue - a.overdue
  );

  const health: VaultHealth = {
    generatedAt: new Date().toISOString(),
    dateKey: todayKey(),
    srs,
    duplicates,
    unreviewedNotes,
    decks: deckList,
    vocabulary: recurringVocabulary(allFronts),
    verdict: "",
  };
  health.verdict = buildVerdict(health);
  return health;
}

function buildVerdict(h: VaultHealth): string {
  const problems: string[] = [];
  if (h.srs.cardsOverdue > 0) problems.push(`${h.srs.cardsOverdue} overdue`);
  if (h.srs.leeches.length > 0) problems.push(`${h.srs.leeches.length} leeches`);
  if (h.srs.lowEase.length > 0) problems.push(`${h.srs.lowEase.length} ease-hell`);
  const dupGroups = h.duplicates.exact.length + h.duplicates.near.length;
  if (dupGroups > 0) problems.push(`${dupGroups} duplicate groups`);
  if (h.unreviewedNotes.length > 0)
    problems.push(`${h.unreviewedNotes.length} unreviewed notes`);

  let verdict: string;
  if (h.srs.leeches.length > 0 || h.srs.cardsOverdue > 50) verdict = "⚠️ needs attention";
  else if (h.srs.lowEase.length > h.srs.cardsTotal * 0.3) verdict = "⚠️ many hard cards";
  else if (dupGroups > 0) verdict = "🟡 some duplication";
  else verdict = "✅ looking healthy";

  return `${verdict} — ${h.srs.cardsTotal} cards · ${h.srs.cardsDue} due · ${
    problems.join(" · ") || "clean"
  }`;
}

const MAX_ROWS = 200;

export function buildVaultHealthNote(h: VaultHealth): string {
  const lines: string[] = [];
  lines.push("# Language Garden Health");
  lines.push("");
  lines.push(`_Snapshot: ${h.dateKey}_`);
  lines.push("");
  lines.push("> How are my cards looking? — one snapshot across every note.");
  lines.push("");

  lines.push(`**${h.verdict}**`);
  lines.push("");

  // Review load.
  const minutes = Math.round((h.srs.cardsDue * SECONDS_PER_CARD) / 60);
  lines.push(
    `Scanned ${h.srs.notesScanned} notes (${h.srs.notesScheduled} scheduled) · ` +
      `${h.srs.cardsTotal} cards · ${h.srs.cardsNew} never reviewed · ` +
      `${h.srs.cardsDue} due (~${minutes} min at ${SECONDS_PER_CARD}s/card).`
  );
  lines.push("");

  // Decks (by tag).
  if (h.decks.length) {
    lines.push("## By tag");
    lines.push("");
    lines.push("| Tag | Notes | Cards | Due | Overdue | Leeches |");
    lines.push("|---|---|---|---|---|---|");
    for (const d of h.decks.slice(0, MAX_ROWS)) {
      lines.push(
        `| #${d.tag} | ${d.notes} | ${d.cards} | ${d.due} | ${d.overdue} | ${d.leeches} |`
      );
    }
    lines.push("");
  }

  // Struggling cards.
  if (h.srs.leeches.length) {
    lines.push("## Leeches");
    lines.push("");
    lines.push("Cards failed at least 8 times. Suspend, reformulate, or delete.");
    lines.push("");
    lines.push("| Card | Note | Lapses | Ease |");
    lines.push("|---|---|---|---|");
    for (const l of h.srs.leeches.slice(0, MAX_ROWS)) {
      lines.push(
        `| ${l.front ?? "—"} | [[${l.path.replace(/\.md$/, "")}]] | ${l.lapses} | ${l.ease} |`
      );
    }
    lines.push("");
  }

  if (h.srs.lowEase.length) {
    lines.push("## Low ease (ease hell)");
    lines.push("");
    lines.push(
      `${h.srs.lowEase.length} cards with ease below 160. Candidates for rewriting or removal.`
    );
    lines.push("");
    lines.push("| Card | Note | Ease |");
    lines.push("|---|---|---|");
    for (const l of h.srs.lowEase.slice(0, MAX_ROWS)) {
      lines.push(
        `| ${l.front ?? "—"} | [[${l.path.replace(/\.md$/, "")}]] | ${l.ease} |`
      );
    }
    lines.push("");
  }

  // Duplication.
  if (h.duplicates.exact.length || h.duplicates.near.length) {
    lines.push("## Duplicates");
    lines.push("");
    if (h.duplicates.exact.length) {
      lines.push("| Card | Notes | Occurrences |");
      lines.push("|---|---|---|");
      for (const g of h.duplicates.exact.slice(0, MAX_ROWS)) {
        lines.push(`| ${g.text} | ${g.files} | ${g.occurrences} |`);
      }
      lines.push("");
    }
    if (h.duplicates.near.length) {
      lines.push("| Near-duplicate forms | Notes | Occurrences |");
      lines.push("|---|---|---|");
      for (const g of h.duplicates.near.slice(0, MAX_ROWS)) {
        lines.push(`| ${g.samples.join(" / ")} | ${g.files} | ${g.occurrences} |`);
      }
      lines.push("");
    }
  }

  // Never-reviewed / stale.
  if (h.unreviewedNotes.length) {
    lines.push("## Never reviewed");
    lines.push("");
    lines.push("Notes with cards but no scheduling data yet.");
    lines.push("");
    lines.push("| Note | Cards |");
    lines.push("|---|---|");
    for (const n of h.unreviewedNotes.slice(0, MAX_ROWS)) {
      lines.push(`| [[${n.path.replace(/\.md$/, "")}]] | ${n.cards} |`);
    }
    lines.push("");
  }

  // Collection-wide recurring vocabulary.
  if (h.vocabulary.length) {
    lines.push("## Recurring vocabulary");
    lines.push("");
    lines.push("| Word | Cards |");
    lines.push("|---|---|");
    for (const v of h.vocabulary.slice(0, 40)) {
      lines.push(`| ${v.word} | ${v.count} |`);
    }
    lines.push("");
  }

  // Per note.
  if (h.srs.notes.length) {
    lines.push("## Per note");
    lines.push("");
    lines.push("| Note | Cards | Due | Overdue | Leeches |");
    lines.push("|---|---|---|---|---|");
    for (const n of h.srs.notes.slice(0, MAX_ROWS)) {
      lines.push(
        `| [[${n.path.replace(/\.md$/, "")}]] | ${n.cards} | ${n.due} | ${n.overdue} | ${n.leeches} |`
      );
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("Generated by Kaakatu");
  return lines.join("\n");
}

export async function saveVaultHealth(
  vault: Vault,
  folder: string,
  health: VaultHealth
): Promise<string> {
  const dir = folder ? `${folder}/Analysis` : "Analysis";
  if (!vault.getAbstractFileByPath(dir)) {
    await vault.createFolder(dir);
  }

  const path = `${dir}/Language Garden Health - ${health.dateKey}.md`;
  const content = buildVaultHealthNote(health);

  const existing = vault.getAbstractFileByPath(path);
  if (existing instanceof TFile) {
    await vault.modify(existing, content);
  } else {
    await vault.create(path, content);
  }
  return path;
}
