"use client";

import { useState } from "react";
import { Check, ExternalLink, Layers3, RotateCcw, X } from "lucide-react";
import { CREDIBILITY_LABELS } from "@/lib/types";
import type { AdminNotice } from "./ui";
import { apiRequest, formatShortTime, getErrorMessage, NoticeBanner, safeHref } from "./ui";
import type { AdminCluster } from "./types";
import styles from "./Admin.module.css";

interface DuplicatesPanelProps {
  clusters: AdminCluster[];
  timezone: string;
  onNotify: (notice: AdminNotice) => void;
  onRefresh: () => void;
}

type ClusterAction = "CONFIRM" | "IGNORE" | "RESTORE";

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: "待确认",
  CONFIRMED: "已确认合并",
  IGNORED: "已忽略",
  RESTORED: "待确认",
};

function actionStatus(action: ClusterAction) {
  if (action === "CONFIRM") return "CONFIRMED";
  if (action === "IGNORE") return "IGNORED";
  return "ACTIVE";
}

export default function DuplicatesPanel({ clusters, timezone, onNotify, onRefresh }: DuplicatesPanelProps) {
  const [rows, setRows] = useState<AdminCluster[]>(clusters);
  const [busy, setBusy] = useState<Record<string, ClusterAction | undefined>>({});
  const [rowMessages, setRowMessages] = useState<Record<string, AdminNotice | undefined>>({});
  const [panelNotice, setPanelNotice] = useState<AdminNotice | null>(null);

  function publish(notice: AdminNotice, clusterId?: string) {
    setPanelNotice(notice);
    if (clusterId) {
      setRowMessages((previous) => ({
        ...previous,
        [clusterId]: notice.tone === "error" ? notice : undefined,
      }));
    }
    onNotify(notice);
  }

  async function runAction(cluster: AdminCluster, action: ClusterAction) {
    setBusy((previous) => ({ ...previous, [cluster.id]: action }));
    setRowMessages((previous) => ({ ...previous, [cluster.id]: undefined }));
    try {
      await apiRequest("/api/admin/clusters", {
        method: "PATCH",
        body: JSON.stringify({ clusterId: cluster.id, action }),
      });
      const nextStatus = actionStatus(action);
      setRows((previous) =>
        previous.map((row) => (row.id === cluster.id ? { ...row, status: nextStatus } : row)),
      );
      const message =
        action === "CONFIRM"
          ? "已确认该聚类为同一事件，状态已记录。"
          : action === "IGNORE"
            ? "已忽略该重复聚类，原始条目仍会保留。"
            : "已恢复为待确认状态。";
      publish({ tone: "success", message }, cluster.id);
      onRefresh();
    } catch (error) {
      publish({ tone: "error", message: getErrorMessage(error, "更新聚类状态失败。") }, cluster.id);
    } finally {
      setBusy((previous) => ({ ...previous, [cluster.id]: undefined }));
    }
  }

  const pendingCount = rows.filter((row) => !["CONFIRMED", "IGNORED"].includes(row.status)).length;

  return (
    <div className={styles.panelStack}>
      <NoticeBanner notice={panelNotice} onDismiss={() => setPanelNotice(null)} />

      <div className={styles.panelIntro}>
        <div>
          <p className={styles.kicker}>DEDUPE REVIEW</p>
          <h2>重复内容聚类</h2>
          <p>这些聚类已经由多信源或高相似标题聚合。确认或忽略只影响编辑状态，不会删除原始条目与来源链接。</p>
        </div>
        <span className={styles.introBadge}>
          <span aria-hidden="true" />
          {pendingCount} 个待确认 / 共 {rows.length} 个
        </span>
      </div>

      {rows.length ? (
        <div className={styles.clusterList}>
          {rows.map((cluster) => {
            const activeAction = busy[cluster.id];
            const canonicalHref = safeHref(cluster.canonicalUrl);
            const statusLabel = STATUS_LABEL[cluster.status] ?? cluster.status;
            const statusTone =
              cluster.status === "CONFIRMED" ? "success" : cluster.status === "IGNORED" ? "muted" : "warning";

            return (
              <article className={styles.clusterCard} key={cluster.id}>
                <header className={styles.clusterHead}>
                  <div className={styles.clusterTitleBlock}>
                    <span className={styles.sourceIcon} aria-hidden="true">
                      <Layers3 size={18} />
                    </span>
                    <div>
                      <div className={styles.titleRow}>
                        <h3>{cluster.canonicalTitle}</h3>
                        <span className={`${styles.statusChip} ${styles[`status_${statusTone}`]}`}>
                          <span aria-hidden="true" />
                          {statusLabel}
                        </span>
                      </div>
                      <div className={styles.metaRow}>
                        <span className={styles.sourceCountBadge}>{cluster.sourceCount} 个来源</span>
                        <span>{CREDIBILITY_LABELS[cluster.confidence] ?? cluster.confidence}</span>
                        <span>最近出现 {formatShortTime(cluster.lastSeenAt, timezone)}</span>
                      </div>
                    </div>
                  </div>

                  <div className={styles.clusterActions}>
                    {cluster.status !== "ACTIVE" && cluster.status !== "RESTORED" ? (
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={() => void runAction(cluster, "RESTORE")}
                        disabled={Boolean(activeAction)}
                      >
                        {activeAction === "RESTORE" ? (
                          <span className={styles.spinner} aria-hidden="true" />
                        ) : (
                          <RotateCcw size={14} aria-hidden="true" />
                        )}
                        {activeAction === "RESTORE" ? "恢复中…" : "恢复待确认"}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          onClick={() => void runAction(cluster, "IGNORE")}
                          disabled={Boolean(activeAction)}
                        >
                          {activeAction === "IGNORE" ? (
                            <span className={styles.spinner} aria-hidden="true" />
                          ) : (
                            <X size={14} aria-hidden="true" />
                          )}
                          {activeAction === "IGNORE" ? "处理中…" : "忽略重复"}
                        </button>
                        <button
                          type="button"
                          className={styles.saveButton}
                          onClick={() => void runAction(cluster, "CONFIRM")}
                          disabled={Boolean(activeAction)}
                        >
                          {activeAction === "CONFIRM" ? (
                            <span className={styles.spinner} aria-hidden="true" />
                          ) : (
                            <Check size={14} aria-hidden="true" />
                          )}
                          {activeAction === "CONFIRM" ? "处理中…" : "确认合并"}
                        </button>
                      </>
                    )}
                  </div>
                </header>

                {cluster.contentTitle ? (
                  <div className={styles.linkedContent}>
                    <span>已关联内容</span>
                    <strong>{cluster.contentTitle}</strong>
                  </div>
                ) : null}

                {canonicalHref ? (
                  <a className={styles.canonicalLink} href={canonicalHref} target="_blank" rel="noreferrer noopener">
                    <span>{cluster.canonicalUrl}</span>
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                ) : (
                  <span className={styles.canonicalLink}>
                    <span>{cluster.canonicalUrl}</span>
                  </span>
                )}

                <div className={styles.rawItemsWrap}>
                  <p className={styles.rawItemsLabel}>
                    聚合原始条目 <span>{cluster.rawItems.length}</span>
                  </p>
                  <ul className={styles.rawList}>
                    {cluster.rawItems.map((raw) => {
                      const href = safeHref(raw.url);
                      return (
                        <li key={raw.id} className={styles.rawItem}>
                          <div className={styles.rawMeta}>
                            <span className={styles.rawSource}>
                              {raw.sourceName}
                              {raw.isOfficial ? <em>官方</em> : null}
                            </span>
                            <time dateTime={raw.publishedAt}>{formatShortTime(raw.publishedAt, timezone)}</time>
                          </div>
                          {href ? (
                            <a href={href} target="_blank" rel="noreferrer noopener">
                              {raw.title}
                              <ExternalLink size={12} aria-hidden="true" />
                            </a>
                          ) : (
                            <span className={styles.rawTitle}>{raw.title}</span>
                          )}
                          {raw.excerpt ? <p>{raw.excerpt}</p> : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {rowMessages[cluster.id] ? <NoticeBanner notice={rowMessages[cluster.id] ?? null} /> : null}

                <footer className={styles.clusterFoot}>
                  <span>首次出现 {formatShortTime(cluster.firstSeenAt, timezone)}</span>
                  {cluster.status === "CONFIRMED" ? (
                    <span className={styles.confirmedMark}>
                      <Check size={12} aria-hidden="true" /> 已写入聚类确认
                    </span>
                  ) : null}
                </footer>
              </article>
            );
          })}
        </div>
      ) : (
        <div className={styles.emptyState}>
          <Layers3 size={22} aria-hidden="true" />
          <div>
            <strong>当前没有多来源重复聚类</strong>
            <p>当同一事件在 72 小时窗口内被多个信源报道，并达到相似度阈值后，会出现在这里等待确认。</p>
          </div>
        </div>
      )}
    </div>
  );
}
