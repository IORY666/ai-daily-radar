import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError, errorResponse, json, readJsonObject } from "../../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  clusterId: z.string().trim().min(1, "clusterId 不能为空").max(128, "clusterId 过长"),
  action: z.enum(["CONFIRM", "IGNORE", "RESTORE"]),
});

export async function PATCH(request: Request) {
  try {
    const body = await readJsonObject(request);
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return json({ ok: false, error: parsed.error.issues[0]?.message ?? "聚类操作参数无效" }, 400);
    }

    const { clusterId, action } = parsed.data;
    const cluster = await prisma.$transaction(async (tx) => {
      const existing = await tx.storyCluster.findUnique({
        where: { id: clusterId },
        include: { contentItem: { select: { id: true, hidden: true } } },
      });
      if (!existing) throw new ApiError(404, "聚类不存在");

      if (action === "CONFIRM") {
        await tx.storyCluster.update({
          where: { id: clusterId },
          data: { status: "ACTIVE", confidence: "CONFIRMED" },
        });
      } else if (action === "IGNORE") {
        await tx.storyCluster.update({
          where: { id: clusterId },
          data: { status: "IGNORED" },
        });
        await tx.contentItem.updateMany({
          where: { clusterId },
          data: { status: "HIDDEN" },
        });
      } else {
        await tx.storyCluster.update({
          where: { id: clusterId },
          data: { status: "ACTIVE" },
        });
        if (existing.contentItem && !existing.contentItem.hidden) {
          await tx.contentItem.update({
            where: { id: existing.contentItem.id },
            data: { status: "PUBLISHED" },
          });
        }
      }

      return tx.storyCluster.findUniqueOrThrow({
        where: { id: clusterId },
        include: { contentItem: { select: { id: true, status: true, hidden: true, needsReview: true } } },
      });
    });

    return json({ ok: true, cluster });
  } catch (error) {
    return errorResponse(error);
  }
}