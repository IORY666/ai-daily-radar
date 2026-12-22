import { clamp } from "@/lib/utils";
import { topicMatchScore } from "@/lib/ranking";

export interface ProjectCandidate {
  repoFullName: string;
  repoUrl: string;
  description: string | null;
  stars: number;
  growth7d: number;
  forks?: number;
  language?: string | null;
  license?: string | null;
  pushedAt?: Date | string | null;
  repoCreatedAt?: Date | string | null;
  archived?: boolean;
  readme?: string;
  topics?: string[];
  hasRelease?: boolean;
  openIssues?: number;
}

export interface ProjectCriteria {
  minStars: number;
  minGrowth7d: number;
  activeWithinDays: number;
  requireLicense: boolean;
}

export const DEFAULT_PROJECT_CRITERIA: ProjectCriteria = {
  minStars: 1000,
  minGrowth7d: 200,
  activeWithinDays: 90,
  requireLicense: true,
};

const SUSPICIOUS_PATTERN = /(keylogger|credential stealer|phishing|botnet|steal cookies|绕过付费墙|自动刷量)/i;
const LICENSE_ALLOWLIST = new Set([
  "MIT",
  "APACHE-2.0",
  "BSD-2-CLAUSE",
  "BSD-3-CLAUSE",
  "ISC",
  "MPL-2.0",
  "LGPL-2.1",
  "LGPL-3.0",
  "AGPL-3.0",
  "GPL-2.0",
  "GPL-3.0",
  "UNLICENSE",
  "CC0-1.0",
]);

export function normalizeLicense(value?: string | null) {
  if (!value || /noassertion|other|unknown/i.test(value)) return "NOASSERTION";
  return value.toUpperCase();
}

export function isKnownLicense(value?: string | null) {
  return LICENSE_ALLOWLIST.has(normalizeLicense(value));
}

export function isLicensePermissive(value?: string | null) {
  return ["MIT", "APACHE-2.0", "BSD-2-CLAUSE", "BSD-3-CLAUSE", "ISC", "MPL-2.0", "UNLICENSE", "CC0-1.0"].includes(
    normalizeLicense(value),
  );
}

export function readmeSignals(readme = "") {
  const text = readme || "";
  const hasInstall = /(^|\n)#{1,3}\s*(install|installation|quick ?start|getting started|安装|快速开始|上手)/i.test(text) ||
    /```(?:bash|shell|sh)[\s\S]{0,500}(npm|pnpm|pip|uv|docker|cargo|go install)/i.test(text);
  const hasExamples = /(^|\n)#{1,3}\s*(example|examples|usage|demo|示例|用法)/i.test(text) ||
    /```(?:python|ts|typescript|js|javascript|bash|shell)[\s\S]{0,800}/i.test(text);
  const hasDocsLink = /(docs\.|documentation|文档)/i.test(text);
  const hasLicenseMention = /(license|licence|许可证|开源协议)/i.test(text);
  const headingCount = (text.match(/^#{1,3}\s+/gm) ?? []).length;
  return { hasInstall, hasExamples, hasDocsLink, hasLicenseMention, headingCount, length: text.length };
}

export function computeDocsScore(readme = "") {
  const s = readmeSignals(readme);
  let score = 12;
  score += clamp(s.length / 120, 0, 32);
  score += s.hasInstall ? 20 : 0;
  score += s.hasExamples ? 18 : 0;
  score += s.hasDocsLink ? 8 : 0;
  score += clamp(s.headingCount * 1.5, 0, 10);
  return Math.round(clamp(score));
}

export function computeActivityScore(input: {
  pushedAt?: Date | string | null;
  growth7d?: number;
  hasRelease?: boolean;
  stars?: number;
}, now = new Date()) {
  let score = 0;
  if (input.pushedAt) {
    const days = Math.max(0, (now.getTime() - new Date(input.pushedAt).getTime()) / 86_400_000);
    score += days <= 7 ? 48 : days <= 30 ? 40 : days <= 60 ? 30 : days <= 90 ? 18 : 0;
  }
  score += clamp((input.growth7d ?? 0) / 4, 0, 28);
  score += input.hasRelease ? 12 : 0;
  score += (input.stars ?? 0) >= 1000 ? 12 : 0;
  return Math.round(clamp(score));
}

export function computeUtilityScore(input: ProjectCandidate, readme = input.readme ?? "") {
  const s = readmeSignals(readme);
  const starScore = clamp((Math.log10(Math.max(10, input.stars)) - 2) * 14, 0, 28);
  const growthScore = clamp(input.growth7d / 8, 0, 22);
  const docsScore = computeDocsScore(readme) * 0.22;
  const useCaseScore = input.description && input.description.length >= 24 ? 13 : 4;
  const licenseScore = isKnownLicense(input.license) ? 8 : 0;
  const releaseScore = input.hasRelease ? 5 : 0;
  const exampleScore = s.hasExamples ? 8 : 0;
  return Math.round(clamp(starScore + growthScore + docsScore + useCaseScore + licenseScore + releaseScore + exampleScore));
}

export function computeHealthScore(input: ProjectCandidate, readme = input.readme ?? "", now = new Date()) {
  const docs = computeDocsScore(readme);
  const activity = computeActivityScore(
    { pushedAt: input.pushedAt, growth7d: input.growth7d, hasRelease: input.hasRelease, stars: input.stars },
    now,
  );
  const licenseScore = isKnownLicense(input.license) ? 100 : 0;
  const maintenance = input.archived ? 0 : clamp(100 - ((input.openIssues ?? 0) / 35), 45, 100);
  const community = clamp((Math.log10(Math.max(1, input.forks ?? input.stars / 10)) - 2) * 40, 20, 100);
  return Math.round(clamp(docs * 0.27 + activity * 0.3 + licenseScore * 0.15 + maintenance * 0.13 + community * 0.15));
}

export function qualifyProject(
  input: ProjectCandidate,
  criteria: ProjectCriteria = DEFAULT_PROJECT_CRITERIA,
  options: { topics?: string[]; now?: Date } = {},
) {
  const now = options.now ?? new Date();
  const readme = input.readme ?? "";
  const signals = readmeSignals(readme);
  const reasons: string[] = [];
  if (input.archived) reasons.push("仓库已归档");
  if (input.stars < criteria.minStars && input.growth7d < criteria.minGrowth7d) {
    reasons.push(`Star ${input.stars} 未达 ${criteria.minStars}，且 7 日增长 ${input.growth7d} 未达 ${criteria.minGrowth7d}`);
  }
  if (!input.pushedAt) {
    reasons.push("缺少最近提交信息");
  } else {
    const days = (now.getTime() - new Date(input.pushedAt).getTime()) / 86_400_000;
    if (days > criteria.activeWithinDays) reasons.push(`最近 ${criteria.activeWithinDays} 天无有效提交`);
  }
  if (!input.description || input.description.trim().length < 12) reasons.push("缺少清晰项目说明");
  if (!signals.hasInstall && !signals.hasExamples) reasons.push("README 缺少安装或使用示例");
  if (criteria.requireLicense && !isKnownLicense(input.license)) reasons.push("许可证未识别或授权不明确");
  if (input.readme !== undefined && readme.trim().length < 500) reasons.push("README 内容过短，可能缺少可用文档");
  if (SUSPICIOUS_PATTERN.test(`${input.description ?? ""}\n${readme}`)) reasons.push("命中明显安全/滥用风险词");

  const docsScore = computeDocsScore(readme);
  const activityScore = computeActivityScore(
    { pushedAt: input.pushedAt, growth7d: input.growth7d, hasRelease: input.hasRelease, stars: input.stars },
    now,
  );
  const utilityScore = computeUtilityScore(input, readme);
  const healthScore = computeHealthScore(input, readme, now);
  const topicMatch = topicMatchScore(input.topics ?? [], options.topics ?? []);
  const rankScore = Number((healthScore * 0.42 + utilityScore * 0.43 + topicMatch * 0.15).toFixed(2));
  return {
    eligible: reasons.length === 0,
    reasons,
    scores: { docsScore, activityScore, utilityScore, healthScore, topicMatch, rankScore },
  };
}

export function calculateGrowth(currentStars: number, snapshot7dStars?: number | null) {
  if (snapshot7dStars == null) return { growth7d: 0, baselineEstablished: false };
  return { growth7d: Math.max(0, currentStars - snapshot7dStars), baselineEstablished: true };
}

export function extractQuickStart(readme = "") {
  const steps: Array<{ title: string; detail: string; command?: string }> = [];
  const sectionMatch = readme.match(/(?:^|\n)#{1,3}\s*(?:install(?:ation)?|quick ?start|getting started|安装|快速开始)[^\n]*\n([\s\S]{0,1800})/i);
  const region = sectionMatch?.[1] ?? readme;
  const fence = region.match(/```(?:bash|shell|sh|console)?\s*\n([\s\S]{1,300}?)```/i);
  if (fence?.[1]) {
    const firstMeaningful = fence[1]
      .split(/\r?\n/)
      .map((line) => line.replace(/^[$>]\s*/, "").trim())
      .filter((line) => line && !line.startsWith("#"))
      .slice(0, 2)
      .join("\n");
    if (firstMeaningful) {
      steps.push({
        title: "按 README 安装",
        detail: "使用项目文档中的原始安装命令；执行前先核对版本与依赖。",
        command: firstMeaningful.slice(0, 220),
      });
    }
  }
  if (steps.length === 0) {
    steps.push({
      title: "打开官方 README",
      detail: "先阅读安装 / Quick Start 章节，核对最低运行环境与依赖，再执行命令。",
    });
  }
  steps.push({
    title: "运行最小示例",
    detail: "只使用 README 里给出的示例输入，先验证能跑通，再接入自己的数据或 API Key。",
  });
  steps.push({
    title: "记录结果与限制",
    detail: "记下耗时、成本、失败案例和许可证边界，再决定是否进入正式工作流。",
  });
  return steps.slice(0, 3);
}

const BENEFIT_RULES: Array<{ pattern: RegExp; benefit: string }> = [
  {
    pattern: /(token|cost|econom|pricing|billing|压缩上下文|成本)/i,
    benefit: "重点是控制推理或调用成本，帮助团队发现可优化的上下文与调用环节；实际节省比例需要用真实任务量和账单验证。",
  },
  {
    pattern: /(memory|long-term-memory|cross-session|persistent context|across sessions|会话记忆|长期记忆|持久性上下文)/i,
    benefit: "帮助跨会话保留任务背景，减少重复粘贴上下文和重新解释需求的时间；上线前应评估记忆准确性、隐私边界与存储成本。",
  },
  {
    pattern: /(rag|retrieval|embedding|vector|search|knowledge|crawl|scrape|knowledge graph|知识图谱|检索|向量|抓取)/i,
    benefit: "可用于文档、代码或业务数据的检索与知识库流程，减少从零搭建索引、召回和重排原型的成本；是否提效需用自有数据验证召回质量与响应时间。",
  },
  {
    pattern: /(multimodal|vision|image|video|audio|speech|ocr|多模态|图像|视频|语音)/i,
    benefit: "可用于处理图像、视频、语音等多模态内容，减少部分人工整理、标注与转换步骤；上线前应评估质量、延迟和数据合规要求。",
  },
  {
    pattern: /(security|penetration|pentest|vulnerability|audit|安全|渗透|漏洞|审计)/i,
    benefit: "可用于安全测试、漏洞排查或审计流程，帮助减少重复检查与人工整理工作；必须在授权范围内使用，并人工复核结果，不能把自动化结果直接当作最终结论。",
  },
  {
    pattern: /(coding|developer|code|debug|programming|cli|cursor|代码|编程|开发)/i,
    benefit: "可用于开发辅助、代码理解或自动化操作，减少重复查询和手工步骤；实际提效幅度取决于代码库规模、接入方式与人工复核成本。",
  },
  {
    pattern: /(agent|workflow|automation|mcp|tool|智能体|工作流|自动化)/i,
    benefit: "可用于搭建或优化智能体工作流，减少上下文管理、工具调用和任务编排中的重复开发；建议先用一个真实任务比较人工耗时与成功率。",
  },
  {
    pattern: /(llm|model|prompt|inference|模型|推理|提示词)/i,
    benefit: "可用于模型、提示词或应用流程的实验与落地，缩短从方案到最小原型的时间；建议先用公开样例验证效果和运行成本。",
  },
];

/** Produce a conservative, non-numeric benefit statement without inventing claims. */
export function deriveProjectBenefit(input: { topics?: string[]; description?: string }) {
  const description = input.description ?? "";
  const topicText = (input.topics ?? []).join(" ");
  let best: { benefit: string; score: number } | null = null;
  for (const rule of BENEFIT_RULES) {
    // Description matches carry the project's actual intent; topics break ties.
    const score = (rule.pattern.test(description) ? 10 : 0) + (rule.pattern.test(topicText) ? 2 : 0);
    if (score > 0 && (!best || score > best.score)) best = { benefit: rule.benefit, score };
  }
  return best?.benefit ?? "可用于快速验证项目说明中的能力，减少从零调研、拼装与试错的时间；实际提效幅度需用你的真实任务做一次最小试用后再判断。";
}
