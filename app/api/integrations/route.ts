import { z } from "zod";
import { clearIntegration, getIntegrationStatus, saveIntegration, type IntegrationProvider } from "@/lib/settings";
import { getCurrentUser } from "@/lib/user";
import { isAllowedIntegrationUrl } from "@/lib/url-policy";
import { errorResponse, isJsonObject, json, readJsonObject } from "../_lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROVIDERS = ["LLM", "GITHUB", "RESEND", "FEISHU"] as const;
const providerSchema = z.enum(PROVIDERS);

const optionalHttpUrl = (label: string) =>
  z
    .string()
    .trim()
    .max(2048, `${label} 过长`)
    .refine((value) => value === "" || isAllowedIntegrationUrl(value), `${label} 必须是 HTTPS URL（仅 localhost 可使用 HTTP）`);

const llmSchema = z.object({
  baseUrl: optionalHttpUrl("baseUrl").optional(),
  apiKey: z.string().max(8192, "apiKey 过长").optional(),
  model: z.string().trim().max(200, "model 过长").optional(),
});

const githubSchema = z.object({
  token: z.string().max(8192, "token 过长").optional(),
});

const resendSchema = z.object({
  apiKey: z.string().max(8192, "apiKey 过长").optional(),
  from: z.string().trim().max(500, "from 过长").optional(),
});

const feishuSchema = z.object({
  webhookUrl: optionalHttpUrl("webhookUrl").optional(),
  secret: z.string().max(2048, "secret 过长").optional(),
});

// LLM, GitHub and Resend are workspace-level integrations used by the
// background collector and digest worker. Feishu remains user-scoped because
// each user can have a different destination webhook.
function integrationOwner(provider: IntegrationProvider, userId: string) {
  return provider === "FEISHU" ? userId : undefined;
}

function invalid(message: string) {
  return json({ ok: false, error: message }, 400);
}

export async function GET() {
  try {
    const user = await getCurrentUser();
    return json(await getIntegrationStatus(user.id));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    const body = await readJsonObject(request);
    const providerResult = providerSchema.safeParse(body.provider);
    if (!providerResult.success) {
      return invalid("provider 必须是 LLM、GITHUB、RESEND 或 FEISHU");
    }
    if (!isJsonObject(body.values)) {
      return invalid("values 必须是 JSON 对象");
    }

    const user = await getCurrentUser();
    const provider: IntegrationProvider = providerResult.data;

    switch (provider) {
      case "LLM": {
        const parsed = llmSchema.safeParse(body.values);
        if (!parsed.success) return invalid(parsed.error.issues[0]?.message ?? "LLM 配置无效");
        if (Object.keys(parsed.data).length === 0) return invalid("values 至少包含一个配置字段");
        await saveIntegration("LLM", parsed.data, integrationOwner("LLM", user.id));
        break;
      }
      case "GITHUB": {
        const parsed = githubSchema.safeParse(body.values);
        if (!parsed.success) return invalid(parsed.error.issues[0]?.message ?? "GitHub 配置无效");
        if (Object.keys(parsed.data).length === 0) return invalid("values 至少包含一个配置字段");
        await saveIntegration("GITHUB", parsed.data, integrationOwner("GITHUB", user.id));
        break;
      }
      case "RESEND": {
        const parsed = resendSchema.safeParse(body.values);
        if (!parsed.success) return invalid(parsed.error.issues[0]?.message ?? "Resend 配置无效");
        if (Object.keys(parsed.data).length === 0) return invalid("values 至少包含一个配置字段");
        await saveIntegration("RESEND", parsed.data, integrationOwner("RESEND", user.id));
        break;
      }
      case "FEISHU": {
        const parsed = feishuSchema.safeParse(body.values);
        if (!parsed.success) return invalid(parsed.error.issues[0]?.message ?? "飞书配置无效");
        if (Object.keys(parsed.data).length === 0) return invalid("values 至少包含一个配置字段");
        await saveIntegration("FEISHU", parsed.data, user.id);
        break;
      }
    }

    return json(await getIntegrationStatus(user.id));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const providerParam = new URL(request.url).searchParams.get("provider");
    if (!providerParam) return invalid("缺少 provider 查询参数");
    const providerResult = providerSchema.safeParse(providerParam);
    if (!providerResult.success) {
      return invalid("provider 必须是 LLM、GITHUB、RESEND 或 FEISHU");
    }

    const user = await getCurrentUser();
    await clearIntegration(providerResult.data, integrationOwner(providerResult.data, user.id));
    return json({ ok: true, status: await getIntegrationStatus(user.id) });
  } catch (error) {
    return errorResponse(error);
  }
}
