# Phase 3 · Explore 协议案例目录

2026-12-03。本地生产构建使用现有 8 个虚构 App 验收，沿用每页 6 项，便于检查第二页、刷新和历史导航。

## 改版前后的目录

原 `/explore` 使用顶部四个下拉框、单一网格和上一页／下一页链接。页面自行从全量摘要计算筛选和分页。搜索已有原生 GET 和首页入口，文档标签仅展示名称。

新版沿用公共 Header、Footer、面包屑、`.public-design` 及 `.design-width`，使用首页的 1320px 外容器、分档边距、字体栈、浅深色、强调色、细边框和面板圆角。标题下方直接搜索。宽屏在 232px 筛选栏旁展示结果，默认显示紧凑列表。应用名与行主体进入 App 概览，每个文档标签独立链接至对应正文。列表和网格共用同一条记录和图标组件。小屏将筛选移入原生 `dialog`，应用后再更新结果。

## 查询和数据边界

- `getExploreApps(query)` 调用 Phase 1 的 `listExploreApps()`。先检查有效分类、平台、商店地区及文档种类，再按应用名或开发者名搜索、组合筛选、名称排序和分页。同名以 slug 决定次序。返回当前页、匹配数、数据集大小、页长、总页数、筛选选项及规范化参数。
- 可用分类和各分类数量来自源记录。缺少分类的 App 仍可在 All apps 中找到。地区按 storefront 解释。Android 仅是示例元数据中的平台选项。协议链接来自每条记录的 `documentTypes`。
- `q`、`category`、`platform`、`region`、`document`、`sort`、`page` 可从 URL 刷新和恢复。兼容既有大小写和小写筛选值。重复或未知的参数值按默认值处理，页码超界时显示有效边界页。后续操作生成链接时省略默认值。输入停顿 350ms 后搜索，Enter 立即执行。清词保留筛选；重置筛选保留关键词和排序。改变查询条件会回到第一页。
- 列表／网格偏好存于 `localStorage`，首次 SSR 默认列表。移动面板只在编辑期间保留临时值，关闭或返回会舍弃编辑；Apply 统一应用。原生弹窗限制焦点，背景锁定滚动，关闭后焦点回到入口。
- 空库、无匹配、加载和失败分别显示独立界面。真实数据接入时可在 `getExploreApps()` 内改为服务端查询，并在服务端计算总数及分类计数。当前适配器每次查询均在内存处理示例，万条记录的延迟和吞吐尚未测量。核查时间及新增时间排序需等来源数据提供可信时间与明确语义。

## 截图和响应式检查

| 生产预览截图 | 采集视口 |
| --- | --- |
| [桌面列表](public-site-phase-3/desktop-list.png) | 1440 × 900，全页 |
| [桌面网格](public-site-phase-3/desktop-grid.png) | 1440 × 900，全页 |
| [手机目录](public-site-phase-3/mobile-explore.png) | 390 × 844，全页 |
| [手机筛选面板](public-site-phase-3/mobile-filters.png) | 390 × 844，已选 China、待应用 |

在 Chrome 中逐一检查 1440 × 900、1280 × 800、1024 × 768、768 × 1024 和 390 × 844。五个视口 × 两种主题 × 两种视图均无横向溢出。网格列数依次为 3、3、2、2、1。桌面筛选栏在容器内滚动，翻页后的结果标题区域位于视口顶部约 90px，避开 76px 的 Header。相同条件下，1440px 首页全页截图与 Phase 2 交付 PNG 完全一致。

## 功能与技术验收

| 检查 | 实测结果 |
| --- | --- |
| 首页入口与搜索 | 首页按开发者名进入目录、目录按 App 名防抖搜索、Enter、无 JS 的 GET、清词均通过 |
| 四类筛选 | 分类、平台、地区和文档类型独立及组合生效。Travel、Android、CN、Terms 的交集为 Fold Atlas；重置会保留搜索词 |
| 排序、分页及偏好 | 正序第一页从 Fold Atlas 开始，倒序从 Trellis Type 开始。非法页码回退、越界页码收敛、唯一当前页、查询变更回到第一页、视图切换及刷新偏好均通过 |
| 导航和历史 | 刷新、前进、后退、App 概览、两种协议直达、正文锚点通过。Meter Finch 的结果仅提供 Privacy Policy |
| 手机面板 | 测试了暂选、应用、浏览器返回、Escape、舍弃未应用修改及焦点返回 |
| 状态与极端数据 | 隔离浏览器夹具验证了慢请求 Skeleton、失败、Retry、空库、缺失文档、超长名称、缺图及图片 404 后的首字母回退；真实查询验证了空搜索结果 |
| SSR 与 SEO | 开发服务和构建后的本地 Worker 均通过路由回归，包括单一 H1、Canonical、元数据、示例 `noindex`、缺失文档 404 及现有 sitemap 范围 |
| 浏览器诊断 | 生产预览的视口与交互检查未发现控制台错误、未捕获异常、hydration mismatch 或资源加载失败。夹具中的失败为有意注入 |
| 工程检查 | `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build` 通过。Web 测试 9 项通过，采集器测试夹具 149 项通过、3 项跳过。构建仍有 Vite 配置弃用、分块体积、Zod 注释与 Wrangler 入口覆盖提示 |

## 文件清单

应用路径相对于 `apps/web/`。

| 文件 | 内容 |
| --- | --- |
| `app/pages/explore/index.vue`、`app/assets/css/directory.css` | SSR 页面组合、查询导航、视图偏好、目录专用布局和页面状态 |
| `app/services/explore-directory.ts`、`app/types/explore.ts` | 目录查询和筛选契约，沿用原有 App 摘要和文档种类 |
| `app/components/explore/Filters.vue`、`FilterSheet.vue`、`Pager.vue` | 桌面及手机共用的筛选项、移动弹窗、范围及页码 |
| `app/components/explore/Search.vue`、`AppCard.vue`、`AppIcon.vue` | 可选防抖与清词、目录行／卡片与文档链接、显式图片尺寸 |
| `tests/explore-browser.mjs`、`tests/explore-directory-states.mjs` | 交互回归与开发服务器下的浏览器隔离夹具 |
| 仓库根 `README.md`、`docs/DEVELOPMENT.md`、本报告、`docs/public-site-phase-3/` | 导航索引、开发说明、验收结果及四份截图 |
