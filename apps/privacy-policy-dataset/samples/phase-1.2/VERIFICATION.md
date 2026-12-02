# Phase 1.2 验收与提取质量对照

2026 年 12 月 2 日，对 6 个真实 App 的 7 条地区记录执行了 Codex 工具工作流。审阅的 9 个地区候选页面来自 7 个不同协议 URL，另检查了 BrewPing 的开发者 README。8 条地区来源通过核验并写入 6 份 Markdown。另 1 个页面是开发者标明的草稿。样本验收时，正式队列的 108 个任务全部为 `pending`，已启动 0 个。[输入清单](apps.json) · [精确来源许可](rights.json) · [逐来源复核](reports/source-comparison.json)

## 既有代码与 Phase 1.1 审查

检查了根及采集器的开发约定、README、工作区和包命令、配置、两套 CLI、全部采集器源码、Schema、真实样本、授权及原文比较报告。逐份读过 Ice Cubes 的英文隐私声明和使用条款，以及 BrewPing 的中英双语政策。通过原采集器的 `readPolicy`、网络检查和独立 Markdown 解析器重新请求 5 条地区来源。5/5 的类型、标题、日期和正文哈希匹配，181 个文字块中缺失 0 个。新复核结果写在本阶段目录。[Phase 1.1 基线](../phase-1.1/VERIFICATION.md) · [本次基线复核 JSON](reports/phase-1.1-source-check.json)

| 既有模块 | 本阶段使用方式 |
| --- | --- |
| `sources/import.ts`、`sources/apple/charts.ts`、`cli/queue.ts` | 复用地区导入、设备和来源许可、快照及原排名。单榜增加交给 Agent 的入口，并按已持久化的地区结果恢复。 |
| `model.ts`、`network.ts`、`collect.ts`、`render.ts` | 复用 URL 与凭据检查、逐跳授权、许可证 SHA-256、robots、公网地址固定、限流、退避及受限 Chrome。Agent 单次命令间保留域名退避期限。 |
| `discovery/links.ts`、`discovery/process.ts` | 复用元数据链接、地区身份、来源关系、显式 EULA 采用证据和问题状态。增加锚点上下文、快照内证据和适用范围判断。 |
| `extract.ts`、`extractor/legal.ts`、`quality.ts` | 复用解码、原生 Markdown 链接转换、Turndown 表格和列表、原文块对照。`extractLegal` 提供同页基线。新增的 Agent 工具提供有序块、选区执行和保存前核验。 |
| `storage/legal.ts`、`store.ts`、`validators/legal.ts` | 复用 App、Developer、Chart、Markdown、JSONL、Document Source、Document Version、地区关联和哈希去重。现有事务增加可选 Agent 检查点，旧事务仍可重放。 |

## 真实样本

| App / 地区 | 已保存的正文 | 其他结果与证据 |
| --- | --- | --- |
| Ice Cubes / US、CN | 英文隐私声明、英文 Terms of Use | 两地独立请求返回相同正文字节。隐私声明无标题。开发者使用条款的首段明确采用 Apple Standard EULA，记录两条共享引用。授权材料中未识别独立官网。 |
| BrewPing / US | 中英文隐私政策 | 从 README 的 `l27` 发现第一方 HTML。英语、初始隐藏的简体中文各有 18 节，保留两套联系段及末行。`b1` 是语言开关。首次查看 README 时敏感内容检查中止，发现视图改为屏蔽相关示例后取得链接。产品官网自动访问待核，使用条款及 EULA 受限。 |
| Tubeist / US | 英文隐私政策 | 正文为 `b5–b36` 加 `b40`。保留十个小节、删除操作列表、邮寄地址和版权/商标声明。分别识别产品入口、公司官网和 `Use & licence` 候选。三个目标均缺精确访问许可。 |
| CloudTape / US | 英文隐私政策 | `b5–b14` 包含标题、更新日期、四节正文和支持链接。静态 HTML 的 `main` 是英文，页面另有日语按钮、`data-i18n` 及外部脚本。日语渲染资源和产品官网缺少授权，地区 JSON 记录了两个受限项。 |
| Fabled / US | 英文隐私政策 | 第三块是作者引用的 Bungie API 条款。正文保留该链接，Fabled 自身的使用条款和 EULA 记录为本次未找到。 |
| xGRC / US | 待审核 | 第三块明确标注 `Draft`，最后一块的联系邮箱仍是占位符。留下源地址、内容哈希、证据块和审核原因，保存正文 0 份。 |

所有 7 条地区元数据均从已有第一方材料导入。5 个 App 有已验证隐私正文，其中 Ice Cubes 另有一份开发者使用条款。地区任务最终为 `verified` 3 条、`blocked` 3 条、`needs_review` 1 条、`failed` 0 条。受限地区的已验证文档均已持久化。6 份文件包括 5 份英文和 1 份中英双语。索引记录了 8 条来源、8 条初始版本、2 条 Apple 共享引用。样本中缺少可核实 Apple 开发者账户 ID，开发者实体索引为空。[地区输入与第一方证据](apps.json) · [来源地址与原文块对照](reports/source-comparison.json)

样本的 7 条来源许可覆盖访问和留存。采集机器的 `data/documents/` 存放已保存的 Markdown，`data/indexes/` 存放来源与版本关联，`data/state/agent-tasks/{app_id}/{storefront}.json` 可按输入清单中的地区身份查到提取计划和核验记录。公开仓库提供来源地址、比对结果及汇总统计。

## 同页对照

比较使用同一地区、同一受控响应及同一链接解析基址。传统列运行 Phase 1.1 法律采集器的 `extractLegal`。Agent 列由 Codex 审阅来源和 Markdown，再由确定性脚本独立检查选区文字、结构、链接和哈希。样本是按网页特征选取的，统计分母为本次 9 个候选地区页面。[逐页基线输出](reports/comparison.json) · [已保存原文的独立复核](reports/source-comparison.json)

| 候选地区页面 | 传统结果 | Agent 结果 |
| --- | --- | --- |
| Ice Cubes 两份协议 × 两区、BrewPing、Fabled，共 6 页 | 6/6 产生正文 | 6/6 和传统输出的正文 SHA-256 完全相同。类型一致，另记录了适用 App、语言边界及第三方引用。 |
| Tubeist、CloudTape，共 2 页 | 均返回 `non_legal_page`，未生成法律正文 | 核实标题前的营销语或品牌标签后，选入 33 块和 10 块，分别排除 7 块和 5 块。两份英文正文均完整保留联系部分。 |
| xGRC，1 页 | 返回 `privacy_policy` 正文 | 发布者的草稿标记与空缺联系字段触发审核。 |

独立新进程对入库的 8/8 条地区来源重新核验了许可证、实时快照身份、正文哈希和元数据。第二套解析器检查了 230 个原文块，缺失 0 个。这个计数包含列表项和表格单元等结构单元，与计划选择的块数口径不同。6 个去重文件都有 App 专属证据。按地区统计，已有隐私政策 URL 的 7 条记录中有 6 条取得已核验正文，已有使用条款 URL 的 2 条均取得正文。[汇总 Markdown](reports/collection-summary.md) · [统计 JSON 和分母](reports/collection-summary.json)

## 覆盖边界

实测覆盖普通 HTML、原生 Markdown、英文、中文、同页双语、App 专属协议、公司与产品官网的分别辨认、带导航及法律页脚的页面，以及初始隐藏但已存在于静态 DOM 的另一语言版本。全部获准全文来自第一方发布仓库。每个已发现的产品官网链接都注明了访问权限的核实结果。

本批缺少可核实的公司级通用协议、同页隐私与使用条款、独立的官方网站法律目录、独立中文单语协议、自定义 EULA，以及可获准执行 JS 后才出现正文的真实商业站点。CloudTape 的日语版本未加载。真实网页也未出现可核验的 `<details>` 附录。公司范围、多份/组合计划、目录发现、折叠表格及真实 Chrome 的动态渲染分别用临时测试夹具验证。夹具均不计入真实样本。

本阶段的 7 条协议许可与仓库既有许可记录逐项一致。既有许可清单中可执行浏览器资源的来源数为 0。页面访问和留存分别按精确 URL 核验，原始响应和渲染后的 DOM 仅在内存处理。[既有来源清单](../../sources/rights.json) · [Phase 1.1 许可](../phase-1.1/rights.json)

## 工程验收

| 检查 | 实际结果 |
| --- | --- |
| 工作区 `pnpm typecheck`、`pnpm lint`、`pnpm build` | 全部通过。Web 构建输出 CSS sourcemap 弃用、前端分包大小、Rollup 注释及 Wrangler 入口覆盖提示。 |
| `COLLECTOR_TEST_BROWSER=1 pnpm test` | 采集器 86/86，Web 7/7。覆盖单榜准备、断点恢复、跨地区去重、过期快照、来源权限、重叠选区、引用定义、验证重试和本机 Chrome 渲染。[Agent 回归测试](../../tests/agent.test.ts) |
| `pnpm dev`、构建后的 `pnpm preview` | 两种服务均通过 `apps/web/tests/public-routes.mjs`。公开页、健康检查、Dashboard 和编辑页登录跳转、私有 App 和文档 API 的匿名鉴权均符合预期。 |
| `collector:agent` 两种输入 | 在空临时目录通过 JSONL 执行 `schema`、`init`、`next`，载入 6 个 App、7 个地区任务。通过 `--input FILE` 重启工具并读取首个任务的元数据。 |
| 本地语料和正式队列 | 6 份正文的 SHA-256 均与文件名一致。8 份保存计划均有关联文件及十项核验记录。`collector:charts` 返回 108 个待处理任务，正式队列关联快照数为 0。 |

验证使用 Node.js 24.19.0 和 pnpm 11.25.0。本机复用工作区已安装的依赖，运行命令时临时设置了 `pnpm_config_verify_deps_before_run=false`。真实来源比对通过采集器的 `public-doh` 网络通道执行。

## 复核入口

在保有本地样本数据的机器上，从仓库根目录运行。第一条校验文件、计划、地区关联及索引，第二条重新请求已入库来源。第三条查看正式队列，可核对 108 个任务的状态。新检出可从随包输入初始化独立样本目录。[样本初始化](../../AGENT_WORKFLOW.md#从已有数据开始) · [正式单榜运行与恢复](../../AGENT_WORKFLOW.md#正式按榜运行)

```sh
sample=apps/privacy-policy-dataset/samples/phase-1.2
pnpm collector:validate --data "$sample/data" --rights "$sample/rights.json"
pnpm collector:validate --data "$sample/data" --reports "$sample/reports" --rights "$sample/rights.json" --compare-source --dns public-doh
pnpm collector:charts
```
