import type { Metadata } from "next";
import SettingsClient from "@/components/settings/SettingsClient";
import type {
  IntegrationSource,
  IntegrationStatusMap,
  SettingsInitialData,
  SettingsPreferences,
} from "@/components/settings/types";
import { prisma } from "@/lib/db";
import { getIntegrationStatus, getSetting } from "@/lib/settings";
import { getCurrentUser } from "@/lib/user";
import { parseJson } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "设置 · AI 每日雷达",
  description: "调整关注方向、解读深度、推送节奏与服务端集成。",
};

const DEFAULT_TOPICS = ["大模型", "Agent", "编程", "开源项目", "多模态", "产品设计"];
const DEFAULT_RATIOS = { EVENT: 0.4, PROJECT: 0.35, TIP: 0.25 };
const DEFAULT_CHANNELS = ["inapp"];
const VALID_SOURCES: IntegrationSource[] = ["settings", "env", "none"];

function cleanStringArray(value: unknown, fallback: string[]) {
  if (!Array.isArray(value)) return fallback;
  const items = value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  return items.length ? Array.from(new Set(items)) : fallback;
}

function cleanSource(value: string): IntegrationSource {
  return VALID_SOURCES.includes(value as IntegrationSource) ? (value as IntegrationSource) : "none";
}

function cleanRatios(value: unknown) {
  const raw = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const event = Number(raw.EVENT);
  const project = Number(raw.PROJECT);
  const tip = Number(raw.TIP);
  if (![event, project, tip].every((number) => Number.isFinite(number) && number >= 0)) {
    return DEFAULT_RATIOS;
  }
  const total = event + project + tip;
  if (total <= 0) return DEFAULT_RATIOS;
  return {
    EVENT: Number((event / total).toFixed(4)),
    PROJECT: Number((project / total).toFixed(4)),
    TIP: Number((tip / total).toFixed(4)),
  };
}

export default async function SettingsPage() {
  const user = await getCurrentUser();
  const [pref, integrationStatus, demoMode, realtimeThreshold] = await Promise.all([
    prisma.userPreference.findUnique({ where: { userId: user.id } }),
    getIntegrationStatus(user.id),
    getSetting<boolean>("demoMode", true),
    getSetting<number>("realtimeThreshold", 88),
  ]);

  const topics = cleanStringArray(parseJson<unknown>(pref?.topicsJson, DEFAULT_TOPICS), DEFAULT_TOPICS);
  const channels = cleanStringArray(parseJson<unknown>(pref?.channelsJson, DEFAULT_CHANNELS), DEFAULT_CHANNELS);
  const ratios = cleanRatios(parseJson<unknown>(pref?.typeRatiosJson, DEFAULT_RATIOS));
  const readingMinutes = Math.min(180, Math.max(5, pref?.readingMinutes ?? 15));
  const threshold = Number.isFinite(realtimeThreshold) ? Math.min(100, Math.max(0, Math.round(realtimeThreshold))) : 88;

  const preferences: SettingsPreferences = {
    topics,
    level: pref?.level ?? "INTERMEDIATE",
    typeRatios: ratios,
    readingMinutes,
    timezone: pref?.timezone ?? "Asia/Shanghai",
    digestTime: pref?.digestTime ?? "09:00",
    frequency: pref?.frequency ?? "DAILY",
    deliveryMode: pref?.deliveryMode ?? "DIGEST",
    channels,
    email: pref?.email ?? user.email ?? "",
    dndStart: pref?.dndStart ?? "",
    dndEnd: pref?.dndEnd ?? "",
    paused: pref?.paused ?? false,
    explainDepth: pref?.explainDepth ?? "BALANCED",
    lessNews: pref?.lessNews ?? false,
    onboardingComplete: pref?.onboardingComplete ?? false,
  };

  const integrations: IntegrationStatusMap = {
    LLM: {
      configured: integrationStatus.LLM.configured,
      source: cleanSource(integrationStatus.LLM.source),
      hint: integrationStatus.LLM.hint ?? "",
      baseUrl: integrationStatus.LLM.baseUrl ?? "",
      model: integrationStatus.LLM.model ?? "",
    },
    GITHUB: {
      configured: integrationStatus.GITHUB.configured,
      source: cleanSource(integrationStatus.GITHUB.source),
      hint: integrationStatus.GITHUB.hint ?? "",
    },
    RESEND: {
      configured: integrationStatus.RESEND.configured,
      source: cleanSource(integrationStatus.RESEND.source),
      hint: integrationStatus.RESEND.hint ?? "",
      from: integrationStatus.RESEND.from ?? "",
    },
    FEISHU: {
      configured: integrationStatus.FEISHU.configured,
      source: cleanSource(integrationStatus.FEISHU.source),
      hint: integrationStatus.FEISHU.hint ?? "",
    },
  };

  const initial: SettingsInitialData = {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
    preferences,
    integrations,
    app: { demoMode, realtimeThreshold: threshold },
  };

  return <SettingsClient initial={initial} />;
}
