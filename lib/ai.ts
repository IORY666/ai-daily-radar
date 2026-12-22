import { fetchWithTimeout } from "@/lib/collectors/types";
import { getIntegration } from "@/lib/settings";

export interface LlmEnrichment {
  title: string;
  oneLine: string;
  whyImportant: string;
  impact: string;
  nextStep: string;
  summary: string;
  tags: string[];
  difficulty: "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
  readingMinutes: number;
  credibility: "CONFIRMED" | "CREDIBLE" | "UNCONFIRMED" | "OPINION";
  impactScore: number;
  utilityScore: number;
  completenessScore: number;
  shouldPublish: boolean;
  reviewNote?: string;
  project?: {
    useCases: string;
    benefit?: string;
    audience: string;
    prerequisites: string;
    risks: string;
    quickStart: Array<{ title: string; detail: string; command?: string }>;
  };
  tip?: {
    scenario: string;
    steps: string[];
    promptExample: string;
    expectedOutcome: string;
    pitfalls: string[];
    practice: string;
  };
}

export interface DigestAiMeta {
  title: string;
  intro: string;
  oneLine: string;
  actionTitle: string;
  actionSteps: string[];
  actionMinutes: number;
  reviewQuestion: string;
}

export async function getLlmConfig() {
  const config = await getIntegration("LLM");
  if (!config.apiKey || !config.baseUrl || !config.model) return null;
  return { baseUrl: config.baseUrl.replace(/\/+$/, ""), apiKey: config.apiKey, model: config.model };
}

export async function isLlmConfigured() {
  return Boolean(await getLlmConfig());
}

export function extractJsonObject(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    const first = cleaned.indexOf("{");
    const last = cleaned.lastIndexOf("}");
    if (first >= 0 && last > first) {
      return JSON.parse(cleaned.slice(first, last + 1));
    }
    throw new Error("模型未返回合法 JSON");
  }
}

async function chatCompletion(messages: Array<{ role: "system" | "user"; content: string }>, options: { json?: boolean; maxTokens?: number } = {}) {
  const config = await getLlmConfig();
  if (!config) return null;
  const endpoint = config.baseUrl.endsWith("/chat/completions") ? config.baseUrl : `${config.baseUrl}/chat/completions`;
  const send = async (jsonMode: boolean) => {
    const body: Record<string, unknown> = {
      model: config.model,
      messages,
      temperature: 0.2,
      max_tokens: options.maxTokens ?? 1400,
    };
    if (jsonMode) body.response_format = { type: "json_object" };
    return fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify(body),
      },
      45_000,
    );
  };
  let response = await send(Boolean(options.json));
  if (!response.ok && options.json && [400, 422].includes(response.status)) {
    response = await send(false);
  }
  if (!response.ok) throw new Error(`LLM HTTP ${response.status}`);
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("模型返回为空");
  return content;
}

const SYSTEM_PROMPT = `你是「AI 每日雷达」的中文技术编辑。你只基于用户提供的标题、短摘要、元数据写卡片，不得补造事实、数字、链接、论文结论或项目功能。
要求：
1. 区分事实、分析和观点；证据不足时 credibility 只能填 UNCONFIRMED 或 OPINION，并在 reviewNote 说明。
2. 用克制、清晰、非营销号中文；一句话说明发生了什么，不要重复标题。
3. 输出严格 JSON，不要 Markdown。
4. 字段必须完整：title, oneLine, whyImportant, impact, nextStep, summary, tags(2-4个), difficulty(BEGINNER|INTERMEDIATE|ADVANCED), readingMinutes(3-15), credibility(CONFIRMED|CREDIBLE|UNCONFIRMED|OPINION), impactScore(0-100), utilityScore(0-100), completenessScore(0-100), shouldPublish(boolean), reviewNote(可选)。
5. 技术项目额外输出 project: {useCases, benefit, audience, prerequisites, risks, quickStart:[{title,detail,command?}]}；benefit 用一句话说明对用户的具体帮助或提效点，不能只写评分；命令只能来自 README 原文，不确定就不要写 command。
6. 技巧类额外输出 tip: {scenario, steps[], promptExample, expectedOutcome, pitfalls[], practice}，必须能在 5-15 分钟内尝试。`;

export async function enrichWithLlm(input: {
  title: string;
  excerpt: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: Date | string;
  typeHint: "EVENT" | "PROJECT" | "TIP";
  rawMeta?: Record<string, unknown>;
  userLevel?: string;
  explainDepth?: string;
}): Promise<LlmEnrichment | null> {
  const context = {
    title: input.title,
    excerpt: input.excerpt.slice(0, 1800),
    sourceName: input.sourceName,
    sourceUrl: input.sourceUrl,
    publishedAt: new Date(input.publishedAt).toISOString(),
    typeHint: input.typeHint,
    readerLevel: input.userLevel ?? "INTERMEDIATE",
    explainDepth: input.explainDepth ?? "BALANCED",
    metadata: input.rawMeta ?? {},
  };
  const content = await chatCompletion(
    [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: `请把以下材料整理为中文结构化卡片：\n${JSON.stringify(context)}` },
    ],
    { json: true, maxTokens: 1800 },
  );
  if (!content) return null;
  const parsed = extractJsonObject(content) as Partial<LlmEnrichment>;
  if (!parsed.title || !parsed.oneLine || !parsed.whyImportant || !parsed.nextStep) {
    throw new Error("LLM 返回缺少必填字段");
  }
  return {
    title: String(parsed.title).slice(0, 120),
    oneLine: String(parsed.oneLine).slice(0, 240),
    whyImportant: String(parsed.whyImportant).slice(0, 500),
    impact: String(parsed.impact ?? "暂无足够信息判断具体影响。").slice(0, 500),
    nextStep: String(parsed.nextStep).slice(0, 500),
    summary: String(parsed.summary ?? parsed.oneLine).slice(0, 1800),
    tags: Array.isArray(parsed.tags) ? parsed.tags.map(String).slice(0, 4) : ["AI"],
    difficulty: ["BEGINNER", "INTERMEDIATE", "ADVANCED"].includes(String(parsed.difficulty))
      ? (parsed.difficulty as LlmEnrichment["difficulty"])
      : "INTERMEDIATE",
    readingMinutes: Math.min(15, Math.max(3, Number(parsed.readingMinutes) || 5)),
    credibility: ["CONFIRMED", "CREDIBLE", "UNCONFIRMED", "OPINION"].includes(String(parsed.credibility))
      ? (parsed.credibility as LlmEnrichment["credibility"])
      : "CREDIBLE",
    impactScore: Math.min(100, Math.max(0, Number(parsed.impactScore) || 60)),
    utilityScore: Math.min(100, Math.max(0, Number(parsed.utilityScore) || 60)),
    completenessScore: Math.min(100, Math.max(0, Number(parsed.completenessScore) || 60)),
    shouldPublish: parsed.shouldPublish !== false,
    reviewNote: parsed.reviewNote ? String(parsed.reviewNote).slice(0, 300) : undefined,
    project: parsed.project,
    tip: parsed.tip,
  };
}

export async function generateDigestMetaWithLlm(input: {
  date: string;
  topics: string[];
  items: Array<{ title: string; oneLine: string; type: string }>;
}): Promise<DigestAiMeta | null> {
  const content = await chatCompletion(
    [
      {
        role: "system",
        content:
          "你是 AI 每日雷达主编。仅基于给定条目写日报元信息，不添加未出现的事实。输出严格 JSON：title, intro, oneLine, actionTitle, actionSteps(string[]), actionMinutes(5-10), reviewQuestion。中文、克制、具体。",
      },
      { role: "user", content: JSON.stringify(input) },
    ],
    { json: true, maxTokens: 900 },
  );
  if (!content) return null;
  const parsed = extractJsonObject(content) as Partial<DigestAiMeta>;
  if (!parsed.title || !parsed.oneLine || !parsed.actionTitle) return null;
  return {
    title: String(parsed.title).slice(0, 80),
    intro: String(parsed.intro ?? "").slice(0, 600),
    oneLine: String(parsed.oneLine).slice(0, 240),
    actionTitle: String(parsed.actionTitle).slice(0, 100),
    actionSteps: Array.isArray(parsed.actionSteps) ? parsed.actionSteps.map(String).slice(0, 4) : [],
    actionMinutes: Math.min(10, Math.max(5, Number(parsed.actionMinutes) || 8)),
    reviewQuestion: String(parsed.reviewQuestion ?? "今天哪条变化最可能影响你的工作流？").slice(0, 240),
  };
}
