import { Page, test } from '@playwright/test';
import fs from 'fs';
import { describePage } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { parkedMember } from '../helpers/pool';
import { AV, fillCard, openCardSheet, stripeInputs, TEST_CARDS } from '../helpers/verification';

/**
 * Explore mode only: tries Stripe TEST cards on dev (test mode) with a separate parked resident
 * ("member-cards") to learn which cards KEYS treats as a pass, a mismatch or an error.
 * The last card should verify the account; then the change-address screen is looked at (not confirmed).
 */

async function show(page: Page, label: string) {
  await page.waitForTimeout(2_000);
  console.log(`\n--- ${label} ---\n${await describePage(page)}\n`);
  fs.mkdirSync('screens', { recursive: true });
  await page.screenshot({ path: `screens/avc-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, fullPage: true });
}

test('EXPLORE Address verification with Stripe test cards @explore', async ({ page }) => {
  needsInbox();
  test.setTimeout(12 * 60_000);
  page.on('response', async (r) => {
    const u = r.url();
    if (/app\.keyscommunity\.co\.uk\/api\//.test(u) && r.request().method() !== 'GET') {
      const body = await r.text().catch(() => '');
      console.log(`API ${r.request().method()} ${r.status()} ${u.replace(/^https:\/\/[^/]+/, '')} ${body.replace(/seti_[A-Za-z0-9_]+/g, 'seti_…').slice(0, 300)}`);
    }
    if (/verification-status/.test(u)) console.log(`STATUS ${(await r.text().catch(() => '')).slice(0, 200)}`);
  });

  await parkedMember(page, 'member-cards');
  await openCardSheet(page);
  console.log(`STRIPE INPUTS: ${JSON.stringify(await stripeInputs(page))}`);
  await show(page, 'card sheet');

  // Incomplete card first
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await show(page, 'verify with empty card');

  const tryCard = async (label: string, number: string, opts = {}) => {
    if (!(await page.getByRole('heading', { name: AV.sheetTitle }).isVisible().catch(() => false))) await openCardSheet(page);
    await fillCard(page, number, opts);
    await page.getByRole('button', { name: 'Verify', exact: true }).click();
    await page.waitForTimeout(8_000);
    await show(page, label);
    const again = page.getByRole('button', { name: 'Try again' }).or(page.getByRole('link', { name: 'Try again' })).first();
    if (await again.isVisible().catch(() => false)) {
      await again.click();
      await show(page, `${label} then try again`);
    }
  };

  await tryCard('expired card', TEST_CARDS.plain, { expiry: '0120' });
  await tryCard('line 1 fails', TEST_CARDS.line1Fails);
  await tryCard('postcode fails', TEST_CARDS.postcodeFails);
  await tryCard('both fail', TEST_CARDS.bothFail);
  await tryCard('declined', TEST_CARDS.declined);
  await tryCard('cvc fails', TEST_CARDS.cvcFails);
  await tryCard('plain visa', TEST_CARDS.plain);

  // Success pop-up: Proceed
  const proceed = page.getByRole('button', { name: 'Proceed' }).or(page.getByRole('link', { name: 'Proceed' })).first();
  if (await proceed.isVisible().catch(() => false)) {
    await proceed.click();
    await show(page, 'after proceed');
  }
  await page.goto('/profile');
  await show(page, 'profile after');

  // Change home address (look only)
  await page.goto('/settings');
  await page.getByRole('button', { name: /Address book/ }).click();
  await page.getByRole('button', { name: 'Change home address' }).click();
  await show(page, 'change home address');
});
