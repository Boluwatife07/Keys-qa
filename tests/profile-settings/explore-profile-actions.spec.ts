import { Page, test } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { describePage } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { parkedMember } from '../helpers/pool';
import { profileLinkOf } from '../helpers/profiles';

/**
 * Explore mode only: undo-able actions between the two parked residents. "member" mutes and blocks
 * "member-cards" and undoes each, opens the bio, email, password, photo, display and language screens
 * and backs out. Ends with nothing changed. Logs each screen (screenshots to screens/).
 */

async function show(page: Page, label: string, wait = 1_200) {
  await page.waitForTimeout(wait);
  console.log(`\n--- ${label} ---\n${await describePage(page)}\n`);
  const toast = await page.locator('[role=status], [role=alert], [data-sonner-toast], .toast').allTextContents().catch(() => []);
  if (toast.length) console.log(`TOAST ${JSON.stringify(toast)}`);
  fs.mkdirSync('screens', { recursive: true });
  await page.screenshot({ path: `screens/pra-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, fullPage: true });
}
const btn = (page: Page, name: RegExp | string) => page.getByRole('button', { name }).or(page.getByRole('link', { name })).first();
async function tap(page: Page, name: RegExp | string) {
  const t = btn(page, name);
  if (!(await t.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false))) { console.log(`NOT FOUND: ${name}`); return false; }
  return t.click({ timeout: 5_000 }).then(() => true).catch((e) => { console.log(`CLICK FAILED ${name}: ${String(e).slice(0, 100)}`); return false; });
}
async function settings(page: Page, section: string) {
  await page.goto('/settings');
  await tap(page, new RegExp(`^${section}`));
  await page.waitForTimeout(800);
}

test('EXPLORE Profile actions between the parked residents (all undone) @explore', async ({ page }) => {
  needsInbox();
  test.setTimeout(14 * 60_000);
  const bLink = await profileLinkOf(page, 'member-cards');
  console.log(`B LINK ${bLink}`);
  page.on('response', async (r) => {
    if (/app\.keyscommunity\.co\.uk\/api\//.test(r.url()) && r.request().method() !== 'GET') {
      console.log(`API ${r.request().method()} ${r.status()} ${r.url().replace(/^https:\/\/[^/]+/, '')} ${(await r.text().catch(() => '')).slice(0, 160)}`);
    }
  });
  await parkedMember(page, 'member');

  // Mute, undo, mute, unmute
  await page.goto(bLink);
  await show(page, 'b profile');
  await tap(page, /^Mute /); await show(page, 'mute popup');
  await tap(page, 'Yes, mute'); await show(page, 'after mute', 500);
  if (await tap(page, 'Undo')) await show(page, 'after undo mute');
  await tap(page, /^Mute /); await tap(page, 'Yes, mute'); await page.waitForTimeout(11_000);
  await show(page, 'muted after toast gone');
  await settings(page, 'Privacy and Safety'); await tap(page, /^Muted accounts/); await show(page, 'muted list');
  await page.goto(bLink);
  await tap(page, /^Unmute /); await show(page, 'unmute popup');
  await tap(page, /^Unmute$/); await show(page, 'after unmute', 500);

  // Block, undo, block, unblock
  await page.goto(bLink);
  await tap(page, /^Block /); await show(page, 'block popup');
  await tap(page, /^Block$/); await show(page, 'after block', 500);
  if (await tap(page, 'Undo')) await show(page, 'after undo block');
  await page.goto(bLink);
  await tap(page, /^Block /); await tap(page, /^Block$/); await page.waitForTimeout(11_000);
  await show(page, 'blocked profile');
  await settings(page, 'Privacy and Safety'); await tap(page, /^Blocked accounts/); await show(page, 'blocked list');
  if (await tap(page, /^Unblock/)) { await show(page, 'unblock popup from list'); await tap(page, /^Cancel$/); }
  await page.goto(bLink);
  if (await tap(page, /^Unblock/)) { await show(page, 'unblock popup'); await tap(page, /^Unblock$/); await show(page, 'after unblock', 500); }
  await settings(page, 'Privacy and Safety'); await tap(page, /^Blocked accounts/); await show(page, 'blocked list empty');
  await settings(page, 'Privacy and Safety'); await tap(page, /^Muted accounts/); await show(page, 'muted list empty');

  // Report: pick Others to see the text box, then close
  await page.goto(bLink);
  await tap(page, /^Report /);
  console.log(`SUBMIT enabled before a reason: ${await page.getByRole('button', { name: 'Submit' }).isEnabled()}`);
  await page.getByText('Others', { exact: true }).click();
  await show(page, 'report others');
  console.log(`SUBMIT enabled with Others and no text: ${await page.getByRole('button', { name: 'Submit' }).isEnabled()}`);
  await page.keyboard.press('Escape'); await show(page, 'report after escape');

  // Edit profile: bio editor, email steps, photo crop (all backed out)
  await page.goto('/profile');
  await tap(page, 'Edit profile');
  await tap(page, /^Bio/); await show(page, 'bio editor');
  await page.keyboard.press('Escape');
  await page.goto('/profile'); await tap(page, 'Edit profile');
  await tap(page, /^Email address/);
  await page.locator('input[name="password"]').fill('Wrong!Pass1');
  await tap(page, /^Continue$/); await show(page, 'email wrong password');
  await page.locator('input[name="password"]').fill('Keys!Onboard2026');
  await tap(page, /^Continue$/); await show(page, 'email new address step');
  await page.goto('/profile'); await tap(page, 'Edit profile');
  await page.locator('input[type=file]').first().setInputFiles(path.join(__dirname, '..', 'fixtures', 'photo.jpg'));
  await show(page, 'photo crop');
  await page.keyboard.press('Escape'); await show(page, 'photo after escape');

  // Change password screen (nothing submitted)
  await settings(page, 'Your account'); await tap(page, /^Change password/); await show(page, 'change password');
  // Deactivate screen (look only)
  await settings(page, 'Your account'); await tap(page, /^Deactivate account/); await show(page, 'deactivate');
  // Display and language panels: labels
  await settings(page, 'Display');
  for (const r of await page.locator('input[name="theme"]').all()) console.log(`THEME value=${await r.getAttribute('value')} checked=${await r.isChecked()} label=${await r.evaluate((e) => (e.closest('label')?.textContent || e.parentElement?.textContent || '').trim())}`);
  await settings(page, 'Language');
  for (const r of await page.locator('input[name="language"]').all()) console.log(`LANG value=${await r.getAttribute('value')} checked=${await r.isChecked()}`);
  console.log(`HTML class="${await page.evaluate(() => document.documentElement.className)}" data-theme="${await page.evaluate(() => document.documentElement.getAttribute('data-theme'))}"`);
});
