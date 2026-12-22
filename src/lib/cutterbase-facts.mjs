import { SITE } from './pilot.mjs';

// These answers are rendered on the homepage and reused as its FAQ structured data.
// Keep every claim tied to the implementation and published policy.
export const CUTTERBASE_FAQ = Object.freeze([
  {
    question: 'What SVG files work in Cutterbase?',
    answer: 'Use one or more closed, non-self-crossing outlines drawn as solid areas. Paths, polygons, closed polylines, rectangles, circles and ellipses are supported. Cutterbase accepts an overall width of 20–300 mm, wall thickness of 0.8–3 mm and height of 5–30 mm. Separate shapes become separate cutter rings; overlapping shapes are merged, and cut-out holes or interior details are not embossed. Open paths, photos and separate line strokes are refused.',
  },
  {
    question: 'Does the free preview upload my drawing?',
    answer: 'No. The browser reads the SVG and builds the preview on your device; it does not send the outline, filename or settings to Cutterbase. If you choose the $10 custom export, the outline points and three settings are sent to generate and deliver that paid file.',
  },
  {
    question: 'Are the sample cookie cutters free?',
    answer: 'Yes. The heart, star and round samples can be downloaded as STL files at your chosen settings without an account. The $10 charge applies only when you export your own uploaded outline.',
  },
  {
    question: 'What does the watertight check mean?',
    answer: 'Cutterbase checks that the generated surface is closed and every edge joins two triangles consistently, and reports the finished footprint and height in millimetres. That is a geometry check, not a promise that a particular printer, filament or cookie recipe will produce a clean cut or that the cutter is food-safe.',
  },
]);

export function homeStructuredData() {
  const origin = SITE.origin;
  const organization = `${origin}/#organization`;
  const website = `${origin}/#website`;
  const application = `${origin}/#software`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': organization,
        name: 'Cutterbase',
        url: `${origin}/`,
        email: SITE.contactEmail,
        logo: {
          '@type': 'ImageObject',
          url: `${origin}/apple-touch-icon.png`,
          width: 180,
          height: 180,
        },
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer support',
          email: SITE.contactEmail,
          url: `${origin}/contact/`,
        },
      },
      {
        '@type': 'WebSite',
        '@id': website,
        url: `${origin}/`,
        name: 'Cutterbase',
        inLanguage: 'en',
        publisher: { '@id': organization },
      },
      {
        '@type': 'WebPage',
        '@id': `${origin}/#webpage`,
        url: `${origin}/`,
        name: 'Cutterbase — cookie cutter STL maker for your own artwork',
        inLanguage: 'en',
        isPartOf: { '@id': website },
        about: { '@id': application },
        dateModified: '2026-12-23',
        publisher: { '@id': organization },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': application,
        name: 'Cutterbase',
        url: `${origin}/`,
        applicationCategory: 'DesignApplication',
        operatingSystem: 'Web browser',
        browserRequirements: 'JavaScript is required for the maker.',
        isAccessibleForFree: true,
        description: 'A browser cookie cutter maker that turns closed SVG outlines into watertight, millimetre-scale binary STL cutters.',
        codeRepository: 'https://github.com/FindSomeSkills/cutterbase',
        featureList: [
          'Converts one or more closed SVG outlines into cutter meshes',
          'Merges overlapping shapes and puts separate cutter rings into one STL',
          'Sets finished width from 20 to 300 mm, wall thickness from 0.8 to 3 mm and height from 5 to 30 mm',
          'Checks that the generated triangle mesh is watertight',
          'Free browser preview; three original sample STLs can be downloaded free',
          'A paid export is regenerated from the saved design snapshot',
        ],
        offers: {
          '@type': 'Offer',
          price: '10.00',
          priceCurrency: 'USD',
          url: `${origin}/pricing/`,
          description: 'One custom binary STL export for one uploaded SVG design and one set of settings. $10.00 USD before applicable tax, paid once through Waffo.',
        },
        publisher: { '@id': organization },
      },
      {
        '@type': 'FAQPage',
        '@id': `${origin}/#answers`,
        isPartOf: { '@id': website },
        mainEntity: CUTTERBASE_FAQ.map(item => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: { '@type': 'Answer', text: item.answer },
        })),
      },
    ],
  };
}
