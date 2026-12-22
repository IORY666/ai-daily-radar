"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/lib/use-hydrated";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Compass,
  History,
  Inbox,
  Info,
  Layers3,
  Lightbulb,
  Radio,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  TrendingUp,
  X,
} from "lucide-react";
import {
  contentActionSuccessMessage,
  optimisticContentAction,
  postBulkContentAction,
  postContentAction,
  type BulkContentAction,
  type ContentAction,
} from "@/components/content/action-utils";
import { cn, formatCompactNumber, truncate } from "@/lib/utils";
import type {
  LibraryInitialData,
  LibraryItemData,
  LibrarySort,
  LibraryTab,
  LibraryTypeFilter,
} from "./types";
import styles from "./Library.module.css";

interface LibraryClientProps {
  initial: LibraryInitialData;
}

interface ToastState {
  id: number;
  tone: "success" | "error";
  message: string;
}

type MetaTone = "neutral" | "saved" | "later" | "read";

const TAB_OPTIONS: Array<{
  id: LibraryTab;
  label: string;
  kicker: string;
  description: string;
}> = [
  {
    id: "saved",
    label: "收藏",
    kicker: "Bookmarks",
    description: "你明确决定留下的内容",
  },
  {
    id: "readLater",
    label: "稍后读",
    kicker: "Read later",
    description: "等一段完整时间再打开",
  },
  {
    id: "history",
    label: "阅读档案",
    kicker: "Reading log",
    description: "已读与仍在进行中的条目",
  },
];

const TYPE_FILTERS: Array<{ value: LibraryTypeFilter; label: string }> = [
  { value: "ALL", label: "全部类型" },
  { value: "EVENT", label: "大事" },
  { value: "PROJECT", label: "项目" },
  { value: "TIP", label: "技巧" },
];

const SORT_OPTIONS: Array<{ value: LibrarySort; label: string }> = [
  { value: "UPDATED", label: "最近更新" },
  { value: "READING_TIME", label: "阅读时长" },
  { value: "SCORE", label: "编辑评分" },
];

const TAB_URL_VALUE: Record<LibraryTab, string | null> = {
  saved: null,
  readLater: "later",
  history: "history",
};

function itemBelongsToTab(item: LibraryItemData, tab: LibraryTab) {
  if (tab === "saved") return item.state.saved;
  if (tab === "readLater") return item.state.readLater;
  return item.state.read || item.readProgress > 0;
}


function applyOptimisticAction(item: LibraryItemData, action: ContentAction): LibraryItemData {
  const state = optimisticContentAction(item.state, action);
  let readProgress = item.readProgress;
  if (action === "READ" || action === "FINISH") readProgress = 100;
  if (action === "UNREAD") readProgress = Math.min(item.readProgress, 40);
  return { ...item, state, readProgress };
}

function licenseLabel(value: string) {
  if (!value || value === "NOASSERTION" || value === "UNKNOWN") return "许可证待确认";
  return value;
}

function normalizeSearch(text: string) {
  return text.toLocaleLowerCase("zh-CN").replace(/\s+/g, " ").trim();
}

export default function LibraryClient({ initial }: LibraryClientProps) {
  const router = useRouter();
  const hydrated = useHydrated();
  const searchId = useId();
  const toastSequence = useRef(0);
  const tabRefs = useRef<Record<LibraryTab, HTMLButtonElement | null>>({
    saved: null,
    readLater: null,
    history: null,
  });

  const [items, setItems] = useState<LibraryItemData[]>(initial.items);
  const [activeTab, setActiveTab] = useState<LibraryTab>(initial.initialTab);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<LibraryTypeFilter>("ALL");
  const [sort, setSort] = useState<LibrarySort>("UPDATED");
  const [pending, setPending] = useState<Record<string, ContentAction | undefined>>({});
  const [bulkPending, setBulkPending] = useState<BulkContentAction | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    setItems(initial.items);
  }, [initial.items]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(
      () => setToast((current) => (current?.id === toast.id ? null : current)),
      4400,
    );
    return () => window.clearTimeout(timer);
  }, [toast]);

  function showToast(tone: ToastState["tone"], message: string) {
    toastSequence.current += 1;
    setToast({ id: toastSequence.current, tone, message });
  }

  const tabCounts = useMemo<Record<LibraryTab, number>>(
    () => ({
      saved: items.filter((item) => itemBelongsToTab(item, "saved")).length,
      readLater: items.filter((item) => itemBelongsToTab(item, "readLater")).length,
      history: items.filter((item) => itemBelongsToTab(item, "history")).length,
    }),
    [items],
  );

  const tabItems = useMemo(
    () => items.filter((item) => itemBelongsToTab(item, activeTab)),
    [activeTab, items],
  );

  const filteredItems = useMemo(() => {
    const queryTokens = normalizeSearch(query).split(" ").filter(Boolean);
    const matching = tabItems.filter((item) => {
      if (typeFilter !== "ALL" && item.contentType !== typeFilter) return false;
      if (queryTokens.length === 0) return true;
      const haystack = normalizeSearch(
        [
          item.title,
          item.originalTitle ?? "",
          item.oneLine,
          item.whyImportant,
          item.sourceName,
          item.tags.join(" "),
        ].join(" "),
      );
      return queryTokens.every((token) => haystack.includes(token));
    });

    return [...matching].sort((a, b) => {
      if (sort === "READING_TIME") return b.readingMinutes - a.readingMinutes || b.finalScore - a.finalScore;
      if (sort === "SCORE") return b.finalScore - a.finalScore || b.readingMinutes - a.readingMinutes;
      return Date.parse(b.stateUpdatedAtIso) - Date.parse(a.stateUpdatedAtIso);
    });
  }, [query, sort, tabItems, typeFilter]);

  const selectedVisible = useMemo(
    () => filteredItems.filter((item) => selectedIds.has(item.id)),
    [filteredItems, selectedIds],
  );
  const allVisibleSelected = filteredItems.length > 0 && selectedVisible.length === filteredItems.length;
  const activeTabMeta = TAB_OPTIONS.find((tab) => tab.id === activeTab) ?? TAB_OPTIONS[0];
  const hasActiveFilters = query.trim().length > 0 || typeFilter !== "ALL" || sort !== "UPDATED";
  const bulkBusy = bulkPending !== null;

  function switchTab(nextTab: LibraryTab) {
    if (nextTab === activeTab) return;
    setActiveTab(nextTab);
    setSelectedIds(new Set());
    const url = new URL(window.location.href);
    const value = TAB_URL_VALUE[nextTab];
    if (value) url.searchParams.set("tab", value);
    else url.searchParams.delete("tab");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex = index;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % TAB_OPTIONS.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + TAB_OPTIONS.length) % TAB_OPTIONS.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = TAB_OPTIONS.length - 1;
    else return;

    event.preventDefault();
    const nextTab = TAB_OPTIONS[nextIndex].id;
    switchTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  }

  function toggleItemSelection(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) {
        for (const item of filteredItems) next.delete(item.id);
      } else {
        for (const item of filteredItems) next.add(item.id);
      }
      return next;
    });
  }

  function clearFilters() {
    setQuery("");
    setTypeFilter("ALL");
    setSort("UPDATED");
  }

  async function runAction(item: LibraryItemData, action: ContentAction) {
    if (pending[item.id] || bulkPending) return;
    const previous = item;
    const optimistic = applyOptimisticAction(item, action);

    setPending((current) => ({ ...current, [item.id]: action }));
    setItems((current) => current.map((entry) => (entry.id === item.id ? optimistic : entry)));
    setToast(null);

    try {
      const serverState = await postContentAction(item.id, action);
      setItems((current) =>
        current.map((entry) => {
          if (entry.id !== item.id) return entry;
          const state = { ...entry.state, ...serverState };
          const readProgress =
            action === "READ" || action === "FINISH"
              ? 100
              : action === "UNREAD"
                ? Math.min(entry.readProgress, 40)
                : entry.readProgress;
          return { ...entry, state, readProgress };
        }),
      );
      setSelectedIds((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
      showToast("success", contentActionSuccessMessage(action));
      router.refresh();
    } catch (error) {
      setItems((current) => current.map((entry) => (entry.id === item.id ? previous : entry)));
      showToast("error", error instanceof Error ? error.message : "操作失败，请稍后重试");
    } finally {
      setPending((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
    }
  }

  async function runBulk(action: BulkContentAction) {
    if (bulkPending || selectedVisible.length === 0) return;
    const targets = selectedVisible;
    const ids = targets.map((item) => item.id);
    const previousItems = items;
    const previousSelection = new Set(selectedIds);

    setBulkPending(action);
    setItems((current) =>
      current.map((item) => (ids.includes(item.id) ? applyOptimisticAction(item, action) : item)),
    );
    setSelectedIds(new Set());
    setToast(null);

    try {
      await postBulkContentAction(ids, action);
      showToast("success", `已批量处理 ${ids.length} 条内容`);
      router.refresh();
    } catch (error) {
      setItems(previousItems);
      setSelectedIds(previousSelection);
      showToast("error", error instanceof Error ? error.message : "批量操作失败，请稍后重试");
    } finally {
      setBulkPending(null);
    }
  }

  const isEmptyLibrary = items.length === 0;
  const isEmptyTab = !isEmptyLibrary && tabItems.length === 0;
  const isEmptyFiltered = !isEmptyLibrary && tabItems.length > 0 && filteredItems.length === 0;

  return (
    <section className={styles.libraryPanel} aria-label="个人资料库内容">
      <div className={styles.tabShell}>
        <div className={styles.tabList} role="tablist" aria-label="资料库视图">
          {TAB_OPTIONS.map((tab, index) => {
            const active = activeTab === tab.id;
            const count = tabCounts[tab.id];
            return (
              <button
                key={tab.id}
                ref={(node) => {
                  tabRefs.current[tab.id] = node;
                }}
                id={`library-tab-${tab.id}`}
                type="button"
                role="tab"
                disabled={!hydrated}
                aria-selected={active}
                aria-controls="library-tab-panel"
                tabIndex={active ? 0 : -1}
                className={cn(styles.tabButton, active && styles.tabButtonActive)}
                onClick={() => switchTab(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                <span className={styles.tabKicker}>{tab.kicker}</span>
                <span className={styles.tabLabelRow}>
                  <span>{tab.label}</span>
                  <span className={styles.tabCount}>{count}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className={styles.tabAside}>
          <span className={styles.tabAsideIcon} aria-hidden="true">
            <Layers3 size={16} />
          </span>
          <div>
            <strong>{activeTabMeta.kicker}</strong>
            <span>{activeTabMeta.description}</span>
          </div>
        </div>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.searchField}>
          <Search size={16} aria-hidden="true" />
          <label htmlFor={searchId} className={styles.srOnly}>
            在个人资料库中搜索标题、摘要、标签或来源
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索标题、摘要、标签或来源…"
            autoComplete="off"
            maxLength={100}
          />
          {query ? (
            <button
              type="button"
              className={styles.searchClear}
              aria-label="清空资料库搜索"
              onClick={() => setQuery("")}
            >
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div className={styles.toolbarSelects}>
          <label className={styles.selectField}>
            <span>
              <SlidersHorizontal size={13} aria-hidden="true" />
              类型
            </span>
            <select
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value as LibraryTypeFilter)}
            >
              {TYPE_FILTERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.selectField}>
            <span>
              <Compass size={13} aria-hidden="true" />
              排序
            </span>
            <select value={sort} onChange={(event) => setSort(event.target.value as LibrarySort)}>
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          {hasActiveFilters ? (
            <button type="button" className={styles.resetButton} onClick={clearFilters}>
              <RotateCcw size={13} aria-hidden="true" />
              重置
            </button>
          ) : null}
        </div>
      </div>

      <div className={styles.listHeader}>
        <div>
          <p className={styles.listKicker}>{activeTabMeta.kicker}</p>
          <h2>{activeTabMeta.label}</h2>
        </div>
        <p className={styles.listSummary}>
          {tabItems.length === 0
            ? "这个书架暂时为空"
            : hasActiveFilters
              ? `筛选出 ${filteredItems.length} / ${tabItems.length} 条`
              : `共 ${tabItems.length} 条 · ${activeTabMeta.description}`}
        </p>
      </div>

      {filteredItems.length > 0 ? (
        <div className={cn(styles.bulkBar, selectedVisible.length > 0 && styles.bulkBarActive)}>
          <label className={styles.selectAll}>
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleSelectAll}
              aria-label={allVisibleSelected ? "取消选择当前全部内容" : "选择当前全部内容"}
            />
            <span className={styles.checkboxVisual} aria-hidden="true">
              <Check size={12} />
            </span>
            <span>{selectedVisible.length > 0 ? `已选 ${selectedVisible.length} 条` : "选择当前列表"}</span>
          </label>

          {selectedVisible.length > 0 ? (
            <div className={styles.bulkActions} role="group" aria-label="批量操作">
              {activeTab === "saved" ? (
                <button
                  type="button"
                  className={styles.bulkButton}
                  disabled={bulkBusy}
                  onClick={() => void runBulk("UNSAVE")}
                >
                  <Bookmark size={13} aria-hidden="true" />
                  批量取消收藏
                </button>
              ) : null}
              {activeTab === "readLater" ? (
                <button
                  type="button"
                  className={styles.bulkButton}
                  disabled={bulkBusy}
                  onClick={() => void runBulk("REMOVE_LATER")}
                >
                  <Clock size={13} aria-hidden="true" />
                  批量移出稍后读
                </button>
              ) : null}
              {activeTab === "history" ? (
                <button
                  type="button"
                  className={styles.bulkButton}
                  disabled={bulkBusy || selectedVisible.every((item) => item.state.read)}
                  onClick={() => void runBulk("READ")}
                >
                  <CheckCircle2 size={13} aria-hidden="true" />
                  批量标记为已读
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.bulkButton}
                  disabled={bulkBusy || selectedVisible.every((item) => item.state.read)}
                  onClick={() => void runBulk("READ")}
                >
                  <Check size={13} aria-hidden="true" />
                  批量标记已读
                </button>
              )}
              <button
                type="button"
                className={styles.bulkButtonQuiet}
                disabled={bulkBusy}
                onClick={() => setSelectedIds(new Set())}
              >
                取消选择
              </button>
            </div>
          ) : (
            <span className={styles.bulkHint}>
              {bulkPending ? "正在处理所选条目…" : "选择后可批量移出书架或调整阅读状态"}
            </span>
          )}
        </div>
      ) : null}

      <div
        id="library-tab-panel"
        role="tabpanel"
        aria-labelledby={`library-tab-${activeTab}`}
        className={styles.tabPanel}
      >
        {isEmptyLibrary ? (
          <div className={styles.emptyState}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <Inbox size={27} />
            </span>
            <p className={styles.emptyKicker}>Your archive starts here</p>
            <h3>资料库还没有内容</h3>
            <p>在全部动态或今日简报里点击“收藏”或“稍后读”，值得回看的内容就会出现在这里。</p>
            <div className={styles.emptyActions}>
              <Link href="/feed" className={styles.primaryLink}>
                去全部动态挑选
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <Link href="/" className={styles.secondaryLink}>
                返回今日简报
              </Link>
            </div>
          </div>
        ) : isEmptyTab ? (
          <div className={styles.emptyState}>
            <span className={styles.emptyIcon} aria-hidden="true">
              {activeTab === "saved" ? <Bookmark size={26} /> : activeTab === "readLater" ? <Clock size={26} /> : <History size={26} />}
            </span>
            <p className={styles.emptyKicker}>Nothing on this shelf</p>
            <h3>{activeTab === "saved" ? "还没有收藏内容" : activeTab === "readLater" ? "稍后读队列已清空" : "还没有阅读记录"}</h3>
            <p>
              {activeTab === "saved"
                ? "遇到想反复查看的内容时点一下收藏，它会长期留在这个书架。"
                : activeTab === "readLater"
                  ? "把暂时没空读的内容加入稍后读，下次回来可以直接从这里继续。"
                  : "标记已读或产生阅读进度后，这里会形成你的个人阅读轨迹。"}
            </p>
            <Link href="/feed" className={styles.primaryLink}>
              浏览全部动态
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        ) : isEmptyFiltered ? (
          <div className={styles.emptyState}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <Search size={25} />
            </span>
            <p className={styles.emptyKicker}>No match in this shelf</p>
            <h3>没有符合当前条件的条目</h3>
            <p>试试更短的关键词，或把内容类型恢复为“全部类型”。</p>
            <button type="button" className={styles.primaryButton} onClick={clearFilters}>
              <RotateCcw size={14} aria-hidden="true" />
              清除筛选条件
            </button>
          </div>
        ) : (
          <div className={styles.itemList}>
            {filteredItems.map((item, index) => {
              const busy = Boolean(pending[item.id]) || bulkBusy;
              const selected = selectedIds.has(item.id);
              const progress = item.state.read ? 100 : Math.min(100, Math.max(0, item.readProgress));
              const savedLabel = item.state.saved ? "取消收藏" : "收藏";
              const laterLabel = item.state.readLater ? "移出稍后读" : "加入稍后读";
              const readLabel = item.state.read ? "标记为未读" : "标记为已读";

              return (
                <article
                  key={item.id}
                  className={cn(styles.itemCard, selected && styles.itemCardSelected)}
                  data-type={item.contentType}
                  aria-busy={busy}
                >
                  <div className={styles.itemRail}>
                    <label className={styles.itemSelect}>
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => toggleItemSelection(item.id)}
                        aria-label={`选择：${item.title}`}
                      />
                      <span className={styles.checkboxVisual} aria-hidden="true">
                        <Check size={12} />
                      </span>
                    </label>
                    <span className={styles.itemIndex} aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className={styles.railRule} aria-hidden="true" />
                    <span className={styles.scoreBadge} aria-label={`编辑评分 ${Math.round(item.finalScore)}`}>
                      <span>评分</span>
                      <strong>{Math.round(item.finalScore)}</strong>
                    </span>
                  </div>

                  <div className={styles.itemBody}>
                    <div className={styles.itemTopline}>
                      <div className={styles.badgeRow}>
                        <span className={styles.typeBadge} data-type={item.contentType}>
                          {item.typeLabel}
                        </span>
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
                        <StateBadge tone="saved" active={item.state.saved} icon={<Bookmark size={11} aria-hidden="true" />}>
                          已收藏
                        </StateBadge>
                        <StateBadge tone="later" active={item.state.readLater} icon={<Clock size={11} aria-hidden="true" />}>
                          稍后读
                        </StateBadge>
                        <StateBadge tone="read" active={item.state.read} icon={<Check size={11} aria-hidden="true" />}>
                          已读
                        </StateBadge>
                        {item.state.hidden ? (
                          <span className={styles.hiddenBadge}>
                            <Info size={11} aria-hidden="true" />
                            动态中已隐藏
                          </span>
                        ) : null}
                      </div>
                      <time className={styles.itemTime} dateTime={item.publishedAtIso} title={item.publishedLabel}>
                        {item.relativeLabel}
                      </time>
                    </div>

                    <h3 className={styles.itemTitle}>
                      <Link href={`/content/${item.id}`}>{item.title}</Link>
                    </h3>
                    {item.originalTitle && item.originalTitle.trim() !== item.title.trim() ? (
                      <p className={styles.originalTitle}>原始描述：{item.originalTitle}</p>
                    ) : null}
                    <p className={styles.oneLine}>{item.oneLine}</p>

                    <div className={styles.whyBox}>
                      <span className={styles.whyIcon} aria-hidden="true">
                        <Lightbulb size={15} />
                      </span>
                      <div>
                        <strong>{item.contentType === "PROJECT" ? "有什么帮助 / 提效" : "为什么值得留下"}</strong>
                        <p>{truncate(item.whyImportant, 148)}</p>
                      </div>
                    </div>

                    {item.project ? (
                      <div className={styles.projectStrip} aria-label="项目快照">
                        <span className={styles.projectRepo}>
                          <Code2 size={13} aria-hidden="true" />
                          {item.project.repoFullName}
                        </span>
                        <span>
                          <Star size={13} aria-hidden="true" />
                          {formatCompactNumber(item.project.stars)} Stars
                        </span>
                        <span>
                          <TrendingUp size={13} aria-hidden="true" />
                          {item.project.growth7d > 0 ? `+${formatCompactNumber(item.project.growth7d)} / 7 天` : "基线建立中"}
                        </span>
                        <span>{item.project.language ?? "语言未标注"}</span>
                        <span>{licenseLabel(item.project.license)}</span>
                      </div>
                    ) : null}

                    {item.tags.length > 0 ? (
                      <div className={styles.tagRow} aria-label="内容标签">
                        {item.tags.map((tag) => (
                          <span key={tag} className={styles.tag}>
                            #{tag}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    <div className={styles.itemMeta}>
                      <span title={item.sourceName}>
                        <Radio size={13} aria-hidden="true" />
                        {item.sourceName}
                      </span>
                      <span>
                        <Clock size={13} aria-hidden="true" />
                        {item.readingMinutes} 分钟
                      </span>
                      <span>
                        <span className={styles.difficultyDot} aria-hidden="true" />
                        {item.difficultyLabel}
                      </span>
                      <span>
                        <CalendarDays size={13} aria-hidden="true" />
                        {item.publishedLabel}
                      </span>
                    </div>

                    <div className={styles.itemFooter}>
                      <div className={styles.progressBlock}>
                        <div className={styles.progressCopy}>
                          <span>
                            <CheckCircle2 size={13} aria-hidden="true" />
                            阅读进度
                          </span>
                          <strong>
                            {item.state.read
                              ? "已读"
                              : progress > 0
                                ? `已读到 ${progress}%`
                                : "尚未开始"}
                          </strong>
                        </div>
                        <div
                          className={styles.progressTrack}
                          role="progressbar"
                          aria-label={`${item.title} 的阅读进度`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={progress}
                        >
                          <span style={{ width: `${progress}%` }} />
                        </div>
                      </div>

                      <div className={styles.itemActions} aria-label="内容状态操作">
                        <Link href={`/content/${item.id}`} className={styles.readButton}>
                          继续阅读
                          <ArrowRight size={14} aria-hidden="true" />
                        </Link>
                        <button
                          type="button"
                          className={cn(styles.actionButton, item.state.saved && styles.actionButtonActive)}
                          aria-label={savedLabel}
                          aria-pressed={item.state.saved}
                          title={savedLabel}
                          disabled={busy}
                          onClick={() => void runAction(item, item.state.saved ? "UNSAVE" : "SAVE")}
                        >
                          <Bookmark
                            size={14}
                            className={item.state.saved ? styles.filledIcon : undefined}
                            aria-hidden="true"
                          />
                          <span>{item.state.saved ? "已收藏" : "收藏"}</span>
                        </button>
                        <button
                          type="button"
                          className={cn(styles.actionButton, item.state.readLater && styles.actionButtonActive)}
                          aria-label={laterLabel}
                          aria-pressed={item.state.readLater}
                          title={laterLabel}
                          disabled={busy}
                          onClick={() => void runAction(item, item.state.readLater ? "REMOVE_LATER" : "READ_LATER")}
                        >
                          <Clock size={14} aria-hidden="true" />
                          <span>{item.state.readLater ? "已稍后" : "稍后读"}</span>
                        </button>
                        <button
                          type="button"
                          className={cn(styles.actionButton, item.state.read && styles.actionButtonActive)}
                          aria-label={readLabel}
                          aria-pressed={item.state.read}
                          title={readLabel}
                          disabled={busy}
                          onClick={() => void runAction(item, item.state.read ? "UNREAD" : "READ")}
                        >
                          <Check size={14} aria-hidden="true" />
                          <span>{item.state.read ? "已读" : "标记已读"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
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
          <span>{toast.message}</span>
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
    </section>
  );
}

function StateBadge({
  active,
  tone,
  icon,
  children,
}: {
  active: boolean;
  tone: MetaTone;
  icon: ReactNode;
  children: ReactNode;
}) {
  if (!active) return null;
  return (
    <span className={styles.stateBadge} data-tone={tone}>
      {icon}
      {children}
    </span>
  );
}

