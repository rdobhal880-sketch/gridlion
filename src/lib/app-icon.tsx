import { ImageResponse } from 'next/og';

/** The home-screen icon: the site icon's mark on a full square (phones round the corners themselves). */
export function appIcon(px: number) {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#141233' }}>
        <svg viewBox="0 0 64 64" width={px} height={px}>
          <path d="M12 43 L23 23 L52 23 L41 43 Z" fill="#ff1e2d" />
          <path d="M27 30 L47 30 L43.5 36.5 L23.5 36.5 Z" fill="#141233" />
        </svg>
      </div>
    ),
    { width: px, height: px },
  );
}
