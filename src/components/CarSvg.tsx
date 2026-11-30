/** A generic open-wheel car in side profile, drawn from simple shapes. No real team liveries. */
export default function CarSvg({ color = '#ff1e2d', number, className, ghost = false }: { color?: string; number?: string | number; className?: string; ghost?: boolean }) {
  return (
    <svg viewBox="0 0 220 64" className={className} aria-hidden="true" style={ghost ? { opacity: 0.45 } : undefined}>
      <defs>
        <linearGradient id={`body-${color}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="1" />
          <stop offset="1" stopColor={color} stopOpacity="0.7" />
        </linearGradient>
      </defs>
      {/* shadow */}
      <ellipse cx="112" cy="58" rx="98" ry="4" fill="black" opacity="0.35" />
      {/* rear wing */}
      <rect x="6" y="10" width="26" height="6" rx="1.5" fill={color} />
      <rect x="8" y="10" width="4" height="26" rx="1" fill="#1b1e23" />
      {/* engine cover + body */}
      <path d="M14 38 L30 22 L78 18 L96 12 L112 12 L124 22 L176 30 L210 38 L210 44 L14 44 Z" fill={`url(#body-${color})`} />
      {/* sidepod highlight */}
      <path d="M70 30 L150 30 L172 36 L70 38 Z" fill="white" opacity="0.14" />
      {/* cockpit & halo */}
      <path d="M100 22 L122 22 L118 16 L104 16 Z" fill="#0b0d10" />
      <path d="M96 22 Q110 6 128 22" stroke="#0b0d10" strokeWidth="3" fill="none" />
      {/* front wing */}
      <rect x="188" y="44" width="28" height="4" rx="1.5" fill={color} />
      {/* number */}
      {number !== undefined && (
        <g>
          <circle cx="150" cy="34" r="7" fill="white" />
          <text x="150" y="37.5" textAnchor="middle" fontSize="9" fontWeight="800" fontFamily="JetBrains Mono, monospace" fill="#0b0d10">{number}</text>
        </g>
      )}
      {/* wheels */}
      {[42, 178].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="44" r="13" fill="#141619" />
          <circle cx={cx} cy="44" r="6" fill="#3a3f47" />
          <circle cx={cx} cy="44" r="13" fill="none" stroke="#ffd400" strokeWidth="1.2" strokeDasharray="4 6" opacity="0.8" />
        </g>
      ))}
    </svg>
  );
}
