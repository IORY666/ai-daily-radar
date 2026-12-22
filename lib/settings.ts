import { prisma } from "@/lib/db";
import { decryptJson, encryptJson, maskSecret } from "@/lib/crypto";
import { parseJson } from "@/lib/utils";

export type IntegrationProvider = "LLM" | "GITHUB" | "RESEND" | "FEISHU";

export interface LlmIntegration { baseUrl: string; apiKey: string; model: string }
export interface GithubIntegration { token: string }
export interface ResendIntegration { apiKey: string; from: string }
export interface FeishuIntegration { webhookUrl: string; secret?: string }

export type IntegrationMap = {
  LLM: LlmIntegration;
  GITHUB: GithubIntegration;
  RESEND: ResendIntegration;
  FEISHU: FeishuIntegration;
};

const envDefaults: { [K in IntegrationProvider]: () => Partial<IntegrationMap[K]> } = {
  LLM: () => ({
    baseUrl: process.env.OPENAI_COMPATIBLE_BASE_URL || "",
    apiKey: process.env.OPENAI_COMPATIBLE_API_KEY || "",
    model: process.env.OPENAI_COMPATIBLE_MODEL || "",
  }),
  GITHUB: () => ({ token: process.env.GITHUB_TOKEN || "" }),
  RESEND: () => ({
    apiKey: process.env.RESEND_API_KEY || "",
    from: process.env.RESEND_FROM || "AI 每日雷达 <digest@example.com>",
  }),
  FEISHU: () => ({ webhookUrl: process.env.FEISHU_WEBHOOK_URL || "" }),
};

const defaultOwner = (provider: IntegrationProvider) => (provider === "FEISHU" ? undefined : "system");

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return row ? parseJson<T>(row.valueJson, fallback) : fallback;
}

export async function setSetting<T>(key: string, value: T) {
  await prisma.appSetting.upsert({
    where: { key },
    create: { key, valueJson: JSON.stringify(value) },
    update: { valueJson: JSON.stringify(value) },
  });
}

export async function isDemoMode() {
  return getSetting<boolean>("demoMode", true);
}

export async function setDemoMode(enabled: boolean) {
  await setSetting("demoMode", enabled);
}

export async function getIntegration<K extends IntegrationProvider>(
  provider: K,
  ownerId?: string,
): Promise<Partial<IntegrationMap[K]> & { source: "settings" | "env" | "none"; configId?: string }> {
  const scopeOwner = ownerId ?? defaultOwner(provider) ?? "system";
  const row = await prisma.integrationConfig.findUnique({
    where: { ownerId_provider: { ownerId: scopeOwner, provider } },
  });
  const env = envDefaults[provider]();
  const fromEnv = Object.fromEntries(Object.entries(env).filter(([, value]) => Boolean(value)));
  if (row) {
    try {
      const saved = decryptJson<Partial<IntegrationMap[K]>>(row.encryptedJson);
      const merged = { ...env, ...saved } as Partial<IntegrationMap[K]>;
      const hasSavedSecret = Object.values(saved).some(Boolean);
      return { ...merged, source: hasSavedSecret ? "settings" : Object.keys(fromEnv).length ? "env" : "none", configId: row.id };
    } catch {
      return { ...env, source: Object.keys(fromEnv).length ? "env" : "none", configId: row.id };
    }
  }
  return { ...env, source: Object.keys(fromEnv).length ? "env" : "none" };
}

export async function saveIntegration<K extends IntegrationProvider>(
  provider: K,
  values: Partial<IntegrationMap[K]>,
  ownerId?: string,
) {
  const scopeOwner = ownerId ?? defaultOwner(provider) ?? "system";
  const current = (await getIntegration(provider, ownerId)) as Partial<IntegrationMap[K]>;
  const cleanEntries = Object.entries(values).filter(([, value]) => value !== undefined && value !== "");
  const merged = { ...current } as Record<string, unknown>;
  delete merged.source;
  delete merged.configId;
  for (const [key, value] of cleanEntries) {
    if (typeof value === "string" && value.startsWith("••")) continue;
    merged[key] = value;
  }
  const encryptedJson = encryptJson(merged);
  const hintSource = JSON.stringify(merged);
  return prisma.integrationConfig.upsert({
    where: { ownerId_provider: { ownerId: scopeOwner, provider } },
    create: { ownerId: scopeOwner, provider, encryptedJson, maskedHint: maskSecret(hintSource, 3) },
    update: { encryptedJson, maskedHint: maskSecret(hintSource, 3) },
  });
}

export async function clearIntegration(provider: IntegrationProvider, ownerId?: string) {
  const scopeOwner = ownerId ?? defaultOwner(provider) ?? "system";
  await prisma.integrationConfig.deleteMany({ where: { ownerId: scopeOwner, provider } });
}

export async function getIntegrationStatus(ownerId?: string) {
  const [llm, github, resend, feishu] = await Promise.all([
    getIntegration("LLM"),
    getIntegration("GITHUB"),
    getIntegration("RESEND"),
    getIntegration("FEISHU", ownerId),
  ]);
  return {
    LLM: {
      configured: Boolean(llm.apiKey && llm.baseUrl && llm.model),
      source: llm.source,
      baseUrl: llm.baseUrl || "",
      model: llm.model || "",
      hint: maskSecret(llm.apiKey),
    },
    GITHUB: {
      configured: Boolean(github.token),
      source: github.source,
      hint: maskSecret(github.token),
    },
    RESEND: {
      configured: Boolean(resend.apiKey && resend.from),
      source: resend.source,
      from: resend.from || "",
      hint: maskSecret(resend.apiKey),
    },
    FEISHU: {
      configured: Boolean(feishu.webhookUrl),
      source: feishu.source,
      hint: maskSecret(feishu.webhookUrl, 8),
    },
  };
}
