import { createHmac } from "node:crypto";
import { z } from "zod";
import { fetchWithTimeout } from "@/lib/collectors/types";
import { getIntegration } from "@/lib/settings";
import { getCurrentUser } from "@/lib/user";
import { isAllowedIntegrationUrl } from "@/lib/url-policy";
import { ApiError, json, readJsonObject } from "../../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const providerSchema = z.object({
  provider: z.enum(["LLM", "GITHUB", "RESEND", "FEISHU"]),
});

interface TestOutcome {
  ok: boolean;
  message: string;
}

function integrationOwner(provider: z.infer<typeof providerSchema>["provider"], userId: string) {
  return provider === "FEISHU" ? userId : undefined;
}

function testResponse(outcome: TestOutcome) {
  return json(outcome, outcome.ok ? 200 : 400);
}

async function testLlm(userId: string): Promise<TestOutcome> {
  const config = await getIntegration("LLM", integrationOwner("LLM", userId));
  if (!config.apiKey || !config.baseUrl || !config.model) {
    return { ok: false, message: "LLM 配置不完整，请填写 Base URL、API Key 和模型" };
  }
  if (!isAllowedIntegrationUrl(config.baseUrl)) {
    return { ok: false, message: "LLM Base URL 必须是 HTTPS（本机 localhost 可使用 HTTP）" };
  }

  const normalizedBase = config.baseUrl.replace(/\/+$/, "").replace(/\/chat\/completions$/i, "");
  const response = await fetchWithTimeout(
    `${normalizedBase}/models`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        Accept: "application/json",
      },
    },
    10_000,
  );
  if (!response.ok) {
    return { ok: false, message: `LLM 连接测试失败（HTTP ${response.status}）` };
  }
  return { ok: true, message: "LLM 连接测试成功" };
}

async function testGithub(userId: string): Promise<TestOutcome> {
  const config = await getIntegration("GITHUB", integrationOwner("GITHUB", userId));
  if (!config.token) return { ok: false, message: "GitHub Token 尚未配置" };

  const response = await fetchWithTimeout(
    "https://api.github.com/rate_limit",
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${config.token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    },
    10_000,
  );
  if (!response.ok) {
    return { ok: false, message: `GitHub 连接测试失败（HTTP ${response.status}）` };
  }
  return { ok: true, message: "GitHub 连接测试成功" };
}

async function testResend(userId: string): Promise<TestOutcome> {
  const config = await getIntegration("RESEND", integrationOwner("RESEND", userId));
  if (!config.apiKey || !config.from) {
    return { ok: false, message: "Resend 配置不完整，请填写 API Key 和发件人" };
  }

  const response = await fetchWithTimeout(
    "https://api.resend.com/domains",
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        Accept: "application/json",
      },
    },
    10_000,
  );
  if (!response.ok) {
    return { ok: false, message: `Resend 连接测试失败（HTTP ${response.status}）` };
  }
  return { ok: true, message: "Resend 连接测试成功" };
}

async function testFeishu(userId: string): Promise<TestOutcome> {
  const config = await getIntegration("FEISHU", integrationOwner("FEISHU", userId));
  if (!config.webhookUrl) return { ok: false, message: "飞书 Webhook 尚未配置" };
  if (!isAllowedIntegrationUrl(config.webhookUrl)) return { ok: false, message: "飞书 Webhook 必须是 HTTPS（本机 localhost 可使用 HTTP）" };

  const payload: Record<string, unknown> = {
    msg_type: "text",
    content: { text: "测试连接成功" },
  };
  if (config.secret) {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const stringToSign = `${timestamp}\n${config.secret}`;
    payload.timestamp = timestamp;
    payload.sign = createHmac("sha256", stringToSign).update("").digest("base64");
  }

  const response = await fetchWithTimeout(
    config.webhookUrl,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    10_000,
  );
  const data = (await response.json().catch(() => ({}))) as { code?: unknown; StatusCode?: unknown };
  const code = typeof data.code === "number" ? data.code : typeof data.StatusCode === "number" ? data.StatusCode : undefined;

  if (!response.ok) {
    return { ok: false, message: `飞书连接测试失败（HTTP ${response.status}）` };
  }
  if (code !== undefined && code !== 0) {
    return { ok: false, message: `飞书连接测试失败（错误码 ${code}）` };
  }
  return { ok: true, message: "飞书连接测试成功" };
}

export async function POST(request: Request) {
  try {
    const body = await readJsonObject(request);
    const parsed = providerSchema.safeParse(body);
    if (!parsed.success) {
      return testResponse({ ok: false, message: "provider 必须是 LLM、GITHUB、RESEND 或 FEISHU" });
    }

    const user = await getCurrentUser();
    let outcome: TestOutcome;
    switch (parsed.data.provider) {
      case "LLM":
        outcome = await testLlm(user.id);
        break;
      case "GITHUB":
        outcome = await testGithub(user.id);
        break;
      case "RESEND":
        outcome = await testResend(user.id);
        break;
      case "FEISHU":
        outcome = await testFeishu(user.id);
        break;
    }
    return testResponse(outcome);
  } catch (error) {
    if (error instanceof ApiError) {
      return testResponse({ ok: false, message: error.message });
    }
    const name = error instanceof Error ? error.name : typeof error;
    if (name === "AbortError" || name === "TimeoutError") {
      return testResponse({ ok: false, message: "连接测试超时，请检查网络或集成配置" });
    }
    // Only log the error class/name; upstream messages may echo request details.
    console.error("[api] integration test failed", { name });
    return testResponse({ ok: false, message: "连接测试失败，请检查集成配置或网络" });
  }
}
