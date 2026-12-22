import { describe, expect, it } from "vitest";
import {
  aggregateFeedbackSignals,
  calculateBaseScore,
  freshnessScore,
  personalizedScore,
  selectDigestSections,
  topicMatchScore,
  type PreferenceSignals,
  type RankableContent,
} from "@/lib/ranking";

const NOW = new Date("2026-12-22T12:00:00.000Z");
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

function makeContent(overrides: Partial<RankableContent> & { id: string }): RankableContent {
  return {
    type: "EVENT",
    tags: [],
    impactScore: 60,
    utilityScore: 60,
    trustScore: 60,
    completenessScore: 60,
    freshnessScore: 60,
    baseScore: 70,
    publishedAt: NOW,
    ...overrides,
    id: overrides.id,
  };
}

function makeSignals(overrides: Partial<PreferenceSignals> = {}): PreferenceSignals {
  return {
    topics: [],
    level: "INTERMEDIATE",
    typeRatios: { EVENT: 0.34, PROJECT: 0.33, TIP: 0.33 },
    explainDepth: "BALANCED",
    lessNews: false,
    ...overrides,
  };
}

describe("freshnessScore", () => {
  it("decays with age and clamps future or very old timestamps", () => {
    const fresh = freshnessScore(NOW, NOW);
    const threeDays = freshnessScore(hoursAgo(72), NOW);
    const tenDays = freshnessScore(hoursAgo(240), NOW);
    const ancient = freshnessScore(hoursAgo(2_000), NOW);
    const future = freshnessScore(new Date(NOW.getTime() + 3_600_000), NOW);

    expect(fresh).toBe(100);
    expect(threeDays).toBe(37);
    expect(tenDays).toBe(4);
    expect(ancient).toBe(0);
    expect(future).toBe(100);
    expect(fresh).toBeGreaterThan(threeDays);
    expect(threeDays).toBeGreaterThan(tenDays);
    expect(tenDays).toBeGreaterThan(ancient);
  });
});

describe("calculateBaseScore", () => {
  const baselineInput = {
    trustScore: 60,
    impactScore: 60,
    freshnessScore: 60,
    topicMatch: 60,
    sourceCount: 1,
    completenessScore: 60,
    utilityScore: 60,
  };

  it("uses the intended positive weights and is monotonic in every component", () => {
    const baseline = calculateBaseScore(baselineInput);
    expect(baseline).toBe(59.6);
    expect(calculateBaseScore({ ...baselineInput, topicMatch: undefined })).toBe(baseline);

    const higher = [
      { ...baselineInput, trustScore: 80 },
      { ...baselineInput, impactScore: 80 },
      { ...baselineInput, freshnessScore: 80 },
      { ...baselineInput, topicMatch: 80 },
      { ...baselineInput, sourceCount: 2 },
      { ...baselineInput, completenessScore: 80 },
      { ...baselineInput, utilityScore: 80 },
    ];
    for (const input of higher) {
      expect(calculateBaseScore(input)).toBeGreaterThan(baseline);
    }

    expect(calculateBaseScore({ ...baselineInput, trustScore: 80 })).toBe(62.6);
    expect(calculateBaseScore({ ...baselineInput, impactScore: 80 })).toBe(64.6);
    expect(calculateBaseScore({ ...baselineInput, freshnessScore: 80 })).toBe(62);
    expect(calculateBaseScore({ ...baselineInput, topicMatch: 80 })).toBe(63.6);
    expect(calculateBaseScore({ ...baselineInput, sourceCount: 2 })).toBeCloseTo(60.88, 2);
    expect(calculateBaseScore({ ...baselineInput, completenessScore: 80 })).toBe(61.6);
    expect(calculateBaseScore({ ...baselineInput, utilityScore: 80 })).toBe(61.6);

    // Impact has a larger weight than freshness: the same increase moves the score more.
    expect(calculateBaseScore({ ...baselineInput, impactScore: 80 })).toBeGreaterThan(
      calculateBaseScore({ ...baselineInput, freshnessScore: 80 }),
    );
  });
});

describe("topicMatchScore", () => {
  it("scores case-insensitive, partial topic matches against the user's topics", () => {
    expect(topicMatchScore(["RAG"], ["rag"])).toBe(100);
    expect(topicMatchScore(["Open Source AI", "RAG"], ["Open Source", "RAG", "Agent"])).toBe(78);
    expect(topicMatchScore(["图像生成"], ["RAG"])).toBe(34);
    expect(topicMatchScore(["RAG"], [])).toBe(60);
    expect(topicMatchScore(["Multi-Agent"], ["Agent"])).toBe(100);
  });
});

describe("aggregateFeedbackSignals", () => {
  it("rewards saved/finished tags and penalizes NOT_INTERESTED", () => {
    const result = aggregateFeedbackSignals(
      [
        { type: "SAVE", tags: ["RAG"], contentType: "PROJECT", createdAt: NOW },
        { type: "FINISH", tags: ["Agent"], contentType: "EVENT", createdAt: NOW },
        { type: "NOT_INTERESTED", tags: ["Crypto"], contentType: "EVENT", createdAt: NOW },
      ],
      NOW,
    );

    expect(result.positive).toBeCloseTo(2.2, 5);
    expect(result.negative).toBeCloseTo(1.6, 5);
    expect(result.tagAffinity.RAG).toBeCloseTo(1, 5);
    expect(result.tagAffinity.Agent).toBeCloseTo(1.2, 5);
    expect(result.tagAffinity.Crypto).toBeCloseTo(-1.6, 5);
    expect(result.tagAffinity.RAG).toBeGreaterThan(result.tagAffinity.Crypto);
    expect(result.tagAffinity.Agent).toBeGreaterThan(0);
    expect(result.typeAffinity.PROJECT).toBeCloseTo(1, 5);
    expect(result.typeAffinity.EVENT).toBeCloseTo(-0.2, 5);
  });
});

describe("personalizedScore", () => {
  it("rewards a topic match and a preferred content type ratio", () => {
    const signals = makeSignals({ topics: ["RAG"] });
    const matched = personalizedScore(makeContent({ id: "matched", type: "PROJECT", tags: ["RAG"] }), signals, [], NOW);
    const unrelated = personalizedScore(
      makeContent({ id: "unrelated", type: "PROJECT", tags: ["Crypto"] }),
      signals,
      [],
      NOW,
    );

    expect(matched).toBeGreaterThan(unrelated);
    expect(matched).toBeCloseTo(78.8, 2);
    expect(unrelated).toBeCloseTo(64.28, 2);

    const preferredType = makeSignals({ typeRatios: { EVENT: 0.1, PROJECT: 0.8, TIP: 0.1 } });
    const neutralType = makeSignals({ typeRatios: { EVENT: 0.34, PROJECT: 0.33, TIP: 0.33 } });
    const unfavoredType = makeSignals({ typeRatios: { EVENT: 0.05, PROJECT: 0.05, TIP: 0.9 } });
    const project = makeContent({ id: "project", type: "PROJECT" });

    expect(personalizedScore(project, preferredType, [], NOW)).toBeGreaterThan(
      personalizedScore(project, neutralType, [], NOW),
    );
    expect(personalizedScore(project, unfavoredType, [], NOW)).toBeLessThan(
      personalizedScore(project, neutralType, [], NOW),
    );
  });

  it("penalizes EVENT items when lessNews is enabled", () => {
    const event = makeContent({ id: "event", type: "EVENT" });
    const normal = personalizedScore(event, makeSignals(), [], NOW);
    const lessNews = personalizedScore(event, makeSignals({ lessNews: true }), [], NOW);

    expect(lessNews).toBeLessThan(normal);
    expect(lessNews).toBeCloseTo(normal - 8, 5);
  });
});

describe("selectDigestSections", () => {
  const rankedItem = (id: string, type: string, finalScore: number) => ({
    ...makeContent({ id, type }),
    finalScore,
  });

  const ranked = [
    rankedItem("must-event", "EVENT", 99),
    rankedItem("must-project", "PROJECT", 98),
    rankedItem("must-tip", "TIP", 97),
    rankedItem("event-1", "EVENT", 96),
    rankedItem("event-2", "EVENT", 95),
    rankedItem("event-3", "EVENT", 94),
    rankedItem("event-4", "EVENT", 93),
    rankedItem("project-1", "PROJECT", 92),
    rankedItem("project-2", "PROJECT", 91),
    rankedItem("project-3", "PROJECT", 90),
    rankedItem("project-4", "PROJECT", 89),
    rankedItem("tip-1", "TIP", 88),
    rankedItem("tip-2", "TIP", 87),
    rankedItem("tip-3", "TIP", 86),
    rankedItem("tip-4", "TIP", 85),
  ];

  it("fills MUST_READ first, then applies default limits of three per section without duplicates", () => {
    const selected = selectDigestSections(ranked);
    const ids = (items: Array<{ id: string }>) => items.map((item) => item.id);

    expect(ids(selected.mustRead)).toEqual(["must-event", "must-project", "must-tip"]);
    expect(ids(selected.events)).toEqual(["event-1", "event-2", "event-3"]);
    expect(ids(selected.projects)).toEqual(["project-1", "project-2", "project-3"]);
    expect(ids(selected.tips)).toEqual(["tip-1", "tip-2", "tip-3"]);

    const allSelected = [
      ...selected.mustRead,
      ...selected.events,
      ...selected.projects,
      ...selected.tips,
    ].map((item) => item.id);
    expect(allSelected).toHaveLength(12);
    expect(new Set(allSelected).size).toBe(allSelected.length);
  });

  it("honors custom per-section limits after MUST_READ", () => {
    const selected = selectDigestSections(ranked, {
      mustRead: 2,
      events: 1,
      projects: 2,
      tips: 0,
    });
    const ids = (items: Array<{ id: string }>) => items.map((item) => item.id);

    expect(ids(selected.mustRead)).toEqual(["must-event", "must-project"]);
    expect(ids(selected.events)).toEqual(["event-1"]);
    expect(ids(selected.projects)).toEqual(["project-1", "project-2"]);
    expect(selected.tips).toEqual([]);

    const allSelected = [
      ...selected.mustRead,
      ...selected.events,
      ...selected.projects,
      ...selected.tips,
    ].map((item) => item.id);
    expect(new Set(allSelected).size).toBe(allSelected.length);
  });
});
