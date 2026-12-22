import type { Metadata } from "next";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ArrowRight, CalendarDays, Quote, Radio } from "lucide-react";
import { TodayDigestSections } from "@/components/today/DigestSections";
import { RightRail } from "@/components/today/RightRail";
import { TodayHero } from "@/components/today/TodayHero";
import { formatDateKeyLong, normalizeTimeZone } from "@/components/today/date";
import type {
  BaseCardView,
  DigestSectionsView,
  EventCardView,
  MustReadCardView,
  ProjectCardView,
  SourceSummary,
  TipCardView,
} from "@/components/today/types";
import { prisma } from "@/lib/db";
import { CONTENT_TYPE_LABELS, CREDIBILITY_LABELS, DIFFICULTY_LABELS } from "@/lib/types";
import { getCurrentUser } from "@/lib/user";
import { formatDateTime, getDateKey, parseJson, relativeTime, unique } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "今日简报",
};

function toRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
    .map((entry) => entry.trim());
}

function normalizeText(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function sourceNamesFor(item: { sourceName: string; sourceNamesJson: string }) {
  const fromJson = normalizeStringArray(parseJson<unknown>(item.sourceNamesJson, []));
  const fallback = item.sourceName.trim() ? [item.sourceName] : [];
  return unique(fromJson.length > 0 ? fromJson : fallback);
}

function EmptyDigestState({ todayLabel }: { todayLabel: string }) {
  return (
    <div className="mx-auto w-full max-w-[1680px] px-4 pb-16 pt-5 sm:px-6 sm:pt-6 lg:px-8 lg:pb-20 xl:px-10">
      <section className="relative overflow-hidden rounded-[28px] border border-line bg-surface shadow-card">
        <div className="grid lg:grid-cols-[minmax(0,1.25fr)_minmax(280px,0.75fr)]">
          <div className="p-6 sm:p-10">
            <span className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-signal-strong">
              <span className="h-2 w-2 rounded-full bg-signal" aria-hidden="true" />
              每日简报 / DAILY BRIEF
            </span>
            <p className="mt-5 font-display text-lg font-semibold text-teal-strong">今日简报</p>
            <h1 className="mt-2 break-words font-display text-[clamp(2rem,4.3vw,3.5rem)] font-semibold leading-[1.15] tracking-[-0.035em] text-ink">
              今天还没有简报
            </h1>
            <p className="mt-4 max-w-2xl text-[15px] leading-8 text-ink-soft">
              今天是 {todayLabel}。AI Pulse 尚未生成今天可发布的 DailyDigest。你可以前往管理后台触发采集与生成，或先检查数据源与任务状态。
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/admin"
                className="inline-flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-canvas transition-colors hover:bg-signal hover:text-night"
              >
                前往管理后台
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/feed"
                className="inline-flex h-10 items-center rounded-full border border-line bg-surface-raised px-4 text-sm font-semibold text-ink-soft transition-colors hover:border-line-strong hover:text-ink"
              >
                先看全部动态
              </Link>
            </div>
          </div>

          <div className="relative flex min-h-[270px] items-center justify-center overflow-hidden border-t border-white/10 bg-night p-8 lg:border-l lg:border-t-0">
            <div className="absolute h-56 w-56 rounded-full border border-white/10" aria-hidden="true" />
            <div className="absolute h-40 w-40 rounded-full border border-teal/25" aria-hidden="true" />
            <div className="absolute h-24 w-24 rounded-full border border-white/10" aria-hidden="true" />
            <div
              className="absolute h-56 w-56 rounded-full opacity-70"
              style={{ background: "radial-gradient(circle, rgba(58,177,164,.18), transparent 66%)" }}
              aria-hidden="true"
            />
            <div className="relative text-center text-[#f7f0e5]">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/12 bg-white/[0.07] text-[#84d0c5]">
                <Radio className="h-6 w-6" aria-hidden="true" />
              </span>
              <p className="mt-4 font-display text-xl font-semibold">等待今日信号</p>
              <p className="mt-2 text-xs leading-5 text-white/60">生成后会按必看、大事、项目与技巧编排。</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export default async function TodayPage() {
  const user = await getCurrentUser();
  const preference = await prisma.userPreference.findUnique({
    where: { userId: user.id },
    select: { timezone: true },
  });
  const timeZone = normalizeTimeZone(preference?.timezone);
  const now = new Date();
  const todayKey = getDateKey(now, timeZone);
  const demoSetting = await prisma.appSetting.findUnique({
    where: { key: "demoMode" },
    select: { valueJson: true },
  });
  const demoMode = parseJson<boolean>(demoSetting?.valueJson, false) === true;

  const digestInclude = {
    items: {
      where: { contentItem: { status: "PUBLISHED", hidden: false, isDemo: demoMode } },
      orderBy: [{ position: "asc" as const }, { id: "asc" as const }],
      include: {
        contentItem: {
          include: {
            projectProfile: true,
            states: {
              where: { userId: user.id },
              take: 1,
              select: { read: true, saved: true, readLater: true, hidden: true },
            },
          },
        },
      },
    },
  } satisfies Prisma.DailyDigestInclude;

  const todayDigest = await prisma.dailyDigest.findFirst({
    where: { userId: user.id, digestDate: todayKey, status: "PUBLISHED", isDemo: demoMode },
    include: digestInclude,
  });

  const digest =
    todayDigest ??
    (await prisma.dailyDigest.findFirst({
      where: { userId: user.id, status: "PUBLISHED", isDemo: demoMode },
      orderBy: [{ digestDate: "desc" }, { generatedAt: "desc" }],
      include: digestInclude,
    }));

  const todayLabel = formatDateKeyLong(todayKey);
  if (!digest) {
    return <EmptyDigestState todayLabel={todayLabel} />;
  }

  const digestTimeZone = normalizeTimeZone(digest.timezone, timeZone);
  const digestDateLabel = formatDateKeyLong(digest.digestDate);
  const generatedAtLabel = formatDateTime(digest.generatedAt, digestTimeZone);
  const isStale = digest.digestDate !== todayKey;

  const mustRead: MustReadCardView[] = [];
  const events: EventCardView[] = [];
  const projects: ProjectCardView[] = [];
  const tips: TipCardView[] = [];
  const sourceCounts = new Map<string, number>();

  for (const entry of digest.items) {
    const item = entry.contentItem;
    const state = item.states[0];
    const tags = normalizeStringArray(parseJson<unknown>(item.tagsJson, []));
    const details = toRecord(parseJson<unknown>(item.detailsJson, {}));

    const base: BaseCardView = {
      id: item.id,
      contentType: item.type,
      typeLabel: CONTENT_TYPE_LABELS[item.type] ?? item.type,
      title: item.title,
      oneLine: item.oneLine,
      whyImportant: item.whyImportant,
      sourceName: item.sourceName,
      sourceUrl: item.sourceUrl,
      tags,
      credibility: item.credibility,
      credibilityLabel: CREDIBILITY_LABELS[item.credibility] ?? item.credibility,
      readingMinutes: item.readingMinutes,
      publishedLabel: relativeTime(item.publishedAt, now),
      isDemo: digest.isDemo || item.isDemo,
      reason: entry.reason,
      initial: {
        read: state?.read ?? false,
        saved: state?.saved ?? false,
        readLater: state?.readLater ?? false,
        hidden: state?.hidden ?? false,
      },
    };

    for (const sourceName of sourceNamesFor(item)) {
      sourceCounts.set(sourceName, (sourceCounts.get(sourceName) ?? 0) + 1);
    }

    switch (entry.section) {
      case "MUST_READ": {
        mustRead.push({ ...base, kind: "must" });
        break;
      }
      case "EVENT": {
        events.push({
          ...base,
          kind: "event",
          evidence: normalizeStringArray(details.evidence),
          caveat: normalizeText(details.caveat),
        });
        break;
      }
      case "PROJECT": {
        const profile = item.projectProfile;
        const quickStarts = profile ? parseJson<unknown>(profile.quickStartJson, []) : [];
        projects.push({
          ...base,
          kind: "project",
          difficultyLabel: DIFFICULTY_LABELS[item.difficulty] ?? item.difficulty,
          project: profile
            ? {
                repoFullName: profile.repoFullName,
                repoUrl: profile.repoUrl,
                stars: profile.stars,
                growth7d: profile.growth7d,
                language: profile.language,
                license: profile.license,
                quickStartCount: Array.isArray(quickStarts) ? quickStarts.length : 0,
                risk: profile.risks,
                useCases: profile.useCases,
                benefit: profile.benefit || item.whyImportant,
                audience: profile.audience,
                healthScore: profile.healthScore,
              }
            : null,
        });
        break;
      }
      case "TIP": {
        const minutesValue =
          typeof details.minutes === "number" && Number.isFinite(details.minutes) ? details.minutes : null;
        tips.push({
          ...base,
          kind: "tip",
          difficultyLabel: DIFFICULTY_LABELS[item.difficulty] ?? item.difficulty,
          tip: {
            scenario: normalizeText(details.scenario),
            steps: normalizeStringArray(details.steps),
            promptExample: normalizeText(details.promptExample),
            expectedOutcome: normalizeText(details.expectedOutcome),
            minutes: minutesValue,
          },
        });
        break;
      }
      default:
        break;
    }
  }

  const sources: SourceSummary[] = Array.from(sourceCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-CN"));

  const actionSteps = normalizeStringArray(parseJson<unknown>(digest.actionStepsJson, []));
  const sections: DigestSectionsView = { mustRead, events, projects, tips };
  const sectionCounts = {
    mustRead: mustRead.length,
    events: events.length,
    projects: projects.length,
    tips: tips.length,
  };

  return (
    <div className="mx-auto w-full max-w-[1680px] px-4 pb-16 pt-5 sm:px-6 sm:pt-6 lg:px-8 lg:pb-20 xl:px-10">
      {isStale ? (
        <div
          role="status"
          className="mb-4 flex flex-col gap-3 rounded-2xl border border-amber/30 bg-amber-soft px-4 py-3.5 text-sm text-ink-soft sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-start gap-3">
            <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-amber-strong" aria-hidden="true" />
            <p className="break-words leading-6">
              <span className="font-semibold text-amber-strong">非今日简报</span> · 今天（{todayLabel}）尚无已发布简报，当前展示最近一期（{digestDateLabel}）。
            </p>
          </div>
          <Link
            href="/admin"
            className="inline-flex shrink-0 items-center gap-1 self-start text-xs font-bold text-amber-strong transition-colors hover:text-ink sm:self-auto"
          >
            查看生成状态
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      <TodayHero
        digestDateLabel={digestDateLabel}
        digestDateKey={digest.digestDate}
        generatedAtLabel={generatedAtLabel}
        title={digest.title}
        intro={digest.intro}
        isDemo={digest.isDemo}
        isStale={isStale}
        totalItems={digest.items.length}
        estimatedMinutes={digest.estimatedMinutes}
        sourceCount={sources.length}
        sectionCounts={sectionCounts}
      />

      <div
        role="group"
        className="hide-scrollbar mt-5 flex items-center gap-3 overflow-x-auto pb-1"
        aria-label="今日阅读时间线"
      >
        <span className="inline-flex shrink-0 items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-signal-strong">
          <span className="h-1.5 w-1.5 rounded-full bg-signal" aria-hidden="true" />
          阅读时间线
        </span>
        <span className="h-px min-w-5 flex-1 bg-line-strong" aria-hidden="true" />
        <div className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[11px] font-medium text-muted">
          <span>必看</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
          <span>大事</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
          <span>项目</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
          <span>技巧</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
          <span>行动</span>
        </div>
      </div>

      <div className="mt-4 grid gap-6 2xl:grid-cols-[minmax(0,1fr)_368px] 2xl:items-start">
        <div className="min-w-0 space-y-7">
          <section
            aria-label="今日一句话"
            className="relative overflow-hidden rounded-[24px] border border-teal/20 bg-surface p-5 shadow-card sm:p-6"
          >
            <span className="absolute inset-y-0 left-0 w-1 bg-teal" aria-hidden="true" />
            <div className="flex items-start gap-4">
              <span className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-soft text-teal-strong sm:flex">
                <Quote className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-teal/25 bg-teal-soft px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-teal-strong">
                    <span className="h-1.5 w-1.5 rounded-full bg-teal" aria-hidden="true" />
                    Signal / 今日一句话
                  </span>
                  <span className="text-[11px] text-muted">先抓住今天的主线</span>
                </div>
                <blockquote
                  className="mt-3 break-words font-display text-[clamp(1.15rem,2vw,1.55rem)] font-semibold leading-[1.68] tracking-[-0.01em] text-ink"
                >
                  {digest.oneLine}
                </blockquote>
              </div>
            </div>
          </section>

          <TodayDigestSections sections={sections} />
        </div>

        <RightRail
          actionTitle={digest.actionTitle}
          actionSteps={actionSteps}
          actionMinutes={digest.actionMinutes}
          reviewQuestion={digest.reviewQuestion}
          sources={sources}
          isDemo={digest.isDemo}
        />
      </div>
    </div>
  );
}







