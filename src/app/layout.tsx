import type { Metadata, Viewport } from 'next';
// Self-hosted fonts (latin subsets only): no third-party requests, works offline.
import '@fontsource/titillium-web/latin-400.css';
import '@fontsource/titillium-web/latin-600.css';
import '@fontsource/titillium-web/latin-700.css';
import '@fontsource/titillium-web/latin-900.css';
import '@fontsource/barlow-condensed/latin-500.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import '@fontsource/jetbrains-mono/latin-800.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'GRIDLION: the F1 rarity game',
  description: 'Seven F1 prompts a day. Name a valid answer: the rarer it is, the faster you go.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0b0d10',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        {/* Apply the saved theme before paint (no flash). */}
        <script
          dangerouslySetInnerHTML={{
            __html: "try{var s=JSON.parse(localStorage.getItem('gridlion:settings')||'{}');if(s.theme==='light'){document.documentElement.classList.remove('dark');document.documentElement.classList.add('light')}}catch(e){}",
          }}
        />
      </head>
      <body className="carbon min-h-full">{children}</body>
    </html>
  );
}
