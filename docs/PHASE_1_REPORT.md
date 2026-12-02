# Phase 1 验收报告 · 2026-12-02

**PARTIAL**。本地数据库、匿名访问和工程检查通过。缺少本项目真实 Clerk 开发实例的公钥、服务端私钥及可用测试会话，核心认证正向流程尚未验收。Phase 2 保持未开始状态。

| 验收项 | 状态 | 实际检查 |
| --- | --- | --- |
| 安装与质量 | PASS | `pnpm install --frozen-lockfile`、`pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build` 成功。Clerk 启用和关闭时都通过类型检查与构建 |
| Nuxt 与 Workers | PASS | `pnpm dev` 和 `pnpm preview` 都启动成功。对启用 SDK 的离线样例配置和未配置模式各测一次，共四组 HTTP 检查 |
| 匿名访问 | PASS | 首页、登录页、注册页均 200。匿名 `/dashboard?view=list` 跳转到同源登录页并保留目标。`/api/account` 返回 401 和 `UNAUTHENTICATED`，私有响应带 `no-store`；健康检查返回约定 JSON |
| 真实 Clerk 登录、注册和已登录 Dashboard | NOT TESTED | 离线配置只验证 SDK 的加载与匿名请求。未使用真实账号、会话或身份替身完成登录 |
| 已登录私有 API | NOT TESTED | 待确认真实会话通过服务端认证并初始化业务用户 |
| User Button 退出、切换账号、退出后复访 | NOT TESTED | 已接入组件和状态清理逻辑，缺少真实浏览器会话 |
| 本地 D1 和迁移 | PASS | 初次执行本地迁移成功；重新执行及状态检查均显示无待执行项。Wrangler 生成 `DB: D1Database` 类型 |
| Drizzle 和用户映射 | PASS | 隔离 D1 中并发执行幂等初始化，只产生一行；普通账户额度为 1，受控更新到 20 后再次初始化仍保留，新账户额度为 1 |
| App schema | PASS | 在隔离 D1 验证内部 ID 与公开 ID 分离、公开 ID 唯一、Owner 外键、改名后公开 ID 不变 |
| 安全返回地址 | PASS | Node 测试覆盖站内目标保留和非法目标回退。公开标识与权限均不由账户 API 输入决定 |
| 生产环境与远程迁移 | NOT TESTED | 仅在本地 D1 和独立测试实例上运行，未触及远程资源 |

## 文件与设计决定

复用 Nuxt、Clerk 官方 SDK、Workers 配置、首页、布局、样式和公开健康检查。新增服务端请求级配置、`requireAuth`、账户初始化 API、登录注册页面、账户组件、Dashboard 守卫、返回目标校验、Drizzle schema 与配置、版本化迁移和测试。更新包清单及锁文件、Nuxt 和 Wrangler 配置、环境模板、Dashboard、默认布局、README、AGENTS 和开发文档。`.gitignore` 已包含本地密钥、Wrangler 状态和生成的类型，沿用原规则。

选择通过受控数据库操作授予指定账户 20 个 App 的额度。运行时代码不保存主账号邮箱或硬编码账户 ID。未引入 App 管理接口、Mock Login 或生产自动迁移。迁移文件为 `drizzle/migrations/0000_account_foundation.sql`，对应 `server/db/schema.ts` 和已版本化的 Drizzle 元数据。

## 解除阻塞

在项目根目录 `.env` 中配置同一开发实例的 `NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 和 `NUXT_CLERK_SECRET_KEY`，本地 Worker 预览通过 `.dev.vars` 提供私钥。按开发文档使用真实测试账户验证注册或登录、Dashboard、`GET /api/account`、退出及账户切换。全部通过后更新本报告，再进入 Phase 2。远程 D1 或生产部署不是本地验收的前置条件。

依赖链仍输出 CSS sourcemap 弃用提示及 Nitro 重写 Worker `main` 的提示，两个本地运行模式的实际 HTTP 检查均已通过。
