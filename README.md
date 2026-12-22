# Cutterbase

Live at https://cutterbase.com/. Cutterbase is a browser cookie cutter maker: one closed SVG outline goes in; a watertight cutter ring and binary STL in millimetres come out. The free preview runs in the browser. The finished STL is a one-time $10 Waffo purchase.

## Visual direction

The owner asked for the look, glow and background of OCREF, recoloured for cookie cutting. The current theme uses warm strawberry and baked-caramel radial background glows, a jam-red to toasted-caramel gradient for primary actions and highlighted words, heavy dark sans headings, rounded white panels, tinted soft shadows and floating badges. The homepage uses a two-column studio: copy and calls to action on the left, a real generated heart cutter preview on the right, followed by heart/star/round samples in strawberry, vanilla and pistachio tints. Dark mode is a deeper cocoa/berry version of the same system. Earlier plain-serif and manual-service visual directions are withdrawn.

## Current status (2026-12-23, UTC early morning)

- **Domain and mail:** `cutterbase.com` is registered at Hostinger to 2027-12-23 and delegated to Cloudflare. Apex and `www` are active; `www` and HTTP redirect to HTTPS apex. `hello@cutterbase.com` is a monitored forwarding inbox to the owner's verified address. Waffo's test verification email reached it; Cloudflare email obfuscation is off and the real mailto is in page HTML.
- **Working software:** `/maker/` has three original samples and accepts a local closed SVG file or pasted SVG. The free preview uses ClipperLib inward offset and earcut to build a closed, consistently joined mesh; it reports the dimensions, wall, height, triangle count and watertightness. Open paths, multiple contours and collapsing wall settings are refused.
- **Pricing:** dedicated `/pricing/`, `/terms/`, `/privacy/`, `/contact/` and `/success/` pages are live. $0 preview and $10 once per export. No account, credit, manual drawing offer, subscription or renewal. Checkout is hosted by Waffo Pancake as merchant of record.
- **Waffo review: submitted and pending.** The final browser dashboard said `审核中` (“your business information has been submitted and is under review”). Waffo production SDK still reports `prodEnabled: false`. The test store is `STO_4bZ9TGG9ujltpcZx3pFirH`; active test product is `Cutterbase Maker - STL Export`, $10 USD, id `PROD_0wBMAzrLDX3peroHdsoZKM`.
- **Live payments are not open.** Production `wrangler.toml` deliberately has `PAYMENT_MODE = "disabled"`, and the apex API reports disabled. The browser still generates and checks previews; the buy button is disabled and says checkout is not open yet. Do not claim the site is accepting real money.
- **Only test revenue:** $0 real revenue, no customer orders and no payout. No real card was used.

## Waffo sandbox proof (not production, not revenue)

1. In a browser on `/maker/`, changed the heart to 90 mm wide, 1.4 mm wall and 15 mm high. The live page displayed a watertight 788-triangle mesh.
2. Clicked `Pay & download STL`; hosted Pancake checkout showed `Cutterbase Maker - STL Export`, Test Mode, $10.00. Paid with Waffo's documented test Visa `4576 7500 0000 0110`.
3. Payment succeeded. Signed `order.completed` reached `/api/webhook/waffo`; the webhook verified store, mode, product name, USD and $10 before changing that intent to paid.
4. `/api/order` returned paid, downloadable, order `ORD_4mpbN0k6Ucs19ezaPP0nkg`, in test mode. `/success/` showed the download. Downloaded `cutterbase-38f737d8.stl`: 39,484 bytes, 788 triangles, bounds X −45..45, Y −40.671..40.671, Z 0..15 mm — matching the 90 × 81.3 × 15 mm preview.
5. Initiated a full $10 refund from the Waffo dashboard for that sandbox payment. Waffo's SDK reported `payments[0].isFullyRefunded: true`, `refundStatus: refunded`. Signed `refund.succeeded` set the intent status to refunded and wrote a revocation tombstone. `/api/file?intent=…` then returned 403; `/api/order` returned paid false, refundable state refunded.
6. Negative deployed checks: checkout GET 405; unknown product/missing design 400; impossible wall 422; invalid webhook signature 401; unknown valid intent 404. Unit checks also cover wrong store/mode/product/amount, event replay, and refund revocation.

The test order and refund are **not** sales. The old manual-pilot test order visible in sandbox history predates the owner's pivot and is not a current product.

## Activation after Waffo approves

Waffo says reviews usually take 1–3 business days. Approval is external; do not bypass it by setting `PAYMENT_MODE=live` while `prodEnabled` is false.

After approval and receipt of the production API key:

1. Using production credentials, publish the active test export to production and list production products to confirm amount/name. Keep the same `PROD_0wBMAzrLDX3peroHdsoZKM` only if returned for this store.
2. Register a separate production webhook (`testMode: false`) at `https://cutterbase.com/api/webhook/waffo` for `order.completed` and `refund.succeeded`. Confirm it in production GraphQL; do not reuse the sandbox webhook.
3. Replace the Pages encrypted `WAFFO_PRIVATE_KEY` with the production key. Set runtime vars `WAFFO_ENVIRONMENT=prod`, `PAYMENT_MODE=live`, `PAYMENT_COPY_READY=true`. The store/product IDs in `wrangler.toml` are not secrets.
4. Run `npm test`, `npm run verify`, deploy, then check apex `/api/config` reports live and `/maker/` enables the button. Create a production checkout and verify amount/name/no Test Mode banner. Do not submit a real card without an owner-authorised payment method. Only real customer payments count as revenue.
5. If Waffo requests changes, edit the same store, re-run self-check, resubmit; do not describe the tool as anything other than browser software.

## Source map

- [src/lib/geometry.js](src/lib/geometry.js): input validation, mm scaling, inward offset, closed mesh, binary STL, STL readback and original samples.
- [src/lib/svg-outline.js](src/lib/svg-outline.js): browser-only parser for one closed SVG outline. Preview files are not uploaded.
- [src/pages/maker.astro](src/pages/maker.astro): free browser preview, option controls, buy button.
- [functions/api/checkout.js](functions/api/checkout.js): validates and stores the design, creates a Waffo hosted session.
- [functions/api/webhook/waffo.js](functions/api/webhook/waffo.js): verifies signed events, validates product/amount/store/env, idempotent paid/refund state.
- [functions/api/file.js](functions/api/file.js): regenerates and returns STL only for a paid, non-refunded export in the current environment.
- [wrangler.toml](wrangler.toml): Pages project, KV binding, non-secret runtime IDs. Current mode is disabled while review is pending.
- [VALIDATION.md](VALIDATION.md): evidence ledger. [PLAN.md](PLAN.md) and [BRAND-DOMAIN.md](BRAND-DOMAIN.md) retain earlier planning; the owner’s 2026-12-23 direction and this README supersede the manual-pilot sections.

## Local checks

```powershell
npm ci
npm run dev
npm test
npm run verify
```

`npm test` runs deterministic geometry checks (star, heart, round, exact mm bounds, thicker/taller material monotonicity, invalid wall/path rejection, binary STL round-trip) and payment/file-state checks (paid receipt, download, refund revocation, wrong event rejection, disable switch). `npm run verify` builds eight static pages, audits noindex and software-only wording, renders 21 responsive combinations, tests light/dark/no-JS, and drives the maker in Chromium: initial preview, star selection, width change, uploaded SVG triangle, open-path refusal and disabled payment when mode is disabled. Screenshots are saved under `.check/`.

Secrets live only in the owner's `.dsh` credential files and encrypted Pages secrets; they are never placed in this repository, client bundles, logs or messages.
