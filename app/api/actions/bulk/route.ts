import { z } from "zod";
import { applyContentAction } from "@/lib/actions";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/user";
import { errorResponse, json, readJsonObject } from "../../_lib/http";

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
  ids: z.array(z.string().trim().min(1, "内容 ID 不能为空").max(128, "内容 ID 过长")).max(500, "一次最多处理 500 条内容"),
  action: z.enum(ACTIONS),
});

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return json({ ok: false, error: parsed.error.issues[0]?.message ?? "请求参数无效" }, 400);
    }

    const user = await getCurrentUser();
    const ids = parsed.data.ids;
    const uniqueIds = [...new Set(ids)];
    if (uniqueIds.length) {
      const rows = await prisma.contentItem.findMany({ where: { id: { in: uniqueIds } }, select: { id: true } });
      const found = new Set(rows.map((row) => row.id));
      const missing = uniqueIds.filter((id) => !found.has(id));
      if (missing.length) {
        return json({ ok: false, error: "部分内容不存在", missing }, 404);
      }
    }

    for (const contentId of ids) {
      await applyContentAction({
        userId: user.id,
        contentId,
        action: parsed.data.action,
        source: "web",
      });
    }

    return json({ ok: true, updated: ids.length, ids });
  } catch (error) {
    return errorResponse(error);
  }
}