import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

function secretsMatch(supplied: string, expected: string) {
  const a = Buffer.from(supplied, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Returns an unauthorized response when CRON_SECRET is configured and the
 * request does not carry it. Without CRON_SECRET, execution is allowed for
 * local-only development; production deployments must configure the secret.
 */
export function authorizeCron(request: Request): NextResponse | null {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json({ ok: false, error: "CRON_SECRET 未配置" }, { status: 503 });
    }
    return null;
  }

  const authorization = request.headers.get("authorization");
  let supplied = "";
  if (authorization) {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
    if (match) supplied = match[1];
  }
  if (!supplied) {
    supplied = request.headers.get("x-cron-secret") ?? "";
  }

  if (supplied && secretsMatch(supplied, expected)) return null;
  return NextResponse.json({ ok: false, error: "未授权" }, { status: 401 });
}