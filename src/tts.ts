import { App, Notice, requestUrl } from "obsidian";
import type { KaakatuSettings } from "./settings";

/** Text-to-speech: browser speech, Google Translate TTS, or an OpenAI-compatible server. */
export class TTS {
  private static currentAudio: HTMLAudioElement | null = null;
  private static readonly cacheDir = ".obsidian/plugins/kaakatu/cache";
  /** Card-audio folders already warned about this session (warn once each). */
  private static readonly warnedCardAudioFolders = new Set<string>();
  /** Rough size of a short phrase clip, used to estimate phrase capacity. */
  private static readonly estimatedClipBytes = 20 * 1024;

  static cleanText(text: string): string {
    return text
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
      .replace(/\[\[([^\]]+)\]\]/g, "$1")
      .replace(/==([^=]+)==/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/<[^>]*>/g, "")
      .trim();
  }

  /** Best-effort language detection from character ranges. */
  static detectLang(text: string): string {
    if (/[\u3040-\u30ff]/.test(text)) return "ja-JP";
    if (/[\uac00-\ud7af]/.test(text)) return "ko-KR";
    if (/[\u4e00-\u9fff]/.test(text)) return "zh-CN";
    if (/[\u0400-\u04ff]/.test(text)) return "ru-RU";
    if (/[\u0600-\u06ff]/.test(text)) return "ar-SA";
    if (/[\u0590-\u05ff]/.test(text)) return "he-IL";
    return "en-US";
  }

  static stop(): void {
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio = null;
    }
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  }

  /** Speak text; resolves when playback ends (so callers can loop). */
  static async speak(
    app: App,
    text: string,
    settings: KaakatuSettings
  ): Promise<void> {
    const cleaned = this.cleanText(text);
    this.stop();

    if (settings.ttsProvider === "browser") {
      await this.speakBrowser(cleaned, settings);
      return;
    }

    try {
      const buffer = await this.loadOrFetch(
        app,
        this.audioKey(cleaned, settings),
        () => this.fetchAudioBuffer(cleaned, settings),
        settings.audioMaxCacheMb
      );
      await this.playBuffer(buffer);
    } catch (e) {
      new Notice(
        `Kaakatu TTS failed: ${e instanceof Error ? e.message : e}`
      );
    }
  }

  /**
   * Generate the TTS audio for a phrase and save it into the vault's audio
   * folder, returning the `![[…]]` embed (or null if disabled / no file
   * provider). Enforces the configured cache size cap.
   */
  static async generateCardAudio(
    app: App,
    text: string,
    settings: KaakatuSettings
  ): Promise<string | null> {
    if (!settings.attachAudioToCards) return null;
    if (settings.ttsProvider === "browser") return null;

    const cleaned = this.cleanText(text);
    const fileName = this.getCacheFileName(this.audioKey(cleaned, settings));
    const dir =
      settings.audioFolder ||
      (settings.notesFolder ? `${settings.notesFolder}/audio` : "audio");
    const filePath = `${dir}/${fileName}`;

    if (!(await app.vault.adapter.exists(filePath))) {
      const buffer = await this.fetchAudioBuffer(cleaned, settings);
      if (!(await app.vault.adapter.exists(dir))) {
        await app.vault.adapter.mkdir(dir);
      }
      await app.vault.adapter.writeBinary(filePath, buffer);

      // Card audio is permanent data — never evict it. Warn (once per session)
      // when the folder exceeds the configured cap, with an estimate of how
      // many phrases that cap could hold.
      const stats = await this.audioFolderStats(app, dir);
      const capBytes = settings.audioMaxCacheMb * 1024 * 1024;
      if (stats.totalBytes > capBytes && !this.warnedCardAudioFolders.has(dir)) {
        this.warnedCardAudioFolders.add(dir);
        const capacity = this.phraseCapacity(
          settings.audioMaxCacheMb,
          stats.avgBytes
        );
        const mb = Math.round(stats.totalBytes / 1024 / 1024);
        new Notice(
          `Kaakatu: card audio folder is ${mb} MB (cap ${settings.audioMaxCacheMb} MB ≈ ${capacity} phrases). ` +
            `Card audio is never deleted — raise the cap or disable "Attach audio to cards".`,
          15000
        );
      }
    }

    return `![[${fileName}]]`;
  }

  private static speakBrowser(
    text: string,
    settings: KaakatuSettings
  ): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        resolve();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = this.detectLang(text);

      const voices = window.speechSynthesis.getVoices();
      if (settings.ttsVoice) {
        const voice = voices.find((v) => v.name === settings.ttsVoice);
        if (voice) utterance.voice = voice;
      } else {
        const lang = utterance.lang;
        const voice = voices.find(
          (v) =>
            v.lang.startsWith(lang) || v.lang.replace("_", "-").startsWith(lang)
        );
        if (voice) utterance.voice = voice;
      }

      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();

      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    });
  }

  private static audioKey(text: string, settings: KaakatuSettings): string {
    if (settings.ttsProvider === "google") {
      return `google:${this.detectLang(text).split("-")[0]}:${text}`;
    }
    const base = (settings.ttsBaseUrl || "http://localhost:8880/v1").replace(
      /\/$/,
      ""
    );
    const voice = settings.ttsVoice || "default";
    const model = settings.ttsModel || "kokoro";
    return `oai:${base}:${model}:${voice}:${text}`;
  }

  private static getCacheFileName(key: string): string {
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = (hash << 5) - hash + key.charCodeAt(i);
      hash |= 0;
    }
    return `tts_${Math.abs(hash)}.mp3`;
  }

  /** Fetch the raw audio for the configured provider (no caching). */
  private static async fetchAudioBuffer(
    text: string,
    settings: KaakatuSettings
  ): Promise<ArrayBuffer> {
    if (settings.ttsProvider === "google") {
      const lang = this.detectLang(text).split("-")[0];
      const url =
        "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob" +
        `&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(text)}`;
      const res = await requestUrl({ url });
      return res.arrayBuffer;
    }

    const base = (settings.ttsBaseUrl || "http://localhost:8880/v1").replace(
      /\/$/,
      ""
    );
    const voice = settings.ttsVoice || "default";
    const model = settings.ttsModel || "kokoro";
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (settings.ttsApiKey) headers.Authorization = `Bearer ${settings.ttsApiKey}`;

    const res = await requestUrl({
      url: `${base}/audio/speech`,
      method: "POST",
      headers,
      body: JSON.stringify({ model, input: text, voice }),
    });
    return res.arrayBuffer;
  }

  /**
   * Return cached audio for `key`, or fetch + cache it in the plugin cache.
   * This is a true cache (re-fetchable), so it is evicted oldest-first at
   * `maxMb` — unlike card audio, which is never evicted.
   */
  private static async loadOrFetch(
    app: App,
    key: string,
    fetch: () => Promise<ArrayBuffer>,
    maxMb: number
  ): Promise<ArrayBuffer> {
    const filePath = `${this.cacheDir}/${this.getCacheFileName(key)}`;
    if (await app.vault.adapter.exists(filePath)) {
      return app.vault.adapter.readBinary(filePath);
    }

    const buffer = await fetch();
    try {
      if (!(await app.vault.adapter.exists(this.cacheDir))) {
        await app.vault.adapter.mkdir(this.cacheDir);
      }
      await app.vault.adapter.writeBinary(filePath, buffer);
      await this.enforceAudioCap(app, this.cacheDir, maxMb);
    } catch {
      // cache write is best-effort
    }
    return buffer;
  }

  /** Aggregate byte stats for an audio folder (count, total, average). */
  private static async audioFolderStats(
    app: App,
    dir: string
  ): Promise<{ count: number; totalBytes: number; avgBytes: number }> {
    try {
      const listing = await app.vault.adapter.list(dir);
      let totalBytes = 0;
      let count = 0;
      for (const f of listing.files) {
        try {
          const stat = await app.vault.adapter.stat(`${dir}/${f}`);
          totalBytes += stat?.size ?? 0;
          count++;
        } catch {
          // ignore unreadable entries
        }
      }
      return {
        count,
        totalBytes,
        avgBytes: count > 0 ? totalBytes / count : this.estimatedClipBytes,
      };
    } catch {
      return { count: 0, totalBytes: 0, avgBytes: this.estimatedClipBytes };
    }
  }

  /** How many phrases `maxMb` could hold at the current average clip size. */
  private static phraseCapacity(maxMb: number, avgBytes: number): number {
    const capBytes = maxMb * 1024 * 1024;
    if (avgBytes <= 0) return 0;
    return Math.floor(capBytes / avgBytes);
  }

  /** Delete oldest audio files until the folder is under the size cap. */
  private static async enforceAudioCap(
    app: App,
    dir: string,
    maxMb: number
  ): Promise<void> {
    try {
      const listing = await app.vault.adapter.list(dir);
      const entries: { name: string; size: number; mtime: number }[] = [];

      for (const f of listing.files) {
        try {
          const stat = await app.vault.adapter.stat(`${dir}/${f}`);
          entries.push({ name: f, size: stat?.size ?? 0, mtime: stat?.mtime ?? 0 });
        } catch {
          // ignore unreadable entries
        }
      }

      let total = entries.reduce((s, e) => s + e.size, 0);
      const maxBytes = maxMb * 1024 * 1024;
      if (total <= maxBytes) return;

      entries.sort((a, b) => a.mtime - b.mtime);
      for (const e of entries) {
        if (total <= maxBytes) break;
        await app.vault.adapter.remove(`${dir}/${e.name}`);
        total -= e.size;
      }
    } catch {
      // best-effort
    }
  }

  private static playBuffer(buffer: ArrayBuffer): Promise<void> {
    return new Promise((resolve) => {
      const blob = new Blob([buffer], { type: "audio/mp3" });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      this.currentAudio = audio;

      const finish = () => {
        URL.revokeObjectURL(url);
        if (this.currentAudio === audio) this.currentAudio = null;
        resolve();
      };
      audio.onended = finish;
      audio.onerror = finish;
      void audio.play().catch(finish);
    });
  }
}
