import { describe, expect, it } from "vitest";
import { isSourceDue } from "@/lib/source-schedule";

describe("source fetch scheduling", () => {
  const now = new Date("2026-12-22T12:00:00Z");

  it("collects a source that has never been fetched", () => {
    expect(isSourceDue({ lastFetchedAt: null, fetchIntervalMinutes: 120 }, now)).toBe(true);
  });

  it("defers sources inside their fetch interval", () => {
    expect(isSourceDue({ lastFetchedAt: new Date("2026-12-22T11:00:00Z"), fetchIntervalMinutes: 120 }, now)).toBe(false);
    expect(isSourceDue({ lastFetchedAt: new Date("2026-12-22T10:00:00Z"), fetchIntervalMinutes: 120 }, now)).toBe(true);
  });

  it("never lets a non-positive interval spin without delay", () => {
    expect(isSourceDue({ lastFetchedAt: new Date("2026-12-22T11:59:30Z"), fetchIntervalMinutes: 0 }, now)).toBe(false);
    expect(isSourceDue({ lastFetchedAt: new Date("2026-12-22T11:58:59Z"), fetchIntervalMinutes: 0 }, now)).toBe(true);
  });
});
