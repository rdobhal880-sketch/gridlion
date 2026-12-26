'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ALL_STAGES, SECONDS_BY_MODE } from '@/lib/game/tiers.config';
import { useSettings } from '@/lib/client/settings';
import { configureAudio } from '@/lib/client/audio';
import { useGarage } from '@/lib/client/garage';
import { liveryFor } from '@/lib/teams';
import { useTrack } from '@/lib/client/track';
import { ERA_LABEL } from '@/lib/scene/looks';
import { applySave, makeSave, readSave } from '@/lib/client/savefile';
import StageIcon from './StageIcon';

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
        <motion.div className="fixed inset-0 z-40 flex items-end justify-center bg-[#0d0b26]/60 p-3 backdrop-blur-sm sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
            className="glass max-h-[88vh] w-full max-w-lg overflow-y-auto p-5 outline-none" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-2xl font-black italic">{title}</h2>
              <button className="btn btn-ghost !min-h-[40px] !px-3" onClick={onClose} aria-label="Close">✕</button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const STEPS: { title: string; body: ReactNode }[] = [
  {
    title: 'Two Grands Prix a day',
    body: `Every day at 00:00 UTC there are two races: Normal, for every fan, and Niche, for the anoraks. Each has 7 questions, the same for everyone. Normal gives you ${SECONDS_BY_MODE.normal} seconds a question, Niche ${SECONDS_BY_MODE.niche}.`,
  },
  {
    title: 'Keep guessing',
    body: 'Type as many answers as you like. A wrong one just says “That’s incorrect” and you go again until the clock runs out. Spelling mistakes are fixed for you. If two people share a surname, you’ll be asked to type the full name.',
  },
  {
    title: 'Rarer goes further',
    body: (
      <ul className="space-y-1.5">
        {ALL_STAGES.map((s) => (
          <li key={s.id} className="flex items-center gap-2.5">
            <StageIcon id={s.id} color={s.color} size={28} />
            <span className="font-bold" style={{ color: s.color }}>{s.name}</span>
            <span className="cond ml-auto text-mute">+{s.points} pts · {s.meters.toLocaleString('en-GB')} m</span>
          </li>
        ))}
      </ul>
    ),
  },
  {
    title: 'Your car, your driver',
    body: 'Before your first race you pick a team and a driver from the current grid. Every answer sends your car down the road, and your driver reacts. Pick any circuit from F1 history for the background; old ones bring their era’s car and kit. Each question has one hidden gem: find it for a Grand Slam. The same name can score on more than one question. Run out of time and it’s a red flag.',
  },
];

export function HowToPlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);
  useEffect(() => { if (open) setStep(0); }, [open]);
  const s = STEPS[step];
  return (
    <Modal open={open} onClose={onClose} title="How to play">
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} className="space-y-3">
          <h3 className="text-xl font-bold">{s.title}</h3>
          <div className="text-lg leading-relaxed text-ink/90">{s.body}</div>
        </motion.div>
      </AnimatePresence>
      <div className="mt-5 flex items-center justify-between gap-2">
        <div className="flex gap-1.5" aria-label={`Page ${step + 1} of ${STEPS.length}`}>{STEPS.map((_, i) => <span key={i} className={`h-1.5 w-6 rounded-full ${i === step ? 'bg-ink' : 'bg-white/15'}`} />)}</div>
        <div className="flex gap-2">
          {step > 0 && <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>Back</button>}
          <button className="btn btn-primary" onClick={() => (step < STEPS.length - 1 ? setStep(step + 1) : onClose())}>{step < STEPS.length - 1 ? 'Next' : 'Let’s race'}</button>
        </div>
      </div>
    </Modal>
  );
}

function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-3 py-1.5">
      <span><span className="font-semibold">{label}</span>{hint && <span className="block text-sm text-mute">{hint}</span>}</span>
      <button type="button" role="switch" aria-checked={value} aria-label={label} onClick={() => onChange(!value)}
        className={`relative h-7 w-12 flex-none rounded-full transition-colors ${value ? 'bg-[#22c55e]' : 'bg-white/15'}`}>
        <span className={`absolute left-0 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${value ? 'translate-x-[22px]' : 'translate-x-0.5'}`} />
      </button>
    </div>
  );
}

/** Save everything to a file, or load one from another device. */
function SaveRow() {
  const file = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, setPending] = useState<Record<string, string> | null>(null);
  const save = async () => {
    const f = new File([makeSave()], `gridlion-save-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
    try { if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }); return; } } catch (e) { if ((e as Error).name === 'AbortError') return; }
    const url = URL.createObjectURL(f);
    const a = document.createElement('a');
    a.href = url; a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <div className="py-3">
      <span className="font-semibold">Save file</span>
      <span className="block text-sm text-mute">Moves your streaks, trophies, garage and leagues to another device. Keep it to yourself: whoever has it can play as you.</span>
      <div className="mt-2 flex flex-wrap gap-2">
        <button className="btn btn-ghost !min-h-[44px]" onClick={() => void save()}>Save to a file</button>
        <button className="btn btn-ghost !min-h-[44px]" onClick={() => file.current?.click()}>Load a file</button>
        <input ref={file} type="file" accept=".json,application/json" className="hidden" aria-label="Load a save file" onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          setPending(null); setNote(null);
          f?.text().then((t) => setPending(readSave(t))).catch((x: Error) => setNote(x.message));
        }} />
      </div>
      <div role="status">
        {note && <p className="mt-2 font-semibold text-[#ff8a94]">{note}</p>}
        {pending && (
          <div className="mt-2 rounded-xl bg-white/10 p-3">
            <p className="font-semibold">This replaces the results on this device.</p>
            <div className="mt-2 flex gap-2">
              <button className="btn btn-primary !min-h-[44px]" onClick={() => { try { applySave(pending); location.reload(); } catch (x) { setPending(null); setNote((x as Error).message); } }}>Replace and load</button>
              <button className="btn btn-ghost !min-h-[44px]" onClick={() => setPending(null)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function SettingsPanel({ open, onClose, onGarage, onTrack }: { open: boolean; onClose: () => void; onGarage: () => void; onTrack: () => void }) {
  const s = useSettings();
  const garage = useGarage((g) => g.garage);
  const track = useTrack();
  useEffect(() => { configureAudio({ enabled: s.sound, volume: s.volume }); }, [s.sound, s.volume]);
  return (
    <Modal open={open} onClose={onClose} title="Settings">
      <div className="divide-y divide-white/10">
        <div className="flex min-h-[56px] items-center justify-between gap-3 pb-3">
          <span>
            <span className="font-semibold">Your garage</span>
            <span className="flex items-center gap-1.5 text-sm text-mute">
              {garage ? (<><span className="h-3 w-1 rounded-sm" style={{ background: liveryFor(garage.teamId).primary }} />{garage.driverName} · {garage.teamName}</>) : 'Not chosen yet'}
            </span>
          </span>
          <button className="btn btn-ghost !min-h-[40px]" onClick={onGarage}>{garage ? 'Change' : 'Choose'}</button>
        </div>
        <div className="flex min-h-[56px] items-center justify-between gap-3 py-2">
          <span>
            <span className="font-semibold">Background circuit</span>
            <span className="block text-sm text-mute">{track.auto ? `Following the calendar: ${track.meta.name}` : `${track.meta.name}${track.era !== 'modern' ? ` · ${ERA_LABEL[track.era]} car and kit` : ''}`}</span>
          </span>
          <button className="btn btn-ghost !min-h-[40px]" onClick={onTrack}>Change</button>
        </div>
        <Toggle label="Sound" value={s.sound} onChange={(v) => s.set('sound', v)} />
        <label className="flex min-h-[48px] items-center justify-between gap-3">
          <span className="font-semibold">Volume</span>
          <input type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => s.set('volume', Number(e.target.value))} className="w-40 cursor-pointer accent-[#22c55e] disabled:opacity-40" aria-label="Volume" disabled={!s.sound} />
        </label>
        <Toggle label="Haptics" hint="Vibration on phones" value={s.haptics} onChange={(v) => s.set('haptics', v)} />
        <Toggle label="Name preview" hint="Shows the name we recognise as you type" value={s.preview} onChange={(v) => s.set('preview', v)} />
        <label className="flex min-h-[48px] items-center justify-between gap-3">
          <span className="font-semibold">Motion</span>
          <span className="relative">
            <select value={s.motion} onChange={(e) => s.set('motion', e.target.value as typeof s.motion)}
              className="h-10 cursor-pointer appearance-none rounded-full border border-white/15 bg-white/10 pl-4 pr-9 text-base font-semibold text-white outline-none transition hover:bg-white/15 focus-visible:border-white/60">
              <option className="bg-[#1e1b46] text-white" value="system">Match my device</option>
              <option className="bg-[#1e1b46] text-white" value="reduced">Reduced (still scene)</option>
              <option className="bg-[#1e1b46] text-white" value="full">Full</option>
            </select>
            <svg aria-hidden="true" viewBox="0 0 12 8" className="pointer-events-none absolute right-3.5 top-1/2 h-2 w-3 -translate-y-1/2"><path d="M1 1l5 5 5-5" stroke="#f5f3ff" strokeWidth="1.8" fill="none" strokeLinecap="round" /></svg>
          </span>
        </label>
        <SaveRow />
      </div>
    </Modal>
  );
}

export function Faq() {
  const qa: [string, string][] = [
    ['How is rarity worked out?', 'Every driver, team, circuit, engine and car has a 0–100 familiarity score blended from career numbers (starts, wins, titles), how recently they raced, and a hand-tuned name-recognition rating. For each question the correct answers are ranked against each other, so rarity is always relative. Once there are enough players, real answer counts take over.'],
    ['What do the stages mean?', 'Tyre Blowout: almost everyone says it. Eliminated in Q2: common. Qualified for Q3: a good answer fewer people find. Race Winner: a deep cut. Grand Slam: the question’s hidden gem, picked for being rare, fun and gettable.'],
    ['Why can’t I see the other answers?', 'The answers stay on our server, so nobody can look them up in the page. You only ever see your own answers and how far they took you.'],
    ['What counts?', 'Only World Championship races (1950 onwards, including the Indy 500 rounds of 1950–60). “Raced for” means started a race for that team.'],
    ['What happens when I’m wrong?', 'You see “That’s incorrect” and keep guessing until the clock runs out. Only your first correct answer scores. A wrong answer is never quietly “corrected” into a right one. If several people share a surname, you’re asked to type the full name, and that doesn’t count as a wrong guess.'],
    ['How do “today’s players” work?', 'Every finished race is counted once, and your result is placed on the curve of everyone who has finished today. Until enough people have finished, the curve is our estimate of how players answer today’s questions, and it says so.'],
    ['Normal or Niche?', 'Normal is for every fan: famous teams, modern eras, plenty of ways in. Niche is for the anoraks: older seasons, stacked questions, single races. They have different questions and separate streaks.'],
    ['How does Head to head work?', 'One person hosts a private room and shares the 5-character code. Up to 8 drivers answer the same questions at the same time. The host picks the time per question, how many questions and Normal or Niche. Rarer answers score more, an answer nobody else in the room gave earns +10, and after each question everyone’s answers are revealed on the timing screen. Top scorer takes pole. To race people you don’t know, tap Quick race or join a room from the public list. Public races start 30 seconds after a second driver joins, and everyone goes by their driver’s name.'],
    ['How does a friends league work?', 'Start a league, share its code, and race the daily Grands Prix as usual. Points from Normal and Niche are added up from Monday to Sunday (UTC), then the table starts again. Up to 30 people can join.'],
    ['What are themed packs?', 'Ten questions on one subject, like Ferrari, Monaco or the 1980s. They’re free and you can race them again to beat your best.'],
    ['Can I move to a new phone?', 'Yes. Open Settings, choose Save to a file, send the file to your new phone, and use Load a file there. It carries your streaks, trophies, garage and leagues.'],
    ['How do I put GRIDLION on my home screen?', 'On an iPhone, open the site in Safari, tap the Share button, then Add to Home Screen. On Android, open the Chrome menu and tap Add to Home screen.'],
    ['What is Unlimited?', 'A paid mode with questions that never run out: thousands of them, in a fresh order every run, in Normal or Niche. You keep going until you call “Box box”. An access code unlocks it free for a week.'],
    ['Can I answer with cars?', 'Some questions ask for cars, like “Name an F1 car built by Ferrari”. Type the model name (F2004, MP4/4, RB19, Lotus 72). Lettered versions such as 72B/72D count as the same car.'],
    ['Which drivers can I pick for my garage?', 'Everyone who started the most recent Grand Prix, with the team they drove for. The list updates by itself through the season.'],
    ['Where does the data come from?', 'f1db (github.com/f1db/f1db), licensed CC BY 4.0, refreshed after race weekends.'],
    ['Is this official?', 'No. GRIDLION is an unofficial fan game, not affiliated with Formula 1, the FIA or any team. No official logos, liveries or photos are used: the cars wear plain team colours.'],
  ];
  return (
    <div className="relative z-10 mx-auto max-w-3xl space-y-3 px-4 pb-[34vh]">
      <h1 className="text-4xl font-black italic">Questions and answers</h1>
      {qa.map(([q, a]) => (
        <details key={q} className="glass p-4" open={q.startsWith('How is')}>
          <summary className="cursor-pointer text-lg font-bold">{q}</summary>
          <p className="mt-2 text-mute">{a}</p>
        </details>
      ))}
    </div>
  );
}
