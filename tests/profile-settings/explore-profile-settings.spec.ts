import { Page, test } from '@playwright/test';
import fs from 'fs';
import { describePage } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { parkedMember } from '../helpers/pool';

/**
 * Explore mode only: walks Profile & Settings on dev web with the parked resident "member"
 * and logs each screen and pop-up (screenshots to screens/). Pop-ups are opened and cancelled;
 * nothing is saved, muted, blocked, reported or changed.
 */

async function show(page: Page, label: string) {
  await page.waitForTimeout(1_500);
  console.log(`\n--- ${label} ---\n${await describePage(page)}\n`);
  fs.mkdirSync('screens', { recursive: true });
  await page.screenshot({ path: `screens/prs-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`, fullPage: true });
}

/** Clicks a control by name if it is there; logs and returns false if not. */
async function tap(page: Page, name: RegExp | string) {
  const t = page.getByRole('button', { name }).or(page.getByRole('link', { name })).or(page.getByRole('menuitem', { name })).first();
  if (!(await t.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false))) {
    console.log(`NOT FOUND: ${name}`);
    return false;
  }
  return t.click({ timeout: 5_000 }).then(() => true).catch((e) => { console.log(`CLICK FAILED: ${name} ${String(e).slice(0, 120)}`); return false; });
}

async function closePopup(page: Page) {
  if (!(await tap(page, /^Cancel$/))) await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
}

test('EXPLORE Profile and Settings screens (nothing changed) @explore', async ({ page }) => {
  needsInbox();
  test.setTimeout(14 * 60_000);
  page.on('response', async (r) => {
    const u = r.url();
    if (/app\.keyscommunity\.co\.uk\/api\//.test(u)) {
      const body = r.request().method() === 'GET' ? '' : (await r.text().catch(() => '')).slice(0, 160);
      console.log(`API ${r.request().method()} ${r.status()} ${u.replace(/^https:\/\/[^/]+/, '').slice(0, 120)} ${body}`);
    }
  });
  await parkedMember(page);

  // Own profile tabs
  await page.goto('/profile');
  await show(page, 'my profile');
  for (const tab of ['Liked', 'Comments', 'Replies', 'Scheduled posts']) {
    if (await tap(page, tab)) await show(page, `my profile tab ${tab}`);
  }
  await page.goto('/profile');
  if (await tap(page, 'Share profile')) { await show(page, 'share my profile'); await closePopup(page); }
  await page.goto('/profile');
  if (await tap(page, 'Account options')) { await show(page, 'account options menu'); await page.keyboard.press('Escape'); }

  // Edit profile
  await page.goto('/profile');
  if (await tap(page, 'Edit profile')) {
    await show(page, 'edit profile');
    for (const f of await page.locator('input:visible, textarea:visible').all()) {
      console.log(`FIELD name=${await f.getAttribute('name')} type=${await f.getAttribute('type')} disabled=${await f.isDisabled()} readonly=${await f.getAttribute('readonly')} value="${(await f.inputValue().catch(() => '')).slice(0, 60)}"`);
    }
    console.log(`FILE INPUT accept=${await page.locator('input[type=file]').first().getAttribute('accept').catch(() => null)}`);
    if (await tap(page, /Email address|Change email|^Email/i)) { await show(page, 'change email step 1'); await page.goBack(); }
  }

  // A neighbour's profile (seeded resident; looked at only)
  await page.goto('/community');
  const neighbour = page.locator('a[href^="/profile/"]').first();
  const href = await neighbour.getAttribute('href');
  console.log(`NEIGHBOUR LINK ${href}`);
  if (href) {
    await page.goto(href);
    await show(page, 'neighbour profile');
    for (const item of ['Mute', 'Block', 'Report']) {
      await page.goto(href);
      if (await tap(page, new RegExp(`^${item} `))) { await show(page, `neighbour ${item} popup`); await closePopup(page); }
    }
    await page.goto(href);
    if (await tap(page, /Share profile/i)) { await show(page, 'share neighbour profile'); await closePopup(page); }
    await page.goto(href);
    if (await tap(page, /View .* photo/i)) { await show(page, 'neighbour photo full size'); await page.keyboard.press('Escape'); }
  }

  // Settings and each section
  const sections = ['Your account', 'Address book', 'Notification', 'Privacy and Safety', 'Display', 'Security', 'Language & Region'];
  for (const s of sections) {
    await page.goto('/settings');
    if (!(await tap(page, new RegExp(`^${s.replace('&', '.')}`)))) continue;
    await show(page, `settings ${s}`);
    // one level deeper: list the next controls and open each that looks like a sub-screen (no toggles)
    const subs = await page.getByRole('button').or(page.getByRole('link')).allTextContents();
    console.log(`SUBCONTROLS ${s}: ${JSON.stringify(subs.map((x) => x.trim()).filter(Boolean).slice(0, 40))}`);
    for (const sub of ['Change password', 'Deactivate account', 'Delete account', 'Email', 'Blocked accounts', 'Muted accounts', 'Change home address', 'Forgot password']) {
      await page.goto('/settings');
      await tap(page, new RegExp(`^${s.replace('&', '.')}`));
      if (await page.getByRole('button', { name: new RegExp(sub, 'i') }).or(page.getByRole('link', { name: new RegExp(sub, 'i') })).first().isVisible({ timeout: 1_500 }).catch(() => false)) {
        await tap(page, new RegExp(sub, 'i'));
        await show(page, `settings ${s} ${sub}`);
        await closePopup(page);
      }
    }
  }

  // Log out pop-up (cancelled)
  await page.goto('/profile');
  await tap(page, 'Account options');
  if (await tap(page, /Log ?out/i)) { await show(page, 'log out confirm'); await closePopup(page); }
});
