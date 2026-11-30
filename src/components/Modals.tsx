'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PURPLE_LAP, TIERS } from '@/lib/game/tiers.config';
import { useSettings } from '@/lib/client/settings';
import { configureAudio } from '@/lib/client/audio';
import TierBadge from './TierBadge';
import CarSvg from './CarSvg';

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', onKey);
    ref.current?.focus();
    return () => removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
            className="panel max-h-[88vh] w-full max-w-lg overflow-y-auto p-5 outline-none" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="label text-2xl">{title}</h2>
              <button className="btn btn-ghost !min-h-[40px] !px-3" onClick={onClose} aria-label="Close">✕</button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const STEPS: { title: string; body: ReactNode; art: ReactNode }[] = [
  {
    title: 'Lights out',
    body: 'Every day at 00:00 UTC there are two Grands Prix: Normal (for every fan) and Niche (for the anoraks). Each has 7 prompts, the same for everyone, with 25 seconds per prompt.',
    art: <div className="flex justify-center gap-2">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="h-8 w-8 rounded-full bg-[#ff1e2d]" style={{ animation: `blink 1.2s ${i * 0.15}s infinite` }} />)}</div>,
  },
  {
    title: 'Go rare, go fast',
    body: 'Type as many guesses as you like: a wrong one just says "That\'s incorrect" and you keep going until the clock runs out. Spelling mistakes are fixed for you. Your first correct answer counts, and the rarer it is, the more km/h it adds. Hamilton for "raced for Ferrari"? Grandstand. Nicola Larini? Pole Position.',
    art: <div className="w-48"><CarSvg color="#ff1e2d" number={16} /></div>,
  },
  {
    title: 'Nine tiers',
    body: <span className="flex flex-wrap gap-1.5">{TIERS.map((t) => <TierBadge key={t.id} tier={t.id} small />)}</span>,
    art: <div className="num text-4xl font-extrabold">+5 → +230</div>,
  },
  {
    title: 'Find the Purple Lap',
    body: `Each prompt hides one gem: rare, fun and gettable. Find it for ${PURPLE_LAP.speed[0] + 50} km/h. Re-using an answer you already scored today is a Red Flag. Share your grid, not your answers.`,
    art: <TierBadge tier="purple" />,
  },
];

export function HowToPlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);
  useEffect(() => { if (open) setStep(0); }, [open]);
  const s = STEPS[step];
  return (
    <Modal open={open} onClose={onClose} title="HOW TO PLAY">
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} className="space-y-4">
          <div className="flex h-24 items-center justify-center rounded-xl bg-black/30">{s.art}</div>
          <p className="label text-sm text-mute">STEP {step + 1} OF {STEPS.length}</p>
          <h3 className="text-2xl font-black">{s.title}</h3>
          <div className="text-lg">{s.body}</div>
        </motion.div>
      </AnimatePresence>
      <div className="mt-5 flex items-center justify-between gap-2">
        <div className="flex gap-1.5">{STEPS.map((_, i) => <span key={i} className={`h-2 w-6 rounded ${i === step ? 'bg-[#ff1e2d]' : 'bg-line'}`} />)}</div>
        <div className="flex gap-2">
          {step > 0 && <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>BACK</button>}
          <button className="btn btn-red" onClick={() => (step < STEPS.length - 1 ? setStep(step + 1) : onClose())}>{step < STEPS.length - 1 ? 'NEXT' : "LET'S RACE"}</button>
        </div>
      </div>
    </Modal>
  );
}

function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3">
      <span><span className="font-semibold">{label}</span>{hint && <span className="block text-sm text-mute">{hint}</span>}</span>
      <input type="checkbox" className="h-6 w-11 cursor-pointer accent-[#ff1e2d]" checked={value} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function SettingsPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useSettings();
  useEffect(() => { configureAudio({ enabled: s.sound, volume: s.volume }); }, [s.sound, s.volume]);
  return (
    <Modal open={open} onClose={onClose} title="GARAGE SETTINGS">
      <div className="space-y-2 divide-y divide-line">
        <Toggle label="Sound" value={s.sound} onChange={(v) => s.set('sound', v)} />
        <label className="flex min-h-[44px] items-center justify-between gap-3 pt-2">
          <span className="font-semibold">Volume</span>
          <input type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => s.set('volume', Number(e.target.value))} className="w-40 accent-[#ff1e2d]" aria-label="Volume" />
        </label>
        <Toggle label="Haptics" hint="Vibration on mobile" value={s.haptics} onChange={(v) => s.set('haptics', v)} />
        <Toggle label="Recognised-name preview" hint="Shows ✓ Kimi Räikkönen under the box as you type" value={s.preview} onChange={(v) => s.set('preview', v)} />
        <label className="flex min-h-[44px] items-center justify-between gap-3 pt-2">
          <span className="font-semibold">Motion</span>
          <select value={s.motion} onChange={(e) => s.set('motion', e.target.value as typeof s.motion)} className="h-10 rounded-lg border border-line bg-panel px-2 text-base">
            <option value="system">Match my device</option><option value="reduced">Reduced (simple fades)</option><option value="full">Full</option>
          </select>
        </label>
        <label className="flex min-h-[44px] items-center justify-between gap-3 pt-2">
          <span className="font-semibold">Theme</span>
          <select value={s.theme} onChange={(e) => s.set('theme', e.target.value as typeof s.theme)} className="h-10 rounded-lg border border-line bg-panel px-2 text-base">
            <option value="dark">Dark</option><option value="light">Light</option>
          </select>
        </label>
      </div>
    </Modal>
  );
}

export function Faq() {
  const qa: [string, string][] = [
    ['How is rarity worked out?', 'Every driver, team, circuit and engine has a 0–100 familiarity score blended from career numbers (starts, wins, titles), how recently they raced, and a hand-tuned name-recognition rating. For each prompt the valid answers are ranked, so rarity is always relative: Alonso is Grandstand for "Spanish driver" but a different story for a narrower prompt. Once there are enough players, real answer counts take over.'],
    ['What is the Purple Lap?', 'One answer per prompt chosen for being rare AND fun AND gettable: never simply the most obscure name in the database. It is worth 300 km/h and comes with a fact.'],
    ['What counts as valid?', 'Only World Championship races (1950 onwards, including the Indy 500 rounds of 1950–60). "Raced for" means started a race for that team.'],
    ['What happens when I\'m wrong?', 'You see "That\'s incorrect" and keep guessing until the 25 seconds run out. Only your first correct answer scores. The game never quietly "corrects" a wrong answer into a right one, and if several people share a name it asks which one you meant (the clock stops while you choose).'],
    ['Normal or Niche?', 'Normal is for every fan: famous teams, modern eras, lots of ways in. Niche is for the anoraks: older seasons, stacked questions, single races. They have different prompts and separate streaks.'],
    ['Can I answer with cars?', 'Some prompts ask for cars, like "Name an F1 car built by Ferrari". Type the model name (F2004, MP4/4, RB19, Lotus 72). Lettered versions such as 72B/72D count as the same car.'],
    ['Where does the data come from?', 'f1db (github.com/f1db/f1db), licensed CC BY 4.0, refreshed weekly after race weekends.'],
    ['Is this official?', 'No. GRIDLION is an unofficial fan game, not affiliated with Formula 1, the FIA or any team. No official logos or photos are used.'],
  ];
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-16">
      <h1 className="label text-4xl">📋 FAQ</h1>
      {qa.map(([q, a]) => (
        <details key={q} className="panel p-4" open={q.startsWith('How is')}>
          <summary className="cursor-pointer text-lg font-bold">{q}</summary>
          <p className="mt-2 text-mute">{a}</p>
        </details>
      ))}
    </div>
  );
}
