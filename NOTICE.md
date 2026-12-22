# NOTICE / 开源许可与引用声明

AI 每日雷达（AI Pulse）的原创代码由本项目提供。以下列出与本项目直接相关的复用、依赖和调研参考；不把“调研参考”误写成代码复用。

## 1. 直接复用代码或库

### rss-parser

- 项目：https://github.com/rbren/rss-parser
- 版本：`3.13.0`（见 `package-lock.json`）
- 用途：解析真实 RSS/Atom feed。
- 许可证：MIT
- 声明：

```text
MIT License

Copyright (c) 2016 Bobby Brennan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### 框架与基础依赖

以下依赖通过 npm 直接使用，均按其各自 LICENSE 分发；完整版本与依赖树见 `package-lock.json`。主要项目：

- Next.js（MIT）、React（MIT）、React DOM（MIT）
- Prisma / `@prisma/client`（Apache-2.0）
- `lucide-react`（ISC）
- Zod（MIT）
- `clsx`（MIT）
- Tailwind CSS / `@tailwindcss/postcss`（MIT）
- Vitest（MIT）、Playwright（Apache-2.0）、`tsx`（MIT）、TypeScript（Apache-2.0）

部署/分发时请保留 `node_modules` 中相应许可证，或在发布物中附第三方声明。

## 2. 仅参考设计、未复制代码的 GitHub 项目

详细元数据、Star 快照、许可证与取舍见 [docs/RESEARCH.md](docs/RESEARCH.md)。本项目**没有**把以下项目的源码复制进仓库：

- **Folo**（AGPL-3.0 + 特别例外）：参考“统一时间线 + 日报 + 摘要辅助”的信息架构。
- **RSSHub**（AGPL-3.0）：参考“来源适配器配置化”的采集模型；未复用路由源码或公共实例。
- **Readspace**（AGPL-3.0）：参考“五分钟日报、只用关注源、回链原文、BYOK 可关闭 AI”的产品原则。
- **Auto-News**（MIT）：参考“洞察 → 行动/TODO”与周期回顾链路。
- **Huginn**（MIT）：参考“触发器 → 动作 → 定时摘要”和运行审计思路。
- **Star History**（MIT）：参考“增长曲线比静态总量更有信息量”，自建快照模型。
- **OpenSSF Scorecard**（Apache-2.0）：参考可解释健康度维度，未执行完整扫描器。
- **Licensee**（MIT）：参考“许可证不确定时不要猜”的检测策略。
- **Dedupe**（MIT）：参考 blocking + pairwise matching 结构，自写轻量相似度实现。
- **txtai**（Apache-2.0）、**Model2Vec**（MIT）：参考 pipeline 分层与未来向量召回扩展，不引入 Python 运行时。
- **Listmonk**（AGPL-3.0）：参考退订、暂停、投递记录与防重语义。
- **Novu**（混合/企业许可，GitHub API 标为 NOASSERTION）：参考多渠道通知与摘要工作流领域模型；未复用代码。
- **React Email**（MIT）：参考模板组件化方向；当前使用轻量转义 HTML。
- **shadcn/ui**、**Refine**、**Tremor**：参考可访问组件与后台信息架构，未复制代码。
- **ai-news-aggregator**、**github-trending-repos**：因许可证不清晰/缺失，仅做功能对比，未复用任何代码。

## 3. 外部内容与数据

- 运行时采集内容归原作者/发布机构所有；本项目只保存标题、短摘要、发布日期、元数据和原文链接。
- `docs/RESEARCH.md` 中的 GitHub 元数据为 2026-12-22 的公开 API 快照，之后可能变化。
- Demo 数据中的虚构事件/公司/数字不映射任何真实主体；项目示例快照的元数据来源已在 UI 与 README 中披露。

- 项目英文描述的机器翻译回退使用 MyMemory 公共 API（https://mymemory.translated.net/）；仅发送公开的 GitHub 项目描述，不发送用户密钥或私有内容，翻译结果会缓存到本地数据库并标注为机器翻译。
