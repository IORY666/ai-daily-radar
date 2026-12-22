import { describe, expect, it } from "vitest";
import { buildFeishuCard, renderDigestEmail, renderDigestText } from "@/lib/pipeline/push";

const projectContent = {
  id: "content-demo",
  type: "PROJECT",
  title: "acme/radar-kit：把团队文档变成可检索知识库",
  oneLine: "把团队文档、代码和 FAQ 接入统一检索流程。",
  whyImportant: "帮助减少检索链路搭建与人工查找时间，实际收益需用自有文档验证。",
  sourceName: "GitHub · RAG 高星项目",
  sourceUrl: "https://github.com/acme/radar-kit",
  readingMinutes: 8,
  isDemo: false,
  nextStep: "先跑最小检索示例。",
  projectProfile: {
    repoFullName: "acme/radar-kit",
    repoUrl: "https://github.com/acme/radar-kit",
    stars: 12345,
    growth7d: 321,
    language: "TypeScript",
    license: "MIT",
    utilityScore: 92,
    healthScore: 90,
    benefit: "帮助减少检索链路搭建与人工查找时间，适合先做一个 10 分钟知识库原型。",
    audience: "需要搭建内部知识库的开发者与产品团队",
    prerequisites: "Node.js 20+，无需付费 API 即可运行最小示例。",
    risks: "生产使用前需评估权限隔离、数据安全与许可证义务。",
    quickStartJson: JSON.stringify([
      { title: "安装依赖", detail: "使用 pnpm 安装依赖并启动示例。" },
      { title: "索引文档", detail: "把 3 份 Markdown 文档导入本地索引。" },
    ]),
  },
};

const digest = {
  id: "digest-demo",
  userId: "usr_demo",
  digestDate: "2026-12-22",
  timezone: "Asia/Shanghai",
  title: "今天，AI 圈真正值得看的 1 件事",
  intro: "真实项目测试日报。",
  oneLine: "今日主线是知识库与检索。",
  actionTitle: "跑一次最小示例",
  actionStepsJson: JSON.stringify(["安装依赖", "索引文档"]),
  actionMinutes: 8,
  reviewQuestion: "这个项目能减少哪一步人工操作？",
  estimatedMinutes: 10,
  isDemo: false,
  user: { id: "usr_demo", preference: { email: "demo@example.com", channelsJson: "[]" } },
  items: [{ section: "PROJECT", position: 0, reason: "", contentItem: projectContent }],
} as unknown as Parameters<typeof renderDigestEmail>[0];

describe("project push templates", () => {
  it("includes what the project does and how it helps in email HTML", () => {
    const html = renderDigestEmail(digest);
    expect(html).toContain("项目做什么");
    expect(html).toContain("有什么帮助 / 提效");
    expect(html).toContain("关键指标");
    expect(html).toContain("12,345 Stars");
    expect(html).toContain("最小试用");
    expect(html).toContain("风险限制");
    expect(html).toContain("适合谁");
  });

  it("includes structured project details in plain text and Feishu cards", () => {
    const text = renderDigestText(digest);
    expect(text).toContain("项目做什么：把团队文档、代码和 FAQ 接入统一检索流程。");
    expect(text).toContain("有什么帮助 / 提效：帮助减少检索链路搭建与人工查找时间");
    expect(text).toContain("关键指标：12,345 Stars · 7 日 +321 · TypeScript · MIT");
    expect(text).toContain("最小试用：1. 安装依赖：使用 pnpm 安装依赖并启动示例。");

    const card = buildFeishuCard(digest);
    const markdown = card.card.elements.flatMap((element) => ("content" in element ? [element.content] : [])).join("\n");
    expect(markdown).toContain("**项目做什么**");
    expect(markdown).toContain("**有什么帮助 / 提效**");
    expect(markdown).toContain("**关键指标**");
    expect(markdown).toContain("**最小试用**");
    expect(markdown).toContain("**风险限制**");
  });
});
