import { NextResponse } from "next/server";
import { applyContentAction, type ContentAction } from "@/lib/actions";
import { verifyActionPayload } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { escapeHtml } from "@/lib/utils";
import { errorCode, json } from "../../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTION_MAP: Record<string, ContentAction> = {
  save: "SAVE",
  read: "READ",
  not_interested: "NOT_INTERESTED",
  read_later: "READ_LATER",
};

function friendlyError(request: Request, message: string, status = 400) {
  const accept = request.headers.get("accept") ?? "";
  if (accept.includes("application/json")) {
    return json({ ok: false, error: message }, status);
  }
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>操作未完成 · AI 每日雷达</title>
</head>
<body style="margin:0;background:#f4f0e8;color:#14212b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif;">
  <main style="max-width:520px;margin:12vh auto;padding:32px;background:#fffdf8;border:1px solid #ddd5c7;border-radius:16px;">
    <div style="font-size:12px;letter-spacing:1.8px;color:#c94d2f;font-weight:700;">AI PULSE</div>
    <h1 style="font-size:24px;margin:14px 0 10px;">操作未完成</h1>
    <p style="line-height:1.7;color:#42535e;">${escapeHtml(message)}</p>
    <p style="margin-top:22px;"><a href="/settings" style="color:#245c70;">前往设置</a></p>
  </main>
</body>
</html>`;
  return new NextResponse(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function redirect303(location: string) {
  return new NextResponse(null, {
    status: 303,
    headers: {
      Location: location,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: Request) {
  const invalidMessage = "该操作链接无效或已过期，请返回 AI 每日雷达重新操作。";
  try {
    const token = new URL(request.url).searchParams.get("token");
    if (!token) return friendlyError(request, invalidMessage);

    const payload = verifyActionPayload<{ uid?: unknown; cid?: unknown; action?: unknown }>(token);
    if (!payload || typeof payload.uid !== "string" || !payload.uid || typeof payload.action !== "string" || !payload.action) {
      return friendlyError(request, invalidMessage);
    }

    const uid = payload.uid;
    const rawAction = payload.action.toLowerCase();

    if (rawAction === "pause") {
      const result = await prisma.userPreference.updateMany({
        where: { userId: uid },
        data: { paused: true },
      });
      if (result.count === 0) return friendlyError(request, "未找到对应的订阅设置。");
      return redirect303("/settings?push=updated");
    }

    if (rawAction === "unsubscribe") {
      const result = await prisma.userPreference.updateMany({
        where: { userId: uid },
        data: { paused: true, channelsJson: "[]" },
      });
      if (result.count === 0) return friendlyError(request, "未找到对应的订阅设置。");
      return redirect303("/settings?unsubscribed=1");
    }

    const mappedAction = ACTION_MAP[rawAction];
    if (!mappedAction) return friendlyError(request, invalidMessage);
    if (typeof payload.cid !== "string" || !payload.cid) return friendlyError(request, invalidMessage);

    await applyContentAction({
      userId: uid,
      contentId: payload.cid,
      action: mappedAction,
      source: "push",
    });
    return redirect303(`/content/${encodeURIComponent(payload.cid)}?action=${encodeURIComponent(rawAction)}`);
  } catch (error) {
    const code = errorCode(error);
    if ((error instanceof Error && error.message === "内容不存在") || code === "P2025" || code === "P2003") {
      return friendlyError(request, "内容不存在或链接已失效。");
    }
    // Never log tokens or raw errors that could contain signed URLs.
    console.error("[api] push action failed", {
      name: error instanceof Error ? error.name : typeof error,
      code: code ?? undefined,
    });
    return friendlyError(request, "操作未能完成，请稍后重试。", 500);
  }
}