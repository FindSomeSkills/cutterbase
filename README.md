# Cutterbase Gate 0

Pre-launch manual-pilot website for Cutterbase. It is deliberately **noindex, nofollow**. The planned browser workbench is not implemented here; the only offers described are a real $10 manual file service and a refundable $12 founding-seller credit. Ordering is **closed in the current build** until real checkout links are configured.

## Documents

- [PLAN.md](PLAN.md) — product/build scope, gates, pricing and stop rules.
- [BRAND-DOMAIN.md](BRAND-DOMAIN.md) — chosen name, domain evidence, voice and visual direction.
- [VALIDATION.md](VALIDATION.md) — the only controlled ledger for Gate 1 and Gate 2 evidence.
- [OUTREACH.md](OUTREACH.md) — approved-to-review seller research script and outreach drafts; nothing has been sent.

## Local commands

Run from this directory:

```powershell
npm ci
npm run dev
npm run verify
```

`npm run verify` builds five static pages (home, privacy, pilot terms, contact, 404), audits metadata/internal links/noindex/offer wording, renders each main page at 1440, 768 and 390 pixels, exercises light/dark/no-JavaScript states, checks for horizontal overflow, browser errors and external requests, and saves screenshots under `.check/`.

## Ordering switch

The default build is closed. It renders disabled labels rather than dead checkout links. Only when both a real merchant checkout exists and the refund/service terms are confirmed, build with:

```powershell
$env:PUBLIC_PILOT_URL = 'https://...'
$env:PUBLIC_CREDIT_URL = 'https://...'
$env:PUBLIC_CONTACT_EMAIL = '...'
$env:SITE_URL = 'https://cutterbase.com'
npm run verify
```

Do not set these values to placeholders. `.env.example` documents the names only. Never put secret keys in `PUBLIC_` variables; they are embedded in the delivered page.

## Current status

- Brand/domain: Cutterbase / cutterbase.com selected; still unregistered, standard price/premium status and trademark clearance not checked.
- Website: Gate 0 landing and supporting policy/contact pages built and locally verified. No production domain, checkout or analytics connected.
- Preview: https://cutterbase-pilot.pages.dev/ is live as a temporary, noindex manual-pilot page. It does **not** use cutterbase.com, and ordering buttons are closed. The public `/contact/` page says the inbox is being prepared; no email address is invented.
- Gate 1: not started. Need ten real, rights-cleared hard source files; a self-made synthetic smoke test does not count.
- Gate 2: not started. Need ten qualified active seller conversations and at least three $12 real prepayments plus one delivered $10 job before any geometry-product code is written.
- No outreach message has been sent and no payment has been accepted.

Preview deployment is a Cloudflare Pages project named `cutterbase-pilot`, separate from all production sites. Rebuild with `SITE_URL=https://cutterbase-pilot.pages.dev` for that preview. Build with the eventual `SITE_URL=https://cutterbase.com` only after the domain is actually registered and ready.
