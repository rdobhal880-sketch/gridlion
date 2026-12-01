'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Mode } from '@/lib/daily/types';
import { MAX_INPUT_LENGTH } from '@/lib/matcher/normalize';
import { ALL_STAGES, STALLED, lineFor, secondsFor, stageOf, type Emotion, type TierId } from '@/lib/game/tiers.config';
import { ApiError, fetchPuzzle, postAnswer, recognise, type PublicOutcome, type PublicPuzzle } from '@/lib/client/api';
import { emptyProgress, loadProgress, saveProgress, secondsLeft, usedKeys, type AnswerRecord, type DayProgress } from '@/lib/client/progress';
import { sfx, unlockAudio, vibrate } from '@/lib/client/audio';
import { useReducedMotion, useSettings } from '@/lib/client/settings';
import { carNumber, useGarage } from '@/lib/client/garage';
import { scene } from '@/lib/client/scene';
import { liveryFor } from '@/lib/teams';
import StartLights from './StartLights';
import PromptCard from './PromptCard';
import Picker from './Picker';
import StageCard from './StageCard';
import Hud from './Hud';
import DriverCam, { type CamMood } from './DriverCam';
import ResultsScreen from './ResultsScreen';
import GarageSetup from './GarageSetup';

type Phase = 'loading' | 'error' | 'garage' | 'intro' | 'lights' | 'prompt' | 'run' | 'done';
const DIFF_LABEL: Record<string, string> = { easy: 'Warm-up', medium: 'Medium', hard: 'Hard', veryhard: 'Very hard', wildcard: 'Wildcard' };
export const MODE_LABEL: Record<Mode, string> = { normal: 'Normal', niche: 'Niche' };
/** When the result card lands during each run (ms), so the car's moment is seen first. */
const CARD_DELAY: Record<TierId | 'none', number> = { none: 700, blowout: 1300, q2: 1000, q3: 1100, winner: 1500, grandslam: 1800 };

interface Wrong { id: number; text: string; sub?: string; tone: 'incorrect' | 'flag' }
interface PickState { reason: string; candidates: { id: string; name: string; hint: string }[]; input: string; openedAt: number }

const NEUTRAL = { primary: '#e9e7f5', secondary: '#1d1a40', accent: '#ff2d3d' };

export default function DailyGame({ mode, date, archive, onExit, onArchive }: {
  mode: Mode; date?: string; archive: boolean; onExit: () => void; onArchive: () => void;
}) {
  const reduced = useReducedMotion();
  const settings = useSettings();
  const garage = useGarage((s) => s.garage);
  const garageReady = useGarage((s) => s.hydrated);
  const livery = garage ? liveryFor(garage.teamId) : NEUTRAL;
  const driverFirst = garage?.driverFirst ?? 'driver';
  const driverLast = garage?.driverLast ?? 'Driver';

  const [puzzle, setPuzzle] = useState<PublicPuzzle | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [progress, setProgress] = useState<DayProgress | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [revealIdx, setRevealIdx] = useState<number | null>(null);
  const [showCard, setShowCard] = useState(false);
  const [input, setInput] = useState('');
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [picker, setPicker] = useState<PickState | null>(null);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number>(secondsFor(mode));
  const [hudMeters, setHudMeters] = useState(0);
  const [mood, setMood] = useState<CamMood>('focused');
  const [preview, setPreview] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const progressRef = useRef<DayProgress | null>(null);
  progressRef.current = progress;

  // ------------------------------------------------------------ load the day's questions
  const load = useCallback(() => {
    setLoadError(null);
    setPhase('loading');
    fetchPuzzle(mode, archive ? date : undefined)
      .then((pz) => {
        let p = loadProgress(mode, pz.date, pz.gp, archive);
        // Saved answers must belong to these questions (guards against a pool rebuild).
        if (p.answers.some((a, i) => a.text && a.text !== pz.prompts[i]?.text)) p = emptyProgress(mode, pz.date, pz.gp, archive);
        setPuzzle(pz);
        setProgress(p);
        setHudMeters(p.meters);
        scene.setOdometer(p.meters);
        const started = p.answers.length > 0 || !!p.shownAt[0];
        setPhase(p.finished ? 'done' : started ? 'prompt' : 'intro');
      })
      .catch((e: Error) => { setLoadError(e.message); setPhase('error'); });
  }, [mode, date, archive]);
  useEffect(load, [load]);

  // First race ever: build the garage first (once).
  useEffect(() => {
    if (garageReady && !garage && (phase === 'intro' || phase === 'prompt')) setPhase('garage');
  }, [garageReady, garage, phase]);

  // The scene: rolling while you think, parked otherwise.
  useEffect(() => {
    if (phase === 'prompt') scene.cruise();
    else if (phase !== 'run') scene.park();
  }, [phase]);
  useEffect(() => scene.onOdometer(setHudMeters), []);
  useEffect(() => () => scene.park(), []);

  const commit = useCallback((p: DayProgress) => { saveProgress(p); setProgress({ ...p }); }, []);
  const idx = progress?.answers.length ?? 0;
  const prompt = puzzle?.prompts[idx];

  // Record when a question is first shown: the clock keeps running across reloads.
  useEffect(() => {
    const p = progressRef.current;
    if (phase !== 'prompt' || !p || p.finished || p.shownAt[idx]) return;
    commit({ ...p, shownAt: { ...p.shownAt, [idx]: Date.now() } });
  }, [phase, idx, commit]);

  useEffect(() => { if (phase === 'prompt' && !picker && !busy) inputRef.current?.focus(); }, [phase, idx, picker, busy]);

  // ------------------------------------------------------------ answers
  const record = useCallback((rec: AnswerRecord) => {
    const p = progressRef.current;
    if (!p) return;
    const before = p.meters;
    const misses = p.misses?.[p.answers.length] ?? 0;
    const next = { ...p, answers: [...p.answers, { ...rec, misses }] };
    commit(next);
    setInput(''); setWrong(null); setPicker(null); setPreview(null);
    setRevealIdx(next.answers.length - 1);
    setShowCard(false);
    setMood('focused');
    setPhase('run');
    scene.setOdometer(before);
    const kind = rec.status === 'ok' ? (stageOf(rec.tier)?.id ?? 'blowout') : 'none';
    void scene.play(kind, rec.meters);
    const emotion: Emotion = (stageOf(rec.tier)?.emotion ?? STALLED.emotion) as Emotion;
    if (kind === 'blowout') setTimeout(() => setMood('gutted'), reduced ? 0 : 850);
    setTimeout(() => {
      setShowCard(true);
      setMood(emotion);
      sfx.tier(kind);
      setTimeout(() => sfx.radio(), 400);
      if (kind === 'winner' || kind === 'grandslam') { sfx.crowd(kind === 'grandslam' ? 1.4 : 1); vibrate([60, 40, 120], settings.haptics); }
    }, reduced ? 100 : CARD_DELAY[kind]);
  }, [commit, reduced, settings.haptics]);

  const incorrect = useCallback((text: string, sub?: string) => {
    sfx.error();
    vibrate(30, settings.haptics);
    setWrong({ id: Date.now(), text, sub, tone: 'incorrect' });
    setMood('frustrated');
    setTimeout(() => setMood((m) => (m === 'frustrated' ? 'focused' : m)), 1400);
    const p = progressRef.current;
    if (p) commit({ ...p, misses: { ...(p.misses ?? {}), [p.answers.length]: (p.misses?.[p.answers.length] ?? 0) + 1 } });
    setInput('');
    inputRef.current?.focus();
  }, [commit, settings.haptics]);

  const handleOutcome = useCallback((o: PublicOutcome, typed: string) => {
    if (!prompt) return;
    switch (o.status) {
      case 'empty': return;
      case 'unknown': return incorrect("That's incorrect", `We don't know “${typed}”. Check the spelling and keep trying.`);
      case 'incorrect': return incorrect("That's incorrect", `${o.name} doesn't fit. Keep trying.`);
      case 'redflag':
        sfx.error();
        setWrong({ id: Date.now(), text: 'Already used today', sub: `${o.name} has scored for you on another question. Every answer counts once per Grand Prix.`, tone: 'flag' });
        setInput('');
        return;
      case 'pick':
        sfx.pick();
        setPicker({ reason: o.reason, candidates: o.candidates, input: typed, openedAt: Date.now() });
        return;
      case 'ok':
        record({ text: prompt.text, input: o.input, status: 'ok', name: o.name, corrected: o.corrected, used: o.key, tier: o.tier, points: o.points, meters: o.meters });
    }
  }, [prompt, incorrect, record]);

  const send = useCallback(async (typed: string, pick?: string) => {
    const p = progressRef.current;
    if (!p || !puzzle || busy) return;
    setBusy(true);
    try {
      const o = await postAnswer({ mode, date: archive ? puzzle.date : undefined, index: p.answers.length, input: typed, pick, used: usedKeys(p) });
      handleOutcome(o, typed);
    } catch (e) {
      setWrong({ id: Date.now(), text: e instanceof ApiError && e.status === 429 ? 'Slow down' : 'No signal', sub: (e as Error).message, tone: 'flag' });
    } finally {
      setBusy(false);
    }
  }, [mode, archive, puzzle, busy, handleOutcome]);

  const submit = () => {
    unlockAudio();
    if (phase !== 'prompt' || picker || busy || !input.trim()) return;
    void send(input.trim());
  };

  const closePicker = useCallback(() => {
    setPicker((pk) => {
      const p = progressRef.current;
      if (pk && p) commit({ ...p, pausedMs: { ...p.pausedMs, [p.answers.length]: (p.pausedMs[p.answers.length] ?? 0) + (Date.now() - pk.openedAt) } });
      return null;
    });
  }, [commit]);

  const pick = useCallback((id: string) => {
    const p = progressRef.current;
    if (!picker || !p) return;
    // Picker time doesn't count against the clock.
    commit({ ...p, pausedMs: { ...p.pausedMs, [p.answers.length]: (p.pausedMs[p.answers.length] ?? 0) + (Date.now() - picker.openedAt) } });
    const typed = picker.input;
    setPicker(null);
    void send(typed, id);
  }, [picker, commit, send]);

  // ------------------------------------------------------------ the clock (paused in the picker and while checking)
  useEffect(() => {
    const p = progressRef.current;
    if (phase !== 'prompt' || picker || busy || !p || !puzzle) return;
    let lastWhole = Math.ceil(secondsLeft(p, idx));
    const id = setInterval(() => {
      const cur = progressRef.current!;
      const s = secondsLeft(cur, idx);
      setLeft(s);
      const whole = Math.ceil(s);
      if (whole !== lastWhole && whole <= 5 && whole > 0) sfx.tick();
      if (whole <= 5) setMood((m) => (m === 'focused' ? 'nervous' : m));
      lastWhole = whole;
      if (s <= 0) {
        clearInterval(id);
        record({ text: puzzle.prompts[idx].text, input: (inputRef.current?.value ?? '').trim(), status: 'timeout', tier: 'none', points: 0, meters: 0 });
      }
    }, 100);
    setLeft(secondsLeft(p, idx));
    return () => clearInterval(id);
  }, [phase, picker, busy, idx, puzzle, record]);

  const next = useCallback(() => {
    const p = progressRef.current;
    if (!p || !puzzle) return;
    setRevealIdx(null);
    setShowCard(false);
    setMood('focused');
    if (p.answers.length >= puzzle.prompts.length) {
      commit({ ...p, finished: true });
      sfx.flag();
      setPhase('done');
    } else setPhase('prompt');
    try { window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); } catch { /* ignore */ }
  }, [puzzle, commit, reduced]);

  useEffect(() => {
    if (phase !== 'run' || !showCard) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); next(); } };
    const t = setTimeout(() => addEventListener('keydown', onKey), 350);
    return () => { clearTimeout(t); removeEventListener('keydown', onKey); };
  }, [phase, showCard, next]);

  // ------------------------------------------------------------ live "recognised" preview (names only, never fit)
  const cache = useRef(new Map<string, string | null>());
  useEffect(() => {
    if (!settings.preview || phase !== 'prompt' || !prompt) { setPreview(null); return; }
    const q = input.trim();
    if (q.length < 3) { setPreview(null); return; }
    const k = `${prompt.kind}:${q.toLowerCase()}`;
    if (cache.current.has(k)) { setPreview(cache.current.get(k)!); return; }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      recognise(prompt.kind, q, ctl.signal).then((r) => {
        const text = !r.names.length ? null : r.unsure ? `Close to ${r.names.join(' / ')}` : r.names.length === 1 ? `✓ ${r.names[0]}` : `${r.names.join(' / ')}${r.names.length >= 3 ? '…' : ''}`;
        cache.current.set(k, text);
        setPreview(text);
      }).catch(() => { /* preview is optional */ });
    }, 280);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [input, prompt, phase, settings.preview]);

  // ------------------------------------------------------------ render
  const seconds = secondsFor(mode);
  const revealed = revealIdx !== null && progress ? progress.answers[revealIdx] : null;
  const shownIdx = phase === 'run' ? revealIdx ?? idx : idx;
  const misses = progress?.misses?.[idx] ?? 0;
  const radio = useMemo(() => {
    if (!revealed || !puzzle) return '';
    const lines = (stageOf(revealed.tier) ?? STALLED).radio;
    return lineFor(lines, `${puzzle.date}-${mode}-${revealIdx}-radio`).replace('{name}', driverFirst);
  }, [revealed, puzzle, mode, revealIdx, driverFirst]);
  const camNumber = garage ? carNumber(garage) : '';
  const showCam = !!garage && (phase === 'prompt' || phase === 'run');

  if (phase === 'loading' || phase === 'error' || !puzzle || !progress) {
    return (
      <div className="relative z-10 mx-auto max-w-md px-4 py-24 text-center">
        {phase === 'error' ? (
          <div className="glass space-y-3 p-6">
            <p className="text-lg">{loadError ?? "Couldn't load today's Grand Prix."}</p>
            <div className="flex justify-center gap-2"><button className="btn btn-primary" onClick={load}>Try again</button><button className="btn btn-ghost" onClick={onExit}>Menu</button></div>
          </div>
        ) : <p className="cond animate-pulse text-2xl text-mute">Warming up the tyres…</p>}
      </div>
    );
  }

  if (phase === 'garage') {
    return <GarageSetup reduced={reduced} onDone={() => setPhase(progress.answers.length || progress.shownAt[0] ? 'prompt' : 'intro')} onCancel={onExit} />;
  }

  if (phase === 'done') {
    return <ResultsScreen progress={progress} onMenu={onExit} onArchive={onArchive} reduced={reduced} />;
  }

  const lowTime = phase === 'prompt' && !picker && !busy && left <= 5;
  const lastQ = progress.answers.length >= puzzle.prompts.length;

  return (
    <div className="relative z-10">
      <AnimatePresence>
        {lowTime && !reduced && (
          <motion.div key="vignette" aria-hidden="true" className="pointer-events-none fixed inset-0 z-20"
            style={{ boxShadow: 'inset 0 0 160px 40px rgba(255,45,61,.4)' }}
            initial={{ opacity: 0 }} animate={{ opacity: [0.4, 1, 0.4] }} exit={{ opacity: 0 }} transition={{ duration: 1, repeat: Infinity }} />
        )}
      </AnimatePresence>

      <div className="relative mx-auto max-w-3xl space-y-3 px-4 pb-[46vh] sm:pb-[48vh]">
        <Hud gp={puzzle.gp} mode={mode} archive={archive} answers={progress.answers} current={idx} total={puzzle.prompts.length}
          meters={phase === 'run' ? hudMeters : progress.meters} points={progress.points} reduced={reduced} />

        <AnimatePresence mode="wait">
          {phase === 'intro' && (
            <motion.section key="intro" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="glass space-y-4 p-6 text-center sm:p-8">
              <p className="cond text-lg font-semibold text-mute">7 questions · {seconds} seconds each · as many guesses as you like</p>
              <h1 className="text-balance text-3xl font-black italic leading-tight sm:text-4xl">
                {garage ? <>{garage.driverFirst} is on the grid in the {garage.teamName}.</> : 'Ready on the grid.'}
              </h1>
              <p className="mx-auto max-w-lg text-lg text-mute">Name a correct answer before the clock runs out. Wrong guesses just say “That&apos;s incorrect”, so keep going. The rarer your answer, the further your car goes.</p>
              <StageStrip />
              <button className="btn btn-primary min-w-[14rem] text-2xl" onClick={() => { unlockAudio(); setPhase('lights'); }} autoFocus>Start engine</button>
            </motion.section>
          )}
          {phase === 'lights' && (
            <motion.div key="lights" exit={{ opacity: 0 }}>
              <StartLights reduced={reduced} onDone={() => setPhase('prompt')} />
            </motion.div>
          )}
          {(phase === 'prompt' || phase === 'run') && puzzle.prompts[shownIdx] && (
            <motion.div key={`p${shownIdx}`} exit={{ opacity: 0, x: reduced ? 0 : -60 }} transition={{ duration: 0.25 }} className="space-y-3">
              <PromptCard index={shownIdx} total={puzzle.prompts.length} difficulty={DIFF_LABEL[puzzle.prompts[shownIdx].difficulty] ?? ''} reduced={reduced} compact={phase === 'run'}>
                <h1 className={`text-balance font-bold leading-[1.1] ${phase === 'run' ? 'text-lg text-mute sm:text-xl' : 'text-[clamp(1.6rem,4.4vw,2.6rem)]'}`}>{puzzle.prompts[shownIdx].text}</h1>
              </PromptCard>

              <AnimatePresence mode="wait">
                {phase === 'prompt' && (picker ? (
                  <motion.div key="picker" exit={{ opacity: 0 }}>
                    <Picker reason={picker.reason} candidates={picker.candidates} onPick={pick} onCancel={closePicker} reduced={reduced} />
                  </motion.div>
                ) : (
                  <motion.form key="form" exit={{ opacity: 0, y: -16 }} onSubmit={(e) => { e.preventDefault(); submit(); }} className="glass space-y-2 p-3 sm:p-4">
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
                          placeholder="Type your answer"
                          disabled={busy}
                          className="answer h-14 w-full rounded-full border-2 border-white/15 bg-[#0d0b26]/60 px-5 text-xl font-semibold text-ink outline-none transition-colors focus:border-white/60 disabled:opacity-70"
                        />
                        {wrong && <motion.span key={wrong.id} aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full ring-4 ring-[#ff2d3d]" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.9 }} />}
                      </div>
                      <button type="submit" className="btn btn-primary h-14 w-20 flex-none" disabled={busy}>{busy ? '…' : 'Go'}</button>
                    </motion.div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                      <div className="h-full origin-left rounded-full" style={{ transform: `scaleX(${left / seconds})`, background: left <= 5 ? '#ff2d3d' : left <= 10 ? '#ffd60a' : '#22c55e', transition: 'transform 100ms linear' }} />
                    </div>
                    <div className="flex min-h-6 items-center justify-between gap-3 px-1 text-sm">
                      <span className="truncate text-[#86efac]" aria-live="polite">{preview}</span>
                      <span className="flex flex-none items-center gap-2">
                        {misses > 0 && <span className="cond font-bold text-[#ff8a94]" aria-label={`${misses} incorrect guesses`}>{misses} wrong</span>}
                        <span className={`num text-base ${left <= 5 ? 'text-[#ff8a94]' : 'text-mute'}`}>{left.toFixed(1)}s</span>
                      </span>
                    </div>
                    <div id="answer-feedback" role="status" aria-live="assertive">
                      <AnimatePresence mode="popLayout">
                        {wrong && (
                          <motion.div key={wrong.id} initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.7, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0 }}
                            transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                            className={`rounded-xl px-4 py-2 text-center ${wrong.tone === 'flag' ? 'bg-[#ffd60a]/15' : 'bg-[#ff2d3d]/20'}`}>
                            <p className="text-xl font-black italic">{wrong.text}</p>
                            {wrong.sub && <p className="text-sm text-mute">{wrong.sub}</p>}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </motion.form>
                ))}
                {phase === 'run' && revealed && showCard && (
                  <StageCard key={`r${revealIdx}`} a={revealed} seed={`${puzzle.date}-${mode}-${revealIdx}`} totalMeters={progress.meters}
                    radio={radio} driverName={driverLast} teamColor={livery.primary} onNext={next} last={lastQ} reduced={reduced} />
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* driver cam + team radio, over the circuit */}
      <AnimatePresence>
        {showCam && (
          <motion.div key="cam" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="pointer-events-none fixed bottom-3 left-2 z-20 sm:bottom-5 sm:left-5">
            <div className="w-[78px] sm:w-[124px]">
              <DriverCam mood={mood} livery={livery} number={camNumber} name={driverLast} reduced={reduced} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The five stages, in order, as a compact legend. */
function StageStrip() {
  return (
    <ol className="mx-auto flex max-w-lg flex-wrap justify-center gap-1.5" aria-label="Stages, from most common answer to rarest">
      {ALL_STAGES.map((s) => (
        <li key={s.id} className="cond flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-sm font-semibold">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.name}
        </li>
      ))}
    </ol>
  );
}
