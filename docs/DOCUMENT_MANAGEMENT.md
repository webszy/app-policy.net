# 文档与草稿

在 Dashboard 打开 App，从 Documents 创建空文档。Privacy Policy 与 Terms of Service 在同一 App 各有一份，Custom Document 可重复创建。列表显示最后更新时间，支持改名、打开和确认删除。删除 App 前须先处理其文档。

## 私有 API

下表的相对路径均以 `/api/apps/:id/documents` 开头。成功响应使用项目既有 JSON 对象或数组约定，失败响应是 `{ "error": "CODE" }`。时间戳单位为 Unix 秒。写操作要求有效 Clerk 会话、同源 Origin，带请求体时使用 `application/json`。

| 方法 | 相对路径 | 输入 | 成功结果 |
| --- | --- | --- | --- |
| GET | 集合根路径 | — | 200，属于该 App 的文档摘要列表 |
| POST | 集合根路径 | `title`, `type` | 201，文档及其稳定 slug；同一批写入空草稿，初始 revision 为 0 |
| GET | `/:doc` | — | 200，文档元数据 |
| PATCH | `/:doc` | `title`、`theme` 至少一个 | 200，更新后的元数据 |
| DELETE | `/:doc` | — | 204，删除文档及其草稿 |
| GET | `/:doc/draft` | — | 200，`content`, `revision`, `updatedAt` |
| PUT | `/:doc/draft` | `content`, `revision` | 200，新的 `revision`, `updatedAt` |

`type` 取 `privacy-policy`、`terms-of-service` 或 `custom`。`theme` 取 `default`、`minimal` 或 `serif`。改标题保留 slug，改主题保留正文和 revision。`updatedAt` 在文档列表和详情中取元数据及草稿更新的较晚时间。

D1 唯一索引实施 App 内 slug 和标准文档类型约束。草稿以文档 ID 为主键。服务端写入条件同时校验 App、Owner 和文档 ID。保存草稿的同一条 UPDATE 还匹配旧 revision 并递增版本。跨 Owner 或 App 的文档请求返回 404。标准类型重复、App 含文档、草稿冲突分别返回 409 `DOCUMENT_TYPE_EXISTS`、`APP_HAS_DOCUMENTS`、`REVISION_CONFLICT`。输入无效返回 400 `INVALID_DOCUMENT`。

## 保存与恢复

编辑停止 1 秒后发起保存。每个打开的文档最多有一个进行中的请求。响应只确认请求中那一份文本和 revision，用户在等待期间新增的文字随后保存。失败可重试，浏览器恢复联网时会检查待保存内容。发生版本冲突时暂停自动写入，保留本地正文；从 More actions 导出副本，再刷新取得服务端草稿并手动合并。路由离开和浏览器关闭使用未保存警告。草稿仅在收到服务端成功响应后视为已保存，离线编辑暂存在当前标签页内存中。

文件在浏览器读取，扩展名为 `.md`、`.markdown` 或 `.txt`，编码为 UTF-8。文件及 API 正文上限均为 512 KiB。替换非空文档须确认。导出使用编辑器当前内容，文件名由标题生成。Preview 的预设主题单独持久化。
