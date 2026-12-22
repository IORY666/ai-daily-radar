import { describe, expect, it } from "vitest";
import { hasTranslatableEnglish, polishChineseTranslation } from "@/lib/translate";

describe("translation helpers", () => {
  it("only marks non-Chinese Latin text as translatable", () => {
    expect(hasTranslatableEnglish("The agent engineering platform.")).toBe(true);
    expect(hasTranslatableEnglish("智能体工程平台")).toBe(false);
    expect(hasTranslatableEnglish("RAG")).toBe(false);
    expect(hasTranslatableEnglish("智能体 Agent 平台")).toBe(false);
  });

  it("normalizes common AI terminology and Chinese punctuation spacing", () => {
    expect(polishChineseTranslation("代理工程平台 ， 开放源代码存储库")).toBe("智能体工程平台，开源仓库");
    expect(polishChineseTranslation("代理记忆 代理工作流")).toBe("智能体记忆 智能体工作流");
    expect(polishChineseTranslation("每个 AI 代理和编码代理，原生于代理")).toBe("每个 AI 智能体和编程智能体，智能体原生");
    expect(polishChineseTranslation("代理服务器")).toBe("代理服务器");
  });
});
