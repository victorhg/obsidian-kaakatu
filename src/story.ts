import { Modal, App, Setting, Vault } from "obsidian";
import { AiConfig, chatCompletion } from "./ai";
import { LANGUAGES } from "./settings";
import { sanitizeFilename } from "./cards";

export interface StoryRequest {
  targetLanguage: string;
  level: string;
  prompt: string;
  sentenceCount: number;
  translate: boolean;
}

export interface Story {
  title: string;
  languageName: string;
  level: string;
  prompt: string;
  sentences: { text: string; translation: string }[];
}

export interface StoryAiInfo {
  providerName: string;
  model: string;
}

/** Modal collecting the story parameters. */
export class StoryModal extends Modal {
  private targetLanguage = "zh-CN";
  private level = "intermediate";
  private prompt = "";
  private sentenceCount = 12;
  private translate = true;

  constructor(
    app: App,
    private aiInfo: StoryAiInfo,
    private onSubmit: (r: StoryRequest) => void
  ) {
    super(app);
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: "Write me a Story" });

    const info = contentEl.createEl("p", { cls: "kaakatu-story-aiinfo" });
    info.setText(`${this.aiInfo.providerName} · ${this.aiInfo.model}`);

    new Setting(contentEl)
      .setName("Target language")
      .addDropdown((d) => {
        for (const [code, name] of Object.entries(LANGUAGES)) {
          d.addOption(code, name);
        }
        d.setValue(this.targetLanguage).onChange((v) => (this.targetLanguage = v));
      });

    new Setting(contentEl)
      .setName("Level")
      .setDesc("e.g. HSK 3, JLPT N4, A2, beginner…")
      .addText((t) =>
        t
          .setPlaceholder("HSK 3")
          .setValue(this.level)
          .onChange((v) => (this.level = v.trim()))
      );

    new Setting(contentEl)
      .setName("Story prompt")
      .setDesc("A topic, situation, or full idea for the story.")
      .addTextArea((ta) => {
        ta.setPlaceholder("e.g. A trip to the market, or a conversation at a café…");
        ta.setValue(this.prompt);
        ta.onChange((v) => (this.prompt = v.trim()));
        ta.inputEl.rows = 4;
        ta.inputEl.style.width = "100%";
      });

    new Setting(contentEl)
      .setName("Translate the story")
      .setDesc("Include a translation of each sentence in your main language.")
      .addToggle((t) =>
        t.setValue(this.translate).onChange((v) => (this.translate = v))
      );

    new Setting(contentEl)
      .setName("Length")
      .addDropdown((d) => {
        d.addOption("8", "Short (~8 sentences)");
        d.addOption("12", "Medium (~12 sentences)");
        d.addOption("20", "Long (~20 sentences)");
        d.setValue(String(this.sentenceCount)).onChange(
          (v) => (this.sentenceCount = Number(v))
        );
      });

    new Setting(contentEl).addButton((b) =>
      b.setButtonText("Write").setCta().onClick(() => {
        this.onSubmit({
          targetLanguage: this.targetLanguage,
          level: this.level || "intermediate",
          prompt: this.prompt,
          sentenceCount: this.sentenceCount,
          translate: this.translate,
        });
        this.close();
      })
    );
  }

  onClose() {
    this.contentEl.empty();
  }
}

/** Generate a level-constrained story via the configured AI provider. */
export async function generateStory(
  config: AiConfig,
  req: StoryRequest,
  mainLanguageCode: string
): Promise<Story> {
  const targetName = LANGUAGES[req.targetLanguage] ?? req.targetLanguage;
  const mainName = LANGUAGES[mainLanguageCode] ?? mainLanguageCode;

  const shape = req.translate
    ? `{"title": "story title in ${targetName}", "sentences": [{"text": "sentence in ${targetName}", "translation": "translation in ${mainName}"}]}`
    : `{"title": "story title in ${targetName}", "sentences": [{"text": "sentence in ${targetName}"}]}`;

  const prompt =
    `You are a language-learning assistant. Write a short story in ${targetName} ` +
    `for a learner at level "${req.level}". ` +
    (req.prompt ? `Write about: ${req.prompt}. ` : "") +
    `Use about ${req.sentenceCount} sentences.\n\n` +
    `Return ONLY valid JSON with exactly this shape (no markdown fences, no extra text):\n` +
    shape +
    `\n\nKeep vocabulary and grammar appropriate to level "${req.level}".` +
    (req.translate ? "" : " Do not include any translations.");

  const raw = await chatCompletion([{ role: "user", content: prompt }], config);
  const parsed = parseStoryJson(raw);

  return {
    title: parsed.title,
    languageName: targetName,
    level: req.level,
    prompt: req.prompt,
    sentences: parsed.sentences,
  };
}

function parseStoryJson(raw: string): {
  title: string;
  sentences: { text: string; translation: string }[];
} {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("Model did not return valid JSON.");
  }

  const json = JSON.parse(raw.slice(start, end + 1)) as any;
  const sentences = (json.sentences ?? [])
    .map((s: any) => ({
      text: String(s?.text ?? "").trim(),
      translation: String(s?.translation ?? "").trim(),
    }))
    .filter((s: { text: string }) => s.text.length > 0);

  if (!sentences.length) {
    throw new Error("Model returned no sentences.");
  }

  return { title: String(json.title ?? "Untitled story").trim(), sentences };
}

function escapeYaml(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function storyNotePath(folder: string, title: string): string {
  const base = folder ? `${folder}/Stories` : "Stories";
  return `${base}/${sanitizeFilename(title, "story")}.md`;
}

export function buildStoryNoteContent(
  deckTag: string,
  story: Story,
  cards: string[]
): string {
  const lines: string[] = [];
  lines.push("---");
  lines.push("tags:");
  lines.push(`  - ${deckTag.replace(/^#+/, "")}`);
  lines.push("type: story");
  lines.push(`targetLanguage: "${escapeYaml(story.languageName)}"`);
  lines.push(`level: "${escapeYaml(story.level)}"`);
  if (story.prompt) {
    lines.push(`prompt: "${escapeYaml(story.prompt)}"`);
  }
  lines.push("---");
  lines.push("");
  lines.push(`# ${story.title}`);
  lines.push("");

  for (const s of story.sentences) {
    lines.push(s.text);
    lines.push("");
    if (s.translation) {
      lines.push(`> ${s.translation}`);
      lines.push("");
    }
  }

  lines.push("## Flashcards");
  lines.push("");
  for (const card of cards) {
    lines.push(card);
    lines.push("");
  }
  return lines.join("\n");
}

export async function saveStory(
  vault: Vault,
  folder: string,
  story: Story,
  deckTag: string,
  cards: string[]
): Promise<string> {
  const path = storyNotePath(folder, story.title);
  const dir = path.slice(0, path.lastIndexOf("/"));
  if (dir && !vault.getAbstractFileByPath(dir)) {
    await vault.createFolder(dir);
  }

  const content = buildStoryNoteContent(deckTag, story, cards);
  await vault.create(path, content);
  return path;
}
