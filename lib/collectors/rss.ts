import Parser from "rss-parser";
import { contentHash, normalizeUrl } from "@/lib/dedupe";
import { fetchWithTimeout, stripHtml, type CollectedItem, type CollectResult } from "@/lib/collectors/types";

const parser = new Parser({
  customFields: {
    item: [
      ["content:encoded", "contentEncoded"],
      ["media:description", "mediaDescription"],
      ["dc:creator", "dcCreator"],
    ],
  },
});

function asDate(value?: string) {
  if (!value) return new Date();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

/** Feed author fields vary between strings, string arrays and Atom author objects. */
export function normalizeFeedAuthor(value: unknown): string | null {
  if (typeof value === "string") {
    const text = value.replace(/\s+/g, " ").trim();
    return text ? text.slice(0, 300) : null;
  }
  if (Array.isArray(value)) {
    const names = value.map(normalizeFeedAuthor).filter((name): name is string => Boolean(name));
    return names.length ? [...new Set(names)].join(", ").slice(0, 300) : null;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return normalizeFeedAuthor(record.name) ?? normalizeFeedAuthor(record.email);
  }
  return null;
}

export async function collectRss(endpoint: string, options: { maxItems?: number } = {}): Promise<CollectResult> {
  const maxItems = Math.min(options.maxItems ?? 24, 50);
  const response = await fetchWithTimeout(endpoint, { headers: { Accept: "application/rss+xml, application/atom+xml, text/xml, */*" } });
  if (!response.ok) throw new Error(`RSS HTTP ${response.status}`);
  const xml = await response.text();
  const feed = await parser.parseString(xml);
  const items: CollectedItem[] = [];
  for (const entry of (feed.items ?? []).slice(0, maxItems)) {
    const title = stripHtml(entry.title ?? "").slice(0, 300);
    const rawLink = entry.link ?? (entry as { guid?: string }).guid ?? "";
    if (!title || !/^https?:\/\//i.test(rawLink)) continue;
    const urlish = normalizeUrl(rawLink);
    const snippetRaw =
      entry.contentSnippet ??
      (entry as unknown as Record<string, string>).contentEncoded ??
      entry.content ??
      entry.summary ??
      "";
    const excerpt = stripHtml(snippetRaw).slice(0, 900);
    const author = normalizeFeedAuthor(
      entry.creator ??
        (entry as unknown as Record<string, unknown>).dcCreator ??
        (entry as unknown as { author?: unknown }).author,
    );
    items.push({
      externalId: entry.guid ?? urlish,
      title,
      url: rawLink,
      excerpt,
      author,
      publishedAt: asDate(entry.isoDate ?? entry.pubDate),
      language: /[\u3400-\u9fff]/.test(title) ? "zh" : "en",
      rawMeta: { feedTitle: feed.title ?? "", sourceType: "rss", contentHash: contentHash(title, rawLink) },
    });
  }
  return { items, notes: `parsed ${items.length} entries from ${feed.title ?? "feed"}` };
}
