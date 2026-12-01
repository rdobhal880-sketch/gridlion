'use client';
import { AnimatePresence, motion, type TargetAndTransition } from 'motion/react';
import { useId } from 'react';
import type { Emotion } from '@/lib/game/tiers.config';
import type { Livery } from '@/lib/teams';
import type { Era } from '@/lib/scene/looks';

export type CamMood = Emotion | 'focused' | 'nervous';

type P = [number, number];
interface Pose { l: [P, P]; r: [P, P]; wheel?: boolean }
/** Arm poses: [elbow, hand] for each arm. Shoulders are fixed at (42,126) and (118,126). */
const POSES: Record<CamMood, Pose> = {
  focused: { l: [[30, 152], [54, 146]], r: [[130, 152], [106, 146]], wheel: true },
  nervous: { l: [[30, 152], [54, 146]], r: [[130, 152], [106, 146]], wheel: true },
  gutted: { l: [[24, 120], [48, 86]], r: [[136, 120], [112, 86]] },
  meh: { l: [[24, 142], [20, 110]], r: [[136, 142], [140, 110]] },
  pleased: { l: [[30, 152], [50, 160]], r: [[140, 128], [128, 98]] },
  ecstatic: { l: [[20, 98], [34, 40]], r: [[140, 98], [126, 40]] },
  legendary: { l: [[18, 66], [64, 16]], r: [[142, 66], [96, 16]] },
  frustrated: { l: [[30, 152], [48, 154]], r: [[138, 110], [102, 54]] },
  dazed: { l: [[32, 150], [42, 162]], r: [[128, 150], [118, 162]] },
};
const SH_L: P = [42, 126];
const SH_R: P = [118, 126];
const arm = (s: P, [e, h]: [P, P]) => `M${s[0]} ${s[1]} Q${e[0]} ${e[1]} ${h[0]} ${h[1]}`;

const HEAD: Record<CamMood, TargetAndTransition> = {
  focused: { y: [0, -1, 0], rotate: 0, transition: { duration: 2.6, repeat: Infinity, ease: 'easeInOut' } },
  nervous: { x: [0, -1.2, 1.2, 0], rotate: 0, transition: { duration: 0.35, repeat: Infinity } },
  gutted: { rotate: 9, y: 6, x: 0, transition: { type: 'spring', stiffness: 120, damping: 12 } },
  meh: { rotate: -6, y: 1, transition: { type: 'spring', stiffness: 160, damping: 14 } },
  pleased: { y: [0, 3, 0, 2, 0], rotate: [0, 3, 0], transition: { duration: 0.9 } },
  ecstatic: { rotate: [0, -6, 6, -4, 0], y: 0, transition: { duration: 1.2 } },
  legendary: { rotate: [0, -4, 4, 0], y: -2, transition: { duration: 1.4 } },
  frustrated: { x: [0, -4, 4, -3, 3, 0], rotate: [0, -3, 3, 0], transition: { duration: 0.6 } },
  dazed: { rotate: [-7, 7, -7], x: [-2, 2, -2], y: 3, transition: { duration: 1.8, repeat: Infinity, ease: 'easeInOut' } },
};
const BODY: Partial<Record<CamMood, TargetAndTransition>> = {
  ecstatic: { y: [0, -10, 0, -8, 0, -5, 0], transition: { duration: 1.4, ease: 'easeOut' } },
  legendary: { y: [0, -9, 0, -7, 0], transition: { duration: 1.6, repeat: 1, ease: 'easeOut' } },
  meh: { y: [0, -4, 0], transition: { duration: 0.7 } },
};

/** Eyes and brows on the fireproof balaclava, seen through the raised visor. */
function Face({ mood, gold }: { mood: CamMood; gold: string }) {
  const ink = '#17152e';
  const brow = { stroke: ink, strokeWidth: 2.6, strokeLinecap: 'round' as const, fill: 'none' };
  const eyeLine = { stroke: ink, strokeWidth: 2.8, strokeLinecap: 'round' as const, fill: 'none' };
  switch (mood) {
    case 'gutted':
      return (<g><path d="M61 67 L74 61" {...brow} /><path d="M99 67 L86 61" {...brow} /><path d="M64 76 Q69 72 74 76" {...eyeLine} /><path d="M86 76 Q91 72 96 76" {...eyeLine} /></g>);
    case 'meh':
      return (<g><path d="M62 66 H74" {...brow} /><path d="M86 63 L98 65" {...brow} /><ellipse cx="69" cy="74" rx="3.4" ry="2.4" fill={ink} /><ellipse cx="91" cy="74" rx="3.4" ry="2.4" fill={ink} /><path d="M64 72 H74 M86 72 H96" stroke="#e9e6f2" strokeWidth="2" /></g>);
    case 'pleased':
      return (<g><path d="M62 64 Q68 60 74 62" {...brow} /><path d="M98 64 Q92 60 86 62" {...brow} /><path d="M63 76 Q69 69 75 76" {...eyeLine} /><path d="M85 76 Q91 69 97 76" {...eyeLine} /></g>);
    case 'ecstatic':
      return (<g><path d="M61 62 Q68 57 75 60" {...brow} /><path d="M99 62 Q92 57 85 60" {...brow} /><circle cx="69" cy="74" r="5" fill={ink} /><circle cx="91" cy="74" r="5" fill={ink} /><circle cx="71" cy="72" r="1.7" fill="#fff" /><circle cx="93" cy="72" r="1.7" fill="#fff" /></g>);
    case 'legendary': {
      const star = (x: number, y: number) => `M${x} ${y - 6.5} l1.9 4.2 4.6 .5 -3.4 3.1 .9 4.6 -4 -2.3 -4 2.3 .9 -4.6 -3.4 -3.1 4.6 -.5z`;
      return (<g><path d="M61 61 Q68 56 75 59" {...brow} /><path d="M99 61 Q92 56 85 59" {...brow} /><path d={star(69, 75)} fill={gold} stroke="#b45309" strokeWidth=".8" /><path d={star(91, 75)} fill={gold} stroke="#b45309" strokeWidth=".8" /></g>);
    }
    case 'frustrated':
      return (<g><path d="M61 62 L75 68" {...brow} strokeWidth={3} /><path d="M99 62 L85 68" {...brow} strokeWidth={3} /><ellipse cx="69" cy="75" rx="3.6" ry="2.2" fill={ink} /><ellipse cx="91" cy="75" rx="3.6" ry="2.2" fill={ink} /></g>);
    case 'dazed': {
      const spiral = (cx: number) => `M${cx} 74 m-1 0 a1 1 0 1 1 2 0 a2.5 2.5 0 1 1 -4 0 a4 4 0 1 1 7 0`;
      return (
        <g>
          <path d="M62 65 L74 62" {...brow} /><path d="M86 66 L98 68" {...brow} />
          <motion.g animate={{ rotate: 360 }} transition={{ duration: 1.6, repeat: Infinity, ease: 'linear' }} style={{ transformOrigin: '69px 74px' }}><path d={spiral(69)} {...eyeLine} strokeWidth={2} /></motion.g>
          <motion.g animate={{ rotate: -360 }} transition={{ duration: 1.6, repeat: Infinity, ease: 'linear' }} style={{ transformOrigin: '91px 74px' }}><path d={spiral(91)} {...eyeLine} strokeWidth={2} /></motion.g>
        </g>
      );
    }
    case 'nervous':
      return (
        <g>
          <path d="M62 66 L74 63" {...brow} /><path d="M98 66 L86 63" {...brow} />
          <motion.g animate={{ x: [-2, 2, -2] }} transition={{ duration: 0.9, repeat: Infinity }}>
            <ellipse cx="69" cy="74" rx="3.2" ry="4" fill={ink} /><ellipse cx="91" cy="74" rx="3.2" ry="4" fill={ink} />
          </motion.g>
        </g>
      );
    default:
      return (
        <g>
          <path d="M62 64 L74 66" {...brow} /><path d="M98 64 L86 66" {...brow} />
          <motion.g animate={{ scaleY: [1, 1, 0.1, 1] }} transition={{ duration: 3.4, repeat: Infinity, times: [0, 0.92, 0.96, 1] }} style={{ transformOrigin: '80px 74px' }}>
            <ellipse cx="69" cy="74" rx="3.2" ry="4.2" fill={ink} /><ellipse cx="91" cy="74" rx="3.2" ry="4.2" fill={ink} />
          </motion.g>
        </g>
      );
  }
}

/**
 * The player's driver, from the chest up, in their team's race suit and helmet colours, acting out
 * every answer (head in hands, a shrug, a thumbs-up, fists in the air, the trophy). Stylised on
 * purpose: no likenesses, logos or real helmet designs.
 */
export default function DriverCam({ mood, livery, number, name, reduced, size, era = 'modern' }: {
  mood: CamMood; livery: Livery; number: string; name: string; reduced: boolean; size?: number; era?: Era;
}) {
  const old = era === '50s' || era === '60s';
  const retro = era === '70s' || era === '80s';
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const pose = POSES[mood];
  const glow = mood === 'legendary' ? '#a855f7' : mood === 'ecstatic' ? '#22c55e' : mood === 'pleased' ? '#facc15' : mood === 'gutted' || mood === 'frustrated' || mood === 'dazed' ? '#ff2d3d' : livery.primary;
  const glove = livery.accent;
  const spring = reduced ? { duration: 0 } : { type: 'spring' as const, stiffness: 170, damping: 15 };
  const id = (k: string) => `${k}-${uid}`;
  return (
    <figure className="m-0 flex flex-col items-center" aria-label={`${name}, ${mood}`}>
      <div className={size ? 'relative' : 'relative aspect-square w-full'} style={size ? { width: size, height: size } : undefined}>
        <svg viewBox="0 -6 160 172" width={size ?? '100%'} height={size ?? '100%'} aria-hidden="true" className="overflow-visible">
          <defs>
            <radialGradient id={id('bg')} cx="50%" cy="55%" r="55%">
              <stop offset="0%" stopColor={glow} stopOpacity="0.5" />
              <stop offset="100%" stopColor={glow} stopOpacity="0" />
            </radialGradient>
            <linearGradient id={id('suit')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
              <stop offset="60%" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.25" />
            </linearGradient>
            <clipPath id={id('torso')}><path d="M14 166 C14 136 38 120 62 115 L98 115 C122 120 146 136 146 166 Z" /></clipPath>
            <linearGradient id={id('helm')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" />
              <stop offset="45%" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.3" />
            </linearGradient>
          </defs>
          <circle cx="80" cy="88" r="76" fill={`url(#${id('bg')})`} />
          {mood === 'legendary' && !reduced && (
            <motion.g animate={{ rotate: 360 }} transition={{ duration: 9, repeat: Infinity, ease: 'linear' }} style={{ transformOrigin: '80px 80px' }} opacity="0.5">
              {Array.from({ length: 12 }, (_, i) => <path key={i} d="M80 80 L76 2 L84 2 Z" fill="#c084fc" transform={`rotate(${i * 30} 80 80)`} />)}
            </motion.g>
          )}

          <motion.g animate={reduced ? undefined : BODY[mood] ?? { y: 0 }}>
            {/* race suit: team colours, side panels, shoulder stripe, collar, zip */}
            <path d="M14 166 C14 136 38 120 62 115 L98 115 C122 120 146 136 146 166 Z" fill={livery.primary} />
            <path d="M14 166 C14 146 22 132 36 124 L46 166 Z" fill={livery.secondary} />
            <path d="M146 166 C146 146 138 132 124 124 L114 166 Z" fill={livery.secondary} />
            <path d="M14 166 C14 136 38 120 62 115 L98 115 C122 120 146 136 146 166 Z" fill={`url(#${id('suit')})`} />
            {retro && (
              <g clipPath={`url(#${id('torso')})`}>
                <rect x="10" y="138" width="140" height="7" fill={livery.secondary} />
                <rect x="10" y="147" width="140" height="3.5" fill={livery.accent} />
              </g>
            )}
            {era === '50s' && <path d="M64 116 L80 132 L72 116 Z M96 116 L80 132 L88 116 Z" fill="#f7f3e8" />}
            {!old && <path d="M28 134 C46 122 114 122 132 134" stroke={livery.accent} strokeWidth="3.5" fill="none" strokeLinecap="round" />}
            <path d="M80 122 V166" stroke="rgba(0,0,0,0.25)" strokeWidth="1.5" />
            <rect x="96" y="138" width="22" height="13" rx="3" fill={livery.secondary} />
            <text x="107" y="148.5" textAnchor="middle" fontFamily="'Barlow Condensed', sans-serif" fontWeight="800" fontSize="10" fill={livery.accent}>{number}</text>
            {/* HANS device (modern era only) */}
            {(era === 'modern' || era === '90s') && <path d="M54 118 Q80 104 106 118 L102 127 Q80 115 58 127 Z" fill="#1c1b24" />}

            {/* steering wheel while concentrating */}
            <AnimatePresence>
              {pose.wheel && (
                <motion.g key="wheel" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }} transition={{ duration: reduced ? 0 : 0.3 }}>
                  <path d="M44 140 Q80 131 116 140 L120 158 Q80 166 40 158 Z" fill="#15151c" stroke="#2a2935" strokeWidth="1.5" />
                  <rect x="70" y="140" width="20" height="9" rx="2" fill="#0f766e" />
                  <rect x="72" y="142" width="16" height="5" rx="1" fill="#2dd4bf" opacity="0.8" />
                  {[[56, 150, '#ff2d3d'], [64, 154, '#facc15'], [96, 154, '#22c55e'], [104, 150, '#3b82f6']].map(([x, y, c]) => <circle key={`${x}`} cx={x as number} cy={y as number} r="2.2" fill={c as string} />)}
                </motion.g>
              )}
            </AnimatePresence>

            {/* helmet with the visor raised */}
            <motion.g animate={reduced ? undefined : HEAD[mood]} style={{ transformOrigin: '80px 110px' }}>
              {old ? (
                <>
                  {/* open-face era: cloth hood, a pudding-basin (50s leather) or shell helmet, goggles, scarf */}
                  <rect x="48" y="56" width="64" height="54" rx="22" fill="#efe6d2" stroke="rgba(0,0,0,0.3)" strokeWidth="1.5" />
                  <path d="M42 70 C42 44 59 30 80 30 C101 30 118 44 118 70 Z" fill={era === '50s' ? '#6b4a2e' : livery.accent} stroke="rgba(0,0,0,0.35)" strokeWidth="1.5" />
                  {era === '50s' ? <path d="M58 66 H102" stroke="#4a3220" strokeWidth="3" /> : <path d="M80 30 V70" stroke={livery.primary} strokeWidth="7" />}
                  <path d="M42 70 C42 44 59 30 80 30 C101 30 118 44 118 70 Z" fill={`url(#${id('helm')})`} />
                  <rect x="42" y="71" width="76" height="6" rx="3" fill="#2b2b2b" />
                  <circle cx="69" cy="75" r="10" fill="#d9eef7" stroke="#3a3a3a" strokeWidth="3" />
                  <circle cx="91" cy="75" r="10" fill="#d9eef7" stroke="#3a3a3a" strokeWidth="3" />
                  <g transform="translate(0 1)"><Face mood={mood} gold="#ffd60a" /></g>
                  <path d="M63 70 q3 -2 6 -1 M85 70 q3 -2 6 -1" stroke="rgba(255,255,255,0.8)" strokeWidth="1.6" fill="none" strokeLinecap="round" />
                  <path d="M50 92 Q80 84 110 92 L108 106 Q80 112 52 106 Z" fill="#f7f3e8" stroke="rgba(0,0,0,0.2)" strokeWidth="1" />
                  <path d="M60 97 Q80 92 100 97" stroke="rgba(0,0,0,0.12)" strokeWidth="1.5" fill="none" />
                </>
              ) : (
                <>
                  <path d="M42 78 C42 46 59 30 80 30 C101 30 118 46 118 78 L118 94 C118 104 110 111 100 111 L60 111 C50 111 42 104 42 94 Z" fill={livery.primary} stroke="rgba(0,0,0,0.35)" strokeWidth="1.5" />
                  <path d="M80 30 C69 30 61 35 56 43 L104 43 C99 35 91 30 80 30 Z" fill={livery.accent} />
                  {retro && <rect x="42" y="47" width="76" height="6" fill={livery.secondary} />}
                  <path d="M42 96 C55 91 105 91 118 96 L118 101 C105 97 55 97 42 101 Z" fill={livery.secondary} />
                  <path d="M42 78 C42 46 59 30 80 30 C101 30 118 46 118 78 L118 94 C118 104 110 111 100 111 L60 111 C50 111 42 104 42 94 Z" fill={`url(#${id('helm')})`} />
                  {/* face opening: balaclava + eyes (a narrower slot on 70s/80s helmets) */}
                  <rect x={retro ? 55 : 52} y={retro ? 61 : 58} width={retro ? 50 : 56} height={retro ? 24 : 29} rx={retro ? 11 : 13} fill="#e9e6f2" stroke="rgba(0,0,0,0.45)" strokeWidth="2" />
                  <Face mood={mood} gold="#ffd60a" />
                  <rect x="49" y={retro ? 50 : 46} width="62" height={retro ? 10 : 12} rx="6" fill="#14122b" opacity="0.92" />
                  <path d={`M56 ${retro ? 53 : 50} H84`} stroke="rgba(255,255,255,0.35)" strokeWidth="2" strokeLinecap="round" />
                  <text x="80" y="107" textAnchor="middle" fontFamily="'Barlow Condensed', sans-serif" fontWeight="800" fontSize="11" fill={livery.accent}>{number}</text>
                </>
              )}
              {mood === 'gutted' && !reduced && (
                <motion.path d="M95 80 q3 5 0 8 q-3 -3 0 -8z" fill="#7dd3fc" initial={{ y: 0, opacity: 0 }} animate={{ y: [0, 0, 16], opacity: [0, 1, 0] }} transition={{ duration: 1.6, repeat: 2, delay: 0.5 }} />
              )}
              {mood === 'nervous' && !reduced && (
                <motion.path d="M112 52 q4 6 0 9 q-4 -3 0 -9z" fill="#7dd3fc" animate={{ y: [0, 10], opacity: [1, 0] }} transition={{ duration: 1.2, repeat: Infinity }} />
              )}
            </motion.g>

            {/* arms + gloves */}
            {([[SH_L, pose.l], [SH_R, pose.r]] as [P, [P, P]][]).map(([sh, p], k) => (
              <g key={k}>
                <motion.path initial={false} animate={{ d: arm(sh, p) }} transition={spring} stroke="rgba(0,0,0,0.35)" strokeWidth="16" strokeLinecap="round" fill="none" />
                <motion.path initial={false} animate={{ d: arm(sh, p) }} transition={spring} stroke={livery.primary} strokeWidth="12.5" strokeLinecap="round" fill="none" />
                <motion.g initial={false} animate={{ x: p[1][0], y: p[1][1] }} transition={spring}>
                  <circle r="9" fill={glove} stroke="rgba(0,0,0,0.4)" strokeWidth="1.5" />
                  <path d="M-5 -3 H5 M-5 1 H5" stroke="rgba(0,0,0,0.25)" strokeWidth="1.3" />
                  {mood === 'pleased' && k === 1 && <rect x="-3" y="-20" width="6.5" height="13" rx="3.2" fill={glove} stroke="rgba(0,0,0,0.4)" strokeWidth="1.3" />}
                </motion.g>
              </g>
            ))}

            {/* the trophy for a Grand Slam */}
            <AnimatePresence>
              {mood === 'legendary' && (
                <motion.g key="cup" initial={{ scale: 0, y: 14 }} animate={{ scale: 1, y: -8 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 14, delay: reduced ? 0 : 0.25 }} style={{ transformOrigin: '80px 20px' }}>
                  <path d="M68 -4 H92 V8 A12 12 0 0 1 68 8 Z" fill="#ffd60a" stroke="#b45309" strokeWidth="1.2" />
                  <path d="M68 0 H62 A6 6 0 0 0 68 11 M92 0 H98 A6 6 0 0 1 92 11" stroke="#ffd60a" strokeWidth="3" fill="none" />
                  <rect x="77" y="19" width="6" height="6" fill="#ffd60a" />
                  <rect x="70" y="24" width="20" height="5" rx="1.5" fill="#ffd60a" stroke="#b45309" strokeWidth="1" />
                  <path d="M73 -1 V7" stroke="rgba(255,255,255,0.7)" strokeWidth="2" strokeLinecap="round" />
                </motion.g>
              )}
            </AnimatePresence>
          </motion.g>

          {mood === 'ecstatic' && !reduced && [0, 1, 2].map((k) => (
            <motion.path key={k} d="M0 -5 L1.5 -1.5 5 0 1.5 1.5 0 5 -1.5 1.5 -5 0 -1.5 -1.5Z" fill="#ffd60a" initial={{ opacity: 0, scale: 0, x: [22, 138, 80][k], y: [30, 30, 14][k] }} animate={{ opacity: [0, 1, 0], scale: [0, 1.4, 0] }} transition={{ duration: 1, delay: 0.3 + k * 0.25, repeat: 1 }} />
          ))}
          {mood === 'dazed' && !reduced && (
            <motion.g animate={{ rotate: 360 }} transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }} style={{ transformOrigin: '80px 24px' }}>
              {[0, 1, 2].map((k) => {
                const a = (k * Math.PI * 2) / 3;
                const x = 80 + Math.cos(a) * 30, y = 24 + Math.sin(a) * 8;
                return <path key={k} d={`M${x} ${y - 5} l1.5 3.5 3.5 .4 -2.6 2.4 .7 3.6 -3.1 -1.8 -3.1 1.8 .7 -3.6 -2.6 -2.4 3.5 -.4z`} fill="#ffd60a" />;
              })}
            </motion.g>
          )}
          {mood === 'frustrated' && !reduced && [0, 1].map((k) => (
            <motion.circle key={k} cx={56 + k * 48} cy="26" r="6" fill="rgba(220,220,235,0.75)" initial={{ opacity: 0, y: 0 }} animate={{ opacity: [0, 0.8, 0], y: -18, scale: [0.6, 1.5] }} transition={{ duration: 1.1, delay: k * 0.25, repeat: 2 }} />
          ))}
        </svg>
      </div>
      <figcaption className="cond -mt-1 flex items-center gap-1.5 rounded-md bg-[#0d0b26]/85 px-2 py-0.5 text-sm font-bold uppercase tracking-wide text-white">
        <span className="h-3 w-1 rounded-sm" style={{ background: livery.primary }} />{name}
      </figcaption>
    </figure>
  );
}
