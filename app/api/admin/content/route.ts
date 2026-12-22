import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError, errorResponse, json, readJsonObject } from "../../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTIONS = ["PIN", "UNPIN", "HIDE", "RESTORE", "PUBLISH", "APPROVE", "UPDATE_SUMMARY"] as const;

const schema = z.object({
  contentId: z.string().trim().min(1, "contentId 不能为空").max(128, "contentId 过长"),
  action: z.enum(ACTIONS),
  title: z.string().max(500, "title 过长").optional(),
  oneLine: z.string().max(2000, "oneLine 过长").optional(),
  whyImportant: z.string().max(20000, "whyImportant 过长").optional(),
  impact: z.string().max(20000, "impact 过长").optional(),
  nextStep: z.string().max(20000, "nextStep 过长").optional(),
  summary: z.string().max(50000, "summary 过长").optional(),
  reviewNote: z.string().max(5000, "reviewNote 过长").nullable().optional(),
  approve: z.boolean().optional(),
});

export async function PATCH(request: Request) {
  try {
    const body = await readJsonObject(request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return json({ ok: false, error: parsed.error.issues[0]?.message ?? "内容更新参数无效" }, 400);
    }

    const existing = await prisma.contentItem.findUnique({
      where: { id: parsed.data.contentId },
      select: { id: true },
    });
    if (!existing) throw new ApiError(404, "内容不存在");

    const input = parsed.data;
    const data: Prisma.ContentItemUpdateInput = {};

    switch (input.action) {
      case "PIN":
        data.pinned = true;
        break;
      case "UNPIN":
        data.pinned = false;
        break;
      case "HIDE":
        data.status = "HIDDEN";
        data.hidden = true;
        break;
      case "RESTORE":
      case "PUBLISH":
        data.status = "PUBLISHED";
        data.hidden = false;
        break;
      case "APPROVE":
        data.needsReview = false;
        data.status = "PUBLISHED";
        break;
      case "UPDATE_SUMMARY":
        if (input.approve !== false) {
          data.needsReview = false;
        }
        break;
    }

    // Empty fields are intentionally ignored so a full edit form cannot erase summaries.
    const textFields = ["title", "oneLine", "whyImportant", "impact", "nextStep", "summary"] as const;
    for (const field of textFields) {
      const value = input[field];
      if (typeof value === "string" && value.trim()) {
        data[field] = value.trim();
      }
    }
    if (typeof input.reviewNote === "string" && input.reviewNote.trim()) {
      data.reviewNote = input.reviewNote.trim();
    }

    if (Object.keys(data).length === 0) {
      return json({ ok: false, error: "没有可更新的内容" }, 400);
    }

    const updated = await prisma.contentItem.update({
      where: { id: input.contentId },
      data,
    });
    return json({ ok: true, item: updated });
  } catch (error) {
    return errorResponse(error);
  }
}