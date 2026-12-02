# 隐私协议采集验收 · 2026-12-02

本批将 51 份不同的真实隐私协议保存为本地 Markdown，关联 53 个平台应用。首批 10 份逐项对照通过后，使用相同的采集和审核条件扩展。开发者的原文、语言和法律措辞保存在正文中，应用归属、许可和版本可以通过索引追溯。

## 采集结果

| 指标 | 数量 | 口径 |
| --- | ---: | --- |
| 登记应用 | 57 | iOS 33、macOS 5、Android 19，按平台和 App ID 区分 |
| 输入政策 URL | 55 | 规范化、去除重复后的地址 |
| 有效政策 URL | 51 | 已生成正文并通过实时源文核对 |
| 关联有效政策的应用 | 53 | Open Period & Cycle Tracker 和 SrednaBG 各有一个 iOS 和一个 Android 记录 |
| Markdown 正文 / 政策版本 | 51 / 51 | 以排除 Front Matter 的 UTF-8 正文计算 SHA-256 |
| 重复关联 | 2 | 上述两个跨平台产品各共用一个 URL 和一份正文 |
| 待审核 / 网络失败 / 不支持的格式 | 4 / 0 / 0 | 待审 URL 与有效正文分别登记 |
| 剩余普通续跑任务 | 0 | `collector:retry` 可重新处理待审记录 |

[应用索引](../data/apps.jsonl) · [政策与版本索引](../data/policies.jsonl) · [待审记录](../data/failed.jsonl) · [完整统计](stats.json)

## 语言、地区与分类

49 份正文为英文。BrewPing 和 Sudoku You 的另外 2 份正文同时包含英文和简体中文，两种语言均按原文保留。57 个应用中有 27 个具有美国商店链接证据，30 个的地区为 `null`。已关联有效正文的 53 个应用中，有 24 个具有美国区证据。无地区的 Apple 链接、F-Droid 及未指明地区的 Google Play 链接保留原有信息。

已核实的来源分类共 8 个应用，其中 Health & Fitness 2 个，Lifestyle、Medical、Music、Photo & Video、Productivity、Social Networking 各 1 个，另 49 个应用的 `category` 为 `null`。下表按有有效正文的**平台应用**统计编辑标签。同一个应用可进入多个主题，`AI Apps` 是业务标签。

| 优先主题 | 应用数 | 优先主题 | 应用数 |
| --- | ---: | --- | ---: |
| Utilities | 10 | Productivity | 12 |
| Photo & Video | 4 | Games | 3 |
| Health & Fitness | 6 | Finance | 1 |
| Education | 1 | Social Networking | 1 |
| Lifestyle | 6 | AI Apps | 10 |

## 正文与元数据核对

| 批次 | 逐 URL 回读匹配 | 对照的原文块 | 未匹配块 |
| --- | ---: | ---: | ---: |
| 首批验收 | 10 / 10 | 513 | 0 |
| 最终全集（含首批） | 51 / 51 | 2,268 | 0 |

每个 URL 都重新核验了许可证指纹，重新获取源文、计算规范化正文哈希，并用独立的 Markdown/HTML 解析器检查原文标题、段落、列表项、表格单元及法律声明的可见文本。匹配时忽略空白和标点。应用归属、正文边界及许可另行核对。[首批逐项结果](pilot.json) · [全量逐项结果](quality.json)

首批抽查覆盖了 Open Period & Cycle Tracker 的表格、BrewPing 的两套语言章节和生效日期、Cairn 的正文链接，以及 sudo sudoku 的章节编号和适用版本。应用 ID 读取自发布者提供的商店链接，部分 Bundle ID 另与主应用构建配置核对。已关联的 53 个应用均有 App ID，其中 37 个有 Bundle ID，28 个有开发者或产品网站。Markdown 中单列的更新时间保留为原文，只有明确的生效日期写入 `effective_date`。全量解析出的 97 处 Markdown 链接、图片或引用目标均为绝对地址。

扩展抽查确认 Cronica 和 md.too 的版权声明在 Markdown 中可见。ScarfGo 使用开发者指明的正式政策文件。Ice Cubes 的美国商店页直接指向开发者仓库中的政策，原文以三个段落开篇，Markdown 保留这一结构。[ScarfGo 政策来源](https://github.com/awizemann/scarf/blob/main/scarf/docs/PRIVACY_POLICY.md) · [Ice Cubes 美国商店页](https://apps.apple.com/us/app/ice-cubes-for-mastodon/id6444915884)

## 待审核来源

| 应用 | 原因 | 处理 |
| --- | --- | --- |
| xGRC | 开发者在文件中明确标为草稿，并要求补齐占位符 | 登记 `draft_or_template` |
| See Your Disk | 页面正文不足，无法确认实际隐私条款 | 登记 `insufficient_policy_evidence` |
| LM Mini | 文件针对社区发行版，单独指出商店版适用另一份政策 | 登记 `different_product_edition` |
| addy.io | 美国商店页指向开发者网站上的政策。初筛取得的仓库文件不同，网站版本的留存许可尚未核实 | 登记商店声明的地址及 `rights_not_reviewed` |

[开发者来源清单](../sources/catalog.jsonl) · [addy.io 美国商店页](https://apps.apple.com/us/app/addy-io/id6563138633)

## 许可与样本边界

本批通过人工审阅的开发者清单发现应用，采集对象是带许可证的第一方政策文件。每条授权记录包含精确地址、访问条款、署名、许可证证据和指纹。51 份有效正文对应 31 份 MIT、18 份 GPL-3.0、1 份 Apache-2.0、1 份 AGPL-3.0 记录，具体许可条件以归档原文为准。正文与 JSONL 保存在 Git 忽略的本地 `data/` 目录，供内部研究。[授权清单](../sources/rights.json) · [许可证副本](../sources/licenses/)

Apple Search、Apple RSS 和第三方服务的接口能力与限制见采集器说明。本批没有启用这些服务的自动发现。样本集中于提供公开源码、政策文件和可核验许可的开发者，美国商店与开源 Android 分发渠道均有收录。这个选样方式会低估闭源产品，Finance 和 Education 各只有一个有效应用。500 份是后续增量采集目标。[数据来源与使用条件](../README.md#来源及许可)

## 复验入口

在仓库根运行以下命令。本次联网复核使用 `public-doh`，因为本机系统 DNS 返回保留地址。采集器通过 HTTPS 验证公网解析结果、固定连接 IP，并对实际来源执行 robots 检查和单主机限流。

```sh
pnpm collector:validate
pnpm collector:fetch --resume --dry-run
pnpm collector:validate --compare-source --dns public-doh
pnpm collector:stats
```

重新发现同一清单时新增应用为 0。续跑计划和实际处理均为 0，三个 JSONL 索引与 51 份 Markdown 逐字节一致。另一次完整刷新处理了全部 55 个输入 URL，复验后依然是 51 份正文、51 个版本。四条待审记录各自更新了尝试次数和时间。

| 工程验收 | 结果 |
| --- | --- |
| 工作区类型、Lint、测试与构建 | `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build` 均通过 |
| 采集器及动态页面 | 启用本机 Chrome 后，22 个 Vitest 用例全部通过，覆盖动态渲染回读、版本回退、同一政策的多应用关联、进程重启和索引写入的幂等性 |
| 原有 Nuxt 应用 | `pnpm dev` 和 `pnpm preview` 的公开页面、导航跳转、匿名 API 和健康检查通过。`pnpm test:ui` 的隔离浏览器及 D1 场景通过。真实 Clerk 账号登录未验证 |
