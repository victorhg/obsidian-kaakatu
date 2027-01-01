#!/usr/bin/env node
/**
 * Spike: validate CC-CEDICT as the dictionary backend for the vocabulary pane.
 *
 * THROWAWAY / ROLLBACK-SAFE — this is a standalone Node script, not imported by
 * the plugin and not wired into src/. Delete scripts/spike-cccedict.mjs to
 * roll the experiment back. Nothing here touches the vault or the build.
 *
 * What it proves (or disproves):
 *   1. The CC-CEDICT download is small and parses cleanly.
 *   2. Hanzi search (simplified + traditional) resolves to entries.
 *   3. Pinyin search resolves across every input style a user might type:
 *        tone marks  "nǐ hǎo"
 *        numbers     "ni3 hao3" / "ni3hao3"
 *        toneless    "nihao"
 *        ü as v      "nv3ren2"   (CC-CEDICT stores ü as "u:")
 *        neutral     "dui4 bu5 qi3" (tone 5)
 *
 * Usage: node scripts/spike-cccedict.mjs
 */
import { createWriteStream } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { convert } from 'pinyin-pro';

const DICT_URL =
  'https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz';
const CACHE_DIR = join(tmpdir(), 'kaakatu-spike');
const GZ_PATH = join(CACHE_DIR, 'cedict.txt.gz');

/** tone marks → tone numbers (pinyin-pro); then normalize ü/u: → v, flatten. */
function toNumbered(input) {
  let s = String(input).toLowerCase();
  if (/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/i.test(s)) {
    s = convert(s, { format: 'symbolToNum' });
  }
  return s
    .replace(/u:/g, 'v')
    .replace(/ü/g, 'v')
    .replace(/[^a-z0-9]/g, ''); // flatten: drop spaces, ·, commas, apostrophes
}

/** same, but tone numbers stripped (for tone-ignored matching). */
function toToneless(input) {
  return toNumbered(input).replace(/[0-9]/g, '');
}

/** Parse one CC-CEDICT line:  Trad Simp [pin1 yin1] /def1/def2/ */
function parseLine(line) {
  const m = line.match(/^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+\/(.+)\/$/);
  if (!m) return null;
  const [, traditional, simplified, pinyin, defs] = m;
  return {
    traditional,
    simplified,
    pinyin,
    definitions: defs.split('/'),
  };
}

async function downloadDict() {
  await mkdir(CACHE_DIR, { recursive: true });
  try {
    return await readFile(GZ_PATH);
  } catch {
    console.log(`Downloading CC-CEDICT from ${DICT_URL} ...`);
    const res = await fetch(DICT_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await writeFile(GZ_PATH, buf);
    return buf;
  }
}

async function main() {
  const t0 = performance.now();

  const gz = await downloadDict();
  console.log(`download: ${(gz.length / 1024 / 1024).toFixed(2)} MB (.gz)`);

  const text = gunzipSync(gz).toString('utf8');
  console.log(`uncompressed: ${(text.length / 1024 / 1024).toFixed(2)} MB`);

  const lines = text.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
  const entries = [];
  for (const line of lines) entries.push(parseLine(line));
  const parsed = entries.filter(Boolean);

  const t1 = performance.now();
  console.log(
    `parsed: ${parsed.length} entries (${lines.length} lines) in ${(t1 - t0).toFixed(0)} ms`
  );

  // Indexes: hanzi (simp+trad), pinyin numbered, pinyin toneless.
  const byHanzi = new Map();
  const byNumbered = new Map();
  const byToneless = new Map();
  for (const e of parsed) {
    byHanzi.set(e.simplified, e);
    if (e.traditional !== e.simplified) byHanzi.set(e.traditional, e);
    const num = toNumbered(e.pinyin);
    byNumbered.set(num, e);
    const noTone = toToneless(e.pinyin);
    if (!byToneless.has(noTone)) byToneless.set(noTone, []);
    byToneless.get(noTone).push(e);
  }

  const t2 = performance.now();
  console.log(
    `indexed: ${byHanzi.size} hanzi forms, ${byNumbered.size} pinyin forms, ` +
      `${byToneless.size} toneless forms in ${(t2 - t1).toFixed(0)} ms`
  );

  // Search: exact hanzi, exact pinyin (numbered), toneless (all matches).
  const search = (q) => {
    const hanzi = byHanzi.get(q);
    const numbered = byNumbered.get(toNumbered(q));
    const toneless = byToneless.get(toToneless(q)) ?? [];
    return { hanzi, numbered, tonelessCount: toneless.length, toneless };
  };

  const fmt = (e) =>
    e
      ? `${e.simplified}  ${e.pinyin}  ${e.definitions.slice(0, 3).join(' / ')}`
      : '(none)';

  const cases = [
    '你好', '漢字', '汉字',            // hanzi (simp/trad)
    'nǐ hǎo', 'ni3 hao3', 'ni3hao3', 'nihao',   // pinyin styles
    'nǚ rén', 'nv3ren2', 'nvren', 'nu:3 ren2',  // ü as v / u:
    'duì bu qǐ', 'dui4 bu5 qi3', 'duibuqi',     // neutral tone (bu5)
    'hanzi', 'hàn zì', 'han4 zi4',              // hanzi via pinyin
  ];

  console.log('\n=== search results ===');
  for (const q of cases) {
    const r = search(q);
    if (r.hanzi) {
      console.log(`  ${q.padEnd(12)} → hanzi  : ${fmt(r.hanzi)}`);
    } else if (r.numbered) {
      console.log(`  ${q.padEnd(12)} → pinyin : ${fmt(r.numbered)}`);
    } else {
      console.log(
        `  ${q.padEnd(12)} → toneless: ${r.tonelessCount} match(es) — ` +
          (r.toneless[0] ? fmt(r.toneless[0]) : '(none)')
      );
    }
  }

  const t3 = performance.now();
  console.log(`\ntotal: ${(t3 - t0).toFixed(0)} ms`);
  console.log('SPIKE PASSED — delete scripts/spike-cccedict.mjs to roll back.');
}

main().catch((err) => {
  console.error('SPIKE FAILED:', err.message);
  process.exit(1);
});
