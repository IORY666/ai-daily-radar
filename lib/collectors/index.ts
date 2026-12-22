import { collectGithub } from "@/lib/collectors/github";
import { collectHackerNews } from "@/lib/collectors/hacker-news";
import { collectHuggingFace } from "@/lib/collectors/hugging-face";
import { collectRss } from "@/lib/collectors/rss";
import { parseJson } from "@/lib/utils";
import type { SourceConfig } from "@/lib/types";
import type { CollectResult } from "@/lib/collectors/types";

export interface SourceForCollection {
  type: string;
  endpoint: string;
  configJson: string;
}

export async function collectFromSource(source: SourceForCollection): Promise<CollectResult> {
  const config = parseJson<SourceConfig>(source.configJson, {});
  switch (source.type) {
    case "RSS":
    case "ARXIV":
    case "OFFICIAL_BLOG":
    case "MEDIA":
      return collectRss(source.endpoint, { maxItems: config.maxItems });
    case "HACKER_NEWS":
      return collectHackerNews(source.endpoint, { maxItems: config.maxItems });
    case "HUGGING_FACE":
      return collectHuggingFace(source.endpoint, { maxItems: config.maxItems });
    case "GITHUB_SEARCH":
      return collectGithub(source.endpoint, { maxItems: config.maxItems, sort: config.sort });
    case "PRODUCT_HUNT":
      throw new Error("Product Hunt 需要 GraphQL Token；请在来源配置中启用并补充 Token 后再采集");
    default:
      throw new Error(`不支持的来源类型：${source.type}`);
  }
}

export { collectDemoTick } from "@/lib/pipeline/demo";
