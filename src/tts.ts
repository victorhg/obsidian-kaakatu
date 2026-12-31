import { App, Notice, requestUrl } from "obsidian";
import type { KaakatuSettings } from "./settings";

/** Text-to-speech: browser speech, Google Translate TTS, or an OpenAI-compatible server. */
export class TTS {
  private static currentAudio: HTMLAudioElement | null = null;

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

    if (settings.ttsProvider === "google") {
      await this.speakGoogle(cleaned);
    } else if (settings.ttsProvider === "openai-compatible") {
      await this.speakOpenAiCompatible(cleaned, settings);
    } else {
      await this.speakBrowser(cleaned, settings);
    }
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

  private static async speakGoogle(text: string): Promise<void> {
    try {
      const lang = this.detectLang(text).split("-")[0];
      const url =
        "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob" +
        `&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(text)}`;
      const res = await requestUrl({ url });
      await this.playBuffer(res.arrayBuffer);
    } catch (e) {
      new Notice(
        `Kaakatu TTS (Google) failed: ${e instanceof Error ? e.message : e}`
      );
    }
  }

  private static async speakOpenAiCompatible(
    text: string,
    settings: KaakatuSettings
  ): Promise<void> {
    try {
      const base = (settings.ttsBaseUrl || "http://localhost:8880/v1").replace(
        /\/$/,
        ""
      );
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (settings.ttsApiKey) headers.Authorization = `Bearer ${settings.ttsApiKey}`;

      const res = await requestUrl({
        url: `${base}/audio/speech`,
        method: "POST",
        headers,
        body: JSON.stringify({
          model: settings.ttsModel || "kokoro",
          input: text,
          voice: settings.ttsVoice || "default",
        }),
      });
      await this.playBuffer(res.arrayBuffer);
    } catch (e) {
      new Notice(
        `Kaakatu TTS (server) failed: ${e instanceof Error ? e.message : e}`
      );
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
