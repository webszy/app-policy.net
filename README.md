# app-policy.net

为独立开发者托管 App 法律文档。登录后在 `/dashboard` 打开 App，从 Documents 创建、编辑和管理私有 Markdown 草稿。支持自动保存、本地 Markdown 导入导出和三种主题预览。阶段验收见 [Phase 3 报告](docs/PHASE_3_REPORT.md)。

## 本地开发

使用 Node.js 24 和 pnpm 11.25.0。从项目根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
pnpm dev
```

打开 `http://localhost:3000`。`/sign-in` 和 `/sign-up` 使用 Clerk 官方组件。匿名访问 `/dashboard` 会进入登录页。`GET /api/health` 返回 `{"status":"ok","service":"app-policy"}`。

## 配置 Clerk

将 `.env.example` 复制为 `.env`，填写本项目 Clerk 开发实例的 `NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 和配套的 `NUXT_CLERK_SECRET_KEY`，重启开发服务。无公钥时仍可开发公开页面及运行本地数据库测试。开启 Clerk 的构建需要在构建时提供公钥，Worker 的 Secret Key 在运行时提供。

## 验证

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm test:ui
pnpm build
pnpm preview
node tests/public-routes.mjs http://127.0.0.1:8787
```

浏览器测试需要本地 Chrome，也可用 `CHROME_PATH` 指定可执行文件。最后一条命令在另一个终端执行。预览启用了 Clerk 的构建时，将服务端 Secret Key 配置在 `.dev.vars`。

[App 管理 API](docs/APP_MANAGEMENT.md) · [开发与迁移](docs/DEVELOPMENT.md) · [代码审计](docs/CODEBASE_AUDIT.md) · [开发约定](AGENTS.md)

[文档管理 API](docs/DOCUMENT_MANAGEMENT.md) · [编辑器契约](docs/EDITOR_ARCHITECTURE.md) · [Markdown 安全边界](docs/MARKDOWN_SECURITY.md)
