# Phase 7 · 公共页面与 SEO 基础建设

2026-12-03 完成本地开发服务和构建后 Worker 的验收。工作区沿用 Phase 3–5 的未提交成果，案例数据仍为八个虚构 App。Phase 6 继续暂停。

## 路由盘点与交付

| 路由 | 改动前 | 本次交付与索引 |
| --- | --- | --- |
| `/`、`/host` | 首页、托管功能介绍已完成 | 更新公共导航；允许索引 |
| `/about`、`/support` | 已有简短介绍 | About 说明受众、已实现及规划能力。Support 提供入门、六项 FAQ、纠错与移除请求入口。允许索引 |
| `/privacy`、`/terms` | 本地和官网均为待发布提示 | 保留待发布状态，补充已核实的产品运行说明；`noindex` |
| `/changelog` | 待发布占位 | 按日期倒序列出两条带提交链接的开发记录。日期取自 Git，正式发布历史仍待确认；`noindex` |
| `/clauses`、`/analyze` | 尚未建立 | Coming soon 介绍页，列出计划覆盖的主题或流程，提供 Explore 或 Host 入口；`noindex` |
| `/explore` | 已有搜索、组合筛选、排序、双视图和分页 | 保留 Query 行为，已选分类可进入独立分类页；`noindex` |
| `/explore/category/[slug]` | 尚未建立 | 新增 SSR 分类落地页，有分类数、导航、筛选及相关分类；`noindex` |
| `/explore/[appSlug]` | 已有 App 档案 | 分类面包屑进入分类页，标题改为 `[App] Legal Documents`；`noindex` |
| `/explore/[appSlug]/privacy-policy`、`/explore/[appSlug]/terms-of-service` | 已有协议阅读器 | 保留精确协议标题、独立 Canonical 与文档展示规则；`noindex` |
| `/sign-in`、`/sign-up` | 已有 Clerk 入口 | `noindex`；公共导航保留 Dashboard 入口 |
| `/dashboard`、`/dashboard/apps/[id]`、`/dashboard/apps/[id]/documents/[doc]` | 已有私有工作台 | 延续服务端访问控制与 `X-Robots-Tag` |
| `/sitemap.xml`、`/robots.txt` | 已有静态资源 | Sitemap 改由已审核路由清单生成；Robots 保留现有抓取规则 |
| 全局 404、500 | 使用框架错误页 | 品牌错误页、正确 HTTP 状态、`noindex`、回首页和目录入口。500 支持原生链接重试 |

定价、条款详情、收藏、分析任务和账单均属后续业务。当前仓库仅有用户私有草稿流程，公开发布路由仍待实现。

## 分类和公共内容组件

Web 通过相对符号链接只读复用采集器的 26 项**分类配置**。再保留目录原有的 Design 示例类别，共 27 个合法 slug。分类 ID、显示名称、路径、描述和页面标题均来自同一份注册表。当前 5 个分类有样本、22 个为空。分类存在性独立于记录数量；空分类正常返回 200，未知 slug 返回 404。

Explore 与 Category 复用 `ExploreDirectory` 和同一个数据查询。分类页先限定 App 集合，再搜索、筛选、排序和分页，Query 和分页链接始终留在该分类路径。分类总数与当前查询匹配数分别显示。相关入口来自其他有案例的分类。既有 `/explore?category=Travel` 可直接访问，且仍然表示目录筛选状态。

内容页共用 `SiteInfoPage`、公共 Header/Footer、主题变量和宽度约束，使用单一 H1、正文区块及窄屏排版。Support 使用可键盘操作的原生 FAQ 展开项。已核对项目公开仓库启用 GitHub Issues，反馈链接指向该项目；页面注明报告为公开内容。Changelog 使用 `2c17724`、`0bae6d0` 的开发日期，每次渲染从本地数据读取。

## SEO、Sitemap 和 Robots

`shared/public-site.ts` 维护生产域名与允许索引的页面。`usePublicSeo()` 生成 SSR Title、描述、Canonical、Open Graph、Twitter 与 robots 指令。未列入清单的公共内容默认 `noindex, follow`。分类和 App 查询、页码及章节 Hash 共用对应页面的无参数 Canonical。App 档案承担聚合意图，阅读页承担具体协议意图。

Host、About 和 Support 输出与页面面包屑一致的 `BreadcrumbList`。示例及规划页面不生成该标记。全局错误页使用 `noindex, nofollow`，界面只展示公开错误语义。App 档案保留自己的缺失和重试状态。

本地 Worker 返回的 `/sitemap.xml` 含以下四项，均无推测的 `lastmod`。

```
https://app-policy.net/
https://app-policy.net/host
https://app-policy.net/about
https://app-policy.net/support
```

`/robots.txt` 返回 `User-Agent: *`、空的 `Disallow:` 和 `Sitemap: https://app-policy.net/sitemap.xml`。公开示例、CSS 和 JS 可抓取，爬虫能读取页面自身的索引指令。

## 验收结果

| 检查 | 实测结果 |
| --- | --- |
| 分类 | 逐一检查全部 27 个 slug 的 200、Canonical 和 `noindex`。无效分类返回 404。两个 Productivity 样本可搜索、正反排序、按平台/地区/文档组合筛选、切换网格及查看详情 |
| 分页与移动端 | 浏览器隔离夹具注入 8 个同类 App，第二页展示第 7–8 项并保留分类路径。390px 下可从底部面板选择 CN，Travel 结果只保留 Fold Atlas |
| 导航 | 核对 Header/Footer 的全部 12 个不同站内目标。匿名 Dashboard 保留登录重定向。手机主导航进入 Analyze，页面显示 Coming soon。App 档案面包屑可返回分类页 |
| 错误恢复 | 分类、App、文档及通用缺失资源具备真实 404。临时副本的数据源注入一次读取错误，渲染 500 和 `noindex`，可见正文未暴露内部错误；点击 Retry 重发请求获得 200 及协议正文 |
| SSR 与 SEO | 开发服务和本地生产预览均通过 `public-routes.mjs` 及 `explore-browser.mjs`。覆盖唯一 H1、动态元数据、结构化数据范围、Sitemap、Robots、私有 API 匿名 401 与错误状态 |
| 视觉 | Chrome 检查 1440×900、1280×800、1024×768、768×1024、390×844。七个内容页、两个分类样本及两个 404 路径均检查明暗主题，无整页横向溢出。未观察到 hydration mismatch。1440px 首页、Explore、App 档案与阅读器的主内容像素与 Phase 2–5 对应基准一致；Header/Footer 按本阶段要求更新 |
| 已有工作台 | 已验证 Host、匿名登录跳转、私有 API、草稿及 Markdown 工程测试。真实 Clerk 登录、生产账户草稿以及尚无可运行路由的用户公开发布页面未做端到端验证 |
| 工程 | `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build` 全部通过。Web 测试 11 项通过；采集器测试夹具 149 项通过、3 项跳过。构建保留已有的 Vite 配置、分块大小、Zod 注释及 Wrangler 入口提示 |

[分类桌面](public-site-phase-7/category-desktop.png) · [分类手机](public-site-phase-7/category-mobile.png) · [About 桌面](public-site-phase-7/about-desktop.png) · [Support 手机](public-site-phase-7/support-mobile.png) · [条款说明手机](public-site-phase-7/terms-mobile.png) · [Changelog 桌面](public-site-phase-7/changelog-desktop.png) · [404 桌面](public-site-phase-7/404-desktop.png)

## 文件清单

下列应用文件相对于 `apps/web/`，仅列本轮触及的路径。

| 文件 | 变更 |
| --- | --- |
| `app/pages/explore/category/[slug].vue`、`app/data/categories.ts`、`app/data/store-categories.json` | 新增分类页面、注册表及配置链接 |
| `app/components/explore/Directory.vue`、`app/pages/explore/index.vue`、`app/components/explore/{Search,Pager}.vue`、`app/services/explore-directory.ts`、`app/assets/css/directory.css` | 提取已有目录界面，复用分类范围、表单、查询和分页 |
| `app/services/explore-profile.ts`、`app/composables/useExploreApp.ts` | App 档案标题与分类路径、阅读页服务错误提示 |
| `app/pages/{about,support,privacy,terms,changelog,clauses,analyze}.vue`、`app/data/changelog.ts` | 公共内容、规划页面与 Git 时间线 |
| `app/components/site/{InfoPage,Header,Footer}.vue`、`app/assets/css/public.css`、`app/error.vue` | 公共排版、导航、页脚分组对齐、全局错误页 |
| `shared/public-site.ts`、`app/composables/usePublicSeo.ts`、`server/routes/sitemap.xml.get.ts` | 审核清单、元数据与动态 Sitemap，替代 `public/sitemap.xml`。既有 `public/robots.txt` 已验证 |
| `tests/{public-routes,explore-browser,explore-directory-states,explore-profile-states,explore-reader-states}.mjs` | 扩充分类、聚合意图、错误恢复与 SEO 回归 |
| 根 `README.md`、`docs/DEVELOPMENT.md`、本报告、`docs/public-site-phase-7/` | 开发说明、交付清单与七份截图 |

## 待维护者确认及后续边界

- **隐私声明**：确认运营主体、私密联络方式、生产 Clerk 与 Cloudflare 配置、会话或 cookie、日志字段与保留周期、数据保留和删除流程，再确定正式文本及生效日期。当前页面只陈述从代码、公开发布配置和现有功能中核实的处理行为。
- **服务条款**：确认账户与使用责任、内容权利、许可及可接受使用、纠正与移除流程、服务可用性、适用地区及正式生效时间。当前仅发布状态说明和服务范围介绍。
- **支持渠道**：GitHub Issues 可受理公开问题。需要维护者提供接收隐私或敏感材料的私密渠道，才能补充该入口。
- **Phase 6**：恢复时需映射真实分类和历史别名、确认 App 身份与地区、协议语言与版本、单份正文的展示权及来源完整性。通过逐项审核后再接入动态 sitemap；完整来源与公开权决定能否索引，继续避免搜索参数组合产生重复页面。
- **未完成业务**：真实数据入库、用户协议公开发布、条款库和 AI 分析、收藏、订阅及支付继续留在后续阶段。本轮没有对生产环境或账户数据库执行迁移，没有部署、提交或推送。
