import type { Metadata } from "next";
import LibraryClient from "@/components/library/LibraryClient";
import type {
  LibraryInitialData,
  LibraryItemData,
  LibraryProjectData,
  LibraryTab,
} from "@/components/library/types";
import styles from "@/components/library/Library.module.css";
import { normalizeTimeZone } from "@/components/today/date";
import { prisma } from "@/lib/db";
import { CONTENT_TYPE_LABELS, CREDIBILITY_LABELS, DIFFICULTY_LABELS } from "@/lib/types";
import { getCurrentUser } from "@/lib/user";
import { formatDateTime, parseJson, relativeTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "收藏与稍后读 · AI 每日雷达",
  description: "集中管理已收藏内容、稍后读清单与阅读档案，把值得留下的信号留给真正需要的时刻。",
};

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === "string" ? raw.trim() : "";
}

function parseInitialTab(value: string): LibraryTab {
  if (value === "later") return "readLater";
  if (value === "history") return "history";
  return "saved";
}

function parseTags(value: string): string[] {
  const parsed = parseJson<unknown>(value, []);
  if (!Array.isArray(parsed)) return [];
  return Array.from(
    new Set(
      parsed
        .filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0)
        .map((tag) => tag.trim()),
    ),
  );
}

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const [params, user] = await Promise.all([searchParams, getCurrentUser()]);

  const demoSetting = await prisma.appSetting.findUnique({
    where: { key: "demoMode" },
    select: { valueJson: true },
  });
  const demoMode = parseJson<boolean>(demoSetting?.valueJson, false) === true;

  const [preference, stateRows] = await Promise.all([
    prisma.userPreference.findUnique({
      where: { userId: user.id },
      select: { timezone: true },
    }),
    prisma.contentState.findMany({
      where: {
        userId: user.id,
        contentItem: { status: "PUBLISHED", hidden: false, isDemo: demoMode },
        OR: [
          { saved: true },
          { readLater: true },
          { read: true },
          { readProgress: { gt: 0 } },
        ],
      },
      orderBy: { updatedAt: "desc" },
      include: {
        contentItem: {
          include: {
            projectProfile: {
              select: {
                repoFullName: true,
                stars: true,
                growth7d: true,
                language: true,
                license: true,
              },
            },
          },
        },
      },
    }),
  ]);

  const now = new Date();
  const timeZone = normalizeTimeZone(preference?.timezone);

  const items: LibraryItemData[] = stateRows.map((row) => {
    const item = row.contentItem;
    const project = item.projectProfile;
    const projectData: LibraryProjectData | null = project
      ? {
          repoFullName: project.repoFullName,
          stars: project.stars,
          growth7d: project.growth7d,
          language: project.language,
          license: project.license,
        }
      : null;

    return {
      id: item.id,
      contentType: item.type,
      typeLabel: CONTENT_TYPE_LABELS[item.type] ?? "动态",
      title: item.title,
      originalTitle: item.originalTitle,
      oneLine: item.oneLine,
      whyImportant: item.whyImportant,
      sourceName: item.sourceName.trim() || "来源待确认",
      credibilityLabel: CREDIBILITY_LABELS[item.credibility] ?? "待核验",
      difficultyLabel: DIFFICULTY_LABELS[item.difficulty] ?? "通用",
      readingMinutes: item.readingMinutes,
      tags: parseTags(item.tagsJson),
      publishedAtIso: item.publishedAt.toISOString(),
      publishedLabel: formatDateTime(item.publishedAt, timeZone),
      relativeLabel: relativeTime(item.publishedAt, now),
      finalScore: item.finalScore,
      isDemo: item.isDemo,
      state: {
        read: row.read,
        saved: row.saved,
        readLater: row.readLater,
        hidden: row.hidden,
      },
      readProgress: Math.min(100, Math.max(0, row.read ? Math.max(row.readProgress, 100) : row.readProgress)),
      stateUpdatedAtIso: row.updatedAt.toISOString(),
      project: projectData,
    };
  });

  const initialTab = parseInitialTab(firstParam(params.tab));
  const initial: LibraryInitialData = {
    initialTab,
    items,
    totalSaved: items.filter((item) => item.state.saved).length,
    totalReadLater: items.filter((item) => item.state.readLater).length,
    totalRead: items.filter((item) => item.state.read).length,
    demoMode,
  };

  const totalMinutes = items
    .filter((item) => item.state.saved)
    .reduce((sum, item) => sum + item.readingMinutes, 0);
  const inProgressCount = items.filter((item) => !item.state.read && item.readProgress > 0).length;

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>
            <span className={styles.eyebrowDot} aria-hidden="true" />
            Personal archive · 个人知识库
          </p>
          <h1>收藏与稍后读</h1>
          <p className={styles.lede}>
            把值得留下的信号暂时放进这里，而不是交给稍纵即逝的时间线。按收藏、稍后读与阅读进度重新组织，等真正需要时再回来取用。
          </p>
          <div className={styles.heroMeta}>
            <span className={styles.metaChip}>
              <span className={styles.metaDot} aria-hidden="true" />
              {items.length > 0 ? `${items.length} 条已进入个人资料库` : "个人资料库等待第一条信号"}
            </span>
            <span className={styles.metaChip}>
              {totalMinutes > 0 ? `收藏内容共约 ${totalMinutes} 分钟` : "收藏后会自动累计阅读时长"}
            </span>
          </div>
        </div>

        <aside className={styles.heroAside} aria-label="资料库概览">
          <div className={styles.asideTopline}>
            <span>Reading desk</span>
            <span>03 / Library</span>
          </div>
          <h2>
            留下来的，
            <br />
            都要重新派上用场。
          </h2>
          <p className={styles.asideLead}>
            收藏不是终点。先读短的，先处理有明确动作的，再把暂时用不上的放进稍后读队列。
          </p>
          <dl className={styles.asideStats}>
            <div>
              <dt>已收藏</dt>
              <dd>{initial.totalSaved}</dd>
            </div>
            <div>
              <dt>稍后读</dt>
              <dd>{initial.totalReadLater}</dd>
            </div>
            <div>
              <dt>进行中</dt>
              <dd>{inProgressCount}</dd>
            </div>
          </dl>
          <p className={styles.asideNote}>
            {demoMode
              ? "Demo Mode · 当前收藏、阅读进度与内容均为示例数据，可放心体验状态操作。"
              : "状态变更会即时同步到全部动态、今日简报与反馈画像。"}
          </p>
        </aside>
      </header>

      <LibraryClient initial={initial} />
    </div>
  );
}
