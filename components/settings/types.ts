import type { PreferencePayload } from "@/lib/types";

export type IntegrationProvider = "LLM" | "GITHUB" | "RESEND" | "FEISHU";
export type IntegrationSource = "settings" | "env" | "none";

export interface IntegrationStatus {
  configured: boolean;
  source: IntegrationSource;
  hint: string;
  baseUrl?: string;
  model?: string;
  from?: string;
}

export type IntegrationStatusMap = Record<IntegrationProvider, IntegrationStatus>;

export type SettingsPreferences = Omit<PreferencePayload, "onboardingComplete"> & {
  onboardingComplete: boolean;
};

export interface SettingsInitialData {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
  };
  preferences: SettingsPreferences;
  integrations: IntegrationStatusMap;
  app: {
    demoMode: boolean;
    realtimeThreshold: number;
  };
}
