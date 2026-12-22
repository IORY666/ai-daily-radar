"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  Brain,
  Check,
  Clock,
  Mail,
  Send,
  Sparkles,
  Target,
  Wrench,
} from "lucide-react";
import { CHANNEL_LABELS, LEVEL_LABELS, TOPIC_OPTIONS } from "@/lib/types";
import type { OnboardingInitial } from "./types";
import { useHydrated } from "@/lib/use-hydrated";
import styles from "./OnboardingWizard.module.css";

const TOPIC_HINTS: Record<string, string> = {
  大模型: "模型能力、训练与推理进展",
  Agent: "工具调用、工作流与任务评测",
  多模态: "图像、视频、语音与跨模态理解",
  编程: "代码生成、开发工具与工程实践",
  开源项目: "值得试跑的新仓库与生态变化",
  产品设计: "交互、增长与 AI 原生产品",
  商业应用: "落地案例、定价与成本结构",
  RAG: "检索、知识库与效果评测",
  "AI 安全": "对齐、隐私、合规与风险",
  办公效率: "文档、协作与重复任务自动化",
};

const LEVEL_OPTIONS = [
  {
    value: "BEGINNER",
    title: LEVEL_LABELS.BEGINNER,
    icon: BookOpen,
    description: "刚开始使用 AI 工具，希望先把概念和场景弄明白。",
    bullets: ["少用术语，先补背景", "重要变化配一个具体例子", "从小练习和避坑清单开始"],
  },
  {
    value: "INTERMEDIATE",
    title: LEVEL_LABELS.INTERMEDIATE,
    icon: Wrench,
    description: "已经日常使用 AI 工具，想把方法稳定地用进工作流。",
    bullets: ["事实、影响与行动并重", "给出可复用的步骤与模板", "标注适用边界与常见失败"],
  },
  {
    value: "ADVANCED",
    title: LEVEL_LABELS.ADVANCED,
    icon: Brain,
    description: "熟悉模型与工程实践，想更快抓住技术变化和关键约束。",
    bullets: ["增加架构、评测与成本细节", "补充限制条件与取舍", "优先高信息密度的原始来源"],
  },
] as const;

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

const STEPS = [
  { number: 1, label: "关注方向", hint: "你想追踪什么" },
  { number: 2, label: "当前水平", hint: "决定解释方式" },
  { number: 3, label: "推送节奏", hint: "决定何时收到" },
] as const;

const STEP_COPY = {
  1: {
    kicker: "STEP 01 / TOPICS",
    title: "先告诉我们，哪些变化值得你留意？",
    description: "可以多选，至少选择一个方向。我们会用这些方向校准候选内容的排序，但不会屏蔽其他领域的偶发重要变化。",
  },
  2: {
    kicker: "STEP 02 / LEVEL",
    title: "你希望内容按哪种深度来解释？",
    description: "水平只影响术语密度、背景补充与行动建议，不会限制你能看到的主题范围。之后可以随时在设置里调整。",
  },
  3: {
    kicker: "STEP 03 / RHYTHM",
    title: "把每日简报放进你的日常节奏",
    description: "选择期望的送达时间、阅读预算与渠道。偏好保存后立即生效；你可以在设置里添加邮件或飞书集成。",
  },
} as const;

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
          : `保存失败（HTTP ${response.status}）`;
    throw new Error(message);
  }
}

function clampMinutes(value: number) {
  if (!Number.isFinite(value)) return 15;
  return Math.min(60, Math.max(5, Math.round(value / 5) * 5));
}

export default function OnboardingWizard({ initial }: { initial: OnboardingInitial }) {
  const router = useRouter();
  const idPrefix = useId();
  const redirectTimer = useRef<number | null>(null);

  const initialTopics = initial.topics.filter((topic) => TOPIC_OPTIONS.includes(topic));
  const initialChannels = initial.channels.filter((channel) => channel in CHANNEL_LABELS);

  const [topics, setTopics] = useState<string[]>(initialTopics);
  const [level, setLevel] = useState<string>(
    LEVEL_OPTIONS.some((option) => option.value === initial.level) ? initial.level : "INTERMEDIATE",
  );
  const [digestTime, setDigestTime] = useState(initial.digestTime || "09:00");
  const [readingMinutes, setReadingMinutes] = useState(clampMinutes(initial.readingMinutes));
  const [timezone, setTimezone] = useState(initial.timezone || "Asia/Shanghai");
  const [channels, setChannels] = useState<string[]>(initialChannels.length ? initialChannels : ["inapp"]);
  const [email, setEmail] = useState(initial.email || "");
  const hydrated = useHydrated();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [phase, setPhase] = useState<"form" | "done">("form");
  const [topicError, setTopicError] = useState("");
  const [channelError, setChannelError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return () => {
      if (redirectTimer.current !== null) window.clearTimeout(redirectTimer.current);
    };
  }, []);

  function toggleTopic(topic: string) {
    setTopics((previous) => {
      const next = previous.includes(topic)
        ? previous.filter((item) => item !== topic)
        : [...previous, topic];
      if (next.length) setTopicError("");
      return next;
    });
  }

  function chooseRecommended() {
    setTopics(["大模型", "Agent", "编程"]);
    setTopicError("");
  }

  function toggleChannel(channel: string) {
    setChannels((previous) => {
      const next = previous.includes(channel)
        ? previous.filter((item) => item !== channel)
        : [...previous, channel];
      if (next.length) setChannelError("");
      return next;
    });
  }

  function goBack() {
    if (step === 1 || submitting) return;
    setSubmitError("");
    setChannelError("");
    setStep((previous) => (previous === 3 ? 2 : 1));
  }

  function goHome() {
    if (redirectTimer.current !== null) {
      window.clearTimeout(redirectTimer.current);
      redirectTimer.current = null;
    }
    router.push("/");
  }

  async function finishOnboarding() {
    if (!topics.length) {
      setStep(1);
      setTopicError("请至少选择一个关注方向，再完成设置。");
      return;
    }
    if (!channels.length) {
      setChannelError("请至少保留一个投递渠道。");
      return;
    }
    if (channels.includes("email") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setChannelError("已选择邮件渠道，请填写有效的收件邮箱。");
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    const payload = {
      topics,
      level,
      typeRatios: initial.typeRatios,
      readingMinutes,
      timezone,
      digestTime: digestTime || "09:00",
      frequency: initial.frequency,
      deliveryMode: initial.deliveryMode,
      channels,
      email: email.trim(),
      dndStart: initial.dndStart,
      dndEnd: initial.dndEnd,
      paused: initial.paused,
      explainDepth: initial.explainDepth,
      lessNews: initial.lessNews,
      onboardingComplete: true,
    };

    try {
      const response = await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      await readOkResponse(response);
      setPhase("done");
      redirectTimer.current = window.setTimeout(() => {
        redirectTimer.current = null;
        router.push("/");
      }, 1100);
    } catch (error) {
      setSubmitError(error instanceof Error && error.message ? error.message : "保存设置失败，请稍后重试。");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (step === 1) {
      if (!topics.length) {
        setTopicError("请至少选择一个关注方向，雷达才知道从哪里开始。");
        return;
      }
      setTopicError("");
      setStep(2);
      return;
    }
    if (step === 2) {
      setStep(3);
      return;
    }
    await finishOnboarding();
  }

  const copy = STEP_COPY[step];
  const selectedLevel = LEVEL_OPTIONS.find((option) => option.value === level) ?? LEVEL_OPTIONS[1];
  const timezoneLabel =
    TIMEZONE_OPTIONS.find((option) => option.value === timezone)?.label ?? timezone;
  const selectedChannelLabel = channels.map((channel) => CHANNEL_LABELS[channel] ?? channel).join("、") || "尚未选择";

  return (
    <main className={styles.page}>
      <div className={styles.pattern} aria-hidden="true" />

      <div className={styles.shell}>
        <header className={styles.topbar}>
          <Link href="/" className={styles.brand} aria-label="AI 每日雷达首页">
            <span className={styles.brandMark} aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span className={styles.brandCopy}>
              <strong>AI Pulse</strong>
              <small>AI 每日雷达</small>
            </span>
          </Link>
          <span className={styles.topMeta}>
            {phase === "done" ? "设置完成" : `第 ${step} 步 / 共 3 步`}
          </span>
        </header>

        {phase === "done" ? (
          <section className={styles.doneCard} role="status" aria-live="polite">
            <div className={styles.doneOrbit} aria-hidden="true">
              <span className={styles.orbitRing} />
              <span className={styles.orbitDot} />
              <span className={styles.doneCheck}>
                <Check size={30} strokeWidth={2.6} />
              </span>
            </div>
            <p className={styles.kicker}>RADAR CALIBRATED</p>
            <h1>雷达已按你的节奏校准</h1>
            <p className={styles.doneLead}>
              偏好已写入服务端。雷达会从你关注的方向开始筛选，并用“{selectedLevel.title}”的深度组织解读。
            </p>

            <div className={styles.doneSummary}>
              <div>
                <span>关注方向</span>
                <strong>{topics.length} 个</strong>
              </div>
              <div>
                <span>解读水平</span>
                <strong>{selectedLevel.title}</strong>
              </div>
              <div>
                <span>每日节奏</span>
                <strong>
                  {digestTime} · {readingMinutes} 分钟
                </strong>
              </div>
              <div>
                <span>投递渠道</span>
                <strong>{selectedChannelLabel}</strong>
              </div>
            </div>

            <div className={styles.doneTopics}>
              {topics.map((topic) => (
                <span key={topic}>
                  <Check size={11} strokeWidth={3} aria-hidden="true" />
                  {topic}
                </span>
              ))}
            </div>

            <p className={styles.redirectNote}>
              <span className={styles.spinner} aria-hidden="true" />
              正在进入今日雷达…
            </p>
            <button type="button" className={styles.primaryButton} onClick={goHome}>
              立即进入
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </section>
        ) : (
          <>
            <div className={styles.stepper} aria-label={`引导进度：第 ${step} 步，共 3 步`}>
              <div className={styles.stepperRail} aria-hidden="true">
                <span style={{ width: `${((step - 1) / 2) * 100}%` }} />
              </div>
              {STEPS.map((item) => {
                const state = item.number < step ? "complete" : item.number === step ? "current" : "upcoming";
                return (
                  <div
                    key={item.number}
                    className={`${styles.stepItem} ${styles[`step_${state}`]}`}
                    aria-current={state === "current" ? "step" : undefined}
                  >
                    <span className={styles.stepDot} aria-hidden="true">
                      {state === "complete" ? <Check size={13} strokeWidth={3} /> : item.number}
                    </span>
                    <span className={styles.stepCopy}>
                      <strong>{item.label}</strong>
                      <small>{item.hint}</small>
                    </span>
                  </div>
                );
              })}
            </div>

            <section className={styles.wizardCard} aria-labelledby={`${idPrefix}-step-title`}>
              <form className={styles.wizardForm} onSubmit={handleFormSubmit} noValidate>
                <div className={styles.stepContent} key={step}>
                  <header className={styles.stepHeader}>
                    <p className={styles.kicker}>{copy.kicker}</p>
                    <h1 id={`${idPrefix}-step-title`}>{copy.title}</h1>
                    <p>{copy.description}</p>
                  </header>

                  {step === 1 ? (
                    <>
                      <div className={styles.topicToolbar}>
                        <div className={styles.topicCount}>
                          <Target size={15} aria-hidden="true" />
                          已选 <strong>{topics.length}</strong> 个方向
                        </div>
                        <button type="button" className={styles.recommendButton} onClick={chooseRecommended}>
                          <Sparkles size={14} aria-hidden="true" />
                          先选推荐 3 项
                        </button>
                      </div>

                      <div
                        className={styles.topicGrid}
                        role="group"
                        aria-label="关注方向多选"
                        aria-describedby={topicError ? `${idPrefix}-topic-error` : undefined}
                      >
                        {TOPIC_OPTIONS.map((topic, index) => {
                          const selected = topics.includes(topic);
                          return (
                            <button
                              key={topic}
                              type="button"
                              role="checkbox"
                              aria-checked={selected}
                              className={`${styles.topicCard} ${selected ? styles.topicCardSelected : ""}`}
                              onClick={() => toggleTopic(topic)}
                            >
                              <span className={styles.topicTopLine}>
                                <span className={styles.topicIndex}>{String(index + 1).padStart(2, "0")}</span>
                                <span className={styles.topicCheck} aria-hidden="true">
                                  {selected ? <Check size={13} strokeWidth={3} /> : null}
                                </span>
                              </span>
                              <strong>{topic}</strong>
                              <small>{TOPIC_HINTS[topic]}</small>
                            </button>
                          );
                        })}
                      </div>

                      {topicError ? (
                        <p id={`${idPrefix}-topic-error`} className={styles.errorInline} role="alert">
                          <AlertTriangle size={15} aria-hidden="true" />
                          {topicError}
                        </p>
                      ) : null}
                    </>
                  ) : null}

                  {step === 2 ? (
                    <div className={styles.levelGrid} role="radiogroup" aria-label="当前水平">
                      {LEVEL_OPTIONS.map((option) => {
                        const Icon = option.icon;
                        const selected = level === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            className={`${styles.levelCard} ${selected ? styles.levelCardSelected : ""}`}
                            onClick={() => setLevel(option.value)}
                          >
                            <span className={styles.levelIcon} aria-hidden="true">
                              <Icon size={21} />
                            </span>
                            <span className={styles.levelContent}>
                              <span className={styles.levelTitle}>
                                <strong>{option.title}</strong>
                                <span className={styles.radioIndicator} aria-hidden="true">
                                  {selected ? <span /> : null}
                                </span>
                              </span>
                              <span className={styles.levelDescription}>{option.description}</span>
                              <span className={styles.levelBullets}>
                                {option.bullets.map((bullet) => (
                                  <span key={bullet}>
                                    <Check size={12} strokeWidth={2.8} aria-hidden="true" />
                                    {bullet}
                                  </span>
                                ))}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : null}

                  {step === 3 ? (
                    <>
                      <div className={styles.deliveryGrid}>
                        <label className={styles.field}>
                          <span>日报送达时间</span>
                          <span className={styles.inputWithIcon}>
                            <Clock size={16} aria-hidden="true" />
                            <input
                              type="time"
                              value={digestTime}
                              onChange={(event) => setDigestTime(event.target.value)}
                              required
                            />
                          </span>
                          <small>按你选择的时区每天生成并发送。</small>
                        </label>

                        <label className={styles.field}>
                          <span>所在时区</span>
                          <span className={styles.selectWrap}>
                            <select value={timezone} onChange={(event) => setTimezone(event.target.value)}>
                              {TIMEZONE_OPTIONS.some((option) => option.value === timezone) ? null : (
                                <option value={timezone}>{timezone}</option>
                              )}
                              {TIMEZONE_OPTIONS.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </span>
                          <small>用于计算日报日期、免打扰时段与实时提醒。</small>
                        </label>

                        <div className={`${styles.field} ${styles.deliveryWide}`}>
                          <div className={styles.budgetHead}>
                            <div>
                              <span className={styles.fieldLabel}>
                                <BookOpen size={14} aria-hidden="true" />
                                每日阅读时长
                              </span>
                              <small>控制简报条数与解读长度，不制造未读压力。</small>
                            </div>
                            <output className={styles.budgetOutput} htmlFor={`${idPrefix}-reading-budget`}>
                              {readingMinutes}
                              <small>分钟</small>
                            </output>
                          </div>
                          <input
                            id={`${idPrefix}-reading-budget`}
                            className={styles.range}
                            type="range"
                            min={5}
                            max={60}
                            step={5}
                            value={readingMinutes}
                            onChange={(event) => setReadingMinutes(Number(event.target.value))}
                            aria-valuetext={`${readingMinutes} 分钟`}
                          />
                          <div className={styles.budgetPresets} role="group" aria-label="常用阅读时长">
                            {[5, 10, 15, 20, 30, 45].map((minutes) => (
                              <button
                                key={minutes}
                                type="button"
                                className={`${styles.presetButton} ${
                                  readingMinutes === minutes ? styles.presetButtonActive : ""
                                }`}
                                aria-pressed={readingMinutes === minutes}
                                onClick={() => setReadingMinutes(minutes)}
                              >
                                {minutes} 分钟
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <fieldset
                        className={styles.channelFieldset}
                        aria-describedby={channelError ? `${idPrefix}-channel-error` : undefined}
                      >
                        <legend>
                          <span>推送渠道</span>
                          <small>可多选，至少保留一个</small>
                        </legend>
                        <div className={styles.channelGrid}>
                          {Object.entries(CHANNEL_LABELS).map(([value, label]) => {
                            const selected = channels.includes(value);
                            const Icon = value === "email" ? Mail : value === "feishu" ? Send : Bell;
                            return (
                              <label
                                key={value}
                                className={`${styles.channelCard} ${selected ? styles.channelCardSelected : ""}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() => toggleChannel(value)}
                                />
                                <span className={styles.channelCheck} aria-hidden="true">
                                  {selected ? <Check size={13} strokeWidth={3} /> : null}
                                </span>
                                <span className={styles.channelIcon} aria-hidden="true">
                                  <Icon size={18} />
                                </span>
                                <span className={styles.channelCopy}>
                                  <strong>{label}</strong>
                                  <small>
                                    {value === "inapp"
                                      ? "在站内收件箱与未读提醒中查看"
                                      : value === "email"
                                        ? "通过已配置的 Resend 发送邮件"
                                        : "通过飞书机器人 Webhook 推送"}
                                  </small>
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      {channels.includes("email") ? (
                        <label className={`${styles.field} ${styles.emailField}`}>
                          <span>收件邮箱</span>
                          <span className={styles.inputWithIcon}>
                            <Mail size={16} aria-hidden="true" />
                            <input
                              type="email"
                              inputMode="email"
                              autoComplete="email"
                              placeholder="you@example.com"
                              value={email}
                              onChange={(event) => {
                                setEmail(event.target.value);
                                if (channelError) setChannelError("");
                              }}
                            />
                          </span>
                          <small>用于投递每日简报与生成退订链接，不会在浏览器本地存储。</small>
                        </label>
                      ) : null}

                      {channelError ? (
                        <p id={`${idPrefix}-channel-error`} className={styles.errorInline} role="alert">
                          <AlertTriangle size={15} aria-hidden="true" />
                          {channelError}
                        </p>
                      ) : null}

                      <div className={styles.planPreview}>
                        <span className={styles.planIcon} aria-hidden="true">
                          <Clock size={18} />
                        </span>
                        <div>
                          <small>你的默认节奏</small>
                          <strong>
                            每天 {digestTime || "09:00"} · {timezoneLabel.split(" · ")[0]} · 约 {readingMinutes} 分钟
                          </strong>
                          <p>投递到：{selectedChannelLabel}</p>
                        </div>
                        <span className={styles.planBadge}>可随时修改</span>
                      </div>
                    </>
                  ) : null}
                </div>

                {submitError ? (
                  <div className={styles.submitError} role="alert">
                    <AlertTriangle size={17} aria-hidden="true" />
                    <span>{submitError}</span>
                  </div>
                ) : null}

                <footer className={styles.wizardFooter}>
                  <button
                    type="button"
                    className={styles.secondaryButton}
                    onClick={goBack}
                    disabled={step === 1 || submitting}
                  >
                    <ArrowLeft size={15} aria-hidden="true" />
                    上一步
                  </button>

                  <span className={styles.footerHint}>
                    {step === 1
                      ? "至少选择 1 个方向"
                      : step === 2
                        ? "之后可随时在设置里调整"
                        : "完成后保存并进入今日雷达"}
                  </span>

                  <button type="submit" className={styles.primaryButton} disabled={submitting || !hydrated}>
                    {submitting ? <span className={styles.spinner} aria-hidden="true" /> : null}
                    {submitting ? "正在保存…" : step === 3 ? "完成设置" : "下一步"}
                    {submitting ? null : <ArrowRight size={16} aria-hidden="true" />}
                  </button>
                </footer>
              </form>
            </section>
          </>
        )}

        <p className={styles.pageFoot}>
          你的选择仅用于生成个性化简报与投递，不会保存在 localStorage；可随时在设置中修改。
        </p>
      </div>
    </main>
  );
}
