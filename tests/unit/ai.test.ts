import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    integrationConfig: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
  },
}));

import { extractJsonObject } from "@/lib/ai";

const LLM_ENV_KEYS = [
  "OPENAI_COMPATIBLE_BASE_URL",
  "OPENAI_COMPATIBLE_API_KEY",
  "OPENAI_COMPATIBLE_MODEL",
] as const;

describe("extractJsonObject", () => {
  it("parses plain JSON", () => {
    expect(extractJsonObject(' {"title":"AI 每日雷达","scores":[1,2],"ok":true} ')).toEqual({
      title: "AI 每日雷达",
      scores: [1, 2],
      ok: true,
    });
  });

  it("parses fenced JSON", () => {
    expect(extractJsonObject('```json\n{"title":"Fenced","nested":{"ok":true}}\n```')).toEqual({
      title: "Fenced",
      nested: { ok: true },
    });
  });

  it("extracts a JSON object embedded in prose", () => {
    expect(
      extractJsonObject('以下是结构化结果：\n{"title":"正文中的 JSON","count":2}\n以上供参考。'),
    ).toEqual({
      title: "正文中的 JSON",
      count: 2,
    });
  });

  it("throws when no valid JSON object is present", () => {
    expect(() => extractJsonObject("抱歉，这次无法给出 JSON。")).toThrow("模型未返回合法 JSON");
  });
});

describe("getLlmConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("returns null when all LLM environment variables are explicitly empty", async () => {
    for (const key of LLM_ENV_KEYS) {
      vi.stubEnv(key, "");
    }
    vi.resetModules();

    const { getLlmConfig } = await import("@/lib/ai");
    await expect(getLlmConfig()).resolves.toBeNull();
  });

  it("reads a complete environment config and trims trailing slashes", async () => {
    vi.stubEnv("OPENAI_COMPATIBLE_BASE_URL", "https://llm.example.test/v1///");
    vi.stubEnv("OPENAI_COMPATIBLE_API_KEY", "test-key-not-a-real-secret");
    vi.stubEnv("OPENAI_COMPATIBLE_MODEL", "test-model");
    vi.resetModules();

    const { getLlmConfig } = await import("@/lib/ai");
    await expect(getLlmConfig()).resolves.toEqual({
      baseUrl: "https://llm.example.test/v1",
      apiKey: "test-key-not-a-real-secret",
      model: "test-model",
    });
  });
});
