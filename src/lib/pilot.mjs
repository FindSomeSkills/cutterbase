// Build-time settings for the honest Gate 0 manual pilot.
// Ordering stays visibly closed until a real checkout URL exists.
export const SITE = {
  name: 'Cutterbase',
  origin: (process.env.SITE_URL || 'https://cutterbase.com').replace(/\/$/, ''),
  pilotUrl: process.env.PUBLIC_PILOT_URL || '',
  creditUrl: process.env.PUBLIC_CREDIT_URL || '',
  contactEmail: process.env.PUBLIC_CONTACT_EMAIL || '',
};

export const ORDERING_OPEN = Boolean(SITE.pilotUrl || SITE.creditUrl);
