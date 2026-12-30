import { requestUrl } from "obsidian";

/**
 * Translate text into the target language using Google's free, unauthenticated
 * translate endpoint (same approach as Kaakatu's web app). Returns the
 * translated text, or the original text if translation fails.
 */
export async function translate(
  text: string,
  targetLang: string
): Promise<string> {
  const url =
    "https://translate.googleapis.com/translate_a/single?client=gtx" +
    `&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;

  try {
    const res = await requestUrl({ url });
    const data = res.json as any;
    // Response shape: [[["translated", "original", ...], ...], ...]
    const segments = data?.[0];
    if (Array.isArray(segments)) {
      const translated = segments
        .map((s: any) => (s && s[0] ? s[0] : ""))
        .join("");
      if (translated) return translated;
    }
  } catch {
    // fall through to return the original text
  }

  return text;
}
