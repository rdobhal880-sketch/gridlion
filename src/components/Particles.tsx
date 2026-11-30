'use client';
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

export type BurstKind = 'confetti' | 'smoke' | 'sparks' | 'explosion';
export interface ParticlesHandle { burst(kind: BurstKind, x: number, y: number, count?: number): void }

interface P { alive: boolean; x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; rot: number; vr: number; color: string; kind: BurstKind }

const POOL_SIZE = 600;
const CONFETTI = ['#a020f0', '#c77dff', '#7b2cbf', '#e0aaff', '#ffffff'];
const SPARK = ['#ffd400', '#ff8c00', '#ff1e2d', '#ffffff'];

/**
 * Full-screen canvas particle layer with a fixed, pooled particle array (no allocation while
 * animating). The rAF loop only runs while particles are alive.
 */
const Particles = forwardRef<ParticlesHandle, { disabled?: boolean }>(function Particles({ disabled }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pool = useRef<P[]>(Array.from({ length: POOL_SIZE }, () => ({ alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, rot: 0, vr: 0, color: '#fff', kind: 'confetti' as BurstKind })));
  const running = useRef(false);
  const raf = useRef(0);

  const loop = useRef<(t: number) => void>(() => {});
  const last = useRef(0);

  useEffect(() => {
    const c = canvas.current!;
    const g = c.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => { c.width = innerWidth * dpr; c.height = innerHeight * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
    resize();
    addEventListener('resize', resize);
    loop.current = (t: number) => {
      const dt = Math.min(40, t - (last.current || t)) / 1000;
      last.current = t;
      g.clearRect(0, 0, innerWidth, innerHeight);
      let alive = 0;
      for (const p of pool.current) {
        if (!p.alive) continue;
        p.life += dt;
        if (p.life >= p.max) { p.alive = false; continue; }
        alive++;
        const k = p.life / p.max;
        if (p.kind === 'smoke') { p.vx *= 0.98; p.vy -= 8 * dt; p.size += 30 * dt; }
        else { p.vy += (p.kind === 'confetti' ? 380 : 600) * dt; p.vx *= p.kind === 'confetti' ? 0.985 : 0.97; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        g.globalAlpha = p.kind === 'smoke' ? 0.35 * (1 - k) : 1 - k * k;
        g.fillStyle = p.color;
        if (p.kind === 'confetti') {
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
          g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2 * Math.abs(Math.cos(p.rot * 2)) + 1);
          g.restore();
        } else {
          g.beginPath(); g.arc(p.x, p.y, p.size, 0, Math.PI * 2); g.fill();
        }
      }
      g.globalAlpha = 1;
      if (alive) raf.current = requestAnimationFrame(loop.current);
      else { running.current = false; last.current = 0; }
    };
    return () => { removeEventListener('resize', resize); cancelAnimationFrame(raf.current); };
  }, []);

  useImperativeHandle(ref, () => ({
    burst(kind, x, y, count) {
      if (disabled) return;
      const n = count ?? (kind === 'confetti' ? 160 : kind === 'smoke' ? 40 : kind === 'explosion' ? 140 : 60);
      let made = 0;
      for (const p of pool.current) {
        if (made >= n) break;
        if (p.alive) continue;
        made++;
        const a = Math.random() * Math.PI * 2;
        const sp = kind === 'confetti' ? 200 + Math.random() * 520 : kind === 'smoke' ? 20 + Math.random() * 60 : 150 + Math.random() * 450;
        Object.assign(p, {
          alive: true, x, y, life: 0, kind,
          vx: Math.cos(a) * sp, vy: kind === 'confetti' ? -Math.abs(Math.sin(a) * sp) - 150 : Math.sin(a) * sp - (kind === 'smoke' ? 20 : 0),
          max: kind === 'smoke' ? 1.4 + Math.random() : kind === 'confetti' ? 1.6 + Math.random() * 1.2 : 0.6 + Math.random() * 0.6,
          size: kind === 'confetti' ? 7 + Math.random() * 7 : kind === 'smoke' ? 8 + Math.random() * 14 : 1.5 + Math.random() * 2.5,
          rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12,
          color: kind === 'confetti' ? CONFETTI[made % CONFETTI.length] : kind === 'smoke' ? (Math.random() < 0.5 ? '#6b7079' : '#8d929a') : SPARK[made % SPARK.length],
        });
      }
      if (!running.current) { running.current = true; raf.current = requestAnimationFrame(loop.current); }
    },
  }), [disabled]);

  return <canvas ref={canvas} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 h-full w-full" />;
});
export default Particles;
