import { describe, expect, it } from "vitest";
import {
  calculateGrowth,
  computeDocsScore,
  deriveProjectBenefit,
  extractQuickStart,
  isKnownLicense,
  isLicensePermissive,
  normalizeLicense,
  qualifyProject,
  readmeSignals,
  type ProjectCandidate,
} from "@/lib/projects";

const NOW = new Date("2026-12-22T12:00:00.000Z");

const STRONG_README = `# Radar Kit

A fictional toolkit for converting technical notes into structured checklists. It includes deterministic fixtures, a small command-line interface, and examples for local validation only.

## Installation

\`\`\`bash
npm install radar-kit-demo
\`\`\`

## Usage

\`\`\`ts
import { buildChecklist } from "radar-kit-demo";
console.log(buildChecklist(["read", "verify"]));
\`\`\`

## Documentation

Read the local documentation at https://docs.example.com/radar-kit for setup notes, compatibility details, troubleshooting steps, and additional examples.

## License

MIT
`;

const STRONG_PROJECT: ProjectCandidate = {
  repoFullName: "example/radar-kit",
  repoUrl: "https://github.com/example/radar-kit",
  description: "An open-source toolkit that turns messy technical notes into verifiable checklists.",
  stars: 5_200,
  growth7d: 320,
  forks: 420,
  language: "TypeScript",
  license: "Apache-2.0",
  pushedAt: new Date("2026-12-20T08:00:00.000Z"),
  repoCreatedAt: new Date("2025-01-01T00:00:00.000Z"),
  archived: false,
  readme: STRONG_README,
  topics: ["developer-tools", "checklists"],
  hasRelease: true,
  openIssues: 18,
};

describe("license helpers", () => {
  it("normalizes identifiers and maps unknown or missing values to NOASSERTION", () => {
    expect(normalizeLicense("mit")).toBe("MIT");
    expect(normalizeLicense("apache-2.0")).toBe("APACHE-2.0");
    expect(normalizeLicense("BSD-3-Clause")).toBe("BSD-3-CLAUSE");
    expect(normalizeLicense(null)).toBe("NOASSERTION");
    expect(normalizeLicense("")).toBe("NOASSERTION");
    expect(normalizeLicense("NOASSERTION")).toBe("NOASSERTION");
    expect(normalizeLicense("LicenseRef-other")).toBe("NOASSERTION");
    expect(normalizeLicense("unknown")).toBe("NOASSERTION");
  });

  it("recognizes known licenses and distinguishes permissive ones", () => {
    expect(isKnownLicense("mit")).toBe(true);
    expect(isKnownLicense("Apache-2.0")).toBe(true);
    expect(isKnownLicense("AGPL-3.0")).toBe(true);
    expect(isKnownLicense(null)).toBe(false);
    expect(isKnownLicense("Proprietary")).toBe(false);

    expect(isLicensePermissive("MIT")).toBe(true);
    expect(isLicensePermissive("apache-2.0")).toBe(true);
    expect(isLicensePermissive("BSD-3-Clause")).toBe(true);
    expect(isLicensePermissive("ISC")).toBe(true);
    expect(isLicensePermissive("MPL-2.0")).toBe(true);
    expect(isLicensePermissive("Unlicense")).toBe(true);
    expect(isLicensePermissive("AGPL-3.0")).toBe(false);
    expect(isLicensePermissive("GPL-3.0")).toBe(false);
    expect(isLicensePermissive("NOASSERTION")).toBe(false);
  });
});

describe("README signals and documentation score", () => {
  it("detects installation and usage/example sections", () => {
    const installOnly = "## Installation\n\nUse your package manager to add the toolkit.";
    const exampleOnly = "## Usage\n\n\`\`\`ts\nconsole.log('demo');\n\`\`\`";

    expect(readmeSignals(installOnly)).toMatchObject({
      hasInstall: true,
      hasExamples: false,
    });
    expect(readmeSignals(exampleOnly)).toMatchObject({
      hasInstall: false,
      hasExamples: true,
    });

    expect(readmeSignals(STRONG_README)).toMatchObject({
      hasInstall: true,
      hasExamples: true,
      hasDocsLink: true,
      hasLicenseMention: true,
      headingCount: 5,
    });
  });

  it("rewards a README with install, examples, docs, and headings", () => {
    const emptyScore = computeDocsScore();
    const plainScore = computeDocsScore("# Demo\n\nA short description.");
    const richScore = computeDocsScore(STRONG_README);

    expect(emptyScore).toBe(12);
    expect(richScore).toBeGreaterThan(plainScore);
    expect(richScore).toBeGreaterThanOrEqual(70);
  });
});

describe("qualifyProject", () => {
  it("accepts a strong, active, licensed repository with useful documentation", () => {
    const result = qualifyProject(STRONG_PROJECT, undefined, {
      now: NOW,
      topics: ["developer-tools", "checklists"],
    });

    expect(result.eligible).toBe(true);
    expect(result.reasons).toEqual([]);
    expect(result.scores.rankScore).toBeGreaterThan(0);
  });

  const rejectionCases: Array<{
    name: string;
    overrides: Partial<ProjectCandidate>;
    expectedReason: RegExp;
  }> = [
    {
      name: "archived repositories",
      overrides: { archived: true },
      expectedReason: /归档/,
    },
    {
      name: "stale repositories",
      overrides: { pushedAt: new Date(NOW.getTime() - 91 * 86_400_000) },
      expectedReason: /90 天无有效提交/,
    },
    {
      name: "low-star repositories without sufficient growth",
      overrides: { stars: 120, growth7d: 25 },
      expectedReason: /Star 120 未达 1000/,
    },
    {
      name: "repositories without a recognizable license",
      overrides: { license: null },
      expectedReason: /许可证未识别/,
    },
    {
      name: "repositories that match suspicious patterns",
      overrides: {
        description: "An open-source keylogger toolkit for collecting credentials and browser data.",
      },
      expectedReason: /安全|风险/,
    },
  ];

  it.each(rejectionCases)("rejects $name", ({ overrides, expectedReason }) => {
    const result = qualifyProject(
      { ...STRONG_PROJECT, ...overrides },
      undefined,
      { now: NOW, topics: ["developer-tools"] },
    );

    expect(result.eligible).toBe(false);
    expect(result.reasons.join(" ")).toMatch(expectedReason);
  });
});

describe("calculateGrowth", () => {
  it("treats a missing 7-day snapshot as a baseline rather than zero growth", () => {
    expect(calculateGrowth(1_500)).toEqual({ growth7d: 0, baselineEstablished: false });
    expect(calculateGrowth(1_500, null)).toEqual({ growth7d: 0, baselineEstablished: false });
  });

  it("computes non-negative growth when a 7-day baseline exists", () => {
    expect(calculateGrowth(1_500, 1_200)).toEqual({ growth7d: 300, baselineEstablished: true });
    expect(calculateGrowth(1_200, 1_500)).toEqual({ growth7d: 0, baselineEstablished: true });
  });
});

describe("extractQuickStart", () => {
  it("extracts command lines only from fenced README instructions", () => {
    const readme = `# Radar Kit

## Quick Start

\`\`\`bash
# install dependencies
$ npm install radar-kit-demo
> npm run build
export SECRET=should-not-be-included
\`\`\`
`;
    const steps = extractQuickStart(readme);

    expect(steps).toHaveLength(3);
    expect(steps[0].command).toBe("npm install radar-kit-demo\nnpm run build");
    expect(readme).toContain("npm install radar-kit-demo");
    expect(readme).toContain("npm run build");
    expect(JSON.stringify(steps)).not.toContain("SECRET");
  });

  it("uses a safe command-free fallback when the README has no executable example", () => {
    const steps = extractQuickStart("## Quick Start\n\nRun npm install radar-kit-demo from the project page.");

    expect(steps).toHaveLength(3);
    expect(steps[0].title).toBe("打开官方 README");
    expect(steps[0].command).toBeUndefined();
    expect(steps.every((step) => step.command === undefined)).toBe(true);
  });

  it("falls back safely for an empty README", () => {
    const steps = extractQuickStart();

    expect(steps).toHaveLength(3);
    expect(steps[0].title).toBe("打开官方 README");
    expect(steps[0].command).toBeUndefined();
  });

  it("derives a conservative benefit for retrieval, agent and memory projects", () => {
    expect(deriveProjectBenefit({ topics: ["rag", "embedding"] })).toContain("检索与知识库");
    expect(deriveProjectBenefit({ topics: ["agent", "workflow"] })).toContain("智能体工作流");
    expect(deriveProjectBenefit({ topics: ["memory", "context"] })).toContain("跨会话");
    expect(deriveProjectBenefit({ topics: ["unrelated"] })).toContain("真实任务");
    expect(deriveProjectBenefit({ topics: ["agents", "rag"], description: "The agent engineering platform." })).toContain("智能体工作流");
    expect(deriveProjectBenefit({ topics: ["ai-agents", "rag"], description: "RAGFlow is a Retrieval-Augmented Generation engine." })).toContain("检索与知识库");
  });});
