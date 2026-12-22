import type { Metadata } from "next";
import { Radio, ShieldCheck, SlidersHorizontal } from "lucide-react";
import ContentList from "@/components/feed/ContentList";
import FilterBar from "@/components/feed/FilterBar";
import type {
  FeedDifficulty,
  FeedFilters,
  FeedItemData,
  FeedSort,
  FeedTime,
  FeedType,
} from "@/components/feed/types";
import styles from "@/components/feed/Feed.module.css";
import { normalizeTimeZone } from "@/components/today/date";
import { prisma } from "@/lib/db";
import { CONTENT_TYPE_LABELS, CREDIBILITY_LABELS, DIFFICULTY_LABELS } from "@/lib/types";
import { getCurrentUser } from "@/lib/user";
import { formatDateTime, parseJson, relativeTime, unique } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "全部动态",
  description: "按类型、标签、信源、难度与发布时间筛选 AI 每日雷达的全部已发布动态。",
};

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === "string" ? raw.trim() : "";
}

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
    .map((entry) => entry.trim());
}

function readType(value: string): FeedType {
  return value === "EVENT" || value === "PROJECT" || value === "TIP" ? value : "ALL";
}

function readDifficulty(value: string): FeedDifficulty {
  return value === "BEGINNER" || value === "INTERMEDIATE" || value === "ADVANCED" ? value : "ALL";
}

function readTime(value: string): FeedTime {
  return value === "24H" || value === "7D" || value === "30D" ? value : "ALL";
}

function readSort(value: string): FeedSort {
  return value === "NEWEST" ? "NEWEST" : "SCORE";
}

export default async function FeedPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [params, user] = await Promise.all([searchParams, getCurrentUser()]);

  const demoSetting = await prisma.appSetting.findUnique({
    where: { key: "demoMode" },
    select: { valueJson: true },
  });
  const demoMode = parseJson<boolean>(demoSetting?.valueJson, false) === true;

  const [preference, contents, stateRows] = await Promise.all([
    prisma.userPreference.findUnique({
      where: { userId: user.id },
      select: { timezone: true },
    }),
    prisma.contentItem.findMany({
      where: { status: "PUBLISHED", hidden: false, isDemo: demoMode },
      include: { projectProfile: true },
      orderBy: [{ finalScore: "desc" }, { publishedAt: "desc" }],
    }),
    prisma.contentState.findMany({
      where: { userId: user.id },
      select: {
        contentItemId: true,
        read: true,
        saved: true,
        readLater: true,
        hidden: true,
      },
    }),
  ]);

  const now = new Date();
  const timeZone = normalizeTimeZone(preference?.timezone);

  const stateByContent = new Map(stateRows.map((state) => [state.contentItemId, state]));
  const visibleContents = contents.filter((item) => !stateByContent.get(item.id)?.hidden);
  const tags = unique(
    visibleContents.flatMap((item) => parseStringArray(parseJson<unknown>(item.tagsJson, []))),
  ).sort((a, b) => a.localeCompare(b, "zh-CN"));
  const sources = unique(
    visibleContents.map((item) => item.sourceName.trim()).filter((name) => name.length > 0),
  ).sort((a, b) => a.localeCompare(b, "zh-CN"));

  const filters: FeedFilters = {
    q: firstParam(params.q).slice(0, 100),
    type: readType(firstParam(params.type).toUpperCase()),
    tag: firstParam(params.tag).slice(0, 80),
    source: firstParam(params.source).slice(0, 120),
    difficulty: readDifficulty(firstParam(params.difficulty).toUpperCase()),
    time: readTime(firstParam(params.time).toUpperCase()),
    sort: readSort(firstParam(params.sort).toUpperCase()),
  };

  const queryTokens = filters.q
    .toLocaleLowerCase("zh-CN")
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
  const timeWindowHours =
    filters.time === "24H" ? 24 : filters.time === "7D" ? 24 * 7 : filters.time === "30D" ? 24 * 30 : null;

  const filtered = visibleContents.filter((item) => {
    if (filters.type !== "ALL" && item.type !== filters.type) return false;

    const itemTags = parseStringArray(parseJson<unknown>(item.tagsJson, []));
    if (filters.tag && !itemTags.includes(filters.tag)) return false;
    if (filters.source && item.sourceName.trim() !== filters.source) return false;
    if (filters.difficulty !== "ALL" && item.difficulty !== filters.difficulty) return false;

    if (timeWindowHours !== null) {
      const ageMs = now.getTime() - item.publishedAt.getTime();
      if (ageMs > timeWindowHours * 3_600_000) return false;
    }

    if (queryTokens.length > 0) {
      const haystack = [
        item.title,
        item.originalTitle ?? "",
        item.oneLine,
        item.whyImportant,
        item.summary,
        item.sourceName,
        parseStringArray(parseJson<unknown>(item.tagsJson, [])).join(" "),
      ]
        .join("\n")
        .toLocaleLowerCase("zh-CN");
      if (!queryTokens.every((token) => haystack.includes(token))) return false;
    }

    return true;
  });

  filtered.sort((a, b) => {
    if (filters.sort === "NEWEST") {
      return b.publishedAt.getTime() - a.publishedAt.getTime() || b.finalScore - a.finalScore;
    }
    return b.finalScore - a.finalScore || b.publishedAt.getTime() - a.publishedAt.getTime();
  });

  const items: FeedItemData[] = filtered.map((item) => {
    const state = stateByContent.get(item.id);
    const project = item.projectProfile;
    return {
      id: item.id,
      contentType: item.type,
      typeLabel: CONTENT_TYPE_LABELS[item.type] ?? "动态",
      title: item.title,
      originalTitle: item.originalTitle,
      oneLine: item.oneLine,
      whyImportant: item.whyImportant,
      sourceName: item.sourceName,
      credibility: item.credibility,
      credibilityLabel: CREDIBILITY_LABELS[item.credibility] ?? "待核验",
      difficulty: item.difficulty,
      difficultyLabel: DIFFICULTY_LABELS[item.difficulty] ?? "通用",
      readingMinutes: item.readingMinutes,
      tags: parseStringArray(parseJson<unknown>(item.tagsJson, [])),
      publishedAtIso: item.publishedAt.toISOString(),
      publishedLabel: formatDateTime(item.publishedAt, timeZone),
      relativeLabel: relativeTime(item.publishedAt, now),
      finalScore: item.finalScore,
      isDemo: item.isDemo,
      state: {
        read: state?.read ?? false,
        saved: state?.saved ?? false,
        readLater: state?.readLater ?? false,
        hidden: state?.hidden ?? false,
      },
      project: project
        ? {
            repoFullName: project.repoFullName,
            stars: project.stars,
            growth7d: project.growth7d,
            forks: project.forks,
            language: project.language,
            license: project.license,
            archived: project.archived,
          }
        : null,
    };
  });

  const demoCount = visibleContents.filter((item) => item.isDemo).length;
  const demoExplanation = demoMode
    ? visibleContents.length > 0 && demoCount === visibleContents.length
      ? `当前 Demo Mode 下的 ${demoCount} 条已发布内容均为明确标注的示例数据，不访问外网，也不代表真实资讯。`
      : "当前处于 Demo Mode；带「示例数据」标识的条目仅用于演示，不代表真实资讯。真实内容沿用同一质量规则。"
    : "当前为真实采集模式；带「示例数据」标识的条目仅用于演示，不代表真实资讯。真实内容沿用同一质量规则。";

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>
            <span className={styles.eyebrowDot} aria-hidden="true" />
            All Signals · 编辑精选流
          </p>
          <h1>全部动态</h1>
          <p className={styles.lede}>
            把重要变化、值得试用的开源项目和今天就能上手的技巧，放进同一张可筛选的编辑台。先看质量信号，再决定把注意力投向哪里。
          </p>
          <div className={styles.heroMeta}>
            <span className={styles.metaChip}>
              <SlidersHorizontal size={14} aria-hidden="true" />
              {items.length === visibleContents.length
                ? `共 ${items.length} 条可见动态`
                : `匹配 ${items.length} / ${visibleContents.length} 条`}
            </span>
            <span className={styles.metaChip}>
              <ShieldCheck size={14} aria-hidden="true" />
              质量过滤：可信度 × 信息增量 × 实用价值 × 时效
            </span>
            {demoMode ? (
              <span className={styles.demoMeta}>
                <Radio size={13} aria-hidden="true" />
                Demo Mode · 示例数据
              </span>
            ) : (
              <span className={styles.metaChip}>
                <Radio size={13} aria-hidden="true" />
                实时采集模式
              </span>
            )}
          </div>
        </div>

        <aside className={styles.heroStandard} aria-label="编辑标准与 Demo Mode 说明">
          <div className={styles.standardTopline}>
            <span>Editorial standard</span>
            <span>02 / Feed</span>
          </div>
          <h2>不是更多，<br />是更值得看。</h2>
          <p className={styles.standardLead}>
            每一条内容都先经过信源可信度、信息增量、可行动性与时效性筛选，再以统一结构说清“发生了什么”和“为什么重要”。
          </p>
          <ul className={styles.standardList}>
            <li><span>01</span><p><strong>去重聚类</strong> 同一事件合并多信源，保留证据链。</p></li>
            <li><span>02</span><p><strong>可解释评分</strong> 不只看热度，更看实用性与可信度。</p></li>
            <li><span>03</span><p><strong>明确边界</strong> 待确认信息与证据缺口不会被藏起来。</p></li>
          </ul>
          <p className={styles.demoExplanation}>
            <Radio size={14} aria-hidden="true" />
            {demoExplanation}
          </p>
        </aside>
      </header>

      <FilterBar
        filters={filters}
        tags={tags}
        sources={sources}
        resultCount={items.length}
        totalCount={visibleContents.length}
      />

      <ContentList items={items} />
    </div>
  );
}

