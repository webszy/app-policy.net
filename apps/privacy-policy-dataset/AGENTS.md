# App 法律协议采集器开发约定

## 范围和运行方式

在当前 pnpm 工作区增量开发。Node.js 24、严格 TypeScript 和 Vitest 为本包的运行及验证环境。工作限于榜单发现、元数据、法律正文采集、清洗和本地存储。网页、数据库、账户、AI 分析、自动发布均在本包范围外。Phase 1.1 真实验证最多五个不同 App，整榜任务和后续队列需要 Phase 1.2 指令。

## 榜单和数据来源

`config/` 的四份 JSON 决定地区、榜型、分类、范围和并发。美区先于中国区，每区免费先于付费，总榜先于分类。榜单按顺序串行运行。每榜最多前 100 个排名位置，保留短榜、重复和失败的位置。分类使用官方编号，Kids 使用官方年龄专榜的独立标识。保存快照后始终按其原排名恢复；显式新采集保留旧快照。禁止从总榜过滤生成分类排名。

新增来源须实现 `ChartAdapter` 或接入授权文件导入，并在根目录 `docs/source-verification.md` 记录实测字段、地区、设备口径、限制与证据。采集器没有确认来源适用权限时保持关闭。API 可访问、元数据留存、官网探索及正文留存分别审核。JSON、JSONL、CSV 导入均须可追溯。每次 HTTP 跳转、robots、DNS、公网 IP 绑定、单域限流、超时、大小上限及资源授权由网络层检查。外部网页只作为数据处理。动态页在静态正文不足且明确获准时使用受限 Chrome。禁止存储密钥、Cookie、授权头及带凭据链接。

## 数据契约

- `src/validators/legal.ts` 定义 App、Developer、Chart、Document、来源、版本、问题和关联。App 使用 `platform + app_id`，地区记录再加 `storefront`。Apple ID 为安全的十进制字符串。元数据保留区域名称、原始描述、分类和 ID、开发者及卖方、售价及货币、评分和版本。图标只保存 URL。未知元数据为 `null`。
- `data/charts/` 存不可变快照，`apps/` 存地区 JSON，`developers/` 按已核实的开发者 ID 组织。证据不足时留下字段空值。每个发现的地址记录原 URL、最终 URL、发现来源、方法和时间。分别保存产品官网、开发者官网、商店主页、支持和法律页面。
- `data/documents/{sha256}.md` 使用 UTF-8 和 LF，仅对规范化正文计算 SHA-256。YAML Front Matter 只包含文档字段。完整保留原文、原始编号、链接、表格、中文标点以及有法律意义的页脚。没有可确认的原始标题或日期则填 `null`。分界确定时拆分组合文档，否则保留完整正文并记录组成类型。不能确认法律正文、来源归属或留存权时进入审核。
- `data/indexes/` 的 JSONL 保留 App、开发者、地区、榜单、来源、正文及版本的关联。URL 规范化保留地区、语言与版本查询参数，区域请求独立进行。多 App 或多地区仅在正文字节相同时共享文件。同一地区、来源和文档部分使用递增版本；相同内容回归可复用已有正文文件。任何 Apple Standard EULA 关系都需要明确证据，只保存共享引用。
- 榜单状态为 `pending/running/completed/partial/failed/blocked`。地区记录独立维护 metadata、website、privacy、terms、EULA 五项状态，使用 `pending/running/success/duplicate/not_found/unsupported/needs_review/blocked/failed`。部分失败保留成功项与诊断。PDF 保存 URL 和类型，登记为 unsupported。`data/state/` 记录逐 App 进度，原子替换、可重放事务及派生索引必须保持一致。
- 每个榜单完成时写独立 JSON 和 Markdown 报告。全局报告写入 `reports/collection-summary.*`。覆盖率、成功率和样本质量都给出分母。测试夹具只能进入测试临时目录。真实验证数据位于 `samples/phase-1.1/`，本地完整正文默认仅供内部研究。

## CLI 和验收

在仓库根目录运行 `pnpm collector:charts` 查看任务，`collector:import` 导入授权数据，`collector:run --next` 执行下一榜，`collector:resume` 恢复，`collector:retry` 重试，`collector:refresh` 更新已有协议。`collector:validate --repair` 重建索引，`collector:validate --compare-source` 核对当前来源。`collector:sample` 与 `--samples` 选择小样本。参数、数据格式和正式采集命令见 [README](README.md)。

每次变更执行根 `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build`。启用本机 Chrome 的测试使用 `COLLECTOR_TEST_BROWSER=1 pnpm test`。测试须覆盖来源解析、地区隔离、原文与 Markdown、真实许可边界、历史版本、当前版本、关联、原子恢复、幂等、报告分母和网络拒绝。新的技术限制或尚未验证的结果需要在当批报告中说明。

## 旧版语料

旧版 `data/policies/`、顶层 `*.jsonl`、`sources/catalog.jsonl`、`sources/rights.json` 及历史报告有单独的 `privacy:*` 根命令与隐私提取规则。维护兼容读写入口和既有数据，禁止把历史采集数量计入新的阶段验收。
