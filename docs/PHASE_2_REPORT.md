# Phase 2 实施与验收 · 2026-12-02

**PARTIAL**。App 管理业务闭环已在隔离 workerd、真实本地 D1 和 Chrome 上通过。真实 Clerk 开发实例的登录、退出、账户切换与会话访问待验收。本轮依据维护者正式进入 Phase 2 的指令实施；Phase 1 报告保留原始验收记录。

## 修改前检查

| 模块 | 状态 | 审计结果 |
| --- | --- | --- |
| Clerk Authentication | PARTIAL | 已有登录、注册、用户按钮及会话切换处理，工作区缺少真实实例配置 |
| 服务端认证 | PARTIAL | 已有 `requireAuth` 和 Clerk Session Token 检查，匿名拒绝已有实测，真实正向路径待验收 |
| Dashboard 守卫 | PARTIAL | 已保护列表，登录后返回详情尚未支持 |
| D1 绑定、Drizzle、User schema、App schema | PASS | 已有请求级 `DB`、Drizzle 入口、唯一公开 ID、Owner 外键和索引 |
| App Quota | PARTIAL | 已有可信额度字段，尚无 App 计数或原子执行逻辑 |
| App CRUD | MISSING | 只有账户和健康接口 |
| Dashboard UI | PARTIAL | 原有受保护的占位页，缺少管理界面 |

## 实施记录

复用 Clerk、中间件、布局、账户初始化、请求级 DB 和原始迁移。新增 `server/api/apps/` 下五个处理器、`server/utils/app-api.ts`、`server/services/apps.ts`、`shared/schemas/app.ts`、`shared/types/app.ts`。API 与删除策略见 [App 管理](APP_MANAGEMENT.md)。

新增 `app/components/apps/Editor.vue`、`LoadState.vue`、`app/utils/app-display.ts` 和 `app/pages/dashboard/apps/[id].vue`。改造 `app/pages/dashboard/index.vue`，更新 `app/assets/css/main.css`、`shared/utils/dashboard-target.ts`。新增 `tests/app-management.test.mjs`、`tests/dashboard-browser.mjs`，扩展 `tests/public-routes.mjs`。更新包清单及锁文件、README、AGENTS、开发文档和本阶段文档。新增依赖为 Zod 和仅在开发测试中使用的 Playwright Core。

沿用 `0000_account_foundation.sql`。本地迁移命令和状态检查均显示无待执行项；隔离数据库从空库执行该迁移。未创建远程资源或执行远程迁移。

## 验收结果

| 检查 | 状态 | 实际结果 |
| --- | --- | --- |
| 本地 D1、迁移、App CRUD | PASS | 隔离数据库真实读写；浏览器刷新后仍能读取改名后的 App |
| Dashboard 和 App Detail | PASS（测试身份） | 临时应用只替换请求身份，使用真实页面、API、服务与 D1 完成创建、详情、改名、删除 |
| Owner 隔离 | PASS | 在服务层对两个 Owner 双向验证列表、读取、改名和删除，普通账户与 20 额度账户均受约束 |
| 额度与并发 | PASS | 空账户并发发送 9 个普通账户创建和 28 个指定账户创建，分别成功 1 和 20。超额写入被拒绝，删除后可再创建，降额后保留已有记录 |
| Public ID 与名称 | PASS | 改名保留公开 ID；重建分配新 ID；Unicode、空输入、上限与受保护字段均执行校验 |
| 写入来源与错误响应 | PASS | 隔离 HTTP 测试验证跨源写入 403、附加字段 400；匿名五个接口均返回 401 和约定错误体 |
| 浏览器交互 | PASS（测试身份） | 1152px 桌面、375px 移动视口；空列表、加载、错误重试、额度禁用、详情与 Settings、重命名、删除确认、键盘提交、删除后 404 和移除测试会话后的访问拒绝 |
| 本地开发及 Workers 预览 | PASS | 使用空配置和启用 SDK 的离线配置，各在 `pnpm dev`、`pnpm preview` 检查匿名请求、重定向、缓存及五个新端点 |
| TypeScript、Lint、单元与 D1 测试、构建 | PASS | `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build` 成功；另执行 `pnpm test:ui` |
| 真实 Clerk 登录、退出、切换账户及私有访问 | NOT TESTED | 缺少该项目真实开发实例的公钥和私钥；隔离测试不证明 Clerk 真实会话成功 |

## 手动配置与 Phase 3

配置同一 Clerk 开发实例的 `NUXT_PUBLIC_CLERK_PUBLISHABLE_KEY` 和 `NUXT_CLERK_SECRET_KEY`，在本地 Worker 预览时通过 `.dev.vars` 注入私钥。依次验证真实登录、创建 App、切换账户、退出及退出后的访问拒绝。无需生产 D1 即可做此验收。当前构建还有上游 CSS sourcemap、Nitro 入口重写和 Zod 注释提示，构建及运行验证通过。

Phase 3 就绪状态为 PARTIAL。App 层已具备持久化和隔离基础，仍需关闭真实认证验收缺口；本轮到 Phase 2 为止。
