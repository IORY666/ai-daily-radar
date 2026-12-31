"use client";

import Link from "next/link";
import { useHydrated } from "@/lib/use-hydrated";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Bell,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  Save,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import {
  CHANNEL_LABELS,
  DELIVERY_MODE_LABELS,
  EXPLAIN_DEPTH_OPTIONS,
  LEVEL_LABELS,
  TOPIC_OPTIONS,
} from "@/lib/types";
import IntegrationPanel from "./IntegrationPanel";
import type { SettingsInitialData, SettingsPreferences } from "./types";
import styles from "./SettingsClient.module.css";

type ToastTone = "success" | "error" | "info";
type SectionKey = "focus" | "delivery" | "integrations" | "runtime";

interface ToastState {
  id: number;
  tone: ToastTone;
  message: string;
}

interface InlineMessage {
  tone: ToastTone;
  text: string;
}

const TIMEZONE_OPTIONS = [
  { value: "Asia/Shanghai", label: "北京时间 · Asia/Shanghai" },
  { value: "Asia/Singapore", label: "新加坡 · Asia/Singapore" },
  { value: "Asia/Tokyo", label: "东京 · Asia/Tokyo" },
  { value: "Asia/Hong_Kong", label: "香港 · Asia/Hong_Kong" },
  { value: "Europe/London", label: "伦敦 · Europe/London" },
  { value: "Europe/Berlin", label: "柏林 · Europe/Berlin" },
  { value: "America/New_York", label: "纽约 · America/New_York" },
  { value: "America/Los_Angeles", label: "洛杉矶 · America/Los_Angeles" },
  { value: "UTC", label: "协调世界时 · UTC" },
];

const FREQUENCY_OPTIONS = [
  { value: "DAILY", label: "每天", hint: "按设定时间生成并发送" },
  { value: "WEEKDAYS", label: "工作日", hint: "周一至周五" },
  { value: "WEEKLY", label: "每周精选", hint: "每周一汇总" },
];

const SECTIONS: Array<{ key: SectionKey; label: string; hint: string }> = [
  { key: "focus", label: "关注与解读", hint: "方向、水平与深度" },
  { key: "delivery", label: "推送节奏", hint: "时间、渠道与免打扰" },
  { key: "integrations", label: "集成与安全", hint: "模型、采集与投递服务" },
  { key: "runtime", label: "运行与演示", hint: "Demo Mode 与实时阈值" },
];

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

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function SettingsClient({ initial }: { initial: SettingsInitialData }) {
  const hydrated = useHydrated();
  const idPrefix = useId();
  const [prefs, setPrefs] = useState<SettingsPreferences>(initial.preferences);
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(initial.preferences));
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [preferenceMessage, setPreferenceMessage] = useState<InlineMessage | null>(null);
  const [runtime, setRuntime] = useState(initial.app);
  const [savedRuntime, setSavedRuntime] = useState(initial.app);
  const [savingRuntime, setSavingRuntime] = useState(false);
  const [runtimeMessage, setRuntimeMessage] = useState<InlineMessage | null>(null);
  const [activeSection, setActiveSection] = useState<SectionKey>("focus");
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastSequence = useRef(0);

  const preferencesDirty = JSON.stringify(prefs) !== savedSnapshot;
  const runtimeDirty =
    runtime.demoMode !== savedRuntime.demoMode || runtime.realtimeThreshold !== savedRuntime.realtimeThreshold;

  const topics = useMemo(
    () => [...TOPIC_OPTIONS, ...prefs.topics.filter((topic) => !TOPIC_OPTIONS.includes(topic))],
    [prefs.topics],
  );

  function notify(message: string, tone: ToastTone = "success") {
    toastSequence.current += 1;
    setToast({ id: toastSequence.current, tone, message });
  }

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const elements = SECTIONS.map((section) => document.getElementById(`settings-${section.key}`)).filter(
      (element): element is HTMLElement => Boolean(element),
    );
    if (!elements.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        const key = visible.target.id.replace("settings-", "") as SectionKey;
        if (SECTIONS.some((section) => section.key === key)) setActiveSection(key);
      },
      { rootMargin: "-16% 0px -68% 0px", threshold: [0, 0.15, 0.4] },
    );
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  function patchPref<K extends keyof SettingsPreferences>(key: K, value: SettingsPreferences[K]) {
    setPrefs((previous) => ({ ...previous, [key]: value }));
    setPreferenceMessage(null);
  }

  function toggleFromList(key: "topics" | "channels", value: string) {
    setPrefs((previous) => {
      const exists = previous[key].includes(value);
      return {
        ...previous,
        [key]: exists ? previous[key].filter((item) => item !== value) : [...previous[key], value],
      };
    });
    setPreferenceMessage(null);
  }

  async function savePreferences() {
    if (prefs.channels.includes("email") && !prefs.email.trim()) {
      const message = "已启用邮件通道，请先填写收件邮箱。";
      setPreferenceMessage({ tone: "error", text: message });
      notify(message, "error");
      return;
    }

    setSavingPrefs(true);
    setPreferenceMessage({ tone: "info", text: "正在保存偏好设置…" });
    try {
      const response = await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(prefs),
      });
      await readOkResponse(response);
      setSavedSnapshot(JSON.stringify(prefs));
      const message = "偏好已保存，将应用于下一份简报与后续排序。";
      setPreferenceMessage({ tone: "success", text: message });
      notify(message, "success");
    } catch (error) {
      const message = getErrorMessage(error, "保存偏好失败，请稍后重试。");
      setPreferenceMessage({ tone: "error", text: message });
      notify(message, "error");
    } finally {
      setSavingPrefs(false);
    }
  }

  async function saveRuntimeSettings() {
    setSavingRuntime(true);
    setRuntimeMessage({ tone: "info", text: "正在更新运行参数…" });
    const payload = {
      demoMode: runtime.demoMode,
      realtimeThreshold: Math.min(100, Math.max(0, Math.round(runtime.realtimeThreshold))),
    };
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      await readOkResponse(response);
      setRuntime(payload);
      setSavedRuntime(payload);
      const message = payload.demoMode
        ? "已开启 Demo Mode：采集与投递使用示例快照，不访问外部服务。"
        : "已关闭 Demo Mode：后续运行将使用真实信源与已配置集成。";
      setRuntimeMessage({ tone: "success", text: message });
      notify("运行参数已保存", "success");
    } catch (error) {
      const message = getErrorMessage(error, "保存运行参数失败，请稍后重试。");
      setRuntimeMessage({ tone: "error", text: message });
      notify(message, "error");
    } finally {
      setSavingRuntime(false);
    }
  }

  const deliveryModeEntries = Object.entries(DELIVERY_MODE_LABELS);
  const channelEntries = Object.entries(CHANNEL_LABELS);

  return (
    <div className={styles.page}>
      <div className={styles.backdrop} aria-hidden="true" />

      <header className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>
            <span className={styles.eyebrowMark} aria-hidden="true" />
            AI PULSE / CONTROL ROOM
          </p>
          <h1>把雷达调成你的节拍</h1>
          <p className={styles.lede}>
            少一点噪声，多一点可行动的信息。这里的偏好会进入排序、解读与投递链路，随下一次采集和简报生效。
          </p>
          <div className={styles.heroMeta}>
            <span className={styles.userChip}>
              <span className={styles.avatar} aria-hidden="true">
                {initial.user.name.slice(0, 1)}
              </span>
              {initial.user.name}
              <span className={styles.roleTag}>{initial.user.role === "ADMIN" ? "管理员" : "读者"}</span>
            </span>
            <span className={`${styles.saveState} ${preferencesDirty ? styles.saveStateDirty : ""}`}>
              <span className={styles.stateDot} aria-hidden="true" />
              {savingPrefs ? "保存中…" : preferencesDirty ? "有未保存的更改" : "偏好已同步"}
            </span>
          </div>
        </div>

        <div className={styles.heroActions}>
          <Link href="/onboarding" className={styles.ghostButton}>
            <Sparkles size={16} aria-hidden="true" />
            重新走一遍引导
            <ChevronRight size={15} aria-hidden="true" />
          </Link>
          <button
            type="button"
            className={styles.primaryButton}
            onClick={() => void savePreferences()}
            disabled={savingPrefs || !hydrated || !preferencesDirty}
          >
            {savingPrefs ? <span className={styles.spinner} aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}
            {savingPrefs ? "保存中…" : preferencesDirty ? "保存偏好" : "偏好已同步"}
          </button>
        </div>
      </header>

      <div className={styles.layout}>
        <aside className={styles.sidebar}>
          <nav className={styles.sectionNav} aria-label="设置分区">
            <p className={styles.navLabel}>设置目录</p>
            {SECTIONS.map((section, index) => (
              <a
                key={section.key}
                href={`#settings-${section.key}`}
                className={`${styles.navItem} ${activeSection === section.key ? styles.navItemActive : ""}`}
                aria-current={activeSection === section.key ? "location" : undefined}
                onClick={() => setActiveSection(section.key)}
              >
                <span className={styles.navIndex}>{String(index + 1).padStart(2, "0")}</span>
                <span className={styles.navCopy}>
                  <strong>{section.label}</strong>
                  <small>{section.hint}</small>
                </span>
              </a>
            ))}
          </nav>

          <div className={styles.sidebarNote}>
            <Settings size={17} aria-hidden="true" />
            <div>
              <strong>偏好不是一次性答案</strong>
              <p>你可以随时回来微调；系统也会把阅读、收藏与跳过当成温和的反馈信号。</p>
            </div>
          </div>
        </aside>

        <div className={styles.content}>
          {preferenceMessage ? (
            <div
              className={`${styles.pageMessage} ${
                preferenceMessage.tone === "error"
                  ? styles.pageMessageError
                  : preferenceMessage.tone === "success"
                    ? styles.pageMessageSuccess
                    : styles.pageMessageInfo
              }`}
              role={preferenceMessage.tone === "error" ? "alert" : "status"}
              aria-live="polite"
            >
              {preferenceMessage.text}
            </div>
          ) : null}

          <section id="settings-focus" className={styles.card} aria-labelledby={`${idPrefix}-focus-title`}>
            <header className={styles.sectionHeader}>
              <span className={`${styles.sectionIcon} ${styles.iconTeal}`} aria-hidden="true">
                <BookOpen size={20} />
              </span>
              <div>
                <p className={styles.sectionKicker}>01 / 关注与解读</p>
                <h2 id={`${idPrefix}-focus-title`}>你关心什么，也决定我们怎么解释</h2>
                <p>方向决定内容进入候选池的优先级；解读深度决定同一件事该补背景、讲技术，还是直接给步骤。</p>
              </div>
            </header>

            <div className={styles.sectionBody}>
              <div className={styles.fieldBlock}>
                <div className={styles.labelRow}>
                  <span className={styles.fieldLabel}>关注方向</span>
                  <span className={styles.fieldMeta}>{prefs.topics.length} 个方向已选</span>
                </div>
                <div className={styles.chipWrap} role="group" aria-label="关注方向多选">
                  {topics.map((topic) => {
                    const selected = prefs.topics.includes(topic);
                    return (
                      <button
                        key={topic}
                        type="button"
                        className={`${styles.topicChip} ${selected ? styles.topicChipSelected : ""}`}
                        aria-pressed={selected}
                        onClick={() => toggleFromList("topics", topic)}
                      >
                        <span className={styles.chipCheck} aria-hidden="true">
                          {selected ? <Check size={12} strokeWidth={3} /> : null}
                        </span>
                        {topic}
                      </button>
                    );
                  })}
                </div>
                <p className={styles.helperText}>可以多选。跨方向内容会按标签与近期反馈综合排序，不会因为选了一个方向就屏蔽其他方向。</p>
              </div>

              <div className={styles.twoColumn}>
                <div className={styles.fieldBlock}>
                  <span className={styles.fieldLabel}>当前水平</span>
                  <div className={styles.segmented} role="radiogroup" aria-label="当前水平">
                    {Object.entries(LEVEL_LABELS).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={prefs.level === value}
                        className={`${styles.segment} ${prefs.level === value ? styles.segmentActive : ""}`}
                        onClick={() => patchPref("level", value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p className={styles.helperText}>用于校准术语密度与前置知识，不会限制你能看到的内容范围。</p>
                </div>

                <div className={styles.toggleCard}>
                  <button
                    type="button"
                    role="switch"
                    disabled={!hydrated}
                    aria-checked={prefs.lessNews}
                    className={`${styles.toggleButton} ${prefs.lessNews ? styles.toggleOn : ""}`}
                    onClick={() => patchPref("lessNews", !prefs.lessNews)}
                  >
                    <span className={styles.toggleTrack} aria-hidden="true">
                      <span className={styles.toggleThumb} />
                    </span>
                    <span className={styles.toggleCopy}>
                      <strong>少一点新闻，多一点方法</strong>
                      <small>降低快讯权重，把项目、技巧与可复用方法排在前面。</small>
                    </span>
                  </button>
                </div>
              </div>

              <div className={styles.fieldBlock}>
                <div className={styles.labelRow}>
                  <span className={styles.fieldLabel}>解读深度</span>
                  <span className={styles.fieldMeta}>
                    当前：{EXPLAIN_DEPTH_OPTIONS.find((item) => item.value === prefs.explainDepth)?.label ?? "均衡"}
                  </span>
                </div>
                <div className={styles.depthGrid} role="radiogroup" aria-label="解读深度">
                  {EXPLAIN_DEPTH_OPTIONS.map((option) => {
                    const selected = prefs.explainDepth === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`${styles.depthOption} ${selected ? styles.depthOptionActive : ""}`}
                        onClick={() => patchPref("explainDepth", option.value)}
                      >
                        <span className={styles.radioDot} aria-hidden="true" />
                        <span>
                          <strong>{option.label}</strong>
                          <small>{option.hint}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <section id="settings-delivery" className={styles.card} aria-labelledby={`${idPrefix}-delivery-title`}>
            <header className={styles.sectionHeader}>
              <span className={`${styles.sectionIcon} ${styles.iconCoral}`} aria-hidden="true">
                <Bell size={20} />
              </span>
              <div>
                <p className={styles.sectionKicker}>02 / 推送节奏</p>
                <h2 id={`${idPrefix}-delivery-title`}>在合适的时间，收到刚好够用的信息</h2>
                <p>设定每日简报的送达节奏、阅读预算与免打扰时间。所有渠道都遵循同一套暂停与去重规则。</p>
              </div>
            </header>

            <div className={styles.sectionBody}>
              <div className={styles.fieldBlock}>
                <span className={styles.fieldLabel}>投递模式</span>
                <div className={styles.modeGrid} role="radiogroup" aria-label="投递模式">
                  {deliveryModeEntries.map(([value, label]) => {
                    const selected = prefs.deliveryMode === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`${styles.modeOption} ${selected ? styles.modeOptionActive : ""}`}
                        onClick={() => patchPref("deliveryMode", value)}
                      >
                        <span className={styles.radioDot} aria-hidden="true" />
                        <span>
                          <strong>{label}</strong>
                          <small>
                            {value === "DIGEST"
                              ? "每天一份浓缩简报"
                              : value === "REALTIME"
                                ? "仅在重大事件越过阈值时提醒"
                                : "简报为底，重大事件实时补充"}
                          </small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className={styles.threeColumn}>
                <label className={styles.field}>
                  <span>日报送达时间</span>
                  <span className={styles.inputWithIcon}>
                    <Clock size={15} aria-hidden="true" />
                    <input
                      type="time"
                      value={prefs.digestTime}
                      onChange={(event) => patchPref("digestTime", event.target.value)}
                    />
                  </span>
                </label>
                <label className={styles.field}>
                  <span>发送频率</span>
                  <select value={prefs.frequency} onChange={(event) => patchPref("frequency", event.target.value)}>
                    {FREQUENCY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label} · {option.hint}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  <span>所在时区</span>
                  <select value={prefs.timezone} onChange={(event) => patchPref("timezone", event.target.value)}>
                    {TIMEZONE_OPTIONS.some((option) => option.value === prefs.timezone) ? null : (
                      <option value={prefs.timezone}>{prefs.timezone}</option>
                    )}
                    {TIMEZONE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className={styles.readingPanel}>
                <div className={styles.readingHead}>
                  <div>
                    <span className={styles.fieldLabel}>每日阅读预算</span>
                    <p className={styles.helperText}>用来控制简报条数和每条的解读长度，而不是制造打卡压力。</p>
                  </div>
                  <output className={styles.minutesOutput} htmlFor={`${idPrefix}-reading-minutes`}>
                    {prefs.readingMinutes}
                    <small>分钟</small>
                  </output>
                </div>
                <input
                  id={`${idPrefix}-reading-minutes`}
                  className={styles.range}
                  type="range"
                  min={5}
                  max={60}
                  step={5}
                  value={prefs.readingMinutes}
                  onChange={(event) => patchPref("readingMinutes", Number(event.target.value))}
                  aria-valuetext={`${prefs.readingMinutes} 分钟`}
                />
                <div className={styles.rangeScale} aria-hidden="true">
                  <span>5 分钟 · 速览</span>
                  <span>20 分钟</span>
                  <span>60 分钟 · 深读</span>
                </div>
              </div>

              <div className={styles.twoColumn}>
                <div className={styles.fieldBlock}>
                  <span className={styles.fieldLabel}>投递渠道</span>
                  <div className={styles.channelList}>
                    {channelEntries.map(([value, label]) => {
                      const checked = prefs.channels.includes(value);
                      return (
                        <label key={value} className={`${styles.channelOption} ${checked ? styles.channelOptionChecked : ""}`}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleFromList("channels", value)}
                          />
                          <span className={styles.checkboxVisual} aria-hidden="true">
                            {checked ? <Check size={12} strokeWidth={3} /> : null}
                          </span>
                          <span>
                            <strong>{label}</strong>
                            <small>
                              {value === "inapp"
                                ? "在站内收件箱与未读提醒中查看"
                                : value === "email"
                                  ? "通过你配置的 Resend 发送"
                                  : "通过飞书 Webhook 推送到群聊"}
                            </small>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className={styles.fieldBlock}>
                  <label className={styles.field}>
                    <span>收件邮箱</span>
                    <input
                      type="email"
                      inputMode="email"
                      placeholder="you@example.com"
                      value={prefs.email}
                      onChange={(event) => patchPref("email", event.target.value)}
                      autoComplete="email"
                    />
                    <small className={styles.helperText}>仅保存用于投递与退订匹配；选择邮件渠道时需要填写。</small>
                  </label>

                  <div className={styles.dndGrid}>
                    <label className={styles.field}>
                      <span>免打扰开始</span>
                      <input
                        type="time"
                        value={prefs.dndStart}
                        onChange={(event) => patchPref("dndStart", event.target.value)}
                      />
                    </label>
                    <span className={styles.dndDash} aria-hidden="true">
                      →
                    </span>
                    <label className={styles.field}>
                      <span>免打扰结束</span>
                      <input
                        type="time"
                        value={prefs.dndEnd}
                        onChange={(event) => patchPref("dndEnd", event.target.value)}
                      />
                    </label>
                  </div>
                  <p className={styles.helperText}>跨午夜的时段会自动识别，例如 22:30 → 08:00。免打扰期间不发送实时提醒。</p>
                </div>
              </div>

              <div className={`${styles.pausePanel} ${prefs.paused ? styles.pausePanelActive : ""}`}>
                <button
                  type="button"
                  role="switch"
                  disabled={!hydrated}
                  aria-checked={prefs.paused}
                  className={`${styles.toggleButton} ${prefs.paused ? styles.toggleOn : ""}`}
                  onClick={() => patchPref("paused", !prefs.paused)}
                >
                  <span className={styles.toggleTrack} aria-hidden="true">
                    <span className={styles.toggleThumb} />
                  </span>
                  <span className={styles.toggleCopy}>
                    <strong>{prefs.paused ? "所有推送已暂停" : "暂停所有推送"}</strong>
                    <small>
                      {prefs.paused
                        ? "日报与实时提醒都不会发出，直到你关闭此开关。"
                        : "临时休息时打开；不删除你的关注方向和历史反馈。"}
                    </small>
                  </span>
                </button>
              </div>
            </div>
          </section>

          <section id="settings-integrations" className={styles.card} aria-labelledby={`${idPrefix}-integrations-title`}>
            <header className={styles.sectionHeader}>
              <span className={`${styles.sectionIcon} ${styles.iconTeal}`} aria-hidden="true">
                <ShieldCheck size={20} />
              </span>
              <div>
                <p className={styles.sectionKicker}>03 / 集成与安全</p>
                <h2 id={`${idPrefix}-integrations-title`}>连接你自己的模型、采集与投递服务</h2>
                <p>未配置的服务会明确回退到规则摘要、示例数据或站内渠道，不会假装已经调用外部 API。</p>
              </div>
            </header>

            <div className={styles.sectionBody}>
              <IntegrationPanel initialStatuses={initial.integrations} onNotify={notify} />
            </div>
          </section>

          <section id="settings-runtime" className={styles.card} aria-labelledby={`${idPrefix}-runtime-title`}>
            <header className={styles.sectionHeader}>
              <span className={`${styles.sectionIcon} ${styles.iconCoral}`} aria-hidden="true">
                <SlidersHorizontal size={20} />
              </span>
              <div>
                <p className={styles.sectionKicker}>04 / 运行与演示</p>
                <h2 id={`${idPrefix}-runtime-title`}>全局运行参数</h2>
                <p>Demo Mode 控制是否使用本地示例快照；实时阈值控制重大事件触发推送的最低分数。仅管理员可修改。</p>
              </div>
            </header>

            <div className={styles.sectionBody}>
              <div className={styles.runtimeGrid}>
                <div className={`${styles.runtimeOption} ${runtime.demoMode ? styles.runtimeOptionOn : ""}`}>
                  <div className={styles.runtimeOptionHead}>
                    <div>
                      <span className={styles.fieldLabel}>Demo Mode</span>
                      <p className={styles.helperText}>
                        {runtime.demoMode
                          ? "已开启：采集、日报与渠道投递使用示例快照，不访问外部网络。"
                          : "已关闭：后续运行会访问已启用的真实信源与已配置的投递渠道。"}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      disabled={!hydrated}
                      aria-checked={runtime.demoMode}
                      aria-label="Demo Mode"
                      className={`${styles.togglePill} ${runtime.demoMode ? styles.togglePillOn : ""}`}
                      onClick={() => {
                        setRuntime((previous) => ({ ...previous, demoMode: !previous.demoMode }));
                        setRuntimeMessage(null);
                      }}
                    >
                      <span className={styles.togglePillThumb} />
                    </button>
                  </div>
                  <span className={`${styles.modeBanner} ${runtime.demoMode ? styles.modeBannerOn : ""}`}>
                    <span aria-hidden="true" />
                    {runtime.demoMode ? "DEMO · 不访问外网" : "LIVE · 使用真实服务"}
                  </span>
                </div>

                <div className={styles.thresholdPanel}>
                  <div className={styles.readingHead}>
                    <div>
                      <label className={styles.fieldLabel} htmlFor={`${idPrefix}-threshold`}>
                        实时推送阈值
                      </label>
                      <p className={styles.helperText}>当重大事件的最终评分达到或超过该值时，且投递模式包含实时提醒，才会触发推送。</p>
                    </div>
                    <output className={styles.minutesOutput} htmlFor={`${idPrefix}-threshold`}>
                      {Math.round(runtime.realtimeThreshold)}
                      <small>分</small>
                    </output>
                  </div>
                  <input
                    id={`${idPrefix}-threshold`}
                    className={styles.range}
                    type="range"
                    min={50}
                    max={100}
                    step={1}
                    value={runtime.realtimeThreshold}
                    onChange={(event) => {
                      setRuntime((previous) => ({ ...previous, realtimeThreshold: Number(event.target.value) }));
                      setRuntimeMessage(null);
                    }}
                  />
                  <div className={styles.rangeScale} aria-hidden="true">
                    <span>50 · 更敏感</span>
                    <span>82 · 推荐</span>
                    <span>100 · 只推最高分</span>
                  </div>
                </div>
              </div>

              {runtime.demoMode !== savedRuntime.demoMode ? (
                <p className={styles.unsavedNotice}>Demo Mode 有更改，点击右侧按钮保存后才会切换运行方式。</p>
              ) : null}

              {runtimeMessage ? (
                <div
                  className={`${styles.pageMessage} ${
                    runtimeMessage.tone === "error"
                      ? styles.pageMessageError
                      : runtimeMessage.tone === "success"
                        ? styles.pageMessageSuccess
                        : styles.pageMessageInfo
                  }`}
                  role={runtimeMessage.tone === "error" ? "alert" : "status"}
                  aria-live="polite"
                >
                  {runtimeMessage.text}
                </div>
              ) : null}

              <div className={styles.runtimeFooter}>
                <Link href="/admin" className={styles.textLink}>
                  前往管理控制台查看运行日志与内容审核
                  <ChevronRight size={15} aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  className={styles.secondaryPrimary}
                  onClick={() => void saveRuntimeSettings()}
                  disabled={savingRuntime}
                >
                  {savingRuntime ? <span className={styles.spinner} aria-hidden="true" /> : null}
                  {savingRuntime ? "正在应用…" : runtimeDirty ? "应用运行参数" : "重新保存运行参数"}
                </button>
              </div>
            </div>
          </section>

          <footer className={styles.footer}>
            <span>设置只影响后续生成的简报与推送；历史日报保持原样。</span>
            {preferencesDirty ? (
              <button
                type="button"
                className={styles.footerSave}
                onClick={() => void savePreferences()}
                disabled={savingPrefs || !hydrated}
              >
                <Save size={15} aria-hidden="true" />
                {savingPrefs ? "保存中…" : "保存偏好"}
              </button>
            ) : (
              <span className={styles.footerSaved} role="status">
                <Check size={14} aria-hidden="true" />
                偏好已同步
              </span>
            )}
          </footer>
        </div>
      </div>

      {toast ? (
        <div className={`${styles.toast} ${styles[`toast_${toast.tone}`]}`} role="status" aria-live="polite">
          <span className={styles.toastIcon} aria-hidden="true">
            {toast.tone === "error" ? <X size={15} /> : toast.tone === "success" ? <Check size={15} /> : <Bell size={15} />}
          </span>
          <span>{toast.message}</span>
          <button type="button" className={styles.toastClose} onClick={() => setToast(null)} aria-label="关闭提示">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
