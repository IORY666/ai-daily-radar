"use client";

import Link from "next/link";
import { useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/lib/use-hydrated";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  History,
  Inbox,
  Layers3,
  Play,
  RefreshCw,
  Save,
  Settings,
  SlidersHorizontal,
  Star,
} from "lucide-react";
import DuplicatesPanel from "./DuplicatesPanel";
import PendingPanel from "./PendingPanel";
import ProjectsPanel from "./ProjectsPanel";
import PushPanel from "./PushPanel";
import SourcesPanel from "./SourcesPanel";
import type { AdminInitialData } from "./types";
import { apiRequest, formatDateTime, getErrorMessage, NoticeBanner, runSummary, type AdminNotice } from "./ui";
import styles from "./Admin.module.css";

type AdminTab = "overview" | "sources" | "clusters" | "pending" | "projects" | "pushes";
type RunMode = "collect" | "digest";

const TABS: Array<{ id: AdminTab; label: string; icon: typeof Activity }> = [
  { id: "overview", label: "运行总览", icon: Activity },
  { id: "sources", label: "采集源", icon: Database },
  { id: "clusters", label: "重复内容", icon: Layers3 },
  { id: "pending", label: "待确认", icon: Inbox },
  { id: "projects", label: "项目排行", icon: Star },
  { id: "pushes", label: "推送记录", icon: History },
];

function formatCount(value: number) {
  return value > 999 ? "999+" : String(value);
}

function clampThreshold(value: number) {
  if (!Number.isFinite(value)) return 88;
  return Math.min(100, Math.max(50, Math.round(value)));
}

export default function AdminClient({ initial }: { initial: AdminInitialData }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [notice, setNotice] = useState<AdminNotice | null>(null);
  const [running, setRunning] = useState<RunMode | null>(null);
  const [runResult, setRunResult] = useState<AdminNotice | null>(null);
  const [runtime, setRuntime] = useState({
    demoMode: initial.settings.demoMode,
    realtimeThreshold: initial.settings.realtimeThreshold,
  });
  const [appliedRuntime, setAppliedRuntime] = useState({
    demoMode: initial.settings.demoMode,
    realtimeThreshold: initial.settings.realtimeThreshold,
  });
  const [savingRuntime, setSavingRuntime] = useState(false);
  const [runtimeNotice, setRuntimeNotice] = useState<AdminNotice | null>(null);

  const refresh = () => router.refresh();
  const notify = (next: AdminNotice) => setNotice(next);
  const runtimeDirty =
    runtime.demoMode !== appliedRuntime.demoMode || runtime.realtimeThreshold !== appliedRuntime.realtimeThreshold;

  function selectTab(next: AdminTab) {
    setActiveTab(next);
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    if (event.key === "ArrowLeft") nextIndex = (index - 1 + TABS.length) % TABS.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = TABS.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const next = TABS[nextIndex];
    selectTab(next.id);
    window.requestAnimationFrame(() => document.getElementById(`admin-tab-${next.id}`)?.focus());
  }

  function tabCount(tab: AdminTab) {
    if (tab === "sources") return formatCount(initial.overview.totalSources);
    if (tab === "clusters") return formatCount(initial.overview.duplicateClusters);
    if (tab === "pending") return formatCount(initial.overview.pendingContent);
    if (tab === "projects") return formatCount(initial.overview.projectProfiles);
    if (tab === "pushes") return formatCount(initial.overview.pushRecords);
    return null;
  }

  async function runPipeline(mode: RunMode) {
    if (running) return;
    setRunning(mode);
    setRunResult({ tone: "info", message: mode === "collect" ? "正在采集并聚类新内容…" : "正在生成并投递日报…" });
    try {
      const payload = await apiRequest("/api/admin/run", {
        method: "POST",
        body: JSON.stringify({ mode }),
      });
      const message = runSummary(mode, payload);
      const result = { tone: "success" as const, message };
      setRunResult(result);
      setNotice(result);
      refresh();
    } catch (error) {
      const result = {
        tone: "error" as const,
        message: getErrorMessage(error, mode === "collect" ? "采集任务失败。" : "日报生成失败。"),
      };
      setRunResult(result);
      setNotice(result);
    } finally {
      setRunning(null);
    }
  }

  async function saveRuntime() {
    const payload = { demoMode: runtime.demoMode, realtimeThreshold: clampThreshold(runtime.realtimeThreshold) };
    setSavingRuntime(true);
    setRuntimeNotice({ tone: "info", message: "正在更新运行参数…" });
    try {
      await apiRequest("/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setRuntime(payload);
      setAppliedRuntime(payload);
      const result = {
        tone: "success" as const,
        message: payload.demoMode
          ? "运行参数已保存。Demo Mode 现已开启，采集与投递使用示例快照。"
          : "运行参数已保存。后续任务将使用真实信源与已配置的集成服务。",
      };
      setRuntimeNotice(result);
      setNotice(result);
      refresh();
    } catch (error) {
      const result = { tone: "error" as const, message: getErrorMessage(error, "保存运行参数失败。") };
      setRuntimeNotice(result);
      setNotice(result);
    } finally {
      setSavingRuntime(false);
    }
  }

  const projectCriteria = initial.settings.projectCriteria;
  const criteriaMinStars = Number(projectCriteria?.minStars ?? 0);
  const criteriaGrowth = Number(projectCriteria?.minGrowth7d ?? 0);
  const criteriaDays = Number(projectCriteria?.activeWithinDays ?? 0);

  return (
    <main className={styles.page}>
      <div className={styles.backdrop} aria-hidden="true" />

      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>
            <span className={styles.eyebrowMark} aria-hidden="true" />
            AI PULSE / EDITORIAL OPS
          </p>
          <h1>编辑与运行控制台</h1>
          <p className={styles.lede}>
            从信源校准、多源去重到人工审核、项目质量与投递审计，一屏看清每一天的采集与编辑链路。所有写操作都以服务端返回为准。
          </p>
        </div>
        <div className={styles.heroActions}>
          <Link href="/settings" className={styles.secondaryButton}>
            <Settings size={15} aria-hidden="true" />
            系统设置
          </Link>
          <Link href="/" className={styles.primaryButton}>
            返回今日雷达
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </header>

      {appliedRuntime.demoMode ? (
        <div className={styles.demoBanner} role="status">
          <span className={styles.demoBannerIcon} aria-hidden="true">
            <SlidersHorizontal size={18} />
          </span>
          <div>
            <strong>Demo Mode 已开启</strong>
            <p>采集、日报生成与渠道投递均使用本地示例快照，不会访问外部网络；真实推送显示为 SIMULATED。</p>
          </div>
          {activeTab !== "overview" ? (
            <button type="button" onClick={() => selectTab("overview")}>
              查看运行设置
            </button>
          ) : (
            <span className={styles.demoPill}>DEMO</span>
          )}
        </div>
      ) : null}

      <div className={styles.tabsBar} role="tablist" aria-label="管理控制台分区">
        {TABS.map((tab, index) => {
          const Icon = tab.icon;
          const count = tabCount(tab.id);
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`admin-tab-${tab.id}`}
              type="button"
              role="tab"
              disabled={!hydrated}
              aria-selected={selected}
              aria-controls={`admin-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={`${styles.tab} ${selected ? styles.tabActive : ""}`}
              onClick={() => selectTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{tab.label}</span>
              {count !== null ? <small>{count}</small> : null}
            </button>
          );
        })}
      </div>

      <NoticeBanner notice={notice} onDismiss={() => setNotice(null)} />

      <section
        id={`admin-panel-${activeTab}`}
        className={styles.tabPanel}
        role="tabpanel"
        aria-labelledby={`admin-tab-${activeTab}`}
        tabIndex={-1}
      >
        {activeTab === "overview" ? (
          <div className={styles.panelStack}>
            <div className={styles.kpiGrid}>
              <article className={styles.kpiCard}>
                <span className={`${styles.kpiIcon} ${styles.kpiTeal}`} aria-hidden="true">
                  <Activity size={18} />
                </span>
                <div>
                  <span>已发布内容</span>
                  <strong>{initial.overview.publishedContent}</strong>
                  <small>可见且进入推荐池</small>
                </div>
              </article>
              <article className={styles.kpiCard}>
                <span className={`${styles.kpiIcon} ${styles.kpiCoral}`} aria-hidden="true">
                  <Database size={18} />
                </span>
                <div>
                  <span>启用信源</span>
                  <strong>
                    {initial.overview.enabledSources}
                    <small> / {initial.overview.totalSources}</small>
                  </strong>
                  <small>共拉取 {initial.overview.rawItems} 条原始项</small>
                </div>
              </article>
              <article className={styles.kpiCard}>
                <span className={`${styles.kpiIcon} ${styles.kpiAmber}`} aria-hidden="true">
                  <Inbox size={18} />
                </span>
                <div>
                  <span>待确认内容</span>
                  <strong>{initial.overview.pendingContent}</strong>
                  <small>需要人工核验后发布</small>
                </div>
              </article>
              <article className={styles.kpiCard}>
                <span className={`${styles.kpiIcon} ${styles.kpiTeal}`} aria-hidden="true">
                  <Layers3 size={18} />
                </span>
                <div>
                  <span>多源重复聚类</span>
                  <strong>{initial.overview.duplicateClusters}</strong>
                  <small>共 {initial.overview.clusters} 个故事簇</small>
                </div>
              </article>
              <article className={styles.kpiCard}>
                <span className={`${styles.kpiIcon} ${styles.kpiSlate}`} aria-hidden="true">
                  <Star size={18} />
                </span>
                <div>
                  <span>项目档案</span>
                  <strong>{initial.overview.projectProfiles}</strong>
                  <small>按质量分排序</small>
                </div>
              </article>
              <article className={styles.kpiCard}>
                <span className={`${styles.kpiIcon} ${styles.kpiCoral}`} aria-hidden="true">
                  <History size={18} />
                </span>
                <div>
                  <span>推送记录</span>
                  <strong>{initial.overview.pushRecords}</strong>
                  <small>最近 60 条可在日志中审计</small>
                </div>
              </article>
            </div>

            <div className={styles.opsGrid}>
              <section className={styles.opsCard} aria-labelledby="pipeline-title">
                <header className={styles.opsHeader}>
                  <span className={`${styles.opsIcon} ${styles.kpiCoral}`} aria-hidden="true">
                    <Play size={19} />
                  </span>
                  <div>
                    <p className={styles.kicker}>PIPELINE CONTROL</p>
                    <h2 id="pipeline-title">采集与日报任务</h2>
                    <p>手动触发一轮采集或日报生成。请求会等待服务端真正完成后才显示成功。</p>
                  </div>
                </header>

                <div className={styles.timelineStrip}>
                  <div>
                    <span className={styles.stripIcon} aria-hidden="true">
                      <Database size={15} />
                    </span>
                    <div>
                      <small>最近采集完成</small>
                      <strong>{formatDateTime(initial.settings.lastCollectAt, initial.timezone)}</strong>
                    </div>
                  </div>
                  <div>
                    <span className={styles.stripIcon} aria-hidden="true">
                      <Clock size={15} />
                    </span>
                    <div>
                      <small>最近日报生成</small>
                      <strong>{formatDateTime(initial.settings.lastDigestAt, initial.timezone)}</strong>
                    </div>
                  </div>
                </div>

                <div className={styles.runActions}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={() => void runPipeline("collect")}
                    disabled={running !== null}
                  >
                    <RefreshCw
                      size={15}
                      className={running === "collect" ? styles.spinning : undefined}
                      aria-hidden="true"
                    />
                    {running === "collect" ? "正在采集…" : "立即采集"}
                  </button>
                  <button
                    type="button"
                    className={styles.saveButton}
                    onClick={() => void runPipeline("digest")}
                    disabled={running !== null}
                  >
                    {running === "digest" ? (
                      <span className={styles.spinner} aria-hidden="true" />
                    ) : (
                      <Play size={15} aria-hidden="true" />
                    )}
                    {running === "digest" ? "正在生成…" : "生成今日日报"}
                  </button>
                </div>

                {runResult ? <NoticeBanner notice={runResult} onDismiss={() => setRunResult(null)} /> : null}

                <p className={styles.opsFootnote}>
                  <CheckCircle2 size={13} aria-hidden="true" />
                  成功后会刷新运行时间、信源快照与推送记录；失败时保留原始错误信息。
                </p>
              </section>

              <section className={styles.opsCard} aria-labelledby="runtime-title">
                <header className={styles.opsHeader}>
                  <span className={`${styles.opsIcon} ${styles.kpiTeal}`} aria-hidden="true">
                    <SlidersHorizontal size={19} />
                  </span>
                  <div>
                    <p className={styles.kicker}>RUNTIME SETTINGS</p>
                    <h2 id="runtime-title">模式与实时阈值</h2>
                    <p>控制全站运行模式，以及重大事件进入实时推送所需的最低评分。</p>
                  </div>
                </header>

                <div className={`${styles.runtimeBox} ${runtime.demoMode ? styles.runtimeBoxOn : ""}`}>
                  <div className={styles.runtimeRow}>
                    <div>
                      <strong>Demo Mode</strong>
                      <p>开启时使用示例快照且不请求外部服务；关闭后按真实信源与已配置集成运行。</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={runtime.demoMode}
                      aria-label="Demo Mode"
                      className={`${styles.switch} ${runtime.demoMode ? styles.switchOn : ""}`}
                      onClick={() => {
                        setRuntime((previous) => ({ ...previous, demoMode: !previous.demoMode }));
                        setRuntimeNotice(null);
                      }}
                    >
                      <span className={styles.switchTrack} aria-hidden="true">
                        <span className={styles.switchThumb} />
                      </span>
                      <span>{runtime.demoMode ? "已开启" : "已关闭"}</span>
                    </button>
                  </div>

                  <div className={styles.thresholdRow}>
                    <div className={styles.thresholdHead}>
                      <label htmlFor="admin-realtime-threshold">
                        <strong>实时推送阈值</strong>
                        <span>重大事件最终评分 ≥ 阈值时触发</span>
                      </label>
                      <output htmlFor="admin-realtime-threshold">
                        {Math.round(runtime.realtimeThreshold)}
                        <small>分</small>
                      </output>
                    </div>
                    <div className={styles.thresholdControls}>
                      <input
                        id="admin-realtime-threshold"
                        className={styles.range}
                        type="range"
                        min={50}
                        max={100}
                        step={1}
                        value={runtime.realtimeThreshold}
                        onChange={(event) => {
                          setRuntime((previous) => ({
                            ...previous,
                            realtimeThreshold: Number(event.target.value),
                          }));
                          setRuntimeNotice(null);
                        }}
                        aria-valuetext={`${Math.round(runtime.realtimeThreshold)} 分`}
                      />
                      <input
                        className={styles.thresholdNumber}
                        type="number"
                        min={50}
                        max={100}
                        step={1}
                        value={Math.round(runtime.realtimeThreshold)}
                        onChange={(event) => {
                          setRuntime((previous) => ({
                            ...previous,
                            realtimeThreshold: Number(event.target.value),
                          }));
                          setRuntimeNotice(null);
                        }}
                        aria-label="实时阈值数字输入"
                      />
                    </div>
                    <div className={styles.rangeLabels} aria-hidden="true">
                      <span>50 · 更敏感</span>
                      <span>82 · 推荐</span>
                      <span>100 · 最高分</span>
                    </div>
                  </div>
                </div>

                {runtimeDirty ? (
                  <p className={styles.unsavedHint}>运行参数已修改，保存后才会对所有后续任务生效。</p>
                ) : null}

                {runtimeNotice ? (
                  <NoticeBanner notice={runtimeNotice} onDismiss={() => setRuntimeNotice(null)} />
                ) : null}

                <div className={styles.runtimeFoot}>
                  <Link href="/settings#settings-runtime" className={styles.inlineLink}>
                    在设置中管理其他偏好
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    className={styles.saveButton}
                    onClick={() => void saveRuntime()}
                    disabled={savingRuntime}
                  >
                    {savingRuntime ? (
                      <span className={styles.spinner} aria-hidden="true" />
                    ) : (
                      <Save size={14} aria-hidden="true" />
                    )}
                    {savingRuntime ? "保存中…" : runtimeDirty ? "保存运行参数" : "重新保存参数"}
                  </button>
                </div>
              </section>
            </div>

            <div className={styles.criteriaStrip}>
              <div>
                <span className={styles.criteriaIcon} aria-hidden="true">
                  <CheckCircle2 size={17} />
                </span>
                <div>
                  <strong>服务端口径</strong>
                  <p>概览数字直接来自数据库；最近运行时间、信源状态、审核结果与推送日志都会按实际操作刷新。</p>
                </div>
              </div>
              {criteriaMinStars > 0 || criteriaGrowth > 0 || criteriaDays > 0 ? (
                <div className={styles.criteriaValues}>
                  <span>项目筛选基线</span>
                  {criteriaMinStars > 0 ? <em>Stars ≥ {criteriaMinStars}</em> : null}
                  {criteriaGrowth > 0 ? <em>7 日增长 ≥ {criteriaGrowth}</em> : null}
                  {criteriaDays > 0 ? <em>近 {criteriaDays} 天活跃</em> : null}
                </div>
              ) : (
                <span className={styles.criteriaValues}>所有时间均按 {initial.timezone} 显示</span>
              )}
            </div>
          </div>
        ) : null}

        {activeTab === "sources" ? (
          <SourcesPanel
            sources={initial.sources}
            timezone={initial.timezone}
            onNotify={notify}
            onRefresh={refresh}
          />
        ) : null}

        {activeTab === "clusters" ? (
          <DuplicatesPanel
            clusters={initial.duplicateClusters}
            timezone={initial.timezone}
            onNotify={notify}
            onRefresh={refresh}
          />
        ) : null}

        {activeTab === "pending" ? (
          <PendingPanel
            pendingContent={initial.pendingContent}
            timezone={initial.timezone}
            onNotify={notify}
            onRefresh={refresh}
          />
        ) : null}

        {activeTab === "projects" ? <ProjectsPanel projects={initial.projects} timezone={initial.timezone} /> : null}

        {activeTab === "pushes" ? <PushPanel records={initial.pushRecords} timezone={initial.timezone} /> : null}
      </section>
    </main>
  );
}
