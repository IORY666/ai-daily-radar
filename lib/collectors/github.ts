import { mapWithConcurrency } from "@/lib/concurrency";
import { contentHash, normalizeUrl } from "@/lib/dedupe";
import { fetchWithTimeout, type CollectedItem, type CollectResult } from "@/lib/collectors/types";
import { getIntegration } from "@/lib/settings";

interface GithubRepo {
  id: number;
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  language: string | null;
  pushed_at: string;
  created_at: string;
  archived: boolean;
  topics?: string[];
  license?: { spdx_id?: string | null; name?: string | null } | null;
  default_branch?: string;
  open_issues_count?: number;
  homepage?: string | null;
  size?: number;
}

interface GithubSearchResponse {
  items?: GithubRepo[];
  total_count?: number;
}

async function fetchReadme(repo: GithubRepo) {
  try {
    const branch = repo.default_branch || "main";
    const encodedBranch = branch.split("/").map(encodeURIComponent).join("/");
    const rawUrl = `https://raw.githubusercontent.com/${repo.full_name}/${encodedBranch}/README.md`;
    const response = await fetchWithTimeout(rawUrl, { headers: { Accept: "text/plain" } }, 10_000);
    return response.ok ? (await response.text()).slice(0, 16_000) : "";
  } catch {
    return "";
  }
}

export async function collectGithub(endpoint: string, options: { maxItems?: number; sort?: string } = {}): Promise<CollectResult> {
  const integration = await getIntegration("GITHUB");
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  if (integration.token) headers.Authorization = `Bearer ${integration.token}`;

  const maxItems = Math.min(options.maxItems ?? 8, 10);
  const cutoff90 = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
  const query = endpoint.trim().replaceAll("{date90}", cutoff90);
  const sort = options.sort === "created" ? "created" : "stars";
  const searchUrl = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=${sort}&order=desc&per_page=${maxItems}`;
  const response = await fetchWithTimeout(searchUrl, { headers });
  if (!response.ok) {
    if (response.status === 403 || response.status === 429) throw new Error("GitHub API 配额受限，请配置 GitHub Token 或稍后重试");
    throw new Error(`GitHub Search HTTP ${response.status}`);
  }
  const data = (await response.json()) as GithubSearchResponse;
  const repos = (data.items ?? []).slice(0, maxItems);
  const readmes = await mapWithConcurrency(repos, 4, fetchReadme);

  const items: CollectedItem[] = repos.map((repo, index) => {
    const readme = readmes[index] ?? "";
    const title = `${repo.full_name} · ${repo.description || "GitHub 高星项目"}`.slice(0, 240);
    const excerpt = `${repo.description ?? "暂无描述"} · ${repo.stargazers_count} stars · ${repo.language ?? "Unknown"} · ${repo.license?.spdx_id ?? "NOASSERTION"}`;
    return {
      externalId: `gh-${repo.id}`,
      title,
      url: repo.html_url,
      excerpt,
      author: repo.full_name.split("/")[0],
      publishedAt: new Date(repo.pushed_at),
      language: "en",
      rawMeta: {
        kind: "github",
        repoFullName: repo.full_name,
        repoUrl: repo.html_url,
        description: repo.description,
        stars: repo.stargazers_count,
        forks: repo.forks_count,
        language: repo.language,
        license: repo.license?.spdx_id ?? "NOASSERTION",
        pushedAt: repo.pushed_at,
        repoCreatedAt: repo.created_at,
        archived: repo.archived,
        topics: repo.topics ?? [],
        openIssues: repo.open_issues_count ?? 0,
        readmeExcerpt: readme,
        contentHash: contentHash(title, repo.html_url),
      },
    };
  });
  return { items, notes: `GitHub Search total ${data.total_count ?? 0}; collected ${items.length}` };
}

export function isGithubSearchEndpoint(endpoint: string) {
  return normalizeUrl(endpoint).length > 0;
}
