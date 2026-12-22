import { clamp, parseJson } from "@/lib/utils";

export interface RankableContent {
  id: string;
  type: string;
  tags: string[];
  impactScore: number;
  utilityScore: number;
  trustScore: number;
  completenessScore: number;
  freshnessScore: number;
  baseScore: number;
  feedbackScore?: number;
  publishedAt: Date | string;
}

export interface PreferenceSignals {
  topics: string[];
  level: string;
  typeRatios: { EVENT: number; PROJECT: number; TIP: number };
  explainDepth: string;
  lessNews: boolean;
}

export interface FeedbackSignal {
  contentItemId?: string | null;
  type: string;
  value?: number;
  createdAt?: Date | string;
  tags?: string[];
  contentType?: string;
}

export const FEEDBACK_VALUES: Record<string, number> = {
  VIEW: 0.15,
  OPEN: 0.35,
  READ: 0.5,
  FINISH: 1.2,
  SAVE: 1.0,
  READ_LATER: 0.3,
  NOT_INTERESTED: -1.6,
  QUICK_SKIP: -0.8,
  MORE_BASIC: 0.1,
  MORE_DEEP: 0.1,
  MORE_PRACTICAL: 0.25,
  LESS_NEWS: -0.2,
};

export function freshnessScore(publishedAt: Date | string, now = new Date()) {
  const ageHours = Math.max(0, (now.getTime() - new Date(publishedAt).getTime()) / 3_600_000);
  return Math.round(clamp(100 * Math.exp(-ageHours / 72), 0, 100));
}

export function sourceConfidenceBonus(sourceCount: number) {
  return clamp(55 + Math.max(0, sourceCount - 1) * 16, 55, 100);
}

export function calculateBaseScore(input: {
  trustScore: number;
  impactScore: number;
  freshnessScore: number;
  topicMatch?: number;
  sourceCount?: number;
  completenessScore: number;
  utilityScore: number;
}) {
  const value =
    clamp(input.trustScore) * 0.15 +
    clamp(input.impactScore) * 0.25 +
    clamp(input.freshnessScore) * 0.12 +
    clamp(input.topicMatch ?? 60) * 0.2 +
    sourceConfidenceBonus(input.sourceCount ?? 1) * 0.08 +
    clamp(input.completenessScore) * 0.1 +
    clamp(input.utilityScore) * 0.1;
  return Number(value.toFixed(2));
}

export function recencyWeight(createdAt: Date | string | undefined, now = new Date()) {
  if (!createdAt) return 1;
  const days = Math.max(0, (now.getTime() - new Date(createdAt).getTime()) / 86_400_000);
  return Math.exp(-days / 30);
}

export function aggregateFeedbackSignals(feedbacks: FeedbackSignal[], now = new Date()) {
  let positive = 0;
  let negative = 0;
  const tagScores = new Map<string, { sum: number; weight: number }>();
  const typeScores = new Map<string, { sum: number; weight: number }>();
  for (const event of feedbacks) {
    const base = FEEDBACK_VALUES[event.type] ?? event.value ?? 0;
    if (!base) continue;
    const weight = recencyWeight(event.createdAt, now);
    const delta = base * weight;
    if (delta >= 0) positive += delta;
    else negative += Math.abs(delta);
    if (event.tags?.length) {
      for (const tag of event.tags) {
        const current = tagScores.get(tag) ?? { sum: 0, weight: 0 };
        current.sum += delta;
        current.weight += weight;
        tagScores.set(tag, current);
      }
    }
    if (event.contentType) {
      const current = typeScores.get(event.contentType) ?? { sum: 0, weight: 0 };
      current.sum += delta;
      current.weight += weight;
      typeScores.set(event.contentType, current);
    }
  }
  return {
    positive: Number(positive.toFixed(2)),
    negative: Number(negative.toFixed(2)),
    tagAffinity: Object.fromEntries([...tagScores.entries()].map(([tag, v]) => [tag, v.sum / Math.max(0.4, v.weight)])),
    typeAffinity: Object.fromEntries([...typeScores.entries()].map(([type, v]) => [type, v.sum / Math.max(0.4, v.weight)])),
  };
}

export function topicMatchScore(tags: string[], topics: string[]) {
  if (!topics.length) return 60;
  const normalizedTopics = topics.map((t) => t.toLowerCase());
  const normalizedTags = tags.map((t) => t.toLowerCase());
  let matches = 0;
  for (const topic of normalizedTopics) {
    if (normalizedTags.some((tag) => tag === topic || tag.includes(topic) || topic.includes(tag))) matches += 1;
  }
  return clamp(34 + (matches / Math.max(1, Math.min(3, topics.length))) * 66, 25, 100);
}

export function personalizedScore(
  content: RankableContent,
  signals: PreferenceSignals,
  feedbacks: FeedbackSignal[] = [],
  now = new Date(),
) {
  const topics = signals.topics;
  const aggregates = aggregateFeedbackSignals(feedbacks, now);
  const topicMatch = topicMatchScore(content.tags, topics);
  const fresh = freshnessScore(content.publishedAt, now);
  const base =
    content.baseScore ||
    calculateBaseScore({
      trustScore: content.trustScore,
      impactScore: content.impactScore,
      freshnessScore: fresh,
      topicMatch,
      completenessScore: content.completenessScore,
      utilityScore: content.utilityScore,
    });

  const tagValues = content.tags.map((tag) => aggregates.tagAffinity[tag] ?? 0).filter(Boolean);
  const tagAffinity = tagValues.length ? tagValues.reduce((sum, value) => sum + value, 0) / tagValues.length : 0;
  const ratio = signals.typeRatios[content.type as keyof typeof signals.typeRatios] ?? 0.33;
  const typeBias = (ratio - 0.33) * 22 + (aggregates.typeAffinity[content.type] ?? 0) * 6;
  const depthBias =
    signals.explainDepth === "PRACTICAL" && content.type === "TIP"
      ? 5
      : signals.explainDepth === "DEEP" && content.type === "EVENT"
        ? 2.5
        : 0;
  const lessNewsPenalty = signals.lessNews && content.type === "EVENT" ? 8 : 0;
  const topicBoost = (topicMatch - 60) * 0.22;
  const feedbackDelta = clamp(tagAffinity * 9 + typeBias + depthBias - lessNewsPenalty, -22, 18);
  return Number(clamp(base + topicBoost + feedbackDelta, 0, 100).toFixed(2));
}

export function parsePreferenceSignals(pref: {
  topicsJson: string;
  level: string;
  typeRatiosJson: string;
  explainDepth: string;
  lessNews: boolean;
}): PreferenceSignals {
  const ratios = parseJson(pref.typeRatiosJson, { EVENT: 0.4, PROJECT: 0.35, TIP: 0.25 });
  const total = Math.max(0.01, (ratios.EVENT ?? 0) + (ratios.PROJECT ?? 0) + (ratios.TIP ?? 0));
  return {
    topics: parseJson<string[]>(pref.topicsJson, []),
    level: pref.level,
    typeRatios: {
      EVENT: (ratios.EVENT ?? 0) / total,
      PROJECT: (ratios.PROJECT ?? 0) / total,
      TIP: (ratios.TIP ?? 0) / total,
    },
    explainDepth: pref.explainDepth,
    lessNews: pref.lessNews,
  };
}

export interface RankedItem extends RankableContent {
  finalScore: number;
  topicMatch: number;
}

export function rankForUser<T extends RankableContent>(
  items: T[],
  signals: PreferenceSignals,
  feedbacks: FeedbackSignal[] = [],
  now = new Date(),
): Array<T & { finalScore: number; topicMatch: number }> {
  return items
    .map((item) => ({
      ...item,
      finalScore: personalizedScore(item, signals, feedbacks, now),
      topicMatch: topicMatchScore(item.tags, signals.topics),
    }))
    .sort((a, b) => b.finalScore - a.finalScore);
}

export interface DigestSelection<T extends RankableContent> {
  mustRead: T[];
  events: T[];
  projects: T[];
  tips: T[];
}

export function selectDigestSections<T extends RankableContent>(
  ranked: Array<T & { finalScore: number }>,
  options: { mustRead?: number; events?: number; projects?: number; tips?: number } = {},
): DigestSelection<T> {
  const limits = { mustRead: 3, events: 3, projects: 3, tips: 3, ...options };
  const used = new Set<string>();
  const take = (pool: T[], limit: number) => {
    const picked: T[] = [];
    for (const item of pool) {
      if (picked.length >= limit) break;
      if (used.has(item.id)) continue;
      picked.push(item);
      used.add(item.id);
    }
    return picked;
  };
  const mustRead = take(ranked, limits.mustRead);
  const events = take(ranked.filter((item) => item.type === "EVENT"), limits.events);
  const projects = take(ranked.filter((item) => item.type === "PROJECT"), limits.projects);
  const tips = take(ranked.filter((item) => item.type === "TIP"), limits.tips);
  return { mustRead, events, projects, tips };
}
