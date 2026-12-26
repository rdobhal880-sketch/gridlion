/** Themed packs, stats, the save file, friends leagues and public rooms, in a real browser. */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { loadDatabaseNode } from '../src/lib/data/load-node';
import { resolvePrompt, type PromptSpec } from '../src/lib/game/prompts/templates';
import nicheCat from '../data/generated/unlimited-niche.json';
import { dateKeyFor, dayIndexAt, gpNumber } from '../src/lib/daily/schedule';

const db = loadDatabaseNode();
const shots = process.env.SHOTS;
const snap = async (page: Page, name: string, project: string) => { if (shots) await page.screenshot({ path: `${shots}/${project}-${name}.png`, fullPage: true }); };
type Item = { s: PromptSpec; g: string };
const gemFor = (text: string) => {
  for (const it of nicheCat as Item[]) { const rp = resolvePrompt(it.s, db); if (rp.text === text) return db.get(rp.kind, it.g)!.name; }
  throw new Error(`Question not in the catalogue: ${text}`);
};

/** A returning player with a garage and three finished Normal races. */
async function player(browser: Browser, i = 0) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const grid = await (await page.request.get('/api/grid')).json();
  const d = grid.drivers[i];
  const today = dayIndexAt(Date.now());
  const tiers = [['blowout', 10, 100], ['q2', 25, 400], ['q3', 50, 800], ['winner', 100, 1500], ['grandslam', 250, 3000], ['q3', 50, 800], ['none', 0, 0]] as const;
  const store: Record<string, unknown> = {
    'gridlion:settings': { seenHowTo: true, motion: 'reduced', sound: false },
    'gridlion:garage': { v: 1, teamId: d.teamId, teamName: grid.teams.find((t: { id: string }) => t.id === d.teamId).name, driverId: d.id, driverName: d.name, driverFirst: d.first, driverLast: d.last, number: d.number, code: d.code, driverTeamId: d.teamId, nat: d.nat },
  };
  for (let k = 1; k <= 3; k++) {
    const date = dateKeyFor(today - k);
    store[`gridlion:v3:daily-normal:${date}`] = { v: 3, mode: 'normal', date, gp: gpNumber(today - k), archive: false, shownAt: {}, pausedMs: {}, misses: {}, finished: true, points: 0, meters: 0, answers: tiers.slice(0, 7).map(([tier, points, meters]) => ({ text: 'Q', input: 'x', status: tier === 'none' ? 'timeout' : 'ok', name: 'X', tier, points: points * (k === 2 ? 0 : 1), meters })) };
  }
  await page.goto('/privacy');
  await page.evaluate((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); }, store);
  return { ctx, page, errors, last: d.last as string };
}

test('A themed pack: ten questions, then a summary and a best score', async ({ browser }, info) => {
  const { ctx, page, errors } = await player(browser);
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Friends league/ })).toBeVisible();
  await snap(page, 'x1-menu', info.project.name);
  await page.getByRole('button', { name: /Themed packs/ }).click();
  await expect(page.getByRole('heading', { name: 'Themed packs' })).toBeVisible();
  await snap(page, 'x2-packs', info.project.name);
  await page.getByRole('button', { name: /^Ferrari/ }).click();
  for (let n = 0; n < 10; n++) {
    await expect(page.getByText(`Question ${n + 1} of 10`)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByLabel('Your answer')).toBeVisible({ timeout: 20_000 });
    const text = (await page.getByRole('heading', { level: 1 }).textContent())!.trim();
    await page.getByLabel('Your answer').fill(gemFor(text));
    await page.keyboard.press('Enter');
    await expect(page.locator('#stage-name')).toHaveText('Grand Slam', { timeout: 15_000 });
    if (n === 0) await snap(page, 'x3-pack-answer', info.project.name);
    await page.getByRole('button', { name: n === 9 ? 'Take the chequered flag' : 'Next question' }).click();
  }
  await expect(page.getByRole('heading', { name: 'Chequered flag!' })).toBeVisible();
  await snap(page, 'x4-pack-end', info.project.name);
  await page.getByRole('button', { name: 'Race it again' }).click();
  await expect(page.getByText('Question 1 of 10')).toBeVisible({ timeout: 20_000 });
  await page.goto('/#packs');
  await expect(page.getByText('Your best: 2500 pts')).toBeVisible();
  expect(errors).toEqual([]);
  await ctx.close();
});

test('Stats and trophies, moved to another device with a save file', async ({ browser }, info) => {
  const { ctx, page, errors } = await player(browser);
  await page.goto('/#stats');
  await expect(page.getByRole('heading', { name: 'Your stats' })).toBeVisible();
  await expect(page.getByText('485 pts')).toBeVisible();
  await snap(page, 'x5-stats', info.project.name);

  await page.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }); });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save to a file' }).click();
  const path = await (await dl).path();

  const other = await browser.newContext();
  const phone = await other.newPage();
  await phone.goto('/#stats');
  await expect(phone.getByRole('dialog', { name: 'How to play' })).toBeVisible();
  await phone.keyboard.press('Escape');
  await expect(phone.getByRole('dialog')).toHaveCount(0);
  await expect(phone.getByText('No Normal races finished yet.')).toBeVisible();
  await phone.getByRole('button', { name: 'Settings', exact: true }).click();
  await phone.getByLabel('Load a save file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"other"}') });
  await expect(phone.getByText('That isn’t a GRIDLION save file.')).toBeVisible();
  await phone.getByLabel('Load a save file').setInputFiles(path);
  await phone.getByText('This replaces the results on this device.').scrollIntoViewIfNeeded();
  await snap(phone, 'x6-load', info.project.name);
  await phone.getByRole('button', { name: 'Replace and load' }).click();
  await expect(phone.getByText('485 pts')).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
  await ctx.close(); await other.close();
});

test('Friends league: start one, a friend joins with the link', async ({ browser }, info) => {
  const a = await player(browser, 0), b = await player(browser, 3);
  await a.page.goto('/#league');
  await a.page.getByLabel('Your name in the league').fill('Asha');
  await a.page.getByLabel('League name').fill('Sunday Paddock');
  await a.page.getByRole('button', { name: 'Start the league' }).click();
  await expect(a.page.getByRole('heading', { name: 'Sunday Paddock' })).toBeVisible();
  const code = new URL(a.page.url()).hash.replace('#league-', '');
  await b.page.goto(`/#league-${code}`);
  await b.page.getByLabel('Your name in the league').fill('Ben');
  await b.page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(b.page.getByText('Ben (you)')).toBeVisible();
  await expect(b.page.getByText('Asha')).toBeVisible();
  await snap(b.page, 'x7-league', info.project.name);
  await b.page.getByRole('button', { name: 'Leave league' }).click();
  await b.page.getByRole('button', { name: 'Tap again to leave' }).click();
  await expect(b.page.getByRole('heading', { name: 'Friends league' })).toBeVisible();
  expect([...a.errors, ...b.errors]).toEqual([]);
  await a.ctx.close(); await b.ctx.close();
});

test('Public rooms: two strangers meet and the race starts by itself', async ({ browser }, info) => {
  test.skip(info.project.name !== 'mobile', 'one run is enough');
  const a = await player(browser, 0), b = await player(browser, 3);
  await a.page.goto('/#room');
  await a.page.getByRole('button', { name: 'Quick race', exact: true }).click();
  await expect(a.page.getByText('Head to head · Public room')).toBeVisible({ timeout: 15_000 });
  await b.page.goto('/#room');
  await expect(b.page.getByRole('list', { name: 'Public rooms' })).toBeVisible({ timeout: 15_000 });
  await snap(b.page, 'x8-public', info.project.name);
  await b.page.getByRole('list', { name: 'Public rooms' }).getByRole('button', { name: 'Join' }).first().click();
  await expect(b.page.getByText(/Race starts in \d+ s/).first()).toBeVisible({ timeout: 15_000 });
  await expect(b.page.getByText(a.last, { exact: true }).first()).toBeVisible();
  await snap(b.page, 'x9-lobby', info.project.name);
  for (const p of [a.page, b.page]) await expect(p.getByLabel('Your answer')).toBeVisible({ timeout: 50_000 });
  expect([...a.errors, ...b.errors]).toEqual([]);
  await a.ctx.close(); await b.ctx.close();
});
