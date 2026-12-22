"use client";

import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import styles from "./Admin.module.css";

export type NoticeTone = "success" | "error" | "info";

export interface AdminNotice {
  tone: NoticeTone;
  message: string;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export async function apiRequest<T = Record<string, unknown>>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  const response = await fetch(url, { ...init, headers });
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  const record = asRecord(payload);
  if (!response.ok || record?.ok === false) {
    const message =
      typeof record?.error === "string" && record.error.trim()
        ? record.error
        : typeof record?.message === "string" && record.message.trim()
          ? record.message
          : `请求失败（HTTP ${response.status}）`;
    throw new Error(message);
  }
  return (record ?? { ok: true }) as T;
}

export function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function extractPayloadMessage(payload: unknown, fallback: string) {
  const record = asRecord(payload);
  for (const key of ["message", "detail"]) {
    const value = record?.[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return fallback;
}

export function NoticeBanner({
  notice,
  onDismiss,
}: {
  notice: AdminNotice | null;
  onDismiss?: () => void;
}) {
  if (!notice) return null;
  const Icon = notice.tone === "error" ? AlertTriangle : notice.tone === "success" ? CheckCircle2 : Info;
  return (
    <div
      className={`${styles.notice} ${
        notice.tone === "error"
          ? styles.noticeError
          : notice.tone === "success"
            ? styles.noticeSuccess
            : styles.noticeInfo
      }`}
      role={notice.tone === "error" ? "alert" : "status"}
      aria-live="polite"
    >
      <Icon size={17} aria-hidden="true" />
      <span>{notice.message}</span>
      {onDismiss ? (
        <button type="button" className={styles.noticeClose} onClick={onDismiss} aria-label="关闭提示">
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

export function formatDateTime(iso: string | null | undefined, timeZone = "Asia/Shanghai") {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso.replace("T", " ").slice(0, 16);
  }
}

export function formatShortTime(iso: string | null | undefined, timeZone = "Asia/Shanghai") {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone,
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso.slice(5, 16).replace("T", " ");
  }
}

export function compactNumber(value: number) {
  if (value >= 10000) return `${(value / 10000).toFixed(value >= 100000 ? 1 : 2).replace(/\.0+$/, "")} 万`;
  if (value >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(value);
}

export function safeHref(raw: string | null | undefined) {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function runSummary(mode: "collect" | "digest", payload: unknown) {
  const root = asRecord(payload);
  const candidate = root?.result ?? root?.summary ?? root?.data ?? payload;

  if (mode === "collect") {
    const record = asRecord(candidate);
    if (record) {
      const sources = Number(record.sources ?? 0);
      const fetched = Number(record.fetched ?? 0);
      const created = Number(record.created ?? 0);
      const errors = Array.isArray(record.errors) ? record.errors.length : 0;
      const demo = record.demoMode === true ? "（Demo Mode）" : "";
      return `采集完成${demo}：${sources} 个信源，拉取 ${fetched} 条，新增 ${created} 条${
        errors ? `，${errors} 个错误` : ""
      }。`;
    }
  }

  if (mode === "digest") {
    if (Array.isArray(candidate)) {
      let delivered = 0;
      for (const item of candidate) {
        const row = asRecord(item);
        if (Array.isArray(row?.delivered)) delivered += row.delivered.length;
      }
      return `日报任务完成：处理 ${candidate.length} 位用户${delivered ? `，投递 ${delivered} 次` : ""}。`;
    }
    const record = asRecord(candidate);
    if (record) {
      const total = Number(record.total ?? record.count ?? record.users ?? 0);
      const created = record.created;
      if (total || created !== undefined) {
        return `日报生成完成：${total || 1} 份任务${created === false ? "（沿用已有日报）" : ""}。`;
      }
    }
  }

  if (Array.isArray(candidate)) return `任务完成，返回 ${candidate.length} 条结果。`;
  if (typeof candidate === "string") return candidate;
  const record = asRecord(candidate);
  if (record) {
    const compact = JSON.stringify(record);
    if (compact && compact !== "{}") return `任务完成：${compact.slice(0, 220)}${compact.length > 220 ? "…" : ""}`;
  }
  return mode === "collect" ? "采集任务已完成。" : "日报生成任务已完成。";
}
