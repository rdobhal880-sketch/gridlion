'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { F1DB } from '@/lib/data/db';
import type { DailyPoolItem } from '@/lib/daily/types';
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
import TierReveal from './TierReveal';
import Classification from './Classification';
import Speedometer from './Speedometer';
import SpeedLines from './SpeedLines';
import Particles, { type ParticlesHandle } from './Particles';
import ResultsScreen from './ResultsScreen';
import { tierDef } from './TierBadge';

type Phase = 'intro' | 'lights' | 'prompt' | 'suspense' | 'reveal' | 'done';
const DIFF_LABEL: Record<string, string> = { easy: 'Warm-up lap', medium: 'Medium', hard: 'Hard', veryhard: 'Very hard', wildcard: 'Wildcard' };

export default function DailyGame({ db, pool, deny, dayIndex, archive, onExit, onArchive }: {
  db: F1DB; pool: DailyPoolItem[]; deny: { input: string; entity: string }[];
  dayIndex: number; archive: boolean; onExit: () => void; onArchive: () => void;
}) {
  const puzzle = useMemo(() => dailyPuzzle(pool, dayIndex), [pool, dayIndex]);
  const [progress, setProgress] = useState<DayProgress>(() => loadProgress(puzzle.date, puzzle.gp, archive));
  const reduced = useReducedMotion();
  const settings = useSettings();
  const particles = useRef<ParticlesHandle>(null);

  const idx = progress.answers.length;
  const [phase, setPhase] = useState<Phase>(() => (progress.finished ? 'done' : idx > 0 || progress.shownAt[0] ? 'prompt' : 'intro'));
  const [revealIdx, setRevealIdx] = useState<number | null>(null);
  const [input, setInput] = useState('');
  const [message, setMessage] = useState<{ text: string; tone: 'warn' | 'info' } | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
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

  useEffect(() => { if (phase === 'prompt') inputRef.current?.focus(); }, [phase, idx]);

  const record = useCallback((rec: AnswerRecord) => {
    const p = { ...progress, answers: [...progress.answers, rec] };
    commit(p);
    setInput(''); setMessage(null); setPicker(null);
    setRevealIdx(p.answers.length - 1);
    sfx.whoosh();
    setPhase('suspense');
    setTimeout(() => {
      setPhase('reveal');
      try { window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); } catch { /* ignore */ }
      sfx.tier(rec.tier === 'dnf' ? 'grandstand' : rec.tier);
      if (rec.tier === 'dnf') sfx.dnf();
      const cx = innerWidth / 2, cy = innerHeight * 0.38;
      if (rec.tier === 'purple') { particles.current?.burst('confetti', cx, cy); vibrate([60, 40, 120], settings.haptics); }
      else if (rec.tier === 'dnf') { particles.current?.burst('smoke', cx, cy + 60); vibrate(80, settings.haptics); }
      else if (rec.tier === 'podium' || rec.tier === 'pole') particles.current?.burst('sparks', cx, cy + 40, 50);
      else if (rec.tier === 'parcferme' || rec.tier === 'backmarker') vibrate(40, settings.haptics);
    }, reduced ? 200 : 750);
  }, [progress, commit, reduced, settings.haptics]);

  const toRecord = useCallback((o: Outcome, i: number): AnswerRecord | null => {
    const item = puzzle.prompts[i];
    const base = { key: item.key, text: item.text, gem: item.gem };
    if (o.status === 'ok') return { ...base, input: o.input, status: 'ok', entityId: o.entityId, name: o.name, corrected: o.corrected, tier: o.tier.id, speed: o.speed, pct: o.pct, share: o.share, isGem: o.isGem, badges: o.badges };
    if (o.status === 'dnf') return { ...base, input: o.input, status: 'dnf', entityId: o.entityId, name: o.name, tier: 'dnf', speed: 0, reason: o.reason };
    return null;
  }, [puzzle]);

  const handleOutcome = useCallback((o: Outcome) => {
    switch (o.status) {
      case 'empty': return;
      case 'unknown':
        sfx.error(); setShakeKey((k) => k + 1);
        setMessage({ text: `${o.reason} Check the spelling and try again.`, tone: 'warn' });
        return;
      case 'redflag':
        sfx.error();
        setMessage({ text: `🚩 RED FLAG: ${o.reason}`, tone: 'info' });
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
  }, [idx, record, toRecord]);

  const kindOf = useCallback((key: string) => templateById.get(key.split(':')[0])?.kind ?? 'driver', []);

  const submit = () => {
    unlockAudio();
    const ctx = ctxFor(idx);
    if (!ctx || phase !== 'prompt' || picker) return;
    handleOutcome(evaluateInput(input, ctx, usedKeys(progress, kindOf)));
  };

  const closePicker = useCallback((addPause = true) => {
    setPicker((pk) => {
      if (pk && addPause) {
        const p = { ...progress, pausedMs: { ...progress.pausedMs, [idx]: (progress.pausedMs[idx] ?? 0) + (Date.now() - pk.openedAt) } };
        commit(p);
      }
      return null;
    });
  }, [progress, idx, commit]);

  const pick = useCallback((id: string) => {
    const ctx = ctxFor(idx);
    if (!ctx || !picker) return;
    // Picker time doesn't count: store the pause before recording.
    progress.pausedMs = { ...progress.pausedMs, [idx]: (progress.pausedMs[idx] ?? 0) + (Date.now() - picker.openedAt) };
    const o = evaluateEntity(id, picker.input, ctx, usedKeys(progress, kindOf), true);
    setPicker(null);
    if (o.status === 'redflag') { setMessage({ text: `🚩 RED FLAG: ${o.reason}`, tone: 'info' }); return; }
    const rec = toRecord(o, idx);
    if (rec) record(rec);
  }, [ctxFor, idx, picker, progress, kindOf, toRecord, record]);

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
        record({ key: item.key, text: item.text, gem: item.gem, input: (inputRef.current?.value ?? '').trim(), status: 'timeout', tier: 'dnf', speed: 0, reason: 'The clock ran out. Out of fuel!' });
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

  if (phase === 'done') {
    return (
      <>
        <Particles ref={particles} disabled={reduced} />
        <ResultsScreen progress={progress} puzzle={puzzle} dbFor={(i) => ctxFor(i)} onMenu={onExit} onArchive={onArchive} reduced={reduced} />
      </>
    );
  }

  return (
    <div className="relative">
      <SpeedLines speed={total} reduced={reduced} />
      <Particles ref={particles} disabled={reduced} />
      <div className="relative mx-auto max-w-3xl space-y-5 px-4 pb-16">
        {/* timing strip */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-bg/70 backdrop-blur-sm">
          <div>
            <p className="label text-sm text-mute">{archive ? '📼 ARCHIVE · doesn\'t count toward your streak' : 'DAILY GRAND PRIX'}</p>
            <h2 className="label text-3xl">GP #{puzzle.gp} <span className="text-mute">· {puzzle.date}</span></h2>
            <ol className="mt-2 flex gap-1.5" aria-label="Sectors">
              {puzzle.prompts.map((_, i) => {
                const a = progress.answers[i];
                const t = a ? tierDef(a.tier) : null;
                return (
                  <li key={i} title={a ? `${i + 1}: ${t?.name ?? 'DNF'}` : `Prompt ${i + 1}`}
                    className="h-2.5 w-7 rounded-sm sm:w-9"
                    style={{ background: a ? t?.color ?? '#5b616b' : i === idx ? '#ff1e2d' : 'rgb(var(--line))', animation: !a && i === idx ? 'blink 1.2s infinite' : undefined }} />
                );
              })}
            </ol>
          </div>
          <Speedometer speed={total} size={150} reduced={reduced} />
        </div>

        <AnimatePresence mode="wait">
          {phase === 'intro' && (
            <motion.div key="intro" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="panel space-y-4 p-6 text-center">
              <p className="label text-xl text-mute">7 PROMPTS · {DAILY_SECONDS_PER_PROMPT} SECONDS EACH · ONE ANSWER EACH</p>
              <p className="mx-auto max-w-lg text-lg">Name a valid answer. The <b>rarer</b> it is, the <b>faster</b> you go. Find the hidden <span className="font-bold text-[#c77dff]">Purple Lap</span> for a +300 km/h bonus.</p>
              <button className="btn btn-red text-2xl" onClick={() => { unlockAudio(); setPhase('lights'); }} autoFocus>START ENGINE</button>
            </motion.div>
          )}
          {phase === 'lights' && (
            <motion.div key="lights" exit={{ opacity: 0 }}>
              <StartLights reduced={reduced} onDone={() => setPhase('prompt')} />
            </motion.div>
          )}
          {(phase === 'prompt' || phase === 'suspense') && puzzle.prompts[idx] && (
            <motion.div key={`p${idx}`} exit={{ opacity: 0, x: reduced ? 0 : 60 }} className="space-y-4 pt-8">
              <PromptCard index={idx} total={puzzle.prompts.length} difficulty={DIFF_LABEL[puzzle.prompts[idx].difficulty]} reduced={reduced}>
                <h1 className="text-balance text-[clamp(1.6rem,4.6vw,2.6rem)] font-black leading-[1.08]">{puzzle.prompts[idx].text}</h1>
              </PromptCard>

              {picker ? (
                <Picker reason={picker.reason} candidates={picker.candidates} onPick={pick} onCancel={() => closePicker()} reduced={reduced} />
              ) : (
                <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-2">
                  {/* clock */}
                  <div className="h-2 overflow-hidden rounded bg-line" aria-hidden="true">
                    <div className="h-full origin-left rounded" style={{ transform: `scaleX(${left / DAILY_SECONDS_PER_PROMPT})`, background: left <= 5 ? '#ff1e2d' : left <= 10 ? '#ffd400' : '#22d36b', transition: 'transform 100ms linear' }} />
                  </div>
                  <motion.div key={shakeKey} animate={shakeKey && !reduced ? { x: [0, -10, 9, -6, 3, 0] } : undefined} transition={{ duration: 0.4 }}
                    className="flex gap-2">
                    <motion.input
                      ref={inputRef}
                      value={input}
                      onChange={(e) => { setInput(e.target.value.slice(0, MAX_INPUT_LENGTH)); setMessage(null); }}
                      maxLength={MAX_INPUT_LENGTH}
                      disabled={phase !== 'prompt'}
                      animate={phase === 'suspense' && !reduced ? { x: 500, opacity: 0 } : { x: 0, opacity: 1 }}
                      transition={{ duration: 0.35, ease: 'easeIn' }}
                      aria-label="Your answer"
                      autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false} enterKeyHint="go"
                      placeholder="Type one answer…"
                      className="answer h-14 w-full rounded-xl border-2 border-line bg-panel px-4 text-xl font-semibold text-ink outline-none focus:border-[#ff1e2d]"
                    />
                    <button type="submit" className="btn btn-red h-14 px-5" disabled={phase !== 'prompt'}>GO</button>
                  </motion.div>
                  <div className="flex min-h-6 items-center justify-between gap-3 text-sm">
                    <span aria-live="polite" className="truncate text-[#22d36b]">{preview}</span>
                    <span className="num flex-none text-mute" aria-live="off">{left.toFixed(1)}s</span>
                  </div>
                  {message && <p role="alert" className={`rounded-lg px-3 py-2 ${message.tone === 'warn' ? 'bg-[#ff1e2d]/15 text-ink' : 'bg-[#ffd400]/15 text-ink'}`}>{message.text}</p>}
                </form>
              )}
              {phase === 'suspense' && (
                <div className="flex items-center justify-center gap-2 py-2" aria-live="polite">
                  {[0, 1, 2].map((k) => <motion.span key={k} className="h-3 w-10 rounded-sm" initial={{ opacity: 0.2 }} animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 0.6, delay: k * 0.15, repeat: Infinity }} style={{ background: ['#ffd400', '#22d36b', '#a020f0'][k] }} />)}
                  <span className="label ml-2 text-mute">TIMING…</span>
                </div>
              )}
            </motion.div>
          )}
          {phase === 'reveal' && revealed && revealCtx && (
            <motion.div key={`r${revealIdx}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
              <p className="label text-center text-lg text-mute">{revealed.text}</p>
              <TierReveal a={revealed} reduced={reduced} />
              <p className="text-center text-xs text-mute">Press Enter for the next prompt</p>
              {!revealed.isGem && (
                <div className="panel border-[#a020f0]/60 p-4">
                  <p className="label text-sm text-[#c77dff]">⏱ TODAY&apos;S PURPLE LAP FOR THIS PROMPT</p>
                  <p className="text-lg font-bold">{revealed.gem.name}</p>
                  <p className="text-mute">{revealed.gem.fact}</p>
                </div>
              )}
              {revealed.isGem && <p className="panel border-[#a020f0] p-4 text-center text-lg">{revealed.gem.fact}</p>}
              <Classification ctx={revealCtx} yourId={revealed.status === 'ok' ? revealed.entityId : undefined} />
              <button className="btn btn-red w-full text-xl" onClick={next}>
                {progress.answers.length >= puzzle.prompts.length ? '🏁 TAKE THE CHEQUERED FLAG' : 'NEXT PROMPT →'}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
