import { z } from "zod";
import { getSetting, isDemoMode, setSetting } from "@/lib/settings";
import { errorResponse, json, readJsonObject } from "../../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z
  .object({
    demoMode: z.boolean().optional(),
    realtimeThreshold: z
      .number()
      .refine(Number.isFinite, "realtimeThreshold 必须是有限数字")
      .min(70, "实时推送阈值必须在 70 到 100 之间")
      .max(100, "实时推送阈值必须在 70 到 100 之间")
      .optional(),
  })
  .refine((value) => value.demoMode !== undefined || value.realtimeThreshold !== undefined, "至少提供一个需要更新的字段");

export async function PATCH(request: Request) {
  try {
    const body = await readJsonObject(request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return json({ ok: false, error: parsed.error.issues[0]?.message ?? "设置参数无效" }, 400);
    }

    if (parsed.data.demoMode !== undefined) {
      await setSetting("demoMode", parsed.data.demoMode);
    }
    if (parsed.data.realtimeThreshold !== undefined) {
      await setSetting("realtimeThreshold", parsed.data.realtimeThreshold);
    }

    const [demoMode, realtimeThreshold] = await Promise.all([
      isDemoMode(),
      getSetting<number>("realtimeThreshold", 88),
    ]);
    return json({ demoMode, realtimeThreshold });
  } catch (error) {
    return errorResponse(error);
  }
}