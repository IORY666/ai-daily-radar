import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";

async function loadEnvironment() {
  await import("dotenv/config");
  const localEnvPath = resolve(process.cwd(), ".env.local");
  if (existsSync(localEnvPath)) loadDotenv({ path: localEnvPath, override: true, quiet: true });
}

async function main() {
  await loadEnvironment();
  const [{ prisma }, { translateToChinese, hasTranslatableEnglish }, { truncate, parseJson }, { deriveProjectBenefit }] = await Promise.all([
    import("../lib/db"),
    import("../lib/translate"),
    import("../lib/utils"),
    import("../lib/projects"),
  ]);

  const items = await prisma.contentItem.findMany({
    where: { type: "PROJECT", isDemo: false, projectProfile: { isNot: null } },
    include: { projectProfile: true },
    orderBy: { finalScore: "desc" },
  });

  const result = { total: items.length, translated: 0, benefits: 0, skipped: 0, failed: 0, failures: [] as string[] };
  try {
    for (const item of items) {
      const profile = item.projectProfile;
      if (!profile) continue;
      const original = item.originalTitle?.trim() || profile.repoFullName;
      const topics = parseJson<string[]>(profile.topicsJson, []);
      const needsTranslation = hasTranslatableEnglish(original);
      const translated = needsTranslation ? await translateToChinese(original, { maxChars: 400 }) : null;
      if (needsTranslation && (!translated || translated === original)) {
        result.failed += 1;
        result.failures.push(profile.repoFullName);
        continue;
      }
      if (!needsTranslation) result.skipped += 1;

      const chineseDescription = translated || item.oneLine || original;
      const benefit = deriveProjectBenefit({ topics, description: chineseDescription });
      const growthText = profile.growth7d > 0 ? `，7 日新增 ${profile.growth7d}` : "，7 日增长基线建立中";
      const pushedAt = profile.pushedAt ? new Date(profile.pushedAt).toLocaleDateString("zh-CN") : "未知";
      const summary = `${chineseDescription}\n\n${translated ? "中文描述由机器翻译生成，原文与仓库内容请以 GitHub 为准；" : ""}筛选依据：${profile.stars} Star${growthText}；最近提交 ${pushedAt}；许可证 ${profile.license}。`;
      const baseline = parseJson<Record<string, unknown>>(item.detailsJson, {}).growthBaseline;

      await prisma.$transaction([
        prisma.contentItem.update({
          where: { id: item.id },
          data: {
            title: translated ? `${profile.repoFullName}：${truncate(translated, 72)}` : item.title,
            oneLine: translated ? truncate(translated, 180) : item.oneLine,
            summary: translated ? summary : item.summary,
            whyImportant: benefit,
            aiModel: translated ? "rule-based+mt" : item.aiModel,
            detailsJson: JSON.stringify({ kind: "project", growthBaseline: baseline ?? profile.growth7d > 0 }),
          },
        }),
        prisma.projectProfile.update({
          where: { id: profile.id },
          data: {
            useCases: translated || profile.useCases,
            benefit,
          },
        }),
      ]);
      if (translated) result.translated += 1;
      result.benefits += 1;
      console.log(`${translated ? "translated" : "benefit-only"} ${profile.repoFullName}`);
      if (needsTranslation) await new Promise((resolve) => setTimeout(resolve, 180));
    }
  } finally {
    console.log(JSON.stringify(result, null, 2));
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "translation backfill failed");
  process.exitCode = 1;
});
