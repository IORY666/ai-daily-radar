"use client";

import { useId, useState } from "react";
import { KeyRound, Lock, RefreshCw, Save, ShieldCheck, Trash2 } from "lucide-react";
import type {
  IntegrationProvider,
  IntegrationSource,
  IntegrationStatus,
  IntegrationStatusMap,
} from "@/components/settings/types";
import styles from "./IntegrationPanel.module.css";

type ToastTone = "success" | "error" | "info";
type BusyAction = `${IntegrationProvider}:save` | `${IntegrationProvider}:test` | `${IntegrationProvider}:clear` | null;

interface Drafts {
  LLM: { baseUrl: string; model: string; apiKey: string };
  GITHUB: { token: string };
  RESEND: { apiKey: string; from: string };
  FEISHU: { webhookUrl: string; secret: string };
}

interface IntegrationPanelProps {
  initialStatuses: IntegrationStatusMap;
  onNotify: (message: string, tone?: ToastTone) => void;
}

const PROVIDERS: Array<{
  id: IntegrationProvider;
  name: string;
  tag: string;
  description: string;
}> = [
  {
    id: "LLM",
    name: "LLM 解读引擎",
    tag: "OpenAI 兼容接口",
    description: "用于生成中文解读、影响分析与行动建议；未配置时回退到规则摘要。",
  },
  {
    id: "GITHUB",
    name: "GitHub",
    tag: "项目采集",
    description: "提高仓库与 README 元数据的采集额度；仅申请公开只读权限即可。",
  },
  {
    id: "RESEND",
    name: "Resend",
    tag: "邮件投递",
    description: "发送每日简报与重大事件邮件，所有触达都会写入推送审计日志。",
  },
  {
    id: "FEISHU",
    name: "飞书机器人",
    tag: "Webhook",
    description: "把日报或重大事件推送到群聊；如启用签名校验，请同时填写 Secret。",
  },
];

const SOURCE_LABEL: Record<IntegrationSource, string> = {
  settings: "站内加密存储",
  env: "环境变量",
  none: "未配置来源",
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function cleanSource(value: unknown): IntegrationSource {
  return value === "settings" || value === "env" || value === "none" ? value : "none";
}

function maskValue(value: string) {
  if (!value) return "";
  if (value.length <= 4) return "••••";
  return `••••••${value.slice(-4)}`;
}

function buildDrafts(statuses: IntegrationStatusMap): Drafts {
  return {
    LLM: {
      baseUrl: statuses.LLM.baseUrl ?? "",
      model: statuses.LLM.model ?? "",
      apiKey: "",
    },
    GITHUB: { token: "" },
    RESEND: { apiKey: "", from: statuses.RESEND.from ?? "" },
    FEISHU: { webhookUrl: "", secret: "" },
  };
}

function extractMessage(payload: unknown, fallback: string) {
  const record = asRecord(payload);
  for (const key of ["message", "result", "detail"]) {
    const value = record?.[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return fallback;
}

function mergeStatusMap(payload: unknown, current: IntegrationStatusMap): IntegrationStatusMap | null {
  const root = asRecord(payload);
  if (!root) return null;

  let source: unknown = root.integrations ?? root.statuses ?? root.status ?? root.data ?? root;
  if (source === root && root.result) source = root.result;
  if (source === root && root.data) source = root.data;

  const byProvider = new Map<string, Record<string, unknown>>();
  if (Array.isArray(source)) {
    for (const item of source) {
      const row = asRecord(item);
      if (row && typeof row.provider === "string") byProvider.set(row.provider, row);
    }
  } else {
    const record = asRecord(source);
    if (!record) return null;
    for (const provider of ["LLM", "GITHUB", "RESEND", "FEISHU"] as const) {
      const row = asRecord(record[provider]);
      if (row) byProvider.set(provider, row);
    }
  }

  if (!byProvider.size) return null;
  const next: IntegrationStatusMap = { ...current };
  for (const provider of ["LLM", "GITHUB", "RESEND", "FEISHU"] as const) {
    const row = byProvider.get(provider);
    if (!row) continue;
    const previous = current[provider];
    next[provider] = {
      configured: Boolean(row.configured),
      source: cleanSource(row.source),
      hint: typeof row.hint === "string" ? row.hint : previous.hint,
      ...(provider === "LLM"
        ? {
            baseUrl: typeof row.baseUrl === "string" ? row.baseUrl : previous.baseUrl,
            model: typeof row.model === "string" ? row.model : previous.model,
          }
        : {}),
      ...(provider === "RESEND"
        ? { from: typeof row.from === "string" ? row.from : previous.from }
        : {}),
    };
  }
  return next;
}

async function parseApiResponse(response: Response) {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const record = asRecord(payload);
  if (!response.ok || record?.ok === false) {
    const message =
      typeof record?.error === "string"
        ? record.error
        : typeof record?.message === "string"
          ? record.message
          : `请求失败（HTTP ${response.status}）`;
    throw new Error(message);
  }
  return payload ?? { ok: true };
}

function messageTone(payload: unknown): ToastTone {
  const record = asRecord(payload);
  const nested = asRecord(record?.result);
  const value = nested?.level ?? nested?.tone ?? record?.tone ?? record?.level;
  if (value === "warning" || value === "warn") return "info";
  return "success";
}

export default function IntegrationPanel({ initialStatuses, onNotify }: IntegrationPanelProps) {
  const baseId = useId();
  const [statuses, setStatuses] = useState<IntegrationStatusMap>(initialStatuses);
  const [drafts, setDrafts] = useState<Drafts>(() => buildDrafts(initialStatuses));
  const [busy, setBusy] = useState<BusyAction>(null);
  const [messages, setMessages] = useState<Partial<Record<IntegrationProvider, { tone: ToastTone; text: string }>>>({});
  const [confirmClear, setConfirmClear] = useState<IntegrationProvider | null>(null);

  function cleanDraft(provider: IntegrationProvider) {
    const draft = drafts[provider] as unknown as Record<string, string>;
    return Object.fromEntries(
      Object.entries(draft)
        .map(([key, value]) => [key, value.trim()] as const)
        .filter(([, value]) => value.length > 0),
    );
  }

  function setMessage(provider: IntegrationProvider, text: string, tone: ToastTone) {
    setMessages((previous) => ({ ...previous, [provider]: { text, tone } }));
  }

  function applyStatuses(next: IntegrationStatusMap) {
    setStatuses(next);
    setDrafts((previous) => ({
      ...previous,
      LLM: { ...previous.LLM, baseUrl: next.LLM.baseUrl ?? "", model: next.LLM.model ?? "" },
      RESEND: { ...previous.RESEND, from: next.RESEND.from ?? "" },
    }));
  }

  async function fetchStatuses() {
    try {
      const response = await fetch("/api/integrations", { cache: "no-store" });
      if (!response.ok) return null;
      const payload: unknown = await response.json();
      return mergeStatusMap(payload, statuses);
    } catch {
      return null;
    }
  }

  function optimisticStatus(
    provider: IntegrationProvider,
    current: IntegrationStatusMap,
    values: Record<string, string>,
  ): IntegrationStatusMap {
    const next: IntegrationStatusMap = { ...current };
    if (provider === "LLM") {
      const hasSecret = Boolean(values.apiKey) || current.LLM.configured;
      const hasBase = Boolean(values.baseUrl || current.LLM.baseUrl);
      const hasModel = Boolean(values.model || current.LLM.model);
      next.LLM = {
        configured: hasSecret && hasBase && hasModel,
        source: "settings",
        hint: values.apiKey ? maskValue(values.apiKey) : current.LLM.hint,
        baseUrl: values.baseUrl ?? current.LLM.baseUrl ?? "",
        model: values.model ?? current.LLM.model ?? "",
      };
    } else if (provider === "GITHUB") {
      next.GITHUB = {
        configured: Boolean(values.token) || current.GITHUB.configured,
        source: "settings",
        hint: values.token ? maskValue(values.token) : current.GITHUB.hint,
      };
    } else if (provider === "RESEND") {
      next.RESEND = {
        configured: (Boolean(values.apiKey) || current.RESEND.configured) && Boolean(values.from || current.RESEND.from),
        source: "settings",
        hint: values.apiKey ? maskValue(values.apiKey) : current.RESEND.hint,
        from: values.from ?? current.RESEND.from ?? "",
      };
    } else {
      next.FEISHU = {
        configured: Boolean(values.webhookUrl) || current.FEISHU.configured,
        source: "settings",
        hint: values.webhookUrl ? maskValue(values.webhookUrl) : current.FEISHU.hint,
      };
    }
    return next;
  }

  async function handleSave(provider: IntegrationProvider) {
    const values = cleanDraft(provider);
    if (!Object.keys(values).length) {
      setMessage(provider, "请至少填写一项新的配置，再保存。", "error");
      onNotify("没有可保存的新配置", "error");
      return;
    }

    setBusy(`${provider}:save`);
    setMessage(provider, "正在加密并保存到服务端…", "info");
    try {
      const response = await fetch("/api/integrations", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, values, ...values }),
      });
      const payload = await parseApiResponse(response);
      const fromResponse = mergeStatusMap(payload, statuses);
      const refreshed = fromResponse ?? (await fetchStatuses());
      applyStatuses(refreshed ?? optimisticStatus(provider, statuses, values));

      setDrafts((previous) => {
        if (provider === "LLM") return { ...previous, LLM: { ...previous.LLM, apiKey: "" } };
        if (provider === "GITHUB") return { ...previous, GITHUB: { token: "" } };
        if (provider === "RESEND") return { ...previous, RESEND: { ...previous.RESEND, apiKey: "" } };
        return { ...previous, FEISHU: { webhookUrl: "", secret: "" } };
      });

      const name = PROVIDERS.find((item) => item.id === provider)?.name ?? provider;
      const text = `${name} 配置已保存。凭据仅以密文存放在服务端。`;
      setMessage(provider, text, "success");
      onNotify(text, "success");
    } catch (error) {
      const text = error instanceof Error ? error.message : "保存集成配置失败";
      setMessage(provider, text, "error");
      onNotify(text, "error");
    } finally {
      setBusy(null);
    }
  }

  async function handleTest(provider: IntegrationProvider) {
    setBusy(`${provider}:test`);
    setMessage(provider, "正在使用服务端配置测试连接…", "info");
    try {
      const response = await fetch("/api/integrations/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      const payload = await parseApiResponse(response);
      const text = extractMessage(payload, "连接测试成功。");
      const tone = messageTone(payload);
      setMessage(provider, text, tone);
      onNotify(text, tone);
    } catch (error) {
      const text = error instanceof Error ? error.message : "连接测试失败";
      setMessage(provider, text, "error");
      onNotify(text, "error");
    } finally {
      setBusy(null);
    }
  }

  async function handleClear(provider: IntegrationProvider) {
    setBusy(`${provider}:clear`);
    setConfirmClear(null);
    setMessage(provider, "正在清除已保存的站内配置…", "info");
    try {
      const response = await fetch(`/api/integrations?provider=${encodeURIComponent(provider)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider }),
      });
      await parseApiResponse(response);
      const refreshed = await fetchStatuses();
      const fallback: IntegrationStatusMap = {
        ...statuses,
        [provider]: { configured: false, source: "none", hint: "" },
      };
      applyStatuses(refreshed ?? fallback);
      setDrafts((previous) => {
        if (provider === "LLM") return { ...previous, LLM: { baseUrl: "", model: "", apiKey: "" } };
        if (provider === "GITHUB") return { ...previous, GITHUB: { token: "" } };
        if (provider === "RESEND") return { ...previous, RESEND: { apiKey: "", from: "" } };
        return { ...previous, FEISHU: { webhookUrl: "", secret: "" } };
      });
      const text = "已清除站内保存的配置。环境变量配置如存在仍会继续生效。";
      setMessage(provider, text, "success");
      onNotify(text, "success");
    } catch (error) {
      const text = error instanceof Error ? error.message : "清除集成配置失败";
      setMessage(provider, text, "error");
      onNotify(text, "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={styles.stack}>
      <div className={styles.securityNote} role="note">
        <div className={styles.securityIcon} aria-hidden="true">
          <Lock size={18} />
        </div>
        <div>
          <strong>密钥只进不出，不写入浏览器存储</strong>
          <p>
            所有 API Key、Token、Webhook 与 Secret 仅提交到服务端，并使用 AES-256-GCM 加密后落库。页面永远只回显脱敏提示，不使用
            localStorage 或 Cookie 保存明文。填写新凭据后请先保存，再测试连接。
          </p>
        </div>
        <ShieldCheck className={styles.securityStamp} size={30} aria-hidden="true" />
      </div>

      <div className={styles.grid}>
        {PROVIDERS.map((provider) => {
          const status = statuses[provider.id];
          const message = messages[provider.id];
          const isBusy = busy?.startsWith(`${provider.id}:`) ?? false;
          const isConfirming = confirmClear === provider.id;
          const fieldPrefix = `${baseId}-${provider.id}`;
          const secretPlaceholder = status.configured
            ? `已配置（${status.hint || "已隐藏"}），留空保持不变`
            : "粘贴凭据，仅提交到服务端";

          return (
            <article className={styles.card} key={provider.id} aria-labelledby={`${fieldPrefix}-title`}>
              <header className={styles.cardHeader}>
                <div className={styles.providerHeading}>
                  <span className={styles.providerIcon} aria-hidden="true">
                    <KeyRound size={19} />
                  </span>
                  <div>
                    <div className={styles.titleLine}>
                      <h3 id={`${fieldPrefix}-title`}>{provider.name}</h3>
                      <span className={styles.tag}>{provider.tag}</span>
                    </div>
                    <p>{provider.description}</p>
                  </div>
                </div>
                <div className={styles.statusGroup}>
                  <span className={status.configured ? styles.statusOn : styles.statusOff}>
                    <span className={styles.statusDot} aria-hidden="true" />
                    {status.configured ? "已配置" : "未配置"}
                  </span>
                  <span className={styles.sourceBadge}>{SOURCE_LABEL[status.source]}</span>
                </div>
              </header>

              {status.configured && status.hint ? (
                <div className={styles.hintRow}>
                  <span>服务端凭据提示</span>
                  <code>{status.hint}</code>
                </div>
              ) : null}

              <form
                className={styles.form}
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleSave(provider.id);
                }}
              >
                {provider.id === "LLM" ? (
                  <div className={styles.fields}>
                    <label className={styles.field}>
                      <span>Base URL</span>
                      <input
                        id={`${fieldPrefix}-base-url`}
                        className={styles.input}
                        type="url"
                        inputMode="url"
                        placeholder="https://api.example.com/v1"
                        value={drafts.LLM.baseUrl}
                        onChange={(event) =>
                          setDrafts((previous) => ({
                            ...previous,
                            LLM: { ...previous.LLM, baseUrl: event.target.value },
                          }))
                        }
                        autoComplete="off"
                      />
                    </label>
                    <label className={styles.field}>
                      <span>模型名称</span>
                      <input
                        id={`${fieldPrefix}-model`}
                        className={styles.input}
                        type="text"
                        placeholder="例如 gpt-4.1-mini"
                        value={drafts.LLM.model}
                        onChange={(event) =>
                          setDrafts((previous) => ({
                            ...previous,
                            LLM: { ...previous.LLM, model: event.target.value },
                          }))
                        }
                        autoComplete="off"
                      />
                    </label>
                    <label className={`${styles.field} ${styles.fullField}`}>
                      <span>API Key</span>
                      <input
                        id={`${fieldPrefix}-api-key`}
                        className={styles.input}
                        type="password"
                        placeholder={secretPlaceholder}
                        value={drafts.LLM.apiKey}
                        onChange={(event) =>
                          setDrafts((previous) => ({
                            ...previous,
                            LLM: { ...previous.LLM, apiKey: event.target.value },
                          }))
                        }
                        autoComplete="new-password"
                        spellCheck={false}
                      />
                      <small>留空不会覆盖已保存的 Key；修改 Base URL 或模型后也只需再保存即可。</small>
                    </label>
                  </div>
                ) : null}

                {provider.id === "GITHUB" ? (
                  <div className={styles.fields}>
                    <label className={`${styles.field} ${styles.fullField}`}>
                      <span>Personal Access Token</span>
                      <input
                        id={`${fieldPrefix}-token`}
                        className={styles.input}
                        type="password"
                        placeholder={secretPlaceholder}
                        value={drafts.GITHUB.token}
                        onChange={(event) =>
                          setDrafts((previous) => ({
                            ...previous,
                            GITHUB: { token: event.target.value },
                          }))
                        }
                        autoComplete="new-password"
                        spellCheck={false}
                      />
                      <small>建议使用只读公开仓库权限的 fine-grained token，并设置合理的过期时间。</small>
                    </label>
                  </div>
                ) : null}

                {provider.id === "RESEND" ? (
                  <div className={styles.fields}>
                    <label className={styles.field}>
                      <span>发件人</span>
                      <input
                        id={`${fieldPrefix}-from`}
                        className={styles.input}
                        type="text"
                        placeholder="AI 每日雷达 <digest@example.com>"
                        value={drafts.RESEND.from}
                        onChange={(event) =>
                          setDrafts((previous) => ({
                            ...previous,
                            RESEND: { ...previous.RESEND, from: event.target.value },
                          }))
                        }
                        autoComplete="off"
                      />
                    </label>
                    <label className={styles.field}>
                      <span>Resend API Key</span>
                      <input
                        id={`${fieldPrefix}-api-key`}
                        className={styles.input}
                        type="password"
                        placeholder={secretPlaceholder}
                        value={drafts.RESEND.apiKey}
                        onChange={(event) =>
                          setDrafts((previous) => ({
                            ...previous,
                            RESEND: { ...previous.RESEND, apiKey: event.target.value },
                          }))
                        }
                        autoComplete="new-password"
                        spellCheck={false}
                      />
                    </label>
                    <p className={styles.formHint}>发件域需先在 Resend 完成验证；Demo Mode 下投递会被记录为 SIMULATED。</p>
                  </div>
                ) : null}

                {provider.id === "FEISHU" ? (
                  <div className={styles.fields}>
                    <label className={`${styles.field} ${styles.fullField}`}>
                      <span>Webhook URL</span>
                      <input
                        id={`${fieldPrefix}-webhook`}
                        className={styles.input}
                        type="password"
                        placeholder={secretPlaceholder}
                        value={drafts.FEISHU.webhookUrl}
                        onChange={(event) =>
                          setDrafts((previous) => ({
                            ...previous,
                            FEISHU: { ...previous.FEISHU, webhookUrl: event.target.value },
                          }))
                        }
                        autoComplete="new-password"
                        spellCheck={false}
                      />
                    </label>
                    <label className={`${styles.field} ${styles.fullField}`}>
                      <span>签名 Secret（可选）</span>
                      <input
                        id={`${fieldPrefix}-secret`}
                        className={styles.input}
                        type="password"
                        placeholder="启用签名校验时填写，留空保持不变"
                        value={drafts.FEISHU.secret}
                        onChange={(event) =>
                          setDrafts((previous) => ({
                            ...previous,
                            FEISHU: { ...previous.FEISHU, secret: event.target.value },
                          }))
                        }
                        autoComplete="new-password"
                        spellCheck={false}
                      />
                      <small>Webhook 与 Secret 都不会在 GET 响应中返回，只显示脱敏提示。</small>
                    </label>
                  </div>
                ) : null}

                {message ? (
                  <p
                    className={`${styles.inlineMessage} ${
                      message.tone === "error"
                        ? styles.messageError
                        : message.tone === "success"
                          ? styles.messageSuccess
                          : styles.messageInfo
                    }`}
                    role={message.tone === "error" ? "alert" : "status"}
                    aria-live="polite"
                  >
                    {message.text}
                  </p>
                ) : null}

                <div className={styles.actions}>
                  {isConfirming ? (
                    <div className={styles.confirmClear} role="group" aria-label="确认清除配置">
                      <span>清除站内配置？</span>
                      <button
                        type="button"
                        className={styles.confirmButton}
                        onClick={() => void handleClear(provider.id)}
                        disabled={isBusy}
                      >
                        确认清除
                      </button>
                      <button
                        type="button"
                        className={styles.textButton}
                        onClick={() => setConfirmClear(null)}
                        disabled={isBusy}
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={styles.dangerButton}
                      onClick={() => setConfirmClear(provider.id)}
                      disabled={isBusy}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      清除
                    </button>
                  )}

                  <div className={styles.primaryActions}>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => void handleTest(provider.id)}
                      disabled={isBusy}
                    >
                      <RefreshCw
                        size={15}
                        className={busy === `${provider.id}:test` ? styles.spinning : undefined}
                        aria-hidden="true"
                      />
                      {busy === `${provider.id}:test` ? "测试中…" : "测试连接"}
                    </button>
                    <button type="submit" className={styles.saveButton} disabled={isBusy}>
                      {busy === `${provider.id}:save` ? (
                        <span className={styles.spinner} aria-hidden="true" />
                      ) : (
                        <Save size={15} aria-hidden="true" />
                      )}
                      {busy === `${provider.id}:save` ? "保存中…" : "保存"}
                    </button>
                  </div>
                </div>
              </form>
            </article>
          );
        })}
      </div>
    </div>
  );
}


