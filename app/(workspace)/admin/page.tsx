import type { Metadata } from "next";
import AdminClient from "@/components/admin/AdminClient";
import type {
  AdminCluster,
  AdminInitialData,
  AdminPendingContent,
  AdminProject,
  AdminPushRecord,
  AdminSource,
  AdminSourceRun,
} from "@/components/admin/types";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/user";
import { parseJson } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "管理控制台 · AI 每日雷达",
  description: "查看采集运行、信源、重复内容、待审内容、项目排行与推送记录。",
};

function toIso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function cleanTags(rawJson: string) {
  const parsed = parseJson<unknown>(rawJson, []);
  return Array.isArray(parsed)
    ? Array.from(new Set(parsed.filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0)))
    : [];
}

export default async function AdminPage() {
  const user = await getCurrentUser();
  const [preference, settingRows] = await Promise.all([
    prisma.userPreference.findUnique({ where: { userId: user.id } }),
    prisma.appSetting.findMany({ orderBy: { key: "asc" } }),
  ]);
  const settingsMap = new Map<string, unknown>(
    settingRows.map((row) => [row.key, parseJson<unknown>(row.valueJson, null)]),
  );
  const demoMode = settingsMap.get("demoMode") === true;
  const pendingWhere = { isDemo: demoMode, OR: [{ status: "PENDING" }, { needsReview: true }] };

  const [
    sources,
    clusters,
    pendingContent,
    projects,
    pushRecords,
    rawItemCount,
    clusterCount,
    duplicateClusterCount,
    pendingCount,
    publishedContentCount,
    projectCount,
    pushRecordCount,
  ] = await Promise.all([
    prisma.source.findMany({
      where: { isDemo: demoMode },
      orderBy: [{ enabled: "desc" }, { name: "asc" }],
      include: {
        _count: { select: { rawItems: true, runs: true } },
        runs: { orderBy: { startedAt: "desc" }, take: 1 },
      },
    }),
    prisma.storyCluster.findMany({
      where: { sourceCount: { gt: 1 }, rawItems: { some: { isDemo: demoMode } } },
      orderBy: { lastSeenAt: "desc" },
      take: 60,
      include: {
        rawItems: {
          orderBy: { publishedAt: "desc" },
          take: 30,
          include: { source: { select: { id: true, name: true, isOfficial: true } } },
        },
        contentItem: { select: { id: true, title: true } },
      },
    }),
    prisma.contentItem.findMany({
      where: pendingWhere,
      orderBy: { updatedAt: "desc" },
      // The client paginates the editor forms so the DOM stays small. Keep the
      // full current review queue available here so the KPI count does not
      // silently hide items beyond the first page.
      take: 300,
    }),
    prisma.projectProfile.findMany({
      where: { contentItem: { isDemo: demoMode } },
      orderBy: { rankScore: "desc" },
      take: 50,
      include: { contentItem: { select: { id: true, title: true, status: true } } },
    }),
    prisma.pushRecord.findMany({
      where: { OR: [{ digest: { isDemo: demoMode } }, { contentItem: { isDemo: demoMode } }] },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: {
        user: { select: { name: true, email: true } },
        contentItem: { select: { title: true } },
        digest: { select: { title: true, digestDate: true } },
      },
    }),
    prisma.rawItem.count({ where: { isDemo: demoMode } }),
    prisma.storyCluster.count({ where: { rawItems: { some: { isDemo: demoMode } } } }),
    prisma.storyCluster.count({ where: { sourceCount: { gt: 1 }, rawItems: { some: { isDemo: demoMode } } } }),
    prisma.contentItem.count({ where: pendingWhere }),
    prisma.contentItem.count({ where: { status: "PUBLISHED", hidden: false, isDemo: demoMode } }),
    prisma.projectProfile.count({ where: { contentItem: { isDemo: demoMode } } }),
    prisma.pushRecord.count({ where: { OR: [{ digest: { isDemo: demoMode } }, { contentItem: { isDemo: demoMode } }] } }),
  ]);

  const rawThreshold = Number(settingsMap.get("realtimeThreshold"));
  const realtimeThreshold = Number.isFinite(rawThreshold) ? Math.min(100, Math.max(0, Math.round(rawThreshold))) : 88;

  const sourceViews: AdminSource[] = sources.map((source) => {
    const run = source.runs[0];
    const latestRun: AdminSourceRun | null = run
      ? {
          id: run.id,
          status: run.status,
          startedAt: run.startedAt.toISOString(),
          finishedAt: toIso(run.finishedAt),
          fetched: run.fetched,
          created: run.created,
          clustered: run.clustered,
          skipped: run.skipped,
          error: run.error,
        }
      : null;
    return {
      id: source.id,
      name: source.name,
      slug: source.slug,
      type: source.type,
      endpoint: source.endpoint,
      category: source.category,
      trustWeight: source.trustWeight,
      enabled: source.enabled,
      fetchIntervalMinutes: source.fetchIntervalMinutes,
      isOfficial: source.isOfficial,
      isDemo: source.isDemo,
      notes: source.notes ?? "",
      lastFetchedAt: toIso(source.lastFetchedAt),
      rawItemCount: source._count.rawItems,
      runCount: source._count.runs,
      latestRun,
    };
  });

  const clusterViews: AdminCluster[] = clusters.map((cluster) => ({
    id: cluster.id,
    canonicalTitle: cluster.canonicalTitle,
    canonicalUrl: cluster.canonicalUrl,
    sourceCount: cluster.sourceCount,
    confidence: cluster.confidence,
    status: cluster.status,
    firstSeenAt: cluster.firstSeenAt.toISOString(),
    lastSeenAt: cluster.lastSeenAt.toISOString(),
    contentId: cluster.contentItem?.id ?? null,
    contentTitle: cluster.contentItem?.title ?? null,
    rawItems: cluster.rawItems.map((raw) => ({
      id: raw.id,
      title: raw.title,
      url: raw.url,
      excerpt: raw.excerpt,
      author: raw.author,
      publishedAt: raw.publishedAt.toISOString(),
      sourceId: raw.source.id,
      sourceName: raw.source.name,
      isOfficial: raw.source.isOfficial,
    })),
  }));

  const pendingViews: AdminPendingContent[] = pendingContent.map((item) => ({
    id: item.id,
    type: item.type,
    title: item.title,
    oneLine: item.oneLine,
    whyImportant: item.whyImportant,
    impact: item.impact,
    summary: item.summary,
    reviewNote: item.reviewNote ?? "",
    sourceName: item.sourceName,
    sourceUrl: item.sourceUrl,
    publishedAt: item.publishedAt.toISOString(),
    credibility: item.credibility,
    difficulty: item.difficulty,
    status: item.status,
    hidden: item.hidden,
    pinned: item.pinned,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  }));

  const projectViews: AdminProject[] = projects.map((project) => ({
    id: project.id,
    contentId: project.contentItem.id,
    contentTitle: project.contentItem.title,
    contentStatus: project.contentItem.status,
    repoFullName: project.repoFullName,
    repoUrl: project.repoUrl,
    stars: project.stars,
    growth7d: project.growth7d,
    forks: project.forks,
    language: project.language,
    license: project.license,
    archived: project.archived,
    topics: cleanTags(project.topicsJson),
    docsScore: project.docsScore,
    activityScore: project.activityScore,
    utilityScore: project.utilityScore,
    healthScore: project.healthScore,
    rankScore: project.rankScore,
    hasExamples: project.hasExamples,
    hasInstall: project.hasInstall,
    hasLicense: project.hasLicense,
    pushedAt: toIso(project.pushedAt),
    capturedAt: project.capturedAt.toISOString(),
  }));

  const pushViews: AdminPushRecord[] = pushRecords.map((record) => ({
    id: record.id,
    channel: record.channel,
    kind: record.kind,
    status: record.status,
    recipientMasked: record.recipientMasked,
    providerId: record.providerId,
    error: record.error,
    sentAt: toIso(record.sentAt),
    createdAt: record.createdAt.toISOString(),
    userName: record.user.name,
    userEmail: record.user.email,
    contentTitle: record.contentItem?.title ?? null,
    digestTitle: record.digest?.title ?? null,
    digestDate: record.digest?.digestDate ?? null,
  }));

  const initial: AdminInitialData = {
    overview: {
      totalSources: sourceViews.length,
      enabledSources: sourceViews.filter((source) => source.enabled).length,
      rawItems: rawItemCount,
      clusters: clusterCount,
      duplicateClusters: duplicateClusterCount,
      pendingContent: pendingCount,
      publishedContent: publishedContentCount,
      projectProfiles: projectCount,
      pushRecords: pushRecordCount,
    },
    sources: sourceViews,
    duplicateClusters: clusterViews,
    pendingContent: pendingViews,
    projects: projectViews,
    pushRecords: pushViews,
    settings: {
      demoMode,
      realtimeThreshold,
      lastCollectAt: typeof settingsMap.get("lastCollectAt") === "string" ? String(settingsMap.get("lastCollectAt")) : null,
      lastDigestAt: typeof settingsMap.get("lastDigestAt") === "string" ? String(settingsMap.get("lastDigestAt")) : null,
      dailyOneLine: typeof settingsMap.get("dailyOneLine") === "string" ? String(settingsMap.get("dailyOneLine")) : "",
      projectCriteria: asRecord(settingsMap.get("projectCriteria")),
    },
    timezone: preference?.timezone ?? "Asia/Shanghai",
  };

  return <AdminClient initial={initial} />;
}



