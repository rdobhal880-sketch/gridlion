/** The trophy cabinet: worked out from the finished races saved on this device, so nothing extra is stored. */
import { stageOf } from '../game/tiers.config';
import type { DayProgress, Stats } from './progress';

export interface Trophy { id: string; title: string; how: string; have: number; need: number; won: boolean }

export function trophiesFrom(days: DayProgress[], stats: Pick<Stats, 'bestStreak'>[], packBests: number[]): Trophy[] {
  const count = (id: string) => days.reduce((n, d) => n + d.answers.filter((a) => a.status === 'ok' && stageOf(a.tier)?.id === id).length, 0);
  const max = (f: (d: DayProgress) => number) => days.reduce((m, d) => Math.max(m, f(d)), 0);
  const byDate = new Map<string, Set<string>>();
  for (const d of days) byDate.set(d.date, (byDate.get(d.date) ?? new Set()).add(d.mode));
  const streak = Math.max(0, ...stats.map((s) => s.bestStreak));
  const km = Math.floor(days.reduce((m, d) => m + d.meters, 0) / 1000);
  const t = (id: string, title: string, how: string, have: number, need: number): Trophy => ({ id, title, how, have: Math.min(have, need), need, won: have >= need });
  return [
    t('debut', 'Debut', 'Finish your first Grand Prix', days.length, 1),
    t('clean', 'Clean race', 'Answer all 7 questions in one race', max((d) => d.answers.filter((a) => a.status === 'ok').length), 7),
    t('winner', 'First win', 'Get a Race Winner answer', count('winner'), 1),
    t('slam', 'Grand Slam', 'Find a question’s hidden gem', count('grandslam'), 1),
    t('slams', 'Gem hunter', 'Find 10 hidden gems', count('grandslam'), 10),
    t('double', 'Double header', 'Finish Normal and Niche on the same day', Math.max(0, ...[...byDate.values()].map((s) => s.size)), 2),
    t('p300', 'On the podium', 'Score 300 points in one race', max((d) => d.points), 300),
    t('p600', 'Untouchable', 'Score 600 points in one race', max((d) => d.points), 600),
    t('week', 'Full race week', 'Race 7 days in a row', streak, 7),
    t('month', 'Season regular', 'Race 30 days in a row', streak, 30),
    t('distance', 'Race distance', 'Drive 305 km in total', km, 305),
    t('packs', 'Collector', 'Score points in 5 themed packs', packBests.filter((b) => b > 0).length, 5),
  ];
}
