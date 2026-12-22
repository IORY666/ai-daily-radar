"use client";

import { useEffect, useId, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Filter, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FeedDifficulty, FeedFilters, FeedSort, FeedTime, FeedType } from "./types";
import styles from "./Feed.module.css";

interface FilterBarProps {
  filters: FeedFilters;
  tags: string[];
  sources: string[];
  resultCount: number;
  totalCount: number;
}

const TYPE_OPTIONS: Array<{ value: FeedType; label: string }> = [
  { value: "ALL", label: "全部" },
  { value: "EVENT", label: "大事" },
  { value: "PROJECT", label: "项目" },
  { value: "TIP", label: "技巧" },
];

const DIFFICULTY_OPTIONS: Array<{ value: FeedDifficulty; label: string }> = [
  { value: "ALL", label: "全部难度" },
  { value: "BEGINNER", label: "入门" },
  { value: "INTERMEDIATE", label: "有基础" },
  { value: "ADVANCED", label: "进阶" },
];

const TIME_OPTIONS: Array<{ value: FeedTime; label: string }> = [
  { value: "ALL", label: "不限时间" },
  { value: "24H", label: "近 24 小时" },
  { value: "7D", label: "近 7 天" },
  { value: "30D", label: "近 30 天" },
];

const SORT_OPTIONS: Array<{ value: FeedSort; label: string }> = [
  { value: "SCORE", label: "综合评分" },
  { value: "NEWEST", label: "最新发布" },
];

const TYPE_LABELS: Record<FeedType, string> = { ALL: "全部", EVENT: "大事", PROJECT: "项目", TIP: "技巧" };
const DIFFICULTY_LABELS: Record<FeedDifficulty, string> = {
  ALL: "全部难度",
  BEGINNER: "入门",
  INTERMEDIATE: "有基础",
  ADVANCED: "进阶",
};
const TIME_LABELS: Record<FeedTime, string> = { ALL: "不限时间", "24H": "近 24 小时", "7D": "近 7 天", "30D": "近 30 天" };
const SORT_LABELS: Record<FeedSort, string> = { SCORE: "综合评分", NEWEST: "最新发布" };

function buildFeedHref(next: FeedFilters) {
  const params = new URLSearchParams();
  const q = next.q.trim();
  if (q) params.set("q", q);
  if (next.type !== "ALL") params.set("type", next.type);
  if (next.tag) params.set("tag", next.tag);
  if (next.source) params.set("source", next.source);
  if (next.difficulty !== "ALL") params.set("difficulty", next.difficulty);
  if (next.time !== "ALL") params.set("time", next.time);
  if (next.sort !== "SCORE") params.set("sort", next.sort);
  const search = params.toString();
  return search ? `/feed?${search}` : "/feed";
}

export default function FilterBar({ filters, tags, sources, resultCount, totalCount }: FilterBarProps) {
  const router = useRouter();
  const searchId = useId();
  const [queryText, setQueryText] = useState(filters.q);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setQueryText(filters.q);
  }, [filters.q]);

  function navigate(next: FeedFilters) {
    startTransition(() => {
      router.push(buildFeedHref(next));
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate({ ...filters, q: queryText.trim() });
  }

  function handleSelect(key: "tag" | "source" | "difficulty" | "time" | "sort", value: string) {
    navigate({
      ...filters,
      q: queryText.trim(),
      [key]: value,
    } as FeedFilters);
  }

  const activeFilters: Array<{ key: string; label: string; reset: Partial<FeedFilters> }> = [];
  if (filters.q) activeFilters.push({ key: "q", label: `搜索：${filters.q}`, reset: { q: "" } });
  if (filters.type !== "ALL") {
    activeFilters.push({ key: "type", label: `类型：${TYPE_LABELS[filters.type]}`, reset: { type: "ALL" } });
  }
  if (filters.tag) activeFilters.push({ key: "tag", label: `标签：${filters.tag}`, reset: { tag: "" } });
  if (filters.source) activeFilters.push({ key: "source", label: `来源：${filters.source}`, reset: { source: "" } });
  if (filters.difficulty !== "ALL") {
    activeFilters.push({
      key: "difficulty",
      label: `难度：${DIFFICULTY_LABELS[filters.difficulty]}`,
      reset: { difficulty: "ALL" },
    });
  }
  if (filters.time !== "ALL") {
    activeFilters.push({ key: "time", label: `时间：${TIME_LABELS[filters.time]}`, reset: { time: "ALL" } });
  }
  if (filters.sort !== "SCORE") {
    activeFilters.push({ key: "sort", label: `排序：${SORT_LABELS[filters.sort]}`, reset: { sort: "SCORE" } });
  }

  return (
    <section className={cn(styles.filterPanel, pending && styles.filterPanelPending)} aria-label="动态筛选" aria-busy={pending}>
      <div className={styles.filterTopline}>
        <div className={styles.filterTitle}>
          <span className={styles.filterIcon} aria-hidden="true">
            <SlidersHorizontal size={16} strokeWidth={2} />
          </span>
          <div>
            <p className={styles.filterKicker}>Discovery Filter</p>
            <h2>筛选编辑台</h2>
          </div>
        </div>
        <p className={styles.resultCount} aria-live="polite">
          {resultCount === totalCount ? `共 ${resultCount} 条可见动态` : `匹配 ${resultCount} / ${totalCount} 条`}
        </p>
      </div>

      <form className={styles.filterForm} method="get" action="/feed" role="search" onSubmit={handleSubmit}>
        <input type="hidden" name="type" value={filters.type} />
        <div className={styles.searchRow}>
          <div className={styles.searchField}>
            <Search size={17} aria-hidden="true" />
            <label htmlFor={searchId} className={styles.srOnly}>
              搜索动态标题、摘要或关键词
            </label>
            <input
              id={searchId}
              name="q"
              type="search"
              value={queryText}
              onChange={(event) => setQueryText(event.target.value)}
              placeholder="搜索标题、一句话摘要、影响或关键词…"
              autoComplete="off"
              maxLength={100}
            />
            {queryText ? (
              <button
                type="button"
                className={styles.searchClear}
                aria-label="清空搜索词"
                onClick={() => setQueryText("")}
              >
                <X size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <button type="submit" className={styles.searchSubmit}>
            <Search size={15} aria-hidden="true" />
            搜索
          </button>
        </div>

        <div className={styles.filterBlock}>
          <div className={styles.filterBlockLabel}>
            <Filter size={13} aria-hidden="true" />
            内容类型
          </div>
          <div className={styles.typeChips} role="group" aria-label="按内容类型筛选">
            {TYPE_OPTIONS.map((option) => {
              const active = filters.type === option.value;
              return (
                <Link
                  key={option.value}
                  href={buildFeedHref({ ...filters, q: queryText.trim(), type: option.value })}
                  className={cn(styles.typeChip, active && styles.typeChipActive)}
                  aria-current={active ? "true" : undefined}
                >
                  {option.label}
                </Link>
              );
            })}
          </div>
        </div>

        <div className={styles.selectGrid}>
          <label className={styles.selectField}>
            <span>主题标签</span>
            <select name="tag" value={filters.tag} onChange={(event) => handleSelect("tag", event.target.value)}>
              <option value="">全部标签</option>
              {tags.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.selectField}>
            <span>信源</span>
            <select name="source" value={filters.source} onChange={(event) => handleSelect("source", event.target.value)}>
              <option value="">全部来源</option>
              {sources.map((source) => (
                <option key={source} value={source}>
                  {source}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.selectField}>
            <span>阅读难度</span>
            <select
              name="difficulty"
              value={filters.difficulty}
              onChange={(event) => handleSelect("difficulty", event.target.value)}
            >
              {DIFFICULTY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.selectField}>
            <span>发布时间</span>
            <select name="time" value={filters.time} onChange={(event) => handleSelect("time", event.target.value)}>
              {TIME_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.selectField}>
            <span>排序方式</span>
            <select name="sort" value={filters.sort} onChange={(event) => handleSelect("sort", event.target.value)}>
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={styles.applyButton}>
            应用筛选
          </button>
        </div>
      </form>

      <div className={styles.activeRow}>
        <div className={styles.activeSummary} aria-label="当前生效的筛选条件">
          <span className={styles.activeLabel}>当前条件</span>
          {activeFilters.length > 0 ? (
            activeFilters.map((filter) => (
              <Link
                key={filter.key}
                href={buildFeedHref({ ...filters, ...filter.reset })}
                className={styles.activeChip}
                aria-label={`移除筛选：${filter.label}`}
              >
                <span>{filter.label}</span>
                <X size={12} aria-hidden="true" />
              </Link>
            ))
          ) : (
            <span className={styles.activeEmpty}>全部已发布动态 · 按综合评分排序</span>
          )}
        </div>
        {activeFilters.length > 0 ? (
          <Link href="/feed" className={styles.clearLink}>
            <RotateCcw size={13} aria-hidden="true" />
            清除全部
          </Link>
        ) : null}
      </div>
    </section>
  );
}
