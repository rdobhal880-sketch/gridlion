'use client';
import { useEffect, useRef } from 'react';

/**
 * Background speed lines on a canvas: more, longer and faster as top speed rises.
 * Pauses when the tab is hidden; disabled for reduced motion.
 */
export default function SpeedLines({ speed, reduced }: { speed: number; reduced: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const speedRef = useRef(speed);
  speedRef.current = speed;

  useEffect(() => {
    if (reduced) return;
    const c = ref.current;
    if (!c) return;
    const g = c.getContext('2d');
    if (!g) return;
    let raf = 0;
    let w = 0, h = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      w = c.clientWidth; h = c.clientHeight;
      c.width = Math.floor(w * dpr); c.height = Math.floor(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(c);
    resize();
    // Pooled lines: fixed array, recycled when they leave the screen.
    const lines = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), len: Math.random(), v: 0.5 + Math.random() }));
    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(50, t - last) / 1000;
      last = t;
      const k = Math.min(1, speedRef.current / 1400); // 0 → 1 intensity
      g.clearRect(0, 0, w, h);
      const active = Math.floor(10 + k * 60);
      g.lineWidth = 1;
      for (let i = 0; i < active; i++) {
        const l = lines[i];
        l.x -= dt * l.v * (0.15 + k * 1.6);
        if (l.x < -0.3) { l.x = 1.05; l.y = Math.random(); l.len = Math.random(); }
        const x = l.x * w, y = l.y * h, len = (30 + l.len * 120) * (0.4 + k * 1.4);
        const grad = g.createLinearGradient(x, y, x + len, y);
        grad.addColorStop(0, `rgba(255,255,255,${0.02 + k * 0.12})`);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.strokeStyle = grad;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y); g.stroke();
      }
      raf = requestAnimationFrame(loop);
    };
    const onVis = () => { cancelAnimationFrame(raf); if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); } };
    document.addEventListener('visibilitychange', onVis);
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('visibilitychange', onVis); };
  }, [reduced]);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 h-full w-full" />;
}
