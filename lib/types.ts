export const CONTENT_TYPE_LABELS: Record<string, string> = {
  EVENT: "大事",
  PROJECT: "项目",
  TIP: "技巧",
};

export const CREDIBILITY_LABELS: Record<string, string> = {
  CONFIRMED: "已确认",
  CREDIBLE: "较可信",
  UNCONFIRMED: "待确认",
  OPINION: "观点推测",
};

export const DIFFICULTY_LABELS: Record<string, string> = {
  BEGINNER: "入门",
  INTERMEDIATE: "有基础",
  ADVANCED: "进阶",
};

export const LEVEL_LABELS: Record<string, string> = {
  BEGINNER: "入门",
  INTERMEDIATE: "有基础",
  ADVANCED: "进阶",
};

export const DELIVERY_MODE_LABELS: Record<string, string> = {
  DIGEST: "仅每日简报",
  REALTIME: "仅重大事件实时推送",
  BOTH: "每日简报 + 实时推送",
};

export const CHANNEL_LABELS: Record<string, string> = {
  inapp: "站内通知",
  email: "邮件日报",
  feishu: "飞书机器人",
};

export const TOPIC_OPTIONS = [
  "大模型",
  "Agent",
  "多模态",
  "编程",
  "开源项目",
  "产品设计",
  "商业应用",
  "RAG",
  "AI 安全",
  "办公效率",
];

export const EXPLAIN_DEPTH_OPTIONS = [
  { value: "BASIC", label: "更基础", hint: "补足背景，少用术语" },
  { value: "BALANCED", label: "均衡", hint: "事实、影响与行动并重" },
  { value: "DEEP", label: "更深入", hint: "增加技术细节与边界条件" },
  { value: "PRACTICAL", label: "更实战", hint: "优先步骤、模板与练习" },
];

export type DigestSection = "MUST_READ" | "EVENT" | "PROJECT" | "TIP";

export interface TipDetails {
  scenario?: string;
  steps?: string[];
  promptExample?: string;
  expectedOutcome?: string;
  pitfalls?: string[];
  practice?: string;
  minutes?: number;
  [key: string]: unknown;
}

export interface ProjectQuickStart {
  title: string;
  detail: string;
  command?: string;
}

export interface SourceConfig {
  query?: string;
  sort?: string;
  maxItems?: number;
  tags?: string[];
  [key: string]: unknown;
}

export interface PreferencePayload {
  topics: string[];
  level: string;
  typeRatios: { EVENT: number; PROJECT: number; TIP: number };
  readingMinutes: number;
  timezone: string;
  digestTime: string;
  frequency: string;
  deliveryMode: string;
  channels: string[];
  email: string;
  dndStart: string;
  dndEnd: string;
  paused: boolean;
  explainDepth: string;
  lessNews: boolean;
  onboardingComplete?: boolean;
}

export const CONFIG_KEYS = {
  demoMode: "demoMode",
  lastCollectAt: "lastCollectAt",
  lastDigestAt: "lastDigestAt",
  dailyOneLine: "dailyOneLine",
} as const;
