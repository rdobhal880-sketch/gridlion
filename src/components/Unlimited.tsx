'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Mode } from '@/lib/daily/types';
import { ALL_STAGES, GRAND_SLAM, STALLED, lineFor, secondsFor, stageOf, type Emotion, type TierId } from '@/lib/game/tiers.config';
import { ApiError, redeemCode, unlimitedAnswer, unlimitedNext, unlimitedReveal, type UnlimitedQuestion } from '@/lib/client/api';
import { fmtKm, playerId, type AnswerRecord } from '@/lib/client/progress';
import { fmtUntil, usePass, type StoredPass } from '@/lib/client/pass';
import { sfx, unlockAudio, vibrate } from '@/lib/client/audio';
import { useReducedMotion, useSettings } from '@/lib/client/settings';
import { carNumber, garageSkin, kitTeam, useGarage } from '@/lib/client/garage';
import { scene } from '@/lib/client/scene';
import { liveryFor } from '@/lib/teams';
import { useTrack } from '@/lib/client/track';
import PromptCard from './PromptCard';
import StageCard from './StageCard';
import StartLights from './StartLights';
import DriverCam, { type CamMood } from './DriverCam';
import AnswerForm, { useNamePreview, type Wrong } from './AnswerForm';
import GarageSetup from './GarageSetup';

const DIFF_LABEL: Record<string, string> = { easy: 'Warm-up', medium: 'Medium', hard: 'Hard', veryhard: 'Very hard', wildcard: 'Wildcard' };
const CARD_DELAY: Record<TierId | 'none', number> = { none: 3300, blowout: 1300, q2: 1000, q3: 1100, winner: 1500, grandslam: 1800 };
const MODE_INFO: Record<Mode, { title: string; desc: string; color: string }> = {
  normal: { title: 'Normal', desc: 'Famous teams and drivers, plenty of ways in.', color: '#f5f3ff' },
  niche: { title: 'Niche', desc: 'Old seasons, stacked questions, single races.', color: '#a855f7' },
};

/** Where each mode's endless run is up to on this device (so questions don't repeat). */
export interface RunSave { seed: string; n: number; best: number }
const runKey = (id: string) => `gridlion:unlimited:${id}`;
export function loadRun(mode: string): RunSave {
  try {
    const r = JSON.parse(localStorage.getItem(runKey(mode)) ?? 'null') as RunSave | null;
    if (r && typeof r.seed === 'string' && Number.isInteger(r.n)) return r;
  } catch { /* fresh */ }
  const seed = Math.random().toString(36).slice(2, 12);
  return { seed, n: 0, best: 0 };
}
const saveRun = (mode: string, r: RunSave) => { try { localStorage.setItem(runKey(mode), JSON.stringify(r)); } catch { /* private mode */ } };

export default function Unlimited({ onExit }: { onExit: () => void }) {
  const reduced = useReducedMotion();
  const [pass, setPass, ready] = usePass();
  const [mode, setMode] = useState<Mode | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const garage = useGarage((s) => s.garage);
  const garageReady = useGarage((s) => s.hydrated);
  useEffect(() => { if (!mode) scene.cruise(); }, [mode]);

  if (!ready || !garageReady) return <p className="cond relative z-10 animate-pulse py-24 text-center text-2xl text-mute">Opening the garage…</p>;
  if (!pass) return <Paywall reduced={reduced} notice={notice} onPass={(p) => { setNotice(null); setPass(p); }} onExit={onExit} />;
  if (mode && !garage) return <GarageSetup reduced={reduced} onDone={() => undefined} onCancel={() => setMode(null)} />;
  if (!mode) return <ModePick pass={pass} reduced={reduced} onPick={(m) => { unlockAudio(); setMode(m); }} onExit={onExit} />;
  return <UnlimitedRun key={mode} mode={mode} source={passSource(mode, pass)} switchLabel={`Switch to ${mode === 'normal' ? 'Niche' : 'Normal'}`} onSwitch={() => setMode(null)} onExit={onExit}
    onExpired={() => { setNotice('Your Unlimited pass has ended.'); setPass(null); setMode(null); }} />;
}

// ------------------------------------------------------------------ paywall + access code
function Paywall({ reduced, notice, onPass, onExit }: { reduced: boolean; notice: string | null; onPass: (p: StoredPass) => void; onExit: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<StoredPass | null>(null);

  const redeem = async () => {
    if (!code.trim() || busy) return;
    setBusy(true); setErr(null);
    try {
      const p = await redeemCode(code.trim(), playerId());
      sfx.tier('winner');
      setUnlocked(p);
      setTimeout(() => onPass(p), reduced ? 600 : 2200);
    } catch (e) {
      sfx.error();
      setErr(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');
    } finally { setBusy(false); }
  };

  return (
    <div className="relative z-10 mx-auto max-w-2xl px-4 pb-[40vh] pt-4">
      <motion.section initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="glass relative overflow-hidden p-6 sm:p-8">
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1.5" style={{ background: 'linear-gradient(90deg,#22c55e,#facc15,#a855f7)' }} />
        <p className="cond text-lg font-bold text-[#d8b4fe]">Paid mode</p>
        <h1 className="mt-1 text-[clamp(2.6rem,8vw,4rem)] font-black italic leading-[0.9]">Unlimited</h1>
        <p className="mt-3 max-w-lg text-xl leading-snug">Questions that never run out. Pick Normal or Niche and keep racing for as long as you like.</p>
        <ul className="mt-5 grid gap-2 sm:grid-cols-3">
          {[
            ['Thousands of questions', 'A fresh order every run, no repeats until you’ve seen them all.'],
            ['Normal or Niche', 'Switch whenever you like. Each keeps its own run.'],
            ['Same stages as the daily', 'Rarer answers go further. Every question has a Grand Slam.'],
          ].map(([t, d]) => (
            <li key={t} className="rounded-2xl bg-white/[0.05] p-3">
              <p className="font-bold">{t}</p>
              <p className="text-sm text-mute">{d}</p>
            </li>
          ))}
        </ul>
        {notice && <p className="mt-4 rounded-xl bg-[#ffd60a]/15 px-4 py-2 font-semibold">{notice}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button className="btn btn-primary text-xl opacity-60" disabled aria-describedby="pay-soon">Get Unlimited</button>
          <span id="pay-soon" className="text-mute">Payments open soon.</span>
        </div>

        <form className="mt-6 border-t border-white/10 pt-5" onSubmit={(e) => { e.preventDefault(); void redeem(); }}>
          <label htmlFor="access-code" className="font-bold">Have an access code?</label>
          <p className="text-sm text-mute">A code unlocks Unlimited free for a week.</p>
          <div className="mt-2 flex gap-2">
            <input id="access-code" value={code} onChange={(e) => { setCode(e.target.value.slice(0, 24)); setErr(null); }}
              autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Enter code"
              className="h-12 w-full rounded-full border-2 border-white/15 bg-[#0d0b26]/60 px-5 text-lg font-bold uppercase tracking-widest text-ink outline-none focus:border-white/60" />
            <button type="submit" className="btn btn-ghost h-12 flex-none !text-lg" disabled={busy || !code.trim()}>{busy ? '…' : 'Unlock'}</button>
          </div>
          <div role="status" aria-live="polite" className="min-h-7 pt-2">
            {err && <p className="font-semibold text-[#ff8a94]">{err}</p>}
          </div>
        </form>

        <AnimatePresence>
          {unlocked && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 grid place-items-center bg-[#0d0b26]/92 p-6 text-center">
              <div>
                <motion.p initial={reduced ? false : { scale: 0.4, rotate: -8 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 14 }}
                  className="text-[clamp(2.4rem,8vw,3.6rem)] font-black italic leading-none text-[#22c55e]">Unlocked!</motion.p>
                <p className="mt-3 text-xl">Unlimited is yours until <b>{fmtUntil(unlocked.expires)}</b>.</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>
      <button className="btn btn-ghost mt-4" onClick={onExit}>Back to the menu</button>
    </div>
  );
}

// ------------------------------------------------------------------ Normal or Niche
function ModePick({ pass, reduced, onPick, onExit }: { pass: StoredPass; reduced: boolean; onPick: (m: Mode) => void; onExit: () => void }) {
  const [best, setBest] = useState<Record<Mode, RunSave | null>>({ normal: null, niche: null });
  useEffect(() => { setBest({ normal: loadRun('normal'), niche: loadRun('niche') }); }, []);
  return (
    <div className="relative z-10 mx-auto max-w-3xl px-4 pb-[40vh] pt-4">
      <h1 className="text-[clamp(2.6rem,8vw,4rem)] font-black italic leading-[0.9]">Unlimited</h1>
      <p className="mt-2 text-lg text-mute">Pass active until {fmtUntil(pass.expires)}. Pick your series.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {(['normal', 'niche'] as Mode[]).map((m, i) => {
          const info = MODE_INFO[m];
          const r = best[m];
          return (
            <motion.button key={m} onClick={() => onPick(m)} initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.08 }}
              className="glass group relative flex flex-col gap-2 overflow-hidden p-5 text-left transition-colors hover:bg-white/[0.04]">
              <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1.5" style={{ background: info.color }} />
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-4xl font-black italic leading-none">{info.title}</span>
                <span className="cond text-sm text-mute">{secondsFor(m)} s a question</span>
              </span>
              <span className="text-mute">{info.desc}</span>
              <span className="mt-1 flex items-center justify-between gap-2">
                <span className="text-sm text-mute">{r && r.n > 0 ? `${r.n} questions raced${r.best ? ` · best run ${r.best} pts` : ''}` : 'Fresh run'}</span>
                <span className="btn !min-h-[44px] text-lg" style={{ background: info.color, color: m === 'normal' ? '#141233' : '#fff' }}>Race</span>
              </span>
            </motion.button>
          );
        })}
      </div>
      <button className="btn btn-ghost mt-4" onClick={onExit}>Back to the menu</button>
    </div>
  );
}

// ------------------------------------------------------------------ the endless run
/** Where a run's questions come from: the endless catalogue (with a pass) or a themed pack. */
export interface RunSource {
  /** Key for this run's save on this device. */
  id: string; title: string; badge: string; color: string;
  /** Set for a run that ends after this many questions. It always starts from the first one. */
  count?: number;
  next: (n: number, seed: string) => Promise<UnlimitedQuestion>;
  answer: (qid: string, input: string) => ReturnType<typeof unlimitedAnswer>;
  reveal: (qid: string) => ReturnType<typeof unlimitedReveal>;
}
const passSource = (mode: Mode, pass: StoredPass): RunSource => ({
  id: mode, title: 'Unlimited', badge: MODE_INFO[mode].title, color: MODE_INFO[mode].color,
  next: (n, seed) => unlimitedNext({ mode, pid: playerId(), pass: pass.token, seed, n }),
  answer: (qid, input) => unlimitedAnswer({ qid, pid: playerId(), pass: pass.token, input }),
  reveal: (qid) => unlimitedReveal({ qid, pid: playerId(), pass: pass.token }),
});

type Phase = 'loading' | 'lights' | 'prompt' | 'run' | 'summary' | 'error';
interface Session { answered: number; points: number; meters: number; slams: number; streak: number; bestStreak: number; stages: (TierId | 'none')[] }
const FRESH: Session = { answered: 0, points: 0, meters: 0, slams: 0, streak: 0, bestStreak: 0, stages: [] };

export function UnlimitedRun({ mode, source: src, switchLabel, onSwitch, onExit, onExpired }: { mode: Mode; source: RunSource; switchLabel: string; onSwitch: () => void; onExit: () => void; onExpired: () => void }) {
  const source = useRef(src).current; // the run keeps the questions it started with
  const reduced = useReducedMotion();
  const settings = useSettings();
  const garage = useGarage((s) => s.garage);
  const { era } = useTrack();
  const livery = liveryFor(garage?.teamId ?? 'mclaren');
  const seconds = secondsFor(mode);

  const [phase, setPhase] = useState<Phase>('lights');
  const [q, setQ] = useState<UnlimitedQuestion | null>(null);
  const [run, setRun] = useState<RunSave>(() => { const r = loadRun(source.id); return source.count ? { ...r, n: 0 } : r; });
  const [session, setSession] = useState<Session>(FRESH);
  const [input, setInput] = useState('');
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [busy, setBusy] = useState(false);
  const [misses, setMisses] = useState(0);
  const [left, setLeft] = useState(seconds);
  const [shownAt, setShownAt] = useState(0);
  const [result, setResult] = useState<{ a: AnswerRecord; gem: { name: string; fact: string } | null } | null>(null);
  const [showCard, setShowCard] = useState(false);
  const [mood, setMood] = useState<CamMood>('focused');
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pending = useRef<Promise<UnlimitedQuestion> | null>(null);

  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 402) { onExpired(); return; }
    setErr(e instanceof Error ? e.message : 'Something went wrong.');
    setPhase('error');
  }, [onExpired]);

  const fetchQ = useCallback((n: number) => source.next(n, run.seed), [source, run.seed]);

  const show = useCallback((nq: UnlimitedQuestion) => {
    setQ(nq); setInput(''); setWrong(null); setMisses(0); setResult(null); setShowCard(false); setMood('focused');
    setShownAt(Date.now()); setLeft(seconds); setPhase('prompt');
  }, [seconds]);

  // First question loads behind the start lights.
  useEffect(() => { pending.current = fetchQ(run.n); pending.current.catch(() => undefined); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const lightsDone = () => { setPhase('loading'); (pending.current ?? fetchQ(run.n)).then(show).catch(fail); };

  useEffect(() => {
    if (phase === 'prompt') scene.cruise();
    else if (phase !== 'run') scene.park();
  }, [phase]);
  useEffect(() => () => scene.park(), []);
  useEffect(() => { if (phase === 'prompt' && !busy) inputRef.current?.focus(); }, [phase, busy, q]);

  const finish = useCallback((a: AnswerRecord, gem: { name: string; fact: string } | null) => {
    const kind: TierId | 'none' = a.status === 'ok' ? (stageOf(a.tier)?.id ?? 'blowout') : 'none';
    setSession((s) => {
      const streak = a.status === 'ok' ? s.streak + 1 : 0;
      return { answered: s.answered + 1, points: s.points + a.points, meters: s.meters + a.meters, slams: s.slams + (kind === 'grandslam' ? 1 : 0), streak, bestStreak: Math.max(s.bestStreak, streak), stages: [...s.stages, kind].slice(-60) };
    });
    setResult({ a, gem });
    setShowCard(false);
    setPhase('run');
    void scene.play(kind, a.meters);
    const emotion = (stageOf(a.tier)?.emotion ?? STALLED.emotion) as Emotion;
    if (kind === 'blowout') setTimeout(() => setMood('gutted'), reduced ? 0 : 850);
    if (kind === 'none') setTimeout(() => setMood('dazed'), reduced ? 0 : 1900);
    setTimeout(() => {
      setShowCard(true); setMood(emotion); sfx.tier(kind);
      setTimeout(() => sfx.radio(), 400);
      if (kind === 'winner' || kind === 'grandslam') { sfx.crowd(kind === 'grandslam' ? 1.4 : 1); vibrate([60, 40, 120], settings.haptics); }
    }, reduced ? 100 : CARD_DELAY[kind]);
    // Load the next question while the car runs.
    const next = run.n + 1;
    const saved = { ...run, n: next };
    setRun(saved); saveRun(source.id, saved);
    if (source.count && next >= source.count) { pending.current = null; return; }
    pending.current = fetchQ(next);
    pending.current.catch(() => undefined);
  }, [reduced, settings.haptics, run, source, fetchQ]);

  const submit = async () => {
    unlockAudio();
    const typed = input.trim();
    if (phase !== 'prompt' || busy || !typed || !q) return;
    setBusy(true);
    try {
      const o = await source.answer(q.qid, typed);
      if (o.status === 'ok') {
        finish({ text: q.text, input: o.input, status: 'ok', name: o.name, corrected: o.corrected, tier: o.tier, points: o.points, meters: o.meters, misses }, o.gem ?? null);
      } else if (o.status === 'ambiguous') {
        sfx.pick(); setWrong({ id: Date.now(), text: 'Which one?', sub: o.reason, tone: 'flag' });
      } else if (o.status !== 'empty') {
        sfx.error(); vibrate(30, settings.haptics);
        setWrong({ id: Date.now(), text: "That's incorrect", sub: o.status === 'unknown' ? `We don't know “${typed}”. Check the spelling and keep trying.` : `${'name' in o ? o.name : typed} doesn't fit. Keep trying.`, tone: 'incorrect' });
        setMisses((m) => m + 1); setInput('');
        setMood('frustrated'); setTimeout(() => setMood((m) => (m === 'frustrated' ? 'focused' : m)), 1400);
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 402) { onExpired(); return; }
      setWrong({ id: Date.now(), text: 'No signal', sub: (e as Error).message, tone: 'flag' });
    } finally { setBusy(false); }
  };

  // The clock (paused while the server checks an answer).
  useEffect(() => {
    if (phase !== 'prompt' || busy || !q) return;
    let lastWhole = Math.ceil(seconds - (Date.now() - shownAt) / 1000);
    const id = setInterval(() => {
      const s = seconds - (Date.now() - shownAt) / 1000;
      setLeft(s);
      const whole = Math.ceil(s);
      if (whole !== lastWhole && whole <= 5 && whole > 0) sfx.tick();
      if (whole <= 5) setMood((m) => (m === 'focused' ? 'nervous' : m));
      lastWhole = whole;
      if (s <= 0) {
        clearInterval(id);
        const typed = (inputRef.current?.value ?? '').trim();
        source.reveal(q.qid)
          .then((r) => finish({ text: q.text, input: typed, status: 'timeout', tier: 'none', points: 0, meters: 0, misses }, r.gem))
          .catch(() => finish({ text: q.text, input: typed, status: 'timeout', tier: 'none', points: 0, meters: 0, misses }, null));
      }
    }, 100);
    return () => clearInterval(id);
  }, [phase, busy, q, seconds, shownAt, finish, source, misses]);

  const next = useCallback(() => {
    setPhase('loading');
    (pending.current ?? fetchQ(run.n)).then(show).catch(fail);
    try { window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); } catch { /* ignore */ }
  }, [fetchQ, run.n, show, fail, reduced]);

  const boxBox = useCallback(() => {
    setPhase('summary');
    sfx.flag();
    setSession((s) => {
      if (s.points > run.best) { const saved = { ...run, best: s.points }; setRun(saved); saveRun(source.id, saved); }
      return s;
    });
  }, [run, source]);

  /** Every question in a fixed-length run is answered. */
  const over = !!source.count && run.n >= source.count;
  const advance = useCallback(() => (over ? boxBox() : next()), [over, boxBox, next]);
  const again = () => {
    setSession(FRESH);
    if (!source.count) { next(); return; }
    setRun((r) => ({ ...r, n: 0 }));
    pending.current = fetchQ(0);
    pending.current.catch(() => undefined);
    setPhase('lights');
  };

  useEffect(() => {
    if (phase !== 'run' || !showCard) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); advance(); } };
    const t = setTimeout(() => addEventListener('keydown', onKey), 350);
    return () => { clearTimeout(t); removeEventListener('keydown', onKey); };
  }, [phase, showCard, advance]);

  const preview = useNamePreview(q?.kind, input, settings.preview && phase === 'prompt');
  const radio = result ? lineFor((stageOf(result.a.tier) ?? STALLED).radio, `unl-${run.seed}-${run.n}`).replace('{name}', garage?.driverFirst ?? 'driver') : '';
  const lowTime = phase === 'prompt' && !busy && left <= 5;

  if (phase === 'error') {
    return (
      <div className="glass relative z-10 mx-auto mt-16 max-w-md space-y-3 p-6 text-center">
        <p className="text-lg">{err}</p>
        <div className="flex justify-center gap-2"><button className="btn btn-primary" onClick={next}>Try again</button><button className="btn btn-ghost" onClick={onExit}>Menu</button></div>
      </div>
    );
  }

  if (phase === 'summary') {
    const counts = ALL_STAGES.map((st) => ({ st, n: session.stages.filter((k) => k === st.id).length }));
    return (
      <div className="relative z-10 mx-auto max-w-xl px-4 pb-[40vh] pt-2">
        <motion.section initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="glass p-6 text-center sm:p-8">
          <p className="cond text-lg font-bold text-mute">{source.title} · {source.badge}</p>
          <h1 className="text-5xl font-black italic">{over ? 'Chequered flag!' : 'Box, box!'}</h1>
          <dl className="mt-5 grid grid-cols-3 gap-2">
            {[['Questions', session.answered], ['Points', session.points], ['Distance', fmtKm(session.meters)]].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-white/[0.05] p-3"><dt className="cond text-sm text-mute">{k}</dt><dd className="num text-2xl">{v}</dd></div>
            ))}
          </dl>
          <ul className="mt-4 flex flex-wrap justify-center gap-1.5">
            {counts.filter((c) => c.n).map(({ st, n }) => (
              <li key={st.id} className="cond flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-sm font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ background: st.color }} />{n} × {st.name}</li>
            ))}
          </ul>
          <p className="mt-3 text-mute">Longest run of correct answers: {session.bestStreak}{session.points >= run.best && session.points > 0 ? ' · a new best for this device!' : ''}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button className="btn btn-primary text-xl" onClick={again} autoFocus>{source.count ? 'Race it again' : 'Keep racing'}</button>
            <button className="btn btn-ghost" onClick={onSwitch}>{switchLabel}</button>
            <button className="btn btn-ghost" onClick={onExit}>Menu</button>
          </div>
        </motion.section>
      </div>
    );
  }

  return (
    <div className="relative z-10">
      <AnimatePresence>
        {lowTime && !reduced && (
          <motion.div key="vignette" aria-hidden="true" className="pointer-events-none fixed inset-0 z-20" style={{ boxShadow: 'inset 0 0 160px 40px rgba(255,45,61,.4)' }}
            initial={{ opacity: 0 }} animate={{ opacity: [0.4, 1, 0.4] }} exit={{ opacity: 0 }} transition={{ duration: 1, repeat: Infinity }} />
        )}
      </AnimatePresence>
      <div className="relative mx-auto max-w-3xl space-y-3 px-4 pb-[46vh] sm:pb-[48vh]">
        {/* Timing strip: endless, so it shows the last answers as a trail */}
        <div className="glass flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
          <div className="flex items-baseline gap-2">
            <span className="cond text-2xl font-extrabold italic leading-none">{source.title}</span>
            <span className="cond rounded px-1.5 text-sm font-bold" style={{ background: source.color, color: source.color === '#a855f7' ? '#fff' : '#141233' }}>{source.badge}</span>
          </div>
          <ol className="order-3 flex w-full gap-1 sm:order-none sm:w-auto sm:flex-1" aria-label={`${session.answered} answered this session`}>
            {Array.from({ length: source.count ?? 12 }, (_, i) => {
              const k = session.stages[source.count ? i : session.stages.length - 12 + i];
              const color = k ? (k === 'none' ? STALLED.color : stageOf(k)?.color) : undefined;
              return <li key={i} className="h-2 flex-1 rounded-full bg-white/10" style={color ? { background: color } : undefined} />;
            })}
          </ol>
          <dl className="ml-auto flex items-baseline gap-4 sm:ml-0">
            <div className="text-right"><dt className="sr-only">Streak</dt><dd className="num text-2xl leading-none">{session.streak}<span className="ml-0.5 text-sm text-mute">streak</span></dd></div>
            <div className="text-right"><dt className="sr-only">Points</dt><dd className="num text-2xl leading-none">{session.points}<span className="ml-0.5 text-sm text-mute">pts</span></dd></div>
          </dl>
          <button className="btn btn-ghost !min-h-[36px] !px-3 !text-base" onClick={boxBox} disabled={phase === 'lights' || phase === 'loading'}>Box box</button>
        </div>

        <AnimatePresence mode="wait">
          {phase === 'lights' && <motion.div key="lights" exit={{ opacity: 0 }}><StartLights reduced={reduced} onDone={lightsDone} /></motion.div>}
          {phase === 'loading' && <motion.p key="loading" className="cond animate-pulse py-10 text-center text-2xl text-mute" exit={{ opacity: 0 }}>Next question…</motion.p>}
          {(phase === 'prompt' || phase === 'run') && q && (
            <motion.div key={q.qid} exit={{ opacity: 0, x: reduced ? 0 : -60 }} transition={{ duration: 0.25 }} className="space-y-3">
              <PromptCard index={run.n - (phase === 'run' ? 1 : 0)} total={source.count ?? Infinity} difficulty={DIFF_LABEL[q.difficulty] ?? ''} reduced={reduced} compact={phase === 'run'} endless={!source.count}>
                <h1 className={`text-balance font-bold leading-[1.1] ${phase === 'run' ? 'text-lg text-mute sm:text-xl' : 'text-[clamp(1.6rem,4.4vw,2.6rem)]'}`}>{q.text}</h1>
              </PromptCard>
              <AnimatePresence mode="wait">
                {phase === 'prompt' && (
                  <AnswerForm value={input} onChange={setInput} onSubmit={() => void submit()} busy={busy} wrong={wrong} onClearFlag={() => setWrong(null)}
                    left={left} seconds={seconds} preview={preview} misses={misses} inputRef={inputRef} reduced={reduced} />
                )}
                {phase === 'run' && result && showCard && (
                  <StageCard key={`r${run.n}`} a={result.a} seed={`unl-${run.seed}-${run.n}`} totalMeters={session.meters} radio={radio}
                    driverName={garage?.driverLast ?? 'Driver'} teamColor={livery.primary} onNext={advance} last={over} reduced={reduced}
                    extra={result.gem?.name ? (
                      result.a.name === result.gem.name ? null : (
                        <div className="mx-auto mt-4 max-w-md rounded-xl bg-[#a855f7]/15 px-4 py-2 text-left">
                          <p className="cond text-sm font-bold" style={{ color: GRAND_SLAM.color }}>Grand Slam answer: {result.gem.name}</p>
                          <p className="text-sm text-mute">{result.gem.fact}</p>
                        </div>
                      )
                    ) : null} />
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {garage && (phase === 'prompt' || phase === 'run') && (
        <div className="pointer-events-none fixed bottom-3 left-2 z-20 w-[78px] sm:bottom-5 sm:left-5 sm:w-[124px]">
          <DriverCam mood={mood} livery={liveryFor(kitTeam(garage))} number={carNumber(garage)} name={garage.driverLast} nat={garage.nat} skin={garageSkin(garage)} reduced={reduced} era={era} />
        </div>
      )}
    </div>
  );
}
