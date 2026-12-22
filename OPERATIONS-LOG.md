# Cutterbase 日常运营记录

最后更新：2026-12-23 07:02 CST（2026-12-22 23:02 UTC）。本文件接续 `HANDOFF-OPERATIONS-2026-12-23.md`；旧 handoff 里“整站 noindex、没有 sitemap、GSC/BWT 未录入、GEO 未测”的描述是当天开工前的状态，以本文件与线上回读为准。

## 当前状态

- 生产收款配置回读为 `mode=live`、`currency=USD`、金额 `10.00`、`available=true`，且 `/api/config` 响应为 `Cache-Control: no-store`。价格是税前价，税额由 Waffo 结账页计算。
- **真实收入仍是 $0。** 这次没有发起真实银行卡付款，没有把测试卡当真实收入，也没有改任何收款/退款配置。真卡含税生产 E2E、异常告警的人工 SLA、订单链接找回流程、重复结账幂等、实物打印证据仍未验证，不能称作成熟稳定运营。
- 公开可索引页已上线：`/`、`/maker/`、`/pricing/`、`/contact/`、`/terms/`、`/privacy/`。`/success/`、`/404.html` 保持 noindex；`/api/*` 不进入 sitemap，敏感订单接口 no-store。
- Google 和 Bing 的站点都已验证；sitemap 都显示读取成功并发现 6 个 URL。**这说明 sitemap 被读到，不等于 6 个页面已收录。** T0 的逐 URL 状态见下。

## 可发现性修复与上线

| 时间（CST） | 提交 | 变更 | 生产回读 |
| --- | --- | --- | --- |
| 06:22:09 | `7705f6b` | 公开 6 页 index/follow；success/404 保持 noindex；robots 允许抓取并声明 sitemap；生成仅含 6 个 canonical URL 的 sitemap；移除 `_headers` 和 Functions middleware 对公开页的全局 X-Robots-Tag | 部署后先读到 home/privacy 仍为旧缓存，约 20 秒后重新逐页取到新状态；最终全部一致 |
| 06:38:51 | `e342ac3` | 加入可复跑线上回读脚本和 BingSiteAuth 验证文件 | `BingSiteAuth.xml` HTTP 200、内容匹配；Bing 验证通过 |
| 06:58:54 | `627ef74` | 基线后上线事实型 FAQ、首页首段边界、JSON-LD 与 `llms.txt`；TDH/canonical 未变 | 最终 `check-live.mjs` 44/44 通过，首页 JSON-LD 5 类均可解析 |

最终线上证据：`ops-evidence/2026-12-23/t0-v2/summary.json`（checkedAt `2026-12-22T22:59:44.867Z`）、`t0-v2/*.png`、`t0-v2/tdh-freeze-check.json`。`npm test` 全过，`npm run verify` 全过（静态元数据、robots/sitemap/header、JSON-LD/FAQ 与事实一致性、21 组响应式、浅色/深色/无 JS、SVG 几何/拒绝路径、支付错误态等）。浏览器回读截图：桌面 1440×1000、移动 390×844，FAQ 浅色与深色，无横向溢出。

线上最终状态：

| URL | HTTP | meta robots | X-Robots-Tag |
| --- | ---: | --- | --- |
| `/` | 200 | index, follow, max-image-preview:large | 无 |
| `/maker/` | 200 | index, follow, max-image-preview:large | 无 |
| `/pricing/` | 200 | index, follow, max-image-preview:large | 无 |
| `/contact/` | 200 | index, follow, max-image-preview:large | 无 |
| `/terms/` | 200 | index, follow, max-image-preview:large | 无 |
| `/privacy/` | 200 | index, follow, max-image-preview:large | 无 |
| `/success/` | 200 | noindex, nofollow | noindex, nofollow |

`robots.txt` 为 `User-agent: * / Allow: / / Sitemap: https://cutterbase.com/sitemap.xml`，无 `Disallow: /`；`sitemap.xml` 返回 200 application/xml，6 个 `<loc>` 精确等于 6 个 canonical 公开页；`llms.txt` 200。没有观察到 Cloudflare 边缘另加 AI 全禁规则。

## T0 / D14 / D28 搜索基线与跟踪

- **T0：2026-12-23 06:22 CST**（`7705f6b` 部署；UTC 2026-12-22 22:22；Google Search Console 报表日期按太平洋时间，对应 2026-12-22 PST）。首次开放索引后，确认六页全部可索引。更晚的 `627ef74` 只改首页正文事实/FAQ/结构化数据，不改 title、description、H1、canonical、URL。
- **D14 检查：2027-01-06 CST**（查询覆盖到约 2027-01-05 PT）。看 GSC 查询/页面真实曝光、点击、CTR、平均排名；Bing Site Explorer/URL Inspection 的当前抓取与索引状态；复查 sitemap 处理与抓取错误。
- **D28 检查：2027-01-20 CST**（查询覆盖到约 2027-01-19 PT）。再按同口径记一次，和 T0/D14 分列。未到日期不填假数。
- 查询口径：GSC 28 天汇总 clicks / impressions / CTR / average position 与 page、query 维度分开；sitemap 的“已提交 URL、已发现、已抓取未编入、已编入”分开。Bing 的 `Indexed successfully` 缓存页与当前 `/maker/` 的 `Discovered but not crawled` 分开。样本为 0 或界面“正在处理数据”不写成已排名或已收录。

| 节点 | 日期 | GSC 效果 | GSC 索引/覆盖 | Bing 当前状态 | 备注 |
| --- | --- | --- | --- | --- | --- |
| T0 | 2026-12-23 CST（2026-12-22 PT） | 新属性“正在处理数据，请过 1 天左右再来查看”，热门查询无数据；不写 0 点击或排名 | “网页”报告处理中。URL Inspection：home 缓存显示旧 robots 屏蔽、未收录；`/maker/`、`/pricing/` 为已发现未编入。三页实时测试均“可编入 Google 索引” | sitemap Success、发现 6；当前 `/maker/`、`/pricing/` 为已发现未抓取。`/` 的 Bing Index 卡片是旧历史快照（见下） | 见 GSC/BWT 证据目录 |
| D14 | 2027-01-06 计划 | pending | pending | pending | 不提前宣称已收录 |
| D28 | 2027-01-20 计划 | pending | pending | pending | 和 D14 比趋势，不拿单日噪声改 TDH |

T0 固定的公开 TDH（题目、描述、H1、canonical 全部存在 `t0/summary.json` 与 `t0-v2/summary.json`，逐页对比未变）：

| URL | title | H1 | meta description |
| --- | --- | --- | --- |
| `/` | Cutterbase — cookie cutter STL maker for your own artwork | Turn your artwork into a cookie cutter STL | Turn one closed SVG outline into a watertight cookie cutter STL. Preview it free in your browser; download the printable file for $10 once. |
| `/maker/` | Cookie cutter maker \| Cutterbase | Your outline, in millimetres | Make a 3D-printable cookie cutter STL from one closed SVG outline. Free browser preview, $10 final download in millimetres. |
| `/pricing/` | Pricing \| Cutterbase | Preview for free. Pay for the file you keep | Preview a cookie cutter for free in your browser. Pay $10 once to download one finished STL in millimetres. No account or subscription. |
| `/contact/` | Contact \| Cutterbase | Email a real question about the tool or a file | Reach Cutterbase support about the browser cookie cutter maker, an STL download or a Waffo order. |
| `/terms/` | Terms \| Cutterbase | A small tool for making a cutter wall | Terms for the Cutterbase cookie cutter maker: free preview, $10 STL export, licence, refunds and printing limits. |
| `/privacy/` | Privacy \| Cutterbase | Your drawing stays in your browser until you choose to buy | How Cutterbase handles an SVG outline, its free browser preview, Waffo order records and support email. |

## Google Search Console（已实际录入并回读）

1. 专用 `gsc-chrome` 登录账号 `tingzhe666.ly@gmail.com`。开工前直接访问 `sc-domain:cutterbase.com` 显示无权限（未录入）；通过域名资源流程取得 Google 的 DNS 验证值，经 Cloudflare API 添加根域 TXT，公网 Google DNS 回读可见后，GSC 自动显示“已自动完成所有权验证”。回执：`ops-evidence/2026-12-23/gsc/dns-verification-receipt.json`、`verified-dialog.png`、`property-overview.png`。
2. 在“站点地图”填入 `https://cutterbase.com/sitemap.xml`。提交弹窗当时提示成功，但第一行状态为“无法抓取 / 0”；约几分钟后重读为“成功 / 6 个已发现的网页”，sitemap 状态页 `sitemap-status-check2.png` 与 `.txt`。6 是发现数，不是索引数。
3. URL Inspection 初始缓存：`/` 显示未收录、被旧 robots.txt 屏蔽，抓取记录含旧历史日期（远早于本次上线）；`/maker/`、`/pricing/` 显示“已发现 - 尚未编入索引”，来源是 sitemap。三页分别点击“测试实际网址”，当天 06:29–06:32 都返回“网址可编入 Google 索引 / 网页可以编入索引”。证据：`inspect-*-cached.txt`、`inspect-*-live-test.png`。
4. 对 `/`、`/maker/`、`/pricing/` 各点了一次“请求编入索引”；三次都返回“糟糕！出了点问题，提交您的索引编制请求时出现了问题，请稍后重试。”**请求未成功入队**，不是已请求，更不是已收录；当天没有重复猛点。证据：`inspect-*-request-result.png/.txt`。
5. 人工处置措施“未检测到任何问题”；安全问题“未检测到任何问题”；Core Web Vitals 移动和桌面都“过去90天没有足够使用情况数据”；网页索引报告“正在处理数据”；效果报告“正在处理数据”，热门查询无数据；抓取统计信息“尚无任何数据”。对应非敏感文本/截图在 `ops-evidence/2026-12-23/gsc/`。这些是不足数据，不是性能或安全为 0 指标。

## Bing Webmaster Tools（已实际录入并回读）

1. 专用 `gsc-chrome` 的现有登录态可进 BWT，原站点列表无 cutterbase.com。手动 Add 输入 `https://cutterbase.com/` 后为 `Not verified`；下载账户对应的 `BingSiteAuth.xml`，放 `public/`、部署，公网 GET 200 并核对 `<user>` 一致，然后点 Verify。BWT 进入 `siteUrl=https://cutterbase.com/` 并显示站点导航；URL Inspection 等页面可见该站点。回执：`ops-evidence/2026-12-23/bwt/verify-result-attempt1.png`、`manual-add-2.png`。
2. Sitemaps 提交 `https://cutterbase.com/sitemap.xml`：立即回读为 Submitted / Processing、URLs discovered 0；稍后为 **Success / 6 URLs discovered**，Sitemaps with errors 0、warnings 0。`sitemap-status-check3.png/.txt`。Success 是 sitemap 读取状态，不是页面收录证明。
3. URL Submission 实际提交 `https://cutterbase.com/`、`/maker/`、`/pricing/`。回读列表 3 行均 Today at 06:41，Quota 100→97，URLs submitted today=3；只写“已接受提交”，不写成已抓取/已收录。证据：`url-submission-before.png/.txt`、`url-submit-result-1.png/.txt`。
4. URL Inspection：`/` 的 Bing Index 卡片为 `Indexed successfully`，但展开是 Discovered on 24 Sept 2016、Last crawl attempted 25 Aug 2026，SEO/GEO 问题为旧页面的 “More than one h1 tag / missing alt”；同日 Live URL 测试显示 “URL can be indexed by Bing / No SEO/GEO issues found”。所以这条是旧历史快照，不能证明当前新页面已被 Bing 收录。`/maker/` 从 Not discovered 变为 Discovered but not crawled；`/pricing/` 为 Discovered but not crawled。证据：`inspect-home.png`、`inspect-home-index-expanded.png`、`inspect-home-live-url.png`、`inspect-maker.txt`、`inspect-pricing.txt`。`/maker/`、`/pricing/` 的 Live URL 检查在等待窗口内仍显示 Testing live URL，没有完成回执，不引用为已验证。

## GEO/ChatGPT 基线、事实优化与下一次复测

完整表在 `GEO-BASELINE-2026-12-23.md`，原始数据在 `ops-evidence/2026-12-23/geo/`。12 个非品牌英文买家题在未登录 12/12 有效、已登录普通新会话 12/12 有效，均 0 提及 Cutterbase、0 引本域。未登录另有 2 条品牌题有效：q13 明确不认识 Cutterbase；q14 把价格答成 CutterCAD/RollerCAD，只是随后用 cutterbase.com 链接向用户确认；q15 超时不计。未登录共 14 条有效，观察到搜索/来源 12/14；登录态 11/12。不能把否定/纠问字面出现算成推荐，也不能把超时 void 算成阴性。

基线后 `627ef74` 已上线真实可引用内容：自足的首段，四个可见 FAQ（输入边界、本地预览与付费上传差异、免费样例、水密检查边界），首页 Organization/WebSite/WebPage/SoftwareApplication/FAQPage JSON-LD，以及 `llms.txt`。无自封榜单、评价、客户证言、打印照片、评分、假地址或假社交账号。`npm run verify` 逐项断言 FAQ 可见文本与 JSON-LD 一致、价格 10 USD、无 aggregateRating/review；`check-live` 44/44 最终通过。未观察到新文案上线后的 ChatGPT 提及或引用变化；下次同口径复测见 GEO 文件。

## 外链与 Reddit

- 唯一活台账：`C:\Users\LIUY\.dsh\skills\tool-site-seo\references\cutterbase-backlinks.md`（合同要求不放公开仓库）。
- 2026-12-23 已完成一个真实、相关、免费的公开发布动作：在已有公开仓库 `FindSomeSkills/cutterbase` 更新 GitHub description、homepage 和 topics，并 push corrected README/代码（`e342ac3` 已同步）。匿名回读页面 HTTP 200，页面标题/描述为真实浏览器工具，README 的 `https://cutterbase.com/` 为 `rel="nofollow"`；这是第一方公开提及，不是独立编辑外链、收录或排名。7/28 天 referral 未到期，记 pending。
- Reddit 专用 profile 实际读取：账号 `MRwilliam_9596` 为 1 post karma、0 comment karma、29 天；总 karma 1 < 200。当天没有向 Reddit 发任何带 URL 内容，也没有群发/伪装用户。r/cookiecutters、r/Baking、r/3Dprinting、r/SideProject 等只列为候选，未声称读全现行版规；下一次要在真实能回答的问题下无链接贡献，不以刷 karma 为目的。
- `ad-si/awesome-3d-printing` 当天读了 contributing.md：至少 4 个月且 100 stars 或独立第三方报道，Cutterbase 不达标，未投 PR。dev.to 按既有本机规则记录不用于 AI 辅助商业推广，本轮未发。未买任何外链或付费加速，未注册新账号。

## 仍待办

1. 真卡在 Waffo 生产页完成含税支付→签名 webhook→D1 paid→交付 STL→退款/撤权全链路；之前只有测试卡证据，收入仍 $0。
2. 异常支付/退款/交付的人工告警 SLA、订单链接找回邮件、同 intent 重复结账幂等的人手演练和可读证据。
3. 真实打印照片/打印记录；现有水密检查仅是几何检查，不能写“已经实物验证”。
4. GSC “请求编入索引”三次临时错误，改日再试；先复读 URL Inspection，不当天反复点击。等待 Google/Bing 对当前新页面实际抓取、收录、曝光；sitemap 发现 6 不是收录 6。
5. D7=2026-12-30 回读外链 referral 与 GEO；D14=2027-01-06、D28=2027-01-20 回填搜索基线。下一日外链从台账选一个仍符合免费且相关规则的动作，不复用群发文案。

## 自动化任务

用户于 2026-12-23 明确要求把日常运维写成自动化任务，要求参考 tool-site-build 的发布闸门、新站窗口、外链与数据纪律。两个任务都存于 DSH 全局 schedule store，首次运行 2026-12-24，状态 active，循环到用户主动停用；各用独立新会话 `new_once`。执行结果由每日任务追加到 [OPERATIONS-DAILY.md](OPERATIONS-DAILY.md)，外链动作写回 `~/.dsh/skills/tool-site-seo/references/cutterbase-backlinks.md`。

| 任务 ID | 每日时间 CST | 做什么 | 边界 |
| --- | --- | --- | --- |
| `schedule-07adbb4c-7c8c-4d38-b7a7-2299a68c7baf` · Cutterbase 每日运维巡检与 T0/D14/D28 跟踪 | 09:20 | 先跑 doctor、读规则和台账；跑 `scripts/check-live.mjs` 实测 config/六页 meta/headers/robots/sitemap；读取 GSC 与 Bing 当前状态、效果和 URL 检查；与上一成功读数对照；按 D14/D28 口径记录；周一加做周复盘 | 只读站与后台，不改代码/价格/支付设置/DNS/凭据，不提交真实付款，不点扣费，不把 processing/discovered 写成 indexed，不因小样本改 TDH/批量加页 |
| `schedule-af8db195-9118-4456-ac77-c2ec7063e952` · Cutterbase 每日免费外链与分发一动作 | 10:20 | 先核 production config live 与公开页可索引；读外链 playbook、Reddit 规则、本项目台账；每天最多一个真实相关免费动作，发后回读公开状态与链接/nofollow/canonical，更新台账及 7/28 天 pending 日期 | 不买链/不付费/不群发/不伪造；只用已授权账号，不新注册；Reddit karma<200 禁任何 URL；配置不 live 或页面异常即停推广并记 blocker；不改站 |

每次定时执行前仍先跑 `dsh-profile-doctor` 并读当前 `OPERATIONS-LOG.md`/`OPERATIONS-DAILY.md`，因为生产状态、权限和平台规则会变；本表是任务配置的记录，不替代每日真实回读。

### 2026-12-23 ｜ happy-face.svg 上传后的生成反馈修复

用户桌面的 `happy-face.svg` 是一个 stroke-only 线稿图标：有一个未闭合的 smile path、两个零长度 line 眼睛和一个 circle，共多个可见元素，不是一个闭合实心轮廓。生产复现：上传后系统本来正确拒绝，原文提示为 “This SVG contains more than one shape…”；但点击 “Generate free preview” 后该具体原因被通用提示 “Choose a sample or load a valid SVG outline first.” 覆盖，按钮也仍可点，导致用户以为按钮没反应。**几何没有崩溃，是错误状态被下一次点击丢掉的产品 bug；该文件本身不符合输入格式，仍不能生成 STL，也没有被静默当成圆形成功。**

提交 `11d0018` 修复：无有效轮廓时禁用 Generate 并改成 “Fix the outline to generate”，保留并再次展示最近一次拒绝原因，把错误框滚到视区并聚焦；重新上传/选择有效轮廓会恢复按钮和预览。多元素拒绝文案补充 “one closed, filled outline” 及 line icon 转为 filled silhouette 的指引。新增回归检查覆盖真实形态的 happy-face 线稿：拒绝原因具体且点击/提交重试后不丢失、无效时不能生成、再上传有效多边形后恢复预览和购买按钮；此前新检查 5 项红，修复后全绿。`npm test`、`npm run verify` 全过；生产回测原文件得到上述明确提示且 `generateButton.disabled=true`，随后有效三角形可正常生成，无浏览器报错。最终 `check-live` 44/44，配置仍 live/available；证据在 `ops-evidence/2026-12-23/happy-face-bug/` 与 `t0-v3/`。

### 2026-12-23 ｜ 扩大 SVG 兼容范围：多轮廓、重叠合并与复合路径

用户反馈“功能太单薄、对输入文件要求太多”。提交 `781e7e0` 把输入从“单个闭合轮廓”扩为“一个或多个按实心区域画的闭合轮廓”，旧的单轮廓设计、样例与旧订单仍兼容：

- 可以传多个 `path/polygon/rect/circle/ellipse`，也支持闭合的 `polyline`；一个 `<path>` 里的多个闭合子路径用 `svg-pathdata@9.0.0` 解析为多个轮廓。数字回到起点、未写 `Z` 的路径按实际闭合判断，不靠字符串末尾猜测。
- 多轮廓以整幅作品的外接宽度作为 Finished width，保留相对位置和比例。重叠/包含的实心轮廓先做 Clipper 并集再向内偏移，避免交叉壳体；分离形状生成各自闭合的 cutter ring，同在一个毫米制二进制 STL。主要范围：整体宽 20–300 mm、壁厚 0.8–3 mm、高 5–30 mm；最多48个轮廓/4000采样点，防超大请求。
- 对常见轮廓/洞：实心区域取并集，嵌套的孔轮廓按实心剪影填平，不生成浮雕或内部细节。无面积直线、开放路径、独立描边线稿、位图照片仍需转成闭合实心轮廓；happy-face.svg 的开放 smile stroke 仍被拒绝。不把描边框或普通图片冒充已支持。

验证：`test-geometry` 新测两个分离方块→2部分且水密、重叠方块→并集1部分、嵌套轮廓面积等于外轮廓；`verify` 在真实浏览器测多元素、多子路径含相对 `m`、数字闭合、闭合 polyline、重叠合并、`line` 不静默丢弃与旧拒绝回归。`npm test`、`npm run verify` 全过。部署后匿名 HTTP/Playwright 回读：`/api/config` 仍 live/available，`check-live` 44/44（`t0-v4`）；生产 maker 实测 `two-shapes.svg`→80.0×80.0mm/1536tri/4rings、`compound.svg`→2 shapes/64tri/watertight、`overlap.svg`→1 ring/96tri/watertight，另 numeric closure 与 closed polyline 均成功，无 JS 报错；截图和结果 `ops-evidence/2026-12-23/multi-shape-release/`。`/`、`/maker/` 的可见首段、FAQ、定价/条款/privacy/llms 已同步新的真实范围；title/meta description/H1/canonical 继续保持 T0 冻结。没有因为功能升级改动 payment mode，也没有新增真实收入证据。
