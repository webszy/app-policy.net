# 开发说明

## 技术与目录

Nuxt 4、严格 TypeScript、Tailwind CSS 4、Clerk Nuxt SDK 2、Nitro `cloudflare-module`、Cloudflare D1、Drizzle ORM。Node.js 24.16 或更高的 24.x 版本，pnpm 11.25.0。Nuxt 与 Wrangler 兼容日期均为 `2026-11-27`。`pnpm dev` 提供热更新和本地绑定模拟，`pnpm build` 后的 `pnpm preview` 使用 workerd。

仓库根目录维护 `pnpm-workspace.yaml` 和唯一的 `pnpm-lock.yaml`。Nuxt 应用包 `@app-policy/web` 位于 `apps/web/`，拥有自己的依赖、配置和测试。从仓库根目录运行 `pnpm install --frozen-lockfile`。`pnpm build`、`pnpm typecheck`、`pnpm lint` 和 `pnpm test` 运行各工作区包的对应脚本。开发、预览、D1 和浏览器测试命令从根目录转发到 Web 包。为该应用添加依赖可使用 `pnpm --filter @app-policy/web add <包名>`。

从原单包布局升级的已有检出，应先停止本地服务。将原根目录中已有的 `.env`、`.dev.vars` 及其环境变体移到 `apps/web/`。如需沿用本地数据库，在首次启动服务或运行迁移前，将原 `.wrangler/state/` 移到 `apps/web/.wrangler/state/`。

App 法律采集器在 `apps/privacy-policy-dataset/`，依赖由根目录共享锁文件管理。`pnpm collector:sample` 处理独立样本，`pnpm collector:validate --samples` 校验本地文件，`pnpm collector:stats --samples` 写出统计。来源适配器和队列共用 `src/sources/policy.ts`。`pnpm collector:charts` 只读预览，`pnpm collector:probe` 小样本检查接口能力。RSS 总榜、Lookup 地区元数据和无排名 Search 各有独立决策。真实数据和测试夹具位于不同目录。旧版数据使用 `privacy:*` 命令。[采集器开发和恢复说明](../apps/privacy-policy-dataset/README.md) · [来源核验](source-verification.md)

Phase 1.2 的 `collector:agent --samples` 使用 `samples/phase-1.2/`，支持一行一条 JSON 请求或 `--input FILE`。`src/agent/` 实现来源快照、选区和验证，`data/state/agent-tasks/` 保存逐地区的计划、证据、检查结果和文件路径。原文复核会按已保存计划重放。单榜 Agent 模式使用 `collector:run --next --agent` 准备任务，再由 `collector:agent --chart` 读取排名顺序。运行 `COLLECTOR_TEST_BROWSER=1 pnpm test` 验证需要本机 Chrome 的受限渲染。[工具与恢复示例](../apps/privacy-policy-dataset/AGENT_WORKFLOW.md) · [样本验收](../apps/privacy-policy-dataset/samples/phase-1.2/VERIFICATION.md)

正式连续采集使用 PATH 中已登录账户的 `codex app-server --listen stdio://`。根命令 `pnpm collector:budget` 验证真实额度读数，`pnpm collector:agent --resume --until-remaining 30` 启动或恢复。`src/agent/budget.ts` 校验窗口与增量通知；`budget-run.ts` 按原榜单逐地区派发并提交在途结果。`data/state/budget-run.json` 记录运行检查点，`reports/budget/{run_id}.json` 保存每次运行的起止额度和增量。测试用临时目录模拟额度变化、跨地区重复、连接故障和进程互斥。[调度、运行报告与恢复](../apps/privacy-policy-dataset/AGENT_WORKFLOW.md#额度守卫与正式队列)

`data/state/checkpoint.json` 保存可从现有任务、冻结快照与数据索引重建的进度。`runs.jsonl` 按 UUID 汇总历次结算。检查点随地区结算更新，`PROGRESS.md` 在批次核验和每次运行退出时重新生成。Git 收尾对独立工作树中的文件清单逐一核对，在 `codex/collection-progress` 发布可共享版本。测试使用临时 bare Git 远端验证拒绝推送、重试及原暂存区隔离。[恢复与 Git 发布](../apps/privacy-policy-dataset/AGENT_WORKFLOW.md#持久化进度与额度收尾)

下列表格中的源码路径相对于 `apps/web/`。

| 路径 | 职责 |
| --- | --- |
| `app/components/auth/`、`app/pages/`、`app/middleware/` | Clerk 组件、页面和 Dashboard 导航守卫 |
| `shared/utils/dashboard-target.ts` | 登录完成后允许返回的站内目标 |
| `server/plugins/clerk-config.ts`、`server/utils/auth.ts` | 绑定请求级私钥、标记响应私有、读取已验证的 Clerk 会话 |
| `server/api/account.get.ts`、`server/services/account.ts` | 按会话初始化业务用户，返回本人的额度 |
| `server/db/` | 唯一的表结构定义和请求级 D1 入口 |
| `drizzle/migrations/` | 版本化 SQL 和用于生成后续差异的 Drizzle 元数据 |
| `tests/` | Node 测试、隔离 workerd/D1、对运行中服务的匿名冒烟检查 |

## 公共网站与 Explore 案例库

`app/layouts/public.vue` 与 `app/layouts/document.vue` 共用 `SiteShell`、Header 和 Footer。后者用于 `/explore/:appSlug/privacy-policy` 与 `/explore/:appSlug/terms-of-service`。原 `default.vue` 继续服务 Dashboard。`app/assets/css/public.css` 在公共站点容器设置配色、宽度和排版，两种主题随系统偏好切换。

`app/services/explore.ts` 是公共案例的数据入口。`listExploreApps()` 提供卡片摘要，`listFeaturedApps()` 提供首页精选，`getExploreApp(slug)` 载入概览和文档元数据，`getExploreDocument(slug, type)` 按需读取单份正文。UI 契约在 `app/types/explore.ts`。当前实现从 `app/mocks/explore.ts` 将示例元数据和文档种类映射到该契约。`getExploreProfile(slug)` 组合 App 元数据、可读文档入口、安全外链与同分类应用摘要。详情页单独处理读取错误和缺失记录。`useExploreDocument()` 处理正文缺失。目录页通过 `app/services/explore-directory.ts` 的 `getExploreApps(query)` 读取当前页、总数、分类计数、筛选选项及生效参数。`q`、`category`、`platform`、`region`、`document`、`sort`、`page` 随 URL 恢复。列表及网格偏好存于浏览器本地。

`usePublicSeo()` 统一生成 Canonical、Open Graph 与 Twitter 元数据。案例目录、App、正文以及待发布的基础页面带 `noindex`。`shared/public-site.ts` 维护已审核的静态页面，供 SSR 元数据和 `server/routes/sitemap.xml.get.ts` 共用；当前含首页、Host、About、Support。Dashboard 的 HTTP 响应另带 `X-Robots-Tag`。将来接入经授权的正式数据时，先完成字段与正文级公开审核，再更新索引策略和 Sitemap。

启动 `pnpm dev` 或构建后启动 `pnpm preview`，在另一终端将下列端口换成该服务的本机端口。

```sh
node apps/web/tests/public-routes.mjs http://127.0.0.1:8787
node apps/web/tests/explore-browser.mjs http://127.0.0.1:8787
```

第一条检查 SSR、可用文档、404、SEO 和匿名权限。第二条用 Chrome 检查目录筛选、刷新与历史、布局、主题和页内导航。针对开发服务器还可运行 `node apps/web/tests/explore-directory-states.mjs http://127.0.0.1:3000`，在隔离的浏览器会话中验证慢加载、错误、Retry、空数据及缺失图标。已有工作台与编辑器测试仍使用 `pnpm test:ui` 的独立身份和 D1。

## 本地和远程 D1

`DB` 来自 `event.context.cloudflare.env.DB`。开发服务与 CLI 均使用 `apps/web/.wrangler/state/` 内的本地数据库。应用的 `wrangler.jsonc` 省略远程 `database_id`。测试使用独立的临时 D1 实例。新增字段时先改 `apps/web/server/db/schema.ts`，生成并审阅 SQL 后再执行迁移。

| 操作 | 命令 |
| --- | --- |
| 生成带说明的迁移 | `pnpm db:generate --name change_name` |
| 查看本地待执行迁移 | `pnpm db:status` |
| 应用本地迁移 | `pnpm db:migrate:local` |
| 更新 Worker 类型 | `pnpm cf-typegen`，安装依赖时也会生成 |
| 检查远程待执行迁移 | `pnpm --filter @app-policy/web exec wrangler d1 migrations list DB --remote --config wrangler.jsonc` |
| 手动执行已授权的远程迁移 | `pnpm db:migrate:remote` |

远程使用前，由维护者选择目标账号与真实数据库，将其名称和 `database_id` 写入 `apps/web/wrangler.jsonc` 的 `DB` 项。先审核迁移列表和备份，再按目标环境授权执行。`pnpm run deploy` 会上传 Worker，在缺少真实绑定 ID 时执行部署可能触发 Wrangler 的资源自动配置。修改绑定或公钥后须重新构建，由 Nitro 生成 `apps/web/.output/server/wrangler.json`。迁移命令使用应用配置中的 `drizzle/migrations` 目录。

## Clerk 和会话验收

本机 `pnpm dev` 从 `apps/web/.env` 读取公钥和服务端私钥。为 Worker 构建提供公钥，在本地 `apps/web/.dev.vars` 或线上 Worker Secrets 设置同一实例的 `NUXT_CLERK_SECRET_KEY`。私钥必须留在服务端。未启用 Clerk 时匿名私有 API 返回 401。启用模块但缺失私钥会返回 503。开发或预览时清空浏览器会话以测试匿名分支。

在本项目的真实 Clerk 开发实例中启用所需登录方式。打开 `/dashboard?view=list`，验证跳转、注册或登录、返回目标地址和用户菜单。登录后 `GET /api/account` 应返回 200 和 `appLimit`。重复访问后确认 D1 只保留一条对应用户记录。用 User Button 退出后再次请求 Dashboard 和 API，预期分别跳转及返回 401。切换账号并核对额度和会话隔离。请勿将 Cookie、令牌、Secret Key 或真实用户标识写入报告。

## 数据与额度

`users.id` 是 Clerk User ID。首次访问业务账户接口时，服务端使用冲突忽略插入并读取现有行。`app_limit` 默认为 1，数据库约束允许 1 或 20。指定主账号通过受控数据库操作升额。在确认目标数据库和 Clerk User ID 后，使用参数绑定执行以下更新，并核对恰好一行发生变化。用户须先完成一次业务账户初始化。

```sql
UPDATE users SET app_limit = 20, updated_at = unixepoch() WHERE id = ?;
```

`apps.id` 和 `apps.public_id` 由服务端分别生成，公开标识具有唯一索引。`apps.user_id` 具备外键和查询索引。两个表的时间戳单位均为 Unix 秒。额度只控制可创建 App 的数量，授权仍需检查资源 Owner。

[Clerk Nuxt SDK](https://clerk.com/docs/reference/nuxt/overview) · [Cloudflare D1 迁移](https://developers.cloudflare.com/d1/reference/migrations/) · [Drizzle D1](https://orm.drizzle.team/docs/connect-cloudflare-d1)

## App 管理开发与测试

Dashboard 列表使用 `GET /api/apps`，详情使用 `/api/apps/:id`。服务端复用 Clerk 与请求级 `DB`，通过 `apps/web/server/services/apps.ts` 实施 Owner 过滤、额度和持久化。输入校验由前后端共用的严格 Zod schema 提供。有文档的 App 返回删除冲突。详见 [App 管理](APP_MANAGEMENT.md)。

`pnpm test` 对隔离 D1 运行用户映射、数据库约束、名称、Owner 和并发额度测试。`pnpm test:ui` 复制应用源码到临时目录，用独立的本地 D1 和固定测试身份启动 workerd，执行真实页面和 HTTP 接口，再清理临时目录。测试依赖本机 Chrome；如需指定浏览器，可设置 `CHROME_PATH`。真实 Clerk 登录、登出及跨账号切换仍按上文使用开发实例单独验收。

## Phase 3 开发入口

`0001_document_drafts.sql` 创建 Documents 和 Drafts。更新工作区后运行 `pnpm db:migrate:local` 和 `pnpm db:status`。本阶段沿用现有绑定及 Clerk 配置。打开 `/dashboard/apps/:id/documents/:doc` 进入编辑页。

| 路径 | 职责 |
| --- | --- |
| `server/services/documents.ts`、`server/api/apps/[id]/documents/` | Owner 过滤、元数据、原子建档、按 revision 保存 |
| `app/components/documents/`、`app/composables/useDocumentAutosave.ts` | 列表、工作区、保存状态及主题预览 |
| `app/components/editor/` | 可替换的 Markdown 编辑器及客户端实现 |
| `shared/schemas/document.ts`、`shared/utils/markdown.ts` | 输入校验、大小限制及安全渲染 |
| `tests/documents.test.mjs`、`tests/document-browser.mjs` | 隔离 D1、编辑器契约、Markdown 往返和浏览器并发场景 |

浏览器测试把 `apps/web/tests/editor-contract.vue.fixture` 复制到临时应用内以验证组件契约。身份夹具也只存在于临时副本。使用 `APP_POLICY_UI_DEV=1 pnpm test:ui` 可对相同临时应用运行 Nuxt 开发模式浏览器测试。测试后在 `pnpm dev` 与 `pnpm preview` 上分别运行 `node apps/web/tests/public-routes.mjs http://127.0.0.1:PORT`。真实中文输入法验收需在目标系统实际完成候选选择、组合输入、撤销、保存和刷新。

首页 `app/pages/index.vue` 组合 `app/components/home/` 中的七个区块。`public.css` 的 `.public-design` 提供首页与公共页眉、页脚使用的 DocAgent 色彩、字体和间距。首页区块样式由页面引入 `app/assets/css/home.css`。案例预览与详情页共用 Explore 数据服务和安全 Markdown 渲染器。[视觉基准及响应式验收](PUBLIC_SITE_PHASE_2_REPORT.md)

## 发布公共官网

当前官网使用 Worker `app-policy` 和根域名 `app-policy.net`。公共发布配置 `apps/web/wrangler.public.jsonc` 只绑定 Nuxt 静态资源；首次上线提供公共 SSR 页面，账户访问沿用项目的未配置提示。部署者在仓库根目录运行以下命令。发布前检查目标账户、同名 Worker 和域名归属。

```sh
pnpm build
pnpm --filter @app-policy/web exec wrangler deploy --config wrangler.public.jsonc --dry-run
pnpm --filter @app-policy/web exec wrangler deploy --config wrangler.public.jsonc
```

发布后检查首页、Explore、Host、静态资源、`/api/health` 以及匿名私有 API 的 401 响应。启用工作台需要生产 Clerk 配置、已审阅的 D1 绑定和单独授权的数据库初始化。

## Explore 协议阅读页

`app/services/explore-reader.ts` 的 `getExploreReader(slug, type)` 使用 App 档案共用的文档可用状态和安全来源，仅在目标文档唯一且允许展示时读取正文。两种协议共用 `DocumentLegalPage`。运行 `node apps/web/tests/explore-profile-states.mjs` 可在临时 Nuxt 副本验证档案、阅读权限、中文锚点、长文与移动导航。视觉和工程验收见 [Phase 5 报告](PUBLIC_SITE_PHASE_5_REPORT.md)。

## 公共内容与分类

`app/data/categories.ts` 通过相对符号链接只读复用工作区的 `apps/privacy-policy-dataset/config/categories.json`，并保留已有的 Design 示例分类。构建时需保留工作区目录结构。分类页与 Explore 共用 `ExploreDirectory` 和 `getExploreApps(query, category?)`。分类 URL 先限制结果集，再执行搜索、筛选、排序和分页。原有 Explore 查询地址继续有效。

`app/data/changelog.ts` 保存已核实的 Git 开发记录。正式法律文本与私密支持渠道须经维护者确认。验收结果、索引策略和截图见 [Phase 7 报告](PUBLIC_SITE_PHASE_7_REPORT.md)。
