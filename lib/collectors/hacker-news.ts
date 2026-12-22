import { contentHash, normalizeUrl } from "@/lib/dedupe";
import { fetchWithTimeout, detectLanguage, type CollectedItem, type CollectResult } from "@/lib/collectors/types";

interface HnHit {
  objectID: string;
  title?: string;
  url?: string;
  story_text?: string;
  author?: string;
  created_at?: string;
  points?: number;
  num_comments?: number;
}

export async function collectHackerNews(endpoint: string, options: { maxItems?: number } = {}): Promise<CollectResult> {
  const response = await fetchWithTimeout(endpoint);
  if (!response.ok) throw new Error(`Hacker News HTTP ${response.status}`);
  const data = (await response.json()) as { hits?: HnHit[] };
  const items: CollectedItem[] = [];
  for (const hit of (data.hits ?? []).slice(0, options.maxItems ?? 24)) {
    if (!hit.title || !hit.objectID) continue;
    const hnUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
    const url = hit.url && /^https?:\/\//i.test(hit.url) ? hit.url : hnUrl;
    const excerpt = (hit.story_text || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 900);
    items.push({
      externalId: `hn-${hit.objectID}`,
      title: hit.title,
      url,
      excerpt: excerpt || `Hacker News 社区讨论，${hit.points ?? 0} points，${hit.num_comments ?? 0} comments。`,
      author: hit.author,
      publishedAt: hit.created_at ? new Date(hit.created_at) : new Date(),
      language: detectLanguage(hit.title),
      rawMeta: {
        points: hit.points ?? 0,
        numComments: hit.num_comments ?? 0,
        hnUrl: `https://news.ycombinator.com/item?id=${hit.objectID}`,
        contentHash: contentHash(hit.title, url),
      },
    });
  }
  return { items, notes: `HN Algolia ${items.length} stories` };
}
