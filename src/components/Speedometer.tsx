'use client';
import { motion, useSpring, useTransform } from 'motion/react';
import { useEffect } from 'react';

const MAX = 2100; // 7 prompts × 300 km/h (Purple Lap)
const START = -120; // degrees
const SWEEP = 240;

/** Analogue + digital gauge that sweeps to the new top speed with spring easing. */
export default function Speedometer({ speed, size = 180, reduced = false }: { speed: number; size?: number; reduced?: boolean }) {
  const spring = useSpring(0, reduced ? { duration: 0.2, bounce: 0 } : { stiffness: 55, damping: 14, mass: 1 });
  useEffect(() => { spring.set(speed); }, [speed, spring]);
  const angle = useTransform(spring, (v) => START + (Math.min(v, MAX) / MAX) * SWEEP);
  const text = useTransform(spring, (v) => Math.round(v).toLocaleString('en-GB'));
  const arc = useTransform(spring, (v) => Math.min(v, MAX) / MAX);

  const r = 80;
  const ticks = Array.from({ length: 8 }, (_, i) => i * 300);
  const polar = (deg: number, rad: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [100 + rad * Math.cos(a), 100 + rad * Math.sin(a)];
  };
  const [sx, sy] = polar(START, r);
  const [ex, ey] = polar(START + SWEEP, r);
  const track = `M ${sx} ${sy} A ${r} ${r} 0 1 1 ${ex} ${ey}`;

  return (
    <div className="relative" style={{ width: size, height: size * 0.82 }} role="img" aria-label={`Top speed ${speed} kilometres per hour`}>
      <svg viewBox="0 0 200 164" className="absolute inset-0 h-full w-full">
        <path d={track} stroke="rgb(var(--line))" strokeWidth="10" fill="none" strokeLinecap="round" />
        <motion.path d={track} stroke="url(#spd)" strokeWidth="10" fill="none" strokeLinecap="round" style={{ pathLength: arc }} />
        <defs>
          <linearGradient id="spd" x1="0" x2="1">
            <stop offset="0" stopColor="#22d36b" />
            <stop offset="0.55" stopColor="#ffd400" />
            <stop offset="1" stopColor="#ff1e2d" />
          </linearGradient>
        </defs>
        {ticks.map((t) => {
          const deg = START + (t / MAX) * SWEEP;
          const [x1, y1] = polar(deg, 66);
          const [x2, y2] = polar(deg, 72);
          const [lx, ly] = polar(deg, 55);
          return (
            <g key={t}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgb(var(--mute))" strokeWidth="2" />
              <text x={lx} y={ly + 3} textAnchor="middle" fontSize="8" fill="rgb(var(--mute))" fontFamily="JetBrains Mono, monospace">{t / 100}</text>
            </g>
          );
        })}
        <motion.g style={{ rotate: angle, originX: '100px', originY: '100px' }}>
          <line x1="100" y1="100" x2="100" y2="34" stroke="#ff1e2d" strokeWidth="3.5" strokeLinecap="round" />
        </motion.g>
        <circle cx="100" cy="100" r="7" fill="#ff1e2d" />
        <circle cx="100" cy="100" r="3" fill="rgb(var(--bg))" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center leading-none">
        <motion.span className="num text-[clamp(1.5rem,5vw,2.1rem)] font-extrabold">{text}</motion.span>
        <span className="label ml-1 text-xs text-mute">KM/H</span>
      </div>
    </div>
  );
}
