# Cutterbase Gate 0

Gate 0 manual-pilot site for Cutterbase, live at https://cutterbase.com/. It is deliberately **noindex, nofollow**. The planned browser workbench is not implemented here. The page describes one $10 hand-prepared file and a refundable $12 founding-seller credit.

## Current status

- **Domain:** `cutterbase.com` is registered at Hostinger until 2027-12-23. Nameservers are delegated to Cloudflare (`clint` / `irma`). HTTPS is active; `www` and plain HTTP redirect to the apex.
- **Mail:** `hello@cutterbase.com` routes through Cloudflare Email Routing to the verified owner inbox. A Waffo verification email sent to that address arrived in Gmail; the Waffo address-verification step then passed, which also proved the domain. Cloudflare email obfuscation is off, and the real address is visible in page HTML.
- **Public checkout is closed.** The apex currently serves `data-commerce-state="closed"` and the API reports `mode: disabled`. Both Waffo test products were deactivated after the eligibility review below.
- **Waffo blocker:** Waffo's official prohibited-products policy says it does not support “Human-Delivered Services”, meaning anything whose substance is a person doing the work. Cutterbase's $10 manual redraw/delivery is exactly that. The final business-review attestations were **not** signed and the store was **not** submitted. Do not flip this store live with the manual service and do not describe it as self-serve software.
- **Waffo sandbox evidence only:** one $10 test-card order completed, the signed `order.completed` webhook marked only its intent paid in KV, and the public success page rendered the confirmation with a clear test-mode notice. This is not real revenue and does not prove production charging. A refund test and production checkout are not done. No real money has been received or spent.
- **Gate 1:** not started. It needs ten real, rights-cleared difficult source files; self-made samples do not count.
- **Gate 2:** not started. No real non-friend $12 prepayment or paid manual delivery exists. No seller outreach has been sent.

## Documents

- [PLAN.md](PLAN.md) — product scope, gates, pricing and stop rules.
- [BRAND-DOMAIN.md](BRAND-DOMAIN.md) — name evidence, voice and corrected visual direction.
- [VALIDATION.md](VALIDATION.md) — controlled ledger for Gate 1 and Gate 2 evidence.
- [OUTREACH.md](OUTREACH.md) — internal seller research and outreach draft; nothing has been sent.

## Local commands

Run from this directory:

```powershell
npm ci
npm run dev
npm run test:payments
npm run verify
```

`npm run verify` builds six static pages (home, privacy, pilot terms, contact, order status, 404), audits metadata, links, noindex and offer wording, renders the main pages at 1440, 768 and 390 pixels, checks light/dark/no-JavaScript states, horizontal overflow, browser errors and requests, and saves screenshots under `.check/`.

`npm run test:payments` checks payment modes, both prices, duplicate webhook delivery, wrong store/mode/product/amount rejection, refund revocation and non-resurrection of an older paid event. These are isolated checks; they do not substitute for deployed endpoint tests.

## Infrastructure

Cloudflare Pages project: `cutterbase-pilot`. Functions and KV binding are declared in `wrangler.toml`. `WAFFO_PRIVATE_KEY` is an encrypted Pages secret; sandbox identifiers exist only in the owner's `.dsh` credentials directory and the non-secret resource IDs in `wrangler.toml`. No credentials belong in this repository.

The disabled Functions remain in place for a future eligible digital-only offer. Before any live activation:

1. Resolve Waffo's prohibition on human-delivered services. The $10 manual service and the $12 credit-ahead-of-software must not be represented as approved digital goods to pass review.
2. Obtain Waffo production approval and the corresponding production credentials; create separate production webhooks (`testMode: false`) and confirm products are published.
3. Re-enable only the eligible product(s), update public claims/terms and business details, and test a production hosted checkout for $10/$12 without submitting a real card unless the owner has authorised that payment. Never treat a sandbox receipt as revenue.

Signed webhook events are the only source of `paid`. The browser return URL only reads `/api/order?intent=…`. The order state verifies store, environment, product name, currency and amount before granting paid status; refund events write a terminal revocation tombstone. Paid records never expire.
