/**
 * Unlimited (access code → endless questions) and a head-to-head room with two browsers.
 * The server must run with GRIDLION_EXTRA_CODES=E2E-PASS-77 (playwright.config.ts sets it).
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { loadDatabaseNode } from '../src/lib/data/load-node';
import { buildContext } from '../src/lib/game/evaluate';
import { resolvePrompt, type PromptSpec } from '../src/lib/game/prompts/templates';
import normalCat from '../data/generated/unlimited-normal.json';
import nicheCat from '../data/generated/unlimited-niche.json';
import deny from '../data/manual/denylist.json';

const db = loadDatabaseNode();
const shots = process.env.SHOTS;
const snap = async (page: Page, name: string, project: string) => { if (shots) await page.screenshot({ path: `${shots}/${project}-${name}.png` }); };
type Item = { s: PromptSpec; d: string; g: string };

/** A correct, common answer for the question on screen (worked out here, like the server does). */
function answerFor(text: string, cat: Item[], skip = 0): { answer: string; gem: string } {
  for (const item of cat) {
    const rp = resolvePrompt(item.s, db);
    if (rp.text !== text) continue;
    const ctx = buildContext(db, rp, item.g, deny.pairs);
    const id = ctx.score.order.filter((x) => x !== item.g)[skip] ?? item.g;
    return { answer: db.get(rp.kind, id)!.name, gem: db.get(rp.kind, item.g)!.name };
  }
  throw new Error(`Question not in the catalogue: ${text}`);
}

async function chooseGarage(page: Page, driver = 2) {
  await expect(page.getByRole('heading', { name: 'Pick your team' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('list', { name: 'Teams' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Next: your driver' }).click();
  await page.getByRole('list', { name: 'Drivers' }).getByRole('button').nth(driver).click();
  await page.getByRole('button', { name: 'Into the car' }).click();
}

async function fresh(browser: Browser) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.addInitScript(() => { try { localStorage.setItem('gridlion:settings', JSON.stringify({ seenHowTo: true, motion: 'reduced' })); } catch { /* ignore */ } });
  return { ctx, page };
}

test('Unlimited: an access code unlocks endless Normal or Niche questions', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Next' }).or(page.getByRole('button', { name: 'Let’s race' })).first().waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Unlimited/ }).click();
  await expect(page.getByRole('heading', { name: 'Unlimited' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Get Unlimited' })).toBeDisabled();
  await snap(page, 'u1-paywall', info.project.name);

  await page.getByLabel('Have an access code?').fill('NOPE-1234');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByText("That code doesn't work.")).toBeVisible();
  await page.getByLabel('Have an access code?').fill('e2e pass 77');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByText('Unlocked!')).toBeVisible();
  await expect(page.getByRole('button', { name: /Niche/ })).toBeVisible({ timeout: 10_000 });
  await snap(page, 'u2-modes', info.project.name);

  await page.getByRole('button', { name: /Niche/ }).click();
  await chooseGarage(page);
  const h1 = page.getByRole('heading', { level: 1 });
  await expect(h1).not.toHaveText('', { timeout: 20_000 });
  await expect(page.getByLabel('Your answer')).toBeVisible({ timeout: 20_000 });
  const first = (await h1.textContent())!.trim();
  const { answer } = answerFor(first, nicheCat as Item[]);
  await page.getByLabel('Your answer').fill(answer);
  await page.keyboard.press('Enter');
  await expect(page.locator('#stage-name')).toBeVisible({ timeout: 15_000 });
  await snap(page, 'u3-result', info.project.name);
  await page.getByRole('button', { name: 'Next question' }).click();
  await expect(page.getByLabel('Your answer')).toBeVisible({ timeout: 15_000 });
  const second = (await page.getByRole('heading', { level: 1 }).textContent())!.trim();
  expect(second).not.toBe(first);

  // Reloading keeps the pass and carries on the same run (no repeats).
  await page.reload();
  await expect(page.getByText(/Pass active until/)).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: /Niche/ }).click();
  await expect(page.getByLabel('Your answer')).toBeVisible({ timeout: 20_000 });
  expect((await page.getByRole('heading', { level: 1 }).textContent())!.trim()).not.toBe(first);
  await page.getByRole('button', { name: 'Box box' }).click();
  await expect(page.getByRole('heading', { name: 'Box, box!' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Head to head: host and a friend race the same questions', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop' && !process.env.ROOMS_ALL, 'one run is enough for the two-browser race');
  const host = await fresh(browser);
  const guest = await fresh(browser);
  const errors: string[] = [];
  for (const p of [host.page, guest.page]) p.on('pageerror', (e) => errors.push(e.message));

  // Host opens a room and sets it up.
  await host.page.goto('/#room');
  await chooseGarage(host.page, 0);
  await host.page.getByLabel('Your name in the room').fill('Host');
  await host.page.getByRole('button', { name: 'Create a room' }).click();
  await expect(host.page.getByRole('heading', { name: /Drivers/ })).toBeVisible({ timeout: 15_000 });
  const codeEl = host.page.locator('[data-room-code]');
  const code = (await codeEl.textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{5}$/);
  await expect(host.page.getByRole('button', { name: 'Start qualifying' })).toBeDisabled();
  await host.page.getByRole('radiogroup', { name: 'Time per question' }).getByRole('radio', { name: '10s' }).click();
  await host.page.getByRole('radiogroup', { name: 'Questions' }).getByRole('radio', { name: '3', exact: true }).click();
  await expect(host.page.getByRole('radio', { name: 'Private' })).toHaveAttribute('aria-checked', 'true');

  // A friend joins with the invite link.
  await guest.page.goto(`/#room-${code}`);
  await chooseGarage(guest.page, 3);
  await guest.page.getByLabel('Your name in the room').fill('Guest');
  await guest.page.getByRole('button', { name: 'Join' }).click();
  await expect(guest.page.getByText('Waiting for Host to start…')).toBeVisible({ timeout: 15_000 });
  await expect(guest.page.getByRole('radiogroup', { name: 'Time per question' }).getByRole('radio', { name: '10s' })).toHaveAttribute('aria-checked', 'true', { timeout: 10_000 });
  await expect(host.page.getByText('Guest', { exact: true })).toBeVisible({ timeout: 10_000 });
  await snap(host.page, 'r1-lobby', info.project.name);

  await host.page.getByRole('button', { name: 'Start qualifying' }).click();
  for (const p of [host.page, guest.page]) await expect(p.getByLabel('Your answer')).toBeVisible({ timeout: 20_000 });
  const text = (await host.page.getByRole('heading', { level: 1 }).textContent())!.trim();
  expect((await guest.page.getByRole('heading', { level: 1 }).textContent())!.trim()).toBe(text);
  const a = answerFor(text, normalCat as Item[], 0);
  const b = answerFor(text, normalCat as Item[], 1);

  await guest.page.getByLabel('Your answer').fill('Not A Real Driver');
  await guest.page.keyboard.press('Enter');
  await expect(guest.page.getByText("That's incorrect")).toBeVisible();
  await host.page.getByLabel('Your answer').fill(a.answer);
  await host.page.keyboard.press('Enter');
  await expect(host.page.getByText('Locked in', { exact: true })).toBeVisible();
  await expect(guest.page.getByText('Locked in', { exact: true }).first()).toBeVisible({ timeout: 5000 });
  await snap(guest.page, 'r2-question', info.project.name);
  await guest.page.getByLabel('Your answer').fill(b.answer);
  await guest.page.keyboard.press('Enter');

  // Everyone's in: the reveal comes early and shows both answers and the Grand Slam.
  for (const p of [host.page, guest.page]) {
    await expect(p.getByRole('list', { name: 'Answers' })).toBeVisible({ timeout: 8000 });
    await expect(p.getByText(`“${a.answer}”`)).toBeVisible();
    await expect(p.getByText(`“${b.answer}”`)).toBeVisible();
    await expect(p.getByText(`Grand Slam answer: ${a.gem}`)).toBeVisible();
  }
  await snap(host.page, 'r3-reveal', info.project.name);

  // Nobody answers questions 2 and 3: the clock runs out, then the classification.
  for (const p of [host.page, guest.page]) await expect(p.getByText('Qualifying classification')).toBeVisible({ timeout: 75_000 });
  await expect(host.page.getByRole('heading', { level: 1 })).toHaveText(/pole/);
  await snap(host.page, 'r4-final', info.project.name);
  await host.page.getByRole('button', { name: 'Back to the lobby' }).click();
  for (const p of [host.page, guest.page]) await expect(p.getByRole('heading', { name: /Drivers/ })).toBeVisible({ timeout: 10_000 });
  expect(errors).toEqual([]);
  await host.ctx.close(); await guest.ctx.close();
});
