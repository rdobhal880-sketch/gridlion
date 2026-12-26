'use client';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Mode } from '@/lib/daily/types';
import { GRAND_SLAM, STALLED, stageOf, type Emotion, type TierId } from '@/lib/game/tiers.config';
import { ApiError, fetchOnline, roomGet, roomPost, type OpenRoom, type PublicRoom, type RoomAnswer, type RoomSettings } from '@/lib/client/api';
import { fmtKm, playerId } from '@/lib/client/progress';
import { sfx, unlockAudio, vibrate } from '@/lib/client/audio';
import { useReducedMotion, useSettings } from '@/lib/client/settings';
import { garageSkin, useGarage } from '@/lib/client/garage';
import { scene } from '@/lib/client/scene';
import { liveryFor } from '@/lib/teams';
import { useTrack } from '@/lib/client/track';
import type { Era } from '@/lib/scene/looks';
import PromptCard from './PromptCard';
import DriverCam, { type CamMood } from './DriverCam';
import AnswerForm, { useNamePreview, type Wrong } from './AnswerForm';
import GarageSetup from './GarageSetup';

const SECONDS = [10, 15, 20, 30, 45, 60];
const COUNTS = [3, 5, 7, 10, 15, 20];
const MAX = 8;
const LIGHTS_MS = 4500;
const DIFF_LABEL: Record<string, string> = { easy: 'Warm-up', medium: 'Medium', hard: 'Hard', veryhard: 'Very hard', wildcard: 'Wildcard' };

type Player = PublicRoom['players'][number];

// ------------------------------------------------------------------ this device's rooms
interface Saved { name: string; tokens: Record<string, string> }
const KEY = 'gridlion:rooms';
function loadSaved(): Saved {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null; if (s && typeof s.name === 'string' && s.tokens) return s; } catch { /* fresh */ }
  return { name: '', tokens: {} };
}
const writeSaved = (s: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } };

const ordinal = (n: number) => `P${n}`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const fmtSec = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

export default function Rooms({ code: urlCode, go }: { code: string | null; go: (hash: string) => void }) {
  const reduced = useReducedMotion();
  const garage = useGarage((s) => s.garage);
  const garageReady = useGarage((s) => s.hydrated);
  const [saved, setSaved] = useState<Saved | null>(null);
  useEffect(() => { setSaved(loadSaved()); }, []);
  const update = (s: Saved) => { writeSaved(s); setSaved(s); };

  if (!saved || !garageReady) return <p className="cond relative z-10 animate-pulse py-24 text-center text-2xl text-mute">Opening the paddock…</p>;
  if (!garage) return <GarageSetup reduced={reduced} onDone={() => undefined} onCancel={() => go('')} />;
  const token = urlCode ? saved.tokens[urlCode] : undefined;
  if (urlCode && token) {
    return <RoomView key={urlCode} code={urlCode} token={token} go={go}
      onGone={() => { const { [urlCode]: _gone, ...rest } = saved.tokens; update({ ...saved, tokens: rest }); }} />;
  }
  return <Entry saved={saved} joinCode={urlCode} reduced={reduced}
    onJoined={(code, token, name) => { update({ name, tokens: { ...saved.tokens, [code]: token } }); go(`room-${code}`); }} onExit={() => go('')} />;
}

// ------------------------------------------------------------------ host or join
function Entry({ saved, joinCode, reduced, onJoined, onExit }: {
  saved: Saved; joinCode: string | null; reduced: boolean; onJoined: (code: string, token: string, name: string) => void; onExit: () => void;
}) {
  const garage = useGarage((s) => s.garage)!;
  const [name, setName] = useState(saved.name || garage.driverLast);
  const [code, setCode] = useState(joinCode ?? '');
  const [busy, setBusy] = useState<'host' | 'join' | 'quick' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [open, setOpen] = useState<OpenRoom[]>([]);
  useEffect(() => { fetchOnline().then((o) => setOnline(o.ready)).catch(() => setOnline(true)); }, []);
  // The public rooms, refreshed while this page is open.
  useEffect(() => {
    if (!online || joinCode) return;
    let live = true;
    const load = () => { if (!document.hidden) roomPost<{ rooms: OpenRoom[] }>('open', { pid: playerId() }).then((o) => { if (live) setOpen(o.rooms); }).catch(() => { /* try again next time */ }); };
    load();
    const id = setInterval(load, 6000);
    return () => { live = false; clearInterval(id); };
  }, [online, joinCode]);
  const me = () => ({ pid: playerId(), name: name.trim(), driverId: garage.driverId, teamId: garage.teamId, skin: garageSkin(garage) });

  const host = async () => {
    unlockAudio(); setBusy('host'); setErr(null);
    try { const r = await roomPost<{ code: string; token: string }>('create', me()); onJoined(r.code, r.token, name.trim()); }
    catch (e) { setErr((e as Error).message); sfx.error(); } finally { setBusy(null); }
  };
  const quick = async (mode: Mode) => {
    unlockAudio(); setBusy('quick'); setErr(null);
    try { const r = await roomPost<{ code: string; token: string }>('quick', { ...me(), mode }); onJoined(r.code, r.token, name.trim()); }
    catch (e) { setErr((e as Error).message); sfx.error(); } finally { setBusy(null); }
  };
  const join = async (from = code) => {
    const c = from.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c.length !== 5) { setErr('Room codes have 5 letters and numbers.'); return; }
    unlockAudio(); setBusy('join'); setErr(null);
    try { const r = await roomPost<{ code: string; token: string }>('join', { ...me(), code: c }); onJoined(r.code, r.token, name.trim()); }
    catch (e) { setErr((e as Error).message); sfx.error(); } finally { setBusy(null); }
  };

  return (
    <div className="relative z-10 mx-auto max-w-4xl px-4 pb-[38vh] pt-2">
      <motion.div initial={reduced ? { opacity: 0 } : { opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }}>
        <p className="cond text-lg font-bold text-[#facc15]">Qualifying · up to {MAX} drivers</p>
        <h1 className="text-[clamp(2.6rem,8vw,4.6rem)] font-black italic leading-[0.9]">Head to head</h1>
        <p className="mt-3 max-w-xl text-xl leading-snug">Same questions, same clock, everyone at once. Rarer answers score more, an answer nobody else gave earns a bonus, and the top scorer takes pole.</p>
      </motion.div>

      {online === false && <OnlineSoon what="Head to head" />}
      {online !== false && !joinCode && (
        <section className="glass mt-5 p-5" aria-labelledby="race-anyone">
          <h2 id="race-anyone" className="text-2xl font-black italic">Race anyone</h2>
          <p className="mt-1 text-mute">Jump into a public room. The race starts 30 seconds after a second driver joins. In public rooms you go by your driver’s name.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn btn-primary text-xl" disabled={!!busy || !online} onClick={() => void quick('normal')}>{busy === 'quick' ? 'Finding a room…' : 'Quick race'}</button>
            <button className="btn text-xl text-white" style={{ background: '#a855f7' }} disabled={!!busy || !online} onClick={() => void quick('niche')}>Quick race, Niche</button>
          </div>
          {open.length > 0 && (
            <ul className="mt-4 divide-y divide-white/10" aria-label="Public rooms">
              {open.map((o) => (
                <li key={o.code} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{o.host}’s room <span className="font-normal text-mute">{o.players}/{o.max} drivers</span></span>
                    <span className="block text-sm text-mute">{o.settings.mode === 'niche' ? 'Niche' : 'Normal'} · {o.settings.count} questions · {o.settings.seconds} s each{o.startsIn !== null ? ` · starts in ${Math.ceil(o.startsIn / 1000)} s` : ''}</span>
                  </span>
                  <button className="btn btn-ghost !min-h-[44px] flex-none" disabled={!!busy} onClick={() => void join(o.code)}>Join</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="glass mt-3 p-4 sm:p-5">
        <label htmlFor="room-name" className="font-bold">Your name in the room</label>
        <input id="room-name" value={name} onChange={(e) => setName(e.target.value.slice(0, 16))} maxLength={16} autoComplete="nickname"
          className="mt-1 h-12 w-full rounded-full border-2 border-white/15 bg-[#0d0b26]/60 px-5 text-lg font-bold text-ink outline-none focus:border-white/60" />
        <p className="mt-1 text-sm text-mute">You race as {garage.driverName} in your {garage.teamName}.</p>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <section className="glass flex flex-col gap-3 p-5">
          <h2 className="text-2xl font-black italic">Host a room</h2>
          <p className="text-mute">You pick the time per question, how many questions and Normal or Niche. Then share the code.</p>
          <button className="btn btn-primary mt-auto text-xl" onClick={() => void host()} disabled={!!busy || !name.trim() || online === false}>{busy === 'host' ? 'Opening…' : 'Create a room'}</button>
        </section>
        <section className="glass flex flex-col gap-3 p-5">
          <h2 className="text-2xl font-black italic">Join a room</h2>
          <form className="mt-auto flex gap-2" onSubmit={(e) => { e.preventDefault(); void join(); }}>
            <label htmlFor="room-code" className="sr-only">Room code</label>
            <input id="room-code" value={code} onChange={(e) => { setCode(e.target.value.toUpperCase().slice(0, 7)); setErr(null); }} placeholder="CODE"
              autoComplete="off" autoCapitalize="characters" spellCheck={false} autoFocus={!!joinCode}
              className="num h-14 w-full rounded-full border-2 border-white/15 bg-[#0d0b26]/60 px-5 text-center text-2xl tracking-[0.3em] text-ink outline-none focus:border-white/60" />
            <button type="submit" className="btn btn-ghost h-14 flex-none !text-xl" disabled={!!busy || !name.trim() || online === false}>{busy === 'join' ? '…' : 'Join'}</button>
          </form>
        </section>
      </div>
      <div role="status" aria-live="polite" className="min-h-8 pt-3">{err && <p className="rounded-xl bg-[#ff2d3d]/20 px-4 py-2 font-semibold">{err}</p>}</div>
      <button className="btn btn-ghost" onClick={onExit}>Back to the menu</button>
    </div>
  );
}

/** Shown where a mode needs the shared database and it isn't connected yet. */
export function OnlineSoon({ what }: { what: string }) {
  return <p className="glass mt-5 border-l-4 border-l-[#facc15] p-4 text-lg"><b>{what} isn’t open yet.</b> <span className="text-mute">We’re still setting up the part that connects players. The daily races and themed packs work now.</span></p>;
}

// ------------------------------------------------------------------ live room
function useRoom(code: string, token: string) {
  const [state, setState] = useState<PublicRoom | null>(null);
  const [error, setError] = useState<{ msg: string; status: number } | null>(null);
  const offset = useRef(0);
  const pid = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const stateRef = useRef<PublicRoom | null>(null);

  const poll = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    const t0 = Date.now();
    try {
      const s = await roomGet(code, pid.current, token);
      const t1 = Date.now();
      offset.current = s.now - (t0 + t1) / 2;
      stateRef.current = s;
      if (alive.current) { setState(s); setError(null); }
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (alive.current) setError({ msg: (e as Error).message, status });
      if ([403, 404, 410, 503].includes(status)) return;
    }
    if (!alive.current) return;
    const ph = stateRef.current?.phase;
    let wait = ph?.kind === 'lobby' ? 2000 : ph?.kind === 'finished' ? 4000 : 900;
    // Ask again right as the phase changes (lights out, time up, reveal over), not up to a second late.
    const edge = ph?.kind === 'lights' ? ph.startAt : ph?.kind === 'question' ? ph.end : ph?.kind === 'reveal' ? ph.revealEnd : 0;
    if (edge) { const dt = edge - (Date.now() + offset.current) + 60; if (dt > 0 && dt < wait) wait = dt; }
    timer.current = setTimeout(() => void poll(), document.hidden ? Math.max(wait, 3000) : wait);
  }, [code, token]);

  useEffect(() => {
    alive.current = true;
    pid.current = playerId();
    void poll();
    const vis = () => { if (!document.hidden) void poll(); };
    document.addEventListener('visibilitychange', vis);
    return () => { alive.current = false; if (timer.current) clearTimeout(timer.current); document.removeEventListener('visibilitychange', vis); };
  }, [poll]);

  const now = useCallback(() => Date.now() + offset.current, []);
  const act = useCallback(async <T,>(action: string, body: Record<string, unknown> = {}) => {
    const r = await roomPost<T>(action, { code, pid: pid.current, token, ...body });
    void poll();
    return r;
  }, [code, token, poll]);
  return { state, error, now, act, refresh: poll };
}

/** A clock that re-renders every `ms` while `on`. */
function useTicker(on: boolean, ms = 100) {
  const [, set] = useState(0);
  useEffect(() => { if (!on) return; const id = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(id); }, [on, ms]);
}

function RoomView({ code, token, go, onGone }: { code: string; token: string; go: (h: string) => void; onGone: () => void }) {
  const reduced = useReducedMotion();
  const { era } = useTrack();
  const { state, error, now, act } = useRoom(code, token);
  const racing = !!state && state.phase.kind !== 'lobby' && state.phase.kind !== 'finished';
  useTicker(racing, 100);

  // The scene: rolling in the lobby and while answering.
  useEffect(() => { const k = state?.phase.kind; if (k === 'lobby' || k === 'question' || k === 'lights') scene.cruise(); else if (k === 'finished') scene.park(); }, [state?.phase.kind]);
  useEffect(() => () => scene.park(), []);

  if (error && [403, 404, 410].includes(error.status)) {
    return (
      <div className="glass relative z-10 mx-auto mt-16 max-w-md space-y-3 p-6 text-center">
        <p className="text-xl font-bold">{error.status === 410 ? 'You’re no longer in this room.' : error.msg}</p>
        <div className="flex justify-center gap-2"><button className="btn btn-primary" onClick={() => { onGone(); go('room'); }}>Find another room</button><button className="btn btn-ghost" onClick={() => { onGone(); go(''); }}>Menu</button></div>
      </div>
    );
  }
  if (error && error.status === 503) return <div className="glass relative z-10 mx-auto mt-16 max-w-md p-6 text-center text-lg">{error.msg}</div>;
  if (!state) return <p className="cond relative z-10 animate-pulse py-24 text-center text-2xl text-mute">Joining room {code}…</p>;

  const leave = async () => { try { await act('leave'); } catch { /* gone anyway */ } onGone(); go(''); };
  return (
    <div className="relative z-10 mx-auto max-w-4xl px-4 pb-[42vh]">
      {error && <p className="mb-2 rounded-xl bg-[#ffd60a]/15 px-4 py-1.5 text-center text-sm font-semibold">Reconnecting… {error.msg}</p>}
      {state.phase.kind === 'lobby' && <Lobby s={state} now={now} act={act} onLeave={leave} reduced={reduced} era={era} />}
      {racing && <Race s={state} now={now} act={act} reduced={reduced} era={era} />}
      {state.phase.kind === 'finished' && <Final s={state} act={act} onLeave={leave} reduced={reduced} era={era} />}
    </div>
  );
}

type Act = <T>(action: string, body?: Record<string, unknown>) => Promise<T>;

// ------------------------------------------------------------------ lobby
function Lobby({ s, now, act, onLeave, reduced, era }: { s: PublicRoom; now: () => number; act: Act; onLeave: () => void; reduced: boolean; era: Era }) {
  const isHost = s.host === s.you;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const isPublic = s.settings.visibility === 'public';
  useTicker(s.autoAt !== null, 500);
  const startsIn = s.autoAt !== null ? Math.max(0, Math.ceil((s.autoAt - now()) / 1000)) : null;
  const link = typeof location !== 'undefined' ? `${location.origin}/#room-${s.code}` : '';
  const hostName = s.players.find((p) => p.host)?.name ?? 'the host';

  const change = async (patch: Partial<RoomSettings>) => {
    if (!isHost) return;
    setErr(null);
    try { await act('settings', { settings: { ...s.settings, ...patch } }); sfx.pick(); } catch (e) { setErr((e as Error).message); }
  };
  const start = async () => {
    unlockAudio(); setBusy(true); setErr(null);
    try { await act('start'); } catch (e) { setErr((e as Error).message); sfx.error(); } finally { setBusy(false); }
  };
  const share = async () => {
    try {
      if (navigator.share) { await navigator.share({ title: 'GRIDLION head to head', text: `Join my GRIDLION room: ${s.code}`, url: link }); return; }
    } catch { /* fall back to copying */ }
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* ignore */ }
  };

  return (
    <div className="space-y-3">
      <section className="glass relative overflow-hidden p-5 sm:p-6">
        <span aria-hidden="true" className="kerb absolute inset-x-0 top-0 h-1.5" />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="cond text-lg font-bold text-mute">Head to head · {isPublic ? 'Public' : 'Private'} room</p>
            <p className="mt-1 flex items-baseline gap-3">
              <span className="text-lg text-mute">Code</span>
              <span data-room-code className="num select-all text-[clamp(2.6rem,9vw,4rem)] leading-none tracking-[0.18em]" aria-label={`Room code ${s.code.split('').join(' ')}`}>{s.code}</span>
            </p>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-ghost" onClick={() => void share()}>{copied ? 'Link copied' : 'Share invite'}</button>
          </div>
        </div>
        {startsIn !== null && <p className="cond mt-2 text-xl font-bold text-[#facc15]" role="status">Race starts in {startsIn} s</p>}
        <p className="mt-2 text-mute">{isPublic ? 'Anyone can join from the Head to head page. The race starts by itself once two drivers are here. Keep this page open.' : 'Friends open GRIDLION, choose Head to head and enter the code, or use your invite link.'}</p>
      </section>

      <section className="glass p-4 sm:p-5" aria-label="Drivers">
        <h2 className="cond text-xl font-bold">Drivers <span className="text-mute">{s.players.length}/{MAX}</span></h2>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {s.players.map((p, i) => (
            <motion.li key={p.pid} layout initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 22, delay: reduced ? 0 : i * 0.03 }}
              className={`relative rounded-2xl bg-white/[0.05] p-2 pb-3 text-center ${p.pid === s.you ? 'ring-2 ring-white/40' : ''}`}>
              <div className="mx-auto w-[88px]"><Avatar p={p} mood={p.pid === s.you ? 'pleased' : 'focused'} reduced={reduced} era={era} /></div>
              <p className="mt-1 truncate font-bold">{p.name}{p.pid === s.you ? ' (you)' : ''}</p>
              {p.host && <span className="cond absolute left-2 top-2 rounded bg-[#facc15] px-1.5 text-xs font-bold text-[#141233]">Host</span>}
              {isHost && p.pid !== s.you && (
                <button onClick={() => void act('leave', { target: p.pid })} className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-white/10 text-sm hover:bg-white/20" aria-label={`Remove ${p.name}`}>✕</button>
              )}
            </motion.li>
          ))}
          {Array.from({ length: MAX - s.players.length }, (_, i) => (
            <li key={`e${i}`} className="grid min-h-[150px] place-items-center rounded-2xl border-2 border-dashed border-white/10 p-2 text-center text-sm text-mute">Empty garage</li>
          ))}
        </ul>
      </section>

      <section className="glass space-y-4 p-4 sm:p-5" aria-label="Race settings">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="cond text-xl font-bold">Session settings</h2>
          {!isHost && <span className="text-sm text-mute">{hostName} sets these</span>}
        </div>
        <Choice label="Time per question" value={s.settings.seconds} options={SECONDS.map((v) => ({ v, l: `${v}s` }))} disabled={!isHost} onPick={(v) => void change({ seconds: v })} />
        <Choice label="Questions" value={s.settings.count} options={COUNTS.map((v) => ({ v, l: String(v) }))} disabled={!isHost} onPick={(v) => void change({ count: v })} />
        <Choice label="Series" value={s.settings.mode} options={[{ v: 'normal' as Mode, l: 'Normal' }, { v: 'niche' as Mode, l: 'Niche' }]} disabled={!isHost} onPick={(v) => void change({ mode: v })} />
        <Choice label="Room" value={s.settings.visibility} options={[{ v: 'private' as RoomSettings['visibility'], l: 'Private' }, { v: 'public' as RoomSettings['visibility'], l: 'Public' }]} disabled={!isHost} onPick={(v) => void change({ visibility: v })} />
        {isHost && !isPublic && <p className="!mt-1.5 text-sm text-mute">Public puts your room on the list for anyone to join, and everyone goes by their driver’s name.</p>}
        <p className="text-sm text-mute">About {plural(Math.ceil((s.settings.count * (s.settings.seconds + 9)) / 60), 'minute')}. Rarer answers score more; an answer nobody else in the room gave earns +10.</p>
      </section>

      <div role="status" aria-live="polite">{err && <p className="rounded-xl bg-[#ff2d3d]/20 px-4 py-2 font-semibold">{err}</p>}</div>
      <div className="flex flex-wrap items-center gap-2">
        {isHost ? (
          <button className="btn btn-primary min-w-[16rem] text-2xl" onClick={() => void start()} disabled={busy || s.players.length < 2}>
            {busy ? 'Starting…' : 'Start qualifying'}
          </button>
        ) : (
          <p className="cond flex items-center gap-2 text-xl font-bold"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#22c55e]" />{isPublic ? (startsIn !== null ? `Race starts in ${startsIn} s` : 'Waiting for another driver…') : `Waiting for ${hostName} to start…`}</p>
        )}
        {isHost && s.players.length < 2 && <span className="text-mute">Waiting for at least one more driver.</span>}
        <button className="btn btn-ghost ml-auto" onClick={onLeave}>Leave room</button>
      </div>
    </div>
  );
}

function Choice<T extends string | number>({ label, value, options, disabled, onPick }: { label: string; value: T; options: { v: T; l: string }[]; disabled: boolean; onPick: (v: T) => void }) {
  return (
    <div>
      <p className="cond mb-1.5 font-semibold text-mute">{label}</p>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={String(o.v)} role="radio" aria-checked={o.v === value} disabled={disabled && o.v !== value} onClick={() => o.v !== value && onPick(o.v)}
            className={`cond min-w-[3.5rem] rounded-full px-4 py-1.5 text-lg font-bold transition-colors ${o.v === value ? 'bg-ink text-bg' : 'bg-white/5 hover:bg-white/10 disabled:opacity-40 disabled:hover:bg-white/5'}`}>
            {o.l}
          </button>
        ))}
      </div>
    </div>
  );
}

function Avatar({ p, mood, reduced, era, size }: { p: Player; mood: CamMood; reduced: boolean; era: Era; size?: number }) {
  return <DriverCam mood={mood} livery={liveryFor(p.driver.kit)} number={String(p.driver.number ?? '')} name={p.driver.last} nat={p.driver.nat} skin={p.driver.skin} reduced={reduced} era={era} size={size} />;
}

// ------------------------------------------------------------------ the race
function Race({ s, now, act, reduced, era }: { s: PublicRoom; now: () => number; act: Act; reduced: boolean; era: Era }) {
  const settings = useSettings();
  const t = now();
  const ph = s.phase;
  const q = s.question;
  const live = ph.kind === 'question' && q && q.index === ph.index ? q : null;
  // The question can arrive a moment before it starts: show it from its start time.
  const showQ = live ?? (q && t >= q.start ? q : null);
  const myPos = s.standings.findIndex((x) => x.pid === s.you) + 1;
  const me = s.standings.find((x) => x.pid === s.you);

  return (
    <div className="space-y-3">
      <div className="glass flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <span className="cond text-2xl font-extrabold italic leading-none">Qualifying</span>
        <span className={`cond rounded px-1.5 text-sm font-bold ${s.settings.mode === 'niche' ? 'bg-[#a855f7] text-white' : 'bg-ink text-bg'}`}>{s.settings.mode === 'niche' ? 'Niche' : 'Normal'}</span>
        <ol className="order-3 flex w-full gap-1 sm:order-none sm:w-auto sm:flex-1" aria-label="Questions">
          {Array.from({ length: s.total }, (_, i) => {
            const r = s.results[i]?.answers[s.you];
            const done = i < s.results.length;
            const color = done ? (r ? stageOf(r.tier)?.color : STALLED.color) : undefined;
            const cur = (ph.kind === 'question' || ph.kind === 'reveal') && ph.index === i && !done;
            return <li key={i} className={`h-2 flex-1 rounded-full ${cur ? 'animate-pulse bg-white/60' : 'bg-white/10'}`} style={color ? { background: color } : undefined} />;
          })}
        </ol>
        <dl className="ml-auto flex items-baseline gap-4 sm:ml-0">
          <div className="text-right"><dt className="sr-only">Position</dt><dd className="num text-2xl leading-none">{myPos ? ordinal(myPos) : '–'}</dd></div>
          <div className="text-right"><dt className="sr-only">Points</dt><dd className="num text-2xl leading-none">{me?.points ?? 0}<span className="ml-0.5 text-sm text-mute">pts</span></dd></div>
        </dl>
      </div>

      <AnimatePresence mode="wait">
        {ph.kind === 'lights' && <motion.div key="lights" exit={{ opacity: 0 }}><SyncedLights startAt={ph.startAt} now={t} reduced={reduced} /></motion.div>}
        {ph.kind === 'question' && showQ && (
          <motion.div key={`q${showQ.index}`} exit={{ opacity: 0, x: reduced ? 0 : -60 }} transition={{ duration: 0.25 }} className="space-y-3">
            <Question s={s} q={showQ} now={t} act={act} reduced={reduced} preview={settings.preview} />
          </motion.div>
        )}
        {ph.kind === 'question' && !showQ && <motion.p key="wait" className="cond animate-pulse py-10 text-center text-2xl text-mute">Next question…</motion.p>}
        {ph.kind === 'reveal' && (
          <motion.div key={`r${ph.index}`} exit={{ opacity: 0 }}>
            <Reveal s={s} index={ph.index} next={Math.max(0, Math.ceil((ph.revealEnd - t) / 1000))} last={ph.index + 1 >= s.total} reduced={reduced} era={era} />
          </motion.div>
        )}
      </AnimatePresence>

      {ph.kind !== 'reveal' && <Grid s={s} now={t} reduced={reduced} era={era} />}
    </div>
  );
}

/** The five red lights, in step with the server clock on every phone. */
function SyncedLights({ startAt, now, reduced }: { startAt: number; now: number; reduced: boolean }) {
  const since = now - (startAt - LIGHTS_MS);
  const lit = Math.max(0, Math.min(5, Math.floor((since - 300) / 700) + 1));
  const prev = useRef(0);
  useEffect(() => { if (lit > prev.current) sfx.lightOn(); prev.current = lit; }, [lit]);
  useEffect(() => () => sfx.lightsOut(), []);
  return (
    <div className="glass flex flex-col items-center gap-5 px-4 py-8" role="status" aria-live="polite">
      <div className="flex gap-2 rounded-2xl bg-[#0b0a18]/90 p-3 shadow-2xl ring-1 ring-white/10 sm:gap-3 sm:p-4">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2 rounded-xl bg-[#17152e] p-2">
            {[0, 1].map((row) => (
              <motion.div key={row} className="h-9 w-9 rounded-full sm:h-12 sm:w-12" animate={{ opacity: lit > i ? 1 : 0.12, scale: lit > i && !reduced ? [1.12, 1] : 1 }} transition={{ duration: 0.12 }}
                style={{ background: 'radial-gradient(circle at 35% 35%, #ff6b74, #ff1e2d 45%, #7a0a12)', boxShadow: lit > i ? '0 0 26px 6px rgba(255,30,45,.55)' : 'none' }} />
            ))}
          </div>
        ))}
      </div>
      <p className="text-2xl font-black italic">{lit < 5 ? 'Qualifying starts…' : 'Hold…'}</p>
    </div>
  );
}

function Question({ s, q, now, act, reduced, preview: previewOn }: { s: PublicRoom; q: NonNullable<PublicRoom['question']>; now: number; act: Act; reduced: boolean; preview: boolean }) {
  const settings = useSettings();
  const [input, setInput] = useState('');
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const left = (q.end - now) / 1000;
  const locked = mine ?? s.mine?.name ?? null;
  const misses = s.misses[s.you] ?? 0;
  const preview = useNamePreview(q.kind, input, previewOn && !locked);
  const lastWhole = useRef(99);
  useEffect(() => { const w = Math.ceil(left); if (w !== lastWhole.current && w <= 5 && w > 0 && !locked) sfx.tick(); lastWhole.current = w; }, [left, locked]);
  useEffect(() => { if (!locked) inputRef.current?.focus(); }, [locked]);

  const submit = async () => {
    unlockAudio();
    const typed = input.trim();
    if (!typed || busy || locked) return;
    setBusy(true);
    try {
      const o = await act<RoomAnswer>('answer', { index: q.index, input: typed });
      if (o.status === 'ok') { setMine(o.name); sfx.pick(); vibrate(20, settings.haptics); }
      else if (o.status === 'locked') setMine(s.mine?.name ?? typed);
      else if (o.status === 'late') setWrong({ id: Date.now(), text: 'Time’s up', tone: 'flag' });
      else if (o.status === 'ambiguous') { sfx.pick(); setWrong({ id: Date.now(), text: 'Which one?', sub: o.reason, tone: 'flag' }); }
      else if (o.status !== 'empty') {
        sfx.error(); vibrate(30, settings.haptics); setInput('');
        setWrong({ id: Date.now(), text: "That's incorrect", sub: o.status === 'unknown' ? `We don't know “${typed}”. Keep trying.` : `${'name' in o ? o.name : typed} doesn't fit. Keep trying.`, tone: 'incorrect' });
      }
    } catch (e) {
      setWrong({ id: Date.now(), text: 'No signal', sub: (e as Error).message, tone: 'flag' });
    } finally { setBusy(false); }
  };

  return (
    <>
      <PromptCard index={q.index} total={s.total} difficulty={DIFF_LABEL[q.difficulty] ?? ''} reduced={reduced}>
        <h1 className="text-balance text-[clamp(1.6rem,4.4vw,2.6rem)] font-bold leading-[1.1]">{q.text}</h1>
      </PromptCard>
      <AnimatePresence mode="wait">
        {locked ? (
          <motion.div key="locked" initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="glass flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="cond text-lg font-bold text-[#86efac]">Locked in</p>
              <p className="text-2xl font-black italic">“{locked}”</p>
              <p className="text-sm text-mute">How rare it is shows at the reveal.</p>
            </div>
            <p className="num text-3xl text-mute">{Math.max(0, left).toFixed(1)}s</p>
          </motion.div>
        ) : (
          <AnswerForm value={input} onChange={setInput} onSubmit={() => void submit()} busy={busy} wrong={wrong} onClearFlag={() => setWrong(null)}
            left={left} seconds={s.settings.seconds} preview={preview} misses={misses} inputRef={inputRef} reduced={reduced} />
        )}
      </AnimatePresence>
    </>
  );
}

/** Everyone in the room, live: who's still thinking and who's locked in. */
function Grid({ s, now, reduced, era }: { s: PublicRoom; now: number; reduced: boolean; era: Era }) {
  const ph = s.phase;
  const q = ph.kind === 'question' ? s.question : null;
  const left = q ? (q.end - now) / 1000 : 99;
  return (
    <ul className="grid grid-cols-4 gap-1.5 sm:grid-cols-8" aria-label="Drivers in the room">
      {s.players.map((p) => {
        const isIn = s.locked.includes(p.pid);
        const mood: CamMood = isIn ? 'pleased' : left <= 5 ? 'nervous' : 'focused';
        const miss = s.misses[p.pid] ?? 0;
        return (
          <li key={p.pid} className={`relative rounded-xl bg-[#0d0b26]/60 p-1.5 text-center ${p.pid === s.you ? 'ring-1 ring-white/40' : ''}`}>
            <Avatar p={p} mood={mood} reduced={reduced} era={era} />
            <p className={`cond mt-0.5 text-xs font-bold ${isIn ? 'text-[#86efac]' : 'text-mute'}`}>{ph.kind !== 'question' ? ' ' : isIn ? 'Locked in' : miss ? `${miss} wrong` : 'Thinking…'}</p>
          </li>
        );
      })}
    </ul>
  );
}

function moodFor(tier: TierId | undefined | null): CamMood {
  if (!tier) return 'dazed';
  return ((stageOf(tier)?.emotion ?? STALLED.emotion) as Emotion) as CamMood;
}

function Reveal({ s, index, next, last, reduced, era }: { s: PublicRoom; index: number; next: number; last: boolean; reduced: boolean; era: Era }) {
  const r = s.results[index];
  const settings = useSettings();
  const mine = r?.answers[s.you] ?? null;
  // Your car runs for your answer as the reveal starts.
  useEffect(() => {
    const kind = mine ? (stageOf(mine.tier)?.id ?? 'blowout') : 'none';
    void scene.play(kind, mine?.meters ?? 0);
    const t = setTimeout(() => { sfx.tier(kind); if (kind === 'grandslam' || kind === 'winner') { sfx.crowd(kind === 'grandslam' ? 1.4 : 1); vibrate([60, 40, 120], settings.haptics); } }, reduced ? 50 : 900);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => {
    if (!r) return [];
    return s.players.map((p) => ({ p, a: r.answers[p.pid] ?? null }))
      .sort((x, y) => ((y.a ? y.a.points + y.a.bonus : -1) - (x.a ? x.a.points + x.a.bonus : -1)) || ((x.a?.ms ?? 1e9) - (y.a?.ms ?? 1e9)));
  }, [r, s.players]);
  if (!r) return <p className="cond animate-pulse py-10 text-center text-2xl text-mute">Checking the timing screens…</p>;

  return (
    <div className="space-y-3">
      <div className="glass px-5 py-3">
        <p className="cond text-sm font-semibold text-mute">Question {index + 1} of {s.total} · results</p>
        <p className="text-lg font-bold text-mute sm:text-xl">{r.text}</p>
      </div>
      <ol className="glass divide-y divide-white/5 overflow-hidden" aria-label="Answers">
        {rows.map(({ p, a }, i) => {
          const st = a ? stageOf(a.tier) : null;
          const color = st?.color ?? STALLED.color;
          return (
            <motion.li key={p.pid} initial={reduced ? { opacity: 0 } : { opacity: 0, x: -30 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: reduced ? 0 : 0.5 + i * 0.22, type: 'spring', stiffness: 300, damping: 26 }}
              className={`flex items-center gap-3 px-3 py-2 ${p.pid === s.you ? 'bg-white/[0.06]' : ''}`}>
              <div className="w-12 flex-none sm:w-14"><Avatar p={p} mood={moodFor(a?.tier)} reduced={reduced} era={era} /></div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{p.name}{p.pid === s.you ? ' (you)' : ''}</p>
                <p className="truncate text-lg font-semibold">{a ? `“${a.e}”` : <span className="text-mute">No answer</span>}</p>
                <p className="flex flex-wrap items-center gap-1.5 text-sm">
                  <span className="cond rounded-full px-2 font-bold" style={{ background: `${color}33`, color }}>{st?.name ?? STALLED.name}</span>
                  {a?.unique && <span className="cond rounded-full bg-[#38bdf8]/20 px-2 font-bold text-[#7dd3fc]">Only you said it · +{a.bonus}</span>}
                  {a && <span className="num text-mute">{fmtSec(a.ms)}</span>}
                </p>
              </div>
              <p className="num flex-none text-2xl" style={{ color }}>+{a ? a.points + a.bonus : 0}</p>
            </motion.li>
          );
        })}
      </ol>
      {r.gem.name && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduced ? 0 : 0.6 + rows.length * 0.22 }} className="glass px-4 py-3">
          <p className="cond font-bold" style={{ color: GRAND_SLAM.color }}>Grand Slam answer: {r.gem.name}</p>
          <p className="text-sm text-mute">{r.gem.fact}</p>
        </motion.div>
      )}
      <Standings s={s} reduced={reduced} compact />
      <p className="cond text-center text-lg font-bold text-mute" aria-live="polite">{last ? 'Final classification in' : 'Next question in'} {next}…</p>
    </div>
  );
}

/** The timing screen: position, driver, points, gap to pole. */
function Standings({ s, reduced, compact = false }: { s: PublicRoom; reduced: boolean; compact?: boolean }) {
  const lead = s.standings[0]?.points ?? 0;
  const byPid = new Map(s.players.map((p) => [p.pid, p]));
  return (
    <section className="glass overflow-hidden" aria-label="Timing screen">
      <h2 className="cond flex items-center justify-between bg-[#0d0b26]/60 px-4 py-1.5 text-sm font-bold text-mute"><span>Timing screen</span><span>Gap</span></h2>
      <ol>
        {s.standings.map((x, i) => {
          const p = byPid.get(x.pid);
          if (!p) return null;
          return (
            <motion.li key={x.pid} layout={!reduced} transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              className={`flex items-center gap-3 px-4 ${compact ? 'py-1' : 'py-2'} ${x.pid === s.you ? 'bg-white/[0.07]' : ''} ${i === 0 ? 'text-[#facc15]' : ''}`}>
              <span className="num w-8 text-lg">{ordinal(i + 1)}</span>
              <span className="h-5 w-1.5 flex-none rounded-sm" style={{ background: liveryFor(p.driver.kit).primary }} />
              <span className="min-w-0 flex-1 truncate font-bold text-ink">{p.name}</span>
              <span className="num text-lg text-ink">{x.points}</span>
              <span className="num w-16 text-right text-mute">{i === 0 ? 'Pole' : `+${lead - x.points}`}</span>
            </motion.li>
          );
        })}
      </ol>
    </section>
  );
}

// ------------------------------------------------------------------ final grid
function Final({ s, act, onLeave, reduced, era }: { s: PublicRoom; act: Act; onLeave: () => void; reduced: boolean; era: Era }) {
  const isHost = s.host === s.you;
  const [busy, setBusy] = useState(false);
  const byPid = new Map(s.players.map((p) => [p.pid, p]));
  const podium = s.standings.slice(0, 3).map((x) => ({ x, p: byPid.get(x.pid)! })).filter((r) => r.p);
  const myPos = s.standings.findIndex((x) => x.pid === s.you) + 1;
  useEffect(() => { sfx.flag(); if (myPos === 1) setTimeout(() => sfx.crowd(1.3), 500); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const order = podium.length === 3 ? [podium[1], podium[0], podium[2]] : podium;
  const heights = podium.length === 3 ? ['h-20', 'h-28', 'h-14'] : ['h-28', 'h-20'];
  const moods: CamMood[] = ['legendary', 'ecstatic', 'pleased'];

  return (
    <div className="space-y-3">
      <section className="glass p-5 text-center sm:p-7">
        <p className="cond text-lg font-bold text-mute">Qualifying classification</p>
        <h1 className="text-balance text-[clamp(2rem,6vw,3.4rem)] font-black italic leading-none">
          {podium[0] ? (podium[0].x.pid === s.you ? 'You’re on pole!' : `${podium[0].p.name} takes pole`) : 'Chequered flag'}
        </h1>
        {myPos > 1 && <p className="mt-1 text-xl">You qualified {ordinal(myPos)}.</p>}
        <div className="mx-auto mt-5 flex max-w-lg items-end justify-center gap-2">
          {order.map(({ x, p }) => {
            const rank = s.standings.indexOf(x);
            return (
              <motion.div key={x.pid} initial={reduced ? { opacity: 0 } : { opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: reduced ? 0 : 0.3 + (2 - rank) * 0.35, type: 'spring', stiffness: 220, damping: 18 }} className="flex w-1/3 flex-col items-center">
                <div className="w-[88px] sm:w-[110px]"><Avatar p={p} mood={moods[rank] ?? 'pleased'} reduced={reduced} era={era} /></div>
                <div className={`mt-1 flex w-full flex-col items-center justify-start rounded-t-xl pt-2 ${heights[order.length === 3 ? [1, 0, 2][rank] : rank]}`} style={{ background: rank === 0 ? '#facc15' : rank === 1 ? '#cbd5e1' : '#d97706', color: '#141233' }}>
                  <span className="num text-2xl">{ordinal(rank + 1)}</span>
                  <span className="cond text-sm font-bold">{x.points} pts</span>
                </div>
              </motion.div>
            );
          })}
        </div>
      </section>

      <section className="glass overflow-x-auto" aria-label="Full classification">
        <table className="w-full min-w-[30rem] text-left">
          <thead className="cond bg-[#0d0b26]/60 text-sm text-mute">
            <tr><th className="px-3 py-1.5">Pos</th><th className="px-3 py-1.5">Driver</th><th className="px-3 py-1.5 text-right">Points</th><th className="px-3 py-1.5 text-right">Distance</th><th className="px-3 py-1.5 text-right">Grand Slams</th><th className="px-3 py-1.5 text-right">Answered</th></tr>
          </thead>
          <tbody>
            {s.standings.map((x, i) => {
              const p = byPid.get(x.pid);
              if (!p) return null;
              return (
                <tr key={x.pid} className={`border-t border-white/5 ${x.pid === s.you ? 'bg-white/[0.07]' : ''}`}>
                  <td className="num px-3 py-2 text-lg">{ordinal(i + 1)}</td>
                  <td className="px-3 py-2 font-bold"><span className="mr-2 inline-block h-4 w-1.5 rounded-sm align-middle" style={{ background: liveryFor(p.driver.kit).primary }} />{p.name}<span className="ml-2 text-sm font-normal text-mute">{p.driver.last}</span></td>
                  <td className="num px-3 py-2 text-right text-lg">{x.points}</td>
                  <td className="num px-3 py-2 text-right">{fmtKm(x.meters)}</td>
                  <td className="num px-3 py-2 text-right" style={{ color: x.slams ? GRAND_SLAM.color : undefined }}>{x.slams}</td>
                  <td className="num px-3 py-2 text-right">{x.answered}/{s.total}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        {isHost || s.settings.visibility === 'public' ? (
          <button className="btn btn-primary text-xl" disabled={busy} onClick={async () => { setBusy(true); try { await act('again'); } finally { setBusy(false); } }}>Back to the lobby</button>
        ) : <p className="text-mute">The host can take everyone back to the lobby for another session.</p>}
        <button className="btn btn-ghost ml-auto" onClick={onLeave}>Leave room</button>
      </div>
    </div>
  );
}
