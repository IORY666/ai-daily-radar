import { z } from "zod";
import { applyPreferenceFeedback, type PreferenceFeedback } from "@/lib/actions";
import { getCurrentUser } from "@/lib/user";
import { ApiError, errorResponse, json, readJsonObject } from "../../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FEEDBACK_TYPES = ["MORE_BASIC", "MORE_DEEP", "MORE_PRACTICAL", "LESS_NEWS", "BALANCED"] as const;

const schema = z.object({
  type: z.enum(FEEDBACK_TYPES),
});

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return json({ ok: false, error: parsed.error.issues[0]?.message ?? "反馈类型无效" }, 400);
    }

    const user = await getCurrentUser();
    const result = await applyPreferenceFeedback(user.id, parsed.data.type as PreferenceFeedback);
    return json(result);
  } catch (error) {
    if (error instanceof Error && error.message === "偏好设置不存在") {
      return errorResponse(new ApiError(404, "偏好设置不存在"));
    }
    return errorResponse(error);
  }
}