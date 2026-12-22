# 架构与数据模型

## 1. 总览

AI Pulse 采用单体 Next.js App Router 应用 + 可独立调用的 TypeScript Pipeline，数据层由 Prisma 抽象。开发环境使用 SQLite 保证开箱即用；生产可切换到 PostgreSQL，无需改业务代码。

```text
官方 RSS / 官方 API / GitHub / arXiv / HF / HN
                    │
                    ▼
          Source + SourceRun（运行审计）
                    │
                    ▼
 RawItem ──cluster──▶ StoryCluster ──1:1──▶ ContentItem
                                                │
                        ┌───────────────────────┼───────────────────────┐
                        ▼                       ▼                       ▼
                 ProjectProfile           ContentState              Feedback
                 ProjectSnapshot               │                       │
                        │                      ▼                       ▼
                        └──────────────▶ DailyDigest ──▶ DigestItem ──▶ 个性化排序
                                                │
                                                ▼
                                           PushRecord
                                                │
                        站内 / Resend 邮件 / 飞书机器人 / 签名操作链接
```

## 2. 数据模型

完整字段与索引见 `prisma/schema.prisma`。所有 JSON 字段以 `*Json` 存储，读取时由 `parseJson` 安全解析（SQLite/PostgreSQL 兼容）。

| 模型 | 作用 | 关键字段 |
|---|---|---|
| `User` | 工作区用户 | `role`、关联 `preference`、状态、反馈、日报、推送 |
| `UserPreference` | 个性化与推送偏好 | `topicsJson`、`typeRatiosJson`、`readingMinutes`、`timezone`、`digestTime`、`deliveryMode`、`channelsJson`、`dndStart/End`、`paused`、`explainDepth`、`lessNews` |
| `Source` | 可配置信息源 | `type`、`endpoint`、`category`、`trustWeight`、`fetchIntervalMinutes`、`isOfficial`、`isDemo` |
| `SourceRun` | 每次采集运行审计 | `status`、`fetched/created/clustered/skipped`、`error`、耗时、`metaJson` |
| `RawItem` | 单来源原始条目 | `url`、`canonicalUrl`、`titleNormalized`、`excerpt`、`publishedAt`、`rawMetaJson`、`clusterId` |
| `StoryCluster` | 同一事件的聚合簇 | `canonicalTitle`、`sourceCount`、`firstSeenAt/lastSeenAt`、`confidence`、`status` |
| `ContentItem` | 发布给用户的结构化卡片 | `type`、`oneLine`、`whyImportant`、`impact`、`nextStep`、`credibility`、`difficulty`、`tagsJson`、`detailsJson`、多维分数、审核状态 |
| `ProjectProfile` | 项目类扩展画像 | 仓库、Stars、增长、语言、许可证、快速开始、`benefit`（帮助/提效）、前置条件、风险、文档/活跃/实用/健康分 |
| `ProjectSnapshot` | Star 历史快照 | `repoFullName + snapshotDate` 唯一、`stars`、`capturedAt` |
| `DailyDigest` | 用户某日日报 | `digestDate`、标题、intro、一句话、行动、复盘题、预计阅读；`userId + digestDate` 唯一 |
| `DigestItem` | 日报分区条目 | `section`（MUST_READ/EVENT/PROJECT/TIP）、`position`、`reason` |
| `ContentState` | 用户对内容的行为状态 | `read`、`saved`、`readLater`、`hidden`、`readProgress`；`userId + contentItemId` 唯一 |
| `Feedback` | 可衰减行为事件 | `type`、`value`、`note`、`contextJson`、`createdAt` |
| `PushRecord` | 投递审计与防重 | `channel`、`kind`、`status`、`dedupeKey` 唯一、`recipientMasked`、`providerId`、`error` |
| `IntegrationConfig` | 加密集成配置 | `ownerId + provider` 唯一、`encryptedJson`、`maskedHint` |
| `AppSetting` | 非敏感运行参数 | `demoMode`、`realtimeThreshold`、`lastCollectAt`、`lastDigestAt` |
| `TranslationCache` | 项目描述机器翻译缓存 | `cacheKey` 唯一、`provider`、`sourceLang/targetLang`、`sourceText`、`translatedText` |

### 状态枚举（字符串）

- `ContentItem.type`: `EVENT | PROJECT | TIP`
- `ContentItem.status`: `PUBLISHED | PENDING | HIDDEN`
- `ContentItem.credibility`: `CONFIRMED | CREDIBLE | UNCONFIRMED | OPINION`
- `ContentItem.difficulty`: `BEGINNER | INTERMEDIATE | ADVANCED`
- `DigestItem.section`: `MUST_READ | EVENT | PROJECT | TIP`
- `SourceRun.status`: `RUNNING | SUCCESS | PARTIAL | FAILED`
- `StoryCluster.status`: `ACTIVE | REJECTED | IGNORED`
- `PushRecord.status`: `DELIVERED | SIMULATED | FAILED`；`kind`: `DIGEST | REALTIME`

## 3. Pipeline 分层

| 文件 | 职责 |
|---|---|
| `lib/collectors/index.ts` | 按 `Source.type` 分发到适配器；Product Hunt 明确抛错而不是假成功 |
| `lib/collectors/rss.ts` | `rss-parser` 解析 RSS/Atom，限制条数，清洗 HTML 摘要，记录 feed 元信息 |
| `lib/collectors/github.ts` | Search API 查询仓库；`{date90}` 动态替换；raw README 读取；保存 Star、许可证、topics、push 时间等候选元数据 |
| `lib/collectors/hugging-face.ts` / `hacker-news.ts` | 官方/公开 JSON API 适配与摘要清洗 |
| `lib/dedupe.ts` | URL/标题规范化、token/bigram、Jaccard、72h 判定、内容 hash（纯函数） |
| `lib/pipeline/process.ts` | `upsertRawItemAndCluster` 增量聚类；`buildContentFromCluster` 过滤/评分/AI 降级/入库；`recalculateContentScores` |
| `lib/projects.ts` | 许可证识别、README 信号、项目合格性、健康/实用评分、增长计算、最小步骤提取（纯函数） |
| `lib/ranking.ts` | 基础分、时效衰减、主题匹配、反馈聚合、个性化分、日报分区选择（纯函数） |
| `lib/ai.ts` | OpenAI-compatible Client、JSON 提取与校验、无 Key 返回 null |
| `lib/translate.ts` | 无 Key 的 MyMemory 项目描述翻译、分块、术语后处理与数据库缓存 |
| `lib/pipeline/collect.ts` | 按 `fetchIntervalMinutes` 判断到期来源；网络采集 3 路有界并发；入库与 AI 处理顺序执行；实时推送触发、错误隔离与运行审计 |
| `lib/pipeline/digest.ts` | 排序、配额选择、日报元信息（LLM/规则）、事务 upsert 与 DigestItem 重建 |
| `lib/pipeline/push.ts` | 邮件/飞书/站内适配器、项目关键信息块（用途/提效/指标/试用/风险）、HTML 转义、签名链接、DND、防重、实时阈值 |
| `lib/pipeline/demo.ts` | Demo tick：只记录模拟运行，不访问外网 |
| `lib/actions.ts` | 用户行为与反馈的统一业务入口，负责状态、反馈事件、重算分数 |

## 4. 排序公式

### 4.1 基础分

```
base =
  trustScore        × 0.15
+ impactScore       × 0.25
+ freshnessScore    × 0.12
+ topicMatchScore   × 0.20
+ sourceBonus       × 0.08   // 55 + (sourceCount-1)*16，封顶 100
+ completenessScore × 0.10
+ utilityScore      × 0.10
```

`freshnessScore = 100 × exp(-ageHours / 72)`，下限 0。反馈影响单独计算后叠加，不写回原始基础分。

### 4.2 个性化

- 反馈值：`VIEW 0.15`、`OPEN 0.35`、`READ 0.5`、`FINISH 1.2`、`SAVE 1.0`、`READ_LATER 0.3`、`NOT_INTERESTED -1.6`、`QUICK_SKIP -0.8`。
- 权重按 30 天指数衰减；同标签正/负反馈聚合为 `tagAffinity`。
- 类型偏置 = `(当前比例 - 0.33) × 22 + 类型反馈均值 × 6`。
- 最终调整封顶 `[-22, +18]`，最终分封顶 `[0, 100]`。

### 4.3 日报选条

- 根据阅读预算缩放各区配额（默认 15 分钟 → 每区上限约 3 条；最少 2 条）。
- `MUST_READ` 先取综合分最高的不重复条目；随后 `EVENT`、`PROJECT`、`TIP` 分区从剩余内容中各取上限条数，因此不会在同一份日报里重复。
- 类型不足时不硬凑，保留空区或较少条目；没有已发布内容则不发日报。

## 5. API 目录

| 路由 | 方法 | 说明 |
|---|---|---|
| `/api/actions/content` | POST | 单条 `OPEN/READ/UNREAD/FINISH/SAVE/UNSAVE/READ_LATER/REMOVE_LATER/NOT_INTERESTED/RESTORE` |
| `/api/actions/bulk` | POST | 批量内容动作（收藏夹多选） |
| `/api/actions/feedback` | POST | 画像反馈 `MORE_BASIC/MORE_DEEP/MORE_PRACTICAL/LESS_NEWS/BALANCED` |
| `/api/preferences` | GET/PATCH | 读取/校验/保存偏好 |
| `/api/integrations` | GET/PUT/DELETE | 读取脱敏状态；保存加密配置；清除 |
| `/api/integrations/test` | POST | 真实测试 LLM/GitHub/Resend/飞书连接（只返回状态） |
| `/api/admin/content` | PATCH | 置顶/隐藏/恢复/发布/通过/修正摘要 |
| `/api/admin/sources` | PATCH | 启停、endpoint、trustWeight、备注 |
| `/api/admin/clusters` | PATCH | 确认/忽略/恢复聚类 |
| `/api/admin/settings` | PATCH | Demo Mode 与实时阈值（70–100） |
| `/api/admin/run` | POST | 触发 collect 或强制 digest |
| `/api/cron/collect` | GET/POST | Cron 采集，`CRON_SECRET` 保护 |
| `/api/cron/digest` | GET/POST | 到点生成并投递日报 |
| `/api/push/action` | GET | 邮件/飞书签名动作；303 回跳或友好错误页 |
| `/api/health` | GET | 健康检查与 Demo Mode 状态 |

所有 API 使用 `runtime = "nodejs"` 与 `dynamic = "force-dynamic"`；错误响应统一 `{ ok: false, error }`，不回传堆栈或密钥。

## 6. 前端结构

- `AppShell`：桌面固定侧栏、移动抽屉、全局搜索、通知浮层、主题切换、阅读预算。
- 今日简报：服务端查询日报与内容，客户端组件负责乐观更新（收藏、稍后读、已读、不感兴趣、复制提示词）。
- 全部动态：服务端按筛选查询；FilterBar 同步 URL，刷新可保留筛选。
- 内容详情：按 `EVENT/PROJECT/TIP` 分支渲染；技巧代码块可复制，项目步骤可复制，来源证据回链原文。
- 收藏夹：客户端多选与批量 API，完成后 `router.refresh()`。
- 设置/反馈/后台：页内模块化 CSS，与工作台共享设计变量；深色主题通过根节点 `data-theme`。
- 动效：CSS reveal/hover/toast，`prefers-reduced-motion` 下关闭非必要动画。

## 7. 扩展点

- 向量去重：实现 `embedding(text): number[]` 后，在 `upsertRawItemAndCluster` 内先 ANN 召回再调用 `areLikelySame`。
- 新来源：在 `Source.type` 增加类型与 `lib/collectors` 适配器即可。
- 新渠道：在 `PushRecord.channel` 与 `lib/pipeline/push.ts` 增加适配器，复用 `dedupeKey`、模板与签名动作。
- 新项目筛选：修改 `ProjectCriteria`/`qualifyProject`，并把后台配置存入 `AppSetting.projectCriteria`。
- 多用户：`User` 与偏好/状态/反馈/日报/推送已按 `userId` 隔离；接入 Auth 后把 `getCurrentUser()` 替换为会话用户即可。
