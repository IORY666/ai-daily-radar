import { createHmac } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { signActionPayload } from "@/lib/crypto";
import { getIntegration, getSetting, isDemoMode } from "@/lib/settings";
import { escapeHtml, formatChineseDate, getDateKey, isWithinDnd, parseJson, safeExternalUrl, truncate } from "@/lib/utils";

const SECTION_LABELS: Record<string, string> = {
  MUST_READ: "今日必看",
  EVENT: "今日大事",
  PROJECT: "值得试用",
  TIP: "今日技巧",
};

const SECTION_ICONS: Record<string, string> = {
  MUST_READ: "01",
  EVENT: "02",
  PROJECT: "03",
  TIP: "04",
};

type DigestFull = Prisma.DailyDigestGetPayload<{
  include: {
    user: { include: { preference: true } };
    items: { include: { contentItem: { include: { projectProfile: true } } } };
  };
}>;

type ContentFull = Prisma.ContentItemGetPayload<{ include: { projectProfile: true } }>;
type PushProjectProfile = NonNullable<ContentFull["projectProfile"]>;
type PushableContent = Pick<ContentFull, "type" | "oneLine" | "whyImportant" | "projectProfile">;

function projectMetricSummary(project: PushProjectProfile) {
  const growth = project.growth7d > 0 ? `7 日 +${project.growth7d}` : "7 日增长基线建立中";
  return `${project.stars.toLocaleString("zh-CN")} Stars · ${growth} · ${project.language || "语言未标注"} · ${project.license} · 实用性 ${project.utilityScore}/100 · 健康度 ${project.healthScore}/100`;
}

function projectQuickPreview(project: PushProjectProfile, limit = 2) {
  const steps = parseJson<Array<{ title?: string; detail?: string }>>(project.quickStartJson, []);
  return steps
    .filter((step) => step.title && step.detail)
    .slice(0, limit)
    .map((step) => `${step.title}：${truncate(String(step.detail), 72)}`);
}

function projectBenefit(content: PushableContent) {
  return content.projectProfile?.benefit?.trim() || content.whyImportant;
}

function renderProjectEmailBlock(content: PushableContent) {
  const project = content.projectProfile;
  if (!project) return "";
  const steps = projectQuickPreview(project, 2);
  const rows: Array<[string, string]> = [
    ["项目做什么", content.oneLine],
    ["有什么帮助 / 提效", projectBenefit(content)],
    ["关键指标", projectMetricSummary(project)],
    ["适合谁", project.audience],
  ];
  if (steps.length) rows.push(["最小试用", steps.map((step, index) => `${index + 1}. ${escapeHtml(step)}`).join("<br/>")]);
  rows.push(["前置条件", truncate(project.prerequisites, 140)]);
  rows.push(["风险限制", truncate(project.risks, 140)]);
  return `<div style="margin:10px 0 12px;padding:12px 14px;border-radius:10px;background:#f5f1e8;border:1px solid #e5ded1;">${rows
    .map(
      ([label, value]) =>
        `<div style="margin:0 0 8px;color:#4c5d67;font-size:13px;line-height:1.65;"><strong style="color:#14212b;">${escapeHtml(label)}：</strong>${label === "最小试用" ? value : escapeHtml(value)}</div>`,
    )
    .join("")}</div>`;
}

function renderProjectPlainText(content: PushableContent) {
  const project = content.projectProfile;
  if (!project) return [];
  const steps = projectQuickPreview(project, 2);
  return [
    `项目做什么：${content.oneLine}`,
    `有什么帮助 / 提效：${projectBenefit(content)}`,
    `关键指标：${projectMetricSummary(project)}`,
    `适合谁：${project.audience}`,
    ...(steps.length ? [`最小试用：${steps.map((step, index) => `${index + 1}. ${step}`).join("；")}`] : []),
    `前置条件：${truncate(project.prerequisites, 140)}`,
    `风险限制：${truncate(project.risks, 140)}`,
  ];
}

function renderProjectFeishuBlock(content: PushableContent) {
  if (content.type !== "PROJECT" || !content.projectProfile) return null;
  const steps = projectQuickPreview(content.projectProfile, 2);
  return [
    `**项目做什么**：${content.oneLine}`,
    `**有什么帮助 / 提效**：${truncate(projectBenefit(content), 150)}`,
    `**关键指标**：${projectMetricSummary(content.projectProfile)}`,
    `**适合谁**：${truncate(content.projectProfile.audience, 80)}`,
    ...(steps.length ? [`**最小试用**：${steps.map((step, index) => `${index + 1}. ${step}`).join("；")}`] : []),
    `**风险限制**：${truncate(content.projectProfile.risks, 100)}`,
  ].join("\n");
}

function getBaseUrl() {
  return (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
}

function actionUrl(userId: string, action: string, contentId?: string) {
  const token = signActionPayload({ uid: userId, cid: contentId ?? "", action });
  return `${getBaseUrl()}/api/push/action?token=${encodeURIComponent(token)}`;
}

function detailUrl(contentId: string, channel: string) {
  return `${getBaseUrl()}/content/${contentId}?utm_source=${channel}&utm_medium=push`;
}

export function maskEmail(email: string) {
  const [name, domain] = email.split("@");
  if (!name || !domain) return "••••";
  return `${name.slice(0, 2)}***@${domain}`;
}

function channelRecipient(channel: string, email: string | null | undefined) {
  if (channel === "email") return email ? maskEmail(email) : "未配置";
  if (channel === "feishu") return "飞书 Webhook";
  return "站内收件箱";
}

async function writePushRecord(input: {
  userId: string;
  digestId?: string;
  contentItemId?: string;
  channel: string;
  kind: "DIGEST" | "REALTIME";
  status: string;
  dedupeKey: string;
  recipientMasked: string;
  providerId?: string | null;
  error?: string | null;
}) {
  const sentAt = ["DELIVERED", "SIMULATED"].includes(input.status) ? new Date() : null;
  return prisma.pushRecord.upsert({
    where: { dedupeKey: input.dedupeKey },
    create: {
      userId: input.userId,
      digestId: input.digestId,
      contentItemId: input.contentItemId,
      channel: input.channel,
      kind: input.kind,
      status: input.status,
      dedupeKey: input.dedupeKey,
      recipientMasked: input.recipientMasked,
      providerId: input.providerId ?? null,
      error: input.error?.slice(0, 500) ?? null,
      sentAt,
    },
    update: {
      status: input.status,
      recipientMasked: input.recipientMasked,
      providerId: input.providerId ?? null,
      error: input.error?.slice(0, 500) ?? null,
      sentAt,
    },
  });
}

async function alreadyDelivered(dedupeKey: string) {
  const existing = await prisma.pushRecord.findUnique({ where: { dedupeKey } });
  return Boolean(existing && ["DELIVERED", "SIMULATED", "SKIPPED"].includes(existing.status));
}

function emailButton(label: string, url: string, primary = false) {
  return `<a href="${escapeHtml(url)}" style="display:inline-block;margin:4px 6px 4px 0;padding:8px 12px;border-radius:8px;text-decoration:none;font-size:12px;font-weight:600;color:${primary ? "#ffffff" : "#14212b"};background:${primary ? "#ff5c35" : "#ece7dc"};border:1px solid ${primary ? "#ff5c35" : "#d8d1c2"};">${escapeHtml(label)}</a>`;
}

export function renderDigestEmail(digest: DigestFull) {
  const user = digest.user;
  const sections = ["MUST_READ", "EVENT", "PROJECT", "TIP"];
  let body = "";
  for (const section of sections) {
    const items = digest.items.filter((item) => item.section === section);
    if (!items.length) continue;
    body += `<tr><td style="padding:26px 28px 8px;"><div style="font-size:12px;letter-spacing:1.8px;color:#ff5c35;font-weight:700;">${SECTION_ICONS[section]} / ${SECTION_LABELS[section]}</div></td></tr>`;
    for (const item of items) {
      const c = item.contentItem;
      const badge = c.isDemo ? `<span style="display:inline-block;margin-left:6px;padding:2px 6px;border-radius:4px;background:#fff0d8;color:#8a5200;font-size:10px;font-weight:700;">示例数据</span>` : "";
      const detailHtml =
        c.type === "PROJECT" && c.projectProfile
          ? renderProjectEmailBlock(c)
          : `<p style="margin:10px 0 6px;color:#344550;font-size:14px;line-height:1.7;">${escapeHtml(c.oneLine)}</p>
        <p style="margin:0 0 10px;color:#65717a;font-size:13px;line-height:1.65;"><strong style="color:#14212b;">为什么值得看：</strong>${escapeHtml(c.whyImportant)}</p>`;
      body += `<tr><td style="padding:0 28px 18px;"><div style="border:1px solid #ded8cb;border-radius:14px;padding:18px;background:#fffdf8;">
        <div style="font-size:11px;color:#65717a;margin-bottom:6px;">${escapeHtml(c.sourceName)} · ${escapeHtml(c.readingMinutes ? `约 ${c.readingMinutes} 分钟` : "")}${badge}</div>
        <a href="${escapeHtml(detailUrl(c.id, "email"))}" style="color:#14212b;text-decoration:none;font-size:18px;line-height:1.45;font-weight:700;">${escapeHtml(c.title)}</a>
        ${detailHtml}
        <div>${emailButton("查看详情", detailUrl(c.id, "email"), true)}${emailButton("收藏", actionUrl(user.id, "save", c.id))}${emailButton("已读", actionUrl(user.id, "read", c.id))}${emailButton("不感兴趣", actionUrl(user.id, "not_interested", c.id))}${emailButton("原文", safeExternalUrl(c.sourceUrl))}</div>
      </div></td></tr>`;
    }
  }
  const dateLabel = formatChineseDate(new Date(`${digest.digestDate}T04:00:00Z`), digest.timezone);
  return `<!doctype html><html lang="zh-CN"><body style="margin:0;background:#f1ede4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif;color:#14212b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1ede4;padding:24px 10px;"><tr><td align="center">
  <table role="presentation" width="640" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px;background:#faf7f0;border:1px solid #dcd5c8;border-radius:18px;overflow:hidden;">
    <tr><td style="padding:28px 28px 22px;background:#14212b;color:#f8f4eb;">
      <div style="font-size:11px;letter-spacing:2.2px;color:#ff8b6d;font-weight:700;">AI PULSE · 每日雷达</div>
      <div style="font-size:12px;color:#aeb9c0;margin-top:8px;">${escapeHtml(dateLabel)} · 预计阅读 ${digest.estimatedMinutes} 分钟</div>
      <h1 style="margin:14px 0 10px;font-family:Georgia,'Songti SC',serif;font-size:30px;line-height:1.3;font-weight:600;">${escapeHtml(digest.title)}</h1>
      <p style="margin:0;color:#c8d0d5;font-size:14px;line-height:1.7;">${escapeHtml(digest.intro)}</p>
    </td></tr>
    <tr><td style="padding:18px 28px;background:#fff4ee;border-bottom:1px solid #f0d5c7;"><div style="font-size:11px;font-weight:700;color:#b33c1b;letter-spacing:1.2px;">今日一句话</div><div style="margin-top:6px;font-size:15px;line-height:1.7;color:#442318;">${escapeHtml(digest.oneLine)}</div></td></tr>
    ${body}
    <tr><td style="padding:8px 28px 26px;"><div style="border-radius:14px;background:#14212b;color:#f8f4eb;padding:20px;">
      <div style="font-size:11px;letter-spacing:1.4px;color:#ff8b6d;font-weight:700;">今日小行动 · ${digest.actionMinutes} 分钟</div>
      <div style="margin-top:7px;font-size:17px;font-weight:700;">${escapeHtml(digest.actionTitle)}</div>
      <ol style="margin:10px 0 0;padding-left:20px;color:#cbd3d8;font-size:13px;line-height:1.7;">${parseJson<string[]>(digest.actionStepsJson, []).map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
    </div></td></tr>
    <tr><td style="padding:0 28px 28px;color:#65717a;font-size:12px;line-height:1.8;">
      <strong style="color:#14212b;">今日复盘：</strong>${escapeHtml(digest.reviewQuestion)}<br/><br/>
      不想继续收到？<a href="${escapeHtml(actionUrl(user.id, "pause"))}" style="color:#2f5f70;">暂停推送</a> · <a href="${escapeHtml(actionUrl(user.id, "unsubscribe"))}" style="color:#2f5f70;">取消订阅</a>。所有内容仅保留来源摘要与原文链接，不替代原文。
    </td></tr>
  </table></td></tr></table></body></html>`;
}

export function renderDigestText(digest: DigestFull) {
  const lines = [digest.title, "", digest.intro, "", `今日一句话：${digest.oneLine}`, ""];
  for (const item of digest.items) {
    const c = item.contentItem;
    lines.push(`【${SECTION_LABELS[item.section]}】${c.title}${c.isDemo ? "（示例数据）" : ""}`);
    if (c.type === "PROJECT" && c.projectProfile) {
      lines.push(...renderProjectPlainText(c));
    } else {
      lines.push(c.oneLine);
      lines.push(`为什么值得看：${c.whyImportant}`);
    }
    lines.push(`查看详情：${detailUrl(c.id, "email")}`);
    lines.push(`原文：${c.sourceUrl}`);
    lines.push(`收藏：${actionUrl(digest.userId, "save", c.id)} | 已读：${actionUrl(digest.userId, "read", c.id)} | 不感兴趣：${actionUrl(digest.userId, "not_interested", c.id)}`);
    lines.push("");
  }
  lines.push(`今日小行动（${digest.actionMinutes} 分钟）：${digest.actionTitle}`);
  for (const step of parseJson<string[]>(digest.actionStepsJson, [])) lines.push(`- ${step}`);
  lines.push("", `今日复盘：${digest.reviewQuestion}`);
  lines.push(`暂停推送：${actionUrl(digest.userId, "pause")}`, `取消订阅：${actionUrl(digest.userId, "unsubscribe")}`);
  return lines.join("\n");
}

function digestSubject(digest: DigestFull) {
  const date = formatChineseDate(new Date(`${digest.digestDate}T04:00:00Z`), digest.timezone);
  return `AI 每日雷达 · ${date} · ${digest.title}`.replace(/[\r\n]+/g, " ").trim();
}

export async function sendViaResend(input: { to: string; subject: string; html: string; text: string }) {
  const config = await getIntegration("RESEND");
  if (!config.apiKey || !config.from) throw new Error("Resend 未配置");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: config.from, to: [input.to], subject: input.subject, html: input.html, text: input.text }),
  });
  const data = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!response.ok) throw new Error(data.message || `Resend HTTP ${response.status}`);
  return data.id || "sent";
}

export function buildFeishuCard(digest: DigestFull) {
  const sections = ["MUST_READ", "EVENT", "PROJECT", "TIP"];
  const blocks: string[] = [];
  blocks.push(`**${digest.title}**\n${digest.intro}`);
  blocks.push(`**今日一句话**\n${digest.oneLine}`);
  for (const section of sections) {
    const items = digest.items.filter((item) => item.section === section);
    if (!items.length) continue;
    const lines = items.map((item) => {
      const c = item.contentItem;
      const projectBlock = renderProjectFeishuBlock(c);
      const details = projectBlock || `${c.oneLine}\n为什么值得看：${truncate(c.whyImportant, 110)}`;
      return `**${c.title}**${c.isDemo ? " `示例数据`" : ""}\n${details}\n[查看详情](${detailUrl(c.id, "feishu")}) · [原文](${safeExternalUrl(c.sourceUrl)}) · [收藏](${actionUrl(digest.userId, "save", c.id)}) · [已读](${actionUrl(digest.userId, "read", c.id)}) · [不感兴趣](${actionUrl(digest.userId, "not_interested", c.id)})`;
    });
    blocks.push(`**${SECTION_LABELS[section]}**\n${lines.join("\n\n")}`);
  }
  blocks.push(`**今日小行动 · ${digest.actionMinutes} 分钟**\n${digest.actionTitle}\n${parseJson<string[]>(digest.actionStepsJson, []).map((s, i) => `${i + 1}. ${s}`).join("\n")}`);
  blocks.push(`**今日复盘**\n${digest.reviewQuestion}`);
  return {
    msg_type: "interactive",
    card: {
      config: { wide_screen_mode: true, enable_forward: true },
      header: {
        template: "blue",
        title: { tag: "plain_text", content: `AI 每日雷达 · ${digest.digestDate}` },
      },
      elements: [
        ...blocks.map((content) => ({ tag: "markdown", content })),
        {
          tag: "action",
          actions: [
            { tag: "button", text: { tag: "plain_text", content: "查看今日简报" }, type: "primary", url: `${getBaseUrl()}/` },
            { tag: "button", text: { tag: "plain_text", content: "暂停推送" }, type: "default", url: actionUrl(digest.userId, "pause") },
            { tag: "button", text: { tag: "plain_text", content: "取消订阅" }, type: "danger", url: actionUrl(digest.userId, "unsubscribe") },
          ],
        },
      ],
    },
  };
}

export async function sendViaFeishu(payload: Record<string, unknown>, ownerId: string) {
  const config = await getIntegration("FEISHU", ownerId);
  if (!config.webhookUrl) throw new Error("飞书 Webhook 未配置");
  const finalPayload: Record<string, unknown> = { ...payload };
  if (config.secret) {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const stringToSign = `${timestamp}\n${config.secret}`;
    const sign = createHmac("sha256", stringToSign).update("").digest("base64");
    finalPayload.timestamp = timestamp;
    finalPayload.sign = sign;
  }
  const response = await fetch(config.webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(finalPayload),
  });
  const data = (await response.json().catch(() => ({}))) as { code?: number; msg?: string; StatusCode?: number };
  if (!response.ok || (data.code != null && data.code !== 0) || (data.StatusCode != null && data.StatusCode !== 0)) {
    throw new Error(data.msg || `飞书 Webhook HTTP ${response.status}`);
  }
  return "sent";
}

async function deliverDigestToChannel(digest: DigestFull, channel: string): Promise<{ channel: string; status: string }> {
  const dedupeKey = `digest:${digest.id}:${channel}`;
  const recipient = channelRecipient(channel, digest.user.preference?.email);
  if (await alreadyDelivered(dedupeKey)) {
    const existing = await prisma.pushRecord.findUnique({ where: { dedupeKey } });
    return { channel, status: existing?.status ?? "DELIVERED" };
  }
  if (channel === "inapp") {
    await writePushRecord({ userId: digest.userId, digestId: digest.id, channel, kind: "DIGEST", status: "DELIVERED", dedupeKey, recipientMasked: recipient });
    return { channel, status: "DELIVERED" };
  }
  const demoMode = await isDemoMode();
  if (digest.isDemo && demoMode) {
    await writePushRecord({ userId: digest.userId, digestId: digest.id, channel, kind: "DIGEST", status: "SIMULATED", dedupeKey, recipientMasked: recipient, providerId: "demo-mode" });
    return { channel, status: "SIMULATED" };
  }
  try {
    let providerId = "";
    if (channel === "email") {
      if (!digest.user.preference?.email) throw new Error("未配置收件邮箱");
      providerId = await sendViaResend({ to: digest.user.preference.email, subject: digestSubject(digest), html: renderDigestEmail(digest), text: renderDigestText(digest) });
    } else if (channel === "feishu") {
      providerId = await sendViaFeishu(buildFeishuCard(digest), digest.userId);
    } else {
      throw new Error(`不支持的推送渠道：${channel}`);
    }
    await writePushRecord({ userId: digest.userId, digestId: digest.id, channel, kind: "DIGEST", status: "DELIVERED", dedupeKey, recipientMasked: recipient, providerId });
    return { channel, status: "DELIVERED" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "投递失败";
    await writePushRecord({ userId: digest.userId, digestId: digest.id, channel, kind: "DIGEST", status: "FAILED", dedupeKey, recipientMasked: recipient, error: message });
    return { channel, status: "FAILED", error: message } as { channel: string; status: string };
  }
}

export async function deliverDigest(digestId: string) {
  const digest = await prisma.dailyDigest.findUnique({
    where: { id: digestId },
    include: {
      user: { include: { preference: true } },
      items: { include: { contentItem: { include: { projectProfile: true } } }, orderBy: [{ section: "asc" }, { position: "asc" }] },
    },
  });
  if (!digest || !digest.user.preference) return [];
  if (digest.user.preference.paused) return [];
  const channels = parseJson<string[]>(digest.user.preference.channelsJson, ["inapp"]);
  const results: Array<{ channel: string; status: string }> = [];
  for (const channel of [...new Set(channels)]) {
    if (!["inapp", "email", "feishu"].includes(channel)) continue;
    results.push(await deliverDigestToChannel(digest, channel));
  }
  return results;
}

function renderRealtimeEmail(userId: string, content: ContentFull) {
  const save = actionUrl(userId, "save", content.id);
  const read = actionUrl(userId, "read", content.id);
  const no = actionUrl(userId, "not_interested", content.id);
  const isProject = content.type === "PROJECT" && Boolean(content.projectProfile);
  const label = isProject ? "值得试用项目" : "重大事件快讯";
  const details = isProject
    ? renderProjectEmailBlock(content)
    : `<p style="font-size:16px;line-height:1.7;margin:0 0 12px;">${escapeHtml(content.oneLine)}</p>
      <p style="font-size:13px;line-height:1.7;color:#56636c;"><strong style="color:#14212b;">为什么值得看：</strong>${escapeHtml(content.whyImportant)}</p>`;
  return `<!doctype html><html lang="zh-CN"><body style="margin:0;background:#f1ede4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei',sans-serif;color:#14212b;padding:24px 12px;">
    <div style="max-width:600px;margin:0 auto;background:#faf7f0;border:1px solid #dcd5c8;border-radius:16px;overflow:hidden;">
      <div style="padding:20px 24px;background:#14212b;color:#f8f4eb;"><div style="font-size:11px;letter-spacing:2px;color:#ff8b6d;font-weight:700;">AI PULSE · ${label}${content.isDemo ? " · 示例数据" : ""}</div><h1 style="font-family:Georgia,'Songti SC',serif;font-size:25px;line-height:1.35;margin:12px 0 0;">${escapeHtml(content.title)}</h1></div>
      <div style="padding:22px 24px;">${details}
      <p style="font-size:13px;line-height:1.7;color:#56636c;"><strong style="color:#14212b;">下一步：</strong>${escapeHtml(content.nextStep)}</p>
      <div style="margin-top:16px;">${emailButton("查看详情", detailUrl(content.id, "email"), true)}${emailButton("收藏", save)}${emailButton("已读", read)}${emailButton("不感兴趣", no)}${emailButton("原文", safeExternalUrl(content.sourceUrl))}</div>
      <p style="margin:22px 0 0;padding-top:14px;border-top:1px solid #ddd6c9;font-size:12px;color:#6f7a82;">来源：${escapeHtml(content.sourceName)} · <a href="${escapeHtml(actionUrl(userId, "pause"))}" style="color:#2f5f70;">暂停推送</a> · <a href="${escapeHtml(actionUrl(userId, "unsubscribe"))}" style="color:#2f5f70;">取消订阅</a></p></div>
    </div></body></html>`;
}

function renderRealtimePlainText(userId: string, content: ContentFull) {
  const detail = content.type === "PROJECT" && content.projectProfile
    ? renderProjectPlainText(content)
    : [content.oneLine, `为什么值得看：${content.whyImportant}`];
  return [
    content.title,
    "",
    ...detail,
    `下一步：${content.nextStep}`,
    "",
    `详情：${detailUrl(content.id, "email")}`,
    `原文：${safeExternalUrl(content.sourceUrl)}`,
    `暂停：${actionUrl(userId, "pause")}`,
    `取消订阅：${actionUrl(userId, "unsubscribe")}`,
  ].join("\n");
}

function buildRealtimeFeishuCard(userId: string, content: ContentFull) {
  const isProject = content.type === "PROJECT" && Boolean(content.projectProfile);
  const projectBlock = renderProjectFeishuBlock(content);
  const details = projectBlock || `**为什么值得看**\n${content.whyImportant}`;
  return {
    msg_type: "interactive",
    card: {
      config: { wide_screen_mode: true },
      header: { template: isProject ? "indigo" : "red", title: { tag: "plain_text", content: `${isProject ? "值得试用" : "重大事件"} · AI 每日雷达${content.isDemo ? "（示例数据）" : ""}` } },
      elements: [
        { tag: "markdown", content: `**${content.title}**\n${details}\n**下一步**\n${content.nextStep}\n\n[查看详情](${detailUrl(content.id, "feishu")}) · [原文](${safeExternalUrl(content.sourceUrl)}) · [收藏](${actionUrl(userId, "save", content.id)}) · [已读](${actionUrl(userId, "read", content.id)}) · [不感兴趣](${actionUrl(userId, "not_interested", content.id)})` },
        { tag: "action", actions: [
          { tag: "button", text: { tag: "plain_text", content: "查看详情" }, type: "primary", url: detailUrl(content.id, "feishu") },
          { tag: "button", text: { tag: "plain_text", content: "暂停推送" }, type: "default", url: actionUrl(userId, "pause") },
          { tag: "button", text: { tag: "plain_text", content: "取消订阅" }, type: "danger", url: actionUrl(userId, "unsubscribe") },
        ] },
      ],
    },
  };
}
async function deliverRealtimeToChannel(userId: string, content: ContentFull, channel: string, email: string | null | undefined) {
  const dedupeKey = `realtime:${userId}:${content.id}:${channel}`;
  const recipient = channelRecipient(channel, email);
  if (await alreadyDelivered(dedupeKey)) return "DELIVERED";
  const demoMode = await isDemoMode();
  if (content.isDemo && demoMode) {
    await writePushRecord({ userId, contentItemId: content.id, channel, kind: "REALTIME", status: "SIMULATED", dedupeKey, recipientMasked: recipient, providerId: "demo-mode" });
    return "SIMULATED";
  }
  try {
    let providerId = "";
    if (channel === "inapp") {
      await writePushRecord({ userId, contentItemId: content.id, channel, kind: "REALTIME", status: "DELIVERED", dedupeKey, recipientMasked: recipient });
      return "DELIVERED";
    }
    if (channel === "email") {
      if (!email) throw new Error("未配置收件邮箱");
      const subjectLabel = content.type === "PROJECT" ? "值得试用" : "重大事件";
      providerId = await sendViaResend({
        to: email,
        subject: `【${subjectLabel}】${content.title}`.replace(/[\r\n]+/g, " ").trim(),
        html: renderRealtimeEmail(userId, content),
        text: renderRealtimePlainText(userId, content),
      });
    } else if (channel === "feishu") {
      providerId = await sendViaFeishu(buildRealtimeFeishuCard(userId, content), userId);
    } else {
      throw new Error("不支持的推送渠道");
    }
    await writePushRecord({ userId, contentItemId: content.id, channel, kind: "REALTIME", status: "DELIVERED", dedupeKey, recipientMasked: recipient, providerId });
    return "DELIVERED";
  } catch (error) {
    await writePushRecord({ userId, contentItemId: content.id, channel, kind: "REALTIME", status: "FAILED", dedupeKey, recipientMasked: recipient, error: error instanceof Error ? error.message : "投递失败" });
    return "FAILED";
  }
}

export async function deliverRealtimeForContents(contentIds: string[]) {
  const threshold = await getSetting<number>("realtimeThreshold", 88);
  const now = new Date();
  const users = await prisma.user.findMany({ where: { preference: { isNot: null } }, include: { preference: true } });
  const contents = await prisma.contentItem.findMany({
    where: { id: { in: contentIds }, status: "PUBLISHED", hidden: false, impactScore: { gte: threshold }, credibility: { in: ["CONFIRMED", "CREDIBLE"] } },
    include: { projectProfile: true },
  });
  const results: Array<{ userId: string; contentId: string; channel: string; status: string }> = [];
  for (const content of contents) {
    for (const user of users) {
      const pref = user.preference;
      if (!pref || pref.paused || !["REALTIME", "BOTH"].includes(pref.deliveryMode)) continue;
      if (isWithinDnd(now, pref.timezone, pref.dndStart, pref.dndEnd)) continue;
      const channels = parseJson<string[]>(pref.channelsJson, ["inapp"]).filter((c) => ["inapp", "email", "feishu"].includes(c));
      for (const channel of channels) {
        const status = await deliverRealtimeToChannel(user.id, content, channel, pref.email);
        results.push({ userId: user.id, contentId: content.id, channel, status });
      }
    }
  }
  return results;
}

export async function findDueDigests(now = new Date()) {
  const users = await prisma.user.findMany({ include: { preference: true } });
  const due: Array<{ userId: string; digestDate: string }> = [];
  for (const user of users) {
    const pref = user.preference;
    if (!pref || pref.paused) continue;
    const dateKey = getDateKey(now, pref.timezone);
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: pref.timezone, hour: "2-digit", minute: "2-digit", weekday: "short" }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    const localMinutes = Number(get("hour")) * 60 + Number(get("minute"));
    const [dh, dm] = pref.digestTime.split(":").map(Number);
    const target = dh * 60 + dm;
    // Generate at the configured time and allow safe catch-up on later hourly checks.
    if (localMinutes < target) continue;
    const weekday = get("weekday");
    if (pref.frequency === "WEEKDAYS" && ["Sat", "Sun"].includes(weekday)) continue;
    if (pref.frequency === "WEEKLY" && weekday !== "Mon") continue;
    if (isWithinDnd(now, pref.timezone, pref.dndStart, pref.dndEnd)) continue;
    due.push({ userId: user.id, digestDate: dateKey });
  }
  return due;
}
