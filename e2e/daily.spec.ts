/**
 * Plays a full Daily Grand Prix in a real browser: Purple Lap, an obvious answer, a typo,
 * a real-but-wrong answer ("That's incorrect", then a right one), a "Which one?" picker (when today
 * has a shared surname), a timeout,
 * then checks results, sharing, and that refreshing can't reroll.
 *
 * SHOTS=dir saves screenshots of each stage.
 */
import { expect, test, type Page } from '@playwright/test';
import { loadDatabaseNode } from '../src/lib/data/load-node';
import { todaysPuzzle } from '../src/lib/daily/schedule';
import { buildContext, evaluateInput } from '../src/lib/game/evaluate';
import { resolvePrompt } from '../src/lib/game/prompts/templates';
import type { DailyPoolItem } from '../src/lib/daily/types';
import normalPool from '../data/generated/daily-pool-normal.json';
import nichePool from '../data/generated/daily-pool-niche.json';

const db = loadDatabaseNode();
const shots = process.env.SHOTS;
const snap = async (page: Page, name: string, project: string) => { if (shots) await page.screenshot({ path: `${shots}/${project}-${name}.png` }); };

/** A misspelling the matcher should fix: swap two middle letters of the surname. */
const typo = (name: string) => {
  const parts = name.split(' ');
  const last = parts[parts.length - 1];
  if (last.length < 6) return name;
  const i = Math.floor(last.length / 2);
  parts[parts.length - 1] = last.slice(0, i) + last[i + 1] + last[i] + last.slice(i + 2);
  return parts.join(' ');
};

test('play a full Daily Grand Prix', async ({ page }, info) => {
  const puzzle = todaysPuzzle(normalPool as unknown as DailyPoolItem[], Date.now(), 'normal');
  const ctxs = puzzle.prompts.map((p) => buildContext(db, resolvePrompt(p.spec, db), p.gem.id));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await page.getByRole('button', { name: "LET'S RACE" }).or(page.getByRole('button', { name: 'NEXT' })).first().waitFor();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(800);
  await snap(page, '01-menu', info.project.name);
  await page.getByRole('button', { name: /Normal/ }).first().click();
  await page.getByRole('button', { name: 'START ENGINE' }).click();
  await snap(page, '02-lights', info.project.name);

  const used = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const ctx = ctxs[i];
    const item = puzzle.prompts[i];
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(item.text, { timeout: 15_000 });
    const input = page.getByLabel('Your answer');
    const free = ctx.score.order.filter((id) => !used.has(id));
    let answer: string;
    let expectTier: RegExp | null = null;
    if (i === 0) { answer = item.gem.name; expectTier = /PURPLE LAP/; }
    else if (i === 1) { answer = db.get(ctx.prompt.kind, free[0])!.name; expectTier = /GRANDSTAND|MIDFIELD/; }
    else if (i === 2) {
      // A mid-pool answer with a long enough surname to misspell.
      const target = free.slice(Math.floor(free.length * 0.4)).map((id) => db.get(ctx.prompt.kind, id)!).find((e) => { const o = evaluateInput(typo(e.name), ctx); return typo(e.name) !== e.name && o.status === 'ok' && o.corrected; }) ?? db.get(ctx.prompt.kind, free[1])!;
      answer = typo(target.name);
    }
    else if (i === 3) {
      // A real entity of the right kind that does NOT fit → "That's incorrect", keep trying.
      const wrong = db.entities(ctx.prompt.kind).filter((e) => !ctx.prompt.pool.has(e.id)).sort((a, b) => b.familiarity - a.familiarity)[0];
      await input.fill(wrong.name);
      await input.press('Enter');
      await expect(page.locator('#answer-feedback')).toContainText("That's incorrect");
      await snap(page, '04-incorrect', info.project.name);
      answer = db.get(ctx.prompt.kind, free[3])!.name;
    } else if (i === 4) {
      // Unrecognised text: also "That's incorrect", and it must NOT cost the prompt.
      await input.fill('zzqx notadriver');
      await input.press('Enter');
      await expect(page.locator('#answer-feedback')).toContainText("That's incorrect");
      answer = db.get(ctx.prompt.kind, free[Math.floor(free.length * 0.85)])!.name;
    } else if (i === 5) {
      // Try a shared surname to trigger the picker, when one exists in this pool.
      const shared = free.map((id) => db.get(ctx.prompt.kind, id)!).find((e) => {
        const o = evaluateInput(e.name.split(' ').pop()!, ctx);
        return o.status === 'pick';
      });
      answer = shared ? shared.name.split(' ').pop()! : db.get(ctx.prompt.kind, free[2])!.name;
      if (shared) {
        await input.fill(answer);
        await input.press('Enter');
        await expect(page.getByRole('dialog', { name: /WHICH ONE/i })).toBeVisible();
        await snap(page, '05-picker', info.project.name);
        await page.getByRole('dialog').getByRole('button').first().click();
        answer = '';
      }
    } else {
      // Last prompt: let the clock run out.
      answer = '';
      await snap(page, '06-prompt', info.project.name);
      await expect(page.getByText('No correct answer in time')).toBeVisible({ timeout: 40_000 });
    }
    if (answer) {
      await input.fill(answer);
      if (i === 0) await snap(page, '03-typing', info.project.name);
      await input.press('Enter');
    }
    const next = page.getByRole('button', { name: /NEXT PROMPT|CHEQUERED FLAG/ });
    await next.waitFor({ timeout: 40_000 });
    if (expectTier) await expect(page.locator('main')).toContainText(expectTier);
    if (i === 0) { await page.waitForTimeout(1200); await snap(page, '04-purple', info.project.name); }
    if (i === 1) { await page.waitForTimeout(1200); await snap(page, '04-grandstand', info.project.name); }
    if (i === 3) await expect(page.locator('main')).toContainText('after 1 incorrect guess');
    if (i === 2) { await expect(page.locator('main s')).toBeVisible(); await snap(page, '04-corrected', info.project.name); }
    await expect(page.getByRole('region', { name: 'Results classification' })).toBeVisible();
    const accepted = ctx.score.order.find((id) => answer && db.get(ctx.prompt.kind, id)!.name === answer);
    if (accepted) used.add(accepted);

    // Refreshing mid-GP can't reroll: the same next prompt comes back.
    if (i === 1) {
      await page.reload();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(puzzle.prompts[2].text, { timeout: 15_000 });
      continue;
    }
    // Nothing may widen the page (on phones that shifts every tap).
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await next.click();
  }

  await expect(page.getByText('CHEQUERED FLAG')).toBeVisible();
  await page.waitForTimeout(1200);
  await snap(page, '07-results', info.project.name);
  const share = await page.locator('pre').innerText();
  expect(share).toMatch(new RegExp(`GRIDLION GP #${puzzle.gp} 🏁 Top speed [\\d,]+ km/h`));
  expect([...share.split('\n')[1]].filter((c) => /\p{Extended_Pictographic}/u.test(c)).length).toBeGreaterThanOrEqual(7);
  // The finished GP stays finished after a reload.
  await page.reload();
  await expect(page.getByText('CHEQUERED FLAG')).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
});

test('archive replays a past day in both modes, marked as archive', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gridlion:settings', JSON.stringify({ seenHowTo: true })));
  await page.goto('/#archive');
  await page.getByRole('tab', { name: 'NICHE' }).click();
  await page.getByRole('button', { name: /GP #29/ }).click();
  await expect(page.getByText(/ARCHIVE · doesn't count toward your streak/)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('main h2')).toContainText('NICHE');
});

test('niche mode: its own prompts, Purple Lap works', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('gridlion:settings', JSON.stringify({ seenHowTo: true })));
  const puzzle = todaysPuzzle(nichePool as unknown as DailyPoolItem[], Date.now(), 'niche');
  await page.goto('/#niche');
  await page.getByRole('button', { name: 'START ENGINE' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(puzzle.prompts[0].text, { timeout: 15_000 });
  await snap(page, '08-niche-prompt', info.project.name);
  await page.getByLabel('Your answer').fill(puzzle.prompts[0].gem.name);
  await page.getByLabel('Your answer').press('Enter');
  await expect(page.locator('main')).toContainText('PURPLE LAP', { timeout: 10_000 });
});
