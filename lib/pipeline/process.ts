import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { areLikelySame, clusterKey, contentHash, normalizeUrl } from "@/lib/dedupe";
import { enrichWithLlm } from "@/lib/ai";
import {
  calculateGrowth,
  computeActivityScore,
  computeDocsScore,
  computeHealthScore,
  computeUtilityScore,
  deriveProjectBenefit,
  DEFAULT_PROJECT_CRITERIA,
  extractQuickStart,
  qualifyProject,
  readmeSignals,
  type ProjectCandidate,
} from "@/lib/projects";
import {
  calculateBaseScore,
  freshnessScore,
  parsePreferenceSignals,
  personalizedScore,
  topicMatchScore,
  type FeedbackSignal,
} from "@/lib/ranking";
import { getDateKey, parseJson, truncate } from "@/lib/utils";
import { translateToChinese } from "@/lib/translate";
import { isDemoMode } from "@/lib/settings";
import type { CollectedItem } from "@/lib/collectors/types";

type SourceLike = Prisma.SourceGetPayload<object>;

export interface BuildContentResult {
  skipped: boolean;
  contentId?: string | null;
  existed?: boolean;
  reasons?: string[];
  growthBaseline?: boolean;
}

export async function upsertRawItemAndCluster(source: SourceLike, item: CollectedItem) {
  const existing = await prisma.rawItem.findUnique({
    where: { sourceId_externalId: { sourceId: source.id, externalId: item.externalId } },
  });
  if (existing) return { clusterId: existing.clusterId, rawCreated: false, clusterCreated: false };

  const canonicalUrl = normalizeUrl(item.url);
  const publishedAt = item.publishedAt ?? new Date();
  const windowStart = new Date(publishedAt.getTime() - 72 * 3_600_000);
  const windowEnd = new Date(publishedAt.getTime() + 72 * 3_600_000);
  const candidates = await prisma.storyCluster.findMany({
    where: {
      status: "ACTIVE",
      lastSeenAt: { gte: windowStart, lte: windowEnd },
    },
    include: { rawItems: true },
    orderBy: { lastSeenAt: "desc" },
    take: 80,
  });

  let matched = candidates.find((cluster) =>
    areLikelySame(
      { title: item.title, url: item.url, publishedAt },
      { title: cluster.canonicalTitle, url: cluster.canonicalUrl, publishedAt: cluster.lastSeenAt },
    ),
  );

  let clusterCreated = false;
  if (!matched) {
    matched = await prisma.storyCluster.create({
      data: {
        canonicalTitle: item.title,
        normalizedKey: clusterKey(item.title),
        canonicalUrl,
        sourceCount: 1,
        firstSeenAt: publishedAt,
        lastSeenAt: publishedAt,
        confidence: source.isOfficial ? "CONFIRMED" : "CREDIBLE",
      },
      include: { rawItems: true },
    });
    clusterCreated = true;
  } else {
    const hasSource = matched.rawItems.some((raw) => raw.sourceId === source.id);
    await prisma.storyCluster.update({
      where: { id: matched.id },
      data: {
        sourceCount: hasSource ? matched.sourceCount : matched.sourceCount + 1,
        lastSeenAt: new Date(),
        confidence: !hasSource && matched.sourceCount >= 1 ? "CONFIRMED" : matched.confidence,
      },
    });
  }

  await prisma.rawItem.create({
    data: {
      sourceId: source.id,
      externalId: item.externalId,
      url: item.url,
      canonicalUrl,
      title: item.title,
      titleNormalized: clusterKey(item.title),
      excerpt: item.excerpt.slice(0, 1600),
      author: item.author ?? null,
      publishedAt,
      language: item.language ?? "en",
      contentHash: contentHash(item.title, item.url),
      rawMetaJson: JSON.stringify(item.rawMeta ?? {}),
      isDemo: source.isDemo,
      clusterId: matched.id,
    },
  });
  return { clusterId: matched.id, rawCreated: true, clusterCreated };
}

function mapRepoTopics(topics: string[] = []) {
  const map: Record<string, string> = {
    llm: "大模型",
    "large-language-model": "大模型",
    agent: "Agent",
    "ai-agents": "Agent",
    rag: "RAG",
    "retrieval-augmented-generation": "RAG",
    multimodal: "多模态",
    "computer-vision": "多模态",
    coding: "编程",
    "developer-tools": "编程",
    "machine-learning": "大模型",
    "deep-learning": "大模型",
    embedding: "RAG",
    embeddings: "RAG",
  };
  const tags = new Set<string>(["开源项目", "项目"]);
  for (const topic of topics) {
    const key = topic.toLowerCase();
    if (map[key]) tags.add(map[key]);
  }
  return [...tags].slice(0, 4);
}

async function buildProjectContent(
  cluster: Prisma.StoryClusterGetPayload<{ include: { rawItems: { include: { source: true } } } }>,
  primary: Prisma.RawItemGetPayload<{ include: { source: true } }>,
  base: { trustScore: number; difficulty: string; publishedAt: Date; sourceNames: string[] },
) {
  const meta = parseJson<Record<string, unknown>>(primary.rawMetaJson, {});
  const repoFullName = String(meta.repoFullName ?? "");
  if (!repoFullName) return { skipped: true, contentId: null, existed: false, reasons: ["缺少 GitHub 仓库元数据"] };
  const stars = Number(meta.stars ?? 0);
  const todayKey = getDateKey(new Date(), "UTC");
  const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000);
  const baseline = await prisma.projectSnapshot.findFirst({
    where: { repoFullName, capturedAt: { lte: sevenDaysAgo } },
    orderBy: { capturedAt: "desc" },
  });
  const { growth7d, baselineEstablished } = calculateGrowth(stars, baseline?.stars);
  await prisma.projectSnapshot.upsert({
    where: { repoFullName_snapshotDate: { repoFullName, snapshotDate: todayKey } },
    create: { repoFullName, snapshotDate: todayKey, stars },
    update: { stars, capturedAt: new Date() },
  });

  const readme = String(meta.readmeExcerpt ?? "");
  const candidate: ProjectCandidate = {
    repoFullName,
    repoUrl: String(meta.repoUrl ?? primary.url),
    description: (meta.description as string | null) ?? primary.excerpt,
    stars,
    growth7d,
    forks: Number(meta.forks ?? 0),
    language: (meta.language as string | null) ?? null,
    license: (meta.license as string | null) ?? "NOASSERTION",
    pushedAt: (meta.pushedAt as string | null) ?? primary.publishedAt,
    repoCreatedAt: (meta.repoCreatedAt as string | null) ?? null,
    archived: Boolean(meta.archived),
    readme,
    topics: Array.isArray(meta.topics) ? meta.topics.map(String) : [],
    openIssues: Number(meta.openIssues ?? 0),
  };

  const demoUser = await prisma.user.findUnique({ where: { id: "usr_demo" }, include: { preference: true } });
  const topics = parseJson<string[]>(demoUser?.preference?.topicsJson, []);
  const qualification = qualifyProject(candidate, DEFAULT_PROJECT_CRITERIA, { topics });
  if (!qualification.eligible) {
    await prisma.storyCluster.update({ where: { id: cluster.id }, data: { status: "REJECTED" } });
    return { skipped: true, reasons: qualification.reasons, growthBaseline: baselineEstablished };
  }

  let ai = null;
  try {
    ai = await enrichWithLlm({
      title: repoFullName,
      excerpt: `${candidate.description ?? ""}\nREADME 节选：${readme.slice(0, 1400)}`,
      sourceName: primary.source.name,
      sourceUrl: candidate.repoUrl,
      publishedAt: base.publishedAt,
      typeHint: "PROJECT",
      rawMeta: { ...meta, readmeExcerpt: undefined },
      userLevel: demoUser?.preference?.level,
      explainDepth: demoUser?.preference?.explainDepth,
    });
  } catch (error) {
    console.error("LLM project enrichment failed:", error instanceof Error ? error.message : "unknown");
  }

  const originalDescription = candidate.description?.trim() || "";
  const translatedDescription = !ai && originalDescription ? await translateToChinese(originalDescription, { maxChars: 400 }) : null;
  const chineseDescription = translatedDescription || originalDescription || "一个值得动手试用的开源 AI 项目";
  const shortDescription = truncate(chineseDescription, 72);
  const oneLineDescription = truncate(chineseDescription, 180);

  const tags = mapRepoTopics(candidate.topics);
  const llmBenefit = typeof ai?.project?.benefit === "string" ? ai.project.benefit.trim().slice(0, 400) : "";
  const benefit = llmBenefit || deriveProjectBenefit({ topics: candidate.topics, description: chineseDescription });
  const quickStart = ai?.project?.quickStart?.length ? ai.project.quickStart.slice(0, 3) : extractQuickStart(readme);
  const docsScore = computeDocsScore(readme);
  const activityScore = computeActivityScore({ pushedAt: candidate.pushedAt, growth7d, stars: candidate.stars }, new Date());
  const utilityScore = computeUtilityScore(candidate, readme);
  const healthScore = computeHealthScore(candidate, readme, new Date());
  const signals = readmeSignals(readme);
  const completeness = Math.round((docsScore * 0.6 + (candidate.description ? 20 : 0) + (signals.hasExamples ? 10 : 0) + Math.min(10, readme.length / 800)));
  const freshness = freshnessScore(base.publishedAt);
  const needsReview = !baselineEstablished && growth7d === 0;
  const finalBase = calculateBaseScore({
    trustScore: base.trustScore,
    impactScore: Math.round((qualification.scores.rankScore + utilityScore) / 2),
    freshnessScore: freshness,
    topicMatch: qualification.scores.topicMatch,
    sourceCount: cluster.sourceCount,
    completenessScore: Math.min(100, completeness || 60),
    utilityScore,
  });

  const content = await prisma.contentItem.create({
    data: {
      clusterId: cluster.id,
      type: "PROJECT",
      title: ai?.title || `${repoFullName}：${shortDescription}`,
      originalTitle: originalDescription || repoFullName,
      oneLine: ai?.oneLine || oneLineDescription,
      whyImportant: ai?.whyImportant || benefit,
      impact: ai?.impact || "可能减少原型搭建、检索增强或模型调用的工程成本；实际效果取决于你的数据、部署环境和维护投入。",
      nextStep: ai?.nextStep || (quickStart[0]?.detail ?? "先阅读 README 的安装章节，再运行最小示例。"),
      summary: ai?.summary || `${chineseDescription}\n\n${translatedDescription ? "中文描述由机器翻译生成，原文与仓库内容请以 GitHub 为准；" : ""}筛选依据：${stars} Star${baselineEstablished ? `，7 日新增 ${growth7d}` : "，7 日增长基线建立中"}；最近提交 ${new Date(candidate.pushedAt ?? Date.now()).toLocaleDateString("zh-CN")}；许可证 ${candidate.license}。`,
      sourceName: primary.source.name,
      sourceUrl: candidate.repoUrl,
      sourceNamesJson: JSON.stringify(base.sourceNames),
      publishedAt: base.publishedAt,
      credibility: ai?.credibility ?? (candidate.license === "NOASSERTION" ? "UNCONFIRMED" : "CONFIRMED"),
      difficulty: ai?.difficulty ?? "INTERMEDIATE",
      readingMinutes: ai?.readingMinutes ?? 8,
      tagsJson: JSON.stringify(tags),
      detailsJson: JSON.stringify({ kind: "project", growthBaseline: baselineEstablished }),
      impactScore: Math.round((qualification.scores.rankScore + utilityScore) / 2),
      utilityScore,
      trustScore: base.trustScore,
      completenessScore: Math.min(100, completeness || 60),
      freshnessScore: freshness,
      baseScore: finalBase,
      finalScore: finalBase,
      aiModel: ai ? (await getLlmModelName()) : translatedDescription ? "rule-based+mt" : "rule-based",
      aiGeneratedAt: ai ? new Date() : null,
      needsReview,
      reviewNote: needsReview ? "首次采集，7 日 Star 增长基线已建立但仍需满 7 天才能计算。" : ai?.reviewNote ?? null,
      projectProfile: {
        create: {
          repoFullName,
          repoUrl: candidate.repoUrl,
          stars,
          growth7d,
          forks: candidate.forks ?? 0,
          language: candidate.language ?? null,
          license: candidate.license ?? "NOASSERTION",
          pushedAt: candidate.pushedAt ? new Date(candidate.pushedAt) : null,
          repoCreatedAt: candidate.repoCreatedAt ? new Date(candidate.repoCreatedAt) : null,
          archived: candidate.archived ?? false,
          topicsJson: JSON.stringify(candidate.topics ?? []),
          useCases: ai?.project?.useCases || translatedDescription || originalDescription || "请阅读 README 中的示例场景。",
          benefit,
          audience: ai?.project?.audience || "希望把 AI 能力接入现有工作流的开发者与产品团队",
          quickStartJson: JSON.stringify(quickStart),
          prerequisites: ai?.project?.prerequisites || "需要准备 README 所列运行环境；如涉及模型 API、GPU 或第三方账号，请先确认成本与权限。",
          risks: ai?.project?.risks || "快速迭代项目可能存在 API 变更；请核对许可证义务，并在隔离环境评估安全与成本。",
          docsScore,
          activityScore,
          utilityScore,
          healthScore,
          rankScore: qualification.scores.rankScore,
          readmeLength: readme.length,
          hasExamples: signals.hasExamples,
          hasInstall: signals.hasInstall,
          hasLicense: candidate.license !== "NOASSERTION",
        },
      },
    },
  });
  return { skipped: false, contentId: content.id, growthBaseline: baselineEstablished };
}

async function getLlmModelName() {
  const { getLlmConfig } = await import("@/lib/ai");
  return (await getLlmConfig())?.model ?? "llm";
}

function inferType(primary: Prisma.RawItemGetPayload<{ include: { source: true } }>) {
  const meta = parseJson<Record<string, unknown>>(primary.rawMetaJson, {});
  if (meta.kind === "github") return "PROJECT";
  if (meta.kind === "tip" || primary.source.category.includes("技巧")) return "TIP";
  return "EVENT";
}

export async function buildContentFromCluster(clusterId: string): Promise<BuildContentResult> {
  const existing = await prisma.contentItem.findUnique({ where: { clusterId }, include: { projectProfile: true } });
  if (existing) return { skipped: false, contentId: existing.id, existed: true };
  const cluster = await prisma.storyCluster.findUnique({
    where: { id: clusterId },
    include: { rawItems: { include: { source: true }, orderBy: { publishedAt: "asc" } } },
  });
  if (!cluster || !cluster.rawItems.length || cluster.status !== "ACTIVE") return { skipped: true, contentId: null, existed: false };
  const primary = [...cluster.rawItems].sort((a, b) => b.source.trustWeight - a.source.trustWeight)[0];
  const sourceNames = [...new Set(cluster.rawItems.map((raw) => raw.source.name))];
  const trustScore = Math.min(100, Math.round(Math.max(...cluster.rawItems.map((raw) => raw.source.trustWeight * 100)) + Math.min(12, (sourceNames.length - 1) * 6)));
  const publishedAt = cluster.rawItems[0].publishedAt;
  const base = { trustScore, difficulty: "INTERMEDIATE", publishedAt, sourceNames };
  const type = inferType(primary);
  if (type === "PROJECT") {
    return buildProjectContent(cluster, primary, base);
  }

  const meta = parseJson<Record<string, unknown>>(primary.rawMetaJson, {});
  const demoUser = await prisma.user.findUnique({ where: { id: "usr_demo" }, include: { preference: true } });
  let ai = null;
  let aiError: string | null = null;
  try {
    ai = await enrichWithLlm({
      title: primary.title,
      excerpt: primary.excerpt,
      sourceName: primary.source.name,
      sourceUrl: primary.url,
      publishedAt,
      typeHint: type === "TIP" ? "TIP" : "EVENT",
      rawMeta: meta,
      userLevel: demoUser?.preference?.level,
      explainDepth: demoUser?.preference?.explainDepth,
    });
  } catch (error) {
    aiError = error instanceof Error ? error.message : "LLM failed";
    console.error("LLM enrichment failed:", aiError);
  }

  const lowEvidence = /(rumou?r|reportedly|unconfirmed|allegedly|传闻|据传|网传|疑似|未经证实)/i.test(`${primary.title} ${primary.excerpt}`);
  const tags = [primary.source.category, type === "TIP" ? "实用技巧" : "AI 动态", sourceNames.length > 1 ? "多源印证" : ""].filter(Boolean);
  const freshness = freshnessScore(publishedAt);
  const impactScore = ai?.impactScore ?? (primary.source.isOfficial ? 68 : primary.source.trustWeight >= 0.85 ? 62 : 52);
  const utilityScore = ai?.utilityScore ?? (type === "TIP" ? 78 : 48);
  const completenessScore = ai?.completenessScore ?? (primary.excerpt.length >= 140 ? 72 : primary.excerpt.length >= 50 ? 58 : 42);
  const credibility = ai?.credibility ?? (lowEvidence ? "UNCONFIRMED" : primary.source.isOfficial ? "CONFIRMED" : sourceNames.length >= 2 ? "CONFIRMED" : "CREDIBLE");
  const needsReview = !ai || credibility === "UNCONFIRMED" || credibility === "OPINION" || priorityLow(primary.source.trustWeight);
  const baseScore = calculateBaseScore({
    trustScore,
    impactScore,
    freshnessScore: freshness,
    topicMatch: topicMatchScore(tags, parseJson<string[]>(demoUser?.preference?.topicsJson, [])),
    sourceCount: cluster.sourceCount,
    completenessScore,
    utilityScore,
  });

  const fallback = {
    title: primary.title,
    oneLine: primary.excerpt ? primary.excerpt.slice(0, 170) : `${primary.source.name} 发布了一条新动态，点击查看原文与证据。`,
    whyImportant: `当前为${ai ? " AI 解读" : "规则摘要"}：来自${primary.source.isOfficial ? "官方/高可信来源" : primary.source.name}${sourceNames.length > 1 ? `，已有 ${sourceNames.length} 个来源相互印证` : ""}；尚未生成深度影响分析。`,
    impact: "具体影响需要结合原文与你关注的场景判断；在确认关键事实前，不建议据此做高成本决策。",
    nextStep: "打开原文核对发布主体、日期和关键数字，再判断是否与你的工作流相关。",
    summary: primary.excerpt || "该来源仅提供标题与链接，未提供足够摘要。系统未编造正文，请打开原文阅读。",
  };
  const details =
    ai?.tip
      ? { kind: "tip", ...ai.tip, minutes: ai.readingMinutes }
      : type === "TIP"
        ? {
            kind: "tip",
            scenario: "请先阅读原文确认适用前提；系统不会在缺少材料时补造步骤。",
            steps: ["核对原文的操作前提与工具版本", "在隔离环境按原文复现最小示例", "记录结果、成本与不适合的场景"],
            promptExample: "",
            expectedOutcome: "完成一次可复现的小练习，并知道下一步是否值得投入。",
            pitfalls: ["不要把示例提示词直接用于包含敏感数据的场景", "注意第三方 API 成本与速率限制"],
            practice: "把步骤压缩成一张 3 行检查清单，明天复盘是否真的节省了时间。",
            minutes: 8,
          }
        : { kind: "event" };

  const content = await prisma.contentItem.create({
    data: {
      clusterId: cluster.id,
      type,
      title: ai?.title || fallback.title,
      originalTitle: primary.title,
      oneLine: ai?.oneLine || fallback.oneLine,
      whyImportant: ai?.whyImportant || fallback.whyImportant,
      impact: ai?.impact || fallback.impact,
      nextStep: ai?.nextStep || fallback.nextStep,
      summary: ai?.summary || fallback.summary,
      sourceName: primary.source.name,
      sourceUrl: primary.url,
      sourceNamesJson: JSON.stringify(sourceNames),
      publishedAt,
      credibility,
      difficulty: ai?.difficulty ?? "INTERMEDIATE",
      readingMinutes: ai?.readingMinutes ?? 5,
      tagsJson: JSON.stringify(ai?.tags?.length ? ai.tags : tags.slice(0, 4)),
      detailsJson: JSON.stringify(details),
      impactScore,
      utilityScore,
      trustScore,
      completenessScore,
      freshnessScore: freshness,
      baseScore,
      finalScore: baseScore,
      aiModel: ai ? await getLlmModelName() : "rule-based",
      aiGeneratedAt: ai ? new Date() : null,
      status: ai && ai.shouldPublish !== false ? "PUBLISHED" : "PENDING",
      needsReview,
      reviewNote: ai?.reviewNote || (aiError ? `AI 解读失败，已降级为规则摘要：${aiError}` : !ai ? "未配置 LLM，当前为规则摘要，等待 AI 解读。" : lowEvidence ? "检测到传闻/未证实措辞，请人工确认。" : null),
    },
  });
  return { skipped: false, contentId: content.id, existed: false, growthBaseline: true };
}

function priorityLow(trustWeight: number) {
  return trustWeight < 0.7;
}

export async function recalculateContentScores(userId: string, options: { demoMode?: boolean } = {}) {
  const demoMode = options.demoMode ?? (await isDemoMode());
  const [pref, feedbackRows, items] = await Promise.all([
    prisma.userPreference.findUnique({ where: { userId } }),
    prisma.feedback.findMany({
      where: {
        userId,
        OR: [{ contentItemId: null }, { contentItem: { isDemo: demoMode } }],
      },
      include: { contentItem: { select: { tagsJson: true, type: true } } },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
    prisma.contentItem.findMany({ where: { status: "PUBLISHED", hidden: false, isDemo: demoMode } }),
  ]);
  if (!pref) return 0;
  const signals = parsePreferenceSignals(pref);
  const feedbacks: FeedbackSignal[] = feedbackRows.map((row) => ({
    contentItemId: row.contentItemId,
    type: row.type,
    value: row.value,
    createdAt: row.createdAt,
    tags: row.contentItem ? parseJson<string[]>(row.contentItem.tagsJson, []) : [],
    contentType: row.contentItem?.type,
  }));
  let updated = 0;
  const updates: Prisma.PrismaPromise<unknown>[] = [];
  for (const item of items) {
    const tags = parseJson<string[]>(item.tagsJson, []);
    const topicMatch = topicMatchScore(tags, signals.topics);
    const base = calculateBaseScore({
      trustScore: item.trustScore,
      impactScore: item.impactScore,
      freshnessScore: freshnessScore(item.publishedAt),
      topicMatch,
      sourceCount: parseJson<string[]>(item.sourceNamesJson, []).length || 1,
      completenessScore: item.completenessScore,
      utilityScore: item.utilityScore,
    });
    const ranked = { ...item, tags, baseScore: base };
    const finalScore = personalizedScore(
      { ...ranked, baseScore: base, tags, publishedAt: item.publishedAt },
      signals,
      feedbacks,
    );
    const fbDelta = Number((finalScore - base).toFixed(2));
    if (Math.abs(item.baseScore - base) > 0.01 || Math.abs(item.finalScore - finalScore) > 0.01) {
      updates.push(
        prisma.contentItem.update({
          where: { id: item.id },
          data: { baseScore: base, finalScore, freshnessScore: freshnessScore(item.publishedAt), feedbackScore: fbDelta },
        }),
      );
      updated += 1;
    }
  }
  // Batch updates to avoid one round-trip per item while keeping transactions bounded.
  for (let offset = 0; offset < updates.length; offset += 50) {
    await prisma.$transaction(updates.slice(offset, offset + 50));
  }
  return updated;
}
