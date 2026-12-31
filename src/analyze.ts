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
}

/** Extract card fronts (text before "::", or cloze lines with "=="). */
export function parseFronts(content: string): string[] {
  const fronts: string[] = [];
  for (const raw of content.split("\n")) {
    const s = raw.trim();
    if (!s) continue;
    if (/^\[\[[^\]]*\]\]$/.test(s)) continue; // date header
    if (/^[═]+$/.test(s)) continue; // section divider

    let front = "";
    if (s.includes("::")) front = s.split("::", 1)[0];
    else if (s.includes("==")) front = s;
    else continue;

    front = front.replace(/==[^=]*==/g, "").replace(/^[\s\d.*#•·-]+/, "");
    if (/[\u4e00-\u9fff]/.test(front)) fronts.push(front.trim());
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
function recurringVocabulary(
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
  lines.push(`**${summary.join(" · ")}**`);
  lines.push("");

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
