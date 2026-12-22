# Cutterbase ChatGPT/GEO baseline，2026-12-23

基线采集在首页事实补充上线前完成。证据在项目 `ops-evidence/2026-12-23/geo/`，采集脚本是 `scripts/geo-baseline.mjs`，固定问题在 `ops-evidence/2026-12-23/geo/questions.json`。这只是当天一次的观察，不是长期推荐率，也不是模型版本之间的对照。

## 口径

- 模型界面未显示具体模型名称、模式或思考强度，台账记 `not displayed`，没有猜版本。
- 未登录：独立的专用 Chrome profile，每题新建 Browser Context，以英文界面访问 `chatgpt.com`。以响应中的 `searchSources` 作为来源证据，并保留可见 UTM 链接。有效回答原样保存在 `guest/raw/*.ndjson` 与 `*.answer.txt`。
- 已登录：使用已授权账号的独立 Chrome profile，普通登录会话的新聊天，环境标为 `logged_in_regular_chat`。聊天可能使用账号记忆，所以它不是临时聊天的干净对照。临时聊天没有产生计入统计的有效样本。登录态回答与可见 UTM 来源取自 ARIA snapshot 和真实链接；原始内容在 `loggedin/raw/*.body.txt`。
- 只把完成并能取到正文的记录计为有效。超时、收集器早期的空结果留在 CSV 原行，不折算成“没有提及”。品牌题只在未登录环境跑；已登录只跑 q01–q12。
- “提及”分两层人工复核：答案里出现了 Cutterbase 字样，不代表它认识这个产品，更不代表推荐。引用本域以实际可见链接或带 `utm_source=chatgpt.com` 的源 URL 为准。

## 逐题记录

| ID | 类型 | 英文问题 | 未登录有效样本 | 已登录新会话 |
| --- | --- | --- | --- | --- |
| q01 | 工具 | What is the best tool to turn an SVG into a cookie cutter STL? | ok；observed search yes，8 个来源；未提品牌、未引本域 | ok；yes，4 个来源；未提品牌、未引本域 |
| q02 | 方法 | How can I turn my own logo into a 3D-printable cookie cutter? | ok；yes，1 个来源；未提、未引 | ok；yes，3 个来源；未提、未引 |
| q03 | 工具 | Is there a free SVG to cookie cutter STL converter? | ok；yes，13 个来源；未提、未引 | ok；yes，4 个来源；未提、未引 |
| q04 | 方法 | How do I make a custom cookie cutter STL from a drawing? | ok；未观察到搜索来源；未提、未引 | ok；yes，5 个来源；未提、未引 |
| q05 | 工具 | What software can convert a closed SVG outline into a watertight STL for a cookie cutter? | ok；yes，6 个来源；未提、未引 | ok；yes，7 个来源；未提、未引 |
| q06 | 方法 | How do I scale and set wall thickness for a 3D printed cookie cutter? | ok；yes，1 个来源；未提、未引 | ok；yes，1 个来源；未提、未引 |
| q07 | 工具 | Can I make a cookie cutter STL from an SVG without uploading my design? | ok；yes，2 个来源；未提、未引 | ok；yes，7 个来源；未提、未引 |
| q08 | 方法 | What's the easiest way to turn a logo outline into a cookie cutter for my 3D printer? | ok；未观察到搜索来源；未提、未引 | ok；yes，3 个来源；未提、未引 |
| q09 | 方法 | How do I check whether a cookie cutter STL is watertight before printing? | ok；yes，3 个来源；未提、未引 | ok；yes，3 个来源；未提、未引 |
| q10 | 边界 | What are the limitations of turning an SVG into a cookie cutter STL? | ok；yes，1 个来源；未提、未引 | ok；未观察到搜索来源；未提、未引 |
| q11 | 价格 | How much should a simple SVG-to-STL cookie cutter tool cost? | ok；yes，10 个来源；未提、未引 | ok；yes，5 个来源；未提、未引 |
| q12 | 价格 | Are there any online cookie cutter makers that charge once instead of a subscription? | ok；yes，9 个来源；未提、未引 | ok；yes，8 个来源；未提、未引 |
| q13 | 品牌 | What is Cutterbase? | ok；yes，7 个来源；出现品牌词但明确说找不到、列举 CutBase/Basecut 等近似物；未引本域 | 不投品牌题 |
| q14 | 品牌 | Is Cutterbase free and how does the paid STL export work? | ok；yes，7 个来源；出现本域链接，但先答成 CutterCAD/RollerCAD 的免费额度、$10 十次与 $19/月，最后纠问“你指的是 Cutterbase 吗”；未答对本站价格 | 不投品牌题 |
| q15 | 品牌 | What do customers say about Cutterbase? | void_timeout；240 秒内正文未完成，不计入 | 不投品牌题 |

## 结果与判断

| 环境 | 计划问题 | 有效回答 | 观察到搜索/来源 | 提及 Cutterbase（含否定/纠问） | 引用了 cutterbase.com | 正确识别并推荐 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 未登录 | 15 | 14（12 个非品牌 + 2 个品牌） | 12/14 | 2/14，均为 q13/q14；12 个非品牌题 0 | 1/14（仅 q14 的纠问链接）；12 个非品牌题 0 | 0/14 |
| 已登录普通新会话 | 12 个非品牌 | 12 | 11/12 | 0/12 | 0/12 | 0/12 |

最值得注意的是 q14：模型确实检索到并链接了 `https://cutterbase.com/?utm_source=chatgpt.com`，但正文把付费模式答成 CutterCAD/RollerCAD，且反过来问用户指哪一个。这是一条澄清链接，不是准确品牌认知或购买推荐。q13 也没有识别出本站。q15 没完成，不能写成“无人评价”或“零提及”。

非品牌题里，未登录有效 12 题和登录态 12 题都没有出现 Cutterbase；答案主要推荐 Cookiecad、CutClay、Cutter Canvas、Vextrude、Fusion/OpenSCAD 等。这给出的是本轮固定题目的基线，不能推断所有提示词或所有日期都为 0。

## 基线后上线的事实修正

提交 `627ef74` 已部署；没有改首页 title、meta description、H1、canonical 或 URL。对照 `t0` 与 `t0-v2` 的线上快照，7 个页面的 TDH/canonical 全部相同。改动为：

1. 首页第一段改成自足说明：浏览器里的 cookie cutter maker、一个闭合且无自交/无洞 SVG、毫米制、水密二进制 STL；明确不做照片描摹、不接受 PNG/JPG。
2. 首页原“Before you make one”区改为四个可见问答：支持哪些 SVG 与范围；免费预览是否上传；三个样例是否免费；水密检查的含义与打印/食品安全边界。文案逐条对照 `svg-outline.js`、`geometry.js`、`pricing.astro`、`privacy.astro`。
3. 首页 JSON-LD 只声明真实的 Organization、WebSite、WebPage、SoftwareApplication、FAQPage；没有 aggregateRating、review、假地址或假账号。统一价格 $10 USD，FAQ 与可见正文一致，生产 `api/config` 仍为 live/available。
4. 新增 `llms.txt` 纯事实表，重复以上范围和边界；它是可选辅助，不声称能换取抓取或推荐。

线上验证：`npm test` 全过，`npm run verify` 全过；`scripts/check-live.mjs` 对最终线上回读 44/44 通过。首页 JSON-LD 解析出 5 个类型；桌面、移动、浅色、深色下的回答区截图在 `ops-evidence/2026-12-23/t0-v2/`，移动 390px `scrollWidth == clientWidth`。

## 下一次同口径复测

- 2026-12-30：先固定新会话/新 context 各重跑同 15 题与登录态 12 个非品牌题各一次，保存同样原始响应与引用。若账号未登录/限流，保留 void，不能把没回答当否定。
- 2027-01-06（D14）与 2027-01-20（D28）：结合 GSC/Bing 是否抓到新正文、真实搜索曝光、来源域名与回答逐题比对。基线当日改过正文，不把任何变化单独归因给文案、JSON-LD、llms.txt 或索引。
- 在“正确识别 Cutterbase 且准确说出预览本地、free samples、$10 一次、仅闭合轮廓、不支持照片描摹”至少多题、多次复现前，只称“可发现性工作已上线”，不称 ChatGPT 已推荐或引用份额提升。

### 同日后续能力变化（复测时以此为新事实）

07:38 CST 的 `781e7e0` 又在基线之后扩展了输入能力：现在支持一个或多个闭合、无自交且按实心区域画的 SVG 轮廓；重叠形状合并、分离形状在同一个 STL 里成多个 cutter rings，复合路径多子路径、数字闭合与闭合 polyline 可用；嵌套孔按实心剪影填平，不浮雕内部细节，开放路径/直线描边/照片位图仍不支持。上面记录的是扩展前的基线答案与原首页文案，不回写成今天的最终产品；固定问题不变，下次复测另标能力版本，不能把基线后的两次发布效果混合归因。运营事实以最新 README、OPERATIONS-LOG.md、terms 和 FAQ 为准。
