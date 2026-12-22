import { prisma } from "@/lib/db";
import { collectFromSource } from "@/lib/collectors";
import { isDemoMode, setSetting } from "@/lib/settings";
import { collectDemoTick } from "@/lib/pipeline/demo";
import { buildContentFromCluster, recalculateContentScores, upsertRawItemAndCluster } from "@/lib/pipeline/process";
import { deliverRealtimeForContents } from "@/lib/pipeline/push";

export interface CollectionSummary {
  demoMode: boolean;
  sources: number;
  fetched: number;
  created: number;
  contentIds: string[];
  errors: string[];
}

export async function runCollection(options: { demo?: boolean; sourceIds?: string[] } = {}): Promise<CollectionSummary> {
  const demoMode = options.demo ?? (await isDemoMode());
  if (demoMode) return collectDemoTick();

  const sources = await prisma.source.findMany({
    where: {
      enabled: true,
      isDemo: false,
      ...(options.sourceIds?.length ? { id: { in: options.sourceIds } } : {}),
    },
    orderBy: [{ trustWeight: "desc" }, { name: "asc" }],
  });

  const summary: CollectionSummary = { demoMode: false, sources: sources.length, fetched: 0, created: 0, contentIds: [], errors: [] };
  const newContentIds: string[] = [];

  for (const source of sources) {
    const run = await prisma.sourceRun.create({ data: { sourceId: source.id, status: "RUNNING", startedAt: new Date() } });
    let fetched = 0;
    let created = 0;
    let clustered = 0;
    let skipped = 0;
    const itemErrors: string[] = [];
    try {
      const result = await collectFromSource(source);
      fetched = result.items.length;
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
        where: { id: run.id },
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
    } catch (error) {
      const message = error instanceof Error ? error.message : "未知采集错误";
      summary.errors.push(`${source.name}: ${message}`);
      await prisma.sourceRun.update({
        where: { id: run.id },
        data: { status: "FAILED", finishedAt: new Date(), fetched, created, clustered, skipped, error: message.slice(0, 500) },
      });
    }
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
