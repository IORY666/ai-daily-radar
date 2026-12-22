import { contentHash } from "@/lib/dedupe";
import { fetchWithTimeout, stripHtml, type CollectedItem, type CollectResult } from "@/lib/collectors/types";

interface HfPaper {
  id?: string;
  title?: string;
  summary?: string;
  authors?: Array<{ name?: string }>;
  publishedAt?: string;
  upvotes?: number;
  ai_summary?: string;
  githubRepo?: string;
  projectPage?: string;
}

interface HfDailyPaper {
  paper?: HfPaper;
  title?: string;
  publishedAt?: string;
  numComments?: number;
  thumbnail?: string;
}

export async function collectHuggingFace(endpoint: string, options: { maxItems?: number } = {}): Promise<CollectResult> {
  const response = await fetchWithTimeout(endpoint);
  if (!response.ok) throw new Error(`Hugging Face HTTP ${response.status}`);
  const data = (await response.json()) as HfDailyPaper[];
  const items: CollectedItem[] = [];
  for (const entry of (Array.isArray(data) ? data : []).slice(0, options.maxItems ?? 20)) {
    const paper = entry.paper ?? {};
    const id = paper.id ?? "";
    const title = stripHtml(paper.title ?? entry.title ?? "");
    if (!id || !title) continue;
    const url = `https://huggingface.co/papers/${id}`;
    const excerpt = stripHtml(paper.ai_summary || paper.summary || "").slice(0, 1000);
    items.push({
      externalId: `hf-${id}`,
      title,
      url,
      excerpt,
      author: paper.authors?.map((a) => a.name).filter(Boolean).slice(0, 4).join(", ") || null,
      publishedAt: new Date(paper.publishedAt ?? entry.publishedAt ?? Date.now()),
      language: "en",
      rawMeta: {
        paperId: id,
        upvotes: paper.upvotes ?? 0,
        numComments: entry.numComments ?? 0,
        githubRepo: paper.githubRepo ?? null,
        projectPage: paper.projectPage ?? null,
        contentHash: contentHash(title, url),
      },
    });
  }
  return { items, notes: `Hugging Face daily papers ${items.length}` };
}
