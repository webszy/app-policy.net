# Apple 数据来源验证 · 2026-12-02

验证目标为 US 和 CN 的 iPhone 免费榜、付费榜、一级分类，以及单个 App 的地区元数据。本次只向总榜 API 请求每榜 10 条，向两个 storefront 的 Lookup 各请求同一个 ID。探测程序只在内存解析响应，其中的排名和应用没有导入语料库。请求时间、精确 URL、返回字段、实际条数及拒绝原因见[机器记录](source-probes.json)。

| 来源 | 本次实际结果 | 采集器处理 |
| --- | --- | --- |
| Apple Marketing Tools RSS v2 | US/CN × `top-free`/`top-paid` 四个 `/10/apps.json` 均返回 HTTP 200 和 10 条；`feed.country`、`feed.id`、本地化榜名、App 商店 URL 的地区经过解析器验证。数组顺序给出位置，行内没有 rank、设备或分类榜标识。 | 能解析官方 App 总榜。默认关闭。启用 iPhone 任务还需来源使用许可和设备范围证据。此次未向 `/100/` 地址发出请求。 |
| 旧 iTunes RSS 分类接口 | `topfreeapplications`、`toppaidapplications` 在 US/CN 的 `genre=6002` 都被该域 robots 拒绝。请求停在 robots 检查。`ws/genres?id=36` 同样受限。 | 未实测响应格式或可用条数。旧格式解析器仅经夹具验证，即使配置授权仍执行 robots 检查。 |
| iPhone 分类榜网页 | 美中官方页面有 iPhone 平台入口、免费/付费切换和排名，工具类 URL 使用 `6002`。另核对 `6021`、`6026`、`6027` 及 Kids 的呈现方式。 | 用于核对榜单定义和 ID。这次没有从网页采集排名、跟进榜上 App 或调用网页内部接口。 |
| iTunes Lookup | ID `6444915884` 在两区各返回 1 个 `software` 结果，track ID 与请求匹配，商店链接分别为 `/us/`、`/cn/`，币种分别为 USD、CNY。 | 可按地区映射，在获得覆盖内部元数据留存的授权后启用 `apple-lookup`。探测只保存字段能力。 |
| iTunes Search | 官方文档支持国家、媒体、软件实体及关键词搜索；Search 与 ID Lookup 属于同一 API 家族。Apple 给出的近似限额为每分钟 20 次，可调整。 | 榜单任务只用 ID 查询。旧关键词入口保留在 `privacy:discover`，本阶段没有调用关键词搜索。 |

[RSS Builder](https://rss.marketingtools.apple.com/) · [美国 iPhone 榜单](https://apps.apple.com/us/iphone/charts) · [中国大陆 iPhone 榜单](https://apps.apple.com/cn/iphone/charts) · [美区工具榜](https://apps.apple.com/us/iphone/charts/6002) · [中国区付费工具榜](https://apps.apple.com/cn/iphone/charts/6002?chart=top-paid) · [Apple Search API 文档](https://performance-partners.apple.com/search-api) · [iTunes robots](https://itunes.apple.com/robots.txt)

## 榜型、排名与分类

v2 响应的行包含 `artistName`、`id`、`name`、`releaseDate`、`kind`、`artworkUrl100`、`genres` 和 `url`。本次对照时，美中免费榜首项分别与相应 iPhone 网页可见的首项相符。这是两个时间点的抽查，不能证明 RSS 的设备口径或整个 Top 100。队列保留原始排名，包括重复 App 占据的位置。授权导入须明确商店地区、榜型、分类、iPhone、时间和排名，采集器核验这些字段并冻结快照。

配置中有 25 个一级 genre，包括 `6014` Games。此外收录了苹果在分类菜单中展示的 Kids 专榜，页面使用 `36?ageBandId=0`。采集器用 `kids` 表示该榜，只接收有来源证明的榜单导入。`36` 是应用总类。独立贴纸包是 iMessage 的分类，苹果说明它们在 iPhone 和 iPad App Store 的分类中不展示。Games 子分类和 Kids 年龄细分均不展开。完整配置有 2 个地区 × 2 个榜型 × 27 个范围，共 108 个待选任务。[分类配置](../apps/privacy-policy-dataset/config/categories.json) · [Apple 分类说明](https://developer.apple.com/app-store/categories/) · [Kids 官方榜](https://apps.apple.com/us/iphone/charts/36?ageBandId=0) · [Developer Tools](https://apps.apple.com/us/iphone/charts/6026) · [Graphics & Design](https://apps.apple.com/us/iphone/charts/6027)

## 元数据字段与授权

Lookup 的 `artistViewUrl` 是开发者商店主页，`sellerUrl` 是来源声明的卖方网站。`trackViewUrl` 是 App 商店页。样本返回描述、Bundle ID、开发者 ID、类别、语言、版本、价格和评分。响应没有独立的 Privacy Policy、Terms、EULA、隐私选择、技术支持、App 官网、subtitle、内购布尔字段。Apple 要求开发者在 App Store Connect 提供隐私链接，商店后台填写和公开 Lookup 返回是两个接口。描述内的链接可以有单独的发现记录。[完整字段记录](source-probes.json) · [App Store Connect 隐私字段](https://developer.apple.com/help/app-store-connect/reference/app-information/app-privacy/)

Apple Media Services 两地条款和 Apple 网站使用条款对复制、抓取和自动访问作出限制。Marketing Tools 与 Search 文档说明了营销展示、目录映射和促销素材用途。本项目没有获得这些来源用于内部榜单及目录批量留存的肯定授权，也没有发现可覆盖第三方协议正文的统一授权。Apple 适配器的许可列表默认为空。设备证据和元数据许可独立配置，开发者正文还需独立的访问与留存许可。[美国媒体服务条款](https://www.apple.com/legal/internet-services/itunes/us/terms.html) · [中国大陆媒体服务条款](https://www.apple.com/legal/internet-services/itunes/cn/terms.html) · [Apple 网站使用条款](https://www.apple.com/legal/internet-services/terms/site.html)

## 可用替代方式

- 导入开发者提供或已授权的 JSON、JSONL、CSV。正式分类榜必须给出该分类自己的榜单、排名及设备证据。只有总榜记录时，归入 `all-apps`。
- 产品方的 App Store Connect 导出或有合同授权的第三方导出可以补充地区字段。Apple 的组织元数据 API 文档列出 `privacyPolicyUrl`、`websiteUrl` 和 `supportURLForLanguage` 等扩展字段，需要相应账号、令牌及适用资格。本次未调用。EPF 可由有资格的合作方另行核对数据表、排名口径及使用授权。[组织元数据 API](https://developer.apple.com/documentation/devicemanagement/get-your-apps-metadata) · [Enterprise Partner Feed](https://performance-partners.apple.com/epf)
- 本次两个样本采用第一方仓库文件。Ice Cubes 的仓库包含 AGPL 许可、`PRIVACY.MD` 和 `TERMS.MD`。其美中商店说明均指向这两份开发者文件。BrewPing 的 MIT 仓库 README 给出美国商店与产品网站，`docs/privacy.html` 包含同页中英文正文。每次下载前核对许可证哈希；GitHub 上的文件许可和网站访问条款分别记录。BrewPing 产品网站的自动探索许可尚待审核。商店描述、图像、价格或评分没有从 Apple 批量复制进样本。[样本授权](../apps/privacy-policy-dataset/samples/phase-1.1/rights.json) · [Ice Cubes 开发者仓库](https://github.com/Dimillian/IceCubesApp) · [中文版商店记录](https://apps.apple.com/cn/app/ice-cubes-for-mastodon/id6444915884) · [BrewPing 开发者仓库](https://github.com/banmu123/BrewPing) · [GitHub 使用政策](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies)

Apple Standard EULA 只在来源明确引用时建立共享关系。Ice Cubes 在自己的 Terms of Use 首段明确说明适用 Apple Standard EULA，保留开发者条款与 Apple 引用两种关系。[开发者原文](https://github.com/Dimillian/IceCubesApp/blob/main/TERMS.MD) · [Apple Standard EULA](https://www.apple.com/legal/internet-services/itunes/dev/stdeula/)

在仓库根目录可用 `pnpm collector:probe --output docs/source-probes.json` 重做相同范围的能力探测。本次环境需要追加 `--dns public-doh` 获取可校验的公网地址。
