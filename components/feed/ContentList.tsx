"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  CalendarDays,
  Check,
  Clock,
  Code2,
  Compass,
  EyeOff,
  GitFork,
  Info,
  Lightbulb,
  Radio,
  Scale,
  ShieldCheck,
  Star,
  TrendingUp,
  X,
} from "lucide-react";
import { cn, formatCompactNumber, truncate } from "@/lib/utils";
import {
  contentActionSuccessMessage,
  optimisticContentAction,
  postContentAction,
  type ContentAction,
  type ContentActionState,
} from "@/components/content/action-utils";
import type { FeedItemData } from "./types";
import styles from "./Feed.module.css";

interface ContentListProps {
  items: FeedItemData[];
}

interface ToastState {
  id: number;
  tone: "success" | "error";
  message: string;
  undoId?: string;
}

function licenseLabel(value: string) {
  if (!value || value === "NOASSERTION" || value === "UNKNOWN") return "许可证待确认";
  return value;
}

function buildStateMap(items: FeedItemData[]): Record<string, ContentActionState> {
  return Object.fromEntries(items.map((item) => [item.id, { ...item.state }]));
}

export default function ContentList({ items }: ContentListProps) {
  const router = useRouter();
  const [states, setStates] = useState<Record<string, ContentActionState>>(() => buildStateMap(items));
  const [pending, setPending] = useState<Record<string, ContentAction | undefined>>({});
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastSequence = useRef(0);

  useEffect(() => {
    setStates((previous) => {
      const next = { ...previous };
      for (const item of items) next[item.id] = { ...item.state };
      return next;
    });
  }, [items]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(
      () => setToast((current) => (current?.id === toast.id ? null : current)),
      toast.undoId ? 6500 : 4200,
    );
    return () => window.clearTimeout(timer);
  }, [toast]);

  function showToast(tone: ToastState["tone"], message: string, undoId?: string) {
    toastSequence.current += 1;
    setToast({ id: toastSequence.current, tone, message, undoId });
  }

  async function runAction(itemId: string, fallbackState: ContentActionState, action: ContentAction) {
    if (pending[itemId]) return;
    const current = states[itemId] ?? fallbackState;
    const previous = { ...current };
    const optimistic = optimisticContentAction(current, action);

    setPending((map) => ({ ...map, [itemId]: action }));
    setStates((map) => ({ ...map, [itemId]: optimistic }));
    setToast(null);

    try {
      const serverState = await postContentAction(itemId, action);
      setStates((map) => ({
        ...map,
        [itemId]: { ...optimistic, ...serverState },
      }));
      showToast("success", contentActionSuccessMessage(action), action === "NOT_INTERESTED" ? itemId : undefined);
      router.refresh();
    } catch (error) {
      setStates((map) => ({ ...map, [itemId]: previous }));
      showToast("error", error instanceof Error ? error.message : "操作失败，请稍后重试");
    } finally {
      setPending((map) => {
        const next = { ...map };
        delete next[itemId];
        return next;
      });
    }
  }

  const visibleItems = items.filter((item) => !(states[item.id]?.hidden ?? item.state.hidden));

  if (visibleItems.length === 0) {
    return (
      <section className={styles.emptyState} aria-labelledby="feed-empty-heading">
        <span className={styles.emptyIcon} aria-hidden="true">
          <Compass size={26} />
        </span>
        <p className={styles.emptyKicker}>No signal matched</p>
        <h2 id="feed-empty-heading">没有匹配的动态</h2>
        <p>可以放宽搜索词、切换内容类型，或清除全部筛选条件后再看看。已标记为不感兴趣的内容不会出现在列表中。</p>
        <Link href="/feed" className={styles.emptyAction}>
          清除全部筛选
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </section>
    );
  }

  return (
    <>
      <div className={styles.resultHeader}>
        <div>
          <p className={styles.resultKicker}>Curated stream</p>
          <h2>编辑精选流</h2>
        </div>
        <p>按质量信号排序 · 点击标题进入完整解读</p>
      </div>

      <div className={styles.contentList}>
        {visibleItems.map((item, index) => {
          const state = states[item.id] ?? item.state;
          const busy = Boolean(pending[item.id]);
          const isProject = item.contentType === "PROJECT" && item.project;

          return (
            <article
              key={item.id}
              className={styles.card}
              data-type={item.contentType}
              aria-busy={busy}
            >
              <div className={styles.cardRail} aria-hidden="true">
                <span className={styles.cardIndex}>{String(index + 1).padStart(2, "0")}</span>
                <span className={styles.railLine} />
                <span className={styles.scoreBadge}>
                  <span>编辑分</span>
                  <strong>{Math.round(item.finalScore)}</strong>
                </span>
              </div>

              <div className={styles.cardMain}>
                <div className={styles.cardTopline}>
                  <div className={styles.badgeRow}>
                    <span className={styles.typeBadge}>{item.typeLabel}</span>
                    {item.isDemo ? (
                      <span className={styles.demoBadge}>
                        <span className={styles.demoDot} aria-hidden="true" />
                        示例数据
                      </span>
                    ) : null}
                    <span className={styles.credibilityBadge}>
                      <ShieldCheck size={12} aria-hidden="true" />
                      {item.credibilityLabel}
                    </span>
                    {state.read ? (
                      <span className={styles.readBadge}>
                        <Check size={12} aria-hidden="true" />
                        已读
                      </span>
                    ) : null}
                  </div>
                  <time className={styles.cardTime} dateTime={item.publishedAtIso} title={item.publishedLabel}>
                    {item.relativeLabel}
                  </time>
                </div>

                <h3 className={styles.cardTitle}>
                  <Link href={`/content/${item.id}`}>{item.title}</Link>
                </h3>
                {item.originalTitle ? <p className={styles.originalTitle}>原始描述：{item.originalTitle}</p> : null}
                <p className={styles.oneLine}>{item.oneLine}</p>

                <div className={styles.whyBox}>
                  <span className={styles.whyLabel}>
                    <Lightbulb size={14} aria-hidden="true" />
                    {isProject ? "有什么帮助 / 提效" : "为什么重要"}
                  </span>
                  <p>{truncate(item.whyImportant, 132)}</p>
                </div>

                {isProject && item.project ? (
                  <div className={styles.projectBlock}>
                    <div className={styles.projectMetrics}>
                      <div className={styles.projectMetric}>
                        <span>
                          <Star size={13} aria-hidden="true" />
                          Stars
                        </span>
                        <strong>{item.project.stars.toLocaleString("zh-CN")}</strong>
                      </div>
                      <div className={styles.projectMetric}>
                        <span>
                          <TrendingUp size={13} aria-hidden="true" />
                          7 日增长
                        </span>
                        {item.project.growth7d > 0 ? (
                          <strong className={styles.growthPositive}>+{formatCompactNumber(item.project.growth7d)}</strong>
                        ) : (
                          <strong className={styles.growthBaseline}>基线建立中</strong>
                        )}
                      </div>
                      <div className={styles.projectMetric}>
                        <span>
                          <Code2 size={13} aria-hidden="true" />
                          语言
                        </span>
                        <strong>{item.project.language ?? "未标注"}</strong>
                      </div>
                      <div className={styles.projectMetric}>
                        <span>
                          <Scale size={13} aria-hidden="true" />
                          许可证
                        </span>
                        <strong>{licenseLabel(item.project.license)}</strong>
                      </div>
                    </div>
                    {item.project.growth7d === 0 ? (
                      <p className={styles.baselineNote}>
                        <Info size={13} aria-hidden="true" />
                        基线建立中：首日只建立 Stars 快照，暂不计算 7 日增长。
                      </p>
                    ) : (
                      <p className={styles.projectRepo}>
                        <GitFork size={13} aria-hidden="true" />
                        {item.project.repoFullName}
                        <span>·</span>
                        <span>{formatCompactNumber(item.project.forks)} forks</span>
                      </p>
                    )}
                  </div>
                ) : null}

                <div className={styles.tagRow} aria-label="内容标签">
                  {item.tags.map((tag) => (
                    <span key={tag} className={styles.tag}>
                      #{tag}
                    </span>
                  ))}
                </div>

                <div className={styles.cardFooter}>
                  <div className={styles.cardMeta}>
                    <span title={item.sourceName}>
                      <Radio size={13} aria-hidden="true" />
                      {item.sourceName}
                    </span>
                    <span>
                      <Clock size={13} aria-hidden="true" />
                      {item.readingMinutes} 分钟
                    </span>
                    <span>
                      <span className={styles.difficultyMark} aria-hidden="true" />
                      {item.difficultyLabel}
                    </span>
                    <span className={styles.metaDate}>
                      <CalendarDays size={13} aria-hidden="true" />
                      {item.publishedLabel}
                    </span>
                  </div>

                  <div className={styles.cardActions} aria-label="内容操作">
                    <Link href={`/content/${item.id}`} className={styles.readLink}>
                      查看全文
                      <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                    <button
                      type="button"
                      className={cn(styles.actionButton, state.saved && styles.actionButtonActive)}
                      aria-label={state.saved ? "取消收藏" : "收藏"}
                      aria-pressed={state.saved}
                      disabled={busy}
                      onClick={() => void runAction(item.id, state, state.saved ? "UNSAVE" : "SAVE")}
                    >
                      <Bookmark size={14} className={state.saved ? styles.filledIcon : undefined} aria-hidden="true" />
                      <span>{state.saved ? "已收藏" : "收藏"}</span>
                    </button>
                    <button
                      type="button"
                      className={cn(styles.actionButton, state.readLater && styles.actionButtonActive)}
                      aria-label={state.readLater ? "移出稍后读" : "加入稍后读"}
                      aria-pressed={state.readLater}
                      disabled={busy}
                      onClick={() => void runAction(item.id, state, state.readLater ? "REMOVE_LATER" : "READ_LATER")}
                    >
                      <Clock size={14} aria-hidden="true" />
                      <span>{state.readLater ? "已稍后" : "稍后读"}</span>
                    </button>
                    <button
                      type="button"
                      className={cn(styles.actionButton, state.read && styles.actionButtonActive)}
                      aria-label={state.read ? "标为未读" : "标为已读"}
                      aria-pressed={state.read}
                      disabled={busy}
                      onClick={() => void runAction(item.id, state, state.read ? "UNREAD" : "READ")}
                    >
                      <Check size={14} aria-hidden="true" />
                      <span>{state.read ? "已读" : "标为已读"}</span>
                    </button>
                    <button
                      type="button"
                      className={cn(styles.actionButton, styles.actionButtonQuiet)}
                      aria-label="不感兴趣"
                      disabled={busy}
                      onClick={() => void runAction(item.id, state, "NOT_INTERESTED")}
                    >
                      <EyeOff size={14} aria-hidden="true" />
                      <span>不感兴趣</span>
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {toast ? (
        <div
          className={cn(styles.toast, toast.tone === "error" && styles.toastError)}
          role={toast.tone === "error" ? "alert" : "status"}
        >
          {toast.tone === "error" ? (
            <AlertTriangle size={16} aria-hidden="true" />
          ) : (
            <Check size={16} aria-hidden="true" />
          )}
          <span className={styles.toastMessage}>{toast.message}</span>
          {toast.undoId ? (
            <button
              type="button"
              className={styles.toastAction}
              disabled={Boolean(pending[toast.undoId])}
              onClick={() => {
                if (!toast.undoId) return;
                const fallback = states[toast.undoId] ?? {
                  read: false,
                  saved: false,
                  readLater: false,
                  hidden: false,
                };
                void runAction(toast.undoId, fallback, "RESTORE");
              }}
            >
              撤销
            </button>
          ) : null}
          <button
            type="button"
            className={styles.toastClose}
            aria-label="关闭提示"
            onClick={() => setToast(null)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </>
  );
}
