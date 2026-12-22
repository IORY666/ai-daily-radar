"use client";

import { useState } from "react";
import { AlertTriangle, Check, Database, RefreshCw, Save } from "lucide-react";
import type { AdminNotice } from "./ui";
import { apiRequest, formatDateTime, getErrorMessage, NoticeBanner } from "./ui";
import type { AdminSource } from "./types";
import styles from "./Admin.module.css";

interface SourcesPanelProps {
  sources: AdminSource[];
  timezone: string;
  onNotify: (notice: AdminNotice) => void;
  onRefresh: () => void;
}

interface SourceDraft {
  endpoint: string;
  trustWeight: string;
  notes: string;
}

const RUN_STATUS: Record<string, string> = {
  SUCCESS: "成功",
  FAILED: "失败",
  RUNNING: "运行中",
  PARTIAL: "部分成功",
  SKIPPED: "已跳过",
};

function statusTone(source: AdminSource) {
  if (!source.enabled) return "muted";
  const status = source.latestRun?.status;
  if (!status) return "muted";
  if (status === "SUCCESS") return "success";
  if (status === "FAILED") return "danger";
  if (status === "RUNNING") return "info";
  return "warning";
}

function makeDrafts(sources: AdminSource[]) {
  return Object.fromEntries(
    sources.map((source) => [
      source.id,
      {
        endpoint: source.endpoint,
        trustWeight: source.trustWeight.toFixed(2),
        notes: source.notes,
      },
    ]),
  ) as Record<string, SourceDraft>;
}

export default function SourcesPanel({ sources, timezone, onNotify, onRefresh }: SourcesPanelProps) {
  const [rows, setRows] = useState<AdminSource[]>(sources);
  const [drafts, setDrafts] = useState<Record<string, SourceDraft>>(() => makeDrafts(sources));
  const [busy, setBusy] = useState<Record<string, string | undefined>>({});
  const [rowMessages, setRowMessages] = useState<Record<string, AdminNotice | undefined>>({});
  const [panelNotice, setPanelNotice] = useState<AdminNotice | null>(null);

  function setRowMessage(sourceId: string, notice: AdminNotice | null) {
    setRowMessages((previous) => ({ ...previous, [sourceId]: notice ?? undefined }));
  }

  function publish(notice: AdminNotice, sourceId?: string) {
    setPanelNotice(notice);
    if (sourceId) setRowMessage(sourceId, notice);
    onNotify(notice);
  }

  function updateDraft(sourceId: string, field: keyof SourceDraft, value: string) {
    setDrafts((previous) => ({
      ...previous,
      [sourceId]: { ...previous[sourceId], [field]: value },
    }));
    setRowMessage(sourceId, null);
  }

  function isDirty(source: AdminSource) {
    const draft = drafts[source.id];
    if (!draft) return false;
    return (
      draft.endpoint.trim() !== source.endpoint ||
      draft.notes.trim() !== source.notes ||
      Number(draft.trustWeight) !== source.trustWeight
    );
  }

  async function toggleSource(source: AdminSource) {
    const nextEnabled = !source.enabled;
    setBusy((previous) => ({ ...previous, [source.id]: "toggle" }));
    setRows((previous) =>
      previous.map((row) => (row.id === source.id ? { ...row, enabled: nextEnabled } : row)),
    );
    setRowMessage(source.id, null);
    try {
      await apiRequest("/api/admin/sources", {
        method: "PATCH",
        body: JSON.stringify({ sourceId: source.id, enabled: nextEnabled }),
      });
      publish(
        {
          tone: "success",
          message: `${source.name} 已${nextEnabled ? "启用" : "停用"}，后续采集会遵循新状态。`,
        },
        source.id,
      );
      onRefresh();
    } catch (error) {
      setRows((previous) =>
        previous.map((row) => (row.id === source.id ? { ...row, enabled: source.enabled } : row)),
      );
      publish({ tone: "error", message: getErrorMessage(error, "更新信源状态失败。") }, source.id);
    } finally {
      setBusy((previous) => ({ ...previous, [source.id]: undefined }));
    }
  }

  async function saveSource(source: AdminSource) {
    const draft = drafts[source.id];
    if (!draft) return;
    const endpoint = draft.endpoint.trim();
    const notes = draft.notes.trim();
    const trustWeight = Number(draft.trustWeight);
    if (!endpoint) {
      publish({ tone: "error", message: "采集端点不能为空。" }, source.id);
      return;
    }
    if (!Number.isFinite(trustWeight) || trustWeight < 0 || trustWeight > 1) {
      publish({ tone: "error", message: "信任权重需位于 0 到 1 之间，例如 0.85。" }, source.id);
      return;
    }

    setBusy((previous) => ({ ...previous, [source.id]: "save" }));
    setRowMessage(source.id, null);
    try {
      await apiRequest("/api/admin/sources", {
        method: "PATCH",
        body: JSON.stringify({
          sourceId: source.id,
          endpoint,
          trustWeight,
          notes,
        }),
      });
      setRows((previous) =>
        previous.map((row) =>
          row.id === source.id ? { ...row, endpoint, trustWeight, notes } : row,
        ),
      );
      setDrafts((previous) => ({
        ...previous,
        [source.id]: { endpoint, trustWeight: trustWeight.toFixed(2), notes },
      }));
      publish({ tone: "success", message: `${source.name} 的端点、权重与备注已保存。` }, source.id);
      onRefresh();
    } catch (error) {
      publish({ tone: "error", message: getErrorMessage(error, "保存信源配置失败。") }, source.id);
    } finally {
      setBusy((previous) => ({ ...previous, [source.id]: undefined }));
    }
  }

  const enabledCount = rows.filter((row) => row.enabled).length;

  return (
    <div className={styles.panelStack}>
      <NoticeBanner notice={panelNotice} onDismiss={() => setPanelNotice(null)} />

      <div className={styles.panelIntro}>
        <div>
          <p className={styles.kicker}>SOURCE REGISTRY</p>
          <h2>采集源</h2>
          <p>启用、停用或校准采集端点。最近一次 SourceRun 的拉取量、错误与完成时间会直接显示在卡片上。</p>
        </div>
        <span className={styles.introBadge}>
          <span aria-hidden="true" />
          {enabledCount} / {rows.length} 个启用
        </span>
      </div>

      <div className={styles.sourceList}>
        {rows.map((source) => {
          const draft = drafts[source.id] ?? {
            endpoint: source.endpoint,
            trustWeight: source.trustWeight.toFixed(2),
            notes: source.notes,
          };
          const activeBusy = busy[source.id];
          const message = rowMessages[source.id];
          const tone = statusTone(source);
          const statusText = !source.enabled
            ? "已停用"
            : source.latestRun
              ? RUN_STATUS[source.latestRun.status] ?? source.latestRun.status
              : "尚未运行";
          const run = source.latestRun;

          return (
            <article className={styles.sourceCard} key={source.id}>
              <header className={styles.sourceHead}>
                <div className={styles.sourceTitleWrap}>
                  <span className={styles.sourceIcon} aria-hidden="true">
                    <Database size={18} />
                  </span>
                  <div>
                    <div className={styles.titleRow}>
                      <h3>{source.name}</h3>
                      <span className={`${styles.statusChip} ${styles[`status_${tone}`]}`}>
                        <span aria-hidden="true" />
                        {statusText}
                      </span>
                    </div>
                    <div className={styles.metaRow}>
                      <span>{source.type}</span>
                      <span>{source.category}</span>
                      {source.isOfficial ? <em>官方</em> : null}
                      {source.isDemo ? <em className={styles.demoMeta}>Demo</em> : null}
                      <span>每 {source.fetchIntervalMinutes} 分钟</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={source.enabled}
                  className={`${styles.switch} ${source.enabled ? styles.switchOn : ""}`}
                  onClick={() => void toggleSource(source)}
                  disabled={Boolean(activeBusy)}
                >
                  <span className={styles.switchTrack} aria-hidden="true">
                    <span className={styles.switchThumb} />
                  </span>
                  <span>{activeBusy === "toggle" ? "保存中…" : source.enabled ? "采集中" : "已停用"}</span>
                </button>
              </header>

              <form
                className={styles.editorForm}
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveSource(source);
                }}
              >
                <label className={`${styles.field} ${styles.fieldWide}`}>
                  <span>Endpoint / Search Query</span>
                  <input
                    className={styles.input}
                    type="text"
                    value={draft.endpoint}
                    onChange={(event) => updateDraft(source.id, "endpoint", event.target.value)}
                    spellCheck={false}
                    disabled={Boolean(activeBusy)}
                  />
                </label>

                <label className={styles.field}>
                  <span>信任权重 · 0–1</span>
                  <div className={styles.weightInput}>
                    <input
                      className={styles.input}
                      type="number"
                      min={0}
                      max={1}
                      step={0.01}
                      value={draft.trustWeight}
                      onChange={(event) => updateDraft(source.id, "trustWeight", event.target.value)}
                      disabled={Boolean(activeBusy)}
                    />
                    <small>{Math.round(Number(draft.trustWeight) * 100)}%</small>
                  </div>
                </label>

                <label className={styles.field}>
                  <span>编辑备注</span>
                  <input
                    className={styles.input}
                    type="text"
                    value={draft.notes}
                    onChange={(event) => updateDraft(source.id, "notes", event.target.value)}
                    placeholder="来源口径、限制或维护提示"
                    disabled={Boolean(activeBusy)}
                  />
                </label>

                <div className={styles.runStrip}>
                  <div>
                    <span>最近运行</span>
                    <strong>{formatDateTime(run?.finishedAt ?? run?.startedAt ?? source.lastFetchedAt, timezone)}</strong>
                  </div>
                  <div>
                    <span>拉取 / 新增</span>
                    <strong>
                      {run ? `${run.fetched} / ${run.created}` : "—"}
                    </strong>
                  </div>
                  <div>
                    <span>聚类 / 跳过</span>
                    <strong>{run ? `${run.clustered} / ${run.skipped}` : "—"}</strong>
                  </div>
                  <div>
                    <span>累计原始项</span>
                    <strong>{source.rawItemCount}</strong>
                  </div>
                  <div>
                    <span>运行次数</span>
                    <strong>{source.runCount}</strong>
                  </div>
                </div>

                {run?.error ? (
                  <p className={styles.runError} role="note">
                    <AlertTriangle size={14} aria-hidden="true" />
                    {run.error}
                  </p>
                ) : null}

                {message ? <NoticeBanner notice={message} /> : null}

                <div className={styles.formActions}>
                  <span className={styles.dirtyHint}>
                    {isDirty(source) ? "配置已修改，尚未保存" : "与服务器配置一致"}
                  </span>
                  <button type="submit" className={styles.saveButton} disabled={Boolean(activeBusy)}>
                    {activeBusy === "save" ? (
                      <RefreshCw size={14} className={styles.spinning} aria-hidden="true" />
                    ) : (
                      <Save size={14} aria-hidden="true" />
                    )}
                    {activeBusy === "save" ? "保存中…" : "保存信源"}
                  </button>
                </div>
              </form>

              {draft.trustWeight === source.trustWeight.toFixed(2) && !isDirty(source) && source.enabled ? (
                <span className={styles.savedMark} aria-hidden="true">
                  <Check size={11} strokeWidth={3} /> 已同步
                </span>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}


