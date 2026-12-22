import { describe, expect, it } from "vitest";
import {
  areLikelySame,
  contentHash,
  normalizeTitle,
  normalizeUrl,
  titleSimilarity,
} from "@/lib/dedupe";

describe("URL and title normalization", () => {
  it("normalizes protocol, www, hash, tracking parameters, query order, and trailing slashes", () => {
    expect(
      normalizeUrl(
        "http://www.Example.COM/news/story/?utm_source=newsletter&utm_medium=email&id=42&ref=home#comments",
      ),
    ).toBe("https://example.com/news/story?id=42");

    expect(normalizeUrl("http://www.example.com/")).toBe("https://example.com/");
    expect(normalizeUrl(" https://EXAMPLE.com/news/story?b=2&a=1#top ")).toBe(
      "https://example.com/news/story?a=1&b=2",
    );
  });

  it("normalizes punctuation, casing, full-width characters, and whitespace in titles", () => {
    expect(normalizeTitle("  OpenAI：GPT-5.2 — Released!!!  ")).toBe("openai gpt 5 2 released");
    expect(normalizeTitle("突发｜OpenAI\t发布：新模型！！！   ")).toBe("openai 发布 新模型");
  });
});

describe("titleSimilarity", () => {
  it("detects the same Chinese or English story with different wording", () => {
    const chineseA = "OpenAI 发布 GPT-5 模型，上下文提升到 100 万 tokens";
    const chineseB = "OpenAI 发布 GPT-5 新模型：上下文达到 100 万 tokens";
    const englishA = "OpenAI releases GPT-5 with one million token context window";
    const englishB = "OpenAI launches GPT-5, bringing a one million token context window";

    expect(titleSimilarity(chineseA, chineseB)).toBeGreaterThanOrEqual(0.56);
    expect(titleSimilarity(englishA, englishB)).toBeGreaterThanOrEqual(0.56);
    expect(titleSimilarity(chineseA, "量子色动力学实验公布新结果")).toBeLessThan(0.2);
  });
});

describe("areLikelySame", () => {
  const baseTime = new Date("2026-12-22T00:00:00.000Z");
  const chineseA = "OpenAI 发布 GPT-5 模型，上下文提升到 100 万 tokens";
  const chineseB = "OpenAI 发布 GPT-5 新模型：上下文达到 100 万 tokens";
  const englishA = "OpenAI releases GPT-5 with one million token context window";
  const englishB = "OpenAI launches GPT-5, bringing a one million token context window";

  it("matches the same canonical URL even when titles and publish times differ", () => {
    expect(
      areLikelySame(
        {
          title: "一条标题完全不同的报道",
          url: "http://www.Example.com/story/123/?utm_source=newsletter#top",
          publishedAt: baseTime,
        },
        {
          title: "An unrelated English headline",
          url: "https://example.com/story/123?fbclid=abc&ref=social",
          publishedAt: new Date(baseTime.getTime() + 10 * 86_400_000),
        },
      ),
    ).toBe(true);
  });

  it("matches similar titles published within the 72-hour window", () => {
    expect(
      areLikelySame(
        { title: chineseA, url: "https://example.com/a", publishedAt: baseTime },
        {
          title: chineseB,
          url: "https://example.com/b",
          publishedAt: new Date(baseTime.getTime() + 2 * 3_600_000),
        },
      ),
    ).toBe(true);
  });

  it("rejects similar titles outside the 72-hour window", () => {
    expect(
      areLikelySame(
        { title: englishA, url: "https://example.com/a", publishedAt: baseTime },
        {
          title: englishB,
          url: "https://example.com/b",
          publishedAt: new Date(baseTime.getTime() + 73 * 3_600_000),
        },
      ),
    ).toBe(false);
  });

  it("rejects unrelated titles inside the window", () => {
    expect(
      areLikelySame(
        { title: chineseA, url: "https://example.com/a", publishedAt: baseTime },
        {
          title: "量子色动力学实验公布新结果",
          url: "https://example.com/b",
          publishedAt: new Date(baseTime.getTime() + 3_600_000),
        },
      ),
    ).toBe(false);
  });
});

describe("contentHash", () => {
  it("is stable across equivalent normalized titles and URLs", () => {
    const first = contentHash(
      "突发｜OpenAI 发布 GPT-5！！！",
      "http://www.example.com/a/?utm_source=x#top",
    );
    const second = contentHash("openai：发布 GPT-5", "https://example.com/a");

    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-f]{8}$/);
    expect(contentHash("openai：发布 GPT-5", "https://example.com/b")).not.toBe(first);
  });
});
