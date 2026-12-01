/**
 * Plays a full Daily Grand Prix in a real browser against the real server (`next start`):
 * the one-time garage, a Grand Slam, an obvious answer, a typo, "That's incorrect" (then a right
 * answer), the "Which one?" picker when today has a shared surname, a timeout, the results, and
 * that refreshing can't reroll. Also checks the answers never reach the browser.
 *
 * Answers are worked out here in Node with the same libraries the server uses.
 * SHOTS=dir saves screenshots of each stage.
 */
import { expect, test, type Page } from '@playwright/test';
import { loadDatabaseNode } from '../src/lib/data/load-node';
import { dayIndexAt, puzzleForDay, type VersionedPools } from '../src/lib/daily/schedule';
import { buildContext, evaluateInput, evaluateTyped } from '../src/lib/game/evaluate';
import { resolvePrompt } from '../src/lib/game/prompts/templates';
import type { Mode } from '../src/lib/daily/types';
import normalV1 from '../data/generated/daily-pool-normal-v1.json';
import nicheV1 from '../data/generated/daily-pool-niche-v1.json';
import normalV2 from '../data/generated/daily-pool-normal-v2.json';
import nicheV2 from '../data/generated/daily-pool-niche-v2.json';
import deny from '../data/manual/denylist.json';

const db = loadDatabaseNode();
const POOLS = { 1: { normal: normalV1, niche: nicheV1 }, 2: { normal: normalV2, niche: nicheV2 } } as unknown as VersionedPools;
const shots = process.env.SHOTS;
const snap = async (page: Page, name: string, project: string) => { if (shots) await page.screenshot({ path: `${shots}/${project}-${name}.png` }); };
const today = (mode: Mode) => puzzleForDay(POOLS, dayIndexAt(Date.now()), mode);

/** A misspelling the matcher should fix: swap two middle letters of the surname. */
const typo = (name: string) => {
  const parts = name.split(' ');
  const last = parts[parts.length - 1];
  if (last.length < 6) return name;
  const i = Math.floor(last.length / 2);
  parts[parts.length - 1] = last.slice(0, i) + last[i + 1] + last[i] + last.slice(i + 2);
  return parts.join(' ');
};

async function chooseGarage(page: Page) {
  await expect(page.getByRole('heading', { name: 'Pick your team' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('list', { name: 'Teams' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Next: your driver' }).click();
  await page.getByRole('list', { name: 'Drivers' }).getByRole('button').nth(2).click();
  await page.getByRole('button', { name: 'Into the car' }).click();
}

test('play a full Daily Grand Prix', async ({ page }, info) => {
  const puzzle = today('normal');
  const ctxs = puzzle.prompts.map((p) => buildContext(db, resolvePrompt(p.spec, db), p.gem.id, deny.pairs));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await page.getByRole('button', { name: 'Next' }).or(page.getByRole('button', { name: 'Let’s race' })).first().waitFor();
  await page.keyboard.press('Escape');
  await snap(page, '01-menu', info.project.name);

  // Nothing the browser can fetch contains today's answers.
  const pub = await page.evaluate(() => fetch('/api/puzzle?mode=normal').then((r) => r.text()));
  expect(pub).not.toContain(puzzle.prompts[0].gem.name);
  expect(pub).not.toContain('"gem"');

  await page.getByRole('button', { name: /Normal/ }).first().click();
  await chooseGarage(page);
  await snap(page, '02-garage-done', info.project.name);
  await page.getByRole('button', { name: 'Start engine' }).click();

  const used = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const ctx = ctxs[i];
    const item = puzzle.prompts[i];
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(item.text, { timeout: 15_000 });
    const input = page.getByLabel('Your answer');
    const free = ctx.score.order.filter((id) => !used.has(id) && id !== item.gem.id);
    let answer = '';
    let stage: RegExp | null = null;
    if (i === 0) { answer = item.gem.name; stage = /Grand Slam/; used.add(item.gem.id); }
    else if (i === 1) { answer = db.get(ctx.prompt.kind, free[0])!.name; stage = /Tyre Blowout|Eliminated in Q2/; used.add(free[0]); }
    else if (i === 2) {
      const target = free.slice(Math.floor(free.length * 0.4)).map((id) => db.get(ctx.prompt.kind, id)!)
        .find((e) => { const o = evaluateInput(typo(e.name), ctx); return typo(e.name) !== e.name && o.status === 'ok' && o.corrected; }) ?? db.get(ctx.prompt.kind, free[1])!;
      answer = typo(target.name);
      used.add(target.id);
    } else if (i === 3) {
      // A real name of the right kind that does NOT fit → "That's incorrect", keep trying.
      const wrong = db.entities(ctx.prompt.kind).filter((e) => !ctx.prompt.pool.has(e.id)).sort((a, b) => b.familiarity - a.familiarity)[0];
      await input.fill(wrong.name);
      await input.press('Enter');
      await expect(page.locator('#answer-feedback')).toContainText("That's incorrect");
      await snap(page, '04-incorrect', info.project.name);
      answer = db.get(ctx.prompt.kind, free[3])!.name;
      used.add(free[3]);
    } else if (i === 4) {
      await input.fill('zzqx notadriver');
      await input.press('Enter');
      await expect(page.locator('#answer-feedback')).toContainText("That's incorrect");
      const id = free[Math.floor(free.length * 0.85)];
      answer = db.get(ctx.prompt.kind, id)!.name;
      used.add(id);
    } else if (i === 5) {
      // No multiple choice: a shared surname asks for the full name, which then scores.
      const shared = free.map((id) => db.get(ctx.prompt.kind, id)!).find((e) => evaluateTyped(e.name.split(' ').pop()!, ctx).status === 'ambiguous');
      if (shared) {
        await input.fill(shared.name.split(' ').pop()!);
        await input.press('Enter');
        await expect(page.locator('#answer-feedback')).toContainText('Type the full name');
        await snap(page, '05-full-name', info.project.name);
        answer = shared.name;
      } else answer = db.get(ctx.prompt.kind, free[2])!.name;
    } else {
      // Last question: let the clock run out.
      await expect(page.getByText('No answer in time', { exact: true })).toBeVisible({ timeout: 45_000 });
    }
    if (answer) { await input.fill(answer); await input.press('Enter'); }
    const next = page.getByRole('button', { name: /Next question|Take the chequered flag/ });
    await next.waitFor({ timeout: 45_000 });
    if (stage) await expect(page.locator('#stage-name')).toHaveText(stage);
    if (i === 2) await expect(page.locator('main')).toContainText('You typed');
    await snap(page, `03-stage-${i}`, info.project.name);
    // The card never shows a rarity percentage.
    await expect(page.locator('main')).not.toContainText('%');

    if (i === 1) {
      // Refreshing mid-race can't reroll: the next question comes back.
      await page.reload();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(puzzle.prompts[2].text, { timeout: 15_000 });
      continue;
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await next.click();
  }

  const finalScore = page.locator('#final-score');
  await expect(finalScore).toBeVisible();
  await expect(page.locator('main')).toContainText(/Better than (about )?\d+% of/, { timeout: 15_000 });
  await expect(page.locator('main')).toContainText('Race log');
  await page.waitForTimeout(1500);
  await snap(page, '07-results', info.project.name);
  await page.reload();
  await expect(finalScore).toBeVisible({ timeout: 15_000 });

  // The garage is a one-time choice: Niche goes straight to the start.
  await page.goto('/#niche');
  await expect(page.getByRole('button', { name: 'Start engine' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Pick your team' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('niche: its own questions, and the gem is a Grand Slam', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('gridlion:settings', JSON.stringify({ seenHowTo: true }));
    localStorage.setItem('gridlion:garage', JSON.stringify({ teamId: 'williams', teamName: 'Williams', driverId: 'alexander-albon', driverName: 'Alexander Albon', driverFirst: 'Alexander', driverLast: 'Albon', number: 23, code: 'ALB', season: 2026 }));
  });
  const puzzle = today('niche');
  await page.goto('/#niche');
  await page.getByRole('button', { name: 'Start engine' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(puzzle.prompts[0].text, { timeout: 15_000 });
  await page.getByLabel('Your answer').fill(puzzle.prompts[0].gem.name);
  await page.getByLabel('Your answer').press('Enter');
  await expect(page.locator('#stage-name')).toHaveText('Grand Slam', { timeout: 10_000 });
});

test('archive replays a past day; future days are refused', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('gridlion:settings', JSON.stringify({ seenHowTo: true }));
    localStorage.setItem('gridlion:garage', JSON.stringify({ teamId: 'ferrari', teamName: 'Ferrari', driverId: 'charles-leclerc', driverName: 'Charles Leclerc', driverFirst: 'Charles', driverLast: 'Leclerc', number: 16, code: 'LEC', season: 2026 }));
  });
  await page.goto('/#archive');
  await page.getByRole('tab', { name: 'Niche' }).click();
  await page.getByRole('button', { name: /GP 29/ }).click();
  await expect(page.locator('main')).toContainText('Archive', { timeout: 15_000 });
  const res = await page.evaluate(() => fetch('/api/puzzle?mode=normal&date=2099-01-01').then((r) => r.status));
  expect(res).toBe(403);
});

test('leaving after the seventh answer still finishes the race (no blank screen)', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('gridlion:settings', JSON.stringify({ seenHowTo: true }));
    localStorage.setItem('gridlion:garage', JSON.stringify({ teamId: 'mclaren', teamName: 'McLaren', driverId: 'lando-norris', driverName: 'Lando Norris', driverFirst: 'Lando', driverLast: 'Norris', number: 4, code: 'NOR', season: 2026 }));
  });
  let n = 0;
  await page.route('**/api/answer', (r) => r.fulfill({ json: { status: 'ok', name: 'X', input: 'x', corrected: false, tier: 'q2', points: 25, meters: 400, key: `driver:x${n++}`, sig: 'x' } }));
  await page.goto('/#daily');
  await page.getByRole('button', { name: 'Start engine' }).click();
  for (let i = 0; i < 7; i++) {
    await page.getByLabel('Your answer').fill('x', { timeout: 15_000 });
    await page.getByLabel('Your answer').press('Enter');
    const btn = page.getByRole('button', { name: i < 6 ? 'Next question' : 'Take the chequered flag' });
    await btn.waitFor({ timeout: 10_000 });
    if (i < 6) await btn.click();
  }
  // Leave before tapping "Take the chequered flag", then come back.
  await page.reload();
  await expect(page.locator('#final-score')).toBeVisible({ timeout: 15_000 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Normal/ }).first()).toContainText('See results');
});
