'use client';
import { useEffect, useState } from 'react';
import { msUntilNextDay } from '@/lib/daily/schedule';

const pad = (n: number) => String(n).padStart(2, '0');

/** "Lights out in 07:42:13" until the next 00:00 UTC. Calls onRollover when the day changes. */
export default function Countdown({ onRollover, prefix = 'Lights out in' }: { onRollover?: () => void; prefix?: string }) {
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      const left = msUntilNextDay(Date.now());
      setMs(left);
      if (left <= 1000) onRollover?.();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [onRollover]);
  if (ms === null) return <span className="num">--:--:--</span>;
  const s = Math.floor(ms / 1000);
  return (
    <span>
      {prefix} <span className="num font-bold">{pad(Math.floor(s / 3600))}:{pad(Math.floor((s % 3600) / 60))}:{pad(s % 60)}</span>
    </span>
  );
}
