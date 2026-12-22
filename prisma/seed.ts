import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { clusterKey, normalizeUrl } from "../lib/dedupe";

const prisma = new PrismaClient();
const NOW = new Date();
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
const daysAgo = (days: number) => hoursAgo(days * 24);
const dateKey = (date = NOW, timeZone = "Asia/Shanghai") => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
};

type RawSeed = {
  source: string;
  title: string;
  url: string;
  excerpt: string;
  author?: string;
  hoursAgo: number;
  externalId: string;
};

type ContentSeed = {
  key: string;
  type: "EVENT" | "PROJECT" | "TIP";
  title: string;
  originalTitle?: string;
  oneLine: string;
  whyImportant: string;
  impact: string;
  nextStep: string;
  summary: string;
  sourceSlug: string;
  sourceUrl: string;
  publishedAt: Date;
  credibility: string;
  difficulty: string;
  readingMinutes: number;
  tags: string[];
  impactScore: number;
  utilityScore: number;
  trustScore: number;
  completenessScore: number;
  freshnessScore: number;
  baseScore: number;
  finalScore: number;
  feedbackScore?: number;
  status?: string;
  pinned?: boolean;
  needsReview?: boolean;
  reviewNote?: string;
  editorNote?: string;
  details?: Record<string, unknown>;
  rawItems: RawSeed[];
  project?: {
    repoFullName: string;
    repoUrl: string;
    stars: number;
    growth7d: number;
    forks: number;
    language: string;
    license: string;
    pushedAt: Date;
    repoCreatedAt: Date;
    topics: string[];
    useCases: string;
    audience: string;
    quickStart: Array<{ title: string; detail: string; command?: string }>;
    prerequisites: string;
    risks: string;
    docsScore: number;
    activityScore: number;
    utilityScore: number;
    healthScore: number;
    rankScore: number;
    readmeLength: number;
    hasExamples: boolean;
    hasInstall: boolean;
    hasLicense: boolean;
  };
};

async function resetDatabase() {
  await prisma.pushRecord.deleteMany();
  await prisma.digestItem.deleteMany();
  await prisma.dailyDigest.deleteMany();
  await prisma.feedback.deleteMany();
  await prisma.contentState.deleteMany();
  await prisma.projectSnapshot.deleteMany();
  await prisma.projectProfile.deleteMany();
  await prisma.contentItem.deleteMany();
  await prisma.rawItem.deleteMany();
  await prisma.storyCluster.deleteMany();
  await prisma.sourceRun.deleteMany();
  await prisma.source.deleteMany();
  await prisma.integrationConfig.deleteMany();
  await prisma.appSetting.deleteMany();
  await prisma.userPreference.deleteMany();
  await prisma.user.deleteMany();
}

async function seedSourcesAndUser() {
  await prisma.user.create({
    data: {
      id: "usr_demo",
      name: "林墨",
      email: "demo@aipulse.local",
      role: "ADMIN",
      preference: {
        create: {
          topicsJson: JSON.stringify(["大模型", "Agent", "编程", "开源项目", "多模态", "产品设计"]),
          level: "INTERMEDIATE",
          typeRatiosJson: JSON.stringify({ EVENT: 0.38, PROJECT: 0.34, TIP: 0.28 }),
          readingMinutes: 15,
          timezone: "Asia/Shanghai",
          digestTime: "09:00",
          frequency: "DAILY",
          deliveryMode: "BOTH",
          channelsJson: JSON.stringify(["inapp", "email", "feishu"]),
          email: "lin.mo@example.com",
          dndStart: "22:30",
          dndEnd: "08:00",
          paused: false,
          explainDepth: "BALANCED",
          lessNews: false,
          onboardingComplete: true,
        },
      },
    },
  });

  const sources = [
    {
      name: "GitHub · Agent 高星项目",
      slug: "github-agents",
      type: "GITHUB_SEARCH",
      endpoint: "topic:ai-agents stars:>1000",
      category: "开源项目",
      trustWeight: 0.93,
      isOfficial: true,
      configJson: JSON.stringify({ maxItems: 8, sort: "stars" }),
      notes: "通过 GitHub Search API 发现 Agent 主题高星仓库；README 与许可证来自仓库公开元数据。",
    },
    {
      name: "GitHub · RAG 高星项目",
      slug: "github-rag",
      type: "GITHUB_SEARCH",
      endpoint: "topic:rag stars:>1000",
      category: "开源项目",
      trustWeight: 0.91,
      isOfficial: true,
      configJson: JSON.stringify({ maxItems: 8, sort: "stars" }),
      notes: "RAG / Retrieval 主题发现源。",
    },
    {
      name: "GitHub · 新锐 LLM 项目",
      slug: "github-rising",
      type: "GITHUB_SEARCH",
      endpoint: "topic:llm created:>{date90} stars:>200",
      category: "开源项目",
      trustWeight: 0.89,
      isOfficial: true,
      configJson: JSON.stringify({ maxItems: 8, sort: "created" }),
      notes: "按创建时间发现近 90 天新项目；Star 增长仍需连续快照建立基线。",
    },
    {
      name: "Hugging Face Daily Papers",
      slug: "hf-daily-papers",
      type: "HUGGING_FACE",
      endpoint: "https://huggingface.co/api/daily_papers?limit=20",
      category: "论文研究",
      trustWeight: 0.9,
      isOfficial: true,
      configJson: JSON.stringify({ maxItems: 16 }),
      notes: "Hugging Face 官方 Daily Papers 公开 API；仅取标题、摘要与元数据。",
    },
    {
      name: "arXiv · cs.AI 最新论文",
      slug: "arxiv-cs-ai",
      type: "ARXIV",
      endpoint: "https://export.arxiv.org/api/query?search_query=cat:cs.AI&sortBy=submittedDate&sortOrder=descending&max_results=20",
      category: "论文研究",
      trustWeight: 0.9,
      isOfficial: true,
      configJson: JSON.stringify({ maxItems: 16 }),
      notes: "arXiv 官方 Atom API；遵守请求频率，不下载 PDF 全文。",
    },
    {
      name: "Hacker News · AI 热门讨论",
      slug: "hn-ai",
      type: "HACKER_NEWS",
      endpoint: "https://hn.algolia.com/api/v1/search?query=AI&tags=story&hitsPerPage=30",
      category: "行业动态",
      trustWeight: 0.68,
      isOfficial: false,
      configJson: JSON.stringify({ maxItems: 18 }),
      notes: "社区热度信号，不等同于事实确认；用于多源印证与发现早期线索。",
    },
    {
      name: "OpenAI News",
      slug: "openai-news",
      type: "OFFICIAL_BLOG",
      endpoint: "https://openai.com/news/rss.xml",
      category: "大模型",
      trustWeight: 0.98,
      isOfficial: true,
      configJson: JSON.stringify({ maxItems: 12 }),
      notes: "官方公告 RSS。",
    },
    {
      name: "Google AI Blog",
      slug: "google-ai-blog",
      type: "OFFICIAL_BLOG",
      endpoint: "https://blog.google/technology/ai/rss/",
      category: "大模型",
      trustWeight: 0.96,
      isOfficial: true,
      configJson: JSON.stringify({ maxItems: 12 }),
      notes: "Google 官方 AI 博客 RSS。",
    },
    {
      name: "Hugging Face Blog",
      slug: "hf-blog",
      type: "OFFICIAL_BLOG",
      endpoint: "https://huggingface.co/blog/feed.xml",
      category: "开源项目",
      trustWeight: 0.95,
      isOfficial: true,
      configJson: JSON.stringify({ maxItems: 12 }),
      notes: "Hugging Face 官方博客 RSS。",
    },
    {
      name: "MIT Technology Review · AI",
      slug: "mit-tr-ai",
      type: "MEDIA",
      endpoint: "https://www.technologyreview.com/topic/artificial-intelligence/feed/",
      category: "行业动态",
      trustWeight: 0.86,
      isOfficial: false,
      configJson: JSON.stringify({ maxItems: 12 }),
      notes: "可信行业媒体 RSS；仅保存短摘要和原文链接。",
    },
    {
      name: "Product Hunt · AI",
      slug: "product-hunt-ai",
      type: "PRODUCT_HUNT",
      endpoint: "https://api.producthunt.com/v2/api/graphql",
      category: "产品设计",
      trustWeight: 0.76,
      isOfficial: false,
      enabled: false,
      configJson: JSON.stringify({ maxItems: 10, requiresToken: true }),
      notes: "需要 Product Hunt Developer Token；MVP 默认关闭，不绕过授权。",
    },
    {
      name: "示例信源 · 官方公告",
      slug: "demo-official",
      type: "OFFICIAL_BLOG",
      endpoint: "https://example.com/demo/official.xml",
      category: "大模型",
      trustWeight: 0.98,
      isOfficial: true,
      isDemo: true,
      configJson: JSON.stringify({ maxItems: 10 }),
      notes: "Demo Mode 专用：仅用于演示，不访问外网，不代表真实公告。",
    },
    {
      name: "示例信源 · 技术社区",
      slug: "demo-community",
      type: "HACKER_NEWS",
      endpoint: "https://example.com/demo/community",
      category: "Agent",
      trustWeight: 0.72,
      isOfficial: false,
      isDemo: true,
      configJson: JSON.stringify({ maxItems: 10 }),
      notes: "Demo Mode 专用示例信源。",
    },
    {
      name: "示例信源 · 行业媒体",
      slug: "demo-media",
      type: "MEDIA",
      endpoint: "https://example.com/demo/media.xml",
      category: "产品设计",
      trustWeight: 0.84,
      isOfficial: false,
      isDemo: true,
      configJson: JSON.stringify({ maxItems: 10 }),
      notes: "Demo Mode 专用示例信源。",
    },
  ];
  await prisma.source.createMany({ data: sources });
}

function getContentSeeds(): ContentSeed[] {
  return [
    {
      key: "aperture-long",
      type: "EVENT",
      title: "Aperture Labs 发布 Aperture-7B Long，把 128K 上下文带到端侧",
      originalTitle: "Aperture Labs releases Aperture-7B Long with 128K local context",
      oneLine: "这款 7B 开源模型通过分块注意力与 4-bit 量化，在 16GB 内存笔记本上支持最长 128K 上下文。",
      whyImportant: "端侧长上下文从演示走向可用，意味着隐私敏感文档可以在本地完成摘要与检索，不必全部上传云端。",
      impact: "对个人开发者，本地 RAG、会议纪要与离线知识库的成本结构会变化；对 API 厂商，长上下文调用的价格锚点会被重新校准。",
      nextStep: "用 llama.cpp 或兼容推理框架跑一个 3 步小任务：贴入一份 20 页 PDF，要求列出 5 个风险点并给出对应页码。",
      summary:
        "Aperture Labs 发布开源模型 Aperture-7B Long，目标是让 128K 上下文在消费级设备上可用。示例场景包括本地文档问答、合同条款检索和离线会议纪要。\n\n本条为 Demo Mode 示例数据，用于演示多来源聚类与解读结构，不代表真实公司或产品发布。",
      sourceSlug: "demo-official",
      sourceUrl: "https://example.com/demo/aperture-7b-long",
      publishedAt: hoursAgo(2),
      credibility: "CONFIRMED",
      difficulty: "INTERMEDIATE",
      readingMinutes: 4,
      tags: ["大模型", "开源项目", "端侧推理"],
      impactScore: 96,
      utilityScore: 84,
      trustScore: 98,
      completenessScore: 93,
      freshnessScore: 97,
      baseScore: 92.4,
      finalScore: 94.6,
      feedbackScore: 2.2,
      editorNote: "示例数据 · 非实时资讯",
      details: { kind: "event", evidence: ["官方公告", "技术社区复现", "行业媒体解读"] },
      rawItems: [
        { source: "demo-official", title: "Aperture Labs 发布 Aperture-7B Long：128K 上下文进入端侧", url: "https://example.com/demo/aperture-7b-long", excerpt: "示例公告：Aperture-7B Long 采用分块注意力与 4-bit 量化，在 16GB 内存设备上支持最长 128K 上下文。", author: "Aperture Labs", hoursAgo: 2, externalId: "demo-aperture-official" },
        { source: "demo-community", title: "Aperture-7B Long 开源：16GB 笔记本可跑 128K 上下文", url: "https://example.com/demo/community/aperture-long", excerpt: "示例社区帖：开发者复现了本地长文档检索流程，并讨论了吞吐与显存占用。", author: "radar_demo", hoursAgo: 1.5, externalId: "demo-aperture-community" },
        { source: "demo-media", title: "端侧长上下文迎来新玩家：Aperture-7B Long 发布", url: "https://example.com/demo/media/aperture-long", excerpt: "示例媒体解读：端侧长上下文会改变本地知识库与隐私敏感文档的处理方式。", author: "示例编辑部", hoursAgo: 1, externalId: "demo-aperture-media" },
      ],
    },
    {
      key: "northstar-agent-bench",
      type: "EVENT",
      title: "Northstar 开源 Agent 办公评测集，覆盖 42 类真实任务",
      originalTitle: "Northstar open-sources an office Agent benchmark with 42 task families",
      oneLine: "评测集把“能聊天”拆成检索、表格、跨应用操作和失败恢复四类可重复测试的任务。",
      whyImportant: "Agent 产品长期缺少贴近真实办公流程的公开评测；可复现任务集让“演示很惊艳、上线就翻车”的问题更容易暴露。",
      impact: "团队可以用统一任务集比较模型、工具调用框架和提示词策略；采购 Agent 产品时也多了可验证的验收依据。",
      nextStep: "挑一个与你业务最接近的任务族，记录基线成功率、平均步数与人工接管率，再决定是否换模型或换框架。",
      summary:
        "Northstar 发布并开源一套办公 Agent 评测集，包含 42 类任务与可检查的终态断言，覆盖检索、表格处理、跨应用操作、异常恢复等场景。\n\n本条为 Demo Mode 示例数据，用于演示“多来源印证”和 Agent 评测类内容卡片。",
      sourceSlug: "demo-community",
      sourceUrl: "https://example.com/demo/northstar-agent-bench",
      publishedAt: hoursAgo(4),
      credibility: "CONFIRMED",
      difficulty: "INTERMEDIATE",
      readingMinutes: 4,
      tags: ["Agent", "评测", "办公效率"],
      impactScore: 90,
      utilityScore: 88,
      trustScore: 87,
      completenessScore: 88,
      freshnessScore: 95,
      baseScore: 88.3,
      finalScore: 91.2,
      feedbackScore: 2.9,
      editorNote: "示例数据 · 非实时资讯",
      details: { kind: "event", taskFamilies: 42, evidence: ["项目仓库", "社区讨论"] },
      rawItems: [
        { source: "demo-community", title: "Northstar 开源 Agent 办公评测集，覆盖 42 类真实任务", url: "https://example.com/demo/northstar-agent-bench", excerpt: "示例社区帖：任务包含终态断言，覆盖检索、表格、跨应用操作和失败恢复。", author: "agent_eval_demo", hoursAgo: 4, externalId: "demo-northstar-community" },
        { source: "demo-media", title: "Agent 评测开始贴近真实办公：Northstar 公布 42 类任务", url: "https://example.com/demo/media/northstar-bench", excerpt: "示例媒体报道：评测更看重任务完成与人工接管率，而非单轮回答质量。", author: "示例编辑部", hoursAgo: 3.2, externalId: "demo-northstar-media" },
      ],
    },
    {
      key: "pulsebench-code",
      type: "EVENT",
      title: "PulseBench：7B 模型在代码修复任务上逼近闭源大模型",
      originalTitle: "PulseBench: small code models close the gap on repository-level repair",
      oneLine: "在固定工具链和 5 次重试预算下，一个 7B 模型完成了 63.8% 的仓库级修复任务，接近参数量更大的基线。",
      whyImportant: "如果结果能在不同仓库复现，代码 Agent 的成本会更多由“检索、测试与重试策略”决定，而不只是模型参数规模。",
      impact: "中小团队可以重新评估本地代码模型的投入产出比；但真实私有仓库的分布不同，不能直接把榜单分数当作上线指标。",
      nextStep: "从自己的仓库挑 10 个近期真实 bug，固定最大尝试次数，记录修复率、回归率和每次成功成本。",
      summary:
        "一篇示例论文提出 PulseBench，在统一工具调用和最多 5 次尝试的设定下，比较小模型与大模型在仓库级代码修复任务上的表现。结果显示 7B 模型达到 63.8%，但仍受检索质量与测试覆盖影响。\n\n本条为 Demo Mode 示例数据，论文名称、机构与数字均为演示用途，不代表真实研究结论。",
      sourceSlug: "demo-official",
      sourceUrl: "https://example.com/demo/pulsebench-code",
      publishedAt: hoursAgo(6),
      credibility: "CREDIBLE",
      difficulty: "ADVANCED",
      readingMinutes: 4,
      tags: ["编程", "大模型", "论文研究"],
      impactScore: 86,
      utilityScore: 81,
      trustScore: 90,
      completenessScore: 86,
      freshnessScore: 92,
      baseScore: 85.8,
      finalScore: 87.6,
      feedbackScore: 1.8,
      editorNote: "示例数据 · 非实时资讯",
      details: { kind: "event", caveat: "榜单结果需在自有仓库复现，可能受数据污染与工具链差异影响。" },
      rawItems: [
        { source: "demo-official", title: "PulseBench：7B 模型在代码修复任务上逼近闭源大模型", url: "https://example.com/demo/pulsebench-code", excerpt: "示例论文摘要：在固定工具链和 5 次重试预算下，7B 模型取得 63.8% 的仓库级修复成功率。", author: "PulseBench Authors", hoursAgo: 6, externalId: "demo-pulsebench-paper" },
        { source: "demo-community", title: "小模型修 Bug 追平大模型？先看 PulseBench 的三个前提", url: "https://example.com/demo/community/pulsebench", excerpt: "示例社区讨论：结果依赖测试反馈和检索质量，真实仓库仍需自行复现。", author: "code_agent_demo", hoursAgo: 5, externalId: "demo-pulsebench-community" },
      ],
    },
    {
      key: "cloudmint-devforge",
      type: "EVENT",
      title: "CloudMint 收购 DevForge，补齐 Agent 可观测性与审计能力",
      originalTitle: "CloudMint acquires DevForge to add agent observability and audit trails",
      oneLine: "交易把模型调用追踪、工具权限审计和失败回放并入同一套 Agent 开发平台。",
      whyImportant: "Agent 进入生产后，排障与审计比“能不能生成”更影响能否上线；可观测性正在成为基础能力而不是附加插件。",
      impact: "已有 Agent 工作流需要重新评估日志隐私、供应商锁定和数据迁移成本；采购时“可回放、可审计”会成为更硬的门槛。",
      nextStep: "列出现在一次 Agent 失败时你能看到的三类证据：输入、工具调用链、最终状态。缺少哪一类，就先补哪一类日志。",
      summary:
        "CloudMint 宣布收购 DevForge，将后者的 Agent 调用追踪、工具权限审计和失败回放能力并入现有平台。交易金额与整合时间表未在材料中披露。\n\n本条为 Demo Mode 示例数据，不代表真实公司或交易。",
      sourceSlug: "demo-media",
      sourceUrl: "https://example.com/demo/cloudmint-devforge",
      publishedAt: hoursAgo(8),
      credibility: "CREDIBLE",
      difficulty: "INTERMEDIATE",
      readingMinutes: 4,
      tags: ["Agent", "商业应用", "AI 安全"],
      impactScore: 78,
      utilityScore: 64,
      trustScore: 84,
      completenessScore: 74,
      freshnessScore: 90,
      baseScore: 78.2,
      finalScore: 79.4,
      feedbackScore: 1.2,
      editorNote: "示例数据 · 非实时资讯",
      details: { kind: "event", dealDisclosure: "交易金额与整合时间未披露" },
      rawItems: [
        { source: "demo-media", title: "CloudMint 收购 DevForge，补齐 Agent 可观测性与审计能力", url: "https://example.com/demo/cloudmint-devforge", excerpt: "示例媒体报道：交易把调用追踪、权限审计和失败回放并入同一平台，金额未披露。", author: "示例编辑部", hoursAgo: 8, externalId: "demo-cloudmint-media" },
      ],
    },
    {
      key: "transparency-template",
      type: "EVENT",
      title: "待确认：监管机构就通用模型透明度模板征求意见",
      originalTitle: "Regulator reportedly seeks comments on a general-purpose model transparency template",
      oneLine: "一份尚未获得官方原文链接的草案被指要求模型提供方披露训练数据概况、评测方法与重大变更记录。",
      whyImportant: "如果草案属实，模型卡、评测记录与变更日志可能从“最佳实践”变成合规材料。",
      impact: "目前只有二手转述，具体适用范围、时间表和豁免条件都不明确，不宜据此调整合规方案。",
      nextStep: "先等待官方公告与原文；可提前盘点现有模型卡和评测文档的缺口，但不要据此对外声明合规。",
      summary:
        "社区消息称，一家监管机构正在就通用模型透明度模板征求意见。当前材料缺少官方原文、正式文号和明确时间表，系统将其标记为“待确认”，不进入今日简报，等待人工核验。\n\n本条为 Demo Mode 示例数据，用于演示待确认内容的审核流。",
      sourceSlug: "demo-community",
      sourceUrl: "https://example.com/demo/transparency-template-rumor",
      publishedAt: hoursAgo(5),
      credibility: "UNCONFIRMED",
      difficulty: "INTERMEDIATE",
      readingMinutes: 3,
      tags: ["AI 安全", "政策监管"],
      impactScore: 72,
      utilityScore: 45,
      trustScore: 45,
      completenessScore: 38,
      freshnessScore: 93,
      baseScore: 58.4,
      finalScore: 56.2,
      status: "PENDING",
      needsReview: true,
      reviewNote: "缺少官方原文与正式文号；目前仅为二手转述，需人工核验后再发布。",
      editorNote: "示例待确认内容",
      details: { kind: "event", verification: "需要官方公告原文" },
      rawItems: [
        { source: "demo-community", title: "据传监管机构就通用模型透明度模板征求意见", url: "https://example.com/demo/transparency-template-rumor", excerpt: "示例待确认帖：社区转述称模板涉及训练数据概况、评测方法与重大变更记录，但未附官方链接。", author: "policy_watch_demo", hoursAgo: 5, externalId: "demo-transparency-rumor" },
      ],
    },
    {
      key: "batch-inference-price",
      type: "EVENT",
      title: "示例 API 平台下调批量推理价格 35%，夜间任务更便宜",
      originalTitle: "Demo API platform cuts batch inference pricing by 35%",
      oneLine: "批量异步调用的价格下调，并新增夜间低峰时段折扣，适合不要求实时返回的分类、抽取与离线评测任务。",
      whyImportant: "推理成本继续向“可等待任务”倾斜；把实时与离线工作负载拆开，可能比单纯换更小模型更省钱。",
      impact: "数据分析、内容标注和离线评测团队可以重算单位成本；实时交互产品仍需单独评估延迟、限流与失败重试。",
      nextStep: "把最近一周的模型调用按“必须实时 / 可延迟 1 小时 / 可延迟到夜间”分成三桶，粗算可迁移比例。",
      summary:
        "示例 API 平台宣布下调批量异步推理价格 35%，并新增夜间低峰折扣。官方说明只适用于非实时任务，实时接口与工具调用价格不变。\n\n本条为 Demo Mode 示例数据，用于演示成本优化类内容。",
      sourceSlug: "demo-official",
      sourceUrl: "https://example.com/demo/batch-inference-price",
      publishedAt: hoursAgo(10),
      credibility: "CREDIBLE",
      difficulty: "BEGINNER",
      readingMinutes: 4,
      tags: ["商业应用", "成本优化", "大模型"],
      impactScore: 68,
      utilityScore: 82,
      trustScore: 88,
      completenessScore: 78,
      freshnessScore: 88,
      baseScore: 74.1,
      finalScore: 74.9,
      feedbackScore: 0.8,
      editorNote: "示例数据 · 非实时资讯",
      details: { kind: "event", pricingChange: "-35%（仅批量异步）" },
      rawItems: [
        { source: "demo-official", title: "示例 API 平台下调批量推理价格 35%，夜间任务更便宜", url: "https://example.com/demo/batch-inference-price", excerpt: "示例公告：批量异步推理价格下调 35%，夜间低峰时段再享折扣；实时接口价格不变。", author: "示例 API 平台", hoursAgo: 10, externalId: "demo-batch-price" },
      ],
    },
    {
      key: "sentence-transformers",
      type: "PROJECT",
      title: "sentence-transformers：把语义检索的召回质量先提上来",
      originalTitle: "huggingface/sentence-transformers",
      oneLine: "用统一的 embedding / reranking 接口，把文本、图片或代码转成向量，快速搭建语义检索与相似度能力。",
      whyImportant: "很多 RAG 效果差不是生成模型不行，而是第一步召回就偏了；这个项目能在几行代码内验证更强的向量与重排方案。",
      impact: "适合给现有知识库、客服检索或内容去重加一层可量化对比；无需一开始就上昂贵 GPU 或复杂向量数据库。",
      nextStep: "安装后加载 all-MiniLM-L6-v2，对 5 条业务句子做一次 encode，并比较关键词检索与向量检索的前 3 个结果。",
      summary:
        "sentence-transformers 是成熟的 Python 工具库，提供 sentence embeddings、cross-encoder reranking、多模态 embedding 等能力，常用于语义搜索、聚类、去重和 RAG 召回。\n\n当前为 Demo Mode 示例快照：Star、增长、语言、许可证与最近提交时间取自调研当日的 GitHub 公开元数据；7 日增长数字用于演示筛选与排序，不代表实时曲线。",
      sourceSlug: "demo-media",
      sourceUrl: "https://github.com/huggingface/sentence-transformers",
      publishedAt: hoursAgo(3),
      credibility: "CONFIRMED",
      difficulty: "INTERMEDIATE",
      readingMinutes: 9,
      tags: ["开源项目", "RAG", "多模态", "项目"],
      impactScore: 91,
      utilityScore: 95,
      trustScore: 97,
      completenessScore: 94,
      freshnessScore: 96,
      baseScore: 91.9,
      finalScore: 92.8,
      feedbackScore: 0.9,
      editorNote: "示例数据 · 项目快照",
      details: { kind: "project", growthBaseline: true, license: "Apache-2.0" },
      rawItems: [
        { source: "demo-media", title: "huggingface/sentence-transformers · 19,415 stars · Apache-2.0", url: "https://github.com/huggingface/sentence-transformers", excerpt: "示例项目快照：sentence-transformers 提供 embeddings、retrieval 与 reranking 能力。", author: "huggingface", hoursAgo: 3, externalId: "demo-project-sentence-transformers" },
      ],
      project: {
        repoFullName: "huggingface/sentence-transformers",
        repoUrl: "https://github.com/huggingface/sentence-transformers",
        stars: 19415,
        growth7d: 486,
        forks: 3145,
        language: "Python",
        license: "Apache-2.0",
        pushedAt: new Date("2026-12-21T16:44:43Z"),
        repoCreatedAt: new Date("2019-07-24T10:53:51Z"),
        topics: ["embeddings", "rag", "multimodal", "reranking"],
        useCases: "把文本、图片或代码转成向量，用于语义检索、聚类、去重与 rerank；适合给现有 RAG 加一道高质量召回。",
        audience: "需要提升检索质量的后端/算法工程师，以及刚想理解 embedding 的进阶开发者。",
        quickStart: [
          { title: "准备隔离环境", detail: "使用 Python 虚拟环境，避免与系统包冲突。", command: "python -m venv .venv && . .venv/Scripts/activate" },
          { title: "安装库", detail: "先安装基础包，只跑最小示例。", command: "pip install -U sentence-transformers" },
          { title: "编码 5 条业务句子", detail: "运行最小编码示例，确认输出维度后再接向量库。", command: "python -c \"from sentence_transformers import SentenceTransformer; m=SentenceTransformer('all-MiniLM-L6-v2'); print(m.encode(['hello world']).shape)\"" },
        ],
        prerequisites: "Python 3.10+；首次运行需联网下载模型（约百 MB 级）；CPU 可运行最小示例，无需付费 API 或 GPU。",
        risks: "模型与数据集各有自己的许可证，商用前需逐个核对；模型升级可能改变向量维度与语义空间，生产环境要固定版本并做回归评测。",
        docsScore: 95,
        activityScore: 96,
        utilityScore: 95,
        healthScore: 94,
        rankScore: 93.6,
        readmeLength: 42_000,
        hasExamples: true,
        hasInstall: true,
        hasLicense: true,
      },
    },
    {
      key: "txtai",
      type: "PROJECT",
      title: "txtai：用一个库串起语义索引、知识图谱与 LLM 工作流",
      originalTitle: "neuml/txtai",
      oneLine: "从本地向量索引到 RAG 工作流都能在同一套 Python 接口里完成，适合快速验证端到端原型。",
      whyImportant: "它把嵌入、检索、图与 LLM 编排放在同一抽象层，能少写很多“胶水代码”，但也要警惕一站式框架带来的锁定。",
      impact: "适合数据团队在 1 天内搭出可演示的内部知识库；如果已有成熟向量库或复杂权限体系，则应只借鉴其 pipeline 分层。",
      nextStep: "安装 txtai 后索引 3 条示例文本并执行一次语义搜索，确认返回分数与预期是否一致。",
      summary:
        "txtai 是一个面向语义搜索、嵌入索引、图分析与 LLM 工作流的 Python 框架，支持本地嵌入模型和多种工作流组合。\n\n当前为 Demo Mode 示例快照：元数据来自 GitHub 公开信息，增长数字用于演示项目筛选，不代表实时曲线。",
      sourceSlug: "demo-media",
      sourceUrl: "https://github.com/neuml/txtai",
      publishedAt: hoursAgo(4.5),
      credibility: "CONFIRMED",
      difficulty: "INTERMEDIATE",
      readingMinutes: 8,
      tags: ["开源项目", "RAG", "Agent", "项目"],
      impactScore: 88,
      utilityScore: 92,
      trustScore: 96,
      completenessScore: 91,
      freshnessScore: 94,
      baseScore: 89.4,
      finalScore: 90.6,
      feedbackScore: 1.2,
      editorNote: "示例数据 · 项目快照",
      details: { kind: "project", growthBaseline: true, license: "Apache-2.0" },
      rawItems: [
        { source: "demo-media", title: "neuml/txtai · 13,859 stars · Apache-2.0", url: "https://github.com/neuml/txtai", excerpt: "示例项目快照：txtai 是面向语义搜索、LLM 编排与工作流的 Python 框架。", author: "neuml", hoursAgo: 4.5, externalId: "demo-project-txtai" },
      ],
      project: {
        repoFullName: "neuml/txtai",
        repoUrl: "https://github.com/neuml/txtai",
        stars: 13859,
        growth7d: 312,
        forks: 1173,
        language: "Python",
        license: "Apache-2.0",
        pushedAt: new Date("2026-12-22T02:13:54Z"),
        repoCreatedAt: new Date("2020-08-09T19:14:59Z"),
        topics: ["semantic-search", "llm", "rag", "embeddings", "workflow"],
        useCases: "快速搭本地知识库、文本聚类、语义搜索与 RAG 原型；适合把多个 AI 步骤串成可重复执行的 pipeline。",
        audience: "希望用较小代码量验证 RAG/语义检索的开发者、数据团队与技术负责人。",
        quickStart: [
          { title: "创建虚拟环境", detail: "先隔离依赖，再安装 txtai。", command: "python -m venv .venv && . .venv/Scripts/activate" },
          { title: "安装 txtai", detail: "只安装核心包，先验证基础 embedding 流程。", command: "pip install -U txtai" },
          { title: "索引并检索 3 条文本", detail: "用内置语义搜索示例确认索引与查询链路。", command: "python -c \"from txtai import Embeddings; e=Embeddings(); e.index(['US Constitution','Roman Empire','The quick brown fox']); print(e.search('ancient empire', 1))\"" },
        ],
        prerequisites: "Python 3.10+；最小示例可在 CPU 上运行，首次可能需要下载嵌入模型；接 LLM 时再准备 API 或本地推理环境。",
        risks: "一站式框架升级可能带来 API 变化；默认示例不等于生产权限、增量更新与高可用方案，接入企业数据前要单独评估安全与备份。",
        docsScore: 92,
        activityScore: 97,
        utilityScore: 92,
        healthScore: 93,
        rankScore: 91.5,
        readmeLength: 38_000,
        hasExamples: true,
        hasInstall: true,
        hasLicense: true,
      },
    },
    {
      key: "model2vec",
      type: "PROJECT",
      title: "Model2Vec：把 embedding 压成 CPU 也能秒跑的静态向量",
      originalTitle: "MinishLab/model2vec",
      oneLine: "把 sentence transformer 蒸馏成轻量静态模型，在 CPU 上快速完成语义检索、分类和去重。",
      whyImportant: "它解决的是“嵌入成本”而不是榜单分数：对于离线分类、海量去重和边缘设备，向量生成速度往往比多几个点准确率更重要。",
      impact: "适合作为批量文本处理的第一层粗筛，或给低资源环境提供可运行的语义能力；中文效果与长文本场景仍需自测。",
      nextStep: "加载 potion-base-8M，对 20 条中文短句编码并测量耗时；再与现有 embedding 方案比较检索命中率。",
      summary:
        "Model2Vec 提供静态 embedding 蒸馏方法，把较大的 sentence transformer 转成更小、更快的模型，目标是在 CPU 环境中低延迟生成向量。\n\n当前为 Demo Mode 示例快照：该项目以“7 日新增 248 Star、超过默认快速增长阈值”的示例情景进入日报，增长数字不代表实时曲线。",
      sourceSlug: "demo-media",
      sourceUrl: "https://github.com/MinishLab/model2vec",
      publishedAt: hoursAgo(7),
      credibility: "CONFIRMED",
      difficulty: "INTERMEDIATE",
      readingMinutes: 7,
      tags: ["开源项目", "RAG", "边缘计算", "项目"],
      impactScore: 82,
      utilityScore: 89,
      trustScore: 95,
      completenessScore: 88,
      freshnessScore: 91,
      baseScore: 83.9,
      finalScore: 84.8,
      feedbackScore: 0.9,
      editorNote: "示例数据 · 项目快照",
      details: { kind: "project", growthBaseline: true, license: "MIT" },
      rawItems: [
        { source: "demo-media", title: "MinishLab/model2vec · 2,327 stars · MIT", url: "https://github.com/MinishLab/model2vec", excerpt: "示例项目快照：Model2Vec 通过蒸馏生成轻量静态嵌入，可在 CPU 上运行。", author: "MinishLab", hoursAgo: 7, externalId: "demo-project-model2vec" },
      ],
      project: {
        repoFullName: "MinishLab/model2vec",
        repoUrl: "https://github.com/MinishLab/model2vec",
        stars: 2327,
        growth7d: 248,
        forks: 135,
        language: "Python",
        license: "MIT",
        pushedAt: new Date("2026-12-18T11:15:52Z"),
        repoCreatedAt: new Date("2024-07-18T10:33:59Z"),
        topics: ["embeddings", "static-embeddings", "rag"],
        useCases: "批量文本分类、语义去重、离线检索和边缘设备上的轻量 embedding；适合作为大模型的低成本前置粗筛。",
        audience: "需要在 CPU、CLI 或大批量离线任务中运行 embedding 的开发者与数据工程师。",
        quickStart: [
          { title: "创建虚拟环境", detail: "使用独立 Python 环境。", command: "python -m venv .venv && . .venv/Scripts/activate" },
          { title: "安装 model2vec", detail: "先安装并验证最小模型。", command: "pip install -U model2vec" },
          { title: "编码 2 条短句", detail: "确认模型可下载并打印向量形状。", command: "python -c \"from model2vec import StaticModel; m=StaticModel.from_pretrained('minishlab/potion-base-8M'); print(m.encode(['hello world','ai radar']).shape)\"" },
        ],
        prerequisites: "Python 3.9+，CPU 可运行，首次需下载模型；不需要付费 API 或 GPU。",
        risks: "静态词袋式向量的上下文理解与多语言效果不一定媲美大型 transformer；上线前请用你自己的中文语料评估召回率、维度与许可证。",
        docsScore: 89,
        activityScore: 93,
        utilityScore: 89,
        healthScore: 91,
        rankScore: 88.4,
        readmeLength: 24_000,
        hasExamples: true,
        hasInstall: true,
        hasLicense: true,
      },
    },
    {
      key: "prompt-three-part",
      type: "TIP",
      title: "用「角色—约束—验收」三段式，把模糊需求变成可执行 Prompt",
      originalTitle: "Prompt 技巧：角色、约束、验收标准",
      oneLine: "不要只写“帮我写好一点”；把读者、硬约束和输出前的自检标准说清楚，结果会稳定得多。",
      whyImportant: "它把提示词从“语气许愿”变成可验证的任务说明，几乎适用于写作、分析、代码审查和会议纪要，今天就能试。",
      impact: "你会更容易判断问题出在输入、模型还是验收标准；团队也能把有效提示词沉淀成可复用的工作模板。",
      nextStep: "拿一段你昨天写过的模糊 Prompt，补上“角色与受众、3 条硬约束、3 条验收标准”，对比两次输出。",
      summary:
        "这是一个 8 分钟即可完成的小练习：把一句模糊需求拆成角色（谁在写、给谁看）、约束（格式、长度、证据边界）与验收（输出前必须自检的清单）。\n\n该技巧为编辑精选示例内容，不依赖具体模型或付费工具；示例中的输出需要你基于真实材料核验。",
      sourceSlug: "demo-media",
      sourceUrl: "https://example.com/demo/tips/prompt-three-part",
      publishedAt: hoursAgo(2.5),
      credibility: "CONFIRMED",
      difficulty: "BEGINNER",
      readingMinutes: 8,
      tags: ["实用技巧", "提示词", "办公效率"],
      impactScore: 78,
      utilityScore: 96,
      trustScore: 92,
      completenessScore: 95,
      freshnessScore: 96,
      baseScore: 86.1,
      finalScore: 88.4,
      feedbackScore: 2.3,
      editorNote: "示例数据 · 编辑精选技巧",
      details: {
        kind: "tip",
        scenario: "写周报、改代码、做行业分析时，模型总是答得很泛，或者格式每次都不一样。",
        steps: [
          "先写角色与受众：例如“你是一名 B2B SaaS 产品经理，读者是没时间看细节的工程负责人”。",
          "再写硬约束：字数、结构、必须只使用给定材料、不知道时明确说“材料未提及”。",
          "最后写验收标准：输出前逐项自检“是否包含结论、依据、风险、下一步”，缺一项就自动补全。",
          "把原始材料明确放在分隔符内，并要求模型先引用材料中的事实，再给分析。",
        ],
        promptExample: "你是一名 B2B SaaS 产品经理，读者是工程负责人。请只基于下方材料写一段 180 字以内的决策摘要。\n硬约束：\n1) 按“结论 / 依据 / 风险 / 下一步”四段输出；\n2) 每个事实必须能在材料中找到；\n3) 材料没说的内容写“材料未提及”，不要补造。\n验收：输出前检查四段是否齐全、字数是否超限、是否出现材料外的数字。\n材料：<<<\n[粘贴你的原始材料]\n>>>",
        expectedOutcome: "你会得到结构稳定、可追溯、方便直接转发或继续修改的初稿。",
        pitfalls: [
          "角色写得太空，如“你是顶级专家”，不如写清读者和决策场景。",
          "验收标准太多，一次只保留 3 条最关键的。",
          "忘记限制“材料未提及时怎么说”，模型就容易自行补全。",
        ],
        practice: "在 8 分钟内，用同一段 300 字会议记录分别跑“模糊 Prompt”和“三段式 Prompt”，只比较事实错误、结构完整度和可修改成本。",
        minutes: 8,
      },
      rawItems: [
        { source: "demo-media", title: "编辑精选：用「角色—约束—验收」写出可执行 Prompt", url: "https://example.com/demo/tips/prompt-three-part", excerpt: "示例技巧卡：把模糊需求拆成角色与受众、硬约束、验收标准三段，并用原始材料限定事实边界。", author: "AI 每日雷达编辑部", hoursAgo: 2.5, externalId: "demo-tip-prompt-three-part" },
      ],
    },
    {
      key: "rag-three-metrics",
      type: "TIP",
      title: "给 RAG 演示加 3 个可观测指标，10 分钟找到坏召回",
      originalTitle: "RAG 技巧：召回命中率、引用正确率、拒答率",
      oneLine: "别只看最终回答“像不像”；同时记录召回是否包含答案、引用是否支持结论、无答案时是否会拒答。",
      whyImportant: "这三个指标能把“模型不行”拆成检索、生成与边界判断三类问题，避免盲目换模型或堆提示词。",
      impact: "适合任何已有 RAG 原型的团队；用一张 10 行表格就能建立可比较的基线，后续每次改 chunk、embedding 或 prompt 都有数可看。",
      nextStep: "从真实问答日志中挑 10 条，为每条标出“答案所在片段”，记录 Top-3 是否命中、引用是否被支持、无答案题是否拒答。",
      summary:
        "这是一个面向 RAG 原型的 10–15 分钟诊断练习：固定 10 个问题与标准答案片段，分别计算召回命中率、引用支持率和无答案拒答率，再把错误定位到检索或生成阶段。\n\n该技巧为编辑精选示例内容，不绑定具体向量库或模型。",
      sourceSlug: "demo-media",
      sourceUrl: "https://example.com/demo/tips/rag-three-metrics",
      publishedAt: hoursAgo(6.5),
      credibility: "CONFIRMED",
      difficulty: "INTERMEDIATE",
      readingMinutes: 12,
      tags: ["实用技巧", "RAG", "评测", "编程"],
      impactScore: 74,
      utilityScore: 94,
      trustScore: 91,
      completenessScore: 92,
      freshnessScore: 91,
      baseScore: 83.4,
      finalScore: 87.1,
      feedbackScore: 3.7,
      editorNote: "示例数据 · 编辑精选技巧",
      details: {
        kind: "tip",
        scenario: "RAG Demo 看起来能回答，但一换问题就答非所问；团队不知道应该改切块、换 embedding 还是改提示词。",
        steps: [
          "准备 10 条真实问题：7 条材料内可回答，3 条材料内明确无答案。",
          "为 7 条可回答题标注“答案应来自哪个片段”，只记录片段 ID，不写冗长标准答案。",
          "运行系统，记录 Top-3 是否出现目标片段、最终引用是否真的支持结论、3 条无答案题是否拒答。",
          "把错误分桶：目标片段未召回→检索问题；召回但回答错→生成或上下文组织问题；无答案却硬答→边界与提示词问题。",
        ],
        promptExample: "你是严格的 RAG 评审员。给定【问题】【Top-K 片段】【模型回答】，只输出 JSON：\n{ \"answerable\": true/false, \"target_in_topk\": true/false, \"citation_supported\": true/false, \"should_refuse\": true/false, \"did_refuse\": true/false, \"issue_stage\": \"retrieval|generation|boundary|none\", \"evidence\": \"引用片段中的一句原文\" }\n若片段中没有答案，answerable=false，不要根据常识补全。",
        expectedOutcome: "得到一张能定位主要瓶颈的基线表：例如召回命中 6/7、引用支持 5/7、无答案拒答 2/3，下一步该改哪里一目了然。",
        pitfalls: [
          "只测模型编造的“漂亮问题”，不测真实用户问法和无答案问题。",
          "把“引用存在”当成“引用支持结论”；必须核对引用句是否真的蕴含结论。",
          "一次同时改切块、模型和提示词，导致无法判断收益来自哪里。",
        ],
        practice: "限时 10 分钟：选 3 条可回答 + 1 条无答案问题跑一遍，把 issue_stage 填出来，并只挑一个最高频问题做修复。",
        minutes: 12,
      },
      rawItems: [
        { source: "demo-media", title: "编辑精选：给 RAG 演示加 3 个可观测指标", url: "https://example.com/demo/tips/rag-three-metrics", excerpt: "示例技巧卡：用召回命中率、引用支持率、无答案拒答率定位 RAG 的检索/生成/边界问题。", author: "AI 每日雷达编辑部", hoursAgo: 6.5, externalId: "demo-tip-rag-three-metrics" },
      ],
    },
    {
      key: "meeting-fields-first",
      type: "TIP",
      title: "会议纪要别直接让 AI 总结：先抽 5 个字段，再写 100 字结论",
      originalTitle: "会议纪要技巧：字段抽取优先于自由总结",
      oneLine: "先抽取决议、负责人、截止时间、待确认项和风险，再生成摘要，能显著减少“看起来顺但漏了关键动作”的情况。",
      whyImportant: "自由总结最擅长压缩文字，却容易漏掉责任人与时间；先抽字段等于给模型一张检查表。",
      impact: "适合项目周会、客户访谈和需求评审；输出天然可进入任务系统，而不是又一篇需要二次整理的纪要。",
      nextStep: "贴入一段 5 分钟会议转写，先只让模型输出 5 个字段的 JSON，确认没有编造后，再让它写 100 字结论。",
      summary:
        "这是一个 9 分钟的结构化输出练习：把会议纪要拆成两阶段，第一阶段只抽取固定字段并标注“原文未提及”，第二阶段再基于字段写结论。\n\n该技巧为编辑精选示例内容，适用于任何支持结构化输出的对话模型。",
      sourceSlug: "demo-media",
      sourceUrl: "https://example.com/demo/tips/meeting-fields-first",
      publishedAt: hoursAgo(9),
      credibility: "CONFIRMED",
      difficulty: "BEGINNER",
      readingMinutes: 9,
      tags: ["实用技巧", "办公效率", "结构化输出"],
      impactScore: 70,
      utilityScore: 93,
      trustScore: 91,
      completenessScore: 91,
      freshnessScore: 88,
      baseScore: 81.8,
      finalScore: 82.9,
      feedbackScore: 1.1,
      editorNote: "示例数据 · 编辑精选技巧",
      details: {
        kind: "tip",
        scenario: "会议转写很长，直接让 AI 总结容易漏掉谁负责、什么时候交付，甚至把讨论中的想法写成已决定事项。",
        steps: [
          "第一轮只允许输出 JSON：decisions、owners、deadlines、open_questions、risks 五个字段。",
          "对每个字段强制附上原文短引用；原文没有的信息统一写“未提及”，禁止推断。",
          "人工快速核对五个字段，尤其是负责人和日期。",
          "第二轮只基于核对后的字段写 100 字结论，并单独列出“需要确认”的事项。",
        ],
        promptExample: "你是会议记录员。请只从下方转写中抽取信息，不要总结，不要推断。输出 JSON：\n{\"decisions\":[{\"text\":\"\",\"quote\":\"\"}],\"owners\":[{\"task\":\"\",\"owner\":\"\",\"quote\":\"\"}],\"deadlines\":[{\"task\":\"\",\"date\":\"\",\"quote\":\"\"}],\"open_questions\":[{\"text\":\"\",\"quote\":\"\"}],\"risks\":[{\"text\":\"\",\"quote\":\"\"}]}\n任何字段在原文中没有明确出现时写“未提及”，quote 必须是原文连续片段。",
        expectedOutcome: "先得到可核查的结构化事实，再得到一段不会超出材料范围的短结论。",
        pitfalls: [
          "跳过字段核对直接要摘要，模型仍可能把讨论误写成决议。",
          "没有要求“原文引用”，很难发现字段是猜的。",
          "把相对时间（下周三）直接当日期，应保留原话并另行确认。",
        ],
        practice: "用一段 300 字项目周会转写跑两轮：第一轮只抽字段并逐项核对引用，第二轮写 100 字结论；把漏项记成模板改进项。",
        minutes: 9,
      },
      rawItems: [
        { source: "demo-media", title: "编辑精选：会议纪要字段抽取优先于自由总结", url: "https://example.com/demo/tips/meeting-fields-first", excerpt: "示例技巧卡：先抽取决议、负责人、截止时间、待确认项和风险，再写 100 字结论。", author: "AI 每日雷达编辑部", hoursAgo: 9, externalId: "demo-tip-meeting-fields-first" },
      ],
    },
  ];
}

async function seedContent() {
  const sources = await prisma.source.findMany();
  const sourceBySlug = new Map(sources.map((source) => [source.slug, source]));
  const seeds = getContentSeeds();
  const contentIdByKey = new Map<string, string>();

  for (const seed of seeds) {
    const primarySource = sourceBySlug.get(seed.sourceSlug);
    if (!primarySource) throw new Error(`Missing seed source: ${seed.sourceSlug}`);
    const rawPublished = seed.rawItems.map((raw) => hoursAgo(raw.hoursAgo));
    const firstSeenAt = new Date(Math.min(...rawPublished.map((date) => date.getTime())));
    const lastSeenAt = new Date(Math.max(...rawPublished.map((date) => date.getTime())));
    const distinctSources = [...new Set(seed.rawItems.map((raw) => raw.source))];
    const cluster = await prisma.storyCluster.create({
      data: {
        canonicalTitle: seed.rawItems[0].title,
        normalizedKey: clusterKey(seed.rawItems[0].title),
        canonicalUrl: normalizeUrl(seed.rawItems[0].url),
        sourceCount: distinctSources.length,
        firstSeenAt,
        lastSeenAt,
        confidence: seed.credibility,
        status: "ACTIVE",
        createdAt: firstSeenAt,
        updatedAt: lastSeenAt,
      },
    });
    const sourceNames: string[] = [];
    for (const raw of seed.rawItems) {
      const source = sourceBySlug.get(raw.source);
      if (!source) throw new Error(`Missing seed raw source: ${raw.source}`);
      sourceNames.push(source.name);
      const publishedAt = hoursAgo(raw.hoursAgo);
      await prisma.rawItem.create({
        data: {
          sourceId: source.id,
          externalId: raw.externalId,
          url: raw.url,
          canonicalUrl: normalizeUrl(raw.url),
          title: raw.title,
          titleNormalized: clusterKey(raw.title),
          excerpt: raw.excerpt,
          author: raw.author ?? null,
          publishedAt,
          fetchedAt: hoursAgo(Math.max(0.1, raw.hoursAgo - 0.1)),
          language: "zh",
          contentHash: clusterKey(`${raw.title}-${raw.url}`).slice(0, 32),
          rawMetaJson: JSON.stringify({ demo: true, kind: seed.type === "PROJECT" ? "github" : seed.type === "TIP" ? "tip" : "event" }),
          isDemo: true,
          clusterId: cluster.id,
        },
      });
    }

    const content = await prisma.contentItem.create({
      data: {
        clusterId: cluster.id,
        type: seed.type,
        title: seed.title,
        originalTitle: seed.originalTitle ?? seed.rawItems[0].title,
        oneLine: seed.oneLine,
        whyImportant: seed.whyImportant,
        impact: seed.impact,
        nextStep: seed.nextStep,
        summary: seed.summary,
        sourceName: primarySource.name,
        sourceUrl: seed.sourceUrl,
        sourceNamesJson: JSON.stringify([...new Set(sourceNames)]),
        publishedAt: seed.publishedAt,
        credibility: seed.credibility,
        difficulty: seed.difficulty,
        readingMinutes: seed.readingMinutes,
        tagsJson: JSON.stringify(seed.tags),
        detailsJson: JSON.stringify(seed.details ?? {}),
        impactScore: seed.impactScore,
        utilityScore: seed.utilityScore,
        trustScore: seed.trustScore,
        completenessScore: seed.completenessScore,
        freshnessScore: seed.freshnessScore,
        feedbackScore: seed.feedbackScore ?? 0,
        baseScore: seed.baseScore,
        finalScore: seed.finalScore,
        aiModel: "demo-editorial-v1",
        aiGeneratedAt: hoursAgo(Math.max(0.2, seed.rawItems[0].hoursAgo - 0.1)),
        isDemo: true,
        status: seed.status ?? "PUBLISHED",
        pinned: seed.pinned ?? false,
        hidden: false,
        needsReview: seed.needsReview ?? false,
        reviewNote: seed.reviewNote ?? null,
        editorNote: seed.editorNote ?? "示例数据",
        projectProfile: seed.project
          ? {
              create: {
                repoFullName: seed.project.repoFullName,
                repoUrl: seed.project.repoUrl,
                stars: seed.project.stars,
                growth7d: seed.project.growth7d,
                forks: seed.project.forks,
                language: seed.project.language,
                license: seed.project.license,
                pushedAt: seed.project.pushedAt,
                repoCreatedAt: seed.project.repoCreatedAt,
                archived: false,
                topicsJson: JSON.stringify(seed.project.topics),
                useCases: seed.project.useCases,
                audience: seed.project.audience,
                quickStartJson: JSON.stringify(seed.project.quickStart),
                prerequisites: seed.project.prerequisites,
                risks: seed.project.risks,
                docsScore: seed.project.docsScore,
                activityScore: seed.project.activityScore,
                utilityScore: seed.project.utilityScore,
                healthScore: seed.project.healthScore,
                rankScore: seed.project.rankScore,
                readmeLength: seed.project.readmeLength,
                hasExamples: seed.project.hasExamples,
                hasInstall: seed.project.hasInstall,
                hasLicense: seed.project.hasLicense,
                capturedAt: hoursAgo(3),
              },
            }
          : undefined,
      },
    });
    contentIdByKey.set(seed.key, content.id);

    if (seed.project) {
      await prisma.projectSnapshot.createMany({
        data: [
          { repoFullName: seed.project.repoFullName, snapshotDate: dateKey(daysAgo(14), "UTC"), stars: seed.project.stars - seed.project.growth7d - Math.round(seed.project.growth7d * 0.72), capturedAt: daysAgo(14) },
          { repoFullName: seed.project.repoFullName, snapshotDate: dateKey(daysAgo(7), "UTC"), stars: seed.project.stars - seed.project.growth7d, capturedAt: daysAgo(7) },
          { repoFullName: seed.project.repoFullName, snapshotDate: dateKey(NOW, "UTC"), stars: seed.project.stars, capturedAt: hoursAgo(3) },
        ],
      });
    }
  }
  return contentIdByKey;
}

async function seedDigestAndActivity(contentIdByKey: Map<string, string>) {
  const id = (key: string) => {
    const value = contentIdByKey.get(key);
    if (!value) throw new Error(`Missing content key: ${key}`);
    return value;
  };
  const digest = await prisma.dailyDigest.create({
    data: {
      userId: "usr_demo",
      digestDate: dateKey(),
      timezone: "Asia/Shanghai",
      title: "今天，AI 圈真正值得看的 10 件事",
      intro: "从 14 个来源、17 条原始动态中筛出 10 条内容。端侧长上下文、Agent 评测与轻量向量模型是今天最值得追踪的三条线；预计 15 分钟读完摘要与行动建议。",
      oneLine: "今天值得记住的主线是「端侧长上下文 × Agent 评测 × 轻量向量」：能力竞争正在转向谁能让普通开发者在本地、低成本、可验证地用起来。",
      actionTitle: "用 8 分钟跑通一次「角色—约束—验收」提示词",
      actionStepsJson: JSON.stringify([
        "找一段昨天写过的模糊 Prompt，标出“谁写、给谁看、要什么格式”。",
        "补上 3 条硬约束与 3 条验收标准，特别是“材料未提及时怎么写”。",
        "同一段材料跑两遍，只记录事实错误、结构完整度和修改时间。",
      ]),
      actionMinutes: 8,
      reviewQuestion: "今天的三条主线里，哪一条最可能改变你现有工作流的一个环节？你会用什么最小实验验证？",
      estimatedMinutes: 15,
      generatedAt: hoursAgo(0.1),
      isDemo: true,
      status: "PUBLISHED",
    },
  });

  const digestItems: Array<{ key: string; section: string; position: number; reason: string }> = [
    { key: "aperture-long", section: "MUST_READ", position: 0, reason: "综合排序 94.6，今日信息增量最高；3 个来源相互印证。" },
    { key: "sentence-transformers", section: "MUST_READ", position: 1, reason: "实用性 95 分，9 分钟即可验证一次检索召回改进。" },
    { key: "prompt-three-part", section: "MUST_READ", position: 2, reason: "零成本、8 分钟可完成，今天就能用于写作或代码任务。" },
    { key: "northstar-agent-bench", section: "EVENT", position: 0, reason: "与 Agent 关注方向高度相关，且有两个来源印证。" },
    { key: "pulsebench-code", section: "EVENT", position: 1, reason: "编程方向的重要评测信号，但需在自有仓库复现。" },
    { key: "cloudmint-devforge", section: "EVENT", position: 2, reason: "补足商业与 Agent 可观测性视角，证据等级为较可信。" },
    { key: "txtai", section: "PROJECT", position: 0, reason: "兼顾近期增长、文档完整度与最小试用成本。" },
    { key: "model2vec", section: "PROJECT", position: 1, reason: "示例 7 日新增 248 Star，超过快速增长阈值且许可证清晰。" },
    { key: "rag-three-metrics", section: "TIP", position: 0, reason: "可在 10–15 分钟内完成一次 RAG 诊断小练习。" },
    { key: "meeting-fields-first", section: "TIP", position: 1, reason: "入门友好，直接改善会议纪要的准确性与可执行性。" },
  ];
  for (const item of digestItems) {
    await prisma.digestItem.create({
      data: { digestId: digest.id, contentItemId: id(item.key), section: item.section, position: item.position, reason: item.reason },
    });
  }

  const states: Array<{ key: string; read?: boolean; saved?: boolean; readLater?: boolean; progress?: number; hoursAgo: number }> = [
    { key: "aperture-long", read: true, progress: 100, hoursAgo: 1.2 },
    { key: "northstar-agent-bench", read: true, progress: 100, hoursAgo: 2.2 },
    { key: "prompt-three-part", read: true, progress: 100, hoursAgo: 1.8 },
    { key: "sentence-transformers", readLater: true, progress: 35, hoursAgo: 3 },
    { key: "txtai", saved: true, readLater: true, progress: 20, hoursAgo: 4 },
    { key: "rag-three-metrics", saved: true, progress: 15, hoursAgo: 30 },
    { key: "model2vec", readLater: true, progress: 0, hoursAgo: 6 },
    { key: "meeting-fields-first", readLater: true, progress: 0, hoursAgo: 7 },
  ];
  for (const state of states) {
    await prisma.contentState.create({
      data: {
        userId: "usr_demo",
        contentItemId: id(state.key),
        read: state.read ?? false,
        saved: state.saved ?? false,
        readLater: state.readLater ?? false,
        readProgress: state.progress ?? 0,
        updatedAt: hoursAgo(state.hoursAgo),
      },
    });
  }

  const feedbacks: Array<{ key?: string; type: string; value: number; createdAt: Date; context?: Record<string, unknown> }> = [
    { key: "aperture-long", type: "READ", value: 0.5, createdAt: hoursAgo(2), context: { source: "today" } },
    { key: "aperture-long", type: "FINISH", value: 1.2, createdAt: hoursAgo(1.3), context: { source: "detail" } },
    { key: "sentence-transformers", type: "SAVE", value: 1.0, createdAt: hoursAgo(3), context: { source: "today" } },
    { key: "prompt-three-part", type: "FINISH", value: 1.2, createdAt: hoursAgo(1.8), context: { source: "detail" } },
    { key: "rag-three-metrics", type: "SAVE", value: 1.0, createdAt: daysAgo(1.2), context: { source: "today" } },
    { key: "txtai", type: "READ_LATER", value: 0.3, createdAt: hoursAgo(4), context: { source: "today" } },
    { key: "txtai", type: "SAVE", value: 1.0, createdAt: hoursAgo(3.9), context: { source: "today" } },
    { key: "model2vec", type: "READ_LATER", value: 0.3, createdAt: hoursAgo(6), context: { source: "today" } },
    { key: "meeting-fields-first", type: "READ_LATER", value: 0.3, createdAt: hoursAgo(7), context: { source: "today" } },
    { type: "MORE_PRACTICAL", value: 0.1, createdAt: daysAgo(3), context: { source: "feedback" } },
  ];
  for (const feedback of feedbacks) {
    await prisma.feedback.create({
      data: {
        userId: "usr_demo",
        contentItemId: feedback.key ? id(feedback.key) : null,
        type: feedback.type,
        value: feedback.value,
        contextJson: JSON.stringify(feedback.context ?? {}),
        createdAt: feedback.createdAt,
      },
    });
  }

  await prisma.pushRecord.createMany({
    data: [
      {
        userId: "usr_demo",
        digestId: digest.id,
        channel: "inapp",
        kind: "DIGEST",
        status: "DELIVERED",
        dedupeKey: `digest:${digest.id}:inapp`,
        recipientMasked: "站内收件箱",
        sentAt: hoursAgo(0.1),
        createdAt: hoursAgo(0.1),
      },
      {
        userId: "usr_demo",
        digestId: digest.id,
        channel: "email",
        kind: "DIGEST",
        status: "SIMULATED",
        dedupeKey: `digest:${digest.id}:email`,
        recipientMasked: "li***@example.com",
        providerId: "demo-mode",
        sentAt: hoursAgo(0.1),
        createdAt: hoursAgo(0.1),
      },
      {
        userId: "usr_demo",
        digestId: digest.id,
        channel: "feishu",
        kind: "DIGEST",
        status: "SIMULATED",
        dedupeKey: `digest:${digest.id}:feishu`,
        recipientMasked: "飞书 Webhook",
        providerId: "demo-mode",
        sentAt: hoursAgo(0.1),
        createdAt: hoursAgo(0.1),
      },
      {
        userId: "usr_demo",
        contentItemId: id("aperture-long"),
        channel: "inapp",
        kind: "REALTIME",
        status: "DELIVERED",
        dedupeKey: "realtime:usr_demo:demo-aperture:inapp",
        recipientMasked: "站内收件箱",
        sentAt: hoursAgo(1.8),
        createdAt: hoursAgo(1.8),
      },
      {
        userId: "usr_demo",
        contentItemId: id("northstar-agent-bench"),
        channel: "email",
        kind: "REALTIME",
        status: "FAILED",
        dedupeKey: "realtime:usr_demo:demo-northstar:email:failed",
        recipientMasked: "li***@example.com",
        error: "示例失败记录：未配置 Resend，真实模式会在补全密钥后按去重键重试。",
        createdAt: daysAgo(1.1),
      },
    ],
  });
}

async function seedRunsAndSettings() {
  const demoSources = await prisma.source.findMany({ where: { isDemo: true } });
  for (const source of demoSources) {
    const rawCount = await prisma.rawItem.count({ where: { sourceId: source.id } });
    await prisma.sourceRun.create({
      data: {
        sourceId: source.id,
        status: "SUCCESS",
        startedAt: hoursAgo(0.3),
        finishedAt: hoursAgo(0.28),
        fetched: rawCount,
        created: rawCount,
        clustered: rawCount > 2 ? 1 : 0,
        skipped: 0,
        metaJson: JSON.stringify({ demoMode: true, note: "Demo Mode：示例快照已载入，不访问外网" }),
      },
    });
    await prisma.source.update({ where: { id: source.id }, data: { lastFetchedAt: hoursAgo(0.28) } });
  }

  const settings: Array<[string, unknown]> = [
    ["demoMode", true],
    ["lastCollectAt", hoursAgo(0.28).toISOString()],
    ["lastDigestAt", hoursAgo(0.1).toISOString()],
    ["realtimeThreshold", 88],
    ["projectCriteria", { minStars: 1000, minGrowth7d: 200, activeWithinDays: 90 }],
  ];
  for (const [key, value] of settings) {
    await prisma.appSetting.create({ data: { key, valueJson: JSON.stringify(value) } });
  }
}

async function main() {
  console.log("Resetting AI Pulse demo database…");
  await resetDatabase();
  console.log("Seeding sources and demo user…");
  await seedSourcesAndUser();
  console.log("Seeding labeled demo content and project snapshots…");
  const ids = await seedContent();
  console.log("Seeding today's digest, feedback, states and push records…");
  await seedDigestAndActivity(ids);
  console.log("Seeding source runs and app settings…");
  await seedRunsAndSettings();
  const counts = {
    sources: await prisma.source.count(),
    rawItems: await prisma.rawItem.count(),
    clusters: await prisma.storyCluster.count(),
    content: await prisma.contentItem.count(),
    projects: await prisma.projectProfile.count(),
    digestItems: await prisma.digestItem.count(),
    feedback: await prisma.feedback.count(),
    pushRecords: await prisma.pushRecord.count(),
  };
  console.log("Seed complete:", JSON.stringify(counts));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
