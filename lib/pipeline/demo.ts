import { prisma } from "@/lib/db";
import { setSetting } from "@/lib/settings";

export async function collectDemoTick() {
  const startedAt = new Date();
  const demoSources = await prisma.source.findMany({ where: { isDemo: true, enabled: true } });
  let fetched = 0;
  let created = 0;
  for (const source of demoSources) {
    const rawCount = await prisma.rawItem.count({ where: { sourceId: source.id } });
    fetched += rawCount;
    await prisma.sourceRun.create({
      data: {
        sourceId: source.id,
        status: "SUCCESS",
        startedAt,
        finishedAt: new Date(),
        fetched: rawCount,
        created: 0,
        clustered: rawCount > 1 ? 1 : 0,
        skipped: rawCount,
        metaJson: JSON.stringify({ demoMode: true, note: "Demo Mode：示例快照保持不变，不访问外网" }),
      },
    });
    await prisma.source.update({ where: { id: source.id }, data: { lastFetchedAt: new Date() } });
  }
  await setSetting("demoMode", true);
  await setSetting("lastCollectAt", new Date().toISOString());
  return {
    demoMode: true,
    sources: demoSources.length,
    fetched,
    created,
    contentIds: [] as string[],
    errors: [] as string[],
  };
}
