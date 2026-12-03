# Phase 5 · Explore 协议阅读页

2026-12-03。隐私协议和使用协议共用一个只读阅读器，保留现有 `/explore/[appSlug]/privacy-policy` 和 `/explore/[appSlug]/terms-of-service` 地址。验收使用本地开发服务、构建后的本地 Worker 和独立测试副本。

## 旧版与本次改动

改版前已有共享页面、公共外壳、markdown-it 安全渲染、SSR、Unicode 标题 ID 和可折叠导航。左栏只根据 App 的协议类型列表生成链接，目录缺少滚动高亮，手机展开导航会推移正文。Phase 4 已建立可读性、来源及同类型歧义的判定，本次把该判定提取给两个页面共用。

桌面左栏可返回 Explore、访问 App 档案、切换协议及查看实际存在的开发者或商店来源。中栏展示面包屑、唯一 H1、元数据、来源说明、操作及完整正文。右栏为章节目录和返回顶部。1024px 平板保留左栏，较窄屏幕将两侧导航收进与 Explore 筛选共用的原生模态底部面板。面板支持 Escape、关闭后返回焦点和锁定背景滚动。手机选择章节后关闭面板并聚焦该标题。

## 数据、状态与索引

`getExploreReader(slug, type)` 先载入 App 和文档摘要。只有唯一目标摘要可读时才请求那一份 Markdown，再校验返回的文档 ID、可读标志及非空正文。其他协议只参与导航。文档来源保留自身的语言和商店地区；采集日期、核查日期与生效日期分别展示。来源 URL 采用项目现有 HTTP(S) 校验，拒绝附带用户名、密码的地址。

| 数据情况 | 阅读页行为 |
| --- | --- |
| 可公开阅读 | HTTP 200，SSR 输出正文和目录。虚构样本标为 Sample document。真实来源可以显式标记原文、归档或摘要 |
| 只有安全的官方 URL | HTTP 200，显示 Read the original document 和 View original；其他文档的导航中直接链接原文 |
| 明确尚未采集 | HTTP 200，展示目录的采集状态，省略正文和目录 |
| 缺失 App 或文档、无可用记录、同类型目标有歧义 | 现有类型路由返回 HTTP 404；多份文档仍可在 App 档案查看各自来源 |
| 数据服务失败 | 传播错误状态。摘要与正文 ID、可读性或内容不一致时终止渲染 |

文档标题为 `[App] Privacy Policy | app-policy` 或 `[App] Terms of Service | app-policy`，描述依据正文或来源状态生成。Canonical 指向当前协议路径，OG、Twitter 和 `noindex, follow` 均沿用公共配置。带 Hash 的章节共享同一 Canonical。示例继续排除在 sitemap 之外。

## Markdown、目录与复制

SSR 与客户端都使用现有 `renderDocumentMarkdown()`。同一组 token 生成正文和目录，原始 Markdown 保持完整。阅读器保留文字格式、嵌套列表、引用、表格、分割线与代码。图片只输出转义后的替代文本。原始 HTML 作为文字转义；链接按协议白名单检查。外部 HTTP(S) 正文链接携带 `noopener noreferrer`。私有草稿预览继续用基础 `renderMarkdown()`。

正文标题映射至 H2–H6；补齐原文跳级，保留标题顺序及文字。`section-` ID 支持 Unicode，重复或同名后缀冲突时递增消歧。无标题的正文隐藏目录。滚动高亮使用缓存的章节位置、二分查找和每帧至多一次的更新。正文尺寸变化时重新测量，卸载时释放观察器和监听器。手动滚动只改变高亮。原生锚点支持深链接、刷新和前进后退；Copy link 复制当时的浏览器地址，获得剪贴板成功回执后才显示成功提示。

## 截图与验收

[桌面三栏全页](public-site-phase-5/desktop-reader.png) · [深色桌面全页](public-site-phase-5/desktop-dark.png) · [手机阅读全页](public-site-phase-5/mobile-reader.png) · [手机目录面板](public-site-phase-5/mobile-contents.png)

| Chrome 视口 | 1920 × 1080 | 1440 × 900 | 1280 × 800 | 1024 × 768 | 768 × 1024 | 390 × 844 |
| --- | --- | --- | --- | --- | --- | --- |
| 正文实测宽度 | 724px | 732px | 700px | 702px | 704px | 350px |
| 常驻侧栏 | 两侧 | 两侧 | 两侧 | App 导航 | 无 | 无 |

六种视口分别验证浅色和深色，无整页横向溢出。正文字号 16px，实测行高 28.48px。

| 检查 | 实际结果 |
| --- | --- |
| `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build` | 均通过。Web 11 项通过，采集器测试夹具 149 项通过、3 项跳过。构建保留 Vite 配置弃用、分块体积、Zod 注释及 Wrangler 入口提示 |
| SSR 与导航 | 开发服务和本地 Worker 均通过 `public-routes.mjs`、`explore-browser.mjs`。验证了从目录及 App 档案进入正文、切换文档清除旧 Hash、面包屑、索引及真实 404 |
| 章节和复制 | Chrome 验证带 Hash 的刷新和历史导航、最后一节滚动高亮、Back to top、复制含 Hash 的完整地址及权限失败提示 |
| 安全与状态 | 单测覆盖 HTML 转义、危险 URL 拒绝、图片替代文本、混合语言、ID 冲突与嵌套结构。隔离适配器验证只有来源及尚未采集时不会调用正文加载函数；测试了无标题正文、无效及歧义记录、读取失败、摘要来源标识和独立日期字段 |
| 长文 | 浏览器验证了 140 个重复中英文章节、刷新直达第 70 节、宽表格局部滚动、超长 URL、嵌套列表及到底部的高亮。单独在本机 Node 解析 132,858 字符和 140 个标题，首次约 6.8ms，后续 11 次中位数约 1.7ms。这是解析耗时，未测量低端真机帧率 |
| 已有页面 | 1440px 首页、Explore 目录和 Fold Atlas 档案全页 PNG 分别与 Phase 2、3、4 基准逐字节一致。正常阅读路径未发现控制台错误、未捕获异常、Hydration Mismatch 或资源 HTTP 错误 |
| 用户自行发布的协议 | 当前仓库仍将发布及公开 URL 列为规划功能，没有可运行的用户发布路由，此项无法做端到端验证 |

## 本阶段文件

应用路径相对于 `apps/web/`，之前阶段的工作区修改不计入本表。

| 文件 | 用途 |
| --- | --- |
| `app/pages/explore/[appSlug]/{privacy-policy,terms-of-service}.vue`、`app/layouts/document.vue`、`app/components/document/LegalPage.vue` | 两个入口、公共外壳、文档状态、元数据、操作和正文 |
| `app/components/document/{Navigation,Toc}.vue`、`app/assets/css/reader.css`、`app/composables/useDocumentSection.ts`（新增） | 关联协议导航、目录、专用排版、布局与高亮 |
| `app/components/site/Sheet.vue`（新增）、`app/components/explore/FilterSheet.vue`、`app/assets/css/directory.css` | 从筛选面板提取共用的原生模态面板，保留已有筛选行为和样式 |
| `app/services/explore-reader.ts`、`app/utils/explore-documents.ts`（新增）、`app/services/explore-profile.ts`、`app/components/explore/DocumentCard.vue` | 正文访问契约、App 档案与阅读器共用的文档状态及安全来源 |
| `app/types/explore.ts`、`app/composables/useExploreApp.ts` | 来源形态字段与按 slug、类型缓存的浅响应式读取 |
| `shared/utils/markdown.ts`、`app/components/home/ProductPreview.vue` | 正文标题规范化及冲突处理。首页微缩预览的摘录沿用基础渲染，保留原有标题字号 |
| `tests/explore-markdown.test.mjs`、`tests/explore-browser.mjs`、`tests/explore-profile-states.mjs`、`tests/explore-reader-states.mjs`（新增） | 单测、移动面板与共用的临时适配器回归 |
| 根 `README.md`、`docs/DEVELOPMENT.md`、`docs/MARKDOWN_SECURITY.md`、本报告与 `docs/public-site-phase-5/` | 开发索引、安全契约、验收结果及截图 |

## Phase 6 接入边界

真实数据入库前需确定同类型多份地区、语言和版本记录的寻址规则。适配器应按独立文档 ID、版本及来源核对正文，并以独立的授权证据决定展示范围和原文、归档或摘要标识。真实文档的服务端查询、持久存储、授权证据和全站索引开放不在本次本地验收范围。当前章节锚点用于导航；未来条款系统需独立保存条款 ID、版本关系及原文范围。
