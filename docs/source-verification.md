# Apple 数据来源核验

2026 年 12 月 3 日（北京时间），使用 `pnpm collector:probe --dns public-doh` 检查四个小总榜、两个地区的同一 Lookup ID 和一次 `limit=1` 的开发者搜索。系统 DNS 下首次探测返回 `network_error`。使用仓库的公网 DNS 校验后取得下列结果。探测只写接口能力、字段名称及错误码。机器记录保留 UTC 时间和上一轮核验。[接口探测记录](source-probes.json)

| 来源 | 实际观测 | 当前用途与限制 |
| --- | --- | --- |
| Marketing Tools RSS v2 | US/CN 的免费和付费 `/10/apps.json` 均返回 HTTP 200，各 10 条。地区、feed URL、本地化榜型及地区商店链接通过校验。响应没有声明设备范围。 | 美中四个总榜的主要发现来源。数组位置给出排名，包括重复 ID。`/100/` 请求、短榜和错误响应由夹具覆盖，线上 Top 100 返回量待验证。 |
| iTunes Lookup | 同一个 ID 在 US/CN 各返回一条 `software`，商店 URL 与 ID、地区相符。两区有 `supportedDevices`、`sellerUrl`，币种分别为 USD、CNY。 | 主元数据来源，地区请求隔离。零结果只说明本地区查询无匹配；HTTP 410 与地区法律限制另记。Lookup 出错时保留 RSS 身份及原排名。 |
| iTunes Search | 一次美区开发者查询在 robots 阶段返回 `robots_disallowed`。通配规则 `Disallow: /search*` 覆盖该路径。 | 提供应用名和开发者名查询的 Adapter。默认策略记录该限制；字段映射、去重和无排名结果经 Mock 验证。 |
| 旧分类 RSS | 12 月 2 日美中免费、付费的 `genre=6002` 请求均在 robots 检查停止。12 月 3 日确认 `Disallow: /*/rss/*`，按已知限制跳过分类请求。 | 100 个分类任务保留，旧格式仅经夹具验证；可接收独立排名导入。 |
| Kids | 配置包含四个年龄专榜任务，等待独立的来源和排名证据。 | 已审阅的 JSON、JSONL 或 CSV 可按原排名导入。 |

接口访问依据分别来自 Apple 的 RSS 工具说明、按 ID 映射目录的 Lookup 文档及 Search 参数表。Search 和 Lookup 共用 iTunes 主机限流，默认最小间隔 3.2 秒，服从更长的 robots 和退避时间。相同 URL 的进行中请求合并，进程内响应缓存上限 64 项、最长 5 分钟，服从服务端更短期限和禁用缓存指令。[Marketing Tools](https://performance-partners.apple.com/tools) · [RSS Builder](https://rss.marketingtools.apple.com/) · [Lookup 示例](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/LookupExamples.html) · [Search API](https://performance-partners.apple.com/search-api) · [iTunes robots](https://itunes.apple.com/robots.txt)

## 榜型、排名与分类

v2 响应的行包含 `artistName`、`id`、`name`、`releaseDate`、`kind`、`artworkUrl100`、`genres` 和 `url`。12 月 2 日抽查时，美中免费榜首项分别与相应 iPhone 网页可见的首项相符。这是两个时间点的抽查，不能证明 RSS 的设备口径或整个 Top 100。队列保留原始排名，包括重复 App 占据的位置。导入附地区、榜型、分类、时间、原始排名及内部留存依据。`requested_device` 表示目标设备。`source_device_scope` 表示来源声明的 `iphone`、`ipad`、`universal` 或 `unspecified`，前三种需设备证据。历史格式的 `device: iphone` 和独立设备证据保留原快照身份和原排名。

配置中有 25 个一级 genre，包括 `6014` Games。此外收录了苹果在分类菜单中展示的 Kids 专榜，页面使用 `36?ageBandId=0`。采集器用 `kids` 表示该榜，只接收有来源证明的榜单导入。`36` 是应用总类。独立贴纸包是 iMessage 的分类，苹果说明它们在 iPhone 和 iPad App Store 的分类中不展示。Games 子分类和 Kids 年龄细分均不展开。完整配置有 2 个地区 × 2 个榜型 × 27 个范围，共 108 个待选任务。[分类配置](../apps/privacy-policy-dataset/config/categories.json) · [Apple 分类说明](https://developer.apple.com/app-store/categories/) · [Kids 官方榜](https://apps.apple.com/us/iphone/charts/36?ageBandId=0) · [Developer Tools](https://apps.apple.com/us/iphone/charts/6026) · [Graphics & Design](https://apps.apple.com/us/iphone/charts/6027)

## 元数据字段与授权

Lookup 的 `artistViewUrl` 是开发者商店主页，`sellerUrl` 是来源声明的卖方网站。`trackViewUrl` 是 App 商店页。样本返回描述、Bundle ID、开发者 ID、类别、语言、版本、价格和评分。响应没有独立的 Privacy Policy、Terms、EULA、隐私选择、技术支持、App 官网、subtitle、内购布尔字段。Apple 要求开发者在 App Store Connect 提供隐私链接，商店后台填写和公开 Lookup 返回是两个接口。描述内的链接可以有单独的发现记录。[完整字段记录](source-probes.json) · [App Store Connect 隐私字段](https://developer.apple.com/help/app-store-connect/reference/app-information/app-privacy/)

`config/collector.json` 的来源审阅属于项目对具体用途的判断。RSS 工具说明提供消费热门榜单的入口；Lookup 文档说明按 ID 创建目录映射。两者的 `conditional / discovery_fields` 仅覆盖内部工作所需的原排名、身份、名称、开发者、分类、兼容性、版本和来源链接。解析器可在内存中读取完整描述、价格和评分；默认本地发现记录仅保存列明的字段及描述中观察到的法律链接。当前证据不足以支持完整 Apple 响应长期归档、推广素材使用或公开复制榜单。Apple 接口的公开发布和第三方正文留存均为 `unverified`。[来源配置](../apps/privacy-policy-dataset/config/collector.json) · [美国媒体服务条款](https://www.apple.com/legal/internet-services/itunes/us/terms.html) · [中国大陆媒体服务条款](https://www.apple.com/legal/internet-services/itunes/cn/terms.html) · [Apple 网站使用条款](https://www.apple.com/legal/internet-services/terms/site.html)

网站归属由声明、已观察链接和页面证据核验。站点发现许可可覆盖审阅过的精确 URL、路径或 origin。禁止自动读取时记录原因，访问与留存分别决策。正文落盘仍需来源明确的 `allow_fetch`、`allow_retention` 和许可记录，公开分享另查 `publication` 证据和署名。

## 可用替代方式

- 导入开发者提供或已授权的 JSON、JSONL、CSV。正式分类榜必须给出该分类自己的榜单、排名及设备证据。只有总榜记录时，归入 `all-apps`。
- 产品方的 App Store Connect 导出或有合同授权的第三方导出可以补充地区字段。Apple 的组织元数据 API 文档列出 `privacyPolicyUrl`、`websiteUrl` 和 `supportURLForLanguage` 等扩展字段，需要相应账号、令牌及适用资格。本次未调用。EPF 可由有资格的合作方另行核对数据表、排名口径及使用授权。[组织元数据 API](https://developer.apple.com/documentation/devicemanagement/get-your-apps-metadata) · [Enterprise Partner Feed](https://performance-partners.apple.com/epf)
- 历史 Phase 1.1 的两个样本采用第一方仓库文件。Ice Cubes 的仓库包含 AGPL 许可、`PRIVACY.MD` 和 `TERMS.MD`。其美中商店说明均指向这两份开发者文件。BrewPing 的 MIT 仓库 README 给出美国商店与产品网站，`docs/privacy.html` 包含同页中英文正文。每次下载前核对许可证哈希；GitHub 上的文件许可和网站访问条款分别记录。BrewPing 产品网站的自动探索许可尚待审核。商店描述、图像、价格或评分没有从 Apple 批量复制进样本。[样本授权](../apps/privacy-policy-dataset/samples/phase-1.1/rights.json) · [Ice Cubes 开发者仓库](https://github.com/Dimillian/IceCubesApp) · [中文版商店记录](https://apps.apple.com/cn/app/ice-cubes-for-mastodon/id6444915884) · [BrewPing 开发者仓库](https://github.com/banmu123/BrewPing) · [GitHub 使用政策](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies)

Apple Standard EULA 只在来源明确引用时建立共享关系。Ice Cubes 在自己的 Terms of Use 首段明确说明适用 Apple Standard EULA，保留开发者条款与 Apple 引用两种关系。[开发者原文](https://github.com/Dimillian/IceCubesApp/blob/main/TERMS.MD) · [Apple Standard EULA](https://www.apple.com/legal/internet-services/itunes/dev/stdeula/)

正式采集另行启动。仓库根目录的 `pnpm collector:charts` 可只读核对状态，`pnpm collector:agent --resume --until-remaining 30` 用于后续获准的正式运行。重复接口诊断可执行 `pnpm collector:probe --dns public-doh`，默认输出到终端。已记载的 robots 限制优先于发起网络请求。

## 本次重构涉及的文件

下表的采集器路径相对于 `apps/privacy-policy-dataset/`。

| 范围 | 文件 |
| --- | --- |
| 来源准入与设备契约 | `config/collector.json`、`src/sources/policy.ts`、`src/validators/legal.ts` |
| Apple、导入及网络 | `src/sources/apple/charts.ts`、`src/sources.ts`、`src/sources/import.ts`、`src/sources/independent.ts`、`src/network.ts` |
| 队列与命令入口 | `src/agent/budget-queue.ts`、`src/agent/chart.ts`、`src/cli/agent.ts`、`src/cli/legal.ts`、`src/cli/queue.ts`、`src/cli/probe.ts` |
| 网站发现及正文读取 | `src/discovery/links.ts`、`src/discovery/process.ts`、`src/agent/discovery.ts`、`src/agent/workflow.ts`、`src/fetcher/legal.ts` |
| 来源标注、索引与报表 | `src/storage/legal.ts`、`src/reporting/summary.ts`、`src/agent/progress.ts`、`src/agent/progress-markdown.ts` |
| 临时目录回归测试 | `tests/apple-sources.test.ts`、`tests/legal.test.ts`、`tests/budget.test.ts`、`tests/agent.test.ts` |
| 采集器说明 | `README.md`、`AGENTS.md`、`AGENT_WORKFLOW.md` |
| 仓库根目录 | `package.json`、`AGENTS.md`、`README.md`、`docs/DEVELOPMENT.md`、`docs/source-verification.md`、`docs/source-probes.json` |
