import type { UserPreference } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { parseJson } from "@/lib/utils";
import { getCurrentUser } from "@/lib/user";
import { errorResponse, isJsonObject, json, readJsonObject } from "../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LEVELS = ["BEGINNER", "INTERMEDIATE", "ADVANCED"] as const;
const FREQUENCIES = ["DAILY", "WEEKDAYS", "WEEKLY"] as const;
const DELIVERY_MODES = ["DIGEST", "REALTIME", "BOTH"] as const;
const CHANNELS = ["inapp", "email", "feishu"] as const;
const EXPLAIN_DEPTHS = ["BASIC", "BALANCED", "DEEP", "PRACTICAL"] as const;

const DEFAULT_PREFERENCE = {
  topics: ["大模型", "Agent", "编程", "开源项目", "多模态", "产品设计"],
  level: "INTERMEDIATE",
  typeRatios: { EVENT: 0.4, PROJECT: 0.35, TIP: 0.25 },
  readingMinutes: 15,
  timezone: "Asia/Shanghai",
  digestTime: "09:00",
  frequency: "DAILY",
  deliveryMode: "DIGEST",
  channels: ["inapp"],
  email: "",
  dndStart: "",
  dndEnd: "",
  paused: false,
  explainDepth: "BALANCED",
  lessNews: false,
  onboardingComplete: true,
};

type NormalizedPreference = typeof DEFAULT_PREFERENCE;

function isIanaTimezone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function round4(value: number) {
  return Math.round(value * 10000) / 10000;
}

function normalizeRatios(value: unknown): NormalizedPreference["typeRatios"] {
  if (!isJsonObject(value)) return { ...DEFAULT_PREFERENCE.typeRatios };
  const event = Number(value.EVENT);
  const project = Number(value.PROJECT);
  const tip = Number(value.TIP);
  if (![event, project, tip].every((item) => Number.isFinite(item) && item >= 0)) {
    return { ...DEFAULT_PREFERENCE.typeRatios };
  }
  const total = event + project + tip;
  if (total <= 0) return { ...DEFAULT_PREFERENCE.typeRatios };
  const normalizedEvent = round4(event / total);
  const normalizedProject = round4(project / total);
  const normalizedTip = round4(Math.max(0, 1 - normalizedEvent - normalizedProject));
  return { EVENT: normalizedEvent, PROJECT: normalizedProject, TIP: normalizedTip };
}

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) return null;
  return [...new Set(value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))];
}

function normalizePreference(preference: UserPreference | null): NormalizedPreference {
  const storedTopics = normalizeStringArray(parseJson<unknown>(preference?.topicsJson, null));
  const storedRatios = parseJson<unknown>(preference?.typeRatiosJson, DEFAULT_PREFERENCE.typeRatios);
  const storedChannels = normalizeStringArray(parseJson<unknown>(preference?.channelsJson, null));
  return {
    topics: storedTopics ?? [...DEFAULT_PREFERENCE.topics],
    level: preference?.level ?? DEFAULT_PREFERENCE.level,
    typeRatios: normalizeRatios(storedRatios),
    readingMinutes: preference?.readingMinutes ?? DEFAULT_PREFERENCE.readingMinutes,
    timezone: preference?.timezone ?? DEFAULT_PREFERENCE.timezone,
    digestTime: preference?.digestTime ?? DEFAULT_PREFERENCE.digestTime,
    frequency: preference?.frequency ?? DEFAULT_PREFERENCE.frequency,
    deliveryMode: preference?.deliveryMode ?? DEFAULT_PREFERENCE.deliveryMode,
    channels: storedChannels ?? [...DEFAULT_PREFERENCE.channels],
    email: preference?.email ?? "",
    dndStart: preference?.dndStart ?? "",
    dndEnd: preference?.dndEnd ?? "",
    paused: preference?.paused ?? DEFAULT_PREFERENCE.paused,
    explainDepth: preference?.explainDepth ?? DEFAULT_PREFERENCE.explainDepth,
    lessNews: preference?.lessNews ?? DEFAULT_PREFERENCE.lessNews,
    onboardingComplete: preference?.onboardingComplete ?? DEFAULT_PREFERENCE.onboardingComplete,
  };
}

const ratioSchema = z
  .object({
    EVENT: z.number().refine(Number.isFinite, "EVENT 比例必须是有限数字").min(0, "EVENT 比例不能小于 0").max(1, "EVENT 比例不能大于 1"),
    PROJECT: z.number().refine(Number.isFinite, "PROJECT 比例必须是有限数字").min(0, "PROJECT 比例不能小于 0").max(1, "PROJECT 比例不能大于 1"),
    TIP: z.number().refine(Number.isFinite, "TIP 比例必须是有限数字").min(0, "TIP 比例不能小于 0").max(1, "TIP 比例不能大于 1"),
  })
  .refine((ratios) => ratios.EVENT + ratios.PROJECT + ratios.TIP > 0, "三类内容比例之和必须大于 0")
  .transform(normalizeRatios);

const nullableTime = z.union([z.string().regex(TIME_RE, "时间格式必须为 HH:mm"), z.literal(""), z.null()]).optional();

const schema = z
  .object({
    topics: z
      .array(z.string().trim().min(1, "话题不能为空").max(60, "话题过长"))
      .max(50, "话题数量不能超过 50 个")
      .transform((items) => [...new Set(items)])
      .optional(),
    level: z.enum(LEVELS).optional(),
    typeRatios: ratioSchema.optional(),
    readingMinutes: z.number().int("阅读分钟数必须是整数").min(5, "阅读分钟数不能少于 5").max(60, "阅读分钟数不能超过 60").optional(),
    timezone: z.string().trim().min(1, "时区不能为空").max(100, "时区名称过长").refine(isIanaTimezone, "时区必须是有效的 IANA 时区").optional(),
    digestTime: z.string().regex(TIME_RE, "digestTime 必须为 HH:mm").optional(),
    frequency: z.enum(FREQUENCIES).optional(),
    deliveryMode: z.enum(DELIVERY_MODES).optional(),
    channels: z
      .array(z.enum(CHANNELS))
      .max(20, "渠道格式无效")
      .transform((items) => [...new Set(items)])
      .optional(),
    email: z
      .union([
        z
          .string()
          .trim()
          .max(254, "邮箱过长")
          .refine((value) => value === "" || EMAIL_RE.test(value), "邮箱格式无效"),
        z.null(),
      ])
      .optional(),
    dndStart: nullableTime,
    dndEnd: nullableTime,
    paused: z.boolean().optional(),
    explainDepth: z.enum(EXPLAIN_DEPTHS).optional(),
    lessNews: z.boolean().optional(),
    onboardingComplete: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), "至少提供一个需要更新的字段");

export async function GET() {
  try {
    const user = await getCurrentUser();
    const preference = await prisma.userPreference.findUnique({ where: { userId: user.id } });
    return json(normalizePreference(preference));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await readJsonObject(request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return json({ ok: false, error: parsed.error.issues[0]?.message ?? "偏好设置参数无效" }, 400);
    }

    const user = await getCurrentUser();
    const existing = await prisma.userPreference.findUnique({ where: { userId: user.id } });
    const current = normalizePreference(existing);
    const input = parsed.data;
    const next: NormalizedPreference = {
      topics: input.topics ?? current.topics,
      level: input.level ?? current.level,
      typeRatios: input.typeRatios ?? current.typeRatios,
      readingMinutes: input.readingMinutes ?? current.readingMinutes,
      timezone: input.timezone ?? current.timezone,
      digestTime: input.digestTime ?? current.digestTime,
      frequency: input.frequency ?? current.frequency,
      deliveryMode: input.deliveryMode ?? current.deliveryMode,
      channels: input.channels ?? current.channels,
      email: input.email !== undefined ? input.email ?? "" : current.email,
      dndStart: input.dndStart !== undefined ? input.dndStart ?? "" : current.dndStart,
      dndEnd: input.dndEnd !== undefined ? input.dndEnd ?? "" : current.dndEnd,
      paused: input.paused ?? current.paused,
      explainDepth: input.explainDepth ?? current.explainDepth,
      lessNews: input.lessNews ?? current.lessNews,
      onboardingComplete: input.onboardingComplete ?? current.onboardingComplete,
    };

    const data = {
      topicsJson: JSON.stringify(next.topics),
      level: next.level,
      typeRatiosJson: JSON.stringify(next.typeRatios),
      readingMinutes: next.readingMinutes,
      timezone: next.timezone,
      digestTime: next.digestTime,
      frequency: next.frequency,
      deliveryMode: next.deliveryMode,
      channelsJson: JSON.stringify(next.channels),
      email: next.email || null,
      dndStart: next.dndStart || null,
      dndEnd: next.dndEnd || null,
      paused: next.paused,
      explainDepth: next.explainDepth,
      lessNews: next.lessNews,
      onboardingComplete: next.onboardingComplete,
    };

    const saved = await prisma.userPreference.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...data },
      update: data,
    });
    return json(normalizePreference(saved));
  } catch (error) {
    return errorResponse(error);
  }
}