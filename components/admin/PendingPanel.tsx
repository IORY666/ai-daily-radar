"use client";

import { useEffect, useState } from "react";
import { Check, ExternalLink, Inbox, RotateCcw, Save, X } from "lucide-react";
import { CONTENT_TYPE_LABELS, CREDIBILITY_LABELS } from "@/lib/types";
import type { AdminNotice } from "./ui";
import { apiRequest, formatShortTime, getErrorMessage, NoticeBanner, safeHref } from "./ui";
import type { AdminPendingContent } from "./types";
import styles from "./Admin.module.css";

interface PendingPanelProps {
  pendingContent: AdminPendingContent[];
  timezone: string;
  onNotify: (notice: AdminNotice) => void;
  onRefresh: () => void;
}

interface PendingDraft {
  title: string;
  oneLine: string;
  whyImportant: string;
  summary: string;
  reviewNote: string;
}

type PendingBusy = "save" | "approve" | "hide" | "restore" | undefined;

function makeDrafts(items: AdminPendingContent[]) {
  return Object.fromEntries(
    items.map((item) => [
      item.id,
      {
        title: item.title,
        oneLine: item.oneLine,
        whyImportant: item.whyImportant,
        summary: item.summary,
        reviewNote: item.reviewNote,
      },
    ]),
  ) as Record<string, PendingDraft>;
}

function cleanedDraft(draft: PendingDraft): PendingDraft {
  return {
    title: draft.title.trim(),
    oneLine: draft.oneLine.trim(),
    whyImportant: draft.whyImportant.trim(),
    summary: draft.summary.trim(),
    reviewNote: draft.reviewNote.trim(),
  };
}

function typeTone(type: string) {
  if (type === "EVENT") return "event";
  if (type === "PROJECT") return "project";
  return "tip";
}

export default function PendingPanel({ pendingContent, timezone, onNotify, onRefresh }: PendingPanelProps) {
  const pageSize = 10;
  const [items, setItems] = useState<AdminPendingContent[]>(pendingContent);
  const [page, setPage] = useState(1);
  const [drafts, setDrafts] = useState<Record<string, PendingDraft>>(() => makeDrafts(pendingContent));
  const [busy, setBusy] = useState<Record<string, PendingBusy>>({});
  const [rowMessages, setRowMessages] = useState<Record<string, AdminNotice | undefined>>({});
  const [panelNotice, setPanelNotice] = useState<AdminNotice | null>(null);

  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const visibleItems = items.slice((page - 1) * pageSize, page * pageSize);

  useEffect(() => {
    setPage((current) => Math.min(current, Math.max(1, Math.ceil(items.length / pageSize))));
  }, [items.length]);

  function setRowMessage(id: string, message: AdminNotice | null) {
    setRowMessages((previous) => ({ ...previous, [id]: message ?? undefined }));
  }

  function publish(notice: AdminNotice, contentId?: string) {
    setPanelNotice(notice);
    if (contentId) setRowMessage(contentId, notice.tone === "error" ? notice : null);
    onNotify(notice);
  }

  function updateDraft(id: string, field: keyof PendingDraft, value: string) {
    setDrafts((previous) => ({
      ...previous,
      [id]: { ...previous[id], [field]: value },
    }));
    setRowMessage(id, null);
  }

  function isDirty(item: AdminPendingContent) {
    const draft = drafts[item.id];
    if (!draft) return false;
    return (
      draft.title !== item.title ||
      draft.oneLine !== item.oneLine ||
      draft.whyImportant !== item.whyImportant ||
      draft.summary !== item.summary ||
      draft.reviewNote !== item.reviewNote
    );
  }

  function validateDraft(draft: PendingDraft) {
    if (!draft.title.trim()) return "标题不能为空。";
    if (!draft.oneLine.trim()) return "一句话摘要不能为空。";
    if (!draft.whyImportant.trim()) return "为什么重要不能为空。";
    if (!draft.summary.trim()) return "详细摘要不能为空。";
    return null;
  }

  async function persistCorrection(item: AdminPendingContent) {
    const draft = drafts[item.id];
    if (!draft) return null;
    const validation = validateDraft(draft);
    if (validation) throw new Error(validation);
    const clean = cleanedDraft(draft);
    await apiRequest("/api/admin/content", {
      method: "PATCH",
      body: JSON.stringify({
        contentId: item.id,
        action: "UPDATE_SUMMARY",
        ...clean,
      }),
    });
    setItems((previous) =>
      previous.map((row) => (row.id === item.id ? { ...row, ...clean } : row)),
    );
    setDrafts((previous) => ({ ...previous, [item.id]: clean }));
    return clean;
  }

  async function handleSave(item: AdminPendingContent) {
    setBusy((previous) => ({ ...previous, [item.id]: "save" }));
    setRowMessage(item.id, { tone: "info", message: "正在保存编辑修正…" });
    try {
      await persistCorrection(item);
      publish({ tone: "success", message: "修正已保存，内容仍保留在待确认队列中。" }, item.id);
      setRowMessage(item.id, { tone: "success", message: "修正已保存，尚未发布。" });
      onRefresh();
    } catch (error) {
      publish({ tone: "error", message: getErrorMessage(error, "保存内容修正失败。") }, item.id);
    } finally {
      setBusy((previous) => ({ ...previous, [item.id]: undefined }));
    }
  }

  async function handleApprove(item: AdminPendingContent) {
    setBusy((previous) => ({ ...previous, [item.id]: "approve" }));
    setRowMessage(item.id, {
      tone: "info",
      message: isDirty(item) ? "先保存修正，再通过并发布…" : "正在通过审核并发布…",
    });
    try {
      if (isDirty(item)) {
        await persistCorrection(item);
      }
      await apiRequest("/api/admin/content", {
        method: "PATCH",
        body: JSON.stringify({ contentId: item.id, action: "APPROVE" }),
      });
      setItems((previous) => previous.filter((row) => row.id !== item.id));
      publish({ tone: "success", message: `《${item.title}》已通过审核并发布。` });
      onRefresh();
    } catch (error) {
      publish({ tone: "error", message: getErrorMessage(error, "通过并发布失败。") }, item.id);
    } finally {
      setBusy((previous) => ({ ...previous, [item.id]: undefined }));
    }
  }

  async function handleVisibility(item: AdminPendingContent) {
    const nextAction = item.hidden ? "RESTORE" : "HIDE";
    setBusy((previous) => ({ ...previous, [item.id]: item.hidden ? "restore" : "hide" }));
    setRowMessage(item.id, null);
    try {
      await apiRequest("/api/admin/content", {
        method: "PATCH",
        body: JSON.stringify({ contentId: item.id, action: nextAction }),
      });
      if (nextAction === "HIDE") {
        setItems((previous) => previous.filter((row) => row.id !== item.id));
        publish({ tone: "success", message: `已隐藏《${item.title}》，不会进入日报与推荐。` });
      } else {
        setItems((previous) =>
          previous.map((row) => (row.id === item.id ? { ...row, hidden: false, status: "PENDING" } : row)),
        );
        setRowMessage(item.id, { tone: "success", message: "内容已恢复可见，继续留在待确认队列。" });
        publish({ tone: "success", message: `已恢复《${item.title}》的可见状态。` });
      }
      onRefresh();
    } catch (error) {
      publish({ tone: "error", message: getErrorMessage(error, "更新内容可见状态失败。") }, item.id);
    } finally {
      setBusy((previous) => ({ ...previous, [item.id]: undefined }));
    }
  }

  return (
    <div className={styles.panelStack}>
      <NoticeBanner notice={panelNotice} onDismiss={() => setPanelNotice(null)} />

      <div className={styles.panelIntro}>
        <div>
          <p className={styles.kicker}>EDITORIAL REVIEW</p>
          <h2>待确认内容</h2>
          <p>这些内容尚未通过事实与编辑校验，不进入日报。可以直接修正标题、摘要与审核备注；通过后才会发布。</p>
        </div>
        <span className={styles.introBadge}>
          <span aria-hidden="true" />
          {items.length} 条待处理
        </span>
      </div>

      {items.length > pageSize ? (
        <nav className={styles.pagination} aria-label="待确认内容分页">
          <span>
            第 {page} / {pageCount} 页 · 当前显示 {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, items.length)} 条
          </span>
          <div className={styles.paginationActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page === 1}
            >
              上一页
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              disabled={page === pageCount}
            >
              下一页
            </button>
          </div>
        </nav>
      ) : null}

      {items.length ? (
        <div className={styles.pendingList}>
          {visibleItems.map((item) => {
            const draft = drafts[item.id] ?? {
              title: item.title,
              oneLine: item.oneLine,
              whyImportant: item.whyImportant,
              summary: item.summary,
              reviewNote: item.reviewNote,
            };
            const activeBusy = busy[item.id];
            const dirty = isDirty(item);
            const sourceHref = safeHref(item.sourceUrl);
            const tone = typeTone(item.type);

            return (
              <article className={styles.pendingCard} key={item.id}>
                <header className={styles.pendingHead}>
                  <div className={styles.pendingTitleBlock}>
                    <div className={styles.pendingBadges}>
                      <span className={`${styles.contentType} ${styles[`type_${tone}`]}`}>
                        {CONTENT_TYPE_LABELS[item.type] ?? item.type}
                      </span>
                      <span className={styles.confidenceBadge}>
                        {CREDIBILITY_LABELS[item.credibility] ?? item.credibility}
                      </span>
                      <span className={styles.statusChip + " " + styles.status_warning}>
                        <span aria-hidden="true" />
                        {item.hidden ? "已隐藏" : item.status === "PENDING" ? "待确认" : item.status}
                      </span>
                      {dirty ? <span className={styles.dirtyBadge}>有未保存修正</span> : null}
                    </div>
                    <h3>{item.title}</h3>
                    <div className={styles.metaRow}>
                      <span>{item.sourceName}</span>
                      <span>{formatShortTime(item.publishedAt, timezone)}</span>
                      <span>更新于 {formatShortTime(item.updatedAt, timezone)}</span>
                      {sourceHref ? (
                        <a href={sourceHref} target="_blank" rel="noreferrer noopener">
                          原文链接 <ExternalLink size={11} aria-hidden="true" />
                        </a>
                      ) : null}
                    </div>
                  </div>
                </header>

                <form
                  className={styles.pendingForm}
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleSave(item);
                  }}
                >
                  <label className={`${styles.field} ${styles.fieldWide}`}>
                    <span>标题</span>
                    <input
                      className={styles.input}
                      type="text"
                      value={draft.title}
                      onChange={(event) => updateDraft(item.id, "title", event.target.value)}
                      disabled={Boolean(activeBusy)}
                    />
                  </label>

                  <label className={`${styles.field} ${styles.fieldWide}`}>
                    <span>一句话摘要</span>
                    <textarea
                      className={styles.textarea}
                      rows={2}
                      value={draft.oneLine}
                      onChange={(event) => updateDraft(item.id, "oneLine", event.target.value)}
                      disabled={Boolean(activeBusy)}
                    />
                  </label>

                  <div className={styles.pendingTwoCol}>
                    <label className={styles.field}>
                      <span>为什么重要</span>
                      <textarea
                        className={styles.textarea}
                        rows={4}
                        value={draft.whyImportant}
                        onChange={(event) => updateDraft(item.id, "whyImportant", event.target.value)}
                        disabled={Boolean(activeBusy)}
                      />
                    </label>
                    <label className={styles.field}>
                      <span>审核备注</span>
                      <textarea
                        className={styles.textarea}
                        rows={4}
                        value={draft.reviewNote}
                        onChange={(event) => updateDraft(item.id, "reviewNote", event.target.value)}
                        placeholder="记录待核实点、来源问题或编辑判断"
                        disabled={Boolean(activeBusy)}
                      />
                    </label>
                  </div>

                  <label className={`${styles.field} ${styles.fieldWide}`}>
                    <span>详细摘要</span>
                    <textarea
                      className={styles.textarea}
                      rows={6}
                      value={draft.summary}
                      onChange={(event) => updateDraft(item.id, "summary", event.target.value)}
                      disabled={Boolean(activeBusy)}
                    />
                  </label>

                  <div className={styles.impactReadonly}>
                    <span>影响分析 · 当前只读</span>
                    <p>{item.impact}</p>
                  </div>

                  {rowMessages[item.id] ? <NoticeBanner notice={rowMessages[item.id] ?? null} /> : null}

                  <div className={styles.pendingActions}>
                    <button
                      type="button"
                      className={item.hidden ? styles.secondaryButton : styles.dangerButton}
                      onClick={() => void handleVisibility(item)}
                      disabled={Boolean(activeBusy)}
                    >
                      {activeBusy === "hide" || activeBusy === "restore" ? (
                        <span className={styles.spinner} aria-hidden="true" />
                      ) : item.hidden ? (
                        <RotateCcw size={14} aria-hidden="true" />
                      ) : (
                        <X size={14} aria-hidden="true" />
                      )}
                      {activeBusy === "hide"
                        ? "隐藏中…"
                        : activeBusy === "restore"
                          ? "恢复中…"
                          : item.hidden
                            ? "恢复可见"
                            : "隐藏"}
                    </button>

                    <div className={styles.pendingPrimaryActions}>
                      <button type="submit" className={styles.secondaryButton} disabled={Boolean(activeBusy)}>
                        {activeBusy === "save" ? (
                          <span className={styles.spinner} aria-hidden="true" />
                        ) : (
                          <Save size={14} aria-hidden="true" />
                        )}
                        {activeBusy === "save" ? "保存中…" : "保存修正"}
                      </button>
                      <button
                        type="button"
                        className={styles.saveButton}
                        onClick={() => void handleApprove(item)}
                        disabled={Boolean(activeBusy)}
                      >
                        {activeBusy === "approve" ? (
                          <span className={styles.spinner} aria-hidden="true" />
                        ) : (
                          <Check size={14} aria-hidden="true" />
                        )}
                        {activeBusy === "approve" ? "发布中…" : "通过并发布"}
                      </button>
                    </div>
                  </div>
                </form>
              </article>
            );
          })}
        </div>
      ) : (
        <div className={styles.emptyState}>
          <Inbox size={22} aria-hidden="true" />
          <div>
            <strong>待确认队列已清空</strong>
            <p>新的低置信度或需要人工核验的内容会出现在这里；已发布内容可以在首页继续检查。</p>
          </div>
        </div>
      )}

      {items.length > pageSize ? (
        <nav className={styles.pagination} aria-label="待确认内容分页">
          <span>处理当前页后可继续翻页，已发布或隐藏的内容会从列表中移除。</span>
          <div className={styles.paginationActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page === 1}
            >
              上一页
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              disabled={page === pageCount}
            >
              下一页
            </button>
          </div>
        </nav>
      ) : null}
    </div>
  );
}
