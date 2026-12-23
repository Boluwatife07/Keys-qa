import { Page, test } from '@playwright/test';
import fs from 'fs';
import { describePage } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { parkedMember } from '../helpers/pool';

/**
 * Explore mode only: walks the address verification screens on dev web with an unverified
 * parked resident and logs each screen (and saves a screenshot to screens/). Nothing is submitted.
 */

async function show(page: Page, label: string) {
  await page.waitForTimeout(1_500);
  console.log(`\n--- ${label} ---\n${await describePage(page)}\n`);
  fs.mkdirSync('screens', { recursive: true });
  await page.screenshot({ path: `screens/av-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, fullPage: true });
}

const click = async (page: Page, name: RegExp) => {
  const target = page.getByRole('button', { name }).or(page.getByRole('link', { name })).first();
  if (!(await target.isVisible({ timeout: 5_000 }).catch(() => false))) {
    console.log(`NOT FOUND: ${name}`);
    return false;
  }
  await target.click();
  return true;
};

test('EXPLORE Address verification screens (nothing submitted) @explore', async ({ page }) => {
  needsInbox();
  test.setTimeout(10 * 60_000);
  page.on('response', (r) => {
    if (/verif|stripe|setup.?intent|payment/i.test(r.url()) && !/\.(js|css|png|svg|woff2?)(\?|$)/.test(r.url())) {
      console.log(`API ${r.request().method()} ${r.status()} ${r.url().slice(0, 160)}`);
    }
  });

  const { email, where } = await parkedMember(page);
  console.log(`MEMBER ${email} landed on ${where}`);
  await show(page, 'home');

  await page.goto('/profile');
  await show(page, 'own profile');

  // Profile verify screen
  if (!(await click(page, /Get verified/i))) return;
  await show(page, 'profile verify screen');

  // Explainer and back
  if (await click(page, /How does address verification protect me/i)) {
    await show(page, 'explainer');
    await page.getByRole('button', { name: 'Close' }).first().click();
    await show(page, 'after closing explainer');
  }

  // Choose method
  if (!(await click(page, /Verify my address|^Continue$/i))) return;
  await show(page, 'choose method');
  const verify = page.getByRole('button', { name: /^Verify$/ }).first();
  console.log(`VERIFY enabled before picking a method: ${await verify.isEnabled().catch(() => 'n/a')}`);
  const bank = page.getByRole('radio', { name: /Bank card/i }).or(page.getByText(/Verify with Bank card/i)).first();
  if (await bank.isVisible().catch(() => false)) await bank.click({ force: true });
  console.log(`VERIFY enabled after picking Bank card: ${await verify.isEnabled().catch(() => 'n/a')}`);
  await show(page, 'bank card picked');
  if (await verify.isVisible().catch(() => false)) await verify.click();
  await show(page, 'card form');
  for (const f of page.frames()) console.log(`FRAME ${f.name()} ${f.url().slice(0, 120)}`);

  // Settings: change home address (look only)
  await page.goto('/settings');
  await show(page, 'settings');
  if (await click(page, /home address|Change address|Address/i)) await show(page, 'change address');

  // A seeded neighbour's profile from the community list (look only)
  await page.goto('/community');
  await show(page, 'community');
});
