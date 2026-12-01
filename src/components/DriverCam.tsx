'use client';
import { motion, type TargetAndTransition } from 'motion/react';
import { useId } from 'react';
import type { Emotion } from '@/lib/game/tiers.config';
import type { Livery } from '@/lib/teams';

export type CamMood = Emotion | 'focused' | 'nervous';

const MOTION: Record<CamMood, TargetAndTransition> = {
  focused: { y: [0, -1.5, 0], transition: { duration: 2.4, repeat: Infinity, ease: 'easeInOut' } },
  nervous: { x: [0, -1.5, 1.5, 0], transition: { duration: 0.4, repeat: Infinity } },
  gutted: { rotate: [0, 9, 7, 9], y: [0, 6, 6, 6], x: [0, -3, 3, -2, 0], transition: { duration: 1.4, ease: 'easeOut' } },
  meh: { rotate: [0, -6, -4], transition: { duration: 0.8 } },
  pleased: { y: [0, -6, 0, -4, 0], transition: { duration: 0.9, ease: 'easeOut' } },
  ecstatic: { y: [0, -14, 0, -10, 0, -6, 0], rotate: [0, -4, 4, -3, 0], transition: { duration: 1.4, ease: 'easeOut' } },
  legendary: { y: [0, -16, 0, -12, 0], scale: [1, 1.08, 1, 1.05, 1], transition: { duration: 1.5, repeat: 1, ease: 'easeOut' } },
  frustrated: { x: [0, -5, 5, -4, 4, -2, 0], transition: { duration: 0.6 } },
};

/** LED-visor eyes: the helmet does the acting (no real faces). */
function Eyes({ mood, c }: { mood: CamMood; c: string }) {
  const s = { stroke: c, strokeWidth: 3.2, strokeLinecap: 'round' as const, fill: 'none' };
  switch (mood) {
    case 'gutted':
      return (<g {...s}><path d="M50 70 L62 67" /><path d="M90 70 L78 67" /><path d="M52 77 Q57 73 62 77" /><path d="M78 77 Q83 73 88 77" /></g>);
    case 'meh':
      return (<g {...s}><path d="M51 75 H63" /><path d="M77 75 H89" /><path d="M50 69 L63 70" opacity="0.6" /></g>);
    case 'pleased':
      return (<g {...s}><path d="M51 78 Q57 69 63 78" /><path d="M77 78 Q83 69 89 78" /></g>);
    case 'ecstatic':
      return (<g><circle cx="57" cy="75" r="6.5" fill={c} /><circle cx="83" cy="75" r="6.5" fill={c} /><circle cx="59" cy="73" r="2" fill="#0b0a18" /><circle cx="85" cy="73" r="2" fill="#0b0a18" /></g>);
    case 'legendary': {
      const star = (x: number, y: number) => `M${x} ${y - 7} l2.2 4.6 5 .6 -3.7 3.4 1 5 -4.5 -2.5 -4.5 2.5 1 -5 -3.7 -3.4 5 -.6z`;
      return (<g fill="#ffd60a" stroke="#ffd60a" strokeWidth="1"><path d={star(57, 75)} /><path d={star(83, 75)} /></g>);
    }
    case 'frustrated':
      return (<g {...s}><path d="M51 70 L62 75 L51 80" /><path d="M89 70 L78 75 L89 80" /></g>);
    case 'nervous':
      return (<g fill={c}><motion.g animate={{ x: [-3, 3, -3] }} transition={{ duration: 0.8, repeat: Infinity }}><ellipse cx="57" cy="75" rx="3.5" ry="5" /><ellipse cx="83" cy="75" rx="3.5" ry="5" /></motion.g></g>);
    default:
      return (
        <motion.g fill={c} animate={{ scaleY: [1, 1, 0.1, 1] }} transition={{ duration: 3.2, repeat: Infinity, times: [0, 0.92, 0.96, 1] }} style={{ transformOrigin: '70px 75px' }}>
          <ellipse cx="57" cy="75" rx="4" ry="5.5" /><ellipse cx="83" cy="75" rx="4" ry="5.5" />
        </motion.g>
      );
  }
}

/**
 * Onboard "driver cam": the player's favourite driver, as a helmet in their team's colours,
 * reacting to every answer. Stylised on purpose: no likenesses.
 */
export default function DriverCam({ mood, livery, number, name, reduced, size }: {
  mood: CamMood; livery: Livery; number: string; name: string; reduced: boolean; size?: number;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const glow = mood === 'legendary' ? '#a855f7' : mood === 'ecstatic' ? '#22c55e' : mood === 'gutted' || mood === 'frustrated' ? '#ff2d3d' : livery.accent;
  return (
    <figure className="m-0 flex flex-col items-center" aria-label={`${name} on the driver cam`}>
      <div className={size ? 'relative' : 'relative aspect-square w-full'} style={size ? { width: size, height: size } : undefined}>
        <svg viewBox="0 0 140 140" width={size ?? '100%'} height={size ?? '100%'} aria-hidden="true" className="overflow-visible">
          <defs>
            <radialGradient id={`cam-bg-${uid}`} cx="50%" cy="45%" r="55%">
              <stop offset="0%" stopColor={glow} stopOpacity="0.45" />
              <stop offset="100%" stopColor={glow} stopOpacity="0" />
            </radialGradient>
            <linearGradient id={`cam-visor-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#2a2650" />
              <stop offset="60%" stopColor="#0b0a18" />
            </linearGradient>
            <filter id={`cam-glow-${uid}`} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          </defs>
          <circle cx="70" cy="70" r="66" fill={`url(#cam-bg-${uid})`} />
          {mood === 'legendary' && !reduced && (
            <motion.g animate={{ rotate: 360 }} transition={{ duration: 8, repeat: Infinity, ease: 'linear' }} style={{ transformOrigin: '70px 70px' }} opacity="0.55">
              {Array.from({ length: 12 }, (_, i) => <path key={i} d="M70 70 L66 4 L74 4 Z" fill="#c084fc" transform={`rotate(${i * 30} 70 70)`} />)}
            </motion.g>
          )}
          <motion.g key={mood} animate={reduced ? undefined : MOTION[mood]} style={{ transformOrigin: '70px 110px' }}>
            {/* helmet */}
            <path d="M28 84 C28 44 48 24 70 24 C92 24 112 44 112 84 L112 100 C112 111 104 118 93 118 L47 118 C36 118 28 111 28 100 Z" fill={livery.primary} stroke="rgba(0,0,0,0.35)" strokeWidth="1.5" />
            <path d="M70 24 C60 24 52 30 47 38 L93 38 C88 30 80 24 70 24 Z" fill={livery.accent} />
            <path d="M28 92 C40 88 100 88 112 92 L112 100 C100 96 40 96 28 100 Z" fill={livery.secondary} />
            <path d="M40 42 C34 52 32 62 32 70" stroke="rgba(255,255,255,0.45)" strokeWidth="4" strokeLinecap="round" fill="none" />
            {/* visor */}
            <rect x="40" y="58" width="60" height="32" rx="14" fill={`url(#cam-visor-${uid})`} stroke="rgba(0,0,0,0.5)" strokeWidth="2" />
            <g filter={`url(#cam-glow-${uid})`}><Eyes mood={mood} c={livery.accent === '#141414' ? '#ffffff' : livery.accent} /></g>
            <path d="M46 63 Q60 60 74 62" stroke="rgba(255,255,255,0.25)" strokeWidth="2" fill="none" strokeLinecap="round" />
            <text x="70" y="112" textAnchor="middle" fontFamily="'Barlow Condensed', sans-serif" fontWeight="800" fontSize="15" fill={livery.accent}>{number}</text>
            {mood === 'gutted' && !reduced && (
              <motion.path d="M90 82 q3 5 0 8 q-3 -3 0 -8z" fill="#7dd3fc" initial={{ y: 0, opacity: 0 }} animate={{ y: [0, 0, 18], opacity: [0, 1, 0] }} transition={{ duration: 1.6, repeat: 2, delay: 0.6 }} />
            )}
            {mood === 'nervous' && !reduced && (
              <motion.path d="M106 52 q4 6 0 9 q-4 -3 0 -9z" fill="#7dd3fc" animate={{ y: [0, 10], opacity: [1, 0] }} transition={{ duration: 1.2, repeat: Infinity }} />
            )}
          </motion.g>
          {/* glove: fist pump for the big results */}
          {(mood === 'ecstatic' || mood === 'legendary') && (
            <motion.g initial={{ y: 40, opacity: 0 }} animate={reduced ? { y: 0, opacity: 1 } : { y: [40, -4, 6, -4, 4, 0], opacity: 1, rotate: [0, -10, 6, -8, 0] }} transition={{ duration: 1.2, delay: 0.15 }} style={{ transformOrigin: '122px 120px' }}>
              <rect x="114" y="74" width="14" height="44" rx="5" fill={livery.secondary} />
              <rect x="110" y="56" width="22" height="22" rx="8" fill={livery.accent} stroke="rgba(0,0,0,0.35)" strokeWidth="1.5" />
              <path d="M114 62 h14 M114 67 h14" stroke="rgba(0,0,0,0.25)" strokeWidth="1.5" />
            </motion.g>
          )}
          {mood === 'frustrated' && !reduced && [0, 1].map((k) => (
            <motion.circle key={k} cx={52 + k * 36} cy="22" r="6" fill="rgba(220,220,235,0.7)" initial={{ opacity: 0, y: 0 }} animate={{ opacity: [0, 0.8, 0], y: -18, scale: [0.6, 1.4] }} transition={{ duration: 1.1, delay: k * 0.25, repeat: 2 }} />
          ))}
        </svg>
      </div>
      <figcaption className="cond -mt-1 flex items-center gap-1.5 rounded-md bg-[#0d0b26]/80 px-2 py-0.5 text-sm font-bold uppercase tracking-wide text-white">
        <span className="h-3 w-1 rounded-sm" style={{ background: livery.primary }} />{name}
      </figcaption>
    </figure>
  );
}
