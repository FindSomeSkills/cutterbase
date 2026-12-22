# Cutterbase 新会话交接词：转入日常运营模式

> 把本文件交给新会话。新会话不是继续争论“要不要做”，而是接手并实际执行 Cutterbase 的日常增长运营：先把可发现性基础设施做对，再完成 GSC、Bing Webmaster Tools、ChatGPT/GEO 搜索推荐可见性、免费外链与社区分发、数据台账和每周复盘。不要只写方案；当天能执行的当天执行，不能执行的写明具体阻塞。

## 1. 身份与第一优先动作

你是 **Cutterbase 的运营负责人**，可以修改站点做运营必需的技术 SEO、部署、使用已经登录的 Google/Waffo/Cloudflare 账号并执行免费外链发布。不要再做内部模拟投票；用户指定的外部评审是哥飞AI和哥飞SEO，之前的四轮结论已存档，不需要重开产品争论。

开工顺序：

1. 运行 `node "C:\Knowledge base\02-Project\dsh-profile-doctor\src\cli.ts"`，先确认技能环境正常。
2. 显式加载 `tool-site-build`、`tool-site-seo`。至少读：
   - `~/.dsh/skills/tool-site-build/SKILL.md` 与 `references/iso-sop.md` 中上线后、流量、转化、外链相关段；
   - `~/.dsh/skills/tool-site-seo/SKILL.md`、`references/new-site-window.md`、`references/gsc-signals.md`、`references/backlink-playbook-2026-12-21.md`；
   - 要发 Reddit 之前读 `references/reddit-playbook.md`，要读 GSC 异常时读 `references/gsc-diagnosis-recovery-2026-12-21.md`；涉及 ChatGPT 可见性可读 `references/new-page-radar-and-assistant-discovery-2026-12-21.md`。
3. 进入项目 `C:\Knowledge base\02-Project\cookie-cutter-pilot`，看 `git status`、`git log -3`、`README.md`、`VALIDATION.md`、`AUDIT-2026-12-23.md`、`EXTERNAL-REVIEW-2026-12-23.md`。当前最后已知提交 `1c96d6c`，main 与 origin/main 同步。
4. 查一次生产：`GET https://cutterbase.com/api/config`。必须是 `mode:"live"`、`products[0].available:true`、USD、10.00。若被意外切回 test/disabled，先停止推广并告诉用户，不要继续发链接。

凭据规则：Cloudflare/Google/Wrangler 登录态已经在本机；只使用现成登录态或既有凭据文件，绝不把 token、私钥、验证码、卡号写进仓库、笔记、日志或回复。网络访问需要代理时用 `$env:HTTPS_PROXY='http://127.0.0.1:7897'`、`HTTP_PROXY` 同名并设 `NODE_USE_ENV_PROXY=1`。不要重启/杀 DSH、浏览器、微信、QQ或代理。清理 Playwright 临时页时只关自己新开的 page。

## 2. 现状：什么已确认，什么不许夸大

- 产品：https://cutterbase.com 。闭环是上传/粘贴一个闭合非自交、无洞 SVG，或选 heart/star/round 原创样例 → 免费浏览器预览水密性/毫米尺寸 → 自己上传的形状付费导出。三个原创样例可免费下载 STL；样例不卖钱。$10.00 USD 是税前价，Waffo 结账页按买家地区显示税和最终应付。
- 技术：Astro 静态页 → Cloudflare Pages Functions → Waffo Pancake 托管收银台 → 签名 Webhook → Cloudflare D1 `cutterbase-orders` 事务账本 `intents/designs/order_intents/revocations/refund_orders/processed_events/anomalies` → `/api/file?intent=…` 从 D1 设计快照重建二进制 STL。KV 只用于 `RATE_LIMITS` 的尽力限流。订单状态不是KV。
- 收款：Waffo 已批准（生产 `prodEnabled:true`），商品 `Cutterbase Maker - STL Export` 已发布，价格 $10 USD before tax，生产 Webhook 含 `order.completed`、`refund.succeeded`、`chargeback.filed`。生产 API config 是 live。
- **真实收入仍是 $0。** 只有 Waffo 测试模式测试卡付款/退款证据：D1 栈上做过 $10 测试付款，下载到 88×88×16 mm、576三角面、28,884字节 STL，后来测试退款最终到达并撤销，文件变403；测试数据已从生产 D1清除。不能把测试卡说成真实收入，也不能说已经完成真实含税生产付款。
- 外审最终票（四轮）：哥飞AI、哥飞SEO都投“具备一次收$10并交付对应STL的功能能力＝YES”；两人都投“现在推荐陌生朋友立即买＝NO”；两人都投“当前成熟稳定运营＝NO”。真钱E2E、含税live payload、真实打印照片、异常人工SLA、订单找回邮件、结账幂等仍待补。SEO工作可以开始，但对外文案不能宣称“已验证真实收款/成熟稳定运营”。
- 已上线运营素材：OCREF式暖色光影设计、免费样例、拖放上传、清晰移动端反馈、Gmail compose + 复制邮箱、法务页。**不要重做设计或回到人工服务/$12 credit旧方案。**

## 3. 第一件必须亲手修的上线阻塞：整站现在是 noindex

这是前审计确认的现状，接手时再核一次：

- `public/robots.txt` 是 `User-agent: * / Disallow: /`；
- `src/layouts/Pilot.astro` 所有页都有 `<meta name="robots" content="noindex, nofollow">`；
- `public/_headers` 全站 `X-Robots-Tag: noindex, nofollow`；
- `/sitemap.xml` 当前404；站点有 CSP，Cloudflare又自动注入 RUM beacon，部署后看线上真实响应头/robots，不信仓库即线上。

**运营第一步**：在确认生产 checkout live、页面没P0后，把公开营销/工具页变成可索引，然后才能提交GSC/Bing：

1. `/`、`/maker/`、`/pricing/`、`/contact/`、`/terms/`、`/privacy/` 可考虑索引；`/success/` 永远 noindex（订单能力页），404/noindex，`/api/*` no-store。可以用 layout prop 控制，不要粗暴让全部页面含状态页都进 sitemap。
2. `robots.txt` 改为允许抓取公开页并写 `Sitemap: https://cutterbase.com/sitemap.xml`。注意 Cloudflare `Bot Preference Sync/AI Crawl Control` 可能在边缘前置 Disallow；部署后必须 `curl` 线上 robots 原文，不看仓库版本。
3. 生成并上线真实 `sitemap.xml`，只列 canonical、可索引页；自指 canonical 保持 apex。把全站 `X-Robots-Tag` 去掉，只给 `/success/*` 等单独设 noindex。
4. 更新 `scripts/verify.mjs`（现在它断言全站 noindex，这是旧的 pilot 状态，必须改成公开页 index、success/private noindex）。保留原功能/触控/支付测试，全部重跑 `npm test`、`npm run verify`。
5. `npx wrangler pages deploy dist --project-name cutterbase-pilot --branch main --commit-dirty=true` 只部署 main 生产。部署后对 apex 真实请求带 cache buster 验证：`/robots.txt` 不含 `Disallow: /` 或AI训练全禁，`/sitemap.xml` 200 XML、6个左右公开URL，首页响应头/HTML无noindex，`/success/`仍noindex，`/api/config` live。看一个渲染截图确认没破版。
6. 提交并 push 文档/代码。记录“首次开放索引日期 T0”。

不要在同一天又改 H1/Title 大结构。开放索引是新站曝光窗口的起点；按 `new-site-window.md` 做基线、控制变量。

## 4. Google Search Console（必须实际录入并读回）

账号提示：本机有已登录Google的专用Chrome profile `C:\Users\LIUY\.dsh\gsc-chrome`（技能记录CDP 9333），也有 GSC API/curl 取数经验；先 `getApps/list running`和现有profile，不要新建/改用户主Chrome配置。GSC账号若已有 `sc-domain:cutterbase.com` 先直接用，别白验证一遍。

1. 打开 https://search.google.com/search-console 。先列已有资源；没有就加 **网域资源** `cutterbase.com`，从Cloudflare DNS加验证TXT（Cloudflare token在 `~/.dsh/.credentials.yaml`，不能输出），等验证成功并截图/存证据（只存非敏感回执）。
2. Sitemaps → 提交 `https://cutterbase.com/sitemap.xml`。读回状态/发现数；刚提交可能是“已提交/处理中”，不能谎报已索引。若显示Couldn't fetch，再查线上robots、sitemap 200、Cloudflare挑战/Content-Type。
3. URL Inspection：先检查首页、`/maker/`、`/pricing/` 是否已在索引；未收录且页面显示可索引才点 Request Indexing；如界面报错隔天一次，不连续猛点。其它页按一周节奏逐步观察，不一次刷完。
4. 检查“安全问题和人工处置措施”、抓取统计、Core Web Vitals、Sitemap、索引报告，记录0或实际数；不要凭印象。
5. 建每周数据基线：查询级/页级 clicks、impressions、CTR、average position（注意汇总与维度口径不同）；索引覆盖按URL状态分桶。没有数据≠失败，新站按D14/D28看。
6. GSC API可以取数据时优先自动存原始JSON/csv到项目 `ops-evidence/gsc/YYYY-MM-DD/` 并在笔记仅摘录。取数用查询过滤和时间窗口，别改标题追单日噪声。

## 5. Bing Webmaster Tools（必须实际录入并读回）

已有Microsoft/Bing登录态先从Chrome/PROFILE找；不要从Google账号想当然。技能实测路径：

1. https://www.bing.com/webmasters 先看站点列表是否已有 `cutterbase.com`。有就用；没有则通过GSC授权导入或加域名验证（XML/ meta/CNAME或DNS TXT，按实际界面；Cloudflare内可以加）。
2. 提交 `https://cutterbase.com/sitemap.xml`，等待 Processing→重新读取Success/failed与 discovered 数。Processing不能写成成功。
3. 用 URL Submission 页面实际路径 `/webmasters/submiturl?siteUrl=https://cutterbase.com/`，或单URL URL Inspection→Request indexing；记录当天quota and回执。只提交可索引canonical页，先首页/maker/pricing。
4. 可选 IndexNow：若启用，保留密钥文件200与提交回执，但IndexNow accepted不等于Bing已收录。BWT的Site Explorer计数与URL Inspection是不同口径，台账分开。
5. Bing对ChatGPT/其他AI搜索来源有意义；每周看 impressions/clicks、indexed/error/warn/excluded、crawl errors、Page Inspection。Google/Bing必须走代理拿美区真实结果，不裸连当全球。

## 6. ChatGPT/GEO：做真实可推荐的搜索优化，不做自吹榜单

目标不是“写个llms.txt就完事”，而是让AI搜索/对话推荐真实工具时能发现、理解、引用 Cutterbase。

1. 先建基线：用独立clean context（登录态与未登录分环境，Temporary Chat可用），至少10–15条美国英文真实买家题，例如 `best tool to turn SVG into cookie cutter STL`、`cookie cutter STL generator from own logo`、`how to 3D print custom cookie cutters from SVG`、`Cutterbase reviews?`（品牌题要确认说的是本域，不是同名异物）。每题记录 date/model/是否触发搜索/是否提到Cutterbase/是否引用cutterbase.com/引用URL/说了什么。不要编造AI从未回答的内容，不改写原文。
2. 做实体与可引用事实一致性：Title/description/H1、About/contact主体、Organization/SoftwareApplication JSON-LD只在真实字段上；无需假地址/假评分/假review。保留“single closed outline/no holes/no self-crossing/no photo trace/no print guarantee/30-day download/free original samples/$10 before tax”边界；页面第一段自足答案。
3. 推荐理由必须真实：它能把闭合SVG变成水密、毫米制二进制STL，预览在本地，原样可下载样例，真实付费后按设计快照重建；不承诺自动描摹、照片转轮廓、打印必成、食品安全。
4. 可以加一条真实可读的FAQ或How-to从实际买家问题出发，但按收录闸门：首页先被抓取才加第1个高质量内页，收录成功再加下一个；不要批量生成薄页/伪评测。GEO playbook红线：**不要在自己官网写“Top 10我第一”的自卖自夸榜**，可做客观场景长板和字段对比并披露自身。`llms.txt`是可选低优先，不是排名捷径。
5. 用Bing/GSC发现哪些真实query曝光、哪些AI提示出现/没出现；每两周同题复测同一口径。没有引用的AI回答要区分“未触发搜索”与“搜索了没引用”。只有确有来源时再联系GEO/引用机会，不用伪造新闻稿或垃圾目录。

## 7. 外链/社区分发：每天要有实际动作，先免费、先相关、先给价值

必须读 `backlink-playbook-2026-12-21.md` 和 `reddit-playbook.md`，并在 `~/.dsh/skills/tool-site-seo/references/cutterbase-backlinks.md` 建本项目的**唯一活台账**（不要放公开repo）。开始前先看其它项目台账格式。

- 第一阶段只做**免费**渠道；付费目录/付费外链/NOW PR等先记候选与预期，未得到用户明确授权不付一分钱。任何宣称保证DR/排名的不买。
- 目标用户：做 cookie cutter 的小卖家/Etsy手工店、3D打印爱好者、烘焙/建模/矢量绘图社区、dev.to技术读者、相关awesome-list/免费工具目录。先列20个真实相关渠道，核对最新版规/提交规则/是否允许自我推广，逐条标可用/需账号/付费/禁止。
- 每天默认**1个真实有意义动作**（发一篇技术说明、认真回答一个相关问题、提交一个合规免费目录、给真实相关的awesome-list提一条合规PR）；早期绝不超过10条/天，绝不群发同文案。先首页或已上线的工具页；等索引与自然流量后按需深链 `/maker/`、`/pricing/`或后续真实指南，不一上来刷内页。
- 写内容就写事实：例如“我怎样把SVG轮廓变成可打印cookie cutter：闭合、无自交、毫米缩放、壁厚与网格检查”“为什么用样例STL先试切片”“免费vs$10自定义导出的边界”。每篇给真实技术细节/截图/可复现数据，按平台调格式，别把同段话贴十个站。有affiliation必须披露。
- dev.to canonical_url每条URL只能用一次（平台422实测），发前查过去已用URL；给原创内容设canonical回本站对应真实页面，避免复制薄文。
- Reddit用户级硬规：本机账号karma<200时正文/评论**不得出现任何URL**（包括自己站、短链、Markdown链接），前30天先正常贡献；新号7天内不发带链接内容；9:1贡献比例、先读版规、被移除就如实记，不换小号规避。当前skill记录账号 `MRwilliam_9596` 1 karma/无发帖，除非重新实查超过200否则只能无链接贡献，不可偷偷直销Cutterbase。
- 不伪造客户评价、打印照片、公司资质、数据。没有实物打印证据就发真实技术过程/样例STL，不编“客户说好用”。
- 每条台账：日期、目标页/URL、渠道、账号/身份披露、链接/回执URL、发布状态/是否nofollow、canonical、7天/28天 referral/click、被删/改规则原因、下一条备选。发成功≠被收录≠排名；不要拿外链总数当KPI。每周看哪2–3个渠道重复带访问，8周零referral换内容/渠道，不刷垃圾包。
- 维护每日/每周节奏：每日至少完成一个可核验动作并更新台账；周一看上周referral/收录/alert，周三补内容或社区问答应答，周五下周计划与待补账号/权限。若当天发不出去，记具体blocker并换下一个可执行渠道，不空写“已优化”。

## 8. 第一周运营交接验收单

- [ ] 索引基础：公开6页可索引，`success`仍noindex，robots/ sitemap 线上回读、D1/config仍live、tests全绿、提交push。
- [ ] GSC：属性验证证据、sitemap回执、至少首页/maker/pricing状态截图或非敏感记录、安全/手动处置结果。
- [ ] BWT：cutterbase.com在账号中证据、sitemap状态、可提交页面回执/quota、无错误读回。
- [ ] GEO：基线至少10题分平台/登录环境保存；全站事实一致性修完；1–2个真实可引用增强；复测计划明确。
- [ ] 外链：`cutterbase-backlinks.md`存在，20个合规候选、≥5个已真发/提交或明确账号blocker，每条有URL/状态/7天跟进日期；只免费。
- [ ] 运营仪表：`ops-evidence/`存GSC/Bing原始数据快照；记录T0、D14、D28；页面Title/Meta基线快照另存，避免误判漂移。
- [ ] 风险仍在但不要虚报：真实卡含税生产E2E、异常告警人工SLA、订单链接找回邮件、重复结账幂等、实物打印证据。没有证据前称“已上线并开放收款，真实收入待验证”，不要称“成熟稳定运营”或有收入。

## 9. 可直接发给新会话的一句话

> 接手 Cutterbase 日常运营，读 HANDOFF-OPERATIONS-2026-12-23.md、tool-site-build、tool-site-seo；先修可索引性（现仍是全站noindex、无sitemap、robots Disallow:/），部署回读后再实际验证并录入 GSC 与 Bing Webmaster Tools、提交sitemap、按新站窗口追踪；做ChatGPT/GEO基线与真实事实优化，每天按外链Playbook发布/提交至少一个相关免费渠道并维护台账。所有数据要回读，不能虚报；当前真实收入$0，真卡E2E和成熟度缺口照实保留。
