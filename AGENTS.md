# app-policy.net 开发约定

## Architecture

仓库采用 pnpm workspace。Nuxt 应用位于 `apps/web/`，下文的应用源码、测试、迁移和环境文件路径均相对此目录。开发与验证命令可从仓库根目录运行。

`apps/privacy-policy-dataset/` 是独立 Node.js 法律协议采集器。根命令 `collector:*` 操作其榜单、地区 JSON、许可正文和可恢复索引，`privacy:*` 操作旧版隐私数据。采集来源、自动访问与留存分别核实授权。Phase 1.2 的 Codex 样本验证最多十个真实 App，写入 `samples/phase-1.2/`。Phase 1.1 样本只读。获准的正式榜单使用 `pnpm collector:agent --resume --until-remaining 30` 串行处理。每个 App 地区任务受当前账户额度守卫保护，默认任一相关窗口剩余 ≤35% 或读数不明时暂停。[采集器开发约定](apps/privacy-policy-dataset/AGENTS.md)

使用 Nuxt 4、严格 TypeScript、pnpm、Cloudflare Workers、D1、Drizzle ORM 和 Clerk。样式使用 Tailwind CSS 4。输入校验使用 Zod，首版可视化编辑器使用 Milkdown Crepe。变更技术栈前须取得项目维护者同意。数据库、会话和密钥访问限于 `server/`。`app/` 和 `shared/` 不得导入服务端模块。

## 恢复正式采集

从仓库根目录执行 `pnpm collector:agent --resume --until-remaining 30`。每次启动读取两级 AGENTS.md、`apps/privacy-policy-dataset/data/state/checkpoint.json`、地区任务与索引，重放已落盘事务，核验冻结榜单和真实账户额度。美区先于中国区，每区依次处理以 iPhone 为目标的 Top Free、Top Paid 总榜及全部已配置分类，官方 RSS 总榜的来源设备范围记录为 `unspecified`，每榜前 100 个位置，短榜使用实际条数。一个榜单、一个 App 地区、一个模型回合串行执行，获准的队列可跨批次连续处理。

沿用冻结快照的原排名，优先继续在途地区的未完成步骤。发现、适用范围、原文选区与核验由 Codex 处理。脚本执行受授权的网络访问、原文转换、哈希校验、去重和原子保存。每份计划、成功正文和地区结果立即持久化。错误和待审核记录留在各自索引。按来源分别判断发现、内部字段留存和发布。专属设备排名需来源证据，普通 App 发现允许设备范围未知。受限来源及正文留存待核实的项目记录具体原因。

每完成一个 App 地区即更新检查点。累计新增 10 份去重 Markdown 或完成 10 个地区，以先达到者触发落盘、完整性检查、更新 `PROGRESS.md` 和真实额度读取，再重置两个批次计数。领取前、模型回合前后仍分别检查额度。最低有效窗口剩余 ≤35% 停止新派发，≤30% 或读数未知时完成收尾并发布可分享的进度。所有退出均写运行 UUID、起止额度、停止原因和恢复位置到 `data/state/runs.jsonl`。

额度收尾的 Git 提交使用隔离工作树，推送到当前 upstream 所在远端的 `codex/collection-progress` 分支。只提交本轮生成的公开进度及具有独立公开授权的新增正文和署名。原始地区任务、授权材料和工作区暂存内容保存在本地。Git 失败的回执随下次恢复重试。查看 `apps/privacy-policy-dataset/PROGRESS.md` 了解两区各榜状态。

账户读数、重置时间、窗口和模型用量历史只存本地。对外发布的 `runs.jsonl` 在该分支已公开的行后追加本轮的采集统计。

The editor implementation must remain replaceable. Markdown is the canonical document format. Business logic must not depend on vendor-specific editor APIs or document schemas.

编辑器依赖限于适配层。文档、预览和自动保存只使用 Markdown 字符串。所有草稿更新必须在同一次写入内匹配 Owner、App、Document 和 revision。

## Security

每个私有 API 都必须在服务端验证身份、权限和资源归属。页面中间件只承担导航职责。Markdown 生成的 HTML 必须先通过安全清理再输出，并限制危险链接和原始 HTML。生产密钥通过 Cloudflare Secrets 管理，禁止将密钥写入代码、日志、API 响应或客户端。管理员标识和权限判定仅在服务端处理。

## Data

Draft 与 Published Version 严格分离。只允许显式发布生成新版本，公开页面只读取已发布版本。为公开地址保留独立、不可变的 `public_id`，使 App 改名、调整主题或再次发布后地址保持稳定。所有数据库变更使用版本化 Migration。服务端执行 App 配额，普通用户最多 1 个，管理员最多 20 个。

## Scope

只实现当前阶段约定的功能。v0 范围外包括支付、订阅、团队协作、AI 生成和 App Transfer。完成阶段验收后停止，等待下一阶段指令。创建云资源和部署均须明确授权。

## Quality

每次修改后执行 `pnpm typecheck`、`pnpm lint` 和 `pnpm build`。运行时改动还需在 `pnpm dev` 和构建后的 `pnpm preview` 中复核受影响的路由。记录真实结果和失败原因，无法验证的项目标记为未验证。

## Documentation

重要目录、环境、构建或部署流程变更须同步更新 README.md 和 docs/DEVELOPMENT.md。新增配置同步维护 .env.example，示例值保持为空或使用明显的占位符。

## 身份与 D1

私有路由使用 `requireAuth(event)` 取得 Clerk 会话身份。只从当前请求的 `DB` 绑定创建 Drizzle 实例。修改 `server/db/schema.ts` 后生成并审阅迁移，默认在本地应用。主账号额度通过受控数据库操作维护；额度不会授予跨用户读取或写入权限。修改后还需执行 `pnpm test`。真实 Clerk 验收与隔离测试身份的结果分别记录。App 读写 SQL 必须检查当前 Owner，创建必须在同一数据库语句中检查额度并写入。App 管理界面改动后执行 `pnpm test:ui`。
