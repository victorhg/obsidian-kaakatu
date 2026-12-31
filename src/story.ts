import { Modal, App, Setting, Vault } from "obsidian";
import { AiConfig, chatCompletion } from "./ai";
import { LANGUAGES } from "./settings";
import { sanitizeFilename } from "./cards";

export interface StoryRequest {
  targetLanguage: string;
  level: string;
  topic: string;
  sentenceCount: number;
}

export interface Story {
  title: string;
  languageName: string;
  level: string;
  topic: string;
  sentences: { text: string; translation: string }[];
}

/** Modal collecting the story parameters. */
export class StoryModal extends Modal {
  private targetLanguage = "zh-CN";
  private level = "intermediate";
  private topic = "";
  private sentenceCount = 12;

  constructor(app: App, private onSubmit: (r: StoryRequest) => void) {
    super(app);
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h2", { text: "Generate a story" });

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
      .setName("Topic")
      .addText((t) =>
        t
          .setPlaceholder("travel, food, daily life…")
          .setValue(this.topic)
          .onChange((v) => (this.topic = v.trim()))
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
      b.setButtonText("Generate").setCta().onClick(() => {
        this.onSubmit({
          targetLanguage: this.targetLanguage,
          level: this.level || "intermediate",
          topic: this.topic,
          sentenceCount: this.sentenceCount,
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

  const prompt =
    `You are a language-learning assistant. Write a short story in ${targetName} ` +
    `for a learner at level "${req.level}". Topic: ${req.topic || "everyday life"}. ` +
    `Use about ${req.sentenceCount} sentences.\n\n` +
    `Return ONLY valid JSON with exactly this shape (no markdown fences, no extra text):\n` +
    `{"title": "story title in ${targetName}", "sentences": [{"text": "sentence in ${targetName}", "translation": "translation in ${mainName}"}]}\n\n` +
    `Keep vocabulary and grammar appropriate to level "${req.level}".`;

  const raw = await chatCompletion([{ role: "user", content: prompt }], config);
  const parsed = parseStoryJson(raw);

  return {
    title: parsed.title,
    languageName: targetName,
    level: req.level,
    topic: req.topic,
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
  const name = sanitizeFilename(title, "story");
  const base = folder ? `${folder}/Stories` : "Stories";
  return `${base}/${name}.md`;
}

export function buildStoryNoteContent(deckTag: string, story: Story): string {
  const lines: string[] = [];
  lines.push("---");
  lines.push("tags:");
  lines.push(`  - ${deckTag.replace(/^#+/, "")}`);
  lines.push("type: story");
  lines.push(`targetLanguage: "${escapeYaml(story.languageName)}"`);
  lines.push(`level: "${escapeYaml(story.level)}"`);
  if (story.topic) {
    lines.push(`topic: "${escapeYaml(story.topic)}"`);
  }
  lines.push("---");
  lines.push("");
  lines.push(`# ${story.title}`);
  lines.push("");

  for (const s of story.sentences) {
    lines.push(s.text);
    lines.push("");
    lines.push(`> ${s.translation}`);
    lines.push("");
  }

  lines.push("## Flashcards");
  lines.push("");
  return lines.join("\n");
}

export async function saveStory(
  vault: Vault,
  folder: string,
  story: Story,
  deckTag: string
): Promise<string> {
  const path = storyNotePath(folder, story.title);
  const dir = path.slice(0, path.lastIndexOf("/"));
  if (dir && !vault.getAbstractFileByPath(dir)) {
    await vault.createFolder(dir);
  }

  const content = buildStoryNoteContent(deckTag, story);
  await vault.create(path, content);
  return path;
}
