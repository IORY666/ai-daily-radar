export interface CardActionState {
  read: boolean;
  saved: boolean;
  readLater: boolean;
  hidden: boolean;
}

export interface BaseCardView {
  id: string;
  contentType: string;
  typeLabel: string;
  title: string;
  oneLine: string;
  whyImportant: string;
  sourceName: string;
  sourceUrl: string;
  tags: string[];
  credibility: string;
  credibilityLabel: string;
  readingMinutes: number;
  publishedLabel: string;
  isDemo: boolean;
  reason: string;
  initial: CardActionState;
}

export interface MustReadCardView extends BaseCardView {
  kind: "must";
}

export interface EventCardView extends BaseCardView {
  kind: "event";
  evidence: string[];
  caveat: string | null;
}

export interface ProjectCardView extends BaseCardView {
  kind: "project";
  difficultyLabel: string;
  project: {
    repoFullName: string;
    repoUrl: string;
    stars: number;
    growth7d: number;
    language: string | null;
    license: string;
    quickStartCount: number;
    risk: string;
    useCases: string;
    benefit: string;
    audience: string;
    healthScore: number;
  } | null;
}

export interface TipCardView extends BaseCardView {
  kind: "tip";
  difficultyLabel: string;
  tip: {
    scenario: string | null;
    steps: string[];
    promptExample: string | null;
    expectedOutcome: string | null;
    minutes: number | null;
  };
}

export interface DigestSectionsView {
  mustRead: MustReadCardView[];
  events: EventCardView[];
  projects: ProjectCardView[];
  tips: TipCardView[];
}

export interface SourceSummary {
  name: string;
  count: number;
}
