import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { errorResponse, json, readJsonObject } from "../../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z
  .object({
    sourceId: z.string().trim().min(1, "sourceId 不能为空").max(128, "sourceId 过长"),
    enabled: z.boolean().optional(),
    endpoint: z.string().trim().min(1, "endpoint 不能为空").max(2000, "endpoint 过长").optional(),
    trustWeight: z
      .number()
      .refine(Number.isFinite, "trustWeight 必须是有限数字")
      .min(0, "trustWeight 必须在 0 到 1 之间")
      .max(1, "trustWeight 必须在 0 到 1 之间")
      .optional(),
    notes: z.union([z.string().max(5000, "notes 过长"), z.null()]).optional(),
  })
  .refine(
    (value) => value.enabled !== undefined || value.endpoint !== undefined || value.trustWeight !== undefined || value.notes !== undefined,
    "至少提供一个需要更新的字段",
  );

export async function PATCH(request: Request) {
  try {
    const body = await readJsonObject(request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return json({ ok: false, error: parsed.error.issues[0]?.message ?? "来源更新参数无效" }, 400);
    }

    const input = parsed.data;
    const data: Prisma.SourceUpdateInput = {};
    if (input.enabled !== undefined) data.enabled = input.enabled;
    if (input.endpoint !== undefined) data.endpoint = input.endpoint;
    if (input.trustWeight !== undefined) data.trustWeight = input.trustWeight;
    if (input.notes !== undefined) {
      const notes = input.notes?.trim();
      data.notes = notes ? notes : null;
    }

    const updated = await prisma.source.update({
      where: { id: input.sourceId },
      data,
    });
    return json({ ok: true, source: updated });
  } catch (error) {
    return errorResponse(error);
  }
}