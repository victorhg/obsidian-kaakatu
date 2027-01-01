import { TFile, Vault } from "obsidian";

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

/** Strip cloze markers (`==x==`), hints (`^[...]`), and leading list markers. */
function cleanFront(s: string): string {
  return s
    .replace(/==[^=]*==/g, "")
    .replace(/\^\[[^\]]*\]/g, "")
    .replace(/^[\s\d.*#•·-]+/, "")
    .trim();
}

/** Extract card fronts (single-line `::`/`:::`, cloze `==`, and multi-line
 * cards where the front is the line above a bare `?`/`??` separator). */
export function parseFronts(content: string): string[] {
  const fronts: string[] = [];
  const lines = content.split("\n");
  let prev = "";
  for (let i = 0; i < lines.length; i++) {
    const s = lines[i].replace(/<!--SR:!.*?-->/g, "").trim();
    if (!s) continue;
    if (/^\[\[[^\]]*\]\]$/.test(s)) {
      prev = "";
      continue; // date header
    }
    if (/^[═]+$/.test(s)) {
      prev = "";
      continue; // section divider
    }

    // Multi-line card: the front sits directly above a bare ? / ?? separator.
    if (s === "?" || s === "??") {
      if (prev && !/^!\[\[/.test(prev)) {
        const front = cleanFront(prev);
        if (front) fronts.push(front);
      }
      prev = "";
      continue;
    }

    let front = "";
    if (s.includes("::")) front = s.split("::", 1)[0];
    else if (s.includes("==")) front = s;

    front = cleanFront(front);
    if (front) fronts.push(front);
    prev = s;
  }
  return fronts;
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
  // All reports live under an `Analysis` folder — exclude the whole folder.
  if (path.split("/").includes("Analysis")) return true;
  const name = path.split("/").pop() ?? path;
  return (
    /^Language Garden Health - \d{4}-\d{2}-\d{2}\.md$/.test(name) ||
    /^Lang Review - .+\.md$/.test(name) ||
    name === "SRS Report.md" ||
    name === "Vault Health.md"
  );
}

/**
 * Scan every Markdown note in the vault and group cards that repeat across
 * notes. Exact groups match on the raw front text; near groups match after
 * case/diacritic/punctuation folding. This is the collection-hygiene signal:
 * a phrase re-harvested from multiple videos is almost always a candidate
 * for merging or suspension.
 */
export async function findCollectionDuplicates(
  vault: Vault
): Promise<CollectionDupReport> {
  const files = vault.getMarkdownFiles().filter((f) => !isKaakatuReport(f.path));

  const exact = new Map<string, { occurrences: number; files: Set<string> }>();
  const near = new Map<
    string,
    { occurrences: number; files: Set<string>; samples: Set<string> }
  >();

  let totalCards = 0;

  for (const file of files) {
    const content = await vault.cachedRead(file);
    const fronts = parseFronts(content);
    totalCards += fronts.length;

    const seenExact = new Set<string>();
    for (const f of fronts) {
      if (!seenExact.has(f)) {
        seenExact.add(f);
        const e = exact.get(f) ?? { occurrences: 0, files: new Set() };
        e.occurrences++;
        e.files.add(file.path);
        exact.set(f, e);
      }

      const key = normalizeKey(f);
      if (!key) continue;
      const n = near.get(key) ?? {
        occurrences: 0,
        files: new Set(),
        samples: new Set(),
      };
      n.occurrences++;
      n.files.add(file.path);
      if (n.samples.size < 3) n.samples.add(f);
      near.set(key, n);
    }
  }

  const toGroups = (
    map: Map<string, { occurrences: number; files: Set<string>; samples?: Set<string> }>,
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
      });
    }
    return groups
      .sort((a, b) => b.files - a.files || b.occurrences - a.occurrences)
      .slice(0, 60);
  };

  return {
    totalNotes: files.length,
    totalCards,
    exact: toGroups(exact, false),
    near: toGroups(near, true),
  };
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
