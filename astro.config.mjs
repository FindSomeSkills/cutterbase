import { defineConfig } from 'astro/config';

// Override SITE_URL for a preview deployment. The production canonical host is cutterbase.com.
const site = process.env.SITE_URL || 'https://cutterbase.com';

export default defineConfig({
  site,
  trailingSlash: 'always',
  build: { format: 'directory' },
});
