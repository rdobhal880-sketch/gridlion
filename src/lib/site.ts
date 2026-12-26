/** The site's own address, for links in previews and the sitemap. Set NEXT_PUBLIC_SITE_URL when a custom domain is added. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://gridlion.vercel.app').replace(/\/$/, '');
export const SITE_TITLE = 'GRIDLION: the F1 rarity game';
export const SITE_DESC = 'Seven F1 questions a day. Name a correct answer: the rarer it is, the further your car goes.';
