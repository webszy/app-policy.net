# Phase 1 前代码审计 · 2026-12-02

本表记录本轮修改前的工作区。核对了根配置、依赖清单与锁文件、文档和全部应用路由。当前进程未设置 Clerk 两个密钥变量，项目也没有 `.env` 或 `.dev.vars`。

| 项目 | 状态 | 依据 |
| --- | --- | --- |
| Nuxt | PASS | Nuxt 4.7.1、Vue 3.5.46、严格 TS；前一轮已启动并验证公开页面 |
| Cloudflare | PASS | Nitro cloudflare-module、本地 workerd、ASSETS 与构建配置已验证 |
| Clerk | PARTIAL | Nuxt SDK 2.6.23、Vue SDK 2.5.29 已注册组件，显式跳过服务端中间件 |
| D1 | MISSING | 根配置只有预留注释 |
| Drizzle | MISSING | 无 ORM、schema、迁移、数据库入口 |
| User | MISSING | 无业务用户映射 |
| Auth Middleware | MISSING | 无 Dashboard 守卫和服务端会话验证 |
| API | PARTIAL | 只有公开健康检查，无统一认证工具或私有路由 |
| Dashboard | PARTIAL | 公开占位页和基础布局，无业务数据 |
| Security | PARTIAL | 已忽略密钥文件；尚无私有响应缓存策略或账户切换处理 |
| Tests | MISSING | 有类型、Lint、构建脚本，无 test 脚本或测试文件 |

保留现有布局、健康检查、Nuxt Workers 目标、Tailwind 4 和 SDK。修改 `nuxt.config.ts`、`wrangler.jsonc`、依赖及脚本、环境模板、Dashboard、根文档和开发文档。先增加认证页面、守卫及私有 API，再增加服务端数据库入口、用户和 App schema、迁移及隔离测试。随后验证本地开发、Worker、数据库和真实 Clerk 会话。仅在核心能力全部通过后实施 App 管理。
