# app-policy.net

`/explore` 提供可按平台、地区和文档类型筛选的 App 协议案例库。当前使用八个虚构 App 和原创 Markdown 示例。`/host` 介绍开发者工作台。登录后在 `/dashboard` 打开 App，从 Documents 创建、编辑和管理私有草稿，支持自动保存、本地 Markdown 导入导出和三种主题预览。协议发布与公开阅读地址处于规划阶段。

[新版公共网站 Phase 1 验收](docs/PUBLIC_SITE_PHASE_1_REPORT.md) · [私有草稿工作台验收](docs/PHASE_3_REPORT.md)

## 本地开发

仓库使用 pnpm workspace，Nuxt 应用在 `apps/web/`。使用 Node.js 24.16 或更高的 24.x 版本和 pnpm 11.25.0，在仓库根目录执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm dev
```

打开 `http://localhost:3000`。`/sign-in` 和 `/sign-up` 使用 Clerk 官方组件。匿名访问 `/dashboard` 会进入登录页。`GET /api/health` 返回 `{"status":"ok","service":"app-policy"}`。

## 配置 Clerk

将 `apps/web/.env.example` 复制为 `apps/web/.env`，填写本项目 Clerk 开发实例的 `NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 和配套的 `NUXT_CLERK_SECRET_KEY`，重启开发服务。无公钥时仍可开发公开页面及运行本地数据库测试。开启 Clerk 的构建需要在构建时提供公钥，Worker 的 Secret Key 在运行时提供。

## 验证

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm test:ui
pnpm build
pnpm preview
node apps/web/tests/public-routes.mjs http://127.0.0.1:8787
node apps/web/tests/explore-browser.mjs http://127.0.0.1:8787
```

浏览器测试需要本地 Chrome，也可用 `CHROME_PATH` 指定可执行文件。最后两条命令在另一个终端执行。将端口换成开发服务端口可复核 `pnpm dev`。预览启用了 Clerk 的构建时，将服务端 Secret Key 配置在 `apps/web/.dev.vars`。

[App 管理 API](docs/APP_MANAGEMENT.md) · [开发与迁移](docs/DEVELOPMENT.md) · [代码审计](docs/CODEBASE_AUDIT.md) · [开发约定](AGENTS.md)

[文档管理 API](docs/DOCUMENT_MANAGEMENT.md) · [编辑器契约](docs/EDITOR_ARCHITECTURE.md) · [Markdown 安全边界](docs/MARKDOWN_SECURITY.md)

## App 法律协议采集器

`apps/privacy-policy-dataset/` 是独立 Node.js 工作区。它管理以 iPhone 为目标的美中 App 发现队列、地区元数据、经许可的开发者协议、版本及 JSONL 关联。运行 `pnpm collector:charts` 查看队列，`pnpm collector:validate --samples` 检查 Phase 1.1 本地样本。旧隐私语料使用 `pnpm privacy:validate`。

[采集器说明](apps/privacy-policy-dataset/README.md) · [Apple 数据源核验](docs/source-verification.md) · [Phase 1.1 验收](apps/privacy-policy-dataset/samples/phase-1.1/VERIFICATION.md)

`pnpm collector:agent` 提供按 App 和地区运行的 JSON 工具。Codex 从许可页面选择原文块、核验正文边界，脚本按计划生成 Markdown 并提交来源与版本。Phase 1.2 独立样本包含 6 个 App 和 6 份去重正文。[Agent 工作流](apps/privacy-policy-dataset/AGENT_WORKFLOW.md) · [Phase 1.2 真实样本和对照结果](apps/privacy-policy-dataset/samples/phase-1.2/VERIFICATION.md)

`pnpm collector:budget` 查看当前 Codex 账户各相关窗口的剩余百分比和重置时间。`pnpm collector:agent --resume --until-remaining 30` 按原排名逐地区处理 US、CN 已取得的快照，每榜最多 100 个位置。官方 RSS 总榜的来源设备口径为 `unspecified`。默认安全缓冲为 5 个百分点，派发停止线为 35%。每次退出都保存运行报告和恢复位置。[正式采集与报告口径](apps/privacy-policy-dataset/AGENT_WORKFLOW.md#额度守卫与正式队列)

采集器在每个地区结算后保存检查点。累计 10 个地区或 10 份新增去重正文即核对实际索引和额度。剩余 ≤30% 或额度未知时，隔离提交并推送本轮可分享的成果。[美中各榜采集进度](apps/privacy-policy-dataset/PROGRESS.md)

[公共首页 Phase 2 视觉基准与截图](docs/PUBLIC_SITE_PHASE_2_REPORT.md) · [Explore 目录 Phase 3 验收](docs/PUBLIC_SITE_PHASE_3_REPORT.md) · [App 档案 Phase 4 验收](docs/PUBLIC_SITE_PHASE_4_REPORT.md) · [协议阅读页 Phase 5 验收](docs/PUBLIC_SITE_PHASE_5_REPORT.md) · [公共页面与 SEO Phase 7 验收](docs/PUBLIC_SITE_PHASE_7_REPORT.md)

官网域名为 `app-policy.net`。公共页面通过独立的 Wrangler 配置发布，操作步骤见[发布公共官网](docs/DEVELOPMENT.md#发布公共官网)。
