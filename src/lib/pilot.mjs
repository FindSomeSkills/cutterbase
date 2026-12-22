// Build-time site details. Checkout mode comes from /api/config, not from public build flags.
export const SITE = {
  name: 'Cutterbase',
  origin: (process.env.SITE_URL || 'https://cutterbase.com').replace(/\/$/, ''),
  contactEmail: process.env.PUBLIC_CONTACT_EMAIL || 'hello@cutterbase.com',
};
