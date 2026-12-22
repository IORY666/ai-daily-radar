import { prisma } from "@/lib/db";
import { clamp, parseJson } from "@/lib/utils";
import { FEEDBACK_VALUES } from "@/lib/ranking";
import { recalculateContentScores } from "@/lib/pipeline/process";

export type ContentAction =
  | "OPEN"
  | "READ"
  | "UNREAD"
  | "FINISH"
  | "SAVE"
  | "UNSAVE"
  | "READ_LATER"
  | "REMOVE_LATER"
  | "NOT_INTERESTED"
  | "RESTORE";

const actionToFeedback: Partial<Record<ContentAction, string>> = {
  OPEN: "OPEN",
  READ: "READ",
  FINISH: "FINISH",
  SAVE: "SAVE",
  UNSAVE: "UNSAVE",
  READ_LATER: "READ_LATER",
  NOT_INTERESTED: "NOT_INTERESTED",
  RESTORE: "RESTORE",
};

export async function applyContentAction(input: {
  userId: string;
  contentId: string;
  action: ContentAction;
  source?: string;
  progress?: number;
}) {
  const content = await prisma.contentItem.findUnique({ where: { id: input.contentId }, select: { id: true, type: true, tagsJson: true } });
  if (!content) throw new Error("内容不存在");
  const existing = await prisma.contentState.findUnique({
    where: { userId_contentItemId: { userId: input.userId, contentItemId: input.contentId } },
  });
  const next = {
    read: existing?.read ?? false,
    saved: existing?.saved ?? false,
    readLater: existing?.readLater ?? false,
    hidden: existing?.hidden ?? false,
    readProgress: existing?.readProgress ?? 0,
  };
  let changed = true;
  switch (input.action) {
    case "OPEN":
      next.readProgress = Math.max(next.readProgress, clamp(input.progress ?? 20, 0, 100));
      break;
    case "READ":
      changed = !next.read;
      next.read = true;
      next.readProgress = 100;
      break;
    case "UNREAD":
      changed = next.read;
      next.read = false;
      next.readProgress = Math.min(next.readProgress, 40);
      break;
    case "FINISH":
      changed = !(next.read && next.readProgress === 100);
      next.read = true;
      next.readProgress = 100;
      break;
    case "SAVE":
      changed = !next.saved;
      next.saved = true;
      next.hidden = false;
      break;
    case "UNSAVE":
      changed = next.saved;
      next.saved = false;
      break;
    case "READ_LATER":
      changed = !next.readLater;
      next.readLater = true;
      next.hidden = false;
      break;
    case "REMOVE_LATER":
      changed = next.readLater;
      next.readLater = false;
      break;
    case "NOT_INTERESTED":
      changed = !next.hidden;
      next.hidden = true;
      next.readLater = false;
      break;
    case "RESTORE":
      changed = next.hidden;
      next.hidden = false;
      break;
  }

  const state = await prisma.contentState.upsert({
    where: { userId_contentItemId: { userId: input.userId, contentItemId: input.contentId } },
    create: { userId: input.userId, contentItemId: input.contentId, ...next },
    update: next,
  });

  const feedbackType = actionToFeedback[input.action];
  if (changed && feedbackType && feedbackType !== "OPEN") {
    await prisma.feedback.create({
      data: {
        userId: input.userId,
        contentItemId: content.id,
        type: feedbackType,
        value: FEEDBACK_VALUES[feedbackType] ?? 0,
        contextJson: JSON.stringify({ source: input.source ?? "web" }),
      },
    });
  }
  if (changed && feedbackType) {
    await recalculateContentScores(input.userId).catch(() => undefined);
  }
  return state;
}

export type PreferenceFeedback = "MORE_BASIC" | "MORE_DEEP" | "MORE_PRACTICAL" | "LESS_NEWS" | "BALANCED";

export async function applyPreferenceFeedback(userId: string, type: PreferenceFeedback) {
  const pref = await prisma.userPreference.findUnique({ where: { userId } });
  if (!pref) throw new Error("偏好设置不存在");
  const ratios = parseJson<{ EVENT: number; PROJECT: number; TIP: number }>(pref.typeRatiosJson, {
    EVENT: 0.4,
    PROJECT: 0.35,
    TIP: 0.25,
  });
  let explainDepth = pref.explainDepth;
  let lessNews = pref.lessNews;
  if (type === "MORE_BASIC") explainDepth = "BASIC";
  if (type === "MORE_DEEP") explainDepth = "DEEP";
  if (type === "MORE_PRACTICAL") {
    explainDepth = "PRACTICAL";
    ratios.EVENT = clamp(ratios.EVENT - 0.1, 0.1, 0.8);
    ratios.PROJECT = clamp(ratios.PROJECT + 0.04, 0.1, 0.8);
    ratios.TIP = clamp(ratios.TIP + 0.06, 0.1, 0.8);
  }
  if (type === "LESS_NEWS") {
    lessNews = true;
    ratios.EVENT = clamp(ratios.EVENT - 0.12, 0.08, 0.8);
    ratios.PROJECT = clamp(ratios.PROJECT + 0.06, 0.1, 0.8);
    ratios.TIP = clamp(ratios.TIP + 0.06, 0.1, 0.8);
  }
  if (type === "BALANCED") {
    explainDepth = "BALANCED";
    lessNews = false;
    ratios.EVENT = 0.4;
    ratios.PROJECT = 0.35;
    ratios.TIP = 0.25;
  }
  const sum = ratios.EVENT + ratios.PROJECT + ratios.TIP;
  ratios.EVENT = Number((ratios.EVENT / sum).toFixed(3));
  ratios.PROJECT = Number((ratios.PROJECT / sum).toFixed(3));
  ratios.TIP = Number((1 - ratios.EVENT - ratios.PROJECT).toFixed(3));
  await prisma.userPreference.update({
    where: { userId },
    data: { explainDepth, lessNews, typeRatiosJson: JSON.stringify(ratios) },
  });
  await prisma.feedback.create({
    data: { userId, type, value: type === "BALANCED" ? 0 : 0.1, contextJson: JSON.stringify({ source: "feedback" }) },
  });
  await recalculateContentScores(userId).catch(() => undefined);
  return { explainDepth, lessNews, typeRatios: ratios };
}
