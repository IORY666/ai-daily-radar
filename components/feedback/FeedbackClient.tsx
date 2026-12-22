"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Bookmark,
  Brain,
  Check,
  Clock,
  EyeOff,
  Newspaper,
  RotateCcw,
  Sparkles,
  Target,
  Wrench,
  X,
} from "lucide-react";
import { CONTENT_TYPE_LABELS } from "@/lib/types";
import {
  type FeedbackHistoryItem,
  type FeedbackInitialData,
  type FeedbackRatio,
  type ShiftFeedbackType,
} from "./types";
import styles from "./FeedbackClient.module.css";

type ToastTone = "success" | "error";

interface ToastState {
  id: number;
  tone: ToastTone;
  message: string;
}

const SHIFTS: Array<{
  type: ShiftFeedbackType;
  label: string;
  description: string;
  icon: typeof BookOpen;
}> = [
  { type: "MORE_BASIC", label: "更基础", description: "补足术语与背景", icon: BookOpen },
  { type: "MORE_DEEP", label: "更深入", description: "增加技术细节与边界", icon: Brain },
  { type: "MORE_PRACTICAL", label: "更实战", description: "优先步骤与可复用模板", icon: Wrench },
  { type: "LESS_NEWS", label: "少新闻", description: "降低快讯权重", icon: Newspaper },
  { type: "BALANCED", label: "恢复均衡", description: "事实、影响、行动并重", icon: RotateCcw },
];

const SHIFT_SUCCESS: Record<ShiftFeedbackType, string> = {
  MORE_BASIC: "已切换为更基础的解读，后续内容会补足术语与背景。",
  MORE_DEEP: "已切换为更深入的解读，后续内容会增加细节与边界条件。",
  MORE_PRACTICAL: "已切换为更实战的解读，后续会优先给步骤、模板与练习。",
  LESS_NEWS: "已降低新闻类快讯的权重，项目与技巧会获得更多空间。",
  BALANCED: "已恢复均衡配比，解读回到事实、影响与行动并重。",
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

async function readOkResponse(response: Response) {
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
  return record ?? {};
}

function formatDateTime(iso: string, timeZone: string) {
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone,
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

function relativeLabel(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "";
  const minutes = Math.max(0, Math.floor(diff / 60_000));
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  return new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric" }).format(new Date(iso));
}

function formatSigned(value: number) {
  if (Math.abs(value) < 0.005) return "0.00";
  return `${value > 0 ? "+" : "−"}${Math.abs(value).toFixed(2)}`;
}

function historyStatuses(item: FeedbackHistoryItem) {
  const labels: string[] = [];
  if (item.read) labels.push("已读");
  if (item.saved) labels.push("已收藏");
  if (item.readLater) labels.push("稍后读");
  if (item.hidden) labels.push("不感兴趣");
  if (!labels.length) labels.push(item.readProgress > 0 ? `读到 ${item.readProgress}%` : "浏览过");
  return labels;
}

export default function FeedbackClient({ initial }: { initial: FeedbackInitialData }) {
  const router = useRouter();
  const [traits, setTraits] = useState({
    explainDepth: initial.user.explainDepth,
    lessNews: initial.user.lessNews,
  });
  const [ratios, setRatios] = useState<FeedbackRatio>(initial.ratios);
  const [pendingShift, setPendingShift] = useState<ShiftFeedbackType | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastSequence = useRef(0);

  useEffect(() => {
    setTraits({ explainDepth: initial.user.explainDepth, lessNews: initial.user.lessNews });
    setRatios(initial.ratios);
  }, [
    initial.user.explainDepth,
    initial.user.lessNews,
    initial.ratios.EVENT,
    initial.ratios.PROJECT,
    initial.ratios.TIP,
  ]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function notify(message: string, tone: ToastTone) {
    toastSequence.current += 1;
    setToast({ id: toastSequence.current, tone, message });
  }

  function isShiftActive(type: ShiftFeedbackType) {
    if (type === "BALANCED") return traits.explainDepth === "BALANCED" && !traits.lessNews;
    if (type === "LESS_NEWS") return traits.lessNews;
    return traits.explainDepth === type.replace("MORE_", "");
  }

  async function applyShift(type: ShiftFeedbackType) {
    if (pendingShift) return;
    setPendingShift(type);
    try {
      const response = await fetch("/api/actions/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      });
      const payload = await readOkResponse(response);
      const successMessage =
        typeof payload.message === "string" && payload.message.trim() ? payload.message : SHIFT_SUCCESS[type];

      if (type === "MORE_BASIC") setTraits((current) => ({ ...current, explainDepth: "BASIC" }));
      if (type === "MORE_DEEP") setTraits((current) => ({ ...current, explainDepth: "DEEP" }));
      if (type === "MORE_PRACTICAL") setTraits((current) => ({ ...current, explainDepth: "PRACTICAL" }));
      if (type === "LESS_NEWS") {
        setTraits((current) => ({ ...current, lessNews: true }));
        setRatios((current) => {
          const event = Math.max(0.15, current.EVENT - 0.08);
          const remaining = 1 - event;
          const otherTotal = Math.max(0.01, current.PROJECT + current.TIP);
          return {
            EVENT: event,
            PROJECT: remaining * (current.PROJECT / otherTotal),
            TIP: remaining * (current.TIP / otherTotal),
          };
        });
      }
      if (type === "BALANCED") {
        setTraits({ explainDepth: "BALANCED", lessNews: false });
        setRatios({ EVENT: 0.4, PROJECT: 0.35, TIP: 0.25 });
      }

      notify(successMessage, "success");
      router.refresh();
    } catch (error) {
      notify(error instanceof Error && error.message ? error.message : "推荐倾向更新失败，请稍后重试。", "error");
    } finally {
      setPendingShift(null);
    }
  }

  const configuredRows = useMemo(
    () => initial.profile.tagRows.filter((row) => row.selected),
    [initial.profile.tagRows],
  );
  const maxAbs = useMemo(
    () => Math.max(0.5, ...initial.profile.tagRows.map((row) => Math.abs(row.value))),
    [initial.profile.tagRows],
  );
  const actualMixTotal = initial.actualMix.EVENT + initial.actualMix.PROJECT + initial.actualMix.TIP;
  const ratioItems = [
    {
      key: "EVENT",
      label: "大事",
      description: "发布、政策与行业变化",
      value: ratios.EVENT,
      swatchClass: styles.swatchEvent,
      barClass: styles.barEvent,
    },
    {
      key: "PROJECT",
      label: "项目",
      description: "值得试用的开源仓库",
      value: ratios.PROJECT,
      swatchClass: styles.swatchProject,
      barClass: styles.barProject,
    },
    {
      key: "TIP",
      label: "技巧",
      description: "能立刻上手的步骤与方法",
      value: ratios.TIP,
      swatchClass: styles.swatchTip,
      barClass: styles.barTip,
    },
  ];

  return (
    <main className={styles.page}>
      <div className={styles.backdrop} aria-hidden="true" />

      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>
            <span className={styles.eyebrowMark} aria-hidden="true" />
            AI PULSE / SIGNAL PROFILE
          </p>
          <h1>这是你的兴趣画像，不是标签</h1>
          <p className={styles.lede}>
            最近 {initial.stats.totalFeedback} 条阅读、收藏、跳过与推荐反馈汇聚成这些信号。它们只用于温和地调整排序、深度与配比，不会把你锁进一个固定的信息茧房。
          </p>
        </div>
        <aside className={styles.heroAside} aria-label="信号样本摘要">
          <span className={styles.heroAsideLabel}>SIGNAL SAMPLE</span>
          <div className={styles.heroAsideNumber}>
            {initial.stats.totalFeedback}
            <small>条</small>
          </div>
          <p>最近反馈样本 · 随时间自然衰减</p>
          <span className={styles.heroAsideFoot}>
            <span aria-hidden="true" />
            只影响后续排序
          </span>
        </aside>
      </header>

      <section className={styles.shiftPanel} aria-labelledby="shift-title">
        <div className={styles.shiftIntro}>
          <span className={styles.shiftIcon} aria-hidden="true">
            <Target size={19} />
          </span>
          <div>
            <p className={styles.kicker}>RECOMMENDATION SHIFT</p>
            <h2 id="shift-title">下一份简报，想怎么调整？</h2>
            <p>每次调整都会作为一条反馈写入服务端，并立即更新你的解读倾向与内容配比。</p>
          </div>
        </div>
        <div className={styles.shiftButtons} role="group" aria-label="推荐倾向调整">
          {SHIFTS.map((shift) => {
            const Icon = shift.icon;
            const active = isShiftActive(shift.type);
            const pending = pendingShift === shift.type;
            return (
              <button
                key={shift.type}
                type="button"
                className={`${styles.shiftButton} ${active ? styles.shiftButtonActive : ""} ${
                  shift.type === "BALANCED" ? styles.shiftButtonReset : ""
                }`}
                aria-pressed={active}
                disabled={pendingShift !== null}
                onClick={() => void applyShift(shift.type)}
              >
                <span className={styles.shiftButtonIcon} aria-hidden="true">
                  {pending ? <span className={styles.spinner} /> : <Icon size={17} />}
                </span>
                <span className={styles.shiftButtonCopy}>
                  <strong>{pending ? "应用中…" : shift.label}</strong>
                  <small>{shift.description}</small>
                </span>
                {active ? (
                  <span className={styles.activeCheck} aria-label="当前生效">
                    <Check size={12} strokeWidth={3} aria-hidden="true" />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </section>

      <section className={styles.statsGrid} aria-label="阅读统计">
        <article className={styles.statCard}>
          <span className={`${styles.statIcon} ${styles.statIconTeal}`} aria-hidden="true">
            <BookOpen size={19} />
          </span>
          <div>
            <span className={styles.statLabel}>已读</span>
            <strong>{initial.stats.read}</strong>
            <small>累计标记读完</small>
          </div>
        </article>
        <article className={styles.statCard}>
          <span className={`${styles.statIcon} ${styles.statIconCoral}`} aria-hidden="true">
            <Bookmark size={19} />
          </span>
          <div>
            <span className={styles.statLabel}>收藏</span>
            <strong>{initial.stats.saved}</strong>
            <small>留待以后回看</small>
          </div>
        </article>
        <article className={styles.statCard}>
          <span className={`${styles.statIcon} ${styles.statIconAmber}`} aria-hidden="true">
            <Clock size={19} />
          </span>
          <div>
            <span className={styles.statLabel}>稍后读</span>
            <strong>{initial.stats.readLater}</strong>
            <small>仍在阅读队列</small>
          </div>
        </article>
        <article className={styles.statCard}>
          <span className={`${styles.statIcon} ${styles.statIconSlate}`} aria-hidden="true">
            <EyeOff size={19} />
          </span>
          <div>
            <span className={styles.statLabel}>不感兴趣</span>
            <strong>{initial.stats.notInterested}</strong>
            <small>已从推荐中隐藏</small>
          </div>
        </article>
      </section>

      <div className={styles.profileGrid}>
        <section className={styles.card} aria-labelledby="profile-title">
          <header className={styles.cardHeader}>
            <span className={`${styles.cardIcon} ${styles.cardIconTeal}`} aria-hidden="true">
              <Sparkles size={20} />
            </span>
            <div>
              <p className={styles.kicker}>INTEREST AFFINITY</p>
              <h2 id="profile-title">兴趣画像</h2>
              <p>近期正向行为与负向反馈按时间衰减后形成的标签亲和度。数值越高，排序越愿意靠近它。</p>
            </div>
          </header>

          <div className={styles.cardBody}>
            <div className={styles.polarityGrid}>
              <div className={`${styles.polarityTile} ${styles.polarityPositive}`}>
                <span>正向信号累计</span>
                <strong>+{initial.profile.positive.toFixed(2)}</strong>
                <small>阅读、读完、收藏与稍后读</small>
              </div>
              <div className={`${styles.polarityTile} ${styles.polarityNegative}`}>
                <span>负向信号累计</span>
                <strong>−{initial.profile.negative.toFixed(2)}</strong>
                <small>不感兴趣与快速跳过</small>
              </div>
            </div>

            <div className={styles.topicBlock}>
              <div className={styles.blockLabelRow}>
                <span className={styles.blockLabel}>你的关注方向</span>
                <span className={styles.blockMeta}>{configuredRows.length} 个方向</span>
              </div>
              {configuredRows.length ? (
                <div className={styles.topicChips}>
                  {configuredRows.map((row) => (
                    <span
                      key={row.name}
                      className={`${styles.topicAffinityChip} ${
                        row.value > 0.005
                          ? styles.affinityPositive
                          : row.value < -0.005
                            ? styles.affinityNegative
                            : styles.affinityNeutral
                      }`}
                    >
                      {row.name}
                      <b>{formatSigned(row.value)}</b>
                    </span>
                  ))}
                </div>
              ) : (
                <p className={styles.emptyInline}>还没有选择关注方向，可以在设置中补充。</p>
              )}
            </div>

            <div className={styles.affinityBlock}>
              <div className={styles.blockLabelRow}>
                <span className={styles.blockLabel}>主题 / 标签亲和度</span>
                <span className={styles.blockMeta}>正向偏珊瑚 · 负向偏青灰</span>
              </div>
              {initial.profile.tagRows.length ? (
                <div className={styles.affinityList}>
                  {initial.profile.tagRows.map((row) => {
                    const positive = row.value > 0.005;
                    const negative = row.value < -0.005;
                    const width = positive || negative ? Math.max(5, Math.min(100, (Math.abs(row.value) / maxAbs) * 100)) : 0;
                    return (
                      <div className={styles.affinityRow} key={row.name}>
                        <div className={styles.affinityName}>
                          <span>{row.name}</span>
                          {row.selected ? <em>已关注</em> : row.isTopic ? <em>方向</em> : null}
                        </div>
                        <div className={styles.affinityRail} aria-hidden="true">
                          <span
                            className={`${styles.affinityFill} ${
                              positive ? styles.affinityFillPositive : negative ? styles.affinityFillNegative : ""
                            }`}
                            style={{ width: `${width}%` }}
                          />
                        </div>
                        <span
                          className={`${styles.affinityValue} ${
                            positive ? styles.valuePositive : negative ? styles.valueNegative : styles.valueNeutral
                          }`}
                        >
                          {formatSigned(row.value)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className={styles.emptyState}>
                  <Sparkles size={19} aria-hidden="true" />
                  <div>
                    <strong>还没有足够的主题信号</strong>
                    <p>阅读、收藏或跳过几篇内容后，这里会逐渐形成可解释的亲和度。</p>
                  </div>
                </div>
              )}
            </div>

            {initial.profile.typeAffinityRows.length ? (
              <div className={styles.typeAffinityStrip}>
                <span>按内容类型的信号</span>
                <div>
                  {initial.profile.typeAffinityRows.map((row) => (
                    <span
                      key={row.type}
                      className={row.value >= 0 ? styles.typeAffinityPositive : styles.typeAffinityNegative}
                    >
                      {row.label} {formatSigned(row.value)}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        <aside className={styles.sideColumn}>
          <section className={`${styles.card} ${styles.ratioCard}`} aria-labelledby="ratio-title">
            <header className={styles.cardHeader}>
              <span className={`${styles.cardIcon} ${styles.cardIconCoral}`} aria-hidden="true">
                <Target size={20} />
              </span>
              <div>
                <p className={styles.kicker}>CONTENT MIX</p>
                <h2 id="ratio-title">三类内容配比</h2>
                <p>当前用于简报编排的目标比例。调整推荐倾向后，配比会随服务端规则更新。</p>
              </div>
            </header>

            <div className={styles.cardBody}>
              <div
                className={styles.ratioStack}
                role="img"
                aria-label={`大事 ${Math.round(ratios.EVENT * 100)}%，项目 ${Math.round(ratios.PROJECT * 100)}%，技巧 ${Math.round(ratios.TIP * 100)}%`}
              >
                {ratioItems.map((item) =>
                  item.value > 0 ? (
                    <span
                      key={item.key}
                      className={`${styles.ratioSegment} ${item.barClass}`}
                      style={{ width: `${Math.max(0, item.value * 100)}%` }}
                    />
                  ) : null,
                )}
              </div>

              <div className={styles.ratioLegend}>
                {ratioItems.map((item) => (
                  <div className={styles.ratioRow} key={item.key}>
                    <span className={`${styles.ratioSwatch} ${item.swatchClass}`} aria-hidden="true" />
                    <div className={styles.ratioCopy}>
                      <strong>{item.label}</strong>
                      <small>{item.description}</small>
                    </div>
                    <b>{Math.round(item.value * 100)}%</b>
                  </div>
                ))}
              </div>

              <div className={styles.actualMix}>
                <span>最近活跃内容中的实际占比</span>
                {actualMixTotal > 0 ? (
                  <p>
                    大事 {Math.round(initial.actualMix.EVENT * 100)}% · 项目 {Math.round(initial.actualMix.PROJECT * 100)}% · 技巧{" "}
                    {Math.round(initial.actualMix.TIP * 100)}%
                  </p>
                ) : (
                  <p>暂无已读、收藏或稍后读内容。</p>
                )}
              </div>

              <div className={styles.signalNote}>
                <Sparkles size={16} aria-hidden="true" />
                <p>
                  <strong>这些只是信号，不是不可更改的标签。</strong>
                  时间衰减会降低旧反馈的权重；你也可以随时在设置里重选方向，或用上方按钮重新校准。
                </p>
              </div>
            </div>
          </section>
        </aside>
      </div>

      <div className={styles.activityGrid}>
        <section className={`${styles.card} ${styles.timelineCard}`} aria-labelledby="history-title">
          <header className={styles.cardHeader}>
            <span className={`${styles.cardIcon} ${styles.cardIconTeal}`} aria-hidden="true">
              <Clock size={20} />
            </span>
            <div>
              <p className={styles.kicker}>READING TRAIL</p>
              <h2 id="history-title">最近阅读轨迹</h2>
              <p>按最近一次状态变化排序，保留你的阅读、收藏与稍后读动作。</p>
            </div>
          </header>

          <div className={styles.cardBody}>
            {initial.recentHistory.length ? (
              <ol className={styles.timeline}>
                {initial.recentHistory.map((item) => {
                  const typeClass =
                    item.type === "EVENT"
                      ? styles.typeEvent
                      : item.type === "PROJECT"
                        ? styles.typeProject
                        : styles.typeTip;
                  return (
                    <li key={item.id} className={styles.timelineItem}>
                      <span className={`${styles.timelineDot} ${typeClass}`} aria-hidden="true" />
                      <article className={styles.historyCard}>
                        <div className={styles.historyTop}>
                          <div className={styles.historyBadges}>
                            <span className={`${styles.typeBadge} ${typeClass}`}>
                              {CONTENT_TYPE_LABELS[item.type] ?? item.type}
                            </span>
                            <span>{item.sourceName}</span>
                          </div>
                          <time dateTime={item.updatedAt} title={formatDateTime(item.updatedAt, initial.user.timezone)} suppressHydrationWarning>
                            {relativeLabel(item.updatedAt)}
                          </time>
                        </div>
                        <h3>{item.title}</h3>
                        <div className={styles.historyMeta}>
                          <div className={styles.historyTags}>
                            {item.tags.slice(0, 4).map((tag) => (
                              <span key={tag}>#{tag}</span>
                            ))}
                          </div>
                          <div className={styles.historyStatuses}>
                            {historyStatuses(item).map((label) => (
                              <span key={label}>{label}</span>
                            ))}
                            <span>{item.readingMinutes} 分钟</span>
                          </div>
                        </div>
                        {item.readProgress > 0 && item.readProgress < 100 ? (
                          <div className={styles.progressRow}>
                            <div className={styles.progressRail} aria-hidden="true">
                              <span style={{ width: `${Math.min(100, item.readProgress)}%` }} />
                            </div>
                            <span>{item.readProgress}%</span>
                          </div>
                        ) : null}
                      </article>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className={styles.emptyState}>
                <BookOpen size={20} aria-hidden="true" />
                <div>
                  <strong>还没有阅读轨迹</strong>
                  <p>打开一篇内容并阅读、收藏或加入稍后读，这里就会出现第一条记录。</p>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className={`${styles.card} ${styles.signalCard}`} aria-labelledby="signals-title">
          <header className={styles.cardHeader}>
            <span className={`${styles.cardIcon} ${styles.cardIconCoral}`} aria-hidden="true">
              <Sparkles size={20} />
            </span>
            <div>
              <p className={styles.kicker}>SIGNAL LOG</p>
              <h2 id="signals-title">最近反馈信号</h2>
              <p>最近写入的原始信号。偏好调整没有绑定具体内容，会显示为“全局推荐偏好”。</p>
            </div>
          </header>

          <div className={styles.cardBody}>
            {initial.recentSignals.length ? (
              <ul className={styles.signalList}>
                {initial.recentSignals.map((signal) => {
                  const positive = signal.value > 0;
                  const negative = signal.value < 0;
                  return (
                    <li key={signal.id} className={styles.signalItem}>
                      <div className={styles.signalHead}>
                        <span
                          className={`${styles.signalType} ${
                            negative ? styles.signalTypeNegative : positive ? styles.signalTypePositive : styles.signalTypeNeutral
                          }`}
                        >
                          {signal.typeLabel}
                        </span>
                        <span className={styles.signalValue}>{formatSigned(signal.value)}</span>
                        <time dateTime={signal.createdAt} title={formatDateTime(signal.createdAt, initial.user.timezone)} suppressHydrationWarning>
                          {relativeLabel(signal.createdAt)}
                        </time>
                      </div>
                      <div className={styles.signalBody}>
                        {signal.contentTypeLabel ? (
                          <span className={styles.signalContentType}>{signal.contentTypeLabel}</span>
                        ) : null}
                        <p>{signal.contentTitle ?? "全局推荐偏好"}</p>
                      </div>
                      {signal.tags.length ? (
                        <div className={styles.signalTags}>
                          {signal.tags.slice(0, 4).map((tag) => (
                            <span key={tag}>#{tag}</span>
                          ))}
                        </div>
                      ) : null}
                      {signal.note ? <p className={styles.signalNoteText}>{signal.note}</p> : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className={styles.emptyState}>
                <Sparkles size={20} aria-hidden="true" />
                <div>
                  <strong>还没有反馈信号</strong>
                  <p>你的第一次阅读、收藏或推荐倾向调整会出现在这里。</p>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      <footer className={styles.footer}>
        <p>想换一种输入方式？可以直接调整关注方向、解读深度与每日阅读预算。</p>
        <div className={styles.footerLinks}>
          <Link href="/settings">调整关注与解读</Link>
          <Link href="/">返回今日雷达</Link>
        </div>
      </footer>

      {toast ? (
        <div className={`${styles.toast} ${toast.tone === "error" ? styles.toastError : styles.toastSuccess}`} role="status" aria-live="polite">
          <span className={styles.toastIcon} aria-hidden="true">
            {toast.tone === "error" ? <X size={15} /> : <Check size={15} />}
          </span>
          <span>{toast.message}</span>
          <button type="button" className={styles.toastClose} onClick={() => setToast(null)} aria-label="关闭提示">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </main>
  );
}


