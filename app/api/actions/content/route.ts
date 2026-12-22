import { z } from "zod";
import { applyContentAction } from "@/lib/actions";
import { getCurrentUser } from "@/lib/user";
import { ApiError, errorResponse, json, readJsonObject } from "../../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTIONS = [
  "OPEN",
  "READ",
  "UNREAD",
  "FINISH",
  "SAVE",
  "UNSAVE",
  "READ_LATER",
  "REMOVE_LATER",
  "NOT_INTERESTED",
  "RESTORE",
] as const;

const schema = z.object({
  contentId: z.string().trim().min(1, "contentId 不能为空").max(128, "contentId 过长"),
  action: z.enum(ACTIONS),
  progress: z.number().refine(Number.isFinite, "progress 必须是有限数字").optional(),
});

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return json({ ok: false, error: parsed.error.issues[0]?.message ?? "请求参数无效" }, 400);
    }

    const user = await getCurrentUser();
    const state = await applyContentAction({
      userId: user.id,
      contentId: parsed.data.contentId,
      action: parsed.data.action,
      progress: parsed.data.progress,
      source: "web",
    });
    return json({ ok: true, state });
  } catch (error) {
    if (error instanceof Error && error.message === "内容不存在") {
      return errorResponse(new ApiError(404, "内容不存在"));
    }
    return errorResponse(error);
  }
}