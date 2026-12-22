export interface OnboardingInitial {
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
}
