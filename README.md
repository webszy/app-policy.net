# app-policy.net

为独立开发者托管 App 法律文档。登录后在 `/dashboard` 打开 App，从 Documents 创建、编辑和管理私有 Markdown 草稿。支持自动保存、本地 Markdown 导入导出和三种主题预览。阶段验收见 [Phase 3 报告](docs/PHASE_3_REPORT.md)。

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
```

浏览器测试需要本地 Chrome，也可用 `CHROME_PATH` 指定可执行文件。最后一条命令在另一个终端执行。预览启用了 Clerk 的构建时，将服务端 Secret Key 配置在 `apps/web/.dev.vars`。

[App 管理 API](docs/APP_MANAGEMENT.md) · [开发与迁移](docs/DEVELOPMENT.md) · [代码审计](docs/CODEBASE_AUDIT.md) · [开发约定](AGENTS.md)

[文档管理 API](docs/DOCUMENT_MANAGEMENT.md) · [编辑器契约](docs/EDITOR_ARCHITECTURE.md) · [Markdown 安全边界](docs/MARKDOWN_SECURITY.md)

## App 法律协议采集器

`apps/privacy-policy-dataset/` 是独立 Node.js 工作区。它管理美中 iPhone 榜单队列、地区元数据、经许可的开发者协议、版本及 JSONL 关联。运行 `pnpm collector:charts` 查看队列，`pnpm collector:validate --samples` 检查 Phase 1.1 本地样本。旧隐私语料使用 `pnpm privacy:validate`。

[采集器说明](apps/privacy-policy-dataset/README.md) · [Apple 数据源核验](docs/source-verification.md) · [Phase 1.1 验收](apps/privacy-policy-dataset/samples/phase-1.1/VERIFICATION.md)
