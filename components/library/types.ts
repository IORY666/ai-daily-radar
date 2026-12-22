import type { ContentActionState } from "@/components/content/action-utils";

export type LibraryTab = "saved" | "readLater" | "history";
export type LibraryTypeFilter = "ALL" | "EVENT" | "PROJECT" | "TIP";
export type LibrarySort = "UPDATED" | "READING_TIME" | "SCORE";

export interface LibraryProjectData {
  repoFullName: string;
  stars: number;
  growth7d: number;
  language: string | null;
  license: string;
}

export interface LibraryItemData {
  id: string;
  contentType: string;
  typeLabel: string;
  title: string;
  originalTitle: string | null;
  oneLine: string;
  whyImportant: string;
  sourceName: string;
  credibilityLabel: string;
  difficultyLabel: string;
  readingMinutes: number;
  tags: string[];
  publishedAtIso: string;
  publishedLabel: string;
  relativeLabel: string;
  finalScore: number;
  isDemo: boolean;
  state: ContentActionState;
  readProgress: number;
  stateUpdatedAtIso: string;
  project: LibraryProjectData | null;
}

export interface LibraryInitialData {
  initialTab: LibraryTab;
  items: LibraryItemData[];
  totalSaved: number;
  totalReadLater: number;
  totalRead: number;
  demoMode: boolean;
}
