import { requestUrl } from "obsidian";
import { pinyin as toPinyin } from "pinyin-pro";

/** Tone-marked pinyin for Chinese (offline). */
function chinesePinyin(text: string): string {
  try {
    return String(toPinyin(text, { toneType: "symbol" }));
  } catch {
    return "";
  }
}

/** Romanization / transliteration via Google Translate's dt=rm (free). */
async function googleRomanization(text: string): Promise<string> {
  try {
    const url =
      "https://translate.googleapis.com/translate_a/single?client=gtx" +
      `&sl=auto&tl=en&dt=rm&dt=t&q=${encodeURIComponent(text)}`;
    const res = await requestUrl({ url });
    const data = res.json as any;
    const roman = data?.[0]?.[1]?.[3];
    return typeof roman === "string" ? roman.trim() : "";
  } catch {
    return "";
  }
}

/**
 * Romanized pronunciation for the text ("" for Latin-script languages).
 * Language-agnostic: Chinese → offline pinyin; Japanese (kana) / Korean /
 * Cyrillic / Devanagari → Google dt=rm romanization.
 */
export async function pronunciation(text: string): Promise<string> {
  if (/[\u3040-\u30ff]/.test(text)) return googleRomanization(text); // Japanese
  if (/[\uac00-\ud7af]/.test(text)) return googleRomanization(text); // Korean
  if (/[\u4e00-\u9fff]/.test(text)) return chinesePinyin(text); // Chinese
  if (/[\u0400-\u04ff]/.test(text)) return googleRomanization(text); // Cyrillic
  if (/[\u0900-\u097f]/.test(text)) return googleRomanization(text); // Devanagari
  return "";
}
