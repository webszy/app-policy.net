# 编辑器架构

首版采用 Milkdown Crepe，以现成的块编辑、斜杠菜单、浮动工具栏和表格支持 WYSIWYG。`MarkdownEditor.vue` 是页面使用的唯一入口。具体实现位于 `apps/web/app/components/editor/implementations/MilkdownCrepeEditor.client.vue`。`CrepeBuilder` 显式装入 block-edit、toolbar、table、list-item、link-tooltip 和 placeholder，基础编辑器提供 history。样式按所用功能载入，Dashboard 编辑器跟随系统配色。

## 统一契约

| 接口 | 行为 |
| --- | --- |
| `modelValue: string`、`update:modelValue` | Vue 双向绑定 Markdown；外部载入和初始化安静完成 |
| `readonly?: boolean`、`placeholder?: string` | 控制是否可编辑及初始化时的空文档提示 |
| `ready`, `focus`, `blur`, `error` | 就绪、焦点和初始化错误通知 |
| `getMarkdown()` | 读取当前正文，包括监听器尚未上报的最后一次编辑 |
| `setMarkdown(text)` | 显式替换正文；调用方决定是否更新业务草稿 |
| `focus()` | 将焦点放到当前编辑面 |

初始化前读取返回待加载原文，写入更新待加载原文，聚焦为空操作。外层 `ClientOnly` 提供 SSR 边界；浏览器挂载后创建实例，卸载时销毁，创建期间离开也会在创建完成后释放实例。适配层使用官方 `markdownUpdated` 监听器，并在文档事务后的微任务中同步当前文本，以覆盖监听器防抖窗口。用编辑器文档快照识别回声及外部载入。保存响应只更新持久化基线，普通输入、主题和预览切换都复用当前编辑实例。

## 往返和替换

Markdown 字符串贯穿导入、v-model、API、D1 和导出。支持标题、段落、粗体、斜体、安全链接、有序及无序列表、引用、表格和 Unicode。首次编辑可能规范化列表标点、转义、表格空格和末尾换行。载入时先解析并序列化，再比较独立渲染器生成的内容。引用定义、图片、原始 HTML、被拒绝的链接节点或转换结果不一致时，显示原因提示并保留可编辑、可导出的 Markdown 源码。有些合法 Markdown 也会保守地进入源码模式。渲染结果比较用于发现结构及文本变化，法律条款仍须由作者审阅。

替换编辑器时实现 `apps/web/app/components/editor/types.ts` 中的 Props、Expose 和 Events，在统一入口更换具体实现并运行 `pnpm test`、`pnpm test:ui`。浏览器契约测试覆盖外部载入、回声抑制、只读、焦点、取值、组合输入、Undo/Redo 和提前卸载。Document 页面、自动保存、预览、数据库均只使用字符串或业务类型。

[Crepe 指南](https://milkdown.dev/docs/guide/using-crepe) · [Vue 集成](https://milkdown.dev/docs/recipes/vue) · [Crepe API](https://milkdown.dev/docs/api/crepe) · [FAQ](https://milkdown.dev/docs/guide/faq)
