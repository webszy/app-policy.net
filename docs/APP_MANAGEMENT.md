# App 管理

`/dashboard` 列出当前账户的 App、用量和额度。卡片可打开详情，More Actions 提供改名和删除。`/dashboard/apps/:id` 的 Documents 显示文档空状态，Settings 提供重命名、复制只读 Public ID 和删除。删除对话框要求完整输入当前 App 名称。

## 数据归属与标识

每个 App 的 `user_id` 外键指向 `users.id`，其值为经过 Clerk 验证的用户身份。内部路由使用 `id`。`public_id` 独立生成随机 UUID，唯一索引保护其全局唯一性。所有变更接口均保留公开标识。创建时始终分配新标识。`name` 为显示名称，可重复。

`users.app_limit` 默认为 1。维护者可按开发文档的受控 SQL 将指定账户额度改为 20。额度变更不授予其他账户数据的访问权限。

## 私有 API

所有端点读取 Clerk 服务端 Session，响应采用 `private, no-store`。写请求要求同源 `Origin`，创建和改名使用 `Content-Type: application/json`。成功响应中的 App 包含 `id`、`publicId`、`name`、ISO 格式的 `createdAt` 和 `updatedAt`。

| 方法与路径 | 请求 | 成功响应 |
| --- | --- | --- |
| `GET /api/apps` | 无 | 200，`{ apps, quota }`。默认按最后更新时间降序，同秒用内部 ID 稳定排序 |
| `POST /api/apps` | `{ "name": "My App" }` | 201，创建的 App |
| `GET /api/apps/:id` | 无 | 200，当前 Owner 的 App |
| `PATCH /api/apps/:id` | `{ "name": "New name" }` | 200，更新后的 App |
| `DELETE /api/apps/:id` | 无 | 204，空响应 |

名称去除首尾空白后须为 1–100 个 Unicode 码点。创建与更新拒绝多余字段。读取、改名及删除均在数据库语句中同时匹配内部 ID 和 Owner。错误响应采用 `{ "error": "CODE" }`。

| HTTP | 错误码 | 含义 |
| --- | --- | --- |
| 400 | `INVALID_APP_NAME` | 输入字段、名称或 JSON 不符合要求 |
| 401 | `UNAUTHENTICATED` | 缺少有效会话 |
| 403 | `FORBIDDEN_ORIGIN` | 写请求缺少同源 Origin |
| 404 | `APP_NOT_FOUND` | 未找到本人的该 App |
| 409 | `APP_LIMIT_REACHED` | 当前额度无法创建 App |
| 503 | `APP_UNAVAILABLE` | 服务暂不可用 |

## 额度与删除

列表使用单次关联查询读取该用户的额度和 App，以同一数据库快照计算 `used`、`limit`、`remaining` 和 `canCreate`。创建使用参数化的单条 `INSERT … SELECT … WHERE … RETURNING`，D1 在同一写入语句中读取用户额度并统计该 Owner 的记录。没有插入行时返回 409。降低额度不触发删除，超额账户的剩余额度返回 0。

App 内有文档时删除返回 409 `APP_HAS_DOCUMENTS`。Owner 过滤、文档检查与外键共同保护关联数据。删除全部文档后可删除 App。详见 [文档管理](DOCUMENT_MANAGEMENT.md)。
