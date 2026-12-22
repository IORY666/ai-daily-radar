export interface ContentEvidenceRaw {
  id: string;
  sourceName: string;
  title: string;
  url: string;
  excerpt: string;
  publishedAtIso: string;
  publishedLabel: string;
  isOfficial: boolean;
  isDemo: boolean;
}

export interface ContentFact {
  label: string;
  value: string;
}

export interface EventDetailData {
  rawItems: ContentEvidenceRaw[];
  caveat: string | null;
  evidence: string[];
  facts: ContentFact[];
}

export interface ProjectQuickStep {
  title: string;
  detail: string;
  command?: string;
}

export interface ProjectDetailData {
  repoFullName: string;
  repoUrl: string;
  stars: number;
  growth7d: number;
  forks: number;
  language: string | null;
  license: string;
  pushedAtLabel: string;
  archived: boolean;
  useCases: string;
  benefit: string;
  audience: string;
  prerequisites: string;
  risks: string;
  quickStart: ProjectQuickStep[];
  docsScore: number;
  activityScore: number;
  utilityScore: number;
  healthScore: number;
  rankScore: number;
  capturedAtLabel: string;
  difficultyLabel: string;
}

export interface TipDetailData {
  scenario: string | null;
  steps: string[];
  promptExample: string | null;
  expectedOutcome: string | null;
  pitfalls: string[];
  practice: string | null;
  minutes: number | null;
  fallbackMinutes: number;
}

export interface SourceTrustEntry {
  name: string;
  isOfficial: boolean;
  isDemo: boolean;
}

export interface SourceTrustData {
  sourceCount: number;
  entries: SourceTrustEntry[];
  credibilityLabel: string;
  averageTrustPercent: number;
  isDemo: boolean;
}

export interface RelatedContentData {
  id: string;
  typeLabel: string;
  contentType: string;
  title: string;
  readingMinutes: number;
  reason: string;
  isDemo: boolean;
}
