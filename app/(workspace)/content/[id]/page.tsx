import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  CalendarDays,
  ChevronRight,
  Clock,
  Code2,
  EyeOff,
  ExternalLink,
  Info,
  Radio,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import ContentActionBar from "@/components/content/ContentActionBar";
import EventDetail from "@/components/content/EventDetail";
import ProjectDetail from "@/components/content/ProjectDetail";
import TipDetail from "@/components/content/TipDetail";
import type {
  ContentEvidenceRaw,
  ContentFact,
  EventDetailData,
  ProjectDetailData,
  ProjectQuickStep,
  RelatedContentData,
  SourceTrustData,
  TipDetailData,
} from "@/components/content/types";
import detailStyles from "@/components/content/Detail.module.css";
import { normalizeTimeZone } from "@/components/today/date";
import { cn, clamp, formatDateTime, formatFullDate, parseJson, relativeTime, safeExternalUrl } from "@/lib/utils";
import { prisma } from "@/lib/db";
import { CONTENT_TYPE_LABELS, CREDIBILITY_LABELS, DIFFICULTY_LABELS } from "@/lib/types";
import { getCurrentUser } from "@/lib/user";

export const dynamic = "force-dynamic";

interface DetailPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: DetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const [item, demoSetting] = await Promise.all([
    prisma.contentItem.findUnique({
      where: { id },
      select: { title: true, oneLine: true, status: true, hidden: true, isDemo: true },
    }),
    prisma.appSetting.findUnique({ where: { key: "demoMode" }, select: { valueJson: true } }),
  ]);
  const demoMode = parseJson<boolean>(demoSetting?.valueJson, false) === true;
  if (
    !item ||
    item.isDemo !== demoMode ||
    !(item.status === "HIDDEN" || (item.status === "PUBLISHED" && !item.hidden))
  ) {
    return { title: "内容未找到" };
  }
  return { title: item.title, description: item.oneLine };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readText(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const text = readText(entry);
    return text ? [text] : [];
  });
}

function parseTags(value: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of readStringArray(parseJson<unknown>(value, []))) {
    const key = tag.toLocaleLowerCase("zh-CN");
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
  }
  return result;
}

function parseTipDetails(details: Record<string, unknown> | null, fallbackMinutes: number): TipDetailData {
  const source = details ?? {};
  const minutesValue = source.minutes;
  const minutes =
    typeof minutesValue === "number" && Number.isFinite(minutesValue) && minutesValue > 0
      ? Math.min(180, Math.round(minutesValue))
      : null;
  return {
    scenario: readText(source.scenario),
    steps: readStringArray(source.steps),
    promptExample: readText(source.promptExample),
    expectedOutcome: readText(source.expectedOutcome),
    pitfalls: readStringArray(source.pitfalls),
    practice: readText(source.practice),
    minutes,
    fallbackMinutes,
  };
}

function parseQuickStart(value: string): ProjectQuickStep[] {
  const raw = parseJson<unknown>(value, []);
  if (!Array.isArray(raw)) return [];
  const steps: ProjectQuickStep[] = [];
  for (const entry of raw) {
    const record = asRecord(entry);
    if (!record) continue;
    const title = readText(record.title);
    const detail = readText(record.detail);
    if (!title || !detail) continue;
    const command = readText(record.command);
    steps.push(command ? { title, detail, command } : { title, detail });
  }
  return steps.slice(0, 8);
}

const EVENT_FACT_LABELS: Record<string, string> = {
  verification: "核验提示",
  pricingChange: "价格变化",
  dealDisclosure: "交易披露",
  taskFamilies: "任务族数量",
  evidenceScope: "证据范围",
  timeline: "时间安排",
};

function buildEventFacts(details: Record<string, unknown> | null): ContentFact[] {
  if (!details) return [];
  const facts: ContentFact[] = [];
  for (const [key, value] of Object.entries(details)) {
    if (key === "kind" || key === "evidence" || key === "caveat") continue;
    if (typeof value === "string" && value.trim()) {
      facts.push({ label: EVENT_FACT_LABELS[key] ?? key, value: value.trim() });
    } else if (typeof value === "number" && Number.isFinite(value)) {
      facts.push({ label: EVENT_FACT_LABELS[key] ?? key, value: value.toLocaleString("zh-CN") });
    } else if (typeof value === "boolean") {
      facts.push({ label: EVENT_FACT_LABELS[key] ?? key, value: value ? "是" : "否" });
    }
    if (facts.length >= 6) break;
  }
  return facts;
}

interface RelatedCandidate extends RelatedContentData {
  matchScore: number;
  editorialScore: number;
}

export default async function ContentDetailPage({ params }: DetailPageProps) {
  const { id } = await params;
  const user = await getCurrentUser();

  const [preference, demoSetting] = await Promise.all([
    prisma.userPreference.findUnique({
      where: { userId: user.id },
      select: { timezone: true },
    }),
    prisma.appSetting.findUnique({ where: { key: "demoMode" }, select: { valueJson: true } }),
  ]);
  const demoMode = parseJson<boolean>(demoSetting?.valueJson, false) === true;

  const content = await prisma.contentItem.findUnique({
    where: { id },
    include: {
        projectProfile: true,
        cluster: {
          include: {
            rawItems: {
              include: { source: true },
              orderBy: { publishedAt: "asc" },
            },
          },
        },
        states: {
          where: { userId: user.id },
          take: 1,
          select: {
            read: true,
            saved: true,
            readLater: true,
            hidden: true,
            readProgress: true,
          },
        },
      },
  });

  if (
    !content ||
    content.isDemo !== demoMode ||
    (content.status !== "HIDDEN" && (content.status !== "PUBLISHED" || content.hidden))
  ) {
    notFound();
  }

  const timeZone = normalizeTimeZone(preference?.timezone);
  const now = new Date();

  const relatedRows = await prisma.contentItem.findMany({
    where: {
      status: "PUBLISHED",
      hidden: false,
      isDemo: demoMode,
      id: { not: content.id },
      states: {
        none: {
          userId: user.id,
          hidden: true,
        },
      },
    },
    select: {
      id: true,
      type: true,
      title: true,
      tagsJson: true,
      readingMinutes: true,
      isDemo: true,
      finalScore: true,
    },
    orderBy: { finalScore: "desc" },
    take: 36,
  });

  const stateRow = content.states[0];
  const initialState = {
    read: stateRow?.read ?? false,
    saved: stateRow?.saved ?? false,
    readLater: stateRow?.readLater ?? false,
    hidden: stateRow?.hidden ?? false,
  };
  const readProgress = clamp(stateRow?.readProgress ?? (stateRow?.read ? 100 : 0), 0, 100);
  const tags = parseTags(content.tagsJson);
  const typeLabel = CONTENT_TYPE_LABELS[content.type] ?? "动态";
  const credibilityLabel = CREDIBILITY_LABELS[content.credibility] ?? "待核验";
  const difficultyLabel = DIFFICULTY_LABELS[content.difficulty] ?? "通用";
  const originalHref = safeExternalUrl(content.sourceUrl);
  const publishedLabel = formatDateTime(content.publishedAt, timeZone);
  const publishedFullLabel = formatFullDate(content.publishedAt, timeZone);
  const publishedRelative = relativeTime(content.publishedAt, now);
  const parsedDetails = asRecord(parseJson<unknown>(content.detailsJson, {}));
  const summaryParagraphs = content.summary
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const sourceMap = new Map<string, { name: string; isOfficial: boolean; isDemo: boolean }>();
  for (const raw of content.cluster.rawItems) {
    if (!sourceMap.has(raw.source.name)) {
      sourceMap.set(raw.source.name, {
        name: raw.source.name,
        isOfficial: raw.source.isOfficial,
        isDemo: raw.source.isDemo,
      });
    }
  }
  for (const name of readStringArray(parseJson<unknown>(content.sourceNamesJson, []))) {
    if (!sourceMap.has(name)) {
      sourceMap.set(name, { name, isOfficial: false, isDemo: content.isDemo });
    }
  }
  if (sourceMap.size === 0 && content.sourceName.trim()) {
    sourceMap.set(content.sourceName, {
      name: content.sourceName,
      isOfficial: false,
      isDemo: content.isDemo,
    });
  }
  const sourceEntries = [...sourceMap.values()];
  const sourceWeights = content.cluster.rawItems
    .map((raw) => raw.source.trustWeight)
    .filter((weight) => Number.isFinite(weight));
  const averageTrustPercent =
    sourceWeights.length > 0
      ? Math.round((sourceWeights.reduce((sum, weight) => sum + weight, 0) / sourceWeights.length) * 100)
      : Math.round(clamp(content.trustScore));
  const sourceTrust: SourceTrustData = {
    sourceCount: Math.max(sourceEntries.length, content.cluster.sourceCount, 1),
    entries: sourceEntries,
    credibilityLabel,
    averageTrustPercent: clamp(averageTrustPercent),
    isDemo: content.isDemo,
  };

  const evidenceItems: ContentEvidenceRaw[] = content.cluster.rawItems.map((raw) => ({
    id: raw.id,
    sourceName: raw.source.name,
    title: raw.title,
    url: raw.url,
    excerpt: raw.excerpt,
    publishedAtIso: raw.publishedAt.toISOString(),
    publishedLabel: formatDateTime(raw.publishedAt, timeZone),
    isOfficial: raw.source.isOfficial,
    isDemo: raw.isDemo,
  }));

  const eventData: EventDetailData = {
    rawItems: evidenceItems,
    caveat: readText(parsedDetails?.caveat),
    evidence: readStringArray(parsedDetails?.evidence),
    facts: buildEventFacts(parsedDetails),
  };

  const project = content.projectProfile;
  const projectData: ProjectDetailData | null = project
    ? {
        repoFullName: project.repoFullName,
        repoUrl: project.repoUrl,
        stars: project.stars,
        growth7d: project.growth7d,
        forks: project.forks,
        language: project.language,
        license: project.license,
        pushedAtLabel: project.pushedAt ? formatFullDate(project.pushedAt, timeZone) : "",
        archived: project.archived,
        useCases: project.useCases,
        benefit: project.benefit || content.whyImportant,
        audience: project.audience,
        prerequisites: project.prerequisites,
        risks: project.risks,
        quickStart: parseQuickStart(project.quickStartJson),
        docsScore: project.docsScore,
        activityScore: project.activityScore,
        utilityScore: project.utilityScore,
        healthScore: project.healthScore,
        rankScore: project.rankScore,
        capturedAtLabel: formatDateTime(project.capturedAt, timeZone),
        difficultyLabel,
      }
    : null;

  const tipData = parseTipDetails(parsedDetails, content.readingMinutes);

  const currentTagKeys = new Set(tags.map((tag) => tag.toLocaleLowerCase("zh-CN")));
  const candidates: RelatedCandidate[] = [];
  for (const row of relatedRows) {
    const rowTags = parseTags(row.tagsJson);
    const shared = rowTags.filter((tag) => currentTagKeys.has(tag.toLocaleLowerCase("zh-CN")));
    if (row.type !== content.type && shared.length === 0) continue;
    candidates.push({
      id: row.id,
      typeLabel: CONTENT_TYPE_LABELS[row.type] ?? "动态",
      contentType: row.type,
      title: row.title,
      readingMinutes: row.readingMinutes,
      reason: shared.length > 0 ? `#${shared[0]}` : "同一内容类型",
      isDemo: row.isDemo,
      matchScore: shared.length * 12 + (row.type === content.type ? 3 : 0),
      editorialScore: row.finalScore,
    });
  }
  candidates.sort((a, b) => b.matchScore - a.matchScore || b.editorialScore - a.editorialScore);
  const related: RelatedContentData[] = candidates.slice(0, 3).map(({ matchScore: _matchScore, editorialScore: _editorialScore, ...item }) => item);

  const statusHidden = content.status === "HIDDEN" || content.hidden;
  const hiddenByUser = initialState.hidden && !statusHidden;
  const stateLabels = [
    initialState.read ? "已读" : "未读",
    initialState.saved ? "已收藏" : null,
    initialState.readLater ? "稍后读" : null,
    initialState.hidden ? "不感兴趣" : null,
  ].filter((label): label is string => Boolean(label));

  return (
    <div className={detailStyles.page}>
      {statusHidden ? (
        <div className={`${detailStyles.banner} ${detailStyles.bannerHidden}`} role="status">
          <span className={detailStyles.bannerIcon} aria-hidden="true"><EyeOff size={19} /></span>
          <div className={detailStyles.bannerCopy}>
            <strong>已隐藏</strong>
            <p>这条内容当前处于隐藏状态，未进入公开信息流。你仍可查看历史解读与来源记录。</p>
          </div>
          <Link href="/feed" className={detailStyles.bannerLink}>返回全部动态</Link>
        </div>
      ) : null}

      {hiddenByUser ? (
        <div className={`${detailStyles.banner} ${detailStyles.bannerPersonal}`} role="status">
          <span className={detailStyles.bannerIcon} aria-hidden="true"><AlertTriangle size={19} /></span>
          <div className={detailStyles.bannerCopy}>
            <strong>已标记为不感兴趣</strong>
            <p>这条内容已从全部动态中隐藏。可在顶部操作栏点击“恢复显示”撤回。</p>
          </div>
        </div>
      ) : null}

      <nav className={detailStyles.breadcrumb} aria-label="面包屑导航">
        <Link href="/feed">
          <ArrowLeft size={14} aria-hidden="true" />
          全部动态
        </Link>
        <ChevronRight size={13} aria-hidden="true" />
        <span aria-current="page">{typeLabel}</span>
      </nav>

      <article>
        <header className={detailStyles.hero} data-type={content.type}>
          <div className={detailStyles.heroTop}>
            <div className={detailStyles.heroBadges}>
              <span className={detailStyles.typeBadge}>{typeLabel}</span>
              {content.isDemo ? (
                <span className={detailStyles.demoBadgeTop}>
                  <span className={detailStyles.demoDot} aria-hidden="true" />
                  Demo Mode · 示例数据
                </span>
              ) : null}
              <span className={detailStyles.credibilityBadge}>
                <ShieldCheck size={13} aria-hidden="true" />
                {credibilityLabel}
              </span>
              <span className={detailStyles.metaBadge}>
                <span className={detailStyles.difficultyDot} aria-hidden="true" />
                {difficultyLabel}
              </span>
              <span className={detailStyles.metaBadge}>
                <Clock size={13} aria-hidden="true" />
                {content.readingMinutes} 分钟阅读
              </span>
            </div>
            <time className={detailStyles.heroTime} dateTime={content.publishedAt.toISOString()}>
              {publishedLabel}
            </time>
          </div>

          <h1 className={detailStyles.heroTitle}>{content.title}</h1>
          {content.originalTitle && content.originalTitle.trim() !== content.title.trim() ? (
            <p className={detailStyles.originalTitle}>原始描述：{content.originalTitle}</p>
          ) : null}
          <p className={detailStyles.oneLine}>{content.oneLine}</p>

          <div className={detailStyles.sourceRow}>
            <span className={detailStyles.sourcePill}>
              <Radio size={14} aria-hidden="true" />
              {content.sourceName}
              {sourceTrust.sourceCount > 1 ? ` · ${sourceTrust.sourceCount} 个来源` : ""}
            </span>
            <span className={detailStyles.datePill}>
              <CalendarDays size={14} aria-hidden="true" />
              {publishedFullLabel} · {publishedRelative}
            </span>
            {project ? (
              <span className={detailStyles.repoPill}>
                <Code2 size={14} aria-hidden="true" />
                {project.repoFullName}
              </span>
            ) : null}
          </div>

          <div className={detailStyles.heroActions}>
            <ContentActionBar contentId={content.id} initialState={initialState} />
            {originalHref !== "#" ? (
              <a
                href={originalHref}
                target="_blank"
                rel="noopener noreferrer"
                className={detailStyles.externalLink}
              >
                查看原文
                <ExternalLink size={15} aria-hidden="true" />
              </a>
            ) : null}
          </div>
        </header>

        <div className={detailStyles.layout}>
          <div className={detailStyles.articleColumn}>
            <section className={detailStyles.articleSection} aria-labelledby="section-summary">
              <div className={detailStyles.sectionHeading}>
                <span className={detailStyles.sectionIndex} aria-hidden="true">01</span>
                <div>
                  <p className={detailStyles.sectionEyebrow}>What happened</p>
                  <h2 id="section-summary">发生了什么</h2>
                </div>
              </div>
              <div className={detailStyles.summaryParagraphs}>
                {(summaryParagraphs.length > 0 ? summaryParagraphs : [content.summary]).map((paragraph, index) => (
                  <p key={`${index}-${paragraph.slice(0, 16)}`}>{paragraph}</p>
                ))}
              </div>
            </section>

            <section className={`${detailStyles.articleSection} ${detailStyles.whyCallout}`} aria-labelledby="section-why">
              <div className={detailStyles.sectionHeading}>
                <span className={detailStyles.sectionIndex} aria-hidden="true">02</span>
                <div>
                  <p className={detailStyles.sectionEyebrow}>Why it matters</p>
                  <h2 id="section-why">为什么重要</h2>
                </div>
              </div>
              <p className={detailStyles.calloutText}>{content.whyImportant}</p>
            </section>

            <div className={detailStyles.dualSections}>
              <section className={`${detailStyles.articleSection} ${detailStyles.impactSection}`} aria-labelledby="section-impact">
                <div className={detailStyles.sectionHeading}>
                  <span className={detailStyles.sectionIndex} aria-hidden="true">03</span>
                  <div>
                    <p className={detailStyles.sectionEyebrow}>Potential impact</p>
                    <h2 id="section-impact">可能产生的影响</h2>
                  </div>
                </div>
                <p className={detailStyles.bodyCopy}>{content.impact}</p>
              </section>

              <section className={`${detailStyles.articleSection} ${detailStyles.nextSection}`} aria-labelledby="section-next">
                <div className={detailStyles.sectionHeading}>
                  <span className={detailStyles.sectionIndex} aria-hidden="true">04</span>
                  <div>
                    <p className={detailStyles.sectionEyebrow}>Next move</p>
                    <h2 id="section-next">下一步</h2>
                  </div>
                </div>
                <p className={detailStyles.bodyCopy}>{content.nextStep}</p>
                <div className={detailStyles.nextHint}>
                  <ArrowRight size={15} aria-hidden="true" />
                  把行动压缩到一次最小验证，再决定是否继续投入。
                </div>
              </section>
            </div>

            {content.type === "EVENT" ? <EventDetail data={eventData} /> : null}
            {content.type === "PROJECT" ? <ProjectDetail project={projectData} /> : null}
            {content.type === "TIP" ? <TipDetail data={tipData} /> : null}
          </div>

          <aside className={detailStyles.rail} aria-label="阅读进度、来源与相关内容">
            <section className={detailStyles.railCard}>
              <div className={detailStyles.railHeader}>
                <span className={detailStyles.railIcon} aria-hidden="true"><BookOpen size={18} /></span>
                <div>
                  <p className={detailStyles.railKicker}>Reading progress</p>
                  <h2>阅读进度</h2>
                </div>
              </div>
              <div className={detailStyles.progressSummary}>
                <strong>{readProgress}%</strong>
                <span>
                  {initialState.read
                    ? "已完成阅读"
                    : readProgress > 0
                      ? `已读到 ${readProgress}%`
                      : "尚未开始"}
                </span>
              </div>
              <div
                className={detailStyles.progressTrack}
                role="progressbar"
                aria-label="阅读进度"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={readProgress}
              >
                <span style={{ width: `${readProgress}%` }} />
              </div>
              <div className={detailStyles.stateBadges} aria-label="当前内容状态">
                {stateLabels.map((label) => (
                  <span key={label} className={detailStyles.stateBadge}>{label}</span>
                ))}
              </div>
              <p className={detailStyles.railNote}>阅读状态会同步到收藏与稍后读，可在顶部操作栏随时调整。</p>
            </section>

            <section className={detailStyles.railCard}>
              <div className={detailStyles.railHeader}>
                <span className={detailStyles.railIcon} aria-hidden="true"><ShieldCheck size={18} /></span>
                <div>
                  <p className={detailStyles.railKicker}>Source trust</p>
                  <h2>来源与可信度</h2>
                </div>
              </div>
              <div className={detailStyles.trustSummary}>
                <div>
                  <strong>{sourceTrust.sourceCount}</strong>
                  <span>个来源</span>
                </div>
                <span className={detailStyles.trustBadge}>
                  <ShieldCheck size={13} aria-hidden="true" />
                  {sourceTrust.credibilityLabel}
                </span>
              </div>
              <p className={detailStyles.trustCopy}>
                平均信源权重 {sourceTrust.averageTrustPercent}%。同一事件的多源印证更容易发现证据缺口，但不等同于事实已经完备。
              </p>
              {sourceTrust.entries.length > 0 ? (
                <ul className={detailStyles.sourceList}>
                  {sourceTrust.entries.slice(0, 6).map((source) => (
                    <li key={source.name}>
                      <span className={detailStyles.sourceDot} aria-hidden="true" />
                      <span className={detailStyles.sourceName}>{source.name}</span>
                      {source.isOfficial ? <span className={detailStyles.sourceTag}>官方</span> : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={detailStyles.railNote}>暂无关联的原始信源名称。</p>
              )}
              {sourceTrust.isDemo ? (
                <div className={detailStyles.demoRailNote}>
                  <Radio size={14} aria-hidden="true" />
                  Demo Mode · 示例信源、可信度与权重仅用于演示。
                </div>
              ) : null}
            </section>

            <section className={detailStyles.railCard}>
              <div className={detailStyles.railHeader}>
                <span className={detailStyles.railIcon} aria-hidden="true"><Sparkles size={18} /></span>
                <div>
                  <p className={detailStyles.railKicker}>Keep exploring</p>
                  <h2>相关内容</h2>
                </div>
                <span className={detailStyles.relatedCount}>{related.length}</span>
              </div>
              {related.length > 0 ? (
                <ul className={detailStyles.relatedList}>
                  {related.map((item) => (
                    <li key={item.id}>
                      <Link href={`/content/${item.id}`} className={detailStyles.relatedItem}>
                        <span className={detailStyles.relatedType} data-type={item.contentType}>{item.typeLabel}</span>
                        <strong>{item.title}</strong>
                        <span className={detailStyles.relatedMeta}>
                          {item.reason} · {item.readingMinutes} 分钟
                          {item.isDemo ? " · 示例" : ""}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={detailStyles.railNote}>暂时没有相同标签或类型的其他内容。</p>
              )}
              <p className={detailStyles.railNote}>
                <Info size={13} aria-hidden="true" />
                按共同标签或内容类型推荐，最多展示 3 条。
              </p>
            </section>

            <div className={detailStyles.railFoot}>
              <Link href="/library">
                <Bookmark size={14} aria-hidden="true" />
                前往收藏与稍后读
              </Link>
            </div>
          </aside>
        </div>
      </article>
    </div>
  );
}


