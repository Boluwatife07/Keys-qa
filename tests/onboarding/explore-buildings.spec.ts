import { expect, Page, test } from '@playwright/test';
import { describePage } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { chooseHomeType, houseOnStreet, ONB, pickAddress, signUpToAddress } from '../helpers/onboarding';

/**
 * Explorer for developments and buildings (explore mode only). Prints every screen to the log.
 */

const stamp = () => new Date().toISOString().replace(/\D/g, '').slice(4, 12);
async function show(page: Page, label: string) {
  await page.waitForTimeout(1_200);
  console.log(`\n--- ${label} ---\n${await describePage(page)}\n`);
}
async function clickIf(page: Page, name: string | RegExp) {
  const el = page.getByRole('button', { name }).or(page.getByRole('link', { name })).filter({ visible: true }).first();
  if ((await el.count()) && (await el.isEnabled().catch(() => false))) {
    await el.click();
    console.log(`ACTION: clicked ${name}`);
    return true;
  }
  console.log(`ACTION: no visible enabled ${name}`);
  return false;
}
async function typeInto(page: Page, value: string) {
  const box = page.locator('input[type=text]:visible, input:not([type]):visible').first();
  await box.fill('');
  await box.fill(value);
  console.log(`ACTION: typed "${value}"`);
}

test('EXPLORE Create a development (name check, shape, building) @explore', async ({ page }) => {
  needsInbox();
  test.setTimeout(8 * 60_000);
  await signUpToAddress(page, 'exdev', 'Qa', 'Developer');
  const street = 'Kirkstall Lane Leeds';
  console.log(`PICKED: ${await pickAddress(page, street, houseOnStreet(street))}`);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await show(page, 'AFTER ADDRESS');
  await clickIf(page, 'Create my community') || (await clickIf(page, 'Not my community'));
  await show(page, 'WHAT KIND OF AREA');
  const radios = page.locator('input[type=radio]');
  console.log(`radios: ${await radios.count()}`);
  await radios.nth(1).check({ force: true });
  await show(page, 'DEVELOPMENT PICKED');
  await clickIf(page, 'Proceed');
  await show(page, 'NAME YOUR DEVELOPMENT (empty)');

  const nameBox = page.locator('input[name="name"]');
  for (const name of ['Riverside Quarter', 'riverside quarter', 'The Riverside Quarter Estate', 'Riverside Quartr']) {
    if (!page.url().endsWith('/onboarding/create/development')) {
      await page.goto('/onboarding/create/development');
    }
    await nameBox.fill(name);
    console.log(`ACTION: typed "${name}"`);
    await clickIf(page, 'Proceed');
    await show(page, `AFTER NAME "${name}"`);
    const alert = await page.locator('[role=alert], [id$="-error"], p, span').filter({ hasText: /exist|nearby|join it|similar/i }).allTextContents().catch(() => []);
    console.log(`NAME MESSAGE: ${JSON.stringify(alert.slice(0, 3))}`);
  }

  // Look at the "join it" screen without joining (it would change the seeded development).
  if (!page.url().endsWith('/onboarding/create/development')) await page.goto('/onboarding/create/development');
  await nameBox.fill('Riverside Quarter');
  await clickIf(page, 'Proceed');
  if (await clickIf(page, 'join it')) {
    await show(page, 'JOIN EXISTING DEVELOPMENT SCREEN (not joined)');
    await page.goto('/onboarding/create/development');
  }

  // Create with a unique name.
  const unique = `QA Gardens ${stamp()}`;
  await nameBox.fill('');
  await show(page, 'EMPTY NAME');
  console.log(`Proceed enabled with empty name: ${await page.getByRole('button', { name: 'Proceed' }).isEnabled()}`);
  await nameBox.fill(unique);
  await clickIf(page, 'Proceed');
  await show(page, 'AFTER UNIQUE NAME');
  if (await clickIf(page, 'Continue with creation')) {
    await show(page, 'ARE YOU SURE');
    await clickIf(page, 'Create new development');
  }
  await show(page, 'SHAPE YOUR DEVELOPMENT');
  const boxes = page.getByRole('checkbox');
  console.log(`checkboxes: ${await boxes.count()}`);
  for (let i = 0; i < Math.min(await boxes.count(), 3); i++) {
    const b = boxes.nth(i);
    console.log(`box ${i}: checked=${await b.isChecked().catch(() => '?')} enabled=${await b.isEnabled().catch(() => '?')}`);
  }
  if ((await boxes.count()) > 1) {
    await boxes.nth(1).check({ force: true }).catch(() => {});
    await show(page, 'TICKED ONE MORE STREET');
  }
  (await clickIf(page, 'Add streets')) || (await clickIf(page, 'Skip'));
  await show(page, 'AFTER SHAPE');

  // Building inside the new development (no buildings yet).
  await chooseHomeType(page, 'Building');
  await show(page, 'AFTER BUILDING (new development)');
  await clickIf(page, /Create building/);
  await show(page, 'CREATE BUILDING WITH EMPTY NAME');
  await typeInto(page, `QA Court ${stamp()}`);
  await clickIf(page, /Create building/);
  await show(page, 'AFTER CREATE BUILDING');
});

test('EXPLORE Buildings in an existing community @explore', async ({ page }) => {
  needsInbox();
  test.setTimeout(8 * 60_000);
  await signUpToAddress(page, 'exbld', 'Qa', 'Builder');
  await pickAddress(page, ONB.joinStreet);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: ONB.pickCommunityHeading })).toBeVisible({ timeout: 15_000 });
  await page.locator('input[name="communityId"]').first().check({ force: true });
  await page.getByRole('button', { name: /^Join/ }).click();
  await chooseHomeType(page, 'Building');
  await show(page, 'AFTER BUILDING (Elmhurst Road Neighbours)');
  await clickIf(page, /isn.t listed|not listed/i);
  await show(page, 'AFTER NOT LISTED');
  const name = `QA House ${stamp()}`;
  await typeInto(page, name);
  await clickIf(page, /Create building/);
  await show(page, 'AFTER CREATE BUILDING');
  console.log(`BUILDING NAME: ${name}`);
});
