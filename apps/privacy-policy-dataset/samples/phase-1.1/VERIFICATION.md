# Phase 1.1 验收 · 2026-12-02

在空的法律数据目录对两款真实 App 完成采集，写入 3 条地区记录、3 份 Markdown 和 5 条带来源的初始版本记录。Ice Cubes 分别按 US、CN 请求同一组来源，两地的正文各自相同。BrewPing 从已审阅的开发者 README 发现隐私地址，获取一份包含中英文原文的 HTML。该样本目录由最终采集器生成。正式榜单任务、排名记录和 Top 100 快照数量均为 0。[投入清单](apps.json) · [许可清单](rights.json) · [真实统计 JSON](reports/collection-summary.json)

| 样本 | App 地区 JSON | 实际保存的 Markdown |
| --- | --- | --- |
| Ice Cubes for Mastodon | [美国](data/apps/6444915884/us.json) · [中国大陆](data/apps/6444915884/cn.json) | [英文隐私声明](data/documents/25312b5f2b60950265d8e9506713b8af2fe08331bbde378f492b7449f77837ed.md) · [英文 Terms of Use](data/documents/9d7311283ed07ebda610439692775c4cc81938f1772eb8ab82dc03a5ac0cd195.md) |
| BrewPing | [美国](data/apps/6812269598/us.json) | [中英文隐私政策](data/documents/2f888daba0c9f3c21d45116d3edc73991378ffa27cb9a77754873959d7c4d147.md) |

## 正文和数据关系

- 来源复核为 5/5。Ice Cubes 的 3 个隐私原文块和 5 个使用条款原文块分别在两个地区核对，BrewPing 核对了 165 个原文块，合计 181 次，缺失 0。另一套 Markdown 解析器校验可见文字块，同时重新比对规范化正文 SHA-256、文档类型、标题和日期。Ice Cubes 的隐私文件直接以正文开始，Front Matter 的 `title` 为 `null`。[逐项对照](reports/source-comparison.json)
- 隐私 URL 覆盖 3/3，正文取得 3/3。使用协议 URL 覆盖 2/3，正文取得 2/2。收录 2 个英文文件、1 个中英双语文件。5 个来源与地区版本共用 3 份正文，另外记录 Apple Standard EULA 的 2 条地区引用。用户协议和自定义 EULA 的真实文件均为 0，相关识别与版本行为由夹具验证。[地区与文档关系](data/indexes/app-documents.jsonl) · [来源](data/indexes/document-sources.jsonl) · [版本](data/indexes/document-versions.jsonl)
- 旧隐私语料的 51 份文件另行通过 `privacy:validate`。按正文哈希比较，本次两份隐私正文也出现在旧批次，Ice Cubes 使用协议是本次唯一首次出现的正文字节。新目录的 3 份文件都经过本轮重新获取。
- BrewPing 产品官网 URL 覆盖 1/3，独立开发者官网覆盖 0/3。对 `www.commitbrew.com` 的自动探索许可待核实，保留一条 `website_permission_unverified`。开发者 README 的精确 URL 已获准用于链接发现。BrewPing 的 terms 与 EULA 状态为 `blocked`，样本中没有开发者账户 ID、已授权商店评分或官方分类数据的字段保持 `null`。因此本批开发者实体索引为空。失败 0，受限 1。[待审核记录](data/indexes/needs-review.jsonl)

## 实际验证

| 检查 | 结果 |
| --- | --- |
| `pnpm typecheck`、`pnpm lint`、`pnpm build` | 工作区全部通过。Nuxt 仍输出 CSS sourcemap 弃用、较大前端产物和 Wrangler 入口覆盖提示。 |
| `COLLECTOR_TEST_BROWSER=1 pnpm test` | 采集器 Vitest 48/48，包含两个真实本机 Chrome 降级用例；Web 原有测试 7/7。测试中的远端响应使用夹具。 |
| `pnpm dev` 与构建后的 `pnpm preview` | 两个环境分别通过仓库的公开页面、健康检查、Dashboard 跳转、私有 App 与 Document API 匿名鉴权烟测。服务已关闭。 |
| `pnpm collector:validate --samples` | App 2，地区 3，正文 3，快照 0。 |
| `pnpm collector:sample` 再次运行 | 比对 `data/` 下 16 个文件和 `reports/` 下 3 个文件的 SHA-256，19/19 字节一致。 |
| `pnpm collector:validate` | 正式法律数据集为 0 App、0 地区记录、0 Markdown、0 快照。 |
| `pnpm collector:run --next --dry-run` | 预览的第一个任务为 `us.top-free.all-apps`。108 个配置任务均未启动。 |

普通沙箱拒绝 Web 测试的本地监听和 Chrome 启动。完整测试在允许本机端口和 Chrome 的环境中复跑通过。采集器的传输限制在真实样本和启用浏览器的测试中均生效。样本没有执行真实网站的 JS 降级或触发真实协议变更；相关路径由自动化测试覆盖。

## 后续执行

`pnpm collector:validate --samples --compare-source --dns public-doh` 可重做原文复核。Phase 1.2 验收后可导入有授权且注明 iPhone 设备范围的榜单，再执行首个指定任务。

```sh
pnpm collector:import --kind chart --input /path/to/licensed-chart.json
pnpm collector:run --storefront us --chart top-free --category all-apps --limit 100
pnpm collector:resume
pnpm collector:stats
```

Apple RSS 和 Lookup 的批量元数据许可、RSS 设备范围、分类 RSS 的访问限制仍需按来源处理。详见[Apple 数据源验证](../../../../docs/source-verification.md)。
