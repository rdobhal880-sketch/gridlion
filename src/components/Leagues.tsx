'use client';
import { motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, fetchOnline, leaguePost, type LeagueTable } from '@/lib/client/api';
import { copyText } from '@/lib/client/share';
import { playerId } from '@/lib/client/progress';
import { readJSON, writeJSON } from '@/lib/client/storage';
import { sfx, unlockAudio } from '@/lib/client/audio';
import { useGarage } from '@/lib/client/garage';
import { useReducedMotion } from '@/lib/client/settings';
import { scene } from '@/lib/client/scene';
import { OnlineSoon } from './Rooms';

interface Mine { code: string; token: string; title: string }
interface Saved { name: string; leagues: Mine[] }
const KEY = 'gridlion:leagues';
const load = (): Saved => {
  const s = readJSON<Saved | null>(KEY, null);
  return s && typeof s.name === 'string' && Array.isArray(s.leagues) ? s : { name: '', leagues: [] };
};
type Joined = { code: string; token: string; table: LeagueTable };

const FIELD = 'h-12 w-full rounded-full border-2 border-white/15 bg-[#0d0b26]/60 px-5 text-lg font-bold text-ink outline-none focus:border-white/60';

/** Friends leagues: a weekly table for a group, joined with a code. */
export default function Leagues({ code, go }: { code: string | null; go: (hash: string) => void }) {
  const [saved, setSaved] = useState<Saved | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => { setSaved(load()); scene.cruise(); fetchOnline().then((o) => setOnline(o.ready)).catch(() => setOnline(true)); }, []);
  const save = (s: Saved) => { writeJSON(KEY, s); setSaved(s); };
  if (!saved) return null;

  const mine = saved.leagues.find((l) => l.code === code);
  const drop = (c: string) => save({ ...saved, leagues: saved.leagues.filter((l) => l.code !== c) });
  if (mine) return <Table key={mine.code} mine={mine} go={go} onGone={() => { drop(mine.code); go('league'); }} />;
  return <Entry saved={saved} joinCode={code} online={online} go={go}
    onJoined={(j, name) => { save({ name, leagues: [...saved.leagues.filter((l) => l.code !== j.code), { code: j.code, token: j.token, title: j.table.name }] }); go(`league-${j.code}`); }} />;
}

function Entry({ saved, joinCode, online, go, onJoined }: { saved: Saved; joinCode: string | null; online: boolean | null; go: (h: string) => void; onJoined: (j: Joined, name: string) => void }) {
  const garage = useGarage((s) => s.garage);
  const [name, setName] = useState(saved.name || garage?.driverLast || '');
  const [league, setLeague] = useState('');
  const [code, setCode] = useState(joinCode ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async (action: 'create' | 'join') => {
    if (!name.trim()) { setErr('Type your name first.'); return; }
    unlockAudio(); setBusy(true); setErr(null);
    try { onJoined(await leaguePost<Joined>(action, { pid: playerId(), name: name.trim(), ...(action === 'create' ? { league } : { code }) }), name.trim()); }
    catch (e) { setErr((e as Error).message); sfx.error(); } finally { setBusy(false); }
  };
  const off = busy || online === false;

  return (
    <div className="relative z-10 mx-auto max-w-4xl px-4 pb-[38vh] pt-2">
      <h1 className="text-[clamp(2.6rem,8vw,4.6rem)] font-black italic leading-[0.9]">Friends league</h1>
      <p className="mt-3 max-w-xl text-xl leading-snug">Race the daily Grands Prix as usual. Your points from Normal and Niche go on a table with your friends, and it starts again every Monday.</p>
      {online === false && <OnlineSoon what="Friends league" />}

      {saved.leagues.length > 0 && (
        <section className="glass mt-5 p-5" aria-label="Your leagues">
          <h2 className="text-2xl font-black italic">Your leagues</h2>
          <ul className="mt-2 divide-y divide-white/10">
            {saved.leagues.map((l) => (
              <li key={l.code} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 truncate font-bold">{l.title} <span className="num font-normal text-mute">{l.code}</span></span>
                <button className="btn btn-ghost !min-h-[44px] flex-none" onClick={() => go(`league-${l.code}`)}>See the table</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="glass mt-3 p-4 sm:p-5">
        <label htmlFor="league-you" className="font-bold">Your name in the league</label>
        <input id="league-you" value={name} onChange={(e) => setName(e.target.value.slice(0, 16))} maxLength={16} autoComplete="nickname" className={`mt-1 ${FIELD}`} />
        <p className="mt-1 text-sm text-mute">Everyone in the league sees this. A nickname is fine.</p>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <form className="glass flex flex-col gap-3 p-5" onSubmit={(e) => { e.preventDefault(); void run('create'); }}>
          <h2 className="text-2xl font-black italic">Start a league</h2>
          <label htmlFor="league-name" className="sr-only">League name</label>
          <input id="league-name" value={league} onChange={(e) => setLeague(e.target.value.slice(0, 28))} placeholder="League name" autoComplete="off" className={FIELD} />
          <button className="btn btn-primary mt-auto text-xl" disabled={off || !league.trim()}>Start the league</button>
        </form>
        <form className="glass flex flex-col gap-3 p-5" onSubmit={(e) => { e.preventDefault(); void run('join'); }}>
          <h2 className="text-2xl font-black italic">Join a league</h2>
          <label htmlFor="league-code" className="sr-only">League code</label>
          <input id="league-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 8))} placeholder="CODE" autoComplete="off" autoCapitalize="characters" spellCheck={false} className={`num text-center tracking-[0.3em] ${FIELD}`} />
          <button className="btn btn-ghost mt-auto text-xl" disabled={off || !code.trim()}>Join</button>
        </form>
      </div>
      <div role="status" aria-live="polite" className="min-h-8 pt-3">{err && <p className="rounded-xl bg-[#ff2d3d]/20 px-4 py-2 font-semibold">{err}</p>}</div>
      <button className="btn btn-ghost" onClick={() => go('')}>Back to the menu</button>
    </div>
  );
}

function Table({ mine, go, onGone }: { mine: Mine; go: (h: string) => void; onGone: () => void }) {
  const reduced = useReducedMotion();
  const [t, setT] = useState<LeagueTable | null>(null);
  const [err, setErr] = useState<{ msg: string; gone: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [sure, setSure] = useState<string | null>(null);
  const who = useCallback(() => ({ code: mine.code, token: mine.token, pid: playerId() }), [mine]);

  const refresh = useCallback(async () => {
    try { setT(await leaguePost<LeagueTable>('table', who())); setErr(null); }
    catch (e) { setErr({ msg: (e as Error).message, gone: e instanceof ApiError && [403, 404, 410].includes(e.status) }); }
  }, [who]);
  useEffect(() => {
    void refresh();
    const vis = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', vis);
    return () => document.removeEventListener('visibilitychange', vis);
  }, [refresh]);

  const invite = async () => {
    const url = `${location.origin}/#league-${mine.code}`;
    const text = `Join my GRIDLION league “${mine.title}”. Code: ${mine.code}`;
    if (navigator.share) { try { await navigator.share({ title: 'GRIDLION league', text, url }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
    if (await copyText(`${text}\n${url}`)) { setCopied(true); setTimeout(() => setCopied(false), 1800); }
  };
  /** The first tap asks, the second one does it. */
  const leave = async (target?: string) => {
    const key = target ?? 'me';
    if (sure !== key) { setSure(key); return; }
    setSure(null);
    try { await leaguePost('leave', { ...who(), target }); if (target) void refresh(); else onGone(); }
    catch (e) { setErr({ msg: (e as Error).message, gone: false }); }
  };

  if (err?.gone) return (
    <div className="glass relative z-10 mx-auto mt-16 max-w-md space-y-3 p-6 text-center">
      <p className="text-xl font-bold">{err.msg}</p>
      <button className="btn btn-primary" onClick={onGone}>Back to leagues</button>
    </div>
  );
  if (!t && !err) return <p className="cond relative z-10 animate-pulse py-24 text-center text-2xl text-mute">Loading the table…</p>;
  const days = t ? Math.floor(t.endsInMs / 86_400_000) : 0;
  const hours = t ? Math.ceil(t.endsInMs / 3_600_000) : 0;

  return (
    <div className="relative z-10 mx-auto max-w-2xl space-y-3 px-4 pb-[38vh]">
      {err && <p className="rounded-xl bg-[#ff2d3d]/20 px-4 py-2 font-semibold" role="status">{err.msg}</p>}
      {t && (
        <>
          <section className="glass p-5 sm:p-6">
            <h1 className="text-balance text-[clamp(2rem,7vw,3.2rem)] font-black italic leading-none">{t.name}</h1>
            <p className="mt-2 text-mute">Code <span className="num select-all text-xl text-ink">{t.code}</span> · this week ends in {days >= 1 ? `${days} day${days === 1 ? '' : 's'}` : `${hours} hour${hours === 1 ? '' : 's'}`}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn btn-primary" onClick={() => void invite()}>{copied ? 'Copied' : 'Invite friends'}</button>
              <button className="btn btn-ghost" onClick={() => go('daily')}>Race today’s Normal</button>
              <button className="btn btn-ghost" onClick={() => go('niche')}>Race today’s Niche</button>
            </div>
          </section>
          <section className="glass overflow-hidden" aria-label="This week’s table">
            <h2 className="cond flex justify-between bg-[#0d0b26]/60 px-4 py-1.5 text-sm font-bold text-mute"><span>This week</span><span>Points</span></h2>
            <ol>
              {t.rows.map((r, i) => (
                <motion.li key={r.id} layout={!reduced} className={`flex items-center gap-3 px-4 py-2.5 ${r.you ? 'bg-white/[0.07]' : ''}`}>
                  <span className={`num w-9 text-xl ${i === 0 && r.points > 0 ? 'text-[#facc15]' : 'text-mute'}`}>{r.points > 0 ? `P${i + 1}` : '–'}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{r.name}{r.you ? ' (you)' : ''}</span>
                    <span className="block text-sm text-mute">{r.races ? `${r.races} race${r.races === 1 ? '' : 's'} · best ${r.best}` : 'No races yet this week'}</span>
                  </span>
                  <span className="num text-2xl">{r.points}</span>
                  {t.owner && !r.you && <button className="btn btn-ghost !min-h-[40px] !px-3 !text-sm" onClick={() => void leave(r.id)} aria-label={`Remove ${r.name}`}>{sure === r.id ? 'Sure?' : '✕'}</button>}
                </motion.li>
              ))}
            </ol>
          </section>
          {t.last.length > 0 && (
            <section className="glass px-5 py-4">
              <h2 className="cond text-sm font-bold text-mute">Last week’s podium</h2>
              <p className="text-lg">{t.last.map((x, i) => `P${i + 1} ${x.name} (${x.points})`).join(' · ')}</p>
            </section>
          )}
          <p className="scene-plate px-4 py-2 text-sm text-mute">Only races finished on the day count. Points are added when you reach the results page.</p>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-ghost" onClick={() => go('league')}>All my leagues</button>
        <button className="btn btn-ghost ml-auto" onClick={() => void leave()}>{sure === 'me' ? 'Tap again to leave' : 'Leave league'}</button>
      </div>
    </div>
  );
}
