export interface AdminOverview {
  totalSources: number;
  enabledSources: number;
  rawItems: number;
  clusters: number;
  duplicateClusters: number;
  pendingContent: number;
  publishedContent: number;
  projectProfiles: number;
  pushRecords: number;
}

export interface AdminSourceRun {
  id: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  fetched: number;
  created: number;
  clustered: number;
  skipped: number;
  error: string | null;
}

export interface AdminSource {
  id: string;
  name: string;
  slug: string;
  type: string;
  endpoint: string;
  category: string;
  trustWeight: number;
  enabled: boolean;
  fetchIntervalMinutes: number;
  isOfficial: boolean;
  isDemo: boolean;
  notes: string;
  lastFetchedAt: string | null;
  rawItemCount: number;
  runCount: number;
  latestRun: AdminSourceRun | null;
}

export interface AdminRawItem {
  id: string;
  title: string;
  url: string;
  excerpt: string;
  author: string | null;
  publishedAt: string;
  sourceId: string;
  sourceName: string;
  isOfficial: boolean;
}

export interface AdminCluster {
  id: string;
  canonicalTitle: string;
  canonicalUrl: string;
  sourceCount: number;
  confidence: string;
  status: string;
  firstSeenAt: string;
  lastSeenAt: string;
  contentId: string | null;
  contentTitle: string | null;
  rawItems: AdminRawItem[];
}

export interface AdminPendingContent {
  id: string;
  type: string;
  title: string;
  oneLine: string;
  whyImportant: string;
  impact: string;
  summary: string;
  reviewNote: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  credibility: string;
  difficulty: string;
  status: string;
  hidden: boolean;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminProject {
  id: string;
  contentId: string;
  contentTitle: string;
  contentStatus: string;
  repoFullName: string;
  repoUrl: string;
  stars: number;
  growth7d: number;
  forks: number;
  language: string | null;
  license: string;
  archived: boolean;
  topics: string[];
  docsScore: number;
  activityScore: number;
  utilityScore: number;
  healthScore: number;
  rankScore: number;
  hasExamples: boolean;
  hasInstall: boolean;
  hasLicense: boolean;
  pushedAt: string | null;
  capturedAt: string;
}

export interface AdminPushRecord {
  id: string;
  channel: string;
  kind: string;
  status: string;
  recipientMasked: string | null;
  providerId: string | null;
  error: string | null;
  sentAt: string | null;
  createdAt: string;
  userName: string;
  userEmail: string;
  contentTitle: string | null;
  digestTitle: string | null;
  digestDate: string | null;
}

export interface AdminRuntimeSettings {
  demoMode: boolean;
  realtimeThreshold: number;
  lastCollectAt: string | null;
  lastDigestAt: string | null;
  dailyOneLine: string;
  projectCriteria: Record<string, unknown> | null;
}

export interface AdminInitialData {
  overview: AdminOverview;
  sources: AdminSource[];
  duplicateClusters: AdminCluster[];
  pendingContent: AdminPendingContent[];
  projects: AdminProject[];
  pushRecords: AdminPushRecord[];
  settings: AdminRuntimeSettings;
  timezone: string;
}
