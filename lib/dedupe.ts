export interface ClusterComparable {
  title: string;
  url: string;
  publishedAt: Date | string;
  excerpt?: string;
}

const TRACKING_PARAMS = /^(utm_|spm|ref|ref_src|source|fbclid|gclid|mc_cid|mc_eid|igshid)/i;
const TITLE_NOISE = /^(breaking|update|exclusive|首发|快讯|突发|独家|重磅)\s*[:：|｜\-—]?\s*/i;

export function normalizeUrl(raw: string) {
  try {
    const url = new URL(raw.trim());
    url.hash = "";
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    url.protocol = "https:";
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    let pathname = url.pathname.replace(/\/+$/, "");
    if (!pathname) pathname = "/";
    url.pathname = pathname;
    return url.toString();
  } catch {
    return raw.trim().replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
  }
}

export function normalizeTitle(title: string) {
  return title
    .normalize("NFKC")
    .toLowerCase()
    .replace(TITLE_NOISE, "")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function titleTokens(title: string) {
  const normalized = normalizeTitle(title);
  const tokens = new Set<string>();
  const latin = normalized.match(/[a-z0-9][a-z0-9+#.-]*/g) ?? [];
  for (const token of latin) {
    if (token.length >= 2) tokens.add(`w:${token}`);
  }
  const cjkRuns = normalized.match(/[\p{Script=Han}]+/gu) ?? [];
  for (const run of cjkRuns) {
    const chars = Array.from(run);
    if (chars.length === 1) tokens.add(`c:${chars[0]}`);
    for (let i = 0; i < chars.length; i += 1) {
      tokens.add(`c:${chars[i]}`);
      if (i < chars.length - 1) tokens.add(`b:${chars[i]}${chars[i + 1]}`);
    }
  }
  return tokens;
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function titleSimilarity(a: string, b: string) {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length >= 12 && nb.length >= 12 && (na.includes(nb) || nb.includes(na))) return 0.86;
  return jaccardSimilarity(titleTokens(a), titleTokens(b));
}

function hoursBetween(a: Date | string, b: Date | string) {
  return Math.abs(new Date(a).getTime() - new Date(b).getTime()) / 3_600_000;
}

export function areLikelySame(
  a: ClusterComparable,
  b: ClusterComparable,
  options: { windowHours?: number; threshold?: number } = {},
) {
  const windowHours = options.windowHours ?? 72;
  const threshold = options.threshold ?? 0.56;
  if (normalizeUrl(a.url) === normalizeUrl(b.url)) return true;
  if (hoursBetween(a.publishedAt, b.publishedAt) > windowHours) return false;
  return titleSimilarity(a.title, b.title) >= threshold;
}

export function clusterKey(title: string) {
  return normalizeTitle(title).slice(0, 180) || "untitled";
}

export function contentHash(title: string, url: string) {
  const input = `${normalizeTitle(title)}|${normalizeUrl(url)}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
