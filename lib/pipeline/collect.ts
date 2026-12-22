import type { Source } from "@prisma/client";
import { prisma } from "@/lib/db";
import { collectFromSource } from "@/lib/collectors";
import type { CollectResult } from "@/lib/collectors/types";
import { mapWithConcurrency } from "@/lib/concurrency";
import { isDemoMode, setSetting } from "@/lib/settings";
import { isSourceDue } from "@/lib/source-schedule";
import { collectDemoTick } from "@/lib/pipeline/demo";
import { buildContentFromCluster, recalculateContentScores, upsertRawItemAndCluster } from "@/lib/pipeline/process";
import { deliverRealtimeForContents } from "@/lib/pipeline/push";

export interface CollectionSummary {
  demoMode: boolean;
  sources: number;
  deferred: number;
  fetched: number;
  created: number;
  contentIds: string[];
  errors: string[];
}

interface FetchOutcome {
  source: Source;
  result?: CollectResult;
  error?: string;
}

export async function runCollection(
  options: { demo?: boolean; sourceIds?: string[]; force?: boolean } = {},
): Promise<CollectionSummary> {
  const demoMode = options.demo ?? (await isDemoMode());
  if (demoMode) return { ...(await collectDemoTick()), deferred: 0 };

  const now = new Date();
  await prisma.sourceRun.updateMany({
    where: { status: "RUNNING", startedAt: { lt: new Date(now.getTime() - 30 * 60_000) } },
    data: { status: "FAILED", finishedAt: now, error: "运行超时或被进程中断" },
  });

  const allSources = await prisma.source.findMany({
    where: {
      enabled: true,
      isDemo: false,
      ...(options.sourceIds?.length ? { id: { in: options.sourceIds } } : {}),
    },
    orderBy: [{ trustWeight: "desc" }, { name: "asc" }],
  });
  const respectIntervals = !options.force && !options.sourceIds?.length;
  const sources = respectIntervals ? allSources.filter((source) => isSourceDue(source, now)) : allSources;
  const summary: CollectionSummary = {
    demoMode: false,
    sources: sources.length,
    deferred: allSources.length - sources.length,
    fetched: 0,
    created: 0,
    contentIds: [],
    errors: [],
  };
  const newContentIds: string[] = [];

  // Create run records first, then fetch network I/O with bounded concurrency.
  const runBySource = new Map<string, string>();
  for (const source of sources) {
    const run = await prisma.sourceRun.create({
      data: { sourceId: source.id, status: "RUNNING", startedAt: new Date() },
    });
    runBySource.set(source.id, run.id);
  }

  const outcomes = await mapWithConcurrency<Source, FetchOutcome>(sources, 3, async (source) => {
    try {
      return { source, result: await collectFromSource(source) };
    } catch (error) {
      return { source, error: error instanceof Error ? error.message : "未知采集错误" };
    }
  });

  // Persist and enrich sequentially to keep SQLite/PostgreSQL writes deterministic and avoid quota bursts.
  for (const outcome of outcomes) {
    const { source } = outcome;
    const runId = runBySource.get(source.id);
    if (!runId) continue;

    if (outcome.error || !outcome.result) {
      const message = outcome.error ?? "采集器未返回结果";
      summary.errors.push(`${source.name}: ${message}`);
      await prisma.sourceRun.update({
        where: { id: runId },
        data: { status: "FAILED", finishedAt: new Date(), error: message.slice(0, 500) },
      });
      continue;
    }

    const result = outcome.result;
    let fetched = result.items.length;
    let created = 0;
    let clustered = 0;
    let skipped = 0;
    const itemErrors: string[] = [];

    for (const item of result.items) {
      try {
        const upserted = await upsertRawItemAndCluster(source, item);
        if (upserted.rawCreated) created += 1;
        else skipped += 1;
        if (upserted.clusterCreated) clustered += 1;
        if (upserted.clusterId && upserted.rawCreated) {
          const built = await buildContentFromCluster(upserted.clusterId);
          if (built.contentId && !built.existed) newContentIds.push(built.contentId);
        }
      } catch (error) {
        itemErrors.push(error instanceof Error ? error.message : "item failed");
      }
    }

    await prisma.source.update({ where: { id: source.id }, data: { lastFetchedAt: new Date() } });
    await prisma.sourceRun.update({
      where: { id: runId },
      data: {
        status: itemErrors.length ? "PARTIAL" : "SUCCESS",
        finishedAt: new Date(),
        fetched,
        created,
        clustered,
        skipped,
        error: itemErrors.length ? itemErrors.slice(0, 3).join("; ").slice(0, 500) : null,
        metaJson: JSON.stringify({ notes: result.notes ?? "", itemErrors: itemErrors.slice(0, 10) }),
      },
    });
    summary.fetched += fetched;
    summary.created += created;
  }

  summary.contentIds = [...new Set(newContentIds)];
  await setSetting("lastCollectAt", new Date().toISOString());
  await recalculateContentScores("usr_demo");
  if (summary.contentIds.length) {
    try {
      await deliverRealtimeForContents(summary.contentIds);
    } catch (error) {
      summary.errors.push(`realtime push: ${error instanceof Error ? error.message : "unknown"}`);
    }
  }
  return summary;
}
