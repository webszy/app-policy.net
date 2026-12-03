# Markdown 安全边界

从文件、剪贴板和 D1 读取的文本均按不可信输入处理。`apps/web/shared/utils/markdown.ts` 是预览和未来公开页面应复用的渲染入口。markdown-it 以 `html: false` 解析，负责正文、代码和属性转义；图片规则只返回转义后的替代文本。链接仅允许显式 HTTP、HTTPS、mailto 和页内片段，拒绝控制字符及反斜线。渲染器配置由代码持有。`DocumentsPreview` 仅将这个入口生成的 HTML 交给 `v-html`。主题以三个枚举值映射到固定样式，独立于编辑器配色。

Crepe 从空编辑面启动。外部文本先解析检查节点、链接和往返结果，再挂入可视编辑器。新事务同样检查 HTML、图片节点及链接。编辑面截获链接的默认点击、剪贴板和外部拖入。粘贴只插入纯文本，附件输入被忽略，块内部拖动仍可用。默认 uploader 已替换为空结果，功能列表不加载图片、LaTeX 或 AI。遇到需保留的原始语法时使用 textarea，其值按文本处理。

Explore 阅读器使用同一解析器的 `renderDocumentMarkdown()`。每次载入文档时从同一组 Markdown token 生成目录和正文，标题 ID 使用固定 `section-` 前缀并在本文内消除冲突。正文的根标题从 H2 起排，根据原文层级推导子标题，最深到 H6。移动端目录选择后可将焦点移至对应标题。HTTP 和 HTTPS 正文链接在新标签页打开，带 `noopener noreferrer`。页内锚点在当前页打开。原始 HTML 仍作为转义文本输出。预览与公开阅读各有独立的回归测试。

私有页面和 API 使用 `private, no-store`。文档请求沿用 Clerk 服务端认证，写操作校验同源 Origin。服务端按会话身份及所属 App 约束读取和写入。浏览器持有当前草稿，手动导出的文件由用户保管。
