import { requestUrl } from "obsidian";

export interface TranscriptSegment {
  text: string;
  /** Seconds from video start. */
  offset: number;
  /** Seconds the line is on screen. */
  duration: number;
}

interface CaptionTrack {
  baseUrl: string;
  languageCode: string;
  kind?: string; // "asr" = auto-generated, "standard"/absent = manual
  name?: string;
  vssId?: string;
}

export interface LanguageTrack {
  code: string;
  name: string;
}

export interface TranscriptResult {
  segments: TranscriptSegment[];
  languageCode: string;
  languageName: string;
  availableTracks: LanguageTrack[];
}

const LANGUAGE_NAMES: Record<string, string> = {
  zh: "Chinese",
  "zh-Hans": "Chinese",
  "zh-Hant": "Chinese",
  "zh-CN": "Chinese",
  "zh-TW": "Chinese",
  ja: "Japanese",
  ko: "Korean",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
  pt: "Portuguese",
  en: "English",
  hi: "Hindi",
  sw: "Swahili",
  nl: "Dutch",
  ru: "Russian",
  ar: "Arabic",
};

/** Map a YouTube caption language code to a friendly name. */
export function languageName(code: string): string {
  if (!code) return "Unknown";
  const base = code.split("-")[0];
  return LANGUAGE_NAMES[code] ?? LANGUAGE_NAMES[base] ?? code;
}

const INNERTUBE_PLAYER =
  "https://www.youtube.com/youtubei/v1/player?prettyPrint=false";

const ANDROID_UA =
  "com.google.android.youtube/20.10.38 (Linux; U; Android 14)";

/** Script preference for Chinese tracks — Simplified first. */
const ZH_PREFERENCE: Record<string, number> = {
  "zh-hans": 0,
  "zh-cn": 1,
  "zh-hant": 2,
  "zh-tw": 3,
  "zh-hk": 4,
};

function isChinese(code: string): boolean {
  return (code || "").toLowerCase().startsWith("zh");
}

function containsHanzi(segments: TranscriptSegment[]): boolean {
  return segments.some((s) => /[\u4e00-\u9fff]/.test(s.text));
}

/** Detect pinyin/romanized tracks by name or Latin script tag. */
function isPinyinTrack(track: CaptionTrack): boolean {
  const name = (track.name ?? "").toLowerCase();
  const vssId = (track.vssId ?? "").toLowerCase();
  return (
    /pinyin|romaji|romaniz|translit|latin/.test(name) || vssId.includes("-latn")
  );
}

function isSameLanguage(code: string, base: string): boolean {
  return (code || "").toLowerCase().startsWith((base || "").toLowerCase());
}

/**
 * Infer the video's native (audio) language. The auto-generated (asr) track is
 * always the audio's language; otherwise infer from the title's script —
 * language learners consume native content, so the native language is the
 * default transcript.
 */
function detectNativeLanguage(
  tracks: CaptionTrack[],
  title: string
): string | null {
  const asr = tracks.find((t) => t.kind === "asr");
  if (asr?.languageCode) return asr.languageCode;

  if (/[\u4e00-\u9fff]/.test(title)) return "zh";
  if (/[\u3040-\u30ff]/.test(title)) return "ja";
  if (/[\uac00-\ud7af]/.test(title)) return "ko";
  if (/[\u0400-\u04ff]/.test(title)) return "ru";
  if (/[\u0600-\u06ff]/.test(title)) return "ar";
  if (/[\u0590-\u05ff]/.test(title)) return "he";
  if (/[\u0370-\u03ff]/.test(title)) return "el";
  if (/[\u0e00-\u0e7f]/.test(title)) return "th";
  if (/[\u0900-\u097f]/.test(title)) return "hi";
  return null;
}

/**
 * Order tracks: native language first, then manual over auto-generated,
 * pinyin last, and Simplified Chinese preferred within Chinese.
 */
function orderTracks(
  tracks: CaptionTrack[],
  nativeLang: string | null
): CaptionTrack[] {
  return [...tracks].sort((a, b) => {
    const aNative =
      nativeLang && isSameLanguage(a.languageCode ?? "", nativeLang) ? 0 : 1;
    const bNative =
      nativeLang && isSameLanguage(b.languageCode ?? "", nativeLang) ? 0 : 1;
    if (aNative !== bNative) return aNative - bNative;

    const aAsr = a.kind === "asr" ? 1 : 0;
    const bAsr = b.kind === "asr" ? 1 : 0;
    if (aAsr !== bAsr) return aAsr - bAsr;

    const aPin = isPinyinTrack(a) ? 1 : 0;
    const bPin = isPinyinTrack(b) ? 1 : 0;
    if (aPin !== bPin) return aPin - bPin;

    const aCode = (a.languageCode ?? "").toLowerCase();
    const bCode = (b.languageCode ?? "").toLowerCase();
    if (aCode.startsWith("zh") && bCode.startsWith("zh")) {
      return (ZH_PREFERENCE[aCode] ?? 99) - (ZH_PREFERENCE[bCode] ?? 99);
    }

    return 0;
  });
}

/**
 * Fetch a video's captions and normalize them into ordered transcript
 * segments. Primary source is YouTube's InnerTube endpoint (free, no API key)
 * using the Android client fingerprint, which caption endpoints accept.
 *
 * Mirrors the fetch strategy from Ka'aKatu Lang-Garden (lib/transcript/fetch.ts),
 * adapted for Obsidian's requestUrl() which bypasses CORS.
 */
export async function fetchTranscript(
  videoId: string,
  preferredLang?: string
): Promise<TranscriptResult> {
  const { tracks, title } = await fetchCaptionData(videoId);
  if (!tracks.length) {
    throw new Error("This video has no captions available.");
  }

  const nativeLang = detectNativeLanguage(tracks, title);
  const ordered = orderTracks(tracks, nativeLang);
  const availableTracks: LanguageTrack[] = ordered.map((t) => ({
    code: t.languageCode ?? "",
    name: t.name || languageName(t.languageCode ?? ""),
  }));

  // Explicit language selection takes priority over auto-detection.
  if (preferredLang) {
    const match = ordered.find(
      (t) =>
        (t.languageCode ?? "").toLowerCase() === preferredLang.toLowerCase()
    );
    if (match) {
      const segments = await fetchTimedText(match.baseUrl);
      return {
        segments,
        languageCode: match.languageCode ?? "",
        languageName: languageName(match.languageCode ?? ""),
        availableTracks,
      };
    }
  }

  // Try tracks in preference order (native language first); reject "Chinese"
  // tracks that are actually pinyin/romanized (no Hanzi) and fall through.
  let fallback: { track: CaptionTrack; segments: TranscriptSegment[] } | null =
    null;

  for (const track of ordered) {
    const segments = await fetchTimedText(track.baseUrl);
    if (!segments.length) continue;

    if (!fallback) fallback = { track, segments };

    const code = track.languageCode ?? "";
    if (isChinese(code) && !containsHanzi(segments)) {
      continue; // pinyin / romanized — keep looking
    }

    return {
      segments,
      languageCode: code,
      languageName: languageName(code),
      availableTracks,
    };
  }

  if (fallback) {
    const code = fallback.track.languageCode ?? "";
    return {
      segments: fallback.segments,
      languageCode: code,
      languageName: languageName(code),
      availableTracks,
    };
  }

  throw new Error("This video has no captions available.");
}

interface CaptionData {
  tracks: CaptionTrack[];
  title: string;
}

async function fetchCaptionData(videoId: string): Promise<CaptionData> {
  const res = await requestUrl({
    url: INNERTUBE_PLAYER,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": ANDROID_UA,
    },
    body: JSON.stringify({
      context: {
        client: { clientName: "ANDROID", clientVersion: "20.10.38" },
      },
      videoId,
    }),
  });

  const data = res.json as any;
  const raw =
    data?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
  const tracks = raw.map((t: any) => ({
    baseUrl: t.baseUrl,
    languageCode: t.languageCode ?? "",
    kind: t.kind,
    name: t.name?.runs?.[0]?.text ?? t.name?.simpleText ?? "",
    vssId: t.vssId ?? "",
  }));
  const title = data?.videoDetails?.title ?? "";
  return { tracks, title };
}

/**
 * Fetch the timed-text track and parse it regardless of whether YouTube
 * answers with JSON (fmt=json3) or XML (default). We sniff the first char
 * instead of trusting the fmt param, because YouTube may ignore it.
 */
async function fetchTimedText(baseUrl: string): Promise<TranscriptSegment[]> {
  const url = withFmt(baseUrl, "json3");
  const res = await requestUrl({
    url,
    headers: { "User-Agent": ANDROID_UA },
  });

  const text = res.text ?? "";
  const trimmed = text.trimStart();

  if (trimmed.startsWith("{")) {
    return parseJsonTimedText(text);
  }
  if (trimmed.startsWith("<")) {
    return parseXmlTimedText(text);
  }
  return [];
}

/** Replace any existing fmt param with the requested one. */
function withFmt(baseUrl: string, fmt: string): string {
  const url = new URL(baseUrl);
  url.searchParams.set("fmt", fmt);
  return url.toString();
}

function parseJsonTimedText(text: string): TranscriptSegment[] {
  const events = (JSON.parse(text) as any)?.events ?? [];
  const segments: TranscriptSegment[] = [];

  for (const ev of events) {
    const line = (ev.segs ?? [])
      .map((s: any) => s.utf8 ?? "")
      .join("")
      .trim();
    if (!line) continue;

    segments.push({
      text: line,
      offset: (ev.tStartMs ?? 0) / 1000,
      duration: (ev.dDurationMs ?? 2000) / 1000,
    });
  }

  return segments;
}

function parseXmlTimedText(text: string): TranscriptSegment[] {
  const doc = new DOMParser().parseFromString(text, "text/xml");

  // Legacy format: <text start="s" dur="s">…</text>
  const legacy = Array.from(doc.getElementsByTagName("text"))
    .filter((el) => (el.textContent ?? "").trim())
    .map((el) => ({
      text: (el.textContent ?? "").trim(),
      offset: parseFloat(el.getAttribute("start") ?? "0"),
      duration: parseFloat(el.getAttribute("dur") ?? "2"),
    }));
  if (legacy.length) return legacy;

  // format="3": <p t="ms" d="ms">…</p>
  return Array.from(doc.getElementsByTagName("p"))
    .filter((el) => (el.textContent ?? "").trim())
    .map((el) => ({
      text: (el.textContent ?? "").trim(),
      offset: parseFloat(el.getAttribute("t") ?? "0") / 1000,
      duration: parseFloat(el.getAttribute("d") ?? "2000") / 1000,
    }));
}

export interface VideoMeta {
  title: string;
  channel: string;
}

/** Best-effort video title/author via YouTube oEmbed (free, no API key). */
export async function fetchVideoMeta(videoId: string): Promise<VideoMeta> {
  try {
    const url =
      "https://www.youtube.com/oembed?url=" +
      encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`) +
      "&format=json";
    const res = await requestUrl({ url });
    const data = res.json as any;
    return { title: data.title ?? videoId, channel: data.author_name ?? "" };
  } catch {
    return { title: videoId, channel: "" };
  }
}
