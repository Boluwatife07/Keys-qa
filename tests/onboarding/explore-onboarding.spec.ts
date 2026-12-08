import { expect, Page, test } from '@playwright/test';
import { AUTH, openSignIn, submitEmail } from '../helpers/auth';
import { describePage } from '../helpers/diagnostics';
import { freshAddress, needsInbox, waitForCode } from '../helpers/inbox';

/**
 * Explorer (run on demand with the "explore" mode, never nightly).
 * Signs up a fresh account, tries addresses for the seeded test communities, joins one,
 * then walks every onboarding screen to the end, printing each screen to the run log.
 * Used to learn the real screens before writing the proper onboarding tests.
 */

const ADDRESS_TRIES = ['Elmhurst Road Reading', 'Larkspur Close Harrogate', 'Fernhill Bristol', 'Kingsmead Manchester', 'Riverside Leeds', 'zzzz qqqq 999'];
const JOIN_WITH = 'Elmhurst Road Reading';

async function show(page: Page, label: string) {
  console.log(`\n--- ${label} ---\n${await describePage(page)}\n`);
}

async function suggestionTexts(page: Page) {
  return page
    .locator('[role=option], [role=listbox] li, ul li button, [data-suggestion]')
    .evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent).map((e) => (e.textContent || '').trim().slice(0, 100)))
    .catch(() => [] as string[]);
}

test('EXPLORE Full onboarding walk-through @explore', async ({ page }) => {
  needsInbox();
  test.setTimeout(8 * 60_000);

  // Log every address lookup call and its answer (no personal data in these).
  page.on('response', async (res) => {
    if (!res.url().includes('address-lookup')) return;
    const body = await res.text().catch(() => '');
    console.log(`ADDRESS LOOKUP ${res.request().method()} ${new URL(res.url()).pathname} -> ${res.status()} ${body.slice(0, 400)}`);
    console.log(`  request body: ${(res.request().postData() || '').slice(0, 200)}`);
  });

  // Sign up and account setup (screens already known).
  const email = freshAddress('explore');
  await openSignIn(page);
  const since = new Date();
  await submitEmail(page, email);
  await expect(page).toHaveURL(new RegExp(`${AUTH.verifyPath}$`));
  await page.locator('input[name="code"]').fill(await waitForCode(email, since));
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: AUTH.accountSetupHeading })).toBeVisible();
  await page.locator('input[name="firstName"]').fill('Qa');
  await page.locator('input[name="lastName"]').fill('Explorer');
  await page.locator('input[name="password"]').fill('Keys!Explore2026');
  await page.locator('input[name="confirmPassword"]').fill('Keys!Explore2026');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: AUTH.homeAddressHeading })).toBeVisible({ timeout: 20_000 });
  await show(page, 'ADDRESS SCREEN');

  // Address search: try each query and print the suggestions.
  const addressBox = page.locator('input:visible').first();
  for (const q of ADDRESS_TRIES) {
    await addressBox.fill('');
    await addressBox.pressSequentially(q, { delay: 40 });
    await page.waitForTimeout(2_500);
    console.log(`\n--- SUGGESTIONS for "${q}" ---\n${JSON.stringify(await suggestionTexts(page), null, 1)}`);
    await show(page, `AFTER TYPING "${q}"`);
  }

  // Pick the first suggestion for the community we join.
  const anySuggestion = page.locator('[role=option], [role=listbox] li, ul li button').filter({ visible: true });
  if ((await anySuggestion.count()) === 0) {
    await addressBox.fill('');
    await addressBox.pressSequentially(JOIN_WITH, { delay: 40 });
    await page.waitForTimeout(3_000);
  }
  test.skip((await anySuggestion.count()) === 0, 'Address search returned nothing: see ADDRESS LOOKUP lines above');
  await addressBox.fill('');
  await addressBox.pressSequentially(JOIN_WITH, { delay: 40 });
  await page.waitForTimeout(2_500);
  const firstSuggestion = page.locator('[role=option], [role=listbox] li, ul li button').filter({ visible: true }).first();
  await firstSuggestion.click();
  await show(page, 'ADDRESS PICKED');

  // Walk the rest: take the "happy path" action on each screen and print it.
  const priority = ['Join community', 'Create my community', 'Create community', 'Proceed', 'Enter community', 'Skip for now', 'Continue', 'Post now', 'Post', 'Next', 'Done', 'Skip'];
  let lastScreen = '';
  let sameCount = 0;
  for (let stepNo = 1; stepNo <= 25; stepNo++) {
    await page.waitForTimeout(1_500);
    const screen = await describePage(page);
    console.log(`\n--- STEP ${stepNo} ---\n${screen}\n`);
    sameCount = screen === lastScreen ? sameCount + 1 : 0;
    lastScreen = screen;
    if (sameCount >= 2) {
      console.log('Screen did not change after two tries: stopping.');
      break;
    }

    // Home type: pick House.
    const house = page.getByRole('radio', { name: /house/i }).or(page.getByLabel(/^house/i)).first();
    if (await house.isVisible().catch(() => false) && !(await house.isChecked().catch(() => true))) {
      await house.check({ force: true });
      console.log('ACTION: picked House');
    }
    // Area type (only if creating): pick Residential street if it can be picked.
    const street = page.getByRole('radio', { name: /residential street/i }).first();
    if (await street.isVisible().catch(() => false) && (await street.isEnabled().catch(() => false)) && !(await street.isChecked().catch(() => true))) {
      await street.check({ force: true });
      console.log('ACTION: picked Residential street');
    }
    // Any other choice list with nothing picked yet (community card, building): pick the first option.
    const radios = page.locator('input[type=radio]');
    const radioCount = await radios.count();
    if (radioCount > 0 && (await page.locator('input[type=radio]:checked').count()) === 0) {
      for (let r = 0; r < radioCount; r++) {
        const opt = radios.nth(r);
        if (await opt.isEnabled().catch(() => false)) {
          await opt.check({ force: true });
          console.log(`ACTION: picked option ${r + 1} of ${radioCount}`);
          break;
        }
      }
    }
    // Safety guidelines tick box.
    const box = page.getByRole('checkbox').first();
    if (await box.isVisible().catch(() => false) && !(await box.isChecked().catch(() => true))) {
      await box.check({ force: true });
      console.log('ACTION: ticked checkbox');
    }

    await page.waitForTimeout(800); // let the screen react to any option picked above
    let acted = false;
    for (const name of priority) {
      const btn = page.getByRole('button', { name, exact: true }).or(page.getByRole('link', { name, exact: true })).first();
      if ((await btn.isVisible().catch(() => false)) && (await btn.isEnabled().catch(() => false))) {
        await btn.click();
        console.log(`ACTION: clicked "${name}"`);
        acted = true;
        break;
      }
    }
    if (!acted) {
      // Fallback: a button starting with Join / Create / Continue / Enter (e.g. "Join Riverside Court").
      const fallback = page.getByRole('button', { name: /^(Join|Create|Continue|Enter|Proceed|Done|Next|Skip)/ }).filter({ visible: true }).first();
      if ((await fallback.count()) && (await fallback.isEnabled().catch(() => false))) {
        console.log(`ACTION: clicked fallback "${(await fallback.textContent())?.trim()}"`);
        await fallback.click();
        acted = true;
      }
    }
    if (!acted) {
      console.log(`No known action on this screen: stopping.\n${await describePage(page)}`);
      break;
    }
  }
  await show(page, 'END');
});
