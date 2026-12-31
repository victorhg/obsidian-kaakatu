import { pinyin as toPinyin } from "pinyin-pro";

/** Space-separated tone-marked pinyin for a Chinese phrase ("" if no Hanzi). */
export function pinyin(text: string): string {
  if (!/[\u4e00-\u9fff]/.test(text)) return "";
  try {
    return String(toPinyin(text, { toneType: "symbol" }));
  } catch {
    return "";
  }
}
