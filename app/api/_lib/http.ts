import { NextResponse } from "next/server";

export type JsonObject = Record<string, unknown>;

const MAX_JSON_BODY_BYTES = 64 * 1024;

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function readJsonObject(request: Request): Promise<JsonObject> {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BODY_BYTES) {
    throw new ApiError(413, "请求体过大");
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    throw new ApiError(400, "无法读取请求体");
  }
  if (Buffer.byteLength(text, "utf8") > MAX_JSON_BODY_BYTES) {
    throw new ApiError(413, "请求体过大");
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ApiError(400, "请求体必须是合法的 JSON");
  }
  if (!isJsonObject(value)) {
    throw new ApiError(400, "请求体必须是 JSON 对象");
  }
  return value;
}

export function json<T>(body: T, status = 200): NextResponse<T> {
  return NextResponse.json(body, { status });
}

export function errorCode(error: unknown): string | null {
  if (isJsonObject(error) && typeof error.code === "string" && /^P\d+$/.test(error.code)) {
    return error.code;
  }
  return null;
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return json({ ok: false, error: error.message }, error.status);
  }

  const code = errorCode(error);
  if (code === "P2025") {
    return json({ ok: false, error: "记录不存在" }, 404);
  }
  if (code === "P2002") {
    return json({ ok: false, error: "记录已存在，无法重复创建" }, 409);
  }
  if (code === "P2003") {
    return json({ ok: false, error: "关联记录不存在" }, 400);
  }

  // Do not log raw errors: upstream/database errors can contain credentials or user data.
  console.error("[api] request failed", {
    name: error instanceof Error ? error.name : typeof error,
    code: code ?? undefined,
  });
  return json({ ok: false, error: "服务器内部错误" }, 500);
}
