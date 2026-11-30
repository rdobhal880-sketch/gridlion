'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { F1DB } from '@/lib/data/db';
import type { DailyPoolItem, Mode } from '@/lib/daily/types';
import { dailyPuzzle } from '@/lib/daily/schedule';
import { resolvePrompt, templateById } from '@/lib/game/prompts/templates';
import { buildContext, evaluateEntity, evaluateInput, type Outcome, type PickCandidate, type PromptContext } from '@/lib/game/evaluate';
import { resolve } from '@/lib/matcher';
import { MAX_INPUT_LENGTH } from '@/lib/matcher/normalize';
import { DAILY_SECONDS_PER_PROMPT } from '@/lib/game/tiers.config';
import { loadProgress, saveProgress, secondsLeft, usedKeys, type AnswerRecord, type DayProgress } from '@/lib/client/progress';
import { sfx, unlockAudio, vibrate } from '@/lib/client/audio';
import { useReducedMotion, useSettings } from '@/lib/client/settings';
import StartLights from './StartLights';
import PromptCard from './PromptCard';
import Picker from './Picker';
import AnswerResult from './TierReveal';
import Classification from './Classification';
import Speedometer from './Speedometer';
import SpeedLines from './SpeedLines';
import Particles, { type ParticlesHandle } from './Particles';
import ResultsScreen from './ResultsScreen';
import TrackProgress from './TrackProgress';

type Phase = 'intro' | 'lights' | 'prompt' | 'checking' | 'reveal' | 'done';
const DIFF_LABEL: Record<string, string> = { easy: 'Warm-up lap', medium: 'Medium', hard: 'Hard', veryhard: 'Very hard', wildcard: 'Wildcard' };
export const MODE_LABEL: Record<Mode, string> = { normal: 'Normal', niche: 'Niche' };

interface Wrong { id: number; text: string; sub?: string; tone: 'incorrect' | 'flag' }

export default function DailyGame({ db, pool, deny, dayIndex, archive, mode, onExit, onArchive }: {
  db: F1DB; pool: DailyPoolItem[]; deny: { input: string; entity: string }[];
  dayIndex: number; archive: boolean; mode: Mode; onExit: () => void; onArchive: () => void;
}) {
  const puzzle = useMemo(() => dailyPuzzle(pool, dayIndex, mode), [pool, dayIndex, mode]);
  const [progress, setProgress] = useState<DayProgress>(() => loadProgress(mode, puzzle.date, puzzle.gp, archive));
  const reduced = useReducedMotion();
  const settings = useSettings();
  const particles = useRef<ParticlesHandle>(null);

  const idx = progress.answers.length;
  const [phase, setPhase] = useState<Phase>(() => (progress.finished ? 'done' : idx > 0 || progress.shownAt[0] ? 'prompt' : 'intro'));
  const [revealIdx, setRevealIdx] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [picker, setPicker] = useState<{ reason: string; candidates: PickCandidate[]; input: string; openedAt: number } | null>(null);
  const [left, setLeft] = useState(DAILY_SECONDS_PER_PROMPT);
  const inputRef = useRef<HTMLInputElement>(null);

  const contexts = useRef(new Map<number, PromptContext>());
  const ctxFor = useCallback((i: number): PromptContext | null => {
    const item = puzzle.prompts[i];
    if (!item) return null;
    let c = contexts.current.get(i);
    if (!c) { c = buildContext(db, resolvePrompt(item.spec, db), item.gem.id, deny); contexts.current.set(i, c); }
    return c;
  }, [db, deny, puzzle]);

  const commit = useCallback((p: DayProgress) => { saveProgress(p); setProgress({ ...p }); }, []);

  // Record when a prompt is first shown — the clock keeps running across reloads.
  useEffect(() => {
    if (phase !== 'prompt' || progress.finished || progress.shownAt[idx]) return;
    commit({ ...progress, shownAt: { ...progress.shownAt, [idx]: Date.now() } });
  }, [phase, idx, progress, commit]);

  useEffect(() => { if (phase === 'prompt' && !picker) inputRef.current?.focus(); }, [phase, idx, picker]);

  const record = useCallback((rec: AnswerRecord) => {
    const misses = progress.misses?.[progress.answers.length] ?? 0;
    const p = { ...progress, answers: [...progress.answers, { ...rec, misses }] };
    commit(p);
    setInput(''); setWrong(null); setPicker(null);
    setRevealIdx(p.answers.length - 1);
    if (rec.status === 'ok') sfx.whoosh();
    setPhase('checking');
    setTimeout(() => {
      setPhase('reveal');
      sfx.tier(rec.tier === 'none' ? 'grandstand' : rec.tier);
      if (rec.tier === 'none') sfx.dnf();
      const cx = innerWidth / 2, cy = innerHeight * 0.45;
      if (rec.tier === 'purple') { particles.current?.burst('confetti', cx, cy); vibrate([60, 40, 120], settings.haptics); }
      else if (rec.tier === 'none') { particles.current?.burst('smoke', cx, cy + 60); vibrate(80, settings.haptics); }
      else if (['podium', 'frontrow', 'pole'].includes(rec.tier)) particles.current?.burst('sparks', cx, cy, 60);
      else if (rec.tier === 'parcferme' || rec.tier === 'backmarker') { particles.current?.burst('sparks', cx, cy, 30); vibrate(40, settings.haptics); }
    }, reduced ? 150 : 550);
  }, [progress, commit, reduced, settings.haptics]);

  const toRecord = useCallback((o: Outcome, i: number): AnswerRecord | null => {
    const item = puzzle.prompts[i];
    if (o.status !== 'ok') return null;
    return { key: item.key, text: item.text, gem: item.gem, input: o.input, status: 'ok', entityId: o.entityId, name: o.name, corrected: o.corrected, tier: o.tier.id, speed: o.speed, pct: o.pct, share: o.share, isGem: o.isGem, badges: o.badges };
  }, [puzzle]);

  /** Wrong answer: "That's incorrect" — shake, flash, count it, keep the clock running. */
  const incorrect = useCallback((text: string, sub?: string) => {
    sfx.error();
    vibrate(30, settings.haptics);
    setWrong({ id: Date.now(), text, sub, tone: 'incorrect' });
    const misses = { ...(progress.misses ?? {}), [idx]: (progress.misses?.[idx] ?? 0) + 1 };
    commit({ ...progress, misses });
    setInput('');
    inputRef.current?.focus();
  }, [progress, idx, commit, settings.haptics]);

  const handleOutcome = useCallback((o: Outcome) => {
    switch (o.status) {
      case 'empty': return;
      case 'unknown': return incorrect("That's incorrect", `We don't know “${o.input}”: check the spelling and keep trying.`);
      case 'incorrect': return incorrect("That's incorrect", `${o.name} doesn't fit. Keep trying!`);
      case 'redflag':
        sfx.error();
        setWrong({ id: Date.now(), text: '🚩 Red flag', sub: o.reason, tone: 'flag' });
        setInput('');
        return;
      case 'pick':
        sfx.pick();
        setPicker({ reason: o.reason, candidates: o.candidates, input: o.input, openedAt: Date.now() });
        return;
      default: {
        const rec = toRecord(o, idx);
        if (rec) record(rec);
      }
    }
  }, [idx, record, toRecord, incorrect]);

  const kindOf = useCallback((key: string) => templateById.get(key.split(':')[0])?.kind ?? 'driver', []);

  const submit = () => {
    unlockAudio();
    const ctx = ctxFor(idx);
    if (!ctx || phase !== 'prompt' || picker) return;
    handleOutcome(evaluateInput(input, ctx, usedKeys(progress, kindOf)));
  };

  const closePicker = useCallback(() => {
    setPicker((pk) => {
      if (pk) commit({ ...progress, pausedMs: { ...progress.pausedMs, [idx]: (progress.pausedMs[idx] ?? 0) + (Date.now() - pk.openedAt) } });
      return null;
    });
  }, [progress, idx, commit]);

  const pick = useCallback((id: string) => {
    const ctx = ctxFor(idx);
    if (!ctx || !picker) return;
    // Picker time doesn't count against the clock.
    const paused = { ...progress, pausedMs: { ...progress.pausedMs, [idx]: (progress.pausedMs[idx] ?? 0) + (Date.now() - picker.openedAt) } };
    commit(paused);
    const o = evaluateEntity(id, picker.input, ctx, usedKeys(progress, kindOf), true);
    setPicker(null);
    if (o.status === 'redflag') { setWrong({ id: Date.now(), text: '🚩 Red flag', sub: o.reason, tone: 'flag' }); return; }
    if (o.status === 'incorrect') { incorrect("That's incorrect", `${o.name} doesn't fit. Keep trying!`); return; }
    const rec = toRecord(o, idx);
    if (rec) record(rec);
  }, [ctxFor, idx, picker, progress, kindOf, toRecord, record, commit, incorrect]);

  // Prompt clock (paused while the picker is open).
  useEffect(() => {
    if (phase !== 'prompt' || picker) return;
    let lastWhole = Math.ceil(secondsLeft(progress, idx));
    const id = setInterval(() => {
      const s = secondsLeft(progress, idx);
      setLeft(s);
      const whole = Math.ceil(s);
      if (whole !== lastWhole && whole <= 5 && whole > 0) sfx.tick();
      lastWhole = whole;
      if (s <= 0) {
        clearInterval(id);
        const item = puzzle.prompts[idx];
        record({ key: item.key, text: item.text, gem: item.gem, input: (inputRef.current?.value ?? '').trim(), status: 'timeout', tier: 'none', speed: 0 });
      }
    }, 100);
    setLeft(secondsLeft(progress, idx));
    return () => clearInterval(id);
  }, [phase, picker, progress, idx, puzzle, record]);

  const next = useCallback(() => {
    setRevealIdx(null);
    if (progress.answers.length >= puzzle.prompts.length) {
      commit({ ...progress, finished: true });
      sfx.flag();
      if (!reduced) particles.current?.burst('confetti', innerWidth / 2, innerHeight * 0.3, 120);
      setPhase('done');
    } else setPhase('prompt');
    try { window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); } catch { /* ignore */ }
  }, [progress, puzzle, commit, reduced]);

  useEffect(() => {
    if (phase !== 'reveal') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); next(); } };
    const t = setTimeout(() => addEventListener('keydown', onKey), 400);
    return () => { clearTimeout(t); removeEventListener('keydown', onKey); };
  }, [phase, next]);

  // Live "recognised" preview (entity recognition only — never says whether it fits the prompt).
  const ctx = ctxFor(Math.min(idx, puzzle.prompts.length - 1));
  const preview = useMemo(() => {
    if (!settings.preview || !ctx || input.trim().length < 3) return null;
    const r = resolve(input, ctx.index);
    if (r.type === 'none') return null;
    const names = r.ids.map((id) => db.get(ctx.prompt.kind, id)?.name).filter(Boolean) as string[];
    if (r.type === 'unsure') return `Close to: ${names.slice(0, 3).join(' / ')}`;
    return names.length === 1 ? `✓ ${names[0]}` : `${names.length} matches: ${names.slice(0, 3).join(' / ')}${names.length > 3 ? '…' : ''}`;
  }, [input, ctx, db, settings.preview]);

  const total = progress.answers.reduce((s, a) => s + a.speed, 0);
  const revealed = revealIdx !== null ? progress.answers[revealIdx] : null;
  const revealCtx = revealIdx !== null ? ctxFor(revealIdx) : null;
  const shownIdx = phase === 'checking' || phase === 'reveal' ? revealIdx ?? idx : idx;
  const misses = progress.misses?.[idx] ?? 0;
  const lowTime = phase === 'prompt' && !picker && left <= 5;

  if (phase === 'done') {
    return (
      <>
        <Particles ref={particles} disabled={reduced} />
        <ResultsScreen progress={progress} puzzle={puzzle} onMenu={onExit} onArchive={onArchive} reduced={reduced} />
      </>
    );
  }

  return (
    <div className="relative">
      <SpeedLines speed={total} reduced={reduced} />
      <Particles ref={particles} disabled={reduced} />
      {/* last 5 seconds: red vignette pulse */}
      <AnimatePresence>
        {lowTime && !reduced && (
          <motion.div key="vignette" aria-hidden="true" className="pointer-events-none fixed inset-0 z-20"
            style={{ boxShadow: 'inset 0 0 160px 40px rgba(255,30,45,.45)' }}
            initial={{ opacity: 0 }} animate={{ opacity: [0.4, 1, 0.4] }} exit={{ opacity: 0 }} transition={{ duration: 1, repeat: Infinity }} />
        )}
      </AnimatePresence>

      <div className="relative mx-auto max-w-3xl space-y-4 px-4 pb-16">
        <div className="relative z-10 space-y-2 rounded-xl bg-bg/70 p-1 backdrop-blur-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="label truncate text-xs text-mute sm:text-sm">{archive ? '📼 ARCHIVE · doesn\'t count toward your streak' : 'DAILY GRAND PRIX'}</p>
              <h2 className="label flex flex-wrap items-center gap-x-2 gap-y-1 text-2xl sm:text-3xl">
                GP #{puzzle.gp}
                <span className={`rounded-md px-2 text-sm sm:text-base ${mode === 'niche' ? 'bg-[#a020f0] text-white' : 'bg-ink text-bg'}`}>{MODE_LABEL[mode].toUpperCase()}</span>
                <span className="hidden text-lg text-mute sm:inline">{puzzle.date}</span>
              </h2>
            </div>
            <div className="flex-none"><Speedometer speed={total} size={118} reduced={reduced} /></div>
          </div>
          <TrackProgress answers={progress.answers} current={idx} total={puzzle.prompts.length} reduced={reduced} />
        </div>

        <AnimatePresence mode="wait">
          {phase === 'intro' && (
            <motion.div key="intro" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="panel space-y-4 p-6 text-center">
              <p className="label text-xl text-mute">7 PROMPTS · {DAILY_SECONDS_PER_PROMPT} SECONDS EACH · AS MANY GUESSES AS YOU LIKE</p>
              <p className="mx-auto max-w-lg text-lg">Name a valid answer before the clock runs out. Wrong guesses just say <b>“That&apos;s incorrect”</b>: keep going. The <b>rarer</b> your answer, the <b>faster</b> you go. Find the hidden <span className="font-bold text-[#c77dff]">Purple Lap</span> for +300 km/h.</p>
              <button className="btn btn-red text-2xl" onClick={() => { unlockAudio(); setPhase('lights'); }} autoFocus>START ENGINE</button>
            </motion.div>
          )}
          {phase === 'lights' && (
            <motion.div key="lights" exit={{ opacity: 0 }}>
              <StartLights reduced={reduced} onDone={() => setPhase('prompt')} />
            </motion.div>
          )}
          {(phase === 'prompt' || phase === 'checking' || phase === 'reveal') && puzzle.prompts[shownIdx] && (
            <motion.div key={`p${shownIdx}`} exit={{ opacity: 0, x: reduced ? 0 : -60 }} transition={{ duration: 0.25 }} className="space-y-4 pt-6">
              <PromptCard index={shownIdx} total={puzzle.prompts.length} difficulty={DIFF_LABEL[puzzle.prompts[shownIdx].difficulty]} reduced={reduced}>
                <h1 className="text-balance text-[clamp(1.6rem,4.6vw,2.6rem)] font-black leading-[1.08]">{puzzle.prompts[shownIdx].text}</h1>
              </PromptCard>

              <AnimatePresence mode="wait">
                {phase === 'prompt' && (picker ? (
                  <motion.div key="picker" exit={{ opacity: 0 }}>
                    <Picker reason={picker.reason} candidates={picker.candidates} onPick={pick} onCancel={closePicker} reduced={reduced} />
                  </motion.div>
                ) : (
                  <motion.form key="form" exit={{ opacity: 0, y: -20 }} onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-2">
                    <div className="h-2 overflow-hidden rounded bg-line" aria-hidden="true">
                      <div className="h-full origin-left rounded" style={{ transform: `scaleX(${left / DAILY_SECONDS_PER_PROMPT})`, background: left <= 5 ? '#ff1e2d' : left <= 10 ? '#ffd400' : '#22c55e', transition: 'transform 100ms linear' }} />
                    </div>
                    <motion.div key={wrong?.id ?? 0} animate={wrong && !reduced ? { x: [0, -12, 10, -7, 4, 0] } : undefined} transition={{ duration: 0.4 }} className="relative flex gap-2">
                      <div className="relative w-full">
                        <input
                          ref={inputRef}
                          value={input}
                          onChange={(e) => { setInput(e.target.value.slice(0, MAX_INPUT_LENGTH)); if (wrong?.tone === 'flag') setWrong(null); }}
                          maxLength={MAX_INPUT_LENGTH}
                          aria-label="Your answer"
                          aria-describedby="answer-feedback"
                          autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false} enterKeyHint="go"
                          placeholder="Type your answer…"
                          className="answer h-14 w-full rounded-xl border-2 border-line bg-panel px-4 text-xl font-semibold text-ink outline-none focus:border-[#ff1e2d]"
                        />
                        {/* red flash on a wrong answer (opacity only) */}
                        {wrong && <motion.span key={wrong.id} aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-xl ring-4 ring-[#ff1e2d]" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.9 }} />}
                      </div>
                      <button type="submit" className="btn btn-red h-14 px-5">GO</button>
                    </motion.div>
                    <div className="flex min-h-6 items-center justify-between gap-3 text-sm">
                      <span className="truncate text-[#22c55e]" aria-live="polite">{preview}</span>
                      <span className="flex flex-none items-center gap-2">
                        {misses > 0 && <span className="label text-[#ff6b74]" aria-label={`${misses} incorrect guesses`}>{'✖'.repeat(Math.min(misses, 5))}{misses > 5 ? `+${misses - 5}` : ''}</span>}
                        <span className={`num ${left <= 5 ? 'font-bold text-[#ff6b74]' : 'text-mute'}`}>{left.toFixed(1)}s</span>
                      </span>
                    </div>
                    <div id="answer-feedback" role="status" aria-live="assertive" className="min-h-[3.5rem]">
                      <AnimatePresence mode="popLayout">
                        {wrong && (
                          <motion.div key={wrong.id} initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6, y: -8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0 }}
                            transition={{ type: 'spring', stiffness: 500, damping: 22 }}
                            className={`rounded-xl px-4 py-2 text-center ${wrong.tone === 'flag' ? 'bg-[#ffd400]/20' : 'bg-[#ff1e2d]/20'}`}>
                            <p className="label text-2xl">{wrong.tone === 'incorrect' ? '❌ ' : ''}{wrong.text}</p>
                            {wrong.sub && <p className="text-sm text-mute">{wrong.sub}</p>}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </motion.form>
                ))}
                {phase === 'checking' && (
                  <motion.div key="checking" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center justify-center gap-2 py-6" aria-live="polite">
                    {[0, 1, 2].map((k) => <motion.span key={k} className="h-3 w-10 rounded-sm" initial={{ opacity: 0.2 }} animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 0.5, delay: k * 0.12, repeat: Infinity }} style={{ background: ['#ffd400', '#22c55e', '#a020f0'][k] }} />)}
                    <span className="label ml-2 text-mute">TIMING…</span>
                  </motion.div>
                )}
                {phase === 'reveal' && revealed && revealCtx && (
                  <motion.div key={`r${revealIdx}`} initial={reduced ? { opacity: 0 } : { opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 24 }} className="space-y-4">
                    <AnswerResult a={revealed} reduced={reduced} />
                    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduced ? 0 : 0.9 }}
                      className={`panel p-4 ${revealed.isGem ? 'border-[#a020f0]' : 'border-[#a020f0]/50'}`}>
                      <p className="label text-sm text-[#c77dff]">⏱ {revealed.isGem ? 'YOU FOUND THE PURPLE LAP!' : "THIS PROMPT'S PURPLE LAP"}</p>
                      {!revealed.isGem && <p className="text-lg font-bold">{revealed.gem.name}</p>}
                      <p className="text-mute">{revealed.gem.fact}</p>
                    </motion.div>
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduced ? 0 : 1.1 }}>
                      <Classification ctx={revealCtx} yourId={revealed.status === 'ok' ? revealed.entityId : undefined} />
                    </motion.div>
                    <button className="btn btn-red w-full text-xl" onClick={next}>
                      {progress.answers.length >= puzzle.prompts.length ? '🏁 TAKE THE CHEQUERED FLAG' : 'NEXT PROMPT →'}
                    </button>
                    <p className="text-center text-xs text-mute">or press Enter</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
