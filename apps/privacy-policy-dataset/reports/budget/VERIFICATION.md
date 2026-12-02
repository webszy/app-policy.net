# Codex Budget Guard 与采集恢复验收

正式队列的三次启动均因 `chart_source_permission_unverified` 在领取首个地区前暂停，退出码为 2。恢复位置为美国 iPhone 免费总榜 `us.top-free.all-apps`，等待首份获准的冻结排名。各榜单的状态见[正式采集进度](../../PROGRESS.md)。

## 额度接口与停止条件

验收使用本机 `codex-cli 0.171.0-alpha.13.2`。从该版本的 `codex app-server generate-json-schema --out DIR` 输出核对了 `GetAccountRateLimitsResponse` 和 `AccountRateLimitsUpdatedNotification`。在 stdio 连接上实际读取了 `account/rateLimits/read`，从同一连接收到了 `account/rateLimits/updated` 通知。[OpenAI App Server 协议](https://developers.openai.com/codex/app-server/)

| 验证场景 | 观察结果 |
| --- | --- |
| 临时数据目录中提高保留阈值 | 守卫返回 `budget_threshold`，退出码 2，未领取地区。 |
| 多窗口、模型专用窗口与稀疏通知 | 自动化测试覆盖选择相关窗口、通知与读取竞争、个人消费限制、窗口过期和读取失败。 |
| 默认停止线 | 测试确认剩余恰好 35% 时暂停派发，达到 30% 或读数未知时保存进度并进入 Git 收尾。 |
| 停在提取或验证之后 | 重启后复用已落盘计划或已保存正文，继续结算原地区。 |

本机每轮运行的起止额度、窗口与重置时间保存在本地运行报告。阈值、缓冲与并发配置可在仓库中复核。[守卫配置](../../config/collector.json) · [额度与队列测试](../../tests/budget.test.ts)

## 榜单与持久化

104 个榜单待核实来源许可，另外 4 个 Kids 榜等待授权导入。此轮正式采集完成 0 个 App、0 条地区记录，新增 0 份隐私协议、0 份使用协议和 0 份 Markdown。重复、失败及待审核增量均为 0。未取得任何榜单快照，剩余地区总数未知。独立样本复核得到 6 个 App、7 条地区记录和 6 份去重 Markdown。[来源与队列配置](../../config/collector.json) · [Phase 1.2 样本验收](../../samples/phase-1.2/VERIFICATION.md)

独立 Node.js 进程从磁盘恢复后，检查点、运行账本及进度页在重复恢复前后逐字节相同。账本记录三个独立运行，进度页包含 US、CN 各 54 个榜单。测试覆盖第十个地区、第十份正文先于地区结算、重复排名、快照丢失或损坏、索引修复，以及最后一笔地区事务落盘后进程中断。

临时 bare Git 远端验证了公开字段筛选、正文分发许可和署名、保留工作区暂存内容，以及推送失败后复用原提交。独立核验了远端账本只在既有公开记录后追加本轮采集统计。[批次、恢复与发布测试](../../tests/budget.test.ts) · [文档批次与署名测试](../../tests/agent.test.ts)

## 工作区验证

验收环境为 Node.js 24.19.0 和 pnpm 11.25.0。`COLLECTOR_TEST_BROWSER=1 pnpm test` 通过采集器 133 项和 Web 7 项测试。`pnpm typecheck`、`pnpm lint`、`pnpm build` 均通过。`pnpm dev` 和构建后的 `pnpm preview` 均通过公开页、健康接口、登录跳转及私有 API 匿名鉴权检查。
