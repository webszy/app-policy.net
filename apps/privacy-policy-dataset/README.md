# App Legal Dataset

在 pnpm workspace 中增量维护的 Node.js 24 / TypeScript CLI。Nuxt 在同级的 `apps/web`。采集器将开发者允许留存的协议转换为本地 Markdown，记录 App 的地区数据、榜单排名、每个来源的历史版本和权限。Phase 1.1 的验收数据在 `samples/phase-1.1/`。[数据来源验证](../../docs/source-verification.md) · [真实样本报告](samples/phase-1.1/reports/collection-summary.md)

## 运行与复核

Phase 1.2 的样本涵盖 6 个真实 App、7 条地区记录。仓库包含样本输入、来源许可清单和逐页对照报告。正文、地区索引及任务日志保存在采集机器的 `samples/phase-1.2/data/`。Codex 可通过 stdin JSONL 或 `--input` 单个 JSON 调用工具。新检出后可用 `init` 导入随包元数据，再用 `next` 取得首项任务。在已有样本数据的机器上，以下命令还可复核正文和地区关联。[工作流与工具输入](AGENT_WORKFLOW.md) · [阶段审查与真实对照](samples/phase-1.2/VERIFICATION.md) · [Extraction Plan JSON Schema](schema/extraction-plan.json)

```sh
echo '{"tool":"schema"}' | pnpm -s collector:agent --samples
echo '{"tool":"next"}' | pnpm -s collector:agent --samples
sample=apps/privacy-policy-dataset/samples/phase-1.2
pnpm collector:validate --data "$sample/data" --rights "$sample/rights.json"
pnpm collector:validate --data "$sample/data" --reports "$sample/reports" --rights "$sample/rights.json" --compare-source --dns public-doh
```

在仓库根目录运行 `pnpm install --frozen-lockfile`。下列命令复核 Phase 1.1。传统 `sample` 从随包清单读取至多 5 个不同的 App，默认复用已完成的地区记录。传统 CLI 的 `--samples` 指向 Phase 1.1，Agent CLI 的 `--samples` 指向 Phase 1.2。

```sh
pnpm collector:charts --storefront us --chart top-free --category all-apps
pnpm collector:sample --dry-run
pnpm collector:sample
pnpm collector:validate --samples
pnpm collector:validate --samples --compare-source
pnpm collector:stats --samples
```

`--compare-source` 按地区重新核验许可和原文，检查正文哈希、标题、日期及可见文字块，写入 `reports/source-comparison.json`。本机 DNS 返回保留地址时可显式使用 `--dns public-doh`。它对经审阅的目的地验证公网 DNS 并固定实际连接地址。`--browser` 启用有独立授权的动态页面渲染，需要本机 Chrome。

## 正式榜单命令

在仓库根目录使用当前已登录的 `codex`。正式连续采集按已配置的 US、CN 免费和付费榜顺序运行。Apple RSS 总榜按已审阅的内部发现用途请求快照。分类榜和 Kids 可单独导入有地区、来源口径及留存依据的快照。取得真实排名后即可处理相应地区任务。每次只派发一个 Codex 回合，运行可跨多个榜单。

```sh
pnpm collector:budget
pnpm collector:agent --next
pnpm collector:agent --until-remaining 30
pnpm collector:agent --resume --until-remaining 30
```

`--next` 最多处理一条 App 地区记录。`--until-remaining` 指定要保留的百分比，默认再加 5 个百分点。以上示例在最低相关窗口剩余 ≤35% 时停止。`--resume` 重新读取账户额度并使用原榜单快照。JSON 运行报告的 `stop_reason`、`resume_position` 和 `charts_without_rankings` 说明下一步可以从哪里继续。退出码 0 表示完成，2 表示有暂停原因，1 表示命令未能启动。[额度窗口、报告口径与恢复](AGENT_WORKFLOW.md#额度守卫与正式队列) · [真实账户及正式队列验收](reports/budget/VERIFICATION.md)

| 根命令 | 操作 |
| --- | --- |
| `collector:charts` 或 `collector:discover` | 查看配置中的任务及当前状态。 |
| `collector:search --keyword TEXT --by app --storefront us --limit 5` | 单次关键词发现。`--by developer` 按开发者名查询。输出来源、查询、时间及地区，`chart_id` 和 `rank` 为 `null`。当前 robots 规则限制访问。 |
| `collector:import --kind apps --input FILE` | 导入合法来源的地区元数据和已知 URL。 |
| `collector:import --kind chart --input FILE` | 按原排名导入已获授权的榜单快照。 |
| `collector:run --next` | 在队列顺序中执行下一个待处理或中断的榜单。 |
| `collector:run --next --agent` | 准备单份榜单及地区元数据，随快照记录来源设备范围。随后在 `collector:agent --chart` 逐 App 工作，`finish` 更新原榜检查点。 |
| `collector:retry --next --agent` | 在原榜上重新打开未解决的地区任务，保留审核历史和重试计数。 |
| `collector:run --all` | 逐榜执行所选范围内的全部待处理任务。 |
| `collector:run --storefront cn --chart top-paid --category 6002 --limit 100` | 选择地区、榜型和范围。`--force` 对已结束的榜单请求新快照。 |
| `collector:fetch` | 处理导入后尚未完成的 App 地区记录。 |
| `collector:resume` | 恢复进行中的榜单和未完成的地区记录。 |
| `collector:retry` | 在原快照上重试失败、部分完成或受限的任务，优先复用已保存正文。 |
| `collector:refresh` | 重新获取已有协议，各地区独立检查内容变化。 |
| `collector:stats` | 写入全局 JSON 和 Markdown 汇总。 |
| `collector:validate` | 检查正文、Front Matter、引用、来源、版本和索引。`--repair` 可从权威文件重建派生索引。 |

`config/storefronts.json`、`charts.json`、`categories.json`、`collector.json` 控制队列和采集参数。地区顺序 US、CN，每区先免费后付费，每组先总榜后分类。每榜最多前 100 个位置，短榜按实收录，重复或失败保留原排名。`--concurrency` 只控制同一榜内地区记录的并发度，榜单并发恒为 1。`--max-depth` 默认 2，`--max-pages` 默认 10。`--dry-run` 仅预览。用 `--config DIR` 选择另一套配置，`--data DIR`、`--reports DIR` 独立选择输出目录。输入与输出路径相对调用者目录解析。

## 来源授权和导入格式

Apple Marketing Tools RSS v2 是美中免费和付费总榜的主来源。iTunes Lookup 按 `app_id + storefront` 补充地区元数据，失败时保留 RSS 的名称、开发者、分类、商店 URL 和原排名。`seller_website_url` 来自卖方提供的 `sellerUrl`，可供网站发现。`developer_store_url` 来自 `artistViewUrl`。`supported_devices` 记录单个 App 的兼容性。iTunes Search 是补充发现入口，共用软件字段映射、进程内短时缓存、主机限流和重试。实测结果见[来源核验](../../docs/source-verification.md)。

`config/collector.json` 的 `source_policies` 按用途记录访问、App 发现、元数据留存、网站探索、正文留存和公开发布的决定、证据与限制。每类接口的配置覆盖适用的 storefront 和榜型。`allowed` 允许对应操作，`conditional` 只执行已实现的限制条件。`unverified`、`needs_review`、`restricted` 和 `unavailable` 保留各自原因。旧配置的 `source_approvals` 仍可提供内部元数据依据。已配置的新来源策略优先。

RSS 和 Lookup 的 `discovery_fields` 只落盘本地目录映射、原始位置、必要的地区字段和已标明出处的链接。用于归类的描述仅在内存中解析。完整描述、图像和原始响应不进入该范围。`metadata_uses` 记录每个来源的依据和范围，独立授权导入继续记录 `rights_evidence`。Search 留存待核实，结果只作即时线索。公开访问、整份协议留存及再分发各自需要对应依据。

网站访问依据支持精确 `url`、明确审阅的 `scope: "path_prefix"` 或 `scope: "origin"`。Agent 从现有元数据或已观察的链接进入这些范围。旧记录默认只覆盖精确 URL 及列出的跳转。跨域法律链接先作为候选，每跳实施访问、robots、公网 DNS 和地址检查。`--rights FILE` 中的 `allow_fetch` 和 `allow_retention` 分别控制读取和正文落盘，公开发布还需独立的 `publication.evidence`、`notice` 和署名。动态渲染沿用显式资源清单。

`collector:charts` 只读计算当前来源和队列状态。配置中的 108 项独立存在。四个总榜无快照时显示 `source_available / pending_snapshot`，有真实排名才进入 `ready`。100 个旧分类 RSS 当前受 robots 限制，4 个 Kids 榜等待独立导入。旧权限阻塞按本次来源决策重新计算。相同审阅依据下已知的持久拒绝会保留，来源策略更新或出现获准快照后重新评估。

App JSON 使用对象数组，JSONL 每行一个对象。`metadata` 至少包含字符串 `app_id`、`platform: "ios"`、`storefront`、`app_name` 和 `source_url`。`rights_evidence` 指明元数据来源许可。可填写 `links`、`metadata_evidence` 和 `document_language`。样本清单是可以直接导入的实例。CSV 支持扁平字段；数组及嵌套字段使用 JSON 编码，CSV 层照常转义引号。[两个真实 App 的输入](samples/phase-1.1/apps.json)

榜单设备字段 `requested_device` 表示目标设备，旧 `device` 仍兼容。`source_device_scope` 可为 `iphone`、`ipad`、`universal` 或 `unspecified`。新 RSS 快照记录 `unspecified` 和空设备证据。历史快照按原设备证据和原 ID 读取。榜单输入使用 `storefront`、`chart`、`category`、`device`、`source`、`source_url`、`rights_evidence`、`device_evidence`、`captured_at`、`limit` 和 `entries`。每个 entry 有从 1 连续递增的 `rank`、字符串 `app_id` 及可选地区 `metadata`。CSV/JSONL 也支持逐排名一行，重复填写同一快照表头并提供 `rank` 与 `app_id`。总榜写 `all-apps`，分类写 Apple genre ID，Kids 专榜写 `kids`。`source` 是提供方名称。有真实证据的第一方链接可从描述、官网、页脚、法律索引、支持页及隐私正文进入发现流程。商店、开发者官网、产品官网、支持及隐私选择分别建字段。[Schema](src/validators/legal.ts)

## 存储和恢复

| 路径 | 内容与键 |
| --- | --- |
| `data/charts/{storefront}/{chart}/{category}/{id}.json` | 不可变榜单快照，包括原排名、时间、来源、授权和设备证据。 |
| `data/apps/{app_id}/{storefront}.json` | 地区元数据、来源许可、链接发现记录、独立阶段状态、可重试问题和协议关系。 |
| `data/developers/{developer_id}.json` | 按有来源的 Apple 开发者 ID 聚合的地区名称、官网和 App 关联。 |
| `data/documents/{sha256}.md` | 去重正文，文件名使用 64 位小写十六进制哈希。UTF-8，正文以 LF 结尾。 |
| `data/indexes/*.jsonl` | `apps`、`app-storefronts`、`chart-apps`、`developers`、`documents`、`document-sources`、`document-versions`、`app-documents`、`failed`、`needs-review`。 |
| `data/state/` | 单写者锁保护下的任务检查点、可重放事务和索引重建标记。 |
| `data/state/checkpoint.json` | 逐 App 原子更新的榜单位置、在途阶段、批次计数、全局统计、真实额度与修复记录。 |
| `data/state/runs.jsonl` | 按运行 UUID 去重的历史报告。中断回补及再次恢复共用该 UUID。 |
| `PROGRESS.md` | 自动生成的 US、CN 全部榜单进度、最后和下一个 App、最近运行及停止原因。 |
| `reports/` | `collection-summary.{json,md}` 及 `charts/` 下的逐快照结果。 |

App 唯一键是平台和 App ID。名称、价格、描述、评分以及 URL 均保存在地区记录中。缺失字段使用 `null`。同一精确来源按地区请求，并发送对应 `Accept-Language`。仅相同 Markdown 正文字节共用一份文件。Front Matter 只包含文档级字段，`included_types` 记录组合文档的组成，原文无标题时 `title` 为 `null`。版本序列按地区记录、来源 URL 与可拆分的部分维护，回到旧内容也增加版本，历史正文仍可引用。Apple Standard EULA 用共享 URL 关联。有效凭据、Cookie 及签名 URL 不得进入数据集。

每个正文和完成的 App 都提交到磁盘。进程中断后 `resume` 重放事务并按原快照继续。`failed.jsonl` 含失败、受限及不支持的任务；`needs-review.jsonl` 含待核验及受限记录。覆盖率的分子和分母直接保存在报告，零分母的百分比为 `null`。采集成果仅供本地内部研究。

正式恢复命令为 `pnpm collector:agent --resume --until-remaining 30`。十个已结算地区或十份新增去重正文触发一次完整核验和额度检查。保留 30% 额度，默认提前 5 个百分点停止派发。触及 30% 或额度未知时，采集器将允许共享的进度提交到隔离工作树，推送到 `codex/collection-progress`。推送失败时本地保留提交和重试记录。试验用 `--data DIR` 可把进度与 Git 发布隔离。完整恢复使用原本地数据目录。[实时进度](PROGRESS.md) · [采集与发布规则](AGENTS.md)

## 旧版隐私语料

此前的隐私协议格式与历史统计使用 `privacy:*` 根命令。旧的 `data/policies`、三个顶层 JSONL 和 `reports/COLLECTION.md` 保存原有批次；法律语料的地区索引仅使用 `data/indexes/`。

### 隐私协议专用命令

本地 CLI，将开发者经许可公开的隐私协议保存为可追溯、可增量更新的 Markdown。依赖在 monorepo 根目录以 `pnpm install --frozen-lockfile` 安装。Node.js 版本要求与根工作区一致。

### 运行旧版采集器

在仓库根目录执行以下命令。默认数据目录为本包的 `data/`。

```sh
pnpm privacy:discover --source catalog --dry-run
pnpm privacy:discover --source catalog
pnpm privacy:fetch --resume --limit 10 --concurrency 2
pnpm privacy:retry
pnpm privacy:validate
pnpm privacy:stats
```

`pnpm privacy:validate --compare-source` 会重新核验许可证、获取当前原文、比对正文哈希，并用另一套解析器对照标题、段落、列表、表格和法律声明，逐网址写入 `reports/quality.json`。源文变动或发现缺失时返回非零退出码。动态页面可同时传入 `--browser`。本批的实际结果见[采集报告](reports/COLLECTION.md)。

`discover` 默认读取已审阅的开发者清单。`import --input /absolute/path/apps.csv` 和 `import --input /absolute/path/apps.jsonl` 从本地导入。`fetch` 默认重新检查选中的 URL，正文变化时创建新版本。`--resume` 继续未完成的 URL，已采集的地址可直接关联新导入的 App。`retry` 只处理失败、未支持或待审核记录，成功后移出 `failed.jsonl`。`stats` 把完整统计写入 `reports/stats.json`，可用 `--report` 指定另一个文件。`--data` 可将试运行与正式数据分开。

`--source`、`--storefront`、`--category`、`--keyword` 和 `--limit` 筛选输入。发现和导入的限额按记录计算，采集的限额按去重后的 URL 计算。分类可匹配来源分类或已审核的业务标签。`--concurrency` 为 1–12，单主机还受独立的间隔和 robots 限制。`--dry-run` 只预览，不访问远端或持久化。默认使用系统 DNS；提供合成 DNS 地址的网络可显式使用 `--dns public-doh`，通过固定公网地址的 Google DNS-over-HTTPS 验证 A/AAAA，并把 HTTP 连接固定到验证过的公网 IP。

## 旧版 `privacy:*` 来源及许可

| 来源 | 本阶段处理 |
| --- | --- |
| 开发者清单 `catalog` | 关联来自开发者 README、产品资料或政策本身。商店链接原样保留。完整正文使用审核过、带有许可证的第一方文件。对应证据在 `sources/catalog.jsonl`、`sources/rights.json` 和 `sources/licenses/`。 |
| Apple iTunes Search | 提供关键词、国家或地区及 `software` 实体搜索。官方文档列出的限制约为每分钟 20 次。本工具单主机间隔至少 3.2 秒，最多请求 200 条。`sellerUrl` 仅作开发者网站，隐私 URL 留空。自动发现默认关闭，启用须有适用于当前元数据用途的授权。 |
| Apple 官方 RSS | 接口提供按地区的免费 App 榜单，元数据以实际返回字段为准，筛选为本地匹配。营销工具的公开可用性不足以证明允许留存第三方政策。默认关闭。 |
| 第三方数据服务 | Appfigures 的公开条款限制自动脚本采集。有独立授权时，可用 `collector:import --source <来源名> --input <文件>` 导入合同覆盖的 CSV 或 JSONL。 |
| 手工 URL | 可单独登记、补充元数据，再走同一授权和 robots 检查。开发者网站和 App Store Connect 的商店隐私字段具有不同含义。 |

[Apple Search API 参数、限额和条款](https://performance-partners.apple.com/search-api) · [Apple RSS Builder](https://rss.marketingtools.apple.com/) · [美国区免费应用榜 JSON](https://rss.marketingtools.apple.com/api/v2/us/apps/top-free/10/apps.json) · [App Store Connect 隐私字段](https://developer.apple.com/help/app-store-connect/reference/app-information/app-privacy/) · [Appfigures 使用条款](https://appfigures.com/terms) · [GitHub 可接受使用政策](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies)

`--source-approvals` 接受 JSON 数组。每个元素包含 `source`（`apple-search` 或 `apple-rss`）、`evidence`、`reviewed_at` 以及 `allow_internal_metadata: true`。只有合同或其他授权确实覆盖当前用途时才填写。Apple Search 需要 `--keyword`。`AI Apps` 是业务标签。

`--rights` 指定另一个许可清单，格式与 `sources/rights.json` 相同。每条许可只覆盖一个精确的政策 URL。`evidence`、`access_terms`、`attribution`、`license` 和 `reviewed_at` 标明留存依据、访问条款、署名及审阅日期。`allow_fetch` 和 `allow_retention` 都须为 `true`。`redirects` 逐一列出经审阅的跳转目的地。`license_check` 可固定当前许可证文件的 SHA-256，许可证变化会暂停采集。`document_base_url` 可使用开发者给出的发布地址解析源码中的相对链接。

## 文件与索引

| 路径 | 内容 |
| --- | --- |
| `data/apps.jsonl` | 每个应用一条记录。保存导入来源、商店和开发者元数据、政策版本关联。按平台和 App ID 合并；缺少 ID 时使用商店链接或已有元数据建立内部键。 |
| `data/policies.jsonl` | 每个政策 URL 的每个版本一行。含请求与最终地址、采集时间、完整正文 SHA-256、文件路径、语言、生效日期和许可。 |
| `data/policies/<分类>/` | UTF-8 Markdown，文件名为 `{platform}-{appId}-{正文哈希前20位}.md`。路径片段经过清理，未知分类使用 `uncategorized`。缺少平台或 ID 时文件名使用内部占位，Front Matter 对应字段仍为 `null`。 |
| `data/failed.jsonl` | 每个未完成 URL 一行，含原因、状态、尝试次数及最近尝试时间。打印和持久化的错误仅使用受控原因码。 |
| `reports/` | 真实采集、质量核对和完整性统计。本地 `data/` 由 Git 忽略。 |

JSONL 每行可为只含 `privacy_policy_url` 的对象或 URL 字符串，也可提供 `app_id`、`app_name`、`platform`、`bundle_id`、`developer`、`category`、`storefront`、`app_store_url`、`developer_website`、`language`、`source_url`、`metadata_sources` 和 `topics`。`metadata_sources` 列出用于核对字段的商店页或开发者构建配置。CSV 第一行使用相同字段名，两个数组字段可用 `|` 分隔。`category` 记录来源声明的分类，`topics` 按产品实际用途标注，可多选。无证据的单值字段使用 `null`。`language` 描述协议正文，多语言原文用逗号分隔语言标签，例如 `en, zh-Hans`。`storefront` 只记录有地区证据的商店链接。

Front Matter 的字段为 `id`、`app_name`、`app_id`、`bundle_id`、`platform`、`developer`、`category`、`storefront`、`language`、`app_store_url`、`privacy_policy_url`、`resolved_url`、`effective_date`、`collected_at`、`content_hash`、`document_type` 和 `rights_status`。正文以一个 LF 结束，SHA-256 覆盖这些 UTF-8 字节。相同正文只存一份，Front Matter 描述首次采集的应用和来源，其他关联从 JSONL 读取。同一 URL 从 A 变为 B 后再回到 A，会产生三个版本、两份正文。`effective_date` 只从明确标记的生效日期读取。

每个 URL 完成后立即提交。单实例写锁和可重放的 `.pending.json` 协调不可变文档及三个 JSONL 索引。中断后重新运行会恢复已开始的提交。`validate` 检查 JSONL 结构、Front Matter、正文哈希、版本序列、应用关联、许可范围及孤立文件。`duplicate_policies` 计算当前已关联应用数减去它们引用的不同正文数，历史版本单独计数。

## 提取与动态页面

先用普通 HTTP 请求，每跳检查精确授权、robots（包括 `Crawl-delay`）、公网地址及证书。单响应上限 2 MiB，网络请求限时 15 秒，最多重试两次。429 和临时服务错误遵守退避；长时间的 `Retry-After` 留待后续运行。HTML 按语义主体和 Mozilla Readability 提取，由 Turndown 生成 Markdown。原生 Markdown 保留正文书写和围栏示例。PDF 和其他不支持的媒体记录为 `unsupported`。无法可靠区分政策、存在复杂表格或访问限制时记录为 `needs_review`。

需要动态渲染时，在精确授权记录列出 `browser_assets`，并附加 `--browser`。空数组仅允许原页内联逻辑。需要本机安装 Chrome。浏览器上下文隔离，允许的同源脚本或 JSON 资源均通过相同的受控 HTTP 通道读取，持久化内容只来自提取结果。

```sh
pnpm --filter privacy-policy-dataset test
COLLECTOR_TEST_BROWSER=1 pnpm --filter privacy-policy-dataset test
```
