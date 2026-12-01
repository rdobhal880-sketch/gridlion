import type { TierId } from '@/lib/game/tiers.config';

/** Small pictogram for each stage (decorative: the stage name is always printed next to it). */
export default function StageIcon({ id, size = 64, color }: { id: TierId | 'none'; size?: number; color: string }) {
  const common = { width: size, height: size, viewBox: '0 0 64 64', 'aria-hidden': true as const };
  switch (id) {
    case 'blowout':
      return (
        <svg {...common}>
          <circle cx="32" cy="34" r="22" fill="#18171f" />
          <circle cx="32" cy="34" r="17" fill="none" stroke="#e10600" strokeWidth="2" />
          <circle cx="32" cy="34" r="10" fill="#3a3946" />
          <path d="M44 14 l4 8 6-4 -2 7 8 1 -7 4" fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M18 50 q4 -6 10 -2 q4 -8 12 -2" fill="none" stroke="#18171f" strokeWidth="4" strokeLinecap="round" />
        </svg>
      );
    case 'q2':
    case 'q3':
      return (
        <svg {...common}>
          <rect x="6" y="12" width="52" height="40" rx="9" fill={color} />
          <rect x="6" y="12" width="52" height="10" rx="5" fill="rgba(0,0,0,0.18)" />
          <text x="32" y="45" textAnchor="middle" fontFamily="'Barlow Condensed', sans-serif" fontWeight="800" fontStyle="italic" fontSize="26" fill="#141233">{id.toUpperCase()}</text>
        </svg>
      );
    case 'winner':
      return (
        <svg {...common}>
          <path d="M20 10 h24 v14 a12 12 0 0 1 -24 0 z" fill={color} />
          <path d="M20 14 h-8 a8 8 0 0 0 8 12 M44 14 h8 a8 8 0 0 1 -8 12" fill="none" stroke={color} strokeWidth="3.5" />
          <rect x="29" y="34" width="6" height="10" fill={color} />
          <rect x="21" y="44" width="22" height="7" rx="2" fill={color} />
          <path d="M26 14 v9" stroke="rgba(255,255,255,0.6)" strokeWidth="3" strokeLinecap="round" />
          <g transform="translate(40 40)">{[0, 1, 2].map((r) => [0, 1, 2].map((c) => ((r + c) % 2 ? null : <rect key={`${r}${c}`} x={c * 6} y={r * 6} width="6" height="6" fill="#f5f3ff" />)))}<rect width="18" height="18" fill="none" stroke="#f5f3ff" strokeWidth="1" /></g>
        </svg>
      );
    case 'grandslam':
      return (
        <svg {...common}>
          <g stroke={color} strokeWidth="3" strokeLinecap="round" opacity="0.7">
            {Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return <line key={i} x1={32 + Math.cos(a) * 22} y1={32 + Math.sin(a) * 22} x2={32 + Math.cos(a) * 29} y2={32 + Math.sin(a) * 29} />; })}
          </g>
          <circle cx="32" cy="32" r="18" fill={color} />
          <path d="M32 19 l3.8 8.2 9 1 -6.7 6 1.9 8.8 -8 -4.6 -8 4.6 1.9 -8.8 -6.7 -6 9 -1z" fill="#ffd60a" />
        </svg>
      );
    default:
      // red flag on its pole
      return (
        <svg {...common}>
          <rect x="16" y="8" width="4" height="50" rx="2" fill="#d4d4d8" />
          <path d="M20 10 C30 6 36 16 48 11 L48 33 C36 38 30 28 20 32 Z" fill={color} />
          <path d="M20 10 C30 6 36 16 48 11 L48 16 C36 21 30 11 20 15 Z" fill="rgba(255,255,255,0.25)" />
        </svg>
      );
  }
}
