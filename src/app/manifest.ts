import type { MetadataRoute } from 'next';
import { SITE_DESC, SITE_TITLE } from '@/lib/site';

/** Lets phones add the game to the home screen and open it full screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_TITLE, short_name: 'GRIDLION', description: SITE_DESC, id: '/', start_url: '/', display: 'standalone',
    background_color: '#141233', theme_color: '#141233', categories: ['games', 'sports'],
    icons: ['192', '512'].flatMap((s) => (['any', 'maskable'] as const).map((purpose) => ({ src: `/app-icon/${s}`, sizes: `${s}x${s}`, type: 'image/png', purpose }))),
  };
}
