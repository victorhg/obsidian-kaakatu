import { App, MetadataCache, TFile, Vault } from "obsidian";

/** Common Chinese function characters — n-grams containing any are filtered out. */
const FUNCTION_CHARS = new Set(
  (
    "的了是我你他她它在会就都不有个和跟把被让对从到也还又这那没得地着过而但" +
    "一两三四十百千万岁时现已需要应该觉感自己什么怎么这样那样非常特别比较很多" +
    "一些一点一下一起每天每年每周今天明天昨天以前以后东西事情方面问题情况时候" +
    "就是还是还有而且或者只是因为所以但是如果虽然然后已经可以开始继续"
  ).split("")
);

export interface CardAnalysis {
  totalCards: number;
  duplicates: { text: string; count: number }[];
  vocabulary: { word: string; count: number }[];
  deadMarkers: { line: number; text: string }[];
  /** AI-generated one-paragraph summary (optional). */
  summary?: string;
  /** AI-generated difficulty label (optional). */
  difficulty?: string;
  /** Collection-wide duplicate scan (optional, attached by the caller). */
  collection?: CollectionDupReport;
}

/** A group of cards that repeat across the collection. */
export interface CollectionDupGroup {
  /** Canonical text, or the distinct raw forms joined for near-duplicates. */
  text: string;
  /** Up to 3 distinct raw forms (for near-duplicates). */
  samples: string[];
  /** Total number of card occurrences. */
  occurrences: number;
  /** Number of distinct notes the card appears in. */
  files: number;
  /** Up to 5 note paths containing the card. */
  fileList: string[];
  /** Note path + line for each occurrence (up to 5), for jump-to-card links. */
  locations: { path: string; line: number }[];
}

export interface CollectionDupReport {
  totalNotes: number;
  totalCards: number;
  /** Exact matches appearing in more than one note. */
  exact: CollectionDupGroup[];
  /** Normalized (case/diacritic/punctuation-folded) matches across notes. */
  near: CollectionDupGroup[];
}

/** Fold a front to a comparison key: lowercase, strip diacritics + punctuation. */
function normalizeKey(front: string): string {
  return front
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** Strip cloze markers but keep the inner word, drop `^[...]` hints, and
 * leading list markers. Handles `==word==`, `==1::word==`, `=={1::word}==`. */
function cleanFront(s: string): string {
  return s
    .replace(/==([^=]*)==/g, (_m, inner: string) => {
      let word = inner;
      word = word.replace(/^\{|\}$/g, ""); // {1::word} → 1::word
      word = word.replace(/^\d+::/, ""); // 1::word → word
      return word;
    })
    .replace(/\^\[[^\]]*\]/g, "")
    .replace(/^[\s\d.*#•·-]+/, "")
    .trim();
}

/**
 * If `s` is a single-line card (`::` / `:::` separator outside any `==…==`
 * cloze marker), return the front; otherwise null. A `::` inside a cloze
 * marker (numbered cloze like `==1::answer==`) must not be treated as the
 * card separator.
 */
export function splitSingleLineFront(s: string): string | null {
  let inCloze = false;
  for (let i = 0; i < s.length - 1; i++) {
    if (s[i] === "=" && s[i + 1] === "=") {
      inCloze = !inCloze;
      i++; // skip the second =
      continue;
    }
    if (!inCloze && s[i] === ":" && s[i + 1] === ":") {
      return s.slice(0, i);
    }
  }
  return null;
}

/** Extract card fronts (single-line `::`/`:::`, cloze `==`, and multi-line
 * cards where the front is the line above a bare `?`/`??` separator). */
export interface FrontLine {
  front: string;
  /** 0-based line of the card front, for "jump to card" navigation. */
  line: number;
}

/** Parse card fronts together with their 0-based line index. */
export function parseFrontLines(content: string): FrontLine[] {
  const fronts: FrontLine[] = [];
  const lines = content.split("\n");
  let prev = "";
  let prevIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].replace(/<!--SR:!.*?-->/g, "").trim();
    if (!s) continue;
    if (/^\[\[[^\]]*\]\]$/.test(s)) {
      prev = "";
      prevIndex = -1;
      continue; // date header
    }
    if (/^[═]+$/.test(s)) {
      prev = "";
      prevIndex = -1;
      continue; // section divider
    }

    // Multi-line card: the front sits directly above a bare ? / ?? separator.
    if (s === "?" || s === "??") {
      if (prev && !/^!\[\[/.test(prev)) {
        const front = cleanFront(prev);
        if (front) fronts.push({ front, line: prevIndex });
      }
      prev = "";
      prevIndex = -1;
      continue;
    }

    let front = "";
    const single = splitSingleLineFront(s);
    if (single !== null) front = single;
    else if (s.includes("==")) front = s;

    front = cleanFront(front);
    if (front) fronts.push({ front, line: i });
    prev = s;
    prevIndex = i;
  }
  return fronts;
}

/** Extract card fronts (single-line `::`/`:::`, cloze `==`, and multi-line
 * cards where the front is the line above a bare `?`/`??` separator). */
export function parseFronts(content: string): string[] {
  return parseFrontLines(content).map((f) => f.front);
}

function findDeadMarkers(content: string): { line: number; text: string }[] {
  const markers: { line: number; text: string }[] = [];
  content.split("\n").forEach((raw, i) => {
    const s = raw.trim();
    if (/remove/i.test(s) && !/[\u4e00-\u9fff]/.test(s)) {
      markers.push({ line: i + 1, text: s });
    }
  });
  return markers;
}

/**
 * Recurring vocabulary via an n-gram frequency heuristic (no external
 * segmenter). Counts how many cards contain each 2–4 char Chinese run,
 * filtering function characters and collapsing overlapping substrings.
 */
export function recurringVocabulary(
  fronts: string[]
): { word: string; count: number }[] {
  const counts = new Map<string, number>();

  for (const front of fronts) {
    const chinese = front.replace(/[^\u4e00-\u9fff]/g, "");
    if (!chinese) continue;

    const seen = new Set<string>();
    for (const n of [2, 3, 4]) {
      for (let i = 0; i + n <= chinese.length; i++) {
        const gram = chinese.slice(i, i + n);
        let hasFn = false;
        for (const c of gram) {
          if (FUNCTION_CHARS.has(c)) {
            hasFn = true;
            break;
          }
        }
        if (!hasFn) seen.add(gram);
      }
    }
    for (const g of seen) counts.set(g, (counts.get(g) ?? 0) + 1);
  }

  const entries = [...counts.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);

  const result: { word: string; count: number }[] = [];
  for (const [word, count] of entries) {
    if (result.some((r) => r.word.includes(word) || word.includes(r.word))) {
      continue;
    }
    result.push({ word, count });
    if (result.length >= 30) break;
  }

  return result;
}

export function analyzeContent(content: string): CardAnalysis {
  const fronts = parseFronts(content);

  const frontCount = new Map<string, number>();
  for (const f of fronts) frontCount.set(f, (frontCount.get(f) ?? 0) + 1);
  const duplicates = [...frontCount.entries()]
    .filter(([, c]) => c > 1)
    .map(([text, count]) => ({ text, count }))
    .sort((a, b) => b.count - a.count);

  return {
    totalCards: fronts.length,
    duplicates,
    vocabulary: recurringVocabulary(fronts),
    deadMarkers: findDeadMarkers(content),
  };
}

/** Kaakatu-generated report files that must not be re-scanned as cards. */
export function isKaakatuReport(path: string): boolean {
  const name = path.split("/").pop() ?? path;
  return (
    /^Language Garden Health - \d{4}-\d{2}-\d{2}\.md$/.test(name) ||
    /^Lang Review - .+\.md$/.test(name) ||
    name === "SRS Report.md" ||
    name === "Vault Health.md"
  );
}

/** Does this note carry the deck tag (e.g. #flashcards)? Uses the metadata
 * cache (no file read) so filtering a large vault stays cheap. */
export function noteHasDeckTag(
  file: TFile,
  metadataCache: MetadataCache,
  deckTag: string
): boolean {
  const target = deckTag.replace(/^#+/, "").toLowerCase();
  if (!target) return true; // no deck tag configured → scan everything
  const tags = metadataCache.getFileCache(file)?.frontmatter?.tags;
  if (!tags) return false;
  const list = Array.isArray(tags) ? tags : [tags];
  return list.some(
    (t) => String(t).replace(/^#+/, "").toLowerCase() === target
  );
}

/** Markdown notes that could contain flashcards: deck-tagged, not Kaakatu reports. */
export function flashcardFiles(app: App, deckTag: string): TFile[] {
  return app.vault
    .getMarkdownFiles()
    .filter((f) => !isKaakatuReport(f.path))
    .filter((f) => noteHasDeckTag(f, app.metadataCache, deckTag));
}

/**
 * Accumulates duplicate-card statistics across files. One instance per scan;
 * call `add()` per file, then `report()` once at the end. Reused by both the
 * standalone duplicate scan and the single-pass Vault health scan.
 */
export class DuplicateAccumulator {
  private exact = new Map<
    string,
    { occurrences: number; files: Set<string>; locations: { path: string; line: number }[] }
  >();
  private near = new Map<
    string,
    {
      occurrences: number;
      files: Set<string>;
      samples: Set<string>;
      locations: { path: string; line: number }[];
    }
  >();
  totalCards = 0;

  add(fronts: FrontLine[], path: string): void {
    this.totalCards += fronts.length;
    const seenExact = new Set<string>();
    for (const { front, line } of fronts) {
      if (!seenExact.has(front)) {
        seenExact.add(front);
        const e = this.exact.get(front) ?? {
          occurrences: 0,
          files: new Set<string>(),
          locations: [],
        };
        e.occurrences++;
        e.files.add(path);
        if (e.locations.length < 5) e.locations.push({ path, line });
        this.exact.set(front, e);
      }

      const key = normalizeKey(front);
      if (!key) continue;
      const n = this.near.get(key) ?? {
        occurrences: 0,
        files: new Set<string>(),
        samples: new Set<string>(),
        locations: [],
      };
      n.occurrences++;
      n.files.add(path);
      if (n.samples.size < 3) n.samples.add(front);
      if (n.locations.length < 5) n.locations.push({ path, line });
      this.near.set(key, n);
    }
  }

  report(totalNotes: number): CollectionDupReport {
    const toGroups = (
      map: Map<
        string,
        {
          occurrences: number;
          files: Set<string>;
          samples?: Set<string>;
          locations: { path: string; line: number }[];
        }
      >,
      wantNear: boolean
    ): CollectionDupGroup[] => {
      const groups: CollectionDupGroup[] = [];
      for (const [text, v] of map) {
        if (v.files.size <= 1) continue; // only cross-note repetition matters here
        const samples = v.samples ? [...v.samples] : [text];
        groups.push({
          text: wantNear ? samples.join(" / ") : text,
          samples,
          occurrences: v.occurrences,
          files: v.files.size,
          fileList: [...v.files].slice(0, 5),
          locations: v.locations,
        });
      }
      return groups
        .sort((a, b) => b.files - a.files || b.occurrences - a.occurrences)
        .slice(0, 60);
    };

    return {
      totalNotes,
      totalCards: this.totalCards,
      exact: toGroups(this.exact, false),
      near: toGroups(this.near, true),
    };
  }
}

/**
 * Scan flashcard notes and group cards that repeat across notes. Exact groups
 * match on the raw front text; near groups match after case/diacritic/
 * punctuation folding.
 */
export async function findCollectionDuplicates(
  app: App,
  deckTag: string
): Promise<CollectionDupReport> {
  const files = flashcardFiles(app, deckTag);
  const acc = new DuplicateAccumulator();
  for (const file of files) {
    const content = await app.vault.cachedRead(file);
    acc.add(parseFrontLines(content), file.path);
  }
  return acc.report(files.length);
}

export function buildAnalysisNote(
  sourceName: string,
  a: CardAnalysis
): string {
  const lines: string[] = [];
  lines.push(`# Lang Review — ${sourceName}`);
  lines.push("");
  lines.push(`Source: [[${sourceName}]]`);
  lines.push("");

  const summary = [
    `${a.totalCards} cards`,
    `${a.duplicates.length} duplicates`,
    `${a.deadMarkers.length} dead markers`,
  ];
  if (a.collection) {
    summary.push(
      `${a.collection.exact.length} repeated across notes`,
      `${a.collection.near.length} near-duplicates`
    );
  }
  lines.push(`**${summary.join(" · ")}**`);
  lines.push("");

  if (a.collection) {
    lines.push("## Repeated across notes");
    lines.push("");
    lines.push(
      `Scanned ${a.collection.totalNotes} notes · ${a.collection.totalCards} cards.`
    );
    lines.push("");
    if (a.collection.exact.length) {
      lines.push("| Card | Notes | Occurrences |");
      lines.push("|---|---|---|");
      for (const g of a.collection.exact) {
        lines.push(`| ${g.text} | ${g.files} | ${g.occurrences} |`);
      }
      lines.push("");
    } else {
      lines.push("_No exact duplicates across notes._");
      lines.push("");
    }

    if (a.collection.near.length) {
      lines.push("## Near-duplicates");
      lines.push("");
      lines.push("| Forms | Notes | Occurrences |");
      lines.push("|---|---|---|");
      for (const g of a.collection.near) {
        lines.push(`| ${g.samples.join(" / ")} | ${g.files} | ${g.occurrences} |`);
      }
      lines.push("");
    }
  }

  if (a.difficulty) {
    lines.push("## Difficulty");
    lines.push("");
    lines.push(a.difficulty);
    lines.push("");
  }

  if (a.summary) {
    lines.push("## Summary");
    lines.push("");
    lines.push(a.summary);
    lines.push("");
  }

  if (a.duplicates.length) {
    lines.push("## Duplicates");
    lines.push("");
    for (const d of a.duplicates) {
      lines.push(`- ${d.text} (${d.count}×)`);
    }
    lines.push("");
  }

  if (a.vocabulary.length) {
    lines.push("## Recurring vocabulary");
    lines.push("");
    lines.push("| Word | Cards |");
    lines.push("|---|---|");
    for (const v of a.vocabulary) {
      lines.push(`| ${v.word} | ${v.count} |`);
    }
    lines.push("");
  }

  if (a.deadMarkers.length) {
    lines.push("## Dead markers");
    lines.push("");
    for (const m of a.deadMarkers) {
      lines.push(`- L${m.line}: \`${m.text}\``);
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("Generated by Kaakatu");
  return lines.join("\n");
}

export async function saveAnalysis(
  vault: Vault,
  folder: string,
  sourceName: string,
  a: CardAnalysis
): Promise<string> {
  const dir = folder ? `${folder}/Analysis` : "Analysis";
  if (!vault.getAbstractFileByPath(dir)) {
    await vault.createFolder(dir);
  }

  const path = `${dir}/Lang Review - ${sourceName}.md`;
  const content = buildAnalysisNote(sourceName, a);

  const existing = vault.getAbstractFileByPath(path);
  if (existing instanceof TFile) {
    await vault.modify(existing, content);
  } else {
    await vault.create(path, content);
  }
  return path;
}
