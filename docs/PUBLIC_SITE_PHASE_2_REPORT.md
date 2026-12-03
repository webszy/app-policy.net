# 公共网站 Phase 2 · 首页视觉与验收

2026-12-03。验收对象为现有 Nuxt 首页 `/`、公共 Header、Footer 和首页使用的视觉变量。

## 模板与实现

基准来自本机 `Templates/apps/docagent/targets/docagent/clone/`。Chrome 在同一组 CSS 视口渲染克隆及生产构建。克隆使用 Inter 和 Roboto Mono、内联矢量图标及 CSS 动效；首页和结尾的装饰画布在该克隆中为空。首屏是暖灰背景、黑色大标题、末词的蓝色细下划线、黑色主按钮和描边次按钮。外壳最大宽度 1320px，桌面水平内边距 48px，平板 32px，手机 20px。模板顶栏固定在顶部，高 76px。内容区用细分隔线组织模块，产品示意使用白色面板和低对比阴影，结尾 CTA 与页脚共用深色背景。

新版保留居中的 Hero 与两行产品标题。下方的搜索表单支持原生 GET 和站内导航。应用列表、实际文档标题、正文首节与目录构成三栏阅读预览；平板省略目录，手机聚焦文档正文。预览和精选列表读取同一 Explore 服务，当前数据明确标为虚构示例。可点击的示例文档入口进入相应的真实应用路由。

功能区的 Explore 与 Host 有站内入口。Clauses、Analyze、发布和公开 URL 标为规划中。工作台当前支持按账户额度管理 App、编辑和保存私有 Markdown 草稿、预览与导出。页脚链接至 Explore、Host、About 和 Support。隐私声明、服务条款和 Changelog 的现有页面仍待发布。

## 截图与测量

| Chrome 视口 | 模板及首页 H1 实测字号 | 首页标题行数 | 首页预览窗口距页面顶部 | 截图 |
| --- | ---: | ---: | ---: | --- |
| 1440 × 900 | 103.68px | 2 | 822px | [首页全页](public-site-phase-2/home-1440.png) · [模板首屏](public-site-phase-2/docagent-1440.png) |
| 1280 × 800 | 92.16px | 2 | 790px | 浏览器复核 |
| 768 × 1024 | 55.30px | 2 | 689px | 浏览器复核 |
| 390 × 844 | 46.40px | 2 | 629px | [首页全页](public-site-phase-2/home-390.png) · [模板首屏](public-site-phase-2/docagent-390.png) |

四个视口的系统浅色和深色模式均通过页面宽度检查。手机 Header 的 Sign in 收入菜单，Get started 保持单行。链接、键盘搜索、跳转历史、打开移动导航及选中后收起均在浏览器中复核。

## Design Tokens

公共变量定义在 `apps/web/app/assets/css/public.css` 的 `.public-design`，首页、公共页眉、页脚显式使用。页面主体的区块规则由首页引入 `home.css`。

| 用途 | 浅色 | 深色或尺寸 |
| --- | --- | --- |
| 背景 / 前景 | `#f8f7f7` / `#0a0a0a` | `#111112` / `#f1f0ee` |
| 次要文字 / 边框 | `#4d4d4d` / `#e6e6e6` | `#b3b2b0` / `#363639` |
| 强调色 | `#1c4973` | `#6f9bc6` |
| 主按钮 / 按钮文字 | 前景 / 页面背景 | 随主题反转 |
| 卡片 / 次级表面 | `#fff` / `#f2f1f1` | `#18181a` / `#222225` |
| 字族 | Inter、Roboto Mono 优先 | 回退系统无衬线和等宽字体，文档摘录沿用阅读器衬线栈 |
| H1 | `clamp(2.9rem, 7.2vw, 6.5rem)` | 字重 500，行高 .98，字距 −.05em |
| 章节标题 | `clamp(2.1rem, 4.4vw, 4rem)` | 字重 500，行高 1.03，字距 −.038em |
| 导语 / 界面说明 / 微型标签 | 19px，手机 17px / 13–15px / 11px | 正文导语行高 1.6 |
| 容器 / 区块上下留白 | 最大 1320px | `clamp(72px, 8vw, 144px)` |
| 产品面板 / 主按钮 | 12px 圆角 / 胶囊形 | 主要按钮高 52px，顶部按钮高 36px |
| 面板阴影 | `0 1px 2px #0a0a0a08, 0 16px 40px -20px #0a0a0a30` | 共用层级 |

## 组件与文件清单

以下路径以仓库根为基准。组件按实际页面顺序排列。

| 本轮文件 | 变更 |
| --- | --- |
| `apps/web/app/pages/index.vue` | SEO、SSR 精选与示例文档读取，组合首页 |
| `apps/web/app/components/home/Hero.vue`、`ProductPreview.vue`、`ExploreApps.vue` | 新增首屏、真实 HTML 阅读预览与精选案例 |
| `apps/web/app/components/home/Capabilities.vue`、`Workflow.vue`、`Hosting.vue`、`Cta.vue` | 新增产品示意、四步流程、私有工作台说明、收尾 CTA |
| `apps/web/app/components/site/Header.vue`、`Footer.vue` | 公共页眉账户入口和手机菜单、分组页脚 |
| `apps/web/app/components/explore/Search.vue` | 支持调用方指定占位文字，继续使用原有提交逻辑 |
| `apps/web/app/assets/css/public.css`、`home.css` | 扩展公共设计变量及外壳规则，新增首页区块样式 |
| `apps/web/tests/explore-browser.mjs`、`dashboard-browser.mjs` | 浏览器历史回退断言识别新版 H1，工作台测试定位 Header 中的 Get started |
| `README.md`、`docs/DEVELOPMENT.md`、`docs/PUBLIC_SITE_PHASE_2_REPORT.md` | 视觉基准与代码位置、运行与兼容性记录 |
| `docs/public-site-phase-2/{home-1440,home-390,docagent-1440,docagent-390}.png` | 两份生产预览全页截图和两份本地模板首屏截图 |

后续公共页可直接复用 `SiteShell`、`SiteHeader`、`SiteFooter`、`SiteBrand`、`ExploreSearch`、`ExploreAppCard`、`ExploreAppIcon`。`.public-design` 和 `.design-width` 可在指定区域启用新版配色、尺寸和边距。阅读预览与详情页共享 `getExploreDocument()` 及安全 Markdown 渲染函数；完整阅读器原有的目录折叠及深链接继续由详情页负责。

## 兼容性与技术验收

| 检查 | 实际结果 |
| --- | --- |
| `pnpm typecheck`、`pnpm lint` | 两个 workspace 均通过 |
| `pnpm test` | Web 9 项通过；采集器测试夹具 149 项通过、3 项跳过 |
| `pnpm build` | 通过。构建输出包含 Vite 配置弃用、较大客户端分块、Zod 注释和 Wrangler 入口覆盖提示 |
| `pnpm dev`、`pnpm preview` | 两个环境均通过 `public-routes.mjs` 与 `explore-browser.mjs`，覆盖 6 类核心页面、7 个基础路由、8 个示例 App 的文档可用性以及私有 API 鉴权 |
| SSR 与 SEO | 单一 H1、标题和说明、Canonical、Open Graph、Twitter Card、案例页 noindex、sitemap 和无 JavaScript 的搜索均通过 |
| 浏览器与公共页面 | 最终首页 4 种视口各 2 种主题下，未检测到横向溢出、控制台错误、hydration mismatch 或资源错误。另验搜索、筛选、回退、分页、阅读器锚点和移动导航 |
| 前后对照 | Explore、Host、文档阅读器和匿名 Dashboard 登录页主体的桌面截图尺寸一致。公共页滚动时顶栏占据顶部，阅读器粘性侧栏与锚点增加避让空间。匿名登录页的主体截图像素一致 |
| 账户 | 匿名 Dashboard 入口保留 `returnTo`。一次性 Nuxt 副本在服务端和客户端使用同一模拟身份，桌面及手机均出现 Dashboard 入口和模拟用户按钮。真实 Clerk 登录、账户切换和退出待有开发实例后验收 |
| `pnpm test:ui` | 隔离工作台与编辑器测试通过，包括配额、App 创建与改名、Markdown 编辑、保存冲突、重试和删除。数据库测试仅使用临时夹具 |

## 与原模板的视觉差异

- 产品标题较短，固定为两行。以搜索和协议工作区占据原模板客户 Logo 区域的位置，桌面预览在首屏底部开始出现。
- 模板的收件箱演示、滚动叙事和客户评价，分别改为可读的协议摘录、四步流程及托管说明。保留内容分隔、低对比面板与深色收尾。
- 克隆带有字体二进制，目录中未找到随附的完整授权文件。实现通过本机字体栈呈现，未分发克隆字体、图标或动效脚本。不同系统上的字形和字宽可能有细微差异。
- 页面沿用系统明暗偏好。公共 Header 在滚动时保持可见，使用半透明背景和模糊；登录入口和移动菜单按现有鉴权流程布置。
