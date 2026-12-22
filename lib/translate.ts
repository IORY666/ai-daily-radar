import { createHash } from "node:crypto";
import { fetchWithTimeout } from "@/lib/collectors/types";
import { prisma } from "@/lib/db";

const PROVIDER = "mymemory";
const SOURCE_LANG = "en";
const TARGET_LANG = "zh-CN";
const DEFAULT_CHUNK_CHARS = 420;

interface MyMemoryResponse {
  responseData?: { translatedText?: string };
  responseStatus?: number | string;
  quotaFinished?: boolean;
}

function cacheKey(text: string) {
  return createHash("sha256").update(`${PROVIDER}|${SOURCE_LANG}|${TARGET_LANG}|${text}`).digest("hex");
}

export function hasTranslatableEnglish(text: string) {
  if (!text || /[\u3400-\u9fff]/.test(text)) return false;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  return latin >= 6;
}

function decodeEntities(value: string) {
  return value
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

/** Keep common AI/developer vocabulary natural after generic machine translation. */
export function polishChineseTranslation(value: string) {
  return value
    .replace(/原生于代理/g, "智能体原生")
    .replace(/代理型/g, "智能体型")
    .replace(/编码代理/g, "编程智能体")
    .replace(/人工智能代理/g, "AI 智能体")
    .replace(/AI\s*代理/g, "AI 智能体")
    .replace(/代理(?!服务器|设置|模式|协议|地址)/g, "智能体")
    .replace(/开放源代码/g, "开源")
    .replace(/存储库/g, "仓库")
    .replace(/\s+([，。；：！？、])/g, "$1")
    .replace(/([，。；：！？、])\s+/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function splitText(text: string, maxChars: number) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized ? [normalized] : [];
  const chunks: string[] = [];
  let remaining = normalized;
  while (remaining.length > maxChars) {
    const window = remaining.slice(0, maxChars + 1);
    let splitAt = Math.max(window.lastIndexOf(". "), window.lastIndexOf("! "), window.lastIndexOf("? "), window.lastIndexOf("; "));
    if (splitAt < maxChars * 0.45) splitAt = window.lastIndexOf(" ");
    if (splitAt < maxChars * 0.25) splitAt = maxChars;
    const includeSeparator = splitAt < maxChars && /[.!?;]/.test(window[splitAt] ?? "");
    chunks.push(remaining.slice(0, splitAt + (includeSeparator ? 1 : 0)).trim());
    remaining = remaining.slice(splitAt === maxChars ? maxChars : splitAt + 1).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks.filter(Boolean);
}

async function translateChunk(chunk: string): Promise<string | null> {
  const key = cacheKey(chunk);
  const cached = await prisma.translationCache.findUnique({ where: { cacheKey: key } });
  if (cached?.translatedText) return cached.translatedText;

  const params = new URLSearchParams({ q: chunk, langpair: `${SOURCE_LANG}|${TARGET_LANG}` });
  if (process.env.MYMEMORY_EMAIL) params.set("de", process.env.MYMEMORY_EMAIL);
  const endpoint = `https://api.mymemory.translated.net/get?${params.toString()}`;
  try {
    const response = await fetchWithTimeout(endpoint, { headers: { Accept: "application/json" } }, 15_000);
    if (!response.ok) return null;
    const data = (await response.json()) as MyMemoryResponse;
    const status = Number(data.responseStatus ?? 200);
    const translated = decodeEntities(String(data.responseData?.translatedText ?? "")).replace(/\s+/g, " ").trim();
    if (status !== 200 || data.quotaFinished || !translated || /MYMEMORY WARNING/i.test(translated)) return null;
    const polished = polishChineseTranslation(translated);
    if (!polished) return null;
    await prisma.translationCache.upsert({
      where: { cacheKey: key },
      create: {
        cacheKey: key,
        provider: PROVIDER,
        sourceLang: SOURCE_LANG,
        targetLang: TARGET_LANG,
        sourceText: chunk,
        translatedText: polished,
      },
      update: { translatedText: polished },
    });
    return polished;
  } catch (error) {
    console.warn("[translate] provider request failed", { name: error instanceof Error ? error.name : typeof error });
    return null;
  }
}

/**
 * Translate an English description to Chinese using the key-free MyMemory
 * provider, with database caching and graceful null fallback.
 */
export async function translateToChinese(text: string, options: { maxChars?: number } = {}): Promise<string | null> {
  if (!hasTranslatableEnglish(text)) return text.trim() || null;
  if (process.env.TRANSLATION_ENABLED === "false") return null;
  const chunks = splitText(text, Math.min(480, Math.max(120, options.maxChars ?? DEFAULT_CHUNK_CHARS)));
  const translated: string[] = [];
  for (let index = 0; index < chunks.length; index += 1) {
    const result = await translateChunk(chunks[index]);
    if (!result) return null;
    translated.push(result);
    if (index < chunks.length - 1) await new Promise((resolve) => setTimeout(resolve, 120));
  }
  return polishChineseTranslation(translated.join(" "));
}
