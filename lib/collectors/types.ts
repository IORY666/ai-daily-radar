export interface CollectedItem {
  externalId: string;
  title: string;
  url: string;
  excerpt: string;
  author?: string | null;
  publishedAt: Date;
  language?: string;
  rawMeta?: Record<string, unknown>;
}

export interface CollectResult {
  items: CollectedItem[];
  notes?: string;
}

export async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 20_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        "User-Agent": "AI-Pulse-Radar/1.0 (+https://github.com/; editorial research bot)",
        Accept: "application/json, application/atom+xml, application/rss+xml, text/xml, */*",
        ...(init.headers ?? {}),
      },
      cache: "no-store",
    });
  } finally {
    clearTimeout(timer);
  }
}

export function stripHtml(input = "") {
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectLanguage(text: string) {
  return /[\u3400-\u9fff]/.test(text) ? "zh" : "en";
}
