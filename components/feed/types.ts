import type { ContentActionState } from "@/components/content/action-utils";

export type FeedType = "ALL" | "EVENT" | "PROJECT" | "TIP";
export type FeedDifficulty = "ALL" | "BEGINNER" | "INTERMEDIATE" | "ADVANCED";
export type FeedTime = "ALL" | "24H" | "7D" | "30D";
export type FeedSort = "SCORE" | "NEWEST";

export interface FeedFilters {
  q: string;
  type: FeedType;
  tag: string;
  source: string;
  difficulty: FeedDifficulty;
  time: FeedTime;
  sort: FeedSort;
}

export interface FeedProjectData {
  repoFullName: string;
  stars: number;
  growth7d: number;
  forks: number;
  language: string | null;
  license: string;
  archived: boolean;
}

export interface FeedItemData {
  id: string;
  contentType: "EVENT" | "PROJECT" | "TIP" | string;
  typeLabel: string;
  title: string;
  originalTitle: string | null;
  oneLine: string;
  whyImportant: string;
  sourceName: string;
  credibility: string;
  credibilityLabel: string;
  difficulty: string;
  difficultyLabel: string;
  readingMinutes: number;
  tags: string[];
  publishedAtIso: string;
  publishedLabel: string;
  relativeLabel: string;
  finalScore: number;
  isDemo: boolean;
  state: ContentActionState;
  project: FeedProjectData | null;
}
