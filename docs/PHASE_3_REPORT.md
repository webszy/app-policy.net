# Phase 3 验收报告

2026-12-02，本地开发与 Workers 预览环境。Phase 3 私有文档管理和草稿编辑已交付。真实 Clerk 会话及操作系统中文输入法仍待人工验收。

## 实现复核

| 项目 | 结果 |
| --- | --- |
| 既有实现 | 复用 Phase 1 的 Clerk 验证、请求级 D1 和 `private, no-store`，以及 Phase 2 的 App Owner、配额、详情页和同源写入检查。此前仅有 `users`、`apps` 和 Documents 占位。 |
| 文档管理 | App 详情内可创建、打开、改名、删除空白或已有草稿，列表显示最后更新；应用内两种标准文档各限一份，Custom 可多份。 |
| 编辑器架构 | `MarkdownEditor.vue` 暴露字符串 Props、事件及 focus/getMarkdown/setMarkdown。客户端适配器管理生命周期与回声抑制。 |
| Milkdown | 直接依赖为 `@milkdown/crepe`、`@milkdown/kit` 7.23.1 及独立预览使用的 `markdown-it` 15.0.3。采用 CrepeBuilder 选择块编辑、菜单、工具栏、链接、列表和表格。 |
| 数据库 | `0001_document_drafts.sql` 新增 documents 与 document_drafts、外键、唯一索引及类型/主题约束；D1 原子批处理创建文档及空草稿，删除文档级联删除其草稿。 |
| 私有 API | 文档集合 GET/POST、文档详情 GET/PATCH/DELETE、草稿 GET/PUT 共 7 个接口。完整输入及错误码见 [文档管理](DOCUMENT_MANAGEMENT.md)。 |
| 自动保存 | 1 秒防抖、串行写入、响应仅确认已发出的快照。服务端用 revision 条件更新。409 保留本地文字并停止续写，断网、失败、重试和离开提示均可在页面观察。 |
| Markdown 安全 | 预览独立解析及转义、链接白名单、图片替代文本、固定主题；编辑面限制节点、上传和剪贴板，转换不可靠时保留原文。见 [安全边界](MARKDOWN_SECURITY.md)。 |
| 可替换性 | 静态测试检查业务层的 vendor imports；浏览器使用公共契约测试载入、v-model、读写、只读、焦点、往返和销毁。替换步骤见 [编辑器架构](EDITOR_ARCHITECTURE.md)。 |

## 实际验收

| 检查 | 结果 | 覆盖内容 |
| --- | --- | --- |
| `pnpm db:migrate:local`、`pnpm db:status` | PASS | 在原有本地库应用 0001，确认无待执行迁移。隔离测试也从空库依次应用 0000 和 0001。 |
| `pnpm typecheck`、`pnpm lint` | PASS | 两项退出码均为 0。 |
| `pnpm test` | PASS | 7 项通过。包含原有 App 额度、账户与导航测试，以及正文边界、安全渲染、依赖隔离、跨 Owner、错误 App、重复标准类型、并发 revision 和关联删除。 |
| `pnpm build` | PASS | 生成 `cloudflare-module` 入口及 `.output/server/wrangler.json`。 |
| `pnpm test:ui` | PASS | 临时工作区、固定服务端测试身份、Chrome、本地 workerd 与 D1。保留 App 回归，并验证斜杠菜单、浮动粗体、中文组合输入事件、撤销重做、加载/卸载、主题、文件往返、即时导出、连续编辑、延迟中的新编辑、重试、断网恢复及双标签页冲突。 |
| 编辑与预览安全 | PASS | 浏览器检查图片文件粘贴及拖入、HTML 剪贴板的纯文本路径、编辑面链接点击、含原始 HTML/图片/危险链接文件的原文保留、受限资源请求数及预览 DOM。 |
| `pnpm dev` 与 `pnpm preview` 匿名路由 | PASS | 首页、认证入口、Health、七个文档接口的 401 和私有缓存头，以及嵌套编辑页的登录回跳路径。 |
| 开发模式登录后界面 | PASS（隔离身份） | `APP_POLICY_UI_DEV=1 pnpm test:ui` 对临时应用运行 Nuxt 开发服务、真实页面和本地 D1。 |
| 真实 Clerk 登录、退出、切换账户 | NOT TESTED | 当前项目未配置真实开发实例密钥。 |
| 系统中文输入法候选词及移动端软键盘 | NOT TESTED | Chrome CDP 组合输入、中文文本和持久化已自动化覆盖；真实输入法候选操作需在目标设备复核。 |

## 已知限制及 Phase 4 准备度

- 复杂引用或无法证明结构一致的内容会进入 Markdown 源码模式，仍支持编辑、保存及导出。视觉编辑可能规范化非语义性空格与标点。
- 离线恢复限于仍然打开的标签页。冲突需要导出本地副本后手动合并。
- 编辑器的客户端代码块触发 Vite 的 500 kB 提示；Nuxt/Nitro 和 Zod 还有构建警告。构建完成且已执行本地运行验证。
- 草稿和文档的所有权、稳定 slug、元数据及共享渲染器已可供 Phase 4 复用。下一阶段可从独立的 Published Version 迁移、显式发布草稿快照及稳定公开地址设计开始。真实认证与设备输入法保留为验收缺口。本次工作止于本地私有草稿。
