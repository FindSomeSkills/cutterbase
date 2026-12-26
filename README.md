# Cutterbase

Live at https://cutterbase.com/. Cutterbase is a browser cookie cutter maker: closed SVG outlines drawn as solid areas go in; one or more watertight cutter rings and a binary STL in millimetres come out. Overlapping outlines merge, separate shapes become separate cutter rings, and cut-out holes are not embossed. The free preview runs in the browser. The finished STL is a one-time $10 Waffo purchase.

**External review:** after four rounds of challenge between 哥飞AI and 哥飞SEO, both final capability votes are YES for one $10 payment delivering the corresponding STL. Both still vote NO on recommending an unknown buyer immediately and NO on mature stable operations because a real-card, taxed, production-payment E2E and several post-launch operations remain unverified. Full transcript summary and dissent: [EXTERNAL-REVIEW-2026-12-23.md](EXTERNAL-REVIEW-2026-12-23.md).

**Operating records (2026-12-23):** [OPERATIONS-LOG.md](OPERATIONS-LOG.md) is the current T0/D14/D28 baseline and indexation/GSC/Bing ledger. [OPERATIONS-DAILY.md](OPERATIONS-DAILY.md) collects the automated daily health readings. [GEO-BASELINE-2026-12-23.md](GEO-BASELINE-2026-12-23.md) records the logged-out and signed-in ChatGPT questions, sources and limits. The earlier handoff is a historical snapshot of the pre-indexing state.

## Visual direction

The owner asked for the look, glow and background of OCREF, recoloured for cookie cutting. The current theme uses warm strawberry and baked-caramel radial background glows, a jam-red to toasted-caramel gradient for primary actions and highlighted words, heavy dark sans headings, rounded white panels, tinted soft shadows and floating badges. The homepage uses a two-column studio: copy and calls to action on the left, a real generated heart cutter preview on the right, followed by heart/star/round samples in strawberry, vanilla and pistachio tints. Dark mode is a deeper cocoa/berry version of the same system. Earlier plain-serif and manual-service visual directions are withdrawn.

## Current status (2026-12-23, UTC early morning)

- **Domain and mail:** `cutterbase.com` is registered at Hostinger to 2027-12-23 and delegated to Cloudflare. Apex and `www` are active; `www` and HTTP redirect to HTTPS apex. `hello@cutterbase.com` is a monitored forwarding inbox to the owner's verified address. Waffo's test verification email reached it; Cloudflare email obfuscation is off and the real mailto is in page HTML.
- **Indexing opened (T0 2026-12-23 06:22 CST):** six public canonical pages are indexable; `/success/` and the error page stay noindex. `robots.txt` allows crawling and declares `sitemap.xml` with six URLs. Google Search Console and Bing Webmaster Tools are verified; both sitemaps read successfully and discovered six URLs. Google URL Inspection's live tests on `/`, `/maker/` and `/pricing/` say they may be indexed, but the cached index status is not yet indexed and three Request Indexing attempts returned a temporary UI error. Bing URL Submission accepted three URLs; indexed/ranked counts are not claimed. See [OPERATIONS-LOG.md](OPERATIONS-LOG.md) for the timestamped readback.
- **Working software:** `/maker/` has three original samples and accepts a local closed SVG file, drag-and-drop or pasted SVG. It reports dimensions, wall, height, triangle count and watertightness. Open, near-closed, self-crossing and collapsed outlines are refused. Each original sample can be downloaded as a real STL at the current settings for free slicer/printer testing; uploaded custom outlines need the paid export. Free samples are generated only from a fixed three-item allowlist.
- **Pricing:** `/pricing/`, `/terms/`, `/privacy/`, `/contact/` and `/success/` are live. $0 preview plus free original sample STLs; $10 once per custom export. No account, credit, manual drawing offer, subscription or renewal. Checkout is hosted by Waffo Pancake as merchant of record.
- **Tax and purchase guard:** product price is $10 USD before tax. Signed payment matching verifies the $10 taxable subtotal plus returned tax equals actual charged amount (and cross-checks listPrice when present). Original sample shapes never enable the paid button; only a valid custom SVG preview offers the $10 checkout.
- **Waffo approved after audit:** production SDK reports `prodEnabled: true`. The $10 product was published to production, the production webhook `e7df9c59-6751-405c-9029-b580b39a42e0` targets `https://cutterbase.com/api/webhook/waffo` for `order.completed`, `refund.succeeded`, `chargeback.filed`, and the Pages encrypted key was replaced with the production key. Store `STO_4bZ9TGG9ujltpcZx3pFirH`, product `PROD_0wBMAzrLDX3peroHdsoZKM`.
- **Live payments configured:** `WAFFO_ENVIRONMENT=prod`, `PAYMENT_MODE=live`, `PAYMENT_COPY_READY=true`; apex `/api/config` returns live/available. A fresh browser opened a real production checkout showing `Cutterbase Maker - STL Export`, $10.00 and no Test Mode banner. It was left unpaid; **$0 real revenue and no customer order exist yet**. No real card was submitted or charged.
- **Transactional order store:** authoritative intents, designs, order mappings, revocations, refund markers, processed events and anomalies now live in Cloudflare D1 `cutterbase-orders` (`DB` binding, id `56fc3926-cce7-4c56-8fc9-ea82cbe26470`). The KV namespace is retained only as `RATE_LIMITS` for a best-effort hashed-IP speed bump. Payment/refund/design writes use one D1 batch; conditional state transitions prevent two orders or a refund racing a payment from both winning. Schema: [migrations/0001_orders.sql](migrations/0001_orders.sql). Tests execute the identical SQL against real SQLite.

## Waffo sandbox proof (not production, not revenue)

1. In a browser on `/maker/`, changed the heart to 90 mm wide, 1.4 mm wall and 15 mm high. The live page displayed a watertight 788-triangle mesh.
2. Clicked `Pay & download STL`; hosted Pancake checkout showed `Cutterbase Maker - STL Export`, Test Mode, $10.00. Paid with Waffo's documented test Visa `4576 7500 0000 0110`.
3. Payment succeeded. Signed `order.completed` reached `/api/webhook/waffo`; the webhook verified store, mode, product name, USD and $10 before changing that intent to paid.
4. `/api/order` returned paid, downloadable, order `ORD_4mpbN0k6Ucs19ezaPP0nkg`, in test mode. `/success/` showed the download. Downloaded `cutterbase-38f737d8.stl`: 39,484 bytes, 788 triangles, bounds X −45..45, Y −40.671..40.671, Z 0..15 mm — matching the 90 × 81.3 × 15 mm preview.
5. Initiated a full $10 refund from the Waffo dashboard for that sandbox payment. Waffo's SDK reported `payments[0].isFullyRefunded: true`, `refundStatus: refunded`. Signed `refund.succeeded` set the intent status to refunded and wrote a revocation tombstone. `/api/file?intent=…` then returned 403; `/api/order` returned paid false, refundable state refunded.
6. Negative deployed checks: checkout GET 405; unknown product/missing design 400; impossible wall 422; invalid webhook signature 401; unknown valid intent 404. Unit checks also cover wrong store/mode/product/amount, event replay, and refund revocation.

The test order and refund are **not** sales. The old manual-pilot test order visible in sandbox history predates the owner's pivot and is not a current product.

## Activation record (completed after Waffo approved)

Waffo approved on 2026-12-23. The following steps were executed and read back; keep them as the runbook for future credential rotation or rollback.

After approval and receipt of the production API key:

1. Using production credentials, publish the active test export to production and list production products to confirm amount/name. Keep the same `PROD_0wBMAzrLDX3peroHdsoZKM` only if returned for this store.
2. Register a separate production webhook (`testMode: false`) at `https://cutterbase.com/api/webhook/waffo` for `order.completed` and `refund.succeeded`. Confirm it in production GraphQL; do not reuse the sandbox webhook.
3. Replace the Pages encrypted `WAFFO_PRIVATE_KEY` with the production key. Set runtime vars `WAFFO_ENVIRONMENT=prod`, `PAYMENT_MODE=live`, `PAYMENT_COPY_READY=true`. The store/product IDs in `wrangler.toml` are not secrets.
4. Run `npm test`, `npm run verify`, deploy, then check apex `/api/config` reports live and `/maker/` enables the button. Create a production checkout and verify amount/name/no Test Mode banner. Do not submit a real card without an owner-authorised payment method. Only real customer payments count as revenue.
5. If Waffo requests changes, edit the same store, re-run self-check, resubmit; do not describe the tool as anything other than browser software.

## Source map

- [src/lib/geometry.js](src/lib/geometry.js): input validation, mm scaling, inward offset, closed mesh, binary STL, STL readback and original samples.
- [src/lib/svg-outline.js](src/lib/svg-outline.js): browser-only parser for closed SVG outlines, including multiple shapes and compound paths. Preview files are not uploaded.
- [SVG-INPUT-GUIDE.md](SVG-INPUT-GUIDE.md): accepted SVG elements, closure rules, how overlaps and nested contours are treated, and what to change for common validation errors.
- [src/lib/indexing.mjs](src/lib/indexing.mjs) and [src/lib/cutterbase-facts.mjs](src/lib/cutterbase-facts.mjs): the indexable URL allowlist, sitemap source, visible FAQ copy and homepage structured data.
- [src/pages/maker.astro](src/pages/maker.astro): free browser preview, option controls, buy button.
- [functions/api/checkout.js](functions/api/checkout.js): validates and stores the design, creates a Waffo hosted session.
- [functions/api/webhook/waffo.js](functions/api/webhook/waffo.js): verifies signed events, validates product/amount/store/env, idempotent paid/refund state.
- [functions/api/file.js](functions/api/file.js): regenerates and returns STL only for a paid, non-refunded export in the current environment.
- [wrangler.toml](wrangler.toml): Pages project, D1 `DB`, KV `RATE_LIMITS`, non-secret runtime IDs. Current mode is approved live `prod`.
- [functions/_lib/store.js](functions/_lib/store.js): D1 transaction boundary for pending records, conditional payment grant, terminal refund/chargeback revocation, order mapping and design expiry.
- [VALIDATION.md](VALIDATION.md): evidence ledger. [PLAN.md](PLAN.md) and [BRAND-DOMAIN.md](BRAND-DOMAIN.md) retain earlier planning; the owner’s 2026-12-23 direction and this README supersede the manual-pilot sections.
- [scripts/check-live.mjs](scripts/check-live.mjs): production cache-busted metadata/robots/sitemap/payment-config readback and live screenshots. [scripts/geo-baseline.mjs](scripts/geo-baseline.mjs): separate guest and signed-in ChatGPT baseline collector.

## Local checks

```powershell
npm ci
npm run dev
npm test
npm run verify
```

`npm test` runs geometry checks plus real SQLite tests executing the same D1 schema and conditional statements. Payment tests cover concurrent rival orders for one intent, refund-versus-payment races, out-of-order refunds, environment switches, chargebacks, TTL reset, strict money and STL delivery. `npm run verify` builds eight static pages, audits the public robots allowlist and private noindex rules, checks robots/sitemap/header consistency, verifies visible FAQ copy against JSON-LD and the $10 offer, renders 21 responsive combinations, tests light/dark/no-JS, and drives the maker in Chromium: generated feedback, sample/error state, drag-and-drop, near-closed refusal, free sample links, clipboard contact and gateway-error recovery. Screenshots are saved under `.check/`. `node scripts/check-live.mjs <output-dir>` repeats the public production readback with cache-busters.

Secrets live only in the owner's `.dsh` credential files and encrypted Pages secrets; they are never placed in this repository, client bundles, logs or messages.
