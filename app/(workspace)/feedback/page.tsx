import type { Metadata } from "next";
import FeedbackClient from "@/components/feedback/FeedbackClient";
import {
  FEEDBACK_TYPE_LABELS,
  type FeedbackAffinityRow,
  type FeedbackInitialData,
  type FeedbackRatio,
  type FeedbackTypeAffinityRow,
} from "@/components/feedback/types";
import { prisma } from "@/lib/db";
import { aggregateFeedbackSignals, parsePreferenceSignals, type FeedbackSignal } from "@/lib/ranking";
import { CONTENT_TYPE_LABELS, TOPIC_OPTIONS } from "@/lib/types";
import { getCurrentUser } from "@/lib/user";
import { parseJson } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "兴趣画像 · AI 每日雷达",
  description: "查看议题亲和度、三类内容配比、阅读统计与近期反馈轨迹。",
};

function cleanTags(value: string) {
  const parsed = parseJson<unknown>(value, []);
  return Array.isArray(parsed)
    ? Array.from(new Set(parsed.filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0)))
    : [];
}

function normalizeRatio(value: unknown): FeedbackRatio {
  const raw = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const event = Number(raw.EVENT ?? 0);
  const project = Number(raw.PROJECT ?? 0);
  const tip = Number(raw.TIP ?? 0);
  const total = event + project + tip;
  if (![event, project, tip].every(Number.isFinite) || total <= 0) {
    return { EVENT: 0.4, PROJECT: 0.35, TIP: 0.25 };
  }
  return { EVENT: event / total, PROJECT: project / total, TIP: tip / total };
}

function computeMix(types: string[]): FeedbackRatio {
  const counts: FeedbackRatio = { EVENT: 0, PROJECT: 0, TIP: 0 };
  for (const type of types) {
    if (type === "EVENT" || type === "PROJECT" || type === "TIP") counts[type] += 1;
  }
  const total = counts.EVENT + counts.PROJECT + counts.TIP;
  if (!total) return { EVENT: 0, PROJECT: 0, TIP: 0 };
  return {
    EVENT: counts.EVENT / total,
    PROJECT: counts.PROJECT / total,
    TIP: counts.TIP / total,
  };
}

export default async function FeedbackPage() {
  const user = await getCurrentUser();
  const demoSetting = await prisma.appSetting.findUnique({
    where: { key: "demoMode" },
    select: { valueJson: true },
  });
  const demoMode = parseJson<boolean>(demoSetting?.valueJson, false) === true;

  const [preference, feedbacks, states] = await Promise.all([
    prisma.userPreference.findUnique({ where: { userId: user.id } }),
    prisma.feedback.findMany({
      where: {
        userId: user.id,
        OR: [{ contentItemId: null }, { contentItem: { isDemo: demoMode } }],
      },
      orderBy: { createdAt: "desc" },
      take: 120,
      include: {
        contentItem: {
          select: {
            id: true,
            title: true,
            type: true,
            tagsJson: true,
            sourceName: true,
          },
        },
      },
    }),
    prisma.contentState.findMany({
      where: { userId: user.id, contentItem: { isDemo: demoMode } },
      orderBy: { updatedAt: "desc" },
      include: {
        contentItem: {
          select: {
            id: true,
            title: true,
            type: true,
            tagsJson: true,
            sourceName: true,
            readingMinutes: true,
          },
        },
      },
    }),
  ]);

  const signals: FeedbackSignal[] = feedbacks.map((feedback) => ({
    contentItemId: feedback.contentItemId,
    type: feedback.type,
    value: feedback.value,
    createdAt: feedback.createdAt,
    tags: feedback.contentItem ? cleanTags(feedback.contentItem.tagsJson) : undefined,
    contentType: feedback.contentItem?.type,
  }));
  const aggregate = aggregateFeedbackSignals(signals, new Date());
  const prefSignals = parsePreferenceSignals({
    topicsJson: preference?.topicsJson ?? "[]",
    level: preference?.level ?? "INTERMEDIATE",
    typeRatiosJson: preference?.typeRatiosJson ?? "{\"EVENT\":0.4,\"PROJECT\":0.35,\"TIP\":0.25}",
    explainDepth: preference?.explainDepth ?? "BALANCED",
    lessNews: preference?.lessNews ?? false,
  });

  const configuredTopics = prefSignals.topics;
  const tagNames = new Set<string>([...configuredTopics, ...Object.keys(aggregate.tagAffinity)]);
  for (const feedback of feedbacks) {
    if (!feedback.contentItem) continue;
    for (const tag of cleanTags(feedback.contentItem.tagsJson)) tagNames.add(tag);
  }

  const tagRows: FeedbackAffinityRow[] = Array.from(tagNames)
    .map((name) => {
      const value = aggregate.tagAffinity[name] ?? 0;
      return {
        name,
        value,
        selected: configuredTopics.includes(name),
        isTopic: TOPIC_OPTIONS.includes(name) || configuredTopics.includes(name),
      };
    })
    .sort((a, b) => {
      const strength = Math.abs(b.value) - Math.abs(a.value);
      if (Math.abs(strength) > 0.001) return strength;
      if (a.selected !== b.selected) return a.selected ? -1 : 1;
      return a.name.localeCompare(b.name, "zh-CN");
    });

  const configuredTagRows = tagRows.filter((row) => row.selected);
  const otherTagRows = tagRows.filter((row) => !row.selected);
  const profileTagRows = [...configuredTagRows, ...otherTagRows.slice(0, Math.max(8, 18 - configuredTagRows.length))];

  const typeAffinityRows: FeedbackTypeAffinityRow[] = Object.entries(aggregate.typeAffinity)
    .map(([type, value]) => ({
      type,
      label: CONTENT_TYPE_LABELS[type] ?? type,
      value,
    }))
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));

  const recentHistory = states.slice(0, 14).map((state) => ({
    id: state.id,
    title: state.contentItem.title,
    type: state.contentItem.type,
    tags: cleanTags(state.contentItem.tagsJson),
    sourceName: state.contentItem.sourceName,
    read: state.read,
    saved: state.saved,
    readLater: state.readLater,
    hidden: state.hidden,
    readProgress: state.readProgress,
    readingMinutes: state.contentItem.readingMinutes,
    updatedAt: state.updatedAt.toISOString(),
  }));

  const engagedTypes = states
    .filter((state) => state.read || state.saved || state.readLater)
    .map((state) => state.contentItem.type);

  const recentSignals = feedbacks.slice(0, 12).map((feedback) => ({
    id: feedback.id,
    type: feedback.type,
    typeLabel: FEEDBACK_TYPE_LABELS[feedback.type] ?? feedback.type,
    value: feedback.value,
    createdAt: feedback.createdAt.toISOString(),
    contentTitle: feedback.contentItem?.title ?? null,
    contentType: feedback.contentItem?.type ?? null,
    contentTypeLabel: feedback.contentItem ? CONTENT_TYPE_LABELS[feedback.contentItem.type] ?? feedback.contentItem.type : null,
    tags: feedback.contentItem ? cleanTags(feedback.contentItem.tagsJson) : [],
    note: feedback.note,
  }));

  const initial: FeedbackInitialData = {
    user: {
      name: user.name,
      timezone: preference?.timezone ?? "Asia/Shanghai",
      topics: configuredTopics,
      explainDepth: prefSignals.explainDepth,
      lessNews: prefSignals.lessNews,
    },
    stats: {
      read: states.filter((state) => state.read).length,
      saved: states.filter((state) => state.saved).length,
      readLater: states.filter((state) => state.readLater).length,
      notInterested: states.filter((state) => state.hidden).length,
      totalFeedback: feedbacks.length,
      totalStates: states.length,
    },
    profile: {
      positive: aggregate.positive,
      negative: aggregate.negative,
      tagRows: profileTagRows,
      typeAffinityRows,
    },
    ratios: normalizeRatio(prefSignals.typeRatios),
    actualMix: computeMix(engagedTypes),
    recentHistory,
    recentSignals,
  };

  return <FeedbackClient initial={initial} />;
}


