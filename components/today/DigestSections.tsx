"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bookmark,
  Check,
  Clock,
  Code,
  Copy,
  ExternalLink,
  EyeOff,
  Lightbulb,
  ListChecks,
  Quote,
  Radio,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
} from "lucide-react";
import { cn, formatCompactNumber, safeExternalUrl } from "@/lib/utils";
import type {
  BaseCardView,
  CardActionState,
  DigestSectionsView,
  EventCardView,
  MustReadCardView,
  ProjectCardView,
  TipCardView,
} from "./types";

type ContentAction =
  | "SAVE"
  | "UNSAVE"
  | "READ"
  | "UNREAD"
  | "READ_LATER"
  | "REMOVE_LATER"
  | "NOT_INTERESTED"
  | "RESTORE";

type ActionStateMap = Record<string, CardActionState>;
type PendingMap = Record<string, boolean>;

interface ToastState {
  id: number;
  message: string;
  tone: "success" | "error" | "info";
}

interface CardActionHandlers {
  onToggleSave: () => void;
  onToggleLater: () => void;
  onToggleRead: () => void;
  onNotInterested: () => void;
  pending: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractServerState(payload: unknown): Partial<CardActionState> | null {
  const candidate =
    isRecord(payload) && isRecord(payload.state)
      ? payload.state
      : isRecord(payload) && isRecord(payload.data)
        ? payload.data
        : payload;
  if (!isRecord(candidate)) return null;

  const next: Partial<CardActionState> = {};
  if (typeof candidate.read === "boolean") next.read = candidate.read;
  if (typeof candidate.saved === "boolean") next.saved = candidate.saved;
  if (typeof candidate.readLater === "boolean") next.readLater = candidate.readLater;
  if (typeof candidate.hidden === "boolean") next.hidden = candidate.hidden;

  return Object.keys(next).length > 0 ? next : null;
}

function extractErrorMessage(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  if (typeof payload.error === "string" && payload.error.trim()) return payload.error;
  if (typeof payload.message === "string" && payload.message.trim()) return payload.message;
  if (isRecord(payload.error) && typeof payload.error.message === "string" && payload.error.message.trim()) {
    return payload.error.message;
  }
  return null;
}

function applyOptimistic(state: CardActionState, action: ContentAction): CardActionState {
  switch (action) {
    case "SAVE":
      return { ...state, saved: true, hidden: false };
    case "UNSAVE":
      return { ...state, saved: false };
    case "READ":
      return { ...state, read: true };
    case "UNREAD":
      return { ...state, read: false };
    case "READ_LATER":
      return { ...state, readLater: true, hidden: false };
    case "REMOVE_LATER":
      return { ...state, readLater: false };
    case "NOT_INTERESTED":
      return { ...state, hidden: true, readLater: false };
    case "RESTORE":
      return { ...state, hidden: false };
  }
}

function getActionMessage(action: ContentAction) {
  switch (action) {
    case "SAVE":
      return "已收藏，可在「收藏与稍后读」中查看";
    case "UNSAVE":
      return "已取消收藏";
    case "READ":
      return "已标记为已读";
    case "UNREAD":
      return "已恢复为未读";
    case "READ_LATER":
      return "已加入稍后读";
    case "REMOVE_LATER":
      return "已移出稍后读";
    case "NOT_INTERESTED":
      return "已减少这类内容的推荐";
    case "RESTORE":
      return "已恢复显示这条内容";
  }
}

function buildInitialStates(sections: DigestSectionsView): ActionStateMap {
  const result: ActionStateMap = {};
  const allCards: BaseCardView[] = [
    ...sections.mustRead,
    ...sections.events,
    ...sections.projects,
    ...sections.tips,
  ];
  for (const card of allCards) {
    result[card.id] = { ...card.initial };
  }
  return result;
}

function getTypeTone(contentType: string) {
  switch (contentType) {
    case "EVENT":
      return "border-signal/25 bg-signal-soft text-signal-strong";
    case "PROJECT":
      return "border-teal/25 bg-teal-soft text-teal-strong";
    case "TIP":
      return "border-amber/25 bg-amber-soft text-amber-strong";
    default:
      return "border-line bg-surface-subtle text-ink-soft";
  }
}

function getCredibilityTone(credibility: string) {
  switch (credibility) {
    case "CONFIRMED":
      return "border-teal/25 bg-teal-soft text-teal-strong";
    case "CREDIBLE":
      return "border-line-strong bg-surface-subtle text-ink-soft";
    case "UNCONFIRMED":
    case "OPINION":
      return "border-amber/25 bg-amber-soft text-amber-strong";
    default:
      return "border-line bg-surface-subtle text-muted";
  }
}

function TypeBadge({ contentType, label }: { contentType: string; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-bold tracking-[0.08em]",
        getTypeTone(contentType),
      )}
    >
      {label}
    </span>
  );
}

function DemoBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-signal/30 bg-signal-soft px-2 py-1 text-[10px] font-bold tracking-wide text-signal-strong">
      <span className="h-1.5 w-1.5 rounded-full bg-signal" aria-hidden="true" />
      示例数据
    </span>
  );
}

function CredibilityBadge({ credibility, label }: { credibility: string; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold",
        getCredibilityTone(credibility),
      )}
      title={`可信度：${label}`}
    >
      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  );
}

function TagList({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="内容标签">
      {tags.map((tag, index) => (
        <li
          key={`${tag}-${index}`}
          className="rounded-md border border-line bg-surface-subtle px-2 py-1 text-[10px] font-medium text-ink-soft"
        >
          #{tag}
        </li>
      ))}
    </ul>
  );
}

function SourceMeta({
  sourceName,
  readingMinutes,
  publishedLabel,
}: {
  sourceName: string;
  readingMinutes: number;
  publishedLabel: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="max-w-[260px] truncate" title={sourceName}>
          {sourceName}
        </span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        {readingMinutes} 分钟
      </span>
      <span>{publishedLabel}</span>
    </div>
  );
}

const actionButtonClass =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-line bg-surface-raised px-3 text-xs font-semibold text-ink-soft transition-colors hover:border-line-strong hover:bg-surface-subtle hover:text-ink disabled:cursor-wait disabled:opacity-60 aria-pressed:border-teal/30 aria-pressed:bg-teal-soft aria-pressed:text-teal-strong";

function ActionBar({
  card,
  state,
  pending,
  onToggleSave,
  onToggleRead,
  onToggleLater,
  onNotInterested,
  className,
}: {
  card: BaseCardView;
  state: CardActionState;
  onToggleSave: () => void;
  onToggleRead: () => void;
  onToggleLater: () => void;
  onNotInterested: () => void;
  pending: boolean;
  className?: string;
}) {
  const sourceUrl = safeExternalUrl(card.sourceUrl);

  return (
    <div className={cn("flex flex-wrap items-center gap-2 border-t border-line pt-4", className)}>
      <Link
        href={`/content/${card.id}`}
        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-ink px-3.5 text-xs font-semibold text-canvas transition-colors hover:bg-signal hover:text-night"
      >
        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
        查看详情
      </Link>

      <button
        type="button"
        className={actionButtonClass}
        aria-pressed={state.saved}
        aria-label={state.saved ? "取消收藏" : "收藏"}
        title={state.saved ? "取消收藏" : "收藏"}
        disabled={pending}
        onClick={onToggleSave}
      >
        <Bookmark className={cn("h-3.5 w-3.5", state.saved && "fill-current")} aria-hidden="true" />
        {state.saved ? "已收藏" : "收藏"}
      </button>

      <button
        type="button"
        className={actionButtonClass}
        aria-pressed={state.readLater}
        aria-label={state.readLater ? "移出稍后读" : "加入稍后读"}
        title={state.readLater ? "移出稍后读" : "加入稍后读"}
        disabled={pending}
        onClick={onToggleLater}
      >
        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        {state.readLater ? "已加稍后" : "稍后读"}
      </button>

      <button
        type="button"
        className={actionButtonClass}
        aria-pressed={state.read}
        aria-label={state.read ? "标为未读" : "标为已读"}
        title={state.read ? "标为未读" : "标为已读"}
        disabled={pending}
        onClick={onToggleRead}
      >
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        {state.read ? "已读" : "标为已读"}
      </button>

      {sourceUrl !== "#" ? (
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`在新窗口打开原文：${card.title}`}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold text-ink-soft transition-colors hover:bg-surface-subtle hover:text-ink"
        >
          原文
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      ) : null}

      <button
        type="button"
        aria-label="不感兴趣，减少这类内容"
        title="不感兴趣"
        disabled={pending}
        onClick={onNotInterested}
        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted transition-colors hover:bg-signal-soft hover:text-signal-strong disabled:cursor-wait disabled:opacity-60 sm:ml-auto"
      >
        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
        不感兴趣
      </button>
    </div>
  );
}

function HiddenCard({
  card,
  pending,
  onRestore,
}: {
  card: BaseCardView;
  pending: boolean;
  onRestore: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-[20px] border border-dashed border-line-strong bg-surface-subtle px-4 py-4 md:col-span-2 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-muted">
          <EyeOff className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink-soft">已减少这条内容及相似推荐</p>
          <p className="mt-0.5 truncate text-xs text-muted" title={card.title}>
            {card.title}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRestore}
        disabled={pending}
        className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 self-start rounded-full border border-line bg-surface px-3 text-xs font-semibold text-ink-soft transition-colors hover:border-line-strong hover:text-ink disabled:cursor-wait disabled:opacity-60 sm:self-auto"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        撤销
      </button>
    </div>
  );
}

function SectionHeading({
  id,
  index,
  eyebrow,
  title,
  description,
  count,
}: {
  id: string;
  index: string;
  eyebrow: string;
  title: string;
  description: string;
  count: number;
}) {
  return (
    <header className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-signal/25 bg-signal-soft font-mono text-xs font-bold tabular-nums text-signal-strong shadow-[0_1px_0_rgba(255,255,255,0.4)_inset]">
          {index}
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted">{eyebrow}</p>
          <h2
            id={id}
            className="mt-0.5 font-display text-[1.65rem] font-semibold leading-tight tracking-[-0.025em] text-ink sm:text-3xl"
          >
            {title}
          </h2>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-3 sm:justify-end">
        <p className="hidden max-w-[320px] text-right text-xs leading-5 text-muted md:block">{description}</p>
        <span className="h-px w-8 shrink-0 bg-line-strong sm:w-12" aria-hidden="true" />
        <span className="shrink-0 rounded-full border border-line bg-surface-raised px-2.5 py-1 font-mono text-[10px] font-semibold text-muted">
          {count} 条
        </span>
      </div>
    </header>
  );
}

function MustReadCard({
  card,
  number,
  state,
  handlers,
}: {
  card: MustReadCardView;
  number: number;
  state: CardActionState;
  handlers: CardActionHandlers;
}) {
  const titleId = `must-read-${card.id}-title`;
  const numberLabel = String(number).padStart(2, "0");

  return (
    <article
      aria-labelledby={titleId}
      className="relative overflow-hidden rounded-[24px] border border-line bg-surface shadow-card transition-[border-color,box-shadow] duration-200 hover:border-line-strong"
    >
      <div className="grid md:grid-cols-[92px_minmax(0,1fr)]">
        <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-subtle px-5 py-4 md:flex-col md:items-start md:justify-between md:border-b-0 md:border-r md:px-4 md:py-6">
          <div>
            <span className="block font-display text-[3.1rem] font-semibold leading-none tracking-[-0.06em] text-signal">
              {numberLabel}
            </span>
            <span className="mt-1.5 block text-[10px] font-bold uppercase tracking-[0.2em] text-muted">必看</span>
          </div>
          <span className="rounded-full border border-line-strong bg-surface px-2.5 py-1 font-mono text-[9px] tracking-[0.12em] text-muted">
            NO. {numberLabel}
          </span>
        </div>

        <div className="min-w-0 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <TypeBadge contentType={card.contentType} label={card.typeLabel} />
            {card.isDemo ? <DemoBadge /> : null}
            <CredibilityBadge credibility={card.credibility} label={card.credibilityLabel} />
          </div>

          <h3
            id={titleId}
            className="mt-4 break-words font-display text-[1.45rem] font-semibold leading-[1.38] tracking-[-0.02em] text-ink sm:text-[1.65rem]"
          >
            {card.title}
          </h3>
          <p className="mt-3 break-words text-[15px] leading-7 text-ink-soft">{card.oneLine}</p>

          <div className="mt-4 rounded-r-xl border-l-2 border-signal bg-signal-soft px-4 py-3.5">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-signal-strong">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {card.contentType === "PROJECT" ? "有什么帮助 / 提效" : "为什么重要"}
            </div>
            <p className="mt-1.5 break-words text-sm leading-7 text-ink-soft">{card.whyImportant}</p>
          </div>

          {card.reason ? (
            <p className="mt-3 break-words text-[11px] leading-5 text-muted">
              <span className="font-semibold text-ink-soft">入选理由</span> · {card.reason}
            </p>
          ) : null}

          <div className="mt-4">
            <TagList tags={card.tags} />
          </div>
          <div className="mt-3">
            <SourceMeta
              sourceName={card.sourceName}
              readingMinutes={card.readingMinutes}
              publishedLabel={card.publishedLabel}
            />
          </div>
          <ActionBar card={card} state={state} {...handlers} className="mt-5" />
        </div>
      </div>
    </article>
  );
}

function EventCard({
  card,
  index,
  state,
  handlers,
}: {
  card: EventCardView;
  index: number;
  state: CardActionState;
  handlers: CardActionHandlers;
}) {
  const titleId = `event-${card.id}-title`;

  return (
    <article
      aria-labelledby={titleId}
      className="relative overflow-hidden rounded-[22px] border border-line bg-surface p-5 shadow-card transition-[border-color,box-shadow] duration-200 hover:border-line-strong sm:p-6"
    >
      <span className="absolute inset-y-0 left-0 w-[3px] bg-signal" aria-hidden="true" />
      <div className="flex flex-wrap items-center gap-2">
        <TypeBadge contentType={card.contentType} label={card.typeLabel} />
        {card.isDemo ? <DemoBadge /> : null}
        <CredibilityBadge credibility={card.credibility} label={card.credibilityLabel} />
        <span className="ml-auto font-mono text-[10px] tracking-[0.12em] text-muted">
          E{String(index + 1).padStart(2, "0")}
        </span>
      </div>

      <h3
        id={titleId}
        className="mt-3.5 break-words font-display text-[1.35rem] font-semibold leading-[1.4] tracking-[-0.015em] text-ink sm:text-[1.45rem]"
      >
        {card.title}
      </h3>
      <p className="mt-2.5 break-words text-sm leading-7 text-ink-soft">{card.oneLine}</p>

      <div className="mt-4 rounded-xl border border-line bg-surface-raised px-4 py-3">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-signal-strong">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          为什么重要
        </div>
        <p className="mt-1.5 break-words text-sm leading-7 text-ink-soft">{card.whyImportant}</p>
      </div>

      {card.evidence.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted">
          <span className="font-semibold text-ink-soft">证据链</span>
          {card.evidence.map((item, index) => (
            <span
              key={`${item}-${index}`}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-1"
            >
              <Check className="h-3 w-3 text-teal" aria-hidden="true" />
              {item}
            </span>
          ))}
        </div>
      ) : null}

      {card.caveat ? (
        <div className="mt-3 flex gap-2 rounded-xl border border-amber/25 bg-amber-soft px-3.5 py-3 text-xs leading-5 text-ink-soft">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-strong" aria-hidden="true" />
          <p className="min-w-0 break-words">
            <span className="font-semibold text-amber-strong">注意</span> · {card.caveat}
          </p>
        </div>
      ) : null}

      {card.reason ? (
        <p className="mt-3 break-words text-[11px] leading-5 text-muted">
          <span className="font-semibold text-ink-soft">编辑理由</span> · {card.reason}
        </p>
      ) : null}

      <div className="mt-4">
        <TagList tags={card.tags} />
      </div>
      <div className="mt-3">
        <SourceMeta
          sourceName={card.sourceName}
          readingMinutes={card.readingMinutes}
          publishedLabel={card.publishedLabel}
        />
      </div>
      <ActionBar card={card} state={state} {...handlers} className="mt-5" />
    </article>
  );
}

function ProjectStat({
  icon,
  label,
  value,
  title,
  tone = "neutral",
}: {
  icon: ReactNode;
  label: string;
  value: string;
  title?: string;
  tone?: "neutral" | "teal" | "amber";
}) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface-raised px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-muted">
        <span
          className={cn(
            tone === "teal" && "text-teal-strong",
            tone === "amber" && "text-amber-strong",
            tone === "neutral" && "text-muted",
          )}
        >
          {icon}
        </span>
        {label}
      </div>
      <p className="mt-1 truncate text-sm font-bold tabular-nums text-ink" title={title ?? value}>
        {value}
      </p>
    </div>
  );
}

function ProjectCard({
  card,
  index,
  state,
  handlers,
}: {
  card: ProjectCardView;
  index: number;
  state: CardActionState;
  handlers: CardActionHandlers;
}) {
  const titleId = `project-${card.id}-title`;
  const project = card.project;
  const useCasesDetail = project && project.useCases.trim() && project.useCases.trim() !== card.oneLine.trim() ? project.useCases : null;
  return (
    <article
      aria-labelledby={titleId}
      className="flex h-full min-w-0 flex-col rounded-[22px] border border-line bg-surface p-5 shadow-card transition-[border-color,box-shadow] duration-200 hover:border-line-strong sm:p-6"
    >
      <div className="flex flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <TypeBadge contentType={card.contentType} label={card.typeLabel} />
          {card.isDemo ? <DemoBadge /> : null}
          <CredibilityBadge credibility={card.credibility} label={card.credibilityLabel} />
          <span className="ml-auto font-mono text-[10px] tracking-[0.12em] text-muted">
            P{String(index + 1).padStart(2, "0")}
          </span>
        </div>

        <h3
          id={titleId}
          className="mt-3.5 break-words font-display text-[1.32rem] font-semibold leading-[1.4] tracking-[-0.015em] text-ink"
        >
          {card.title}
        </h3>
        <p className="mt-2.5 break-words text-sm leading-7 text-ink-soft">{card.oneLine}</p>

        {project ? (
          <div className="mt-3 rounded-xl border border-teal/25 bg-teal-soft px-3.5 py-3">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-teal-strong">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              有什么帮助 / 提效
            </div>
            <p className="mt-1.5 break-words text-xs leading-5 text-ink-soft" title={project.benefit}>
              {project.benefit}
            </p>
          </div>
        ) : null}

        {project ? (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted">
              <span
                className="max-w-full truncate font-mono font-semibold text-teal-strong"
                title={project.repoFullName}
              >
                {project.repoFullName}
              </span>
            </div>
            {useCasesDetail ? (
              <p className="mt-2 line-clamp-2 break-words text-xs leading-5 text-muted" title={useCasesDetail}>
                <span className="font-semibold text-ink-soft">适用场景</span> · {useCasesDetail}
              </p>
            ) : null}

            <div className="mt-4 grid grid-cols-2 gap-2">
              <ProjectStat
                icon={<Star className="h-3.5 w-3.5 fill-current" aria-hidden="true" />}
                label="Stars"
                value={formatCompactNumber(project.stars)}
                title={String(project.stars)}
                tone="amber"
              />
              <ProjectStat
                icon={<TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />}
                label="7 日增长"
                value={`+${formatCompactNumber(project.growth7d)}`}
                title={`+${project.growth7d}`}
                tone="teal"
              />
              <ProjectStat
                icon={<Code className="h-3.5 w-3.5" aria-hidden="true" />}
                label="语言"
                value={project.language ?? "未标注"}
              />
              <ProjectStat
                icon={<Scale className="h-3.5 w-3.5" aria-hidden="true" />}
                label="许可证"
                value={project.license || "未识别"}
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-1 text-[10px] font-semibold text-ink-soft">
                <Activity className="h-3 w-3 text-teal" aria-hidden="true" />
                难度 {card.difficultyLabel}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-1 text-[10px] font-semibold text-ink-soft">
                <ListChecks className="h-3 w-3 text-teal" aria-hidden="true" />
                快速开始 {project.quickStartCount} 步
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-1 text-[10px] font-semibold text-ink-soft">
                <ShieldCheck className="h-3 w-3 text-teal" aria-hidden="true" />
                健康度 {project.healthScore}/100
              </span>
            </div>

            <div className="mt-3 rounded-xl border border-amber/25 bg-amber-soft px-3.5 py-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-amber-strong">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                风险提示
              </div>
              <p className="mt-1 line-clamp-3 break-words text-xs leading-5 text-ink-soft" title={project.risk}>
                {project.risk}
              </p>
            </div>

            <p className="mt-3 line-clamp-2 break-words text-xs leading-5 text-muted" title={project.audience}>
              <span className="font-semibold text-ink-soft">适合谁</span> · {project.audience}
            </p>
          </>
        ) : (
          <div className="mt-4 rounded-xl border border-dashed border-line-strong bg-surface-subtle px-3.5 py-3 text-xs leading-5 text-muted">
            项目资料尚未补齐，进入详情查看已收录信息。
          </div>
        )}

        <div className="mt-4">
          <TagList tags={card.tags} />
        </div>
        <div className="mt-3">
          <SourceMeta
            sourceName={card.sourceName}
            readingMinutes={card.readingMinutes}
            publishedLabel={card.publishedLabel}
          />
        </div>
      </div>
      <ActionBar card={card} state={state} {...handlers} className="mt-5" />
    </article>
  );
}

function TipCard({
  card,
  index,
  state,
  handlers,
  onCopyPrompt,
}: {
  card: TipCardView;
  index: number;
  state: CardActionState;
  handlers: CardActionHandlers;
  onCopyPrompt: (prompt: string) => void;
}) {
  const titleId = `tip-${card.id}-title`;
  const teaserSteps = card.tip.steps.slice(0, 2);

  return (
    <article
      aria-labelledby={titleId}
      className="flex h-full min-w-0 flex-col rounded-[22px] border border-line bg-surface p-5 shadow-card transition-[border-color,box-shadow] duration-200 hover:border-line-strong sm:p-6"
    >
      <div className="flex flex-1 flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <TypeBadge contentType={card.contentType} label={card.typeLabel} />
          {card.isDemo ? <DemoBadge /> : null}
          <CredibilityBadge credibility={card.credibility} label={card.credibilityLabel} />
          <span className="ml-auto font-mono text-[10px] tracking-[0.12em] text-muted">
            T{String(index + 1).padStart(2, "0")}
          </span>
        </div>

        <h3
          id={titleId}
          className="mt-3.5 break-words font-display text-[1.32rem] font-semibold leading-[1.4] tracking-[-0.015em] text-ink"
        >
          {card.title}
        </h3>
        <p className="mt-2.5 break-words text-sm leading-7 text-ink-soft">{card.oneLine}</p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-1 text-[10px] font-semibold text-ink-soft">
            <Lightbulb className="h-3 w-3 text-amber-strong" aria-hidden="true" />
            难度 {card.difficultyLabel}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-1 text-[10px] font-semibold text-ink-soft">
            <Clock className="h-3 w-3 text-teal" aria-hidden="true" />
            {card.tip.minutes ? `约 ${card.tip.minutes} 分钟练习` : `${card.readingMinutes} 分钟阅读`}
          </span>
        </div>

        {card.tip.scenario ? (
          <div className="mt-4 flex gap-2.5 rounded-xl bg-teal-soft px-3.5 py-3">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-teal-strong" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-teal-strong">适用场景</p>
              <p className="mt-1 line-clamp-3 break-words text-xs leading-5 text-ink-soft" title={card.tip.scenario}>
                {card.tip.scenario}
              </p>
            </div>
          </div>
        ) : null}

        {teaserSteps.length > 0 ? (
          <div className="mt-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">步骤预览</p>
              <span className="font-mono text-[10px] text-muted">{card.tip.steps.length} 步</span>
            </div>
            <ol className="mt-2 space-y-2">
              {teaserSteps.map((step, stepIndex) => (
                <li key={`${stepIndex}-${step.slice(0, 12)}`} className="flex gap-2.5 text-xs leading-5 text-ink-soft">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line bg-surface-subtle font-mono text-[9px] font-bold text-ink-soft">
                    {stepIndex + 1}
                  </span>
                  <span className="line-clamp-2 min-w-0 break-words" title={step}>
                    {step}
                  </span>
                </li>
              ))}
            </ol>
            {card.tip.steps.length > teaserSteps.length ? (
              <p className="mt-2 pl-7 text-[11px] text-muted">
                还有 {card.tip.steps.length - teaserSteps.length} 步，进入详情继续
              </p>
            ) : null}
          </div>
        ) : null}

        {card.tip.promptExample ? (
          <div className="mt-4 rounded-xl border border-white/10 bg-night p-3.5 text-[#f6f0e5]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#8ad2c7]">
                <Quote className="h-3.5 w-3.5" aria-hidden="true" />
                Prompt 片段
              </span>
              <button
                type="button"
                onClick={() => onCopyPrompt(card.tip.promptExample ?? "")}
                className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.06] px-2 py-1 text-[10px] font-semibold text-white/75 transition-colors hover:bg-white/[0.12] hover:text-white"
                aria-label={`复制完整 Prompt：${card.title}`}
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
                复制
              </button>
            </div>
            <p className="mt-2 line-clamp-4 whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-white/75">
              {card.tip.promptExample}
            </p>
          </div>
        ) : null}

        {card.tip.expectedOutcome ? (
          <p className="mt-3 line-clamp-2 break-words text-xs leading-5 text-muted" title={card.tip.expectedOutcome}>
            <span className="font-semibold text-ink-soft">预期结果</span> · {card.tip.expectedOutcome}
          </p>
        ) : null}

        <div className="mt-4">
          <TagList tags={card.tags} />
        </div>
        <div className="mt-3">
          <SourceMeta
            sourceName={card.sourceName}
            readingMinutes={card.readingMinutes}
            publishedLabel={card.publishedLabel}
          />
        </div>
      </div>
      <ActionBar card={card} state={state} {...handlers} className="mt-5" />
    </article>
  );
}

function Toast({ toast }: { toast: ToastState | null }) {
  return (
    <div
      className="pointer-events-none fixed inset-x-4 bottom-5 z-[70] flex justify-center sm:inset-x-auto sm:right-6 sm:justify-end"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {toast ? (
        <div
          key={toast.id}
          className={cn(
            "toast-enter pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold shadow-float backdrop-blur-md",
            toast.tone === "error"
              ? "border-signal/35 bg-surface text-signal-strong"
              : "border-line-strong bg-surface text-ink",
          )}
        >
          <span
            className={cn(
              "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-night",
              toast.tone === "error" ? "bg-signal" : "bg-teal",
            )}
            aria-hidden="true"
          >
            {toast.tone === "error" ? (
              <AlertTriangle className="h-3.5 w-3.5" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
          </span>
          <span className="leading-5">{toast.message}</span>
        </div>
      ) : null}
    </div>
  );
}

export function TodayDigestSections({ sections }: { sections: DigestSectionsView }) {
  const [states, setStates] = useState<ActionStateMap>(() => buildInitialStates(sections));
  const [pending, setPending] = useState<PendingMap>({});
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Set<string>>(new Set());

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  function showToast(message: string, tone: ToastState["tone"] = "success") {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, tone });
    toastTimer.current = setTimeout(() => setToast(null), 3400);
  }

  async function runAction(contentId: string, action: ContentAction) {
    if (inFlight.current.has(contentId)) return;
    const previous = states[contentId];
    if (!previous) return;

    inFlight.current.add(contentId);
    setStates((current) => ({ ...current, [contentId]: applyOptimistic(previous, action) }));
    setPending((current) => ({ ...current, [contentId]: true }));

    try {
      const response = await fetch("/api/actions/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentId, action }),
      });

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      const rejected = isRecord(payload) && payload.ok === false;
      if (!response.ok || rejected) {
        throw new Error(extractErrorMessage(payload) ?? "操作未完成，请稍后重试");
      }

      const serverState = extractServerState(payload);
      if (serverState) {
        setStates((current) => ({
          ...current,
          [contentId]: { ...(current[contentId] ?? previous), ...serverState },
        }));
      }
      showToast(getActionMessage(action), "success");
    } catch (error) {
      setStates((current) => ({ ...current, [contentId]: previous }));
      const networkFailure = error instanceof Error && /fetch|network/i.test(error.message);
      showToast(networkFailure || !(error instanceof Error) ? "网络开小差了，操作未完成，请稍后重试" : error.message, "error");
    } finally {
      inFlight.current.delete(contentId);
      setPending((current) => {
        const next = { ...current };
        delete next[contentId];
        return next;
      });
    }
  }

  async function copyPrompt(prompt: string) {
    if (!prompt) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(prompt);
      showToast("Prompt 已复制到剪贴板", "success");
    } catch {
      showToast("复制失败，请手动选择文本", "error");
    }
  }

  function getHandlers(card: BaseCardView): CardActionHandlers {
    const state = states[card.id] ?? card.initial;
    return {
      pending: Boolean(pending[card.id]),
      onToggleSave: () => void runAction(card.id, state.saved ? "UNSAVE" : "SAVE"),
      onToggleLater: () => void runAction(card.id, state.readLater ? "REMOVE_LATER" : "READ_LATER"),
      onToggleRead: () => void runAction(card.id, state.read ? "UNREAD" : "READ"),
      onNotInterested: () => void runAction(card.id, "NOT_INTERESTED"),
    };
  }

  const hasAnyItems =
    sections.mustRead.length + sections.events.length + sections.projects.length + sections.tips.length > 0;

  return (
    <div className="space-y-11">
      {sections.mustRead.length > 0 ? (
        <section aria-labelledby="must-read-heading">
          <SectionHeading
            id="must-read-heading"
            index="01"
            eyebrow="Must Read"
            title="今日必看"
            description="先读这几件：信息增量、实用价值与可信度都足够高。"
            count={sections.mustRead.length}
          />
          <div className="space-y-4">
            {sections.mustRead.map((card, index) => {
              const state = states[card.id] ?? card.initial;
              return state.hidden ? (
                <HiddenCard
                  key={card.id}
                  card={card}
                  pending={Boolean(pending[card.id])}
                  onRestore={() => void runAction(card.id, "RESTORE")}
                />
              ) : (
                <MustReadCard
                  key={card.id}
                  card={card}
                  number={index + 1}
                  state={state}
                  handlers={getHandlers(card)}
                />
              );
            })}
          </div>
        </section>
      ) : null}

      {sections.events.length > 0 ? (
        <section aria-labelledby="events-heading">
          <SectionHeading
            id="events-heading"
            index="02"
            eyebrow="Signals"
            title="今日大事"
            description="值得放进决策背景板的行业变化与关键信号。"
            count={sections.events.length}
          />
          <div className="space-y-4">
            {sections.events.map((card, index) => {
              const state = states[card.id] ?? card.initial;
              return state.hidden ? (
                <HiddenCard
                  key={card.id}
                  card={card}
                  pending={Boolean(pending[card.id])}
                  onRestore={() => void runAction(card.id, "RESTORE")}
                />
              ) : (
                <EventCard
                  key={card.id}
                  card={card}
                  index={index}
                  state={state}
                  handlers={getHandlers(card)}
                />
              );
            })}
          </div>
        </section>
      ) : null}

      {sections.projects.length > 0 ? (
        <section aria-labelledby="projects-heading">
          <SectionHeading
            id="projects-heading"
            index="03"
            eyebrow="Lab"
            title="值得试用"
            description="用更小的验证成本，判断一个项目是否值得进一步投入。"
            count={sections.projects.length}
          />
          <div className="grid gap-4 md:grid-cols-2">
            {sections.projects.map((card, index) => {
              const state = states[card.id] ?? card.initial;
              return state.hidden ? (
                <HiddenCard
                  key={card.id}
                  card={card}
                  pending={Boolean(pending[card.id])}
                  onRestore={() => void runAction(card.id, "RESTORE")}
                />
              ) : (
                <ProjectCard
                  key={card.id}
                  card={card}
                  index={index}
                  state={state}
                  handlers={getHandlers(card)}
                />
              );
            })}
          </div>
        </section>
      ) : null}

      {sections.tips.length > 0 ? (
        <section aria-labelledby="tips-heading">
          <SectionHeading
            id="tips-heading"
            index="04"
            eyebrow="Playbook"
            title="今日技巧"
            description="今天就能用上的方法、模板与小练习。"
            count={sections.tips.length}
          />
          <div className="grid gap-4 md:grid-cols-2">
            {sections.tips.map((card, index) => {
              const state = states[card.id] ?? card.initial;
              return state.hidden ? (
                <HiddenCard
                  key={card.id}
                  card={card}
                  pending={Boolean(pending[card.id])}
                  onRestore={() => void runAction(card.id, "RESTORE")}
                />
              ) : (
                <TipCard
                  key={card.id}
                  card={card}
                  index={index}
                  state={state}
                  handlers={getHandlers(card)}
                  onCopyPrompt={(prompt) => void copyPrompt(prompt)}
                />
              );
            })}
          </div>
        </section>
      ) : null}

      {!hasAnyItems ? (
        <section className="rounded-[24px] border border-dashed border-line-strong bg-surface px-6 py-10 text-center shadow-card">
          <p className="font-display text-2xl font-semibold text-ink">本期条目正在编辑中</p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-muted">
            简报已经生成，但四个内容分区暂时没有可展示的条目。可稍后刷新，或前往管理后台查看采集与生成状态。
          </p>
          <Link
            href="/admin"
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-canvas transition-colors hover:bg-signal hover:text-night"
          >
            前往管理后台
          </Link>
        </section>
      ) : null}

      <Toast toast={toast} />
    </div>
  );
}





