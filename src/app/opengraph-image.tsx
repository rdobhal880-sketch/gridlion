import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ALL_STAGES } from '@/lib/game/tiers.config';

export const alt = 'GRIDLION, the F1 rarity game. Seven questions a day: the rarer your answer, the further your car goes.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const font = (weight: number) => readFile(join(process.cwd(), `node_modules/@fontsource/titillium-web/files/titillium-web-latin-${weight}-normal.woff`));

/** The picture shown when somebody shares the link in a chat or on social media. Built once, at build time. */
export default async function Image() {
  const [heavy, bold] = await Promise.all([font(900), font(700)]);
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', color: '#f5f3ff', fontFamily: 'Titillium', background: 'linear-gradient(180deg, #141233 0%, #3b1f5c 62%, #c2475e 100%)' }}>
        <div style={{ display: 'flex', flexDirection: 'column', padding: '64px 72px 0' }}>
          <div style={{ display: 'flex', fontSize: 168, fontWeight: 900, letterSpacing: -6, lineHeight: 1, transform: 'skewX(-10deg)', marginLeft: 14 }}>GRIDLION</div>
          <div style={{ display: 'flex', fontSize: 46, fontWeight: 700, lineHeight: 1.25, marginTop: 28, maxWidth: 980 }}>Seven F1 questions a day. The rarer your answer, the further your car goes.</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', gap: 16, padding: '0 72px 48px' }}>
            {ALL_STAGES.map((s) => (
              <div key={s.id} style={{ display: 'flex', width: 132, height: 92, borderRadius: 16, alignItems: 'center', justifyContent: 'center', fontSize: 44, fontWeight: 900, background: s.color, color: s.id === 'grandslam' ? '#ffffff' : '#141233' }}>+{s.points}</div>
            ))}
          </div>
          <div style={{ display: 'flex' }}>
            {Array.from({ length: 20 }, (_, i) => <div key={i} style={{ display: 'flex', width: 60, height: 26, background: i % 2 ? '#f5f3ff' : '#ff2d3d' }} />)}
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: 'Titillium', data: heavy, weight: 900 }, { name: 'Titillium', data: bold, weight: 700 }] },
  );
}
