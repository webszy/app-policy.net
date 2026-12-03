# 新版公共网站 Phase 1 验收报告

2026-12-03。本阶段在现有 Nuxt 应用中交付六类公共页面，使用八个虚构 App 和十二份原创英文示例协议。以下路径除特别注明外均相对 `apps/web/`。

## 开工检查

| 项目 | 工作区事实 |
| --- | --- |
| 仓库与框架 | `main` 跟踪 `webszy/app-policy.net` 的 `origin/main`。pnpm workspace 内有 Nuxt 4 Web 应用与独立 Node.js 采集器。Web 已配置严格 TypeScript、Tailwind CSS 4、Nitro 和 Cloudflare Workers。 |
| 页面、组件与状态 | 开工时有首页、登录、注册、Dashboard、App 详情、文档编辑页和一个默认布局。`components/auth`、`apps`、`documents`、`editor` 及 `useDocumentAutosave` 已承担对应工作。 |
| 认证与数据 | Dashboard 中间件使用 `/api/account` 判断登录并保留 `returnTo`。服务端通过 Clerk 会话检查 Owner，使用请求绑定的 D1 和 Drizzle。两次既有迁移建立用户、App、文档及草稿。 |
| 编辑与发布 | 已实现 App 增删改、Markdown 编辑、按 revision 自动保存、导入导出和预览。数据库为 App 保留独立 `public_id`，当前检出尚缺 Published Version、显式发布 API 和公开阅读路由。 |
| 采集器 | 已阅读两级 `AGENTS.md`、`src/validators/legal.ts` 及数据目录。正式状态、旧版语料与 `samples/phase-1.1`、`samples/phase-1.2` 分开保存。Web 只读取本阶段创作的示例。 |
| 工作区与视觉 | 开工前唯一未提交的文件是采集器 `PROGRESS.md`。首尾文件哈希一致。仓库内未发现 DocAgent 模板源码，公共 UI 使用原有品牌标记、配色令牌及本地 CSS 实现。[Modulify 模板目录](https://modulify.ai/templates) |

## 路由与交付内容

| 路由 | 内容 |
| --- | --- |
| `/` | 双入口 Hero、可跳入示例协议的预览、App 搜索、四项产品能力、精选 App、使用步骤和托管入口。 |
| `/explore` | URL 关键词、四个可组合筛选、App 卡片、空结果、重置和本地分页。 |
| `/explore/[appSlug]` | 面包屑、App 身份、实际可读的协议、可选信息与来源。 |
| `/explore/[appSlug]/privacy-policy` | 共用阅读组件的隐私政策入口。 |
| `/explore/[appSlug]/terms-of-service` | 共用阅读组件的服务条款入口。 |
| `/host` | 工作台预览、可用与规划中的功能、使用步骤、FAQ 及进工作台的 CTA。 |
| `/about`、`/support` | 产品范围说明和基于现有界面的自助使用说明。 |
| `/privacy`、`/terms`、`/changelog` | 待发布状态页，可直接访问，排除在正式导航与 Sitemap 之外。 |
| `/sign-in`、`/sign-up` | 原有 Clerk 面板、跳转和返回目标，采用公共外壳。 |

Header 中的 Get started 与 Host CTA 都进入 `/dashboard`。原有中间件负责匿名用户的登录回跳，已登录用户可进入本人工作台。Header 复用现有账户菜单。Clauses 和 Analyze 在首页标记 Coming soon，分类详情和 Pricing 保留为后续规划。工作台仍使用原先的默认布局。

## 文件与组件

| 变更 | 文件 |
| --- | --- |
| 新增公共布局与样式 | `app/layouts/public.vue`、`app/layouts/document.vue`、`app/assets/css/public.css` |
| 新增站点组件 | `app/components/site/` 下的 `Shell.vue`、`Header.vue`、`Footer.vue`、`Brand.vue`、`Breadcrumb.vue`、`InfoPage.vue` |
| 新增目录与阅读组件 | `app/components/explore/` 下的 `Search.vue`、`AppIcon.vue`、`AppCard.vue`、`DocumentCard.vue`，`app/components/document/Aside.vue`、`LegalPage.vue`，以及 `app/components/home/SampleFolio.vue` |
| 新增数据与 SEO | `app/types/explore.ts`、`app/mocks/explore.ts`、`app/services/explore.ts`、`app/utils/explore.ts`、`app/composables/useExploreApp.ts`、`app/composables/usePublicSeo.ts` |
| 新增页面 | `app/pages/explore/index.vue`、`app/pages/explore/[appSlug]/{index,privacy-policy,terms-of-service}.vue`、`app/pages/host/index.vue` 和 `app/pages/{about,support,privacy,terms,changelog}.vue` |
| 更新页面与配置 | `app/pages/{index,sign-in,sign-up}.vue`、`nuxt.config.ts`、`public/robots.txt`、`shared/utils/markdown.ts`。新增 `public/sitemap.xml`。 |
| 验证与说明 | 新增 `tests/explore-markdown.test.mjs` 和 `tests/explore-browser.mjs`，扩展 `tests/public-routes.mjs`。仓库根目录更新 `README.md`、`docs/DEVELOPMENT.md`、`docs/MARKDOWN_SECURITY.md`，新增本报告。 |

首页与目录共用搜索和 App 卡片，App 详情共用协议卡片，两种协议共用 `DocumentLegalPage`。Markdown 阅读器沿用原有禁用原始 HTML、限制链接协议和转义图片替代文本的渲染器。正文和目录从同一次解析生成，重复标题、格式化标题和非拉丁文字均可获得稳定的锚点。桌面展示 App 导航、正文和目录三栏，窄屏可分别展开两个导航。

## 示例数据和索引

`listFeaturedApps()` 与 `listExploreApps()` 返回摘要，`getExploreApp(slug)` 返回 App 信息和文档元数据，`getExploreDocument(slug, type)` 返回所选正文。适配层将 `app_name`、`developer_name`、`primary_category`、`bundle_id` 和文档种类映射到 UI 契约。用户工作台与案例库共用既有标准文档类型。公开页面只通过这些读取接口访问示例。

Fold Atlas 有两类文档，Meter Finch 只有隐私政策，Orbit Spool 只有服务条款，Kiln Pocket 缺少分类、地区和标识符。样例来源链接留空，页面按数据决定显示哪些字段。示例和采集目录、D1、工作台草稿之间没有数据写入流程。

公共页面 SSR 输出单一 H1、标题、描述、Canonical、Open Graph 和 Twitter Card。App 标题使用实际可读的文档类型。Explore 目录、App、协议以及三个待发布页面设置 `noindex, follow`。Dashboard 的响应带 `X-Robots-Tag: noindex, nofollow`。Sitemap 仅列首页、Host、About、Support。首页延续既有索引状态，示例不生成结构化数据。

## 实测与兼容性

| 检查 | 结果 |
| --- | --- |
| `pnpm typecheck`、`pnpm lint` | 两个工作区均通过。 |
| `pnpm test` | 默认运行通过，Web 9 项、采集器 149 项通过，3 个需显式启用 Chrome 的用例跳过。 |
| `COLLECTOR_TEST_BROWSER=1 pnpm test` | 单独整套运行时，Web 9 项和采集器 152 项全部通过。与另一套浏览器测试并发执行的一轮中，采集器的调度互斥夹具曾失败一次。该用例让首个进程等待 800 毫秒，再检查第二进程取得的结果。测试只使用临时数据。 |
| `pnpm build` | 本地 Cloudflare Module Worker 构建成功。日志仍有超过 500 kB 的客户端分块、CSS sourcemap 弃用、Zod 注释以及 Wrangler 入口覆盖提示。 |
| `public-routes.mjs` | Nuxt 开发服务和构建后的本地 Worker 均通过。覆盖六类核心页面、七个基础页、八个 App、十二份可用协议和四个缺失组合，以及未知 slug、规划路由、SEO 与 Sitemap。 |
| `explore-browser.mjs` | 开发和 Worker 预览均通过。Chrome 验证搜索、四维组合筛选、分页、清空、刷新、前进后退、App 与协议导航、锚点、Header、Footer、FAQ 和 Host 登录入口。关闭 JavaScript 后，原生搜索表单和 URL 筛选的 SSR 结果可用。 |
| 布局、主题与阅读 | Chrome 使用 1440、768、375 像素视口。对照桌面浅色、手机深色截图检查首页和阅读器，窄屏正文、表格及折叠菜单均可访问。 |
| `pnpm test:ui` | 隔离测试身份、本地 workerd 和 D1 通过 App 创建、配额、改名、稳定 public ID、删除、工作台回跳、编辑器契约、Markdown 往返、自动保存、重试及冲突等回归。 |
| 鉴权与发布 | 匿名访问 Dashboard 和编辑深链跳转至原 Clerk 入口并保留目标。匿名私有 API 返回 401 和私有缓存头。真实 Clerk 登录、退出和账户切换未验证，本机未配置项目开发实例密钥。当前仓库尚无可验收的发布及用户自托管公开阅读路由。 |

本轮交付在本地工作区，未新增迁移、启动正式采集、部署、提交或推送。站点法务正文与正式更新记录仍待维护者提供。

## 下一阶段真实数据接入

1. 对 App 元数据、图标、来源链接、正文及署名逐项核对公开展示授权。采集器中的地区记录、内部留存许可和哈希用于追溯，各字段的公开范围须另外确认。
2. 在数据访问层以 `platform + app_id + storefront` 对接地区记录，确定稳定 slug、跨地区聚合、语言和当前版本选择。对组合文档、EULA 和只有 URL 的来源明确映射与缺失状态。
3. 用已核验的公开样本验收来源、时间、正文完整性、404、Canonical 和目录锚点。审核通过的页面再进入索引与 Sitemap。
4. App 详情的 Privacy Practices、Data Collection、Third-party Services、AI Analysis 和 Document History 可在契约中按需增加。每项展示需要对应的证据或版本记录。
