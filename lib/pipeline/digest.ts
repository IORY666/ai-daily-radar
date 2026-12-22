import { prisma } from "@/lib/db";
import { generateDigestMetaWithLlm, isLlmConfigured } from "@/lib/ai";
import { parsePreferenceSignals, rankForUser, selectDigestSections, type FeedbackSignal } from "@/lib/ranking";
import { findDueDigests, deliverDigest } from "@/lib/pipeline/push";
import { getDateKey, parseJson } from "@/lib/utils";
import { isDemoMode, setSetting } from "@/lib/settings";
import type { TipDetails } from "@/lib/types";

function formatDateLabel(dateKey: string) {
  const date = new Date(`${dateKey}T04:00:00Z`);
  return new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" }).format(date);
}

export async function generateDigestForUser(
  userId: string,
  options: { digestDate?: string; force?: boolean; now?: Date } = {},
) {
  const now = options.now ?? new Date();
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { preference: true } });
  if (!user?.preference) throw new Error("用户或偏好不存在");
  const pref = user.preference;
  const digestDate = options.digestDate ?? getDateKey(now, pref.timezone);
  const existing = await prisma.dailyDigest.findUnique({ where: { userId_digestDate: { userId, digestDate } } });
  if (existing && !options.force) return { digestId: existing.id, created: false, total: await prisma.digestItem.count({ where: { digestId: existing.id } }) };

  const demoMode = await isDemoMode();
  const contents = await prisma.contentItem.findMany({
    where: { status: "PUBLISHED", hidden: false, isDemo: demoMode },
    include: { projectProfile: true, cluster: { include: { rawItems: true } } },
  });
  if (contents.length < 3) throw new Error("当前可用的已发布内容不足 3 条，无法生成日报");

  const feedbackRows = await prisma.feedback.findMany({
    where: { userId },
    include: { contentItem: { select: { tagsJson: true, type: true } } },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  const feedbacks: FeedbackSignal[] = feedbackRows.map((row) => ({
    contentItemId: row.contentItemId,
    type: row.type,
    value: row.value,
    createdAt: row.createdAt,
    tags: row.contentItem ? parseJson<string[]>(row.contentItem.tagsJson, []) : [],
    contentType: row.contentItem?.type,
  }));
  const signals = parsePreferenceSignals(pref);
  const rankable = contents.map((item) => ({
    id: item.id,
    type: item.type,
    tags: parseJson<string[]>(item.tagsJson, []),
    impactScore: item.impactScore,
    utilityScore: item.utilityScore,
    trustScore: item.trustScore,
    completenessScore: item.completenessScore,
    freshnessScore: item.freshnessScore,
    baseScore: item.baseScore,
    feedbackScore: item.feedbackScore,
    publishedAt: item.publishedAt,
  }));
  const ranked = rankForUser(rankable, signals, feedbacks, now);
  const byId = new Map(contents.map((item) => [item.id, item]));
  const rankedContents = ranked.map((r) => { const original = byId.get(r.id); return { ...original!, tags: r.tags, finalScore: r.finalScore, topicMatch: r.topicMatch }; }).filter((item) => Boolean(item.id));

  const factor = Math.min(1.25, Math.max(0.56, pref.readingMinutes / 15));
  const limits = {
    mustRead: Math.max(2, Math.round(3 * factor)),
    events: Math.max(2, Math.round(3 * factor)),
    projects: Math.max(2, Math.round(3 * factor)),
    tips: Math.max(2, Math.round(3 * factor)),
  };
  const selection = selectDigestSections(rankedContents, limits);
  const orderedSections: Array<{ section: "MUST_READ" | "EVENT" | "PROJECT" | "TIP"; items: typeof rankedContents }> = [
    { section: "MUST_READ", items: selection.mustRead },
    { section: "EVENT", items: selection.events },
    { section: "PROJECT", items: selection.projects },
    { section: "TIP", items: selection.tips },
  ];
  const allSelected = orderedSections.flatMap((group) => group.items);
  if (!allSelected.length) throw new Error("没有通过筛选的内容");

  const top = allSelected[0];
  const totalMinutes = Math.min(20, Math.max(8, pref.readingMinutes));
  const sourceNames = [...new Set(allSelected.map((item) => item.sourceName))];
  const rawCount = allSelected.reduce((sum, item) => sum + item.cluster.rawItems.length, 0);
  const dateLabel = formatDateLabel(digestDate);
  const topTags = parseJson<string[]>(top.tagsJson, []).filter((tag) => !["AI 动态", "多源印证", "项目", "实用技巧"].includes(tag)).slice(0, 3);
  const fallbackOneLine = `今天值得记住的主线是「${topTags.join(" × ") || "AI 落地"}」：${top.oneLine}`.slice(0, 240);
  const fallbackAction = buildFallbackAction(selection.tips[0] ?? selection.mustRead.find((item) => item.type === "TIP") ?? selection.projects[0] ?? top);

  let aiMeta = null;
  if (await isLlmConfigured()) {
    try {
      aiMeta = await generateDigestMetaWithLlm({
        date: digestDate,
        topics: signals.topics,
        items: allSelected.map((item) => ({ title: item.title, oneLine: item.oneLine, type: item.type })),
      });
    } catch (error) {
      console.error("Digest meta generation failed:", error instanceof Error ? error.message : "unknown");
    }
  }

  const title = aiMeta?.title || `今天，AI 圈真正值得看的 ${allSelected.length} 件事`;
  const intro =
    aiMeta?.intro ||
    `从 ${sourceNames.length} 个来源、${rawCount} 条原始动态中筛选出 ${allSelected.length} 条内容。已按你的关注方向、三类内容比例与 ${pref.readingMinutes} 分钟阅读预算排序；预计阅读 ${totalMinutes} 分钟。`;
  const oneLine = aiMeta?.oneLine || fallbackOneLine;
  const actionTitle = aiMeta?.actionTitle || fallbackAction.title;
  const actionSteps = aiMeta?.actionSteps?.length ? aiMeta.actionSteps : fallbackAction.steps;
  const actionMinutes = aiMeta?.actionMinutes || fallbackAction.minutes;
  const reviewQuestion = aiMeta?.reviewQuestion || "如果把今天的一个变化用进你的工作流，你会先改哪一步？它真正解决的是什么问题？";

  const digest = await prisma.$transaction(async (tx) => {
    const record = await tx.dailyDigest.upsert({
      where: { userId_digestDate: { userId, digestDate } },
      create: {
        userId,
        digestDate,
        timezone: pref.timezone,
        title,
        intro,
        oneLine,
        actionTitle,
        actionStepsJson: JSON.stringify(actionSteps),
        actionMinutes,
        reviewQuestion,
        estimatedMinutes: totalMinutes,
        isDemo: demoMode,
        status: "PUBLISHED",
      },
      update: {
        timezone: pref.timezone,
        title,
        intro,
        oneLine,
        actionTitle,
        actionStepsJson: JSON.stringify(actionSteps),
        actionMinutes,
        reviewQuestion,
        estimatedMinutes: totalMinutes,
        isDemo: demoMode,
        status: "PUBLISHED",
        generatedAt: new Date(),
      },
    });
    await tx.digestItem.deleteMany({ where: { digestId: record.id } });
    for (const group of orderedSections) {
      for (let index = 0; index < group.items.length; index += 1) {
        const item = group.items[index];
        await tx.digestItem.create({
          data: {
            digestId: record.id,
            contentItemId: item.id,
            section: group.section,
            position: index,
            reason: buildReason(group.section, item),
          },
        });
      }
    }
    return record;
  });

  await setSetting("lastDigestAt", new Date().toISOString());
  return { digestId: digest.id, created: !existing, total: allSelected.length };
}

function buildReason(section: string, item: { whyImportant: string; finalScore?: number }) {
  if (section === "MUST_READ") return `综合排序 ${Math.round(item.finalScore ?? 0)}，今日信息增量最高。`;
  if (section === "PROJECT") return "兼顾近期增长、文档完整度与最小试用成本。";
  if (section === "TIP") return "可以在 5–15 分钟内完成一次小练习。";
  return "与关注方向和今日主线相关，且来源可信度较高。";
}

function buildFallbackAction(item: { title: string; type: string; readingMinutes: number; nextStep: string; detailsJson: string; projectProfile?: { repoFullName: string; quickStartJson: string } | null }) {
  const minutes = Math.min(10, Math.max(5, item.readingMinutes));
  if (item.type === "TIP") {
    const details = parseJson<TipDetails>(item.detailsJson, {});
    const steps = (details.steps ?? []).slice(0, 3);
    return {
      title: `用 ${minutes} 分钟试一次：${item.title}`,
      steps: steps.length ? steps : [item.nextStep],
      minutes,
    };
  }
  if (item.type === "PROJECT" && item.projectProfile) {
    const quickStart = parseJson<Array<{ title: string; detail: string }>>(item.projectProfile.quickStartJson, []);
    return {
      title: `给 ${item.projectProfile.repoFullName} 留 ${minutes} 分钟做一次最小试跑`,
      steps: quickStart.slice(0, 3).map((step) => `${step.title}：${step.detail}`),
      minutes,
    };
  }
  return {
    title: `用 ${minutes} 分钟把今天的头条变成一条可验证的笔记`,
    steps: ["打开原文，核对发布主体、日期和关键数字", "用一句话写下“发生了什么”，再用一句话写下“和我的工作有什么关系”", item.nextStep],
    minutes,
  };
}

export async function runDigestGeneration(options: { force?: boolean; now?: Date; dueOnly?: boolean } = {}) {
  const now = options.now ?? new Date();
  const targets = options.dueOnly
    ? await findDueDigests(now)
    : (await prisma.user.findMany({ include: { preference: true } })).map((user) => ({ userId: user.id, digestDate: getDateKey(now, user.preference?.timezone ?? "Asia/Shanghai") }));
  const results: Array<{ userId: string; digestId: string; delivered: Array<{ channel: string; status: string }> }> = [];
  for (const target of targets) {
    try {
      const generated = await generateDigestForUser(target.userId, { digestDate: target.digestDate, force: options.force, now });
      const delivered = options.dueOnly ? await deliverDigest(generated.digestId) : [];
      results.push({ userId: target.userId, digestId: generated.digestId, delivered });
    } catch (error) {
      console.error("Digest generation failed for", target.userId, error instanceof Error ? error.message : "unknown");
    }
  }
  return results;
}
