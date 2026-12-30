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
}

export interface TranscriptResult {
  segments: TranscriptSegment[];
  languageCode: string;
  languageName: string;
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

/**
 * Fetch a video's captions and normalize them into ordered transcript
 * segments. Primary source is YouTube's InnerTube endpoint (free, no API key)
 * using the Android client fingerprint, which caption endpoints accept.
 *
 * Mirrors the fetch strategy from Ka'aKatu Lang-Garden (lib/transcript/fetch.ts),
 * adapted for Obsidian's requestUrl() which bypasses CORS.
 */
export async function fetchTranscript(
  videoId: string
): Promise<TranscriptResult> {
  const tracks = await fetchCaptionTracks(videoId);
  if (!tracks.length) {
    throw new Error("This video has no captions available.");
  }

  // Prefer a manually-created track over auto-generated captions.
  const track = tracks.find((t) => t.kind !== "asr") ?? tracks[0];

  const segments = await fetchTimedText(track.baseUrl);
  return {
    segments,
    languageCode: track.languageCode ?? "",
    languageName: languageName(track.languageCode ?? ""),
  };
}

async function fetchCaptionTracks(videoId: string): Promise<CaptionTrack[]> {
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
  return (
    data?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
  );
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
  const nodes = doc.getElementsByTagName("text");
  const segments: TranscriptSegment[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const line = (el.textContent ?? "").trim();
    if (!line) continue;

    segments.push({
      text: line,
      offset: parseFloat(el.getAttribute("start") ?? "0"),
      duration: parseFloat(el.getAttribute("dur") ?? "2"),
    });
  }

  return segments;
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
