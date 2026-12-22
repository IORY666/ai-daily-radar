import type { Metadata } from "next";
import OnboardingWizard from "@/components/onboarding/OnboardingWizard";
import type { OnboardingInitial } from "@/components/onboarding/types";
import { prisma } from "@/lib/db";
import { CHANNEL_LABELS, TOPIC_OPTIONS } from "@/lib/types";
import { getCurrentUser } from "@/lib/user";
import { parseJson } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "开始使用 · AI 每日雷达",
  description: "三步设置关注方向、当前水平与推送节奏。",
};

function cleanTopics(value: unknown) {
  if (!Array.isArray(value)) return ["大模型", "Agent", "编程"];
  return Array.from(
    new Set(value.filter((item): item is string => typeof item === "string" && TOPIC_OPTIONS.includes(item))),
  );
}

function cleanChannels(value: unknown) {
  if (!Array.isArray(value)) return ["inapp"];
  const channels = Array.from(
    new Set(value.filter((item): item is string => typeof item === "string" && item in CHANNEL_LABELS)),
  );
  return channels.length ? channels : ["inapp"];
}

function cleanRatios(value: unknown) {
  const raw = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const event = Number(raw.EVENT ?? 0.4);
  const project = Number(raw.PROJECT ?? 0.35);
  const tip = Number(raw.TIP ?? 0.25);
  if (![event, project, tip].every((item) => Number.isFinite(item) && item >= 0)) {
    return { EVENT: 0.4, PROJECT: 0.35, TIP: 0.25 };
  }
  const total = event + project + tip;
  if (total <= 0) return { EVENT: 0.4, PROJECT: 0.35, TIP: 0.25 };
  return { EVENT: event / total, PROJECT: project / total, TIP: tip / total };
}

export default async function OnboardingPage() {
  const user = await getCurrentUser();
  const pref = await prisma.userPreference.findUnique({ where: { userId: user.id } });
  const readingMinutes = Math.min(60, Math.max(5, Math.round((pref?.readingMinutes ?? 15) / 5) * 5));

  const initial: OnboardingInitial = {
    topics: cleanTopics(parseJson<unknown>(pref?.topicsJson, [])),
    level: pref?.level ?? "INTERMEDIATE",
    typeRatios: cleanRatios(parseJson<unknown>(pref?.typeRatiosJson, null)),
    readingMinutes,
    timezone: pref?.timezone ?? "Asia/Shanghai",
    digestTime: pref?.digestTime ?? "09:00",
    frequency: pref?.frequency ?? "DAILY",
    deliveryMode: pref?.deliveryMode ?? "DIGEST",
    channels: cleanChannels(parseJson<unknown>(pref?.channelsJson, ["inapp"])),
    email: pref?.email ?? user.email ?? "",
    dndStart: pref?.dndStart ?? "",
    dndEnd: pref?.dndEnd ?? "",
    paused: pref?.paused ?? false,
    explainDepth: pref?.explainDepth ?? "BALANCED",
    lessNews: pref?.lessNews ?? false,
  };

  return <OnboardingWizard initial={initial} />;
}

