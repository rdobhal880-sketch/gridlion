'use client';
import { useEffect, useRef } from 'react';
import { paintCarPreview } from '@/lib/scene/car';
import type { Livery } from '@/lib/teams';

/** A static side view of a car in the given livery. */
export default function CarPreview({ livery, number, className }: { livery: Livery; number: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const paint = () => paintCarPreview(c, livery, number);
    paint();
    let ok = true;
    void document.fonts?.ready.then(() => { if (ok) paint(); });
    const ro = new ResizeObserver(paint);
    ro.observe(c);
    return () => { ok = false; ro.disconnect(); };
  }, [livery, number]);
  return <canvas ref={ref} aria-hidden="true" className={`block w-full ${className ?? ''}`} />;
}
