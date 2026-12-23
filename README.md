# AI 每日雷达 / AI Pulse

> 把 AI 行业的重要事件、实用高星项目与可落地技巧，压缩成每天 10–20 分钟的中文编辑台简报。

AI Pulse 不是普通 RSS 阅读器，而是一条完整链路：

**采集 → 规范化 → 去重聚类 → 质量筛选 → 项目评分 → AI 中文解读 → 个性化排序 → 每日简报 → 多渠道推送 → 用户反馈 → 推荐调整**

首次编码前的 GitHub 调研见 [docs/RESEARCH.md](docs/RESEARCH.md)；许可证与复用声明见 [NOTICE.md](NOTICE.md)。

## 界面预览

![AI 每日雷达 · 今日简报](docs/screenshots/today.png)

| 全部动态 | 项目详情 |
|---|---|
| ![全部动态](docs/screenshots/feed.png) | ![项目详情](docs/screenshots/detail-project.png) |
| 收藏与稍后读 | 管理后台 |
| ![收藏与稍后读](docs/screenshots/library.png) | ![管理后台](docs/screenshots/admin.png) |
| 深色主题 | 首次引导 |
| ![深色主题](docs/screenshots/today-dark.png) | ![首次引导](docs/screenshots/onboarding.png) |

---

## 1. 当前实现概览

| 模块 | 已实现 |
|---|---|
| 今日简报 | 今日必看、今日大事、值得试用、今日技巧、今日一句话、今日小行动、今日复盘题；日期时间线、进度与来源雷达 |
| 全部动态 | 类型、标签、来源、难度、时间、关键词与排序筛选；卡片动作与项目指标 |
| 内容详情 | 事实摘要、重要性、影响、下一步；事件证据时间线、项目评分与最小步骤、技巧模板/坑/练习、关联内容 |
| 收藏与稍后读 | 收藏/稍后读双视图、类型筛选、多选、批量已读/未读、批量移出 |
| 推送设置 | 关注方向、水平、解读深度、三类内容比例、阅读预算、时区、频次、时间、渠道、免打扰、暂停 |
| 集成配置 | OpenAI-compatible LLM、GitHub Token、Resend、飞书机器人；AES-256-GCM 服务端加密存储，GET 只返回脱敏状态 |
| 个人反馈 | 兴趣画像、反馈样本、阅读统计、阅读历史、“更基础/更深入/更实战/少新闻/恢复均衡” |
| 管理后台 | Demo Mode、实时阈值、立即采集/生成日报、采集源状态与编辑、重复聚类、待确认内容审核与修正、项目排行、推送日志 |
| 首次引导 | 3 步向导：关注方向 → 当前水平 → 推送时间/阅读时长/时区/渠道 |
| 采集适配器 | RSS/Atom、GitHub Search API、Hugging Face Daily Papers、arXiv Atom、Hacker News Algolia；Product Hunt 预留但默认关闭（需要 Token） |
| 处理管线 | 增量聚类、URL/标题相似度去重、GitHub 快照增长、项目筛选与评分、规则摘要/AI 结构化摘要、日报生成、实时阈值推送 |
| 推送 | 站内记录、Resend 邮件、飞书互动卡片；`dedupeKey` 防重、免打扰、暂停/取消订阅、签名操作链接 |
| 定时任务 | `/api/cron/collect` 每 2 小时、`/api/cron/digest` 每小时检查本地推送时间；`vercel.json` 已配置 |
| 质量与主题 | 浅色/深色、移动端、`prefers-reduced-motion`、键盘可访问按钮与语义标题 |

### Demo Mode 说明（重要）

首次启动默认开启 **Demo Mode**：

- 数据库预置 12 条内容与 10 条日报条目，全部带 `isDemo=true`，界面统一显示“示例数据 / Demo Mode”。
- 12 条示例内容中的事件、公司名与数字均为演示情景，不代表真实新闻。
- 3 张项目快照（`sentence-transformers`、`txtai`、`model2vec`）的 Star、语言、许可证、最近提交取自 2026-12-22 的 GitHub 公开元数据；其中“7 日增长”为演示筛选用的示例数值，界面明确标注为示例快照。
- Demo Mode 下点击“立即采集”只记录本地模拟运行，不访问外网；邮件/飞书投递记为 `SIMULATED`，不会真的发送。
- 关闭 Demo Mode 后，下一次采集才读取真实 RSS/API；真实模式下不会把预置示例内容混入日报。没有 LLM Key 时生成“规则摘要”并进入待确认，不会伪装成 AI 解读。

---

## 2. 快速启动

环境要求：Node.js **20.9+**（已在 Node 26.13 验证）、npm、Windows/macOS/Linux。

```powershell
# 1. 安装依赖
npm install

# 2. 环境文件（当前交付工作区已自动生成 .env / .env.local；新克隆时执行）
Copy-Item .env.example .env
Copy-Item .env.example .env.local
# 生成并填写 APP_ENCRYPTION_KEY（仅保存在 .env.local，不提交 Git）
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"

# 3. 初始化 SQLite 并载入 Demo 数据
npm run db:push
npm run db:seed

# 4. 启动
npm run dev
# http://localhost:3000
```

> `.env` 只放 `DATABASE_URL` 供 Prisma CLI 使用；其余密钥放在 `.env.local`。Next.js 会自动加载 `.env.local` 并覆盖 `.env`。`.env*` 与 `prisma/dev.db` 已在 `.gitignore` 中。

### 常用命令

| 命令 | 作用 |
|---|---|
| `npm run dev` | 本地开发服务器 |
| `npm run build` / `npm run start` | 生产构建 / 启动 |
| `npm run typecheck` | TypeScript 严格检查 |
| `npm test` | Vitest 单元测试（58 条） |
| `npm run test:e2e` | Playwright 端到端测试（需先启动/自动启动 dev） |
| `npm run db:push` | 同步 Prisma Schema 到 SQLite |
| `npm run db:seed` | 重置并载入 Demo 数据 |
| `npm run db:reset` | `db push --force-reset` + seed |
| `npm run demo:once` | 运行一次 Demo 采集 tick（不访问外网） |
| `npm run translations:backfill` | 用翻译缓存批量回填已有英文项目的中文描述 |
| `npm run pipeline:collect` | 运行真实采集（需先关闭 Demo Mode） |
| `npm run pipeline:digest -- --force` | 强制重建当日日报 |
| `npm run pipeline:push -- --latest` | 投递最近一份日报（受去重键保护） |
| `npm run pipeline:all` | 采集 → 生成日报 → 投递 |

---

## 3. 目录结构

```text
app/
  layout.tsx / globals.css / icon.svg     根布局、主题与设计系统
  (workspace)/
    layout.tsx                            工作台 Shell 数据装配
    page.tsx                              今日简报
    feed/page.tsx                         全部动态
    content/[id]/page.tsx                 内容详情
    library/page.tsx                      收藏与稍后读
    settings/page.tsx                     推送与集成设置
    feedback/page.tsx                     个人反馈画像
    admin/page.tsx                        管理后台
  onboarding/page.tsx                     3 步首次引导
  api/                                    偏好、动作、集成、后台、定时任务、推送签名动作
components/
  shell/ today/ feed/ content/ library/ settings/ feedback/ admin/ onboarding/
lib/
  db.ts crypto.ts settings.ts user.ts actions.ts types.ts utils.ts
  collectors/                             RSS、GitHub、Hugging Face、HN 适配器
  pipeline/                               collect / process / digest / push / demo
  dedupe.ts ranking.ts projects.ts ai.ts  纯函数算法与 AI Provider
prisma/
  schema.prisma                           SQLite 开发 Schema（完整数据模型）
  postgresql/schema.prisma                PostgreSQL 生产 Schema
  seed.ts                                 Demo 数据与初始状态
scripts/run-pipeline.ts                   可被 Cron 或手工调用的 CLI
tests/unit/ tests/e2e/                    Vitest / Playwright
docs/                                    调研、架构、运维、合规
```

---

## 4. 数据模型

完整字段见 [prisma/schema.prisma](prisma/schema.prisma) 与 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。核心模型：

`User`、`UserPreference`、`Source`、`SourceRun`、`RawItem`、`StoryCluster`、`ContentItem`、`ProjectProfile`、`ProjectSnapshot`、`DailyDigest`、`DigestItem`、`ContentState`、`Feedback`、`PushRecord`、`IntegrationConfig`、`AppSetting`、`TranslationCache`。

关键设计：

- `RawItem` 保留原始链接、发布日期、摘要与元数据；同一事件多来源进入同一 `StoryCluster`。
- `ProjectSnapshot` 记录每日 Star 快照，7 日增长由“当前值 − 7 天前快照”计算；首日只建立基线。
- `ContentItem` 同时保存事实/分析字段、可信度、难度、分数与 `detailsJson`（技巧结构）。
- `PushRecord.dedupeKey` 唯一，防止同一日报/事件在同一渠道重复发送。
- `IntegrationConfig.encryptedJson` 使用 AES-256-GCM；密钥来自 `APP_ENCRYPTION_KEY`，不进入浏览器或日志。

---

## 5. 信息源与采集任务

| 来源 | 类型 | 说明 |
|---|---|---|
| GitHub Agent / RAG 高星项目、近 90 天新锐 LLM 项目 | GitHub Search API | `{date90}` 在运行时替换；README 从 raw.githubusercontent.com 读取；优先使用 GitHub Token |
| Hugging Face Daily Papers | 官方 JSON API | 标题、摘要、作者与社区热度 |
| arXiv cs.AI | 官方 Atom API | 只保存标题、摘要与元数据，不下载 PDF |
| Hacker News AI 热门 | Algolia API | 社区热度信号，不当作事实确认 |
| OpenAI News / Google AI Blog / Hugging Face Blog | RSS/Atom | 官方公告优先 |
| MIT Technology Review AI | RSS | 可信行业媒体，仅保存短摘要与回链 |
| Product Hunt AI | GraphQL | 默认关闭，需开发者 Token；MVP 不绕过授权 |

任务：

- `GET|POST /api/cron/collect`：每 2 小时（`vercel.json`），也可在管理后台点击“立即采集”。
- `GET|POST /api/cron/digest`：每小时检查一次用户本地时间、频次、免打扰；到点生成并投递日报，若某小时错过会在后续小时检查补跑。
- Cron 采集会遵守每个来源的 `fetchIntervalMinutes`；管理后台“立即采集”和手工 CLI 会强制忽略间隔。两个 Cron 端点均用 `CRON_SECRET` 做 Bearer 或 `x-cron-secret` 校验；本地未配置密钥时允许运行，生产未配置会返回 503（fail closed）。
- 独立 Worker 建议：`npm run pipeline:all` 可由 systemd / GitHub Actions / 云函数定时器调用；Serverless 长任务可调用同一 API。
- 本机 Windows：任务计划 `AI Daily Radar Auto Update` 每小时执行 `scripts/windows-daily-update.ps1`，自动拉起生产服务并调用两个 Cron 接口；日志在 `work/daily-update.log`。

---

## 6. 去重、筛选、AI 与排序

### 6.1 去重聚类

1. 规范化 URL：去 `utm_*`/`fbclid`/`ref` 等追踪参数、hash、`www.`，统一 https 与尾部斜杠。
2. 标题规范化：NFKC、去“快讯/独家/Breaking”等噪声、去标点。
3. 标题 token：英文词 + 中文单字/双字 bigram，计算 Jaccard 相似度；包含关系给 0.86。
4. 同 URL 直接视为同一事件；否则在 **72 小时窗口**内相似度 ≥ **0.56** 进入同一 `StoryCluster`。
5. 增量处理：只与近 72 小时活跃簇比较，避免全库两两比较；`sourceCount` 增加表示多来源印证。
6. 后续可在 `lib/dedupe.ts` 后接 `model2vec` / `sentence-transformers` 向量召回，不影响现有数据模型。

### 6.2 高星项目筛选与评分

默认条件（`lib/projects.ts`）：

- `stars ≥ 1000` **或** `growth7d ≥ 200`；
- 最近 90 天有提交，且未归档；
- 有描述；README 具备安装/示例章节（运行时采集要求 README ≥ 500 字符）；
- 许可证可识别；命中明显安全/滥用关键词则排除。

评分输出 `utility`、`health`、`docs`、`activity`、`rankScore`，并给用户展示为什么不只是 Star 排行：

- 实用性：Stars 对数、7 日增长、文档、示例、许可证、Release；
- 健康度：文档 27%、活跃 30%、许可证 15%、维护 13%、社区 15%；
- 排序：健康 42% + 实用 43% + 用户主题匹配 15%。

### 6.3 AI 结构化解读

- OpenAI-compatible `/chat/completions`，优先 JSON mode；400/422 时自动降级重试不带 `response_format`。
- 系统提示强制“只基于给定标题、短摘要、元数据”，不得编造事实/数字/链接/论文结论；证据不足必须标记 `UNCONFIRMED`/`OPINION`。
- 输出：标题、一句话、为什么重要、影响、下一步、摘要、标签、难度、阅读时间、可信度、三项分数、项目/技巧扩展字段。
- 无 Key 或模型失败：显示规则摘要并进入后台“待确认”，不冒充 AI 解读。
- 项目描述在无 LLM 时使用 MyMemory 公共翻译自动转为中文，结果写入 `TranslationCache` 持久缓存；原始英文描述保留在详情页“原始描述”中，界面标注机器翻译来源。
- 日报元信息（今日一句话、行动、复盘题）也能由 LLM 生成；无 LLM 时使用可解释的规则兜底。

### 6.4 排序与反馈

基础分（0–100）：

`可信度×15% + 行业影响×25% + 时效×12% + 主题匹配×20% + 多源印证×8% + 完整度×10% + 实用价值×10%`

个性化调整：

- `SAVE`、`FINISH`、`READ` 提高同标签/同类型权重；`NOT_INTERESTED` 显著降低；
- 三类内容比例影响类型偏置；`lessNews` 降低事件类；
- “更基础/更深入/更实战”调整解读深度与技巧权重；
- 反馈按 30 天半衰期衰减；单条内容最多调整 ±22 分，避免画像锁死。

---

## 7. 推送与集成配置

所有配置都可以在 `/settings` 完成，普通用户无需改本地文件。集成 URL 仅允许 HTTPS；只有 `localhost` / `127.0.0.1` / `::1` 可使用 HTTP，避免把 API Key 或 Webhook 发往明文远程地址。

| 能力 | 配置位置 | 说明 |
|---|---|---|
| LLM | 设置 → 集成与安全 → LLM 解读引擎 | Base URL、模型名、API Key；Key 不回显；也可用环境变量作为默认值 |
| GitHub | 设置 → GitHub | Fine-grained token（只读公开仓库即可）；未配置时用匿名配额 |
| 邮件 | 设置 → Resend | API Key、发件人；需要先在 Resend 验证发件域 |
| 飞书 | 设置 → 飞书机器人 | 自定义机器人 Webhook + 可选签名 Secret |
| 推送偏好 | 设置 → 推送节奏 | 模式（仅日报/仅实时/两者）、频次、时间、时区、渠道、免打扰、暂停 |
| 实时阈值 | 设置 → 运行与演示 / 管理后台 | 默认 88；仅 `impactScore ≥ 阈值` 且可信度为 `CONFIRMED/CREDIBLE` 时触发 |
| Demo Mode | 管理后台 / 设置 | 切换后下一次采集/日报使用真实数据与真实投递 |

每封邮件/飞书卡片包含：标题、一句话摘要、为什么值得看、原文链接、查看详情、收藏、已读、不感兴趣、暂停推送、取消订阅。**项目推送**额外包含：项目做什么、有什么帮助/提效、Stars 与 7 日增长、语言与许可证、实用性与健康度、适合谁、两步最小试用、前置条件与风险限制，用户不点原文也能完成初步判断。链接使用 HMAC 签名并默认 30 天过期；邮件/飞书内操作也走同一套 `ContentState` 与 `Feedback`。

签名动作入口：`GET /api/push/action?token=...`。`pause` 仅暂停；`unsubscribe` 同时暂停并把渠道清空，用户可回到设置页重新开启。

---

## 8. 完整演示流程

```powershell
# 1. 准备干净 Demo 数据
npm run db:reset

# 2. Demo Mode 采集 tick（模拟调度，不访问外网）
npm run demo:once

# 3. 关闭 Demo Mode 后才会运行真实采集；先在 /admin 或 /settings 关闭 Demo Mode
#    也可以直接通过 API：
$body = @{ demoMode = $false } | ConvertTo-Json
Invoke-RestMethod -Method Patch -Uri http://localhost:3000/api/admin/settings -ContentType 'application/json' -Body $body

# 4. 真实采集（示例；需先启动应用以使用其环境变量，或保证 .env.local 可被脚本读取）
npm run pipeline:collect

# 5. 强制重建当天日报并投递
npm run pipeline:digest -- --force
npm run pipeline:push -- --latest
```

更推荐的界面上手顺序：

1. 打开 `/`：查看“今日简报”，标记一条“已读”、收藏一条、对一条点“不感兴趣”。
2. 打开 `/feed`：按“项目 + RAG”筛选，进入任意项目详情，查看评分、风险与最小步骤。
3. 打开 `/library`：在“稍后读”多选两条，批量标为已读。
4. 打开 `/settings`：修改推送时间/渠道并保存；需要真实投递时配置 LLM/Resend/飞书。
5. 打开 `/admin`：点“立即采集”→ “生成日报”，检查重复聚类、待确认内容、项目排行与推送记录；编辑一条待确认摘要并“通过并发布”。
6. 打开 `/feedback`：点击“更实战”或“少新闻”，观察画像配比变化。
7. 重新生成日报：`npm run pipeline:digest -- --force`，确认顺序与内容比例随反馈变化。

---

## 9. 开源许可证

本项目采用 **MIT License**，允许个人与商业使用、修改、分发和再许可；请保留版权与许可声明。完整文本见 [LICENSE](LICENSE)。

---

## 10. 测试与部署

```powershell
npm run typecheck
npm test
npm run build
npm run test:e2e
```

Playwright 会自动启动 `npm run dev`（`reuseExistingServer=true`），默认使用本机 Chrome；CI 无 Chrome 时可设 `PLAYWRIGHT_CHANNEL=chromium` 并运行 `npx playwright install chromium`。

### Vercel

1. 数据库改为 PostgreSQL：使用 `prisma/postgresql/schema.prisma`，设置 `DATABASE_URL`，执行：
   `npx prisma generate --schema prisma/postgresql/schema.prisma` 与 `npx prisma db push --schema prisma/postgresql/schema.prisma`。
2. 在 Vercel 配置环境变量：`DATABASE_URL`、`APP_ENCRYPTION_KEY`、`APP_BASE_URL`、`CRON_SECRET`，以及可选的 LLM/GitHub/Resend/飞书默认值。
3. 部署；`vercel.json` 已提供两个 Cron。
4. 生产建议为管理后台加 SSO/访问网关（当前是单工作区 Demo 管理员，默认不做登录体系）。

### Docker / 独立 Worker

```bash
npm run build
npm run start       # Web
npm run pipeline:all # 由 systemd / cron / 云任务独立执行
```

SQLite 适合单机 Demo；并发 Worker、Serverless 或多实例部署请使用 PostgreSQL。更细的部署与故障排查见 [docs/OPERATIONS.md](docs/OPERATIONS.md)。

---

## 11. 已知限制与未实现项

- 第一版是**单工作区 Demo 用户**，没有完整注册登录、团队/角色权限与计费；公开部署前应加 SSO 或访问网关。
- 没有社区评论、用户投稿、原生 App、X/Twitter 全量抓取、复杂 RAG 问答。
- Product Hunt 适配器未完成 GraphQL 抓取（需要 Token）；当前默认关闭。
- 真实采集默认顺序执行，以控制配额与复杂度；大规模部署应拆队列/Worker 并限制并发。
- 7 日 Star 增长需要连续快照：首次真实采集只建立基线；Demo 数据的增长值为演示数值。
- 向量语义去重、向量推荐、自动翻译尚未落地；当前是 URL + 标题词/字符 bigram 的确定性去重。
- 邮件模板为服务端转义 HTML，未引入 React Email；模板复杂化后可迁移。
- 管理 API 目前没有独立鉴权，只适合本地/受信网络或被访问网关保护的环境。
- 没有支付、复杂分析看板、A/B 实验与多语言 UI。

版权与内容合规见 [docs/COMPLIANCE.md](docs/COMPLIANCE.md)：仅保存来源摘要与原文链接，不复制全文、不绕过付费墙；未确认信息必须标“待确认/存在争议”。
