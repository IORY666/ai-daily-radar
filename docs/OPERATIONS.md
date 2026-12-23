# 运行、部署与故障排查

## 1. 环境变量

| 变量 | 必填 | 说明 |
|---|---|---|
| `DATABASE_URL` | 是 | SQLite：`file:./dev.db`；PostgreSQL：`postgresql://...` |
| `APP_ENCRYPTION_KEY` | 保存集成密钥时必填 | 32 字节 base64 或 64 位 hex；用于 AES-256-GCM。生成：`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `APP_BASE_URL` | 生产必填 | 邮件/飞书里的详情、暂停、退订链接的前缀，例如 `https://pulse.example.com` |
| `CRON_SECRET` | 生产必填 | 保护 `/api/cron/*`；支持 `Authorization: Bearer ...` 或 `x-cron-secret`；生产未配置时 Cron 返回 503（fail closed） |
| `OPENAI_COMPATIBLE_BASE_URL` | 否 | 例如 `https://api.example.com/v1`；也可在设置页保存 |
| `OPENAI_COMPATIBLE_API_KEY` | 否 | LLM Key；也可在设置页加密保存 |
| `OPENAI_COMPATIBLE_MODEL` | 否 | 例如 `gpt-4.1-mini` |
| `GITHUB_TOKEN` | 否 | 不配置也可用匿名 Search API，但配额更低；设置页优先 |
| `RESEND_API_KEY` / `RESEND_FROM` | 否 | 真实邮件投递；设置页优先 |
| `FEISHU_WEBHOOK_URL` | 否 | 默认飞书机器人 Webhook；设置页（按用户）优先 |
| `TRANSLATION_ENABLED` | 否 | 默认 `true`；无 LLM 时用 MyMemory 翻译项目描述，设为 `false` 可关闭 |
| `MYMEMORY_EMAIL` | 否 | 可选，用于提高 MyMemory 公共接口每日配额 |

优先级：**设置页加密配置 > 环境变量**。设置页未填写的字段在保存时保留原值；GET 不返回明文，只返回 `configured/source/hint`。

## 2. 本地初始化

```powershell
npm install
Copy-Item .env.example .env       # 供 Prisma CLI 读取 DATABASE_URL
Copy-Item .env.example .env.local # Next.js 运行配置；填写 APP_ENCRYPTION_KEY
npm run db:push
npm run db:seed
npm run dev
```

如果 Prisma CLI 首次在 Windows 出现空 `Schema engine error`，确认 `.env` 中已有 `DATABASE_URL` 并重试一次；也可用：

```powershell
$env:RUST_LOG='info'; npx prisma db push
```

（当前工作区已生成 `.env`、`.env.local` 与 `prisma/dev.db`；它们被 `.gitignore` 排除，不会提交。）

## 3. 数据库切换（PostgreSQL）

1. 创建 PostgreSQL 数据库。
2. 将 `DATABASE_URL` 指向它。
3. 使用生产 Schema：

```powershell
npx prisma generate --schema prisma/postgresql/schema.prisma
npx prisma db push --schema prisma/postgresql/schema.prisma
npm run db:seed
```

生产环境建议改用 `prisma migrate deploy` 管理迁移；本项目提供等价 Schema 而非迁移历史。切换后不要同时运行 SQLite 与 PostgreSQL 的 Prisma Client（重新执行 `prisma generate` 即可）。

## 4. 调度

### Vercel Cron

`vercel.json`：

- `/api/cron/collect`：`0 */2 * * *`
- `/api/cron/digest`：`0 * * * *`（到达 `digestTime` 后检查频次与 DND；若当次错过，后续小时检查会安全补跑；投递仍由 `dedupeKey` 防重）

Vercel 调用 Cron 时携带 `Authorization: Bearer $CRON_SECRET`。本地无 `CRON_SECRET` 时允许调用，生产必须配置；生产缺失时 Cron 返回 503。Cron 采集遵守 `Source.fetchIntervalMinutes`，后台“立即采集”和手工 CLI 会强制执行。

### 独立 Worker

```powershell
npm run pipeline:all
```

可由 systemd timer、GitHub Actions schedule、云函数 Timer 或 Kubernetes CronJob 调用。真实采集与 AI 解读可能运行超过 Serverless 默认限制，长任务建议独立容器；路由已声明 `maxDuration = 300` 供支持的平台使用。

### Windows 本机自动更新

仓库提供 scripts/windows-daily-update.ps1，任务每小时调用一次 Cron 接口；如果生产服务未运行会先启动，采集按来源间隔执行，日报到点后生成并投递。

```powershell
Get-ScheduledTask -TaskName 'AI Daily Radar Auto Update' | Get-ScheduledTaskInfo
Get-Content .\work\daily-update.log -Tail 20
```

## 5. 采集源与配额

- GitHub Search API：匿名约 10 次/分钟，认证 30 次/分钟；每个源默认最多 8 个仓库，并逐个读取 raw README（不再消耗 GitHub API 配额）。
- 新锐 GitHub 源中 `{date90}` 在采集时替换为 90 天前日期。
- arXiv：批量请求间隔不要过短；单次最多 16 条。
- 站点条款：只读取公开 RSS/API，不绕过登录/付费墙，不抓取 `robots.txt` 禁止的路径。
- 可在 `/admin` 逐源启停、改 endpoint/trustWeight；`/admin` 采集源列表显示最近一次状态、条数、耗时和错误。

## 6. 推送渠道配置

### Resend 邮件

1. 在 Resend 验证发件域。
2. `/settings` 填 API Key 与发件人（如 `AI Pulse <digest@yourdomain.com>`）。
3. 点击“测试连接”；Resend 测试使用 `/domains` 验证 Key 可用。
4. 填收件邮箱，渠道勾选“邮件日报”。
5. `npm run pipeline:push -- --latest` 或等 Cron。

### 飞书机器人

1. 群设置 → 机器人 → 自定义机器人，复制 Webhook。
2. 如开启签名校验，同时填 Secret。
3. `/settings` 保存并点击“测试连接”，机器人会收到一条纯文本测试消息。
4. 开启渠道“飞书机器人”。卡片包含标题、摘要、为什么值得看、原文、收藏/已读/不感兴趣、暂停与取消订阅。

### 站内

无需外部配置；`PushRecord` 记录站内通知，顶栏铃铛展示最近站内投递，`/admin` 推送记录可审计。

### 防重与重试

- 每条投递有唯一 `dedupeKey = digest:{digestId}:{channel}` 或 `realtime:{userId}:{contentId}:{channel}`。
- 状态为 `DELIVERED` / `SIMULATED` 的不再重复发送。
- `FAILED` 记录保留错误，下一次相同任务会 upsert/重试同一 key，不会产生重复成功记录。

## 7. 常见故障

| 症状 | 排查 |
|---|---|
| 页面提示“今天还没有简报” | Demo 是否被切到真实模式且没有内容；到 `/admin` 查看源状态并触发采集/生成；真实模式必须至少有 3 条 PUBLISHED 内容 |
| 采集全失败 | 检查网络/站点 RSS 是否变更；GitHub 403/429 表示配额受限，配置 Token；Product Hunt 默认关闭且需 Token |
| LLM 没有生效 | `/settings` 查看 LLM 是否 `configured=true`；Base URL 需包含 `/v1` 或完整 `/chat/completions`；失败时自动降级规则摘要并在后台待确认 |
| 邮件失败 | Resend Key/发件域/收件邮箱；查看 `/admin` 推送记录里的 `error`；Demo 数据在 Demo Mode 只记 `SIMULATED` |
| 飞书无消息 | Webhook 是否正确、是否填签名 Secret；先用“测试连接” |
| Cron 401 | `CRON_SECRET` 与请求头不一致；Vercel 会自动加 Bearer，手工调用用 `-H "x-cron-secret: ..."` |
| 密钥保存报 `APP_ENCRYPTION_KEY 未配置` | 在 `.env.local` 生成并配置 32 字节密钥后重启服务；不要用浏览器 localStorage 存密钥 |
| 想重置演示 | `npm run db:reset`（会清空数据库并重新 seed） |
| 构建/类型检查慢 | `tsconfig.json` 已排除 `work/`；不要把 `node_modules` 或临时目录放进项目源码目录 |

## 8. 验证清单

```powershell
npm run typecheck
npm test
npm run build
npm run test:e2e
```

人工验收：

1. `/` 显示 10 条示例日报与示例标记；收藏按钮可切换并写入数据库。
2. `/feed` 筛选项目 + RAG；点开项目详情可见评分、许可证、最小步骤与风险。
3. `/library` 多选两条稍后读并批量标为已读。
4. `/settings` 保存偏好、集成配置；密钥不回显、不写 localStorage。
5. `/admin` 立即采集/生成日报、审核一条待确认内容、查看推送日志。
6. `/feedback` 点击“更实战”，再重建日报，观察 TIP 配额/顺序变化。
7. 断网情况下 Demo Mode 仍能正常工作；真实模式才发外部请求。

## 9. 安全建议

- 当前为单工作区 Demo，Admin API 没有独立鉴权；公开部署前在反向代理/平台层加 SSO、Basic Auth 或接入 Auth.js/Clerk。
- 所有写接口校验 JSON 类型与范围；请求体上限 64 KiB；错误不回显堆栈；集成测试不返回解密值。
- 集成 URL 仅允许 HTTPS；本机 `localhost` / `127.0.0.1` / `::1` 例外允许 HTTP，避免凭证明文传输。
- 响应附带 `X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy`、`Permissions-Policy` 安全头。
- 生产必须设置 `APP_ENCRYPTION_KEY` 与 `CRON_SECRET`；轮换加密密钥后需重新保存集成配置。
- 不要把真实数据/密钥放进 Playwright 或日志；`.env*` 不入库。
