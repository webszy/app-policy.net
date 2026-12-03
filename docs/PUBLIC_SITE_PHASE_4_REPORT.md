# Phase 4 · App 协议档案

2026-12-03 在本地 Nuxt 开发服务和构建后的 Cloudflare Worker 验收。目标路由为 `/explore/[appSlug]`，数据来自现有八个虚构 App。

## 旧页与改动

旧页有图标、开发者、协议入口、信息栏和来源锚点。文档卡以类型作键，每条摘要直接生成阅读链接；标题由 App 摘要中的类型列表生成。分类筛选、数据集信息、相关 App 和读取失败后的重试均缺失。

新版复用公共布局的 Header、Footer、`SiteBreadcrumb`、`ExploreAppIcon` 和 Phase 2 的字体、颜色、边框与容器。面包屑中的分类进入 Phase 3 已实现的筛选地址，例如 `/explore?category=Travel`。App 名称是唯一 H1，示例身份紧邻名称。宽屏以约 70/30 的两栏突出协议列表，右栏依次列出应用身份、官方来源和数据集信息。平板和手机按相同顺序改为单列，随后展示同分类应用及独立目录说明。元数据和介绍均按可展示的来源取舍。现有样本缺少可公开展示的应用介绍。

## 数据与来源

- `getExploreProfile(slug)` 组合 `getExploreApp(slug)` 和 `listExploreApps()` 返回的摘要。相关项沿用数据集顺序，按同分类选取并排除当前 slug，最多四项。Fold Atlas 推荐同属 Travel 的 Tide Thimble。无同分类记录时隐藏该区域。
- App 摘要沿用名称、开发者、图标、分类、平台及 storefront 集合。详情将 `identifier` 显示为 Bundle ID，独立的 `appStoreId` 对应 Apple 商店标识。开发者网站和商店页来自 App 记录。商店地区仅标识记录来源。
- 每份文档摘要包含独立 `id`、类型、标题、正文可展示标记及可选的来源 URL、语言、商店地区、采集状态与三个日期字段。详情页与相关 App 查询只读取摘要。`getExploreDocument(slug, type)` 继续按现有路由加载单份 Markdown。适配器中的 `contentAvailable` 表示允许公开阅读的正文已经可用。后续接入真实数据时需根据展示权限及可读性赋值。
- 唯一可寻址的可读文档显示 **Read document**。只有可用来源时显示 **Source only** 和 **View original**。明确记录尚未采集时显示 **Not collected**；其余无入口的摘要显示 **Unavailable**。没有任何正文或原文入口时，App 保持可访问并显示 **No documents available yet.**。
- 原文与 App 级来源分别保留，文档来源带对应地区和语言。公共 URL 校验接受无账户信息的 HTTP(S) 地址。外链标注 `↗`，在新窗口打开并带 `noopener noreferrer`。采集、核查和生效日期按文档分别展示，缺失时省略。现有示例的核查日期属于测试数据。

## SSR 与 SEO

标题按实际可读的文档组合生成。两类均可读时使用 `Fold Atlas Privacy Policy & Terms of Service | app-policy`，单类只列该协议，无可读正文时使用 `[App] — App Legal Information | app-policy`。页面独立 Canonical、描述、OG 和 Twitter 元数据由公共 SEO 组合函数生成，重试成功时标题随数据更新。示例保留 `noindex, follow`。未知 App 返回 HTTP 404 和返回目录入口；数据读取失败返回 HTTP 500 并提供 Retry。

## 视觉验收

| Chrome 视口 | 主内容布局 | App 图标 |
| --- | --- | --- |
| 1440 × 900 | 约 816 / 350 px 双栏 | 88 px |
| 1280 × 800 | 约 793 / 340 px 双栏 | 88 px |
| 1024 × 768 | 约 621 / 266 px 双栏 | 88 px |
| 768 × 1024 | 704 px 单栏 | 88 px |
| 390 × 844 | 350 px 单栏 | 68 px |

五个视口在浅色和深色下均无横向溢出。1440px 首页和 Explore 目录的全页截图分别与 Phase 2 首页、Phase 3 桌面列表的基准 PNG 完全一致。

[桌面全页](public-site-phase-4/1440-light.png) · [手机全页](public-site-phase-4/390-light.png) · [深色桌面全页](public-site-phase-4/1440-dark.png)

## 功能与工程验证

| 检查 | 结果 |
| --- | --- |
| 开发服务与生产构建的本地预览 | 两个环境的 `public-routes.mjs` 与 `explore-browser.mjs` 均通过，覆盖目录进入详情、刷新、两类正文、正文返回来源锚点、八个示例的可访问性、缺失资源 404、SSR 单一 H1、Canonical、OG、Twitter 和 sitemap |
| 详情页导航 | 点击 Travel 面包屑后目录保留分类筛选；点击相关 App 进入 Tide Thimble。直接点击详情页的使用协议链接可进入正文 |
| 稀疏数据与失败 | `node apps/web/tests/explore-profile-states.mjs` 在独立临时副本中通过。验证空文档档案 HTTP 200、读取错误 HTTP 500、慢请求骨架、重试恢复、标题更新、缺图回退、长名称、多个同类文档与地区来源、受限链接和缺失信息 |
| 浏览器诊断 | 正常预览路径未发现控制台错误、未捕获异常、Hydration Mismatch 或 HTTP 错误资源响应 |
| 工程检查 | `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build` 均通过。Web 9 项通过；采集器测试夹具 149 项通过、3 项跳过。构建报告 Vite 配置弃用、分块体积、Zod 注释和 Wrangler 入口覆盖提示 |

## 本阶段文件

应用文件相对于 `apps/web/`。

| 文件 | 变更 |
| --- | --- |
| `app/pages/explore/[appSlug]/index.vue` | 组合详情页、SSR 状态、骨架与重试、动态 SEO |
| `app/components/profile/Overview.vue`、`Sidebar.vue`（新增） | App Header、面包屑、文档列表、相关 App、来源和数据集信息 |
| `app/components/explore/DocumentCard.vue` | 两类文档共享的元数据、可用状态与操作 |
| `app/assets/css/profile.css`（新增） | 档案布局、响应式与主题适配 |
| `app/services/explore-profile.ts`（新增）、`app/services/explore.ts`、`app/types/explore.ts` | 摘要组合与安全来源、示例映射、文档身份与正文可用性契约 |
| `app/composables/usePublicSeo.ts` | 支持响应式标题和描述 |
| `tests/public-routes.mjs`、`tests/explore-browser.mjs`、`tests/explore-profile-states.mjs`（新增） | 路由断言、协议导航及隔离状态验证 |
| 仓库根 `README.md`、`docs/DEVELOPMENT.md`、本报告、`docs/public-site-phase-4/` | 开发入口、验收记录及三份截图 |

## Phase 5 可复用边界

正文页可复用文档身份、公开可读标记、来源校验、地区语言、独立日期字段、图标和公共 SEO。现有正文地址只包含 App slug 与协议类型。正式数据若提供同类型的多份地区或语言版本，仍需确定默认版本或可寻址方式；当前档案保留每份摘要和原文链接，在有歧义时隐藏目录内阅读入口。官方外链验证使用隔离测试数据，真实第三方站点的可访问性和公开留存许可留待数据接入时核实。
