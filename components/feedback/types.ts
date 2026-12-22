export const FEEDBACK_TYPE_LABELS: Record<string, string> = {
  VIEW: "浏览",
  OPEN: "打开",
  READ: "已读",
  FINISH: "读完",
  SAVE: "收藏",
  UNSAVE: "取消收藏",
  READ_LATER: "稍后读",
  REMOVE_LATER: "移出稍后读",
  NOT_INTERESTED: "不感兴趣",
  QUICK_SKIP: "快速跳过",
  RESTORE: "恢复",
  MORE_BASIC: "更基础",
  MORE_DEEP: "更深入",
  MORE_PRACTICAL: "更实战",
  LESS_NEWS: "少新闻",
  BALANCED: "恢复均衡",
};

export type ShiftFeedbackType =
  | "MORE_BASIC"
  | "MORE_DEEP"
  | "MORE_PRACTICAL"
  | "LESS_NEWS"
  | "BALANCED";

export interface FeedbackAffinityRow {
  name: string;
  value: number;
  selected: boolean;
  isTopic: boolean;
}

export interface FeedbackTypeAffinityRow {
  type: string;
  label: string;
  value: number;
}

export interface FeedbackRatio {
  EVENT: number;
  PROJECT: number;
  TIP: number;
}

export interface FeedbackHistoryItem {
  id: string;
  title: string;
  type: string;
  tags: string[];
  sourceName: string;
  read: boolean;
  saved: boolean;
  readLater: boolean;
  hidden: boolean;
  readProgress: number;
  readingMinutes: number;
  updatedAt: string;
}

export interface FeedbackSignalItem {
  id: string;
  type: string;
  typeLabel: string;
  value: number;
  createdAt: string;
  contentTitle: string | null;
  contentType: string | null;
  contentTypeLabel: string | null;
  tags: string[];
  note: string | null;
}

export interface FeedbackInitialData {
  user: {
    name: string;
    timezone: string;
    topics: string[];
    explainDepth: string;
    lessNews: boolean;
  };
  stats: {
    read: number;
    saved: number;
    readLater: number;
    notInterested: number;
    totalFeedback: number;
    totalStates: number;
  };
  profile: {
    positive: number;
    negative: number;
    tagRows: FeedbackAffinityRow[];
    typeAffinityRows: FeedbackTypeAffinityRow[];
  };
  ratios: FeedbackRatio;
  actualMix: FeedbackRatio;
  recentHistory: FeedbackHistoryItem[];
  recentSignals: FeedbackSignalItem[];
}
