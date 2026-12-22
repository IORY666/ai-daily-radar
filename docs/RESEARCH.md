# AI 每日雷达（AI Pulse）GitHub 开源项目调研报告

> 调研日期：2026-12-22（Asia/Singapore）  
> 数据来源：GitHub REST API（经已登录的 `gh api` 调用）与各仓库 README / LICENSE / 包清单。Star 数是当日快照，之后会自然变化。  
> 原则：只把公开元数据作为选型依据；不把未核实的功能、性能或许可推断为事实。

## 1. 结论摘要

调研覆盖 7 个方向、20 个候选仓库。最终没有复制任何候选项目的源码，也没有把它们整体嵌入本项目；直接复用了 1 个宽松许可库 `rbren/rss-parser`，其余项目主要影响架构、数据字段、评分规则、交互和推送语义。

最重要的 6 个产品/技术决策：

1. **不是“RSS 阅读器”，而是编辑台式日报**：参考 Folo、Readspace 和 AWS Generative AI Newsletter，把原始信息压缩成“今日必看 / 大事 / 项目 / 技巧 / 行动 / 复盘”，而不是无限信息流。
2. **增量去重聚类而非只做 URL 去重**：参考 Dedupe 的 blocking + pairwise matching 思路，MVP 采用“规范化 URL + 标题 token/字符 bigram Jaccard + 72 小时窗口”，并保留后续接入向量模型的扩展点；不引入 Python/GPU 服务。
3. **Star 增长必须来自自有快照**：参考 Star History，但不依赖非官方 Trending 抓取或第三方曲线 API。平台保存 `ProjectSnapshot`，7 天增长由当前值与 7 天前快照计算；首日只建立基线。
4. **项目质量是“实用性 + 健康度”，不是 Star 排行榜**：参考 OpenSSF Scorecard 与 Licensee，把活跃度、文档、许可证、维护状态、增长和用户兴趣拆成可解释分数。
5. **投递是一等公民**：参考 Listmonk、Novu 与 React Email，所有触达统一写入 `PushRecord`，使用 `dedupeKey` 防重、支持免打扰/暂停/退订，并将密钥加密保存在服务端。
6. **合规优先于“抓得多”**：只保存标题、短摘要/元数据和原文链接；不复制全文、不绕过付费墙。没有 LLM Key 时明确显示“规则摘要”，不伪装成 AI 解读。

## 2. 项目清单与核验数据

| # | 方向 | 项目 | GitHub | Stars | 最近 push | 语言 | 许可证 |
|---:|---|---|---|---:|---|---|---|
| 1 | AI 资讯聚合 | ai-news-aggregator | https://github.com/SuYxh/ai-news-aggregator | 358 | 2026-12-22 | TypeScript | GitHub API 未识别；README 声称 MIT，但仓库无 LICENSE 文件 |
| 2 | AI 资讯/Newsletter | Auto-News | https://github.com/finaldie/auto-news | 915 | 2025-07-19 | Python | MIT |
| 3 | 阅读器/日报 | Readspace | https://github.com/kamui-fin/readspace | 48 | 2026-11-07 | TypeScript | AGPL-3.0 |
| 4 | AI Newsletter 示例 | Generative AI Newsletter App | https://github.com/aws-samples/generative-ai-newsletter-app | 52 | 2025-11-18 | TypeScript | MIT（README 标注 MIT-0；仓库已归档） |
| 5 | AI RSS 阅读器 | Folo | https://github.com/RSSNext/Folo | 39,537 | 2026-12-21 | TypeScript | AGPL-3.0（附特别例外） |
| 6 | RSS 路由/聚合 | RSSHub | https://github.com/DIYgod/RSSHub | 47,747 | 2026-12-22 | TypeScript | AGPL-3.0 |
| 7 | RSS/Atom 解析 | rss-parser | https://github.com/rbren/rss-parser | 1,532 | 2026-08-25 | JavaScript | MIT |
| 8 | Feed 解析（Python） | feedparser | https://github.com/kurtmckee/feedparser | 2,471 | 2026-11-02 | Python | BSD-2-Clause（pyproject；GitHub License API 未识别） |
| 9 | Feed 解析（Go） | gofeed | https://github.com/mmcdole/gofeed | 2,894 | 2026-12-21 | Go | MIT |
| 10 | 监控/自动化 Agent | Huginn | https://github.com/huginn/huginn | 50,854 | 2026-12-21 | Ruby | MIT |
| 11 | Star 趋势 | Star History | https://github.com/star-history/star-history | 9,888 | 2026-12-20 | TypeScript | MIT |
| 12 | GitHub Trending API | github-trending-api | https://github.com/huchenme/github-trending-api | 840 | 2023-01-06 | JavaScript | MIT |
| 13 | GitHub Trending 通知 | github-trending-repos | https://github.com/vitalets/github-trending-repos | 3,067 | 2026-10-11 | HTML | 无 LICENSE（GitHub API: NOASSERTION） |
| 14 | 仓库健康度 | OpenSSF Scorecard | https://github.com/ossf/scorecard | 5,956 | 2026-12-18 | Go | Apache-2.0 |
| 15 | 许可证识别 | Licensee | https://github.com/licensee/licensee | 924 | 2026-12-22 | Ruby | MIT |
| 16 | 语义检索/LLM 工作流 | txtai | https://github.com/neuml/txtai | 13,859 | 2026-12-22 | Python | Apache-2.0 |
| 17 | 模糊去重 | Dedupe | https://github.com/dedupeio/dedupe | 4,536 | 2025-07-29 | Python | MIT |
| 18 | 轻量向量模型 | Model2Vec | https://github.com/MinishLab/model2vec | 2,327 | 2026-12-18 | Python | MIT |
| 19 | Newsletter 投递 | Listmonk | https://github.com/knadh/listmonk | 24,795 | 2026-12-19 | Go | AGPL-3.0 |
| 20 | 邮件模板 | React Email | https://github.com/resend/react-email | 20,084 | 2026-12-21 | TypeScript | MIT |
| 21 | 通知基础设施 | Novu | https://github.com/novuhq/novu | 40,527 | 2026-12-21 | TypeScript | GitHub API: NOASSERTION；含企业/混合许可文件 |
| 22 | Dashboard 组件 | shadcn/ui | https://github.com/shadcn-ui/ui | 131,253 | 2026-12-19 | TypeScript | MIT |
| 23 | 后台框架 | Refine | https://github.com/refinedev/refine | 36,158 | 2026-09-10 | TypeScript | MIT |
| 24 | Dashboard 组件 | Tremor | https://github.com/tremorlabs/tremor | 3,798 | 2025-10-10 | TypeScript | Apache-2.0 |

## 3. 分方向评估与取舍

### 3.1 AI 新闻聚合与 AI Newsletter

| 项目 | 定位 / 核心功能 | 技术栈与部署难度 | 最有价值的参考点 | 决定与原因 |
|---|---|---|---|---|
| **ai-news-aggregator** | 自动聚合 80+ AI/科技源；RSS 导入、AI 过滤、双语标题、每 2 小时 GitHub Actions 更新、React 前端 | TypeScript + Actions + 静态站；部署低 | “定时采集→过滤→翻译→发布”的短链路；来源健康状态要可见 | **只做功能对比**。中文产品形态接近，但无 LICENSE 文件，不能复制代码；静态 JSON 模式也不适合多用户偏好与投递 |
| **Auto-News** | 聚合 RSS/Reddit/Tweets/YouTube 等，用 LangChain 调 ChatGPT/Gemini/Ollama 生成摘要、周报、TODO；Notion 阅读流 | Python + LangChain + Docker/K8s；部署中高 | 把“洞察”转成“TODO/行动”；周度回顾与个性化降噪 | **参考设计**。采用“每条内容必须有 nextStep，日报必须有今日小行动”；不直接依赖，因最后 push 已超过一年且 Python 多服务偏重 |
| **Readspace** | 自托管 RSS + Newsletter 阅读器，AI 五分钟日报，只用关注源并回链原文，BYOK Gemini Key | Next.js/TS + Supabase + Redis + Meilisearch + RSSHub + Docker；部署高 | 日报“先大事、再值得读全文”；AI 可关闭；BYOK；原文可追溯 | **参考交互与合规设计**。采用三档 AI 降级与 BYOK；AGPL 且组件多，不复制代码、不整体部署 |
| **AWS Generative AI Newsletter App** | 服务端生成富文本 Newsletter，可调提示词、语气、受众和排版，定时发送 | TypeScript + AWS Serverless；部署中 | 受众/语气/频率可配置；生成与发送解耦；威胁模型文档 | **参考工作流**。把用户水平映射到摘要解释深度；仓库 2025 年已归档，不依赖 |
| **Folo** | AI RSS 阅读器，统一博客/Newsletter/播客/视频/社交源，摘要、翻译、Daily Digest、Inbox | Electron/Web + TS；部署中高 | 统一时间线；摘要/翻译作为阅读辅助；日报减少未读焦虑 | **参考信息架构**。采用“克制的时间线 + 阅读时长”；AGPL 代码不复制 |

### 3.2 RSS、Atom、聚合与去重

| 项目 | 定位 / 核心功能 | 技术栈与部署难度 | 最有价值的参考点 | 决定与原因 |
|---|---|---|---|---|
| **RSSHub** | “Everything is RSSible”，用路由把大量站点转为 RSS | TypeScript/Node，自托管或公共实例；中 | 来源适配器应配置化；路由文档应包含限制与合规说明 | **参考来源模型**。不自托管或复制（AGPL），MVP 用官方 RSS/API，避免公共实例稳定性与站点条款风险 |
| **rss-parser** | 轻量 RSS/Atom 解析库 | JavaScript/Node；低 | 统一 RSS/Atom 字段、兼容缺字段 feed | **直接依赖（MIT）**。用于真实 RSS/Atom 采集；在 NOTICE 保留许可证声明 |
| **feedparser** | Python 成熟 feed 解析器，处理 RSS/Atom/RDF 等 | Python；低 | 字段规范化与容错字段集合 | **仅参考字段规范**。运行时是 TypeScript，不为解析 feed 增加 Python 服务 |
| **gofeed** | Go 的 RSS/Atom/JSON Feed 解析库 | Go；低 | 多格式兼容与测试样例 | **功能对比**。技术栈不匹配，不引入 |
| **Huginn** | 可自托管 Agent，监控网页并触发通知/摘要邮件 | Ruby + MySQL/Postgres；中 | “触发器→动作→定时摘要”的可解释自动化；SourceRun 的运行审计 | **参考自动化模型**。采用 `SourceRun` 记录每次采集结果；不自建通用工作流引擎 |

### 3.3 GitHub Trending、星标增长与健康度

| 项目 | 定位 / 核心功能 | 技术栈与部署难度 | 最有价值的参考点 | 决定与原因 |
|---|---|---|---|---|
| **Star History** | GitHub Star 历史曲线，Next.js + Tailwind | Next.js/TS；低 | 项目卡展示增长而不是静态总量；增长要能解释来源 | **参考数据产品设计**。用自有 `ProjectSnapshot` 计算 7 日增长；不调用非官方曲线接口 |
| **github-trending-api** | 非官方 GitHub Trending JSON API | Node/JS；低 | Trending 列表字段 | **不采用**。最后 push 为 2023-01，依赖爬取 GitHub Trending，稳定性和条款风险高 |
| **github-trending-repos** | 通过 GitHub 原生通知跟踪语言榜单 | GitHub Actions/HTML；低 | “关注语言/主题”的订阅思路 | **不采用代码**。无 LICENSE 文件，且 MVP 用 GitHub Search API 的 topic/created/stars 查询即可 |
| **OpenSSF Scorecard** | 开源项目安全健康度自动检查 | Go + GitHub Actions；中 | 健康度拆成多个可解释检查项，而不是一个黑盒分 | **参考评分维度**。MVP 做轻量本地评分（活跃/文档/许可证/维护/增长/实用），不执行完整 Scorecard 扫描，避免 API 配额和范围膨胀 |
| **Licensee** | Ruby 许可证识别器，按精确匹配、相似度等策略识别 | Ruby Gem/CLI；低 | 许可证未知时不要猜；保留检测依据与置信度 | **参考许可证策略**。先读 GitHub License API，再看 README/manifest 明确声明，否则显示“未识别/需确认”，不把“公开仓库”误写成“可自由使用” |

### 3.4 AI 摘要、抽取、聚类与推荐

| 项目 | 定位 / 核心功能 | 技术栈与部署难度 | 最有价值的参考点 | 决定与原因 |
|---|---|---|---|---|
| **txtai** | 语义搜索、嵌入索引、LLM 编排与工作流的一体化框架 | Python；中 | 把提取、索引、聚类、生成分成可替换 pipeline | **参考 pipeline 分层**。本项目将 `collect → normalize → cluster → enrich → rank → digest` 做成独立服务函数，方便未来替换任意一步 |
| **Dedupe** | 可扩展的模糊匹配、实体消歧和记录去重 | Python；中 | Blocking 降低比较量；成对相似度 + 阈值；人工复核 | **参考算法结构**。MVP 用标题规范化 + token/字符 bigram Jaccard + 同时间窗，不引入 Python 依赖；后台保留重复簇待确认视图 |
| **Model2Vec** | 快速静态嵌入，可 CPU 运行 | Python；低中 | 中文/多语语义去重与相似推荐的轻量路线 | **后续扩展**。MVP 无 GPU、无外部向量库；接口预留 embedding hook |
| **Novu**（也属通知方向） | 多渠道通知基础设施：Inbox、Email、Digest、Workflow、偏好 | TypeScript + Redis/DB/Worker；中高 | 统一事件模型、工作流摘要、每渠道偏好、去重 | **参考领域模型**。不直接依赖：许可非标准宽松许可、运维组件多；MVP 自建 3 个轻适配器 |
| **Listmonk**（也属订阅方向） | 自托管 Newsletter/邮件列表管理，活动、订阅者、模板、投递统计 | Go + Postgres，单二进制；中 | 退订/暂停、投递记录、失败重试、活动与订阅者分离 | **参考投递语义**。不嵌入 AGPL 服务；MVP 用 Resend API + `PushRecord` + 签名退订链接 |
| **React Email** | 用 React 组件编写响应式邮件 | TypeScript；低 | 邮件组件化、响应式与纯文本降级 | **暂不直接依赖**。MVP 只有日报/重大事件两类模板，使用转义后的 HTML 字符串更轻；模板复杂后再迁移。许可证 MIT |

### 3.5 Dashboard、办公台与后台

| 项目 | 定位 / 核心功能 | 技术栈与部署难度 | 最有价值的参考点 | 决定与原因 |
|---|---|---|---|---|
| **shadcn/ui** | 可复制、可组合的可访问组件集合 | React/Tailwind；低 | 可访问性、键盘焦点、状态语义 | **参考交互规范**。本项目用轻量自建组件与 Lucide 图标，不引入整套生成器 |
| **Refine** | React 内部工具/后台框架，CRUD、表格、权限 | React/TS；中 | 后台以任务为中心：来源、重复、待审、排行、推送记录 | **参考后台信息架构**。本项目页面少，直接用 App Router + 服务端查询更简单 |
| **Tremor** | Tailwind + Radix 的 Dashboard 组件 | React/Tailwind；低 | KPI 卡、Sparkline、紧凑数据可视化 | **参考视觉语法**。保持自定义编辑台风格，不增加组件依赖 |

## 4. 最终采用情况

| 类型 | 内容 | 说明 |
|---|---|---|
| 直接依赖 | `rbren/rss-parser`（MIT） | 真实 RSS/Atom 源解析；见 `NOTICE.md` |
| 架构借鉴 | Folo / Readspace / AWS Newsletter | 编辑台日报、阅读时长、三档 AI 降级、BYOK、原文回链 |
| 数据流程借鉴 | Auto-News / Huginn / txtai | “洞察→行动”、`SourceRun` 审计、可替换 pipeline 分层 |
| 算法与评分借鉴 | Star History / Scorecard / Licensee / Dedupe | 快照增长、可解释健康分、许可证不确定即标注、增量去重聚类 |
| 投递设计借鉴 | Listmonk / Novu / React Email | 渠道适配器、去重键、免打扰、暂停、退订、投递日志 |
| 明确未采用 | RSSHub、Folo、Readspace、Auto-News、Listmonk、Novu、Dedupe 等代码 | AGPL、混合许可、无 LICENSE、Python/Ruby/Go 多运行时或运维过重；只参考设计，未复制源码 |
| 明确淘汰 | github-trending-api | 2023 年后未更新且依赖非官方 Trending 抓取 |

## 5. 许可证策略

- MIT / Apache-2.0 / BSD：可在保留版权与许可声明的前提下复用；本项目唯一直接复用的调研对象为 MIT 的 `rss-parser`。
- AGPL-3.0：RSSHub、Folo、Readspace、Listmonk 等仅作设计参考，不复制代码、不形成衍生代码。
- 无 LICENSE / NOASSERTION：ai-news-aggregator（README 自称 MIT 但无文件）、github-trending-repos、Novu 等不复制代码。`feedparser` 的 BSD-2-Clause 由仓库 `pyproject.toml` 确认，GitHub License API 的 NOASSERTION 不作为否定依据，但本项目也未复用其代码。
