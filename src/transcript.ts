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
): Promise<TranscriptSegment[]> {
  const tracks = await fetchCaptionTracks(videoId);
  if (!tracks.length) {
    throw new Error("This video has no captions available.");
  }

  // Prefer a manually-created track over auto-generated captions.
  const track = tracks.find((t) => t.kind !== "asr") ?? tracks[0];

  // Try the JSON format first; fall back to XML if the track rejects it.
  const segments = await fetchTimedTextJson(track.baseUrl);
  if (segments.length) return segments;
  return fetchTimedTextXml(track.baseUrl);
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

async function fetchTimedTextJson(
  baseUrl: string
): Promise<TranscriptSegment[]> {
  const url = baseUrl.includes("fmt=")
    ? baseUrl
    : baseUrl + "&fmt=json3";

  const res = await requestUrl({
    url,
    headers: { "User-Agent": ANDROID_UA },
  });

  const events = (res.json as any)?.events ?? [];
  const segments: TranscriptSegment[] = [];

  for (const ev of events) {
    const text = (ev.segs ?? [])
      .map((s: any) => s.utf8 ?? "")
      .join("")
      .trim();
    if (!text) continue;

    segments.push({
      text,
      offset: (ev.tStartMs ?? 0) / 1000,
      duration: (ev.dDurationMs ?? 2000) / 1000,
    });
  }

  return segments;
}

async function fetchTimedTextXml(
  baseUrl: string
): Promise<TranscriptSegment[]> {
  const url = baseUrl.includes("?")
    ? baseUrl + "&fmt=xml"
    : baseUrl;

  const res = await requestUrl({
    url,
    headers: { "User-Agent": ANDROID_UA },
  });

  const doc = new DOMParser().parseFromString(res.text, "text/xml");
  const nodes = doc.getElementsByTagName("text");
  const segments: TranscriptSegment[] = [];

  for (let i = 0; i < nodes.length; i++) {
    const el = nodes[i];
    const text = (el.textContent ?? "").trim();
    if (!text) continue;

    segments.push({
      text,
      offset: parseFloat(el.getAttribute("start") ?? "0"),
      duration: parseFloat(el.getAttribute("dur") ?? "2"),
    });
  }

  return segments;
}
