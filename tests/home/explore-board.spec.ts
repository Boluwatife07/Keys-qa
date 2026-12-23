import { test } from '@playwright/test';
import { describePage } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { parkedMember, skipTour } from '../helpers/pool';

/**
 * Explore mode only: lists the Elmhurst Road Neighbours committee board (looked at only) and checks
 * which members have a dev login following the seeded pattern firstname.lastname@example.org.
 * Nothing is typed but the email on the sign-in screen (no password).
 */
test('EXPLORE Committee board members and their dev logins @explore', async ({ page, browser }) => {
  needsInbox();
  test.setTimeout(6 * 60_000);
  await parkedMember(page, 'member');
  await page.goto('/community/board');
  await skipTour(page);
  await page.waitForTimeout(2_000);
  console.log(`--- board ---\n${await describePage(page)}`);
  const names = new Set<string>();
  for (const a of await page.locator('a[href^="/profile/"]').all()) {
    const t = ((await a.textContent()) || '').trim();
    if (/^[A-Z][a-z]+ [A-Z][a-z'-]+/.test(t)) names.add(t.split('\n')[0].trim());
  }
  for (const n of ['Chidi Dawson', 'Jacqueline Davis', 'Claire Owusu', 'Mei Webb', 'Wayne Nguyen', 'Morag Mills', 'Edward Martin', 'Elliot Dixon', 'Henry Ferreira']) names.add(n);
  console.log(`BOARD NAMES ${JSON.stringify([...names])}`);
  const check = await (await browser.newContext()).newPage();
  for (const name of names) {
    const [first, last] = name.toLowerCase().split(/\s+/);
    const email = `${first}.${last}@example.org`;
    const r = await check.request.post('/api/auth/email-exists', { data: { email } });
    console.log(`LOGIN ${name} ${email} -> ${r.status()} ${(await r.text()).slice(0, 60)}`);
  }
});
