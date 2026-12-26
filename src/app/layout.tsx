import type { Metadata, Viewport } from 'next';
// Self-hosted fonts: no third-party requests.
import '@fontsource/titillium-web/latin-400.css';
import '@fontsource/titillium-web/latin-600.css';
import '@fontsource/titillium-web/latin-700.css';
import '@fontsource/titillium-web/latin-700-italic.css';
import '@fontsource/titillium-web/latin-900.css';
import '@fontsource/titillium-web/latin-ext-600.css';
import '@fontsource/titillium-web/latin-ext-700.css';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/barlow-condensed/latin-800-italic.css';
import './globals.css';
import { SITE_DESC, SITE_TITLE, SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESC,
  applicationName: 'GRIDLION',
  appleWebApp: { capable: true, title: 'GRIDLION', statusBarStyle: 'black' },
  openGraph: { type: 'website', siteName: 'GRIDLION', title: SITE_TITLE, description: SITE_DESC, url: '/' },
  twitter: { card: 'summary_large_image', title: SITE_TITLE, description: SITE_DESC },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#141233',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
