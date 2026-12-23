import { BrowserContext, expect, Page, test } from '@playwright/test';
import { logScreenOnFailure } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { freshMember, parkedMember } from '../helpers/pool';
import { AV, cardFrame, fillCard, openCardSheet, TEST_CARDS } from '../helpers/verification';

/**
 * Address Verification tab, web (AV-xxx in the test cases workbook).
 * Screens learned from the explorer runs on 23 Dec 2026, checked against the web Figma
 * (Resident WEB Phase 1, "AVW blueprint v1.1").
 *
 * Every night: an unverified parked resident ("member", Elmhurst Road Neighbours) looks at the screens and
 * fails card checks with Stripe TEST cards. It is never verified, so no sign-up code emails are used.
 * Thursdays (@journey-b): a brand-new resident fails once, then passes (one code email).
 *
 * Stripe test cards on dev (explorer, 23 Dec): 4242… passes; 0028, 0036, 0010 and 0101 fail the check
 * ("We couldn't verify your address"); 0002 is declined by Stripe; an expired date is refused by Stripe.
 */

logScreenOnFailure();

const verifyButton = (page: Page) => page.getByRole('button', { name: 'Verify', exact: true });
const sheetTitle = (page: Page) => page.getByRole('heading', { name: AV.sheetTitle });
const mismatchTitle = (page: Page) => page.getByRole('heading', { name: AV.mismatchHeading });
const tryAgain = (page: Page) => page.getByRole('button', { name: 'Try again' });
/** The X of the pop-up that is open (the last Close button on the page). */
const closeX = (page: Page) => page.getByRole('button', { name: 'Close' }).last();

type Status = { is_verified: boolean; state: string; status: string | null; card_brand: string | null; card_last4: string | null; updated_at?: string | null };
async function status(page: Page): Promise<Status> {
  const r = await page.request.get('/api/users/verification-status');
  expect(r.ok(), 'verification status can be read').toBeTruthy();
  return r.json();
}

/** Fails a card check with a Stripe test card and waits for "We couldn't verify your address". */
async function failCheck(page: Page, card = TEST_CARDS.line1Fails) {
  if (!(await sheetTitle(page).isVisible().catch(() => false))) await openCardSheet(page);
  await fillCard(page, card);
  await verifyButton(page).click();
  await expect(mismatchTitle(page)).toBeVisible({ timeout: 30_000 });
}

/** The home address the account has on Keys, from Settings > Address book. */
async function homeAddress(page: Page): Promise<string> {
  await page.goto('/settings');
  await page.getByRole('button', { name: /^Address book/ }).click();
  const text = (await page.getByText(/\d+[A-Za-z]? .+, [A-Z]{1,2}\d/).first().textContent()) || '';
  return text.trim();
}

test.describe('Address verification, unverified resident (web)', () => {
  test.beforeEach(async ({ page }) => {
    needsInbox();
    await parkedMember(page);
  });

  test('AV-001 AV-002 Own profile shows the Unverified badge and Get verified; the badge itself does nothing', async ({ page }) => {
    await page.goto('/profile');
    const badge = page.getByText(AV.unverified, { exact: true }).first();
    await expect(badge, 'Unverified badge next to the name').toBeVisible();
    await expect(page.getByRole('link', { name: 'Get verified' }).or(page.getByRole('button', { name: 'Get verified' })).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit profile' })).toBeVisible();
    // AV-002: clicking the badge does nothing
    await badge.click();
    await page.waitForTimeout(1_000);
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByRole('heading', { name: AV.verifyHeading })).toHaveCount(0);
  });

  test('AV-007 Profile verify screen on web', async ({ page }) => {
    await page.goto('/profile');
    await page.getByRole('link', { name: 'Get verified' }).click();
    await expect(page).toHaveURL(new RegExp(`${AV.verifyPath}$`));
    await expect(page.getByRole('heading', { name: AV.verifyHeading })).toBeVisible();
    await expect(page.getByText(/We need to verify your home address using your bank card/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'How does address verification protect me?' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Verify my address' })).toBeVisible();
    await expect(page.getByText(/You.re almost done/i), 'no "You\'re almost done" outside onboarding').toHaveCount(0);
    await expect.soft(
      page.getByRole('link', { name: 'Skip for now' }).or(page.getByRole('button', { name: 'Skip for now' })).first(),
      '"Skip for now" on the web profile verify screen (W-PRF-01.1, Figma verify_your_home_address_verify_address_default_desktop)',
    ).toBeVisible({ timeout: 2_000 });
    // Verify my address opens the card pop-up
    await page.getByRole('button', { name: 'Verify my address' }).click();
    await expect(sheetTitle(page)).toBeVisible({ timeout: 15_000 });
  });

  test('AV-009 Leaving the verify screen returns to the profile, still unverified', async ({ page }) => {
    const back = async (how: 'skip' | 'arrow' | 'browser') => {
      await page.goto('/profile');
      await page.getByRole('link', { name: 'Get verified' }).click();
      await expect(page.getByRole('heading', { name: AV.verifyHeading })).toBeVisible();
      if (how === 'skip') {
        const skip = page.getByRole('link', { name: 'Skip for now' }).or(page.getByRole('button', { name: 'Skip for now' })).first();
        if (!(await skip.isVisible().catch(() => false))) return; // reported by AV-007
        await skip.click();
      } else if (how === 'arrow') {
        await page.getByRole('link', { name: 'Back to your profile' }).click();
      } else {
        await page.goBack();
      }
      await expect(page, `${how}: back on the profile`).toHaveURL(/\/profile$/);
      await expect(page.getByText(AV.unverified, { exact: true }).first(), `${how}: still unverified`).toBeVisible();
    };
    await back('skip');
    await back('arrow');
    await back('browser');
  });

  test('AV-010 Explainer opens from the verify screen and closes back to it', async ({ page }) => {
    await page.goto(AV.verifyPath);
    await page.getByRole('button', { name: 'How does address verification protect me?' }).click();
    await expect(page.getByRole('heading', { name: AV.explainerHeading })).toBeVisible();
    for (const section of ['Genuine connections', 'Security and safety', 'Community trust']) {
      await expect(page.getByRole('heading', { name: section, exact: true }), `section "${section}"`).toBeVisible();
    }
    await expect(page.getByText(/payment information is only used for address verification/i)).toBeVisible();
    await expect(page.locator('img[src*="verify-why"]').first(), 'header image').toBeVisible();
    await page.getByRole('button', { name: 'Close' }).first().click();
    await expect(page.getByRole('heading', { name: AV.explainerHeading })).toBeHidden();
    await expect(page.getByRole('heading', { name: AV.verifyHeading })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${AV.verifyPath}$`));
  });

  test('AV-012 AV-015 AV-016 Card pop-up: bank card only, Stripe card fields, billing address is the Keys home address and locked @cross-browser', async ({ page, browserName }) => {
    const home = await homeAddress(page);
    console.log(`HOME ADDRESS: ${home}`);
    await openCardSheet(page);

    // AV-012: only bank card, no Apple Pay or Google Pay (also checked in Safari's engine and Firefox)
    await expect(page.getByText(/Verify with bank card/i)).toBeVisible();
    await expect(page.getByText(/Apple Pay|Google Pay/i), 'no Apple Pay or Google Pay').toHaveCount(0);
    for (const f of page.frames().filter((fr) => /js\.stripe\.com/.test(fr.url()))) {
      const text = (await f.locator('body').textContent().catch(() => '')) || '';
      expect(text, 'no Apple Pay or Google Pay inside the Stripe form').not.toMatch(/Apple Pay|Google Pay/i);
    }

    // AV-015: Card number, Expiry date and CVV are Stripe's secure fields (inside Stripe's frame)
    let f;
    try {
      f = await cardFrame(page);
    } catch (e) {
      // 23 Dec: in Playwright's Safari engine on Linux, Stripe's card fields never load (Chrome and Firefox are fine).
      // That engine is not real Safari, so this needs a check on a Mac or iPhone before it is a finding.
      test.skip(browserName === 'webkit', 'Stripe card fields did not load in the Safari engine here: check in real Safari (Mac or iPhone)');
      throw e;
    }
    for (const name of ['number', 'expiry', 'cvc']) {
      await expect(f.locator(`input[name="${name}"]`), `Stripe ${name} field`).toBeVisible();
    }
    expect(f.url(), 'card fields are served by Stripe').toMatch(/^https:\/\/js\.stripe\.com\//);
    await expect(page.locator('input[autocomplete="cc-number"]'), 'no card number field outside Stripe').toHaveCount(0);

    // AV-016: Billing address shows the Keys home address and can't be edited
    await expect(page.getByRole('heading', { name: 'Billing address' })).toBeVisible();
    if (home) await expect(page.getByText(home, { exact: true }).first(), 'billing address is the home address').toBeVisible();
    await expect(page.locator('input[name*="address" i]:visible, textarea[name*="address" i]:visible'), 'billing address is not editable').toHaveCount(0);
  });

  test('AV-014 X closes the card pop-up; still unverified', async ({ page }) => {
    await openCardSheet(page);
    await closeX(page).click();
    await expect(sheetTitle(page)).toBeHidden();
    await expect(page.getByRole('heading', { name: AV.verifyHeading })).toBeVisible();
    expect((await status(page)).is_verified).toBe(false);
  });

  test('AV-021 AV-022 Incomplete, expired, wrong-digit and declined cards never verify', async ({ page }) => {
    await openCardSheet(page);
    // Empty card
    await verifyButton(page).click();
    await expect(page.getByText(/card number is incomplete/i)).toBeVisible({ timeout: 10_000 });
    // Expired, then wrong digit, then declined
    const cases: [string, string, { expiry?: string }][] = [
      ['expired', TEST_CARDS.plain, { expiry: '0120' }],
      ['wrong digit', '4242424242424241', {}],
      ['declined', TEST_CARDS.declined, {}],
    ];
    for (const [label, card, opts] of cases) {
      await openCardSheet(page);
      await fillCard(page, card, opts);
      if (await verifyButton(page).isEnabled()) await verifyButton(page).click();
      await page.waitForTimeout(6_000);
      const shown = (await page.getByRole('dialog').last().textContent().catch(() => '')) || '';
      console.log(`AV-021/022 ${label}: ${shown.replace(/\s+/g, ' ').slice(0, 200)}`);
      await expect(page.getByRole('heading', { name: AV.successHeading }), `${label}: no success`).toHaveCount(0);
      expect((await status(page)).is_verified, `${label}: still unverified`).toBe(false);
    }
    await expect(page.getByText(/card has been declined/i), 'declined card message').toBeVisible();
  });

  test('AV-026 AV-027 AV-028 AV-029 AV-019 Failed check: mismatch pop-up, Try again, X; card number never sent to Keys', async ({ page }) => {
    const home = await homeAddress(page);
    const sentToKeys: string[] = [];
    page.on('request', (r) => {
      if (/app\.keyscommunity\.co\.uk/.test(r.url())) sentToKeys.push(`${r.url()} ${r.postData() || ''}`);
    });
    await failCheck(page, TEST_CARDS.line1Fails);

    // AV-026: mismatch content
    await expect(page.getByText(/address associated with your payment method doesn.t match the address on your Keys account/i)).toBeVisible();
    await expect(page.getByText('Method used')).toBeVisible();
    await expect(page.getByText('Address on Keys')).toBeVisible();
    if (home) await expect(page.getByText(home, { exact: true }).last(), 'Address on Keys is the home address').toBeVisible();
    await expect.soft(page.getByText(/Visa\s*•+\s*0028/i), 'Method used shows the card brand and last 4 digits, e.g. "Visa •••• 0028" (MIS-01.1)').toBeVisible({ timeout: 2_000 });
    const s = await status(page);
    expect(s.is_verified).toBe(false);
    console.log(`AV-026 status after a failed check: ${JSON.stringify(s)}`);

    // AV-027: contest is off at launch, so only Try again shows
    await expect.soft(page.getByRole('button', { name: 'Contest this decision' }), 'no "Contest this decision" while the contest switch is off (MIS-01.3, REV-01.7)').toHaveCount(0);

    // AV-019: the card number never goes to Keys (only to Stripe)
    const leaked = sentToKeys.filter((x) => x.includes(TEST_CARDS.line1Fails) || x.includes('4000 0000 0000 0028'));
    expect(leaked, 'no request to Keys contains the card number').toEqual([]);

    // AV-028: Try again opens the card pop-up
    await tryAgain(page).click();
    await expect(sheetTitle(page)).toBeVisible();
    await expect(mismatchTitle(page)).toBeHidden();

    // AV-029: X on the mismatch pop-up closes it; still unverified with the badge
    await fillCard(page, TEST_CARDS.postcodeFails);
    await verifyButton(page).click();
    await expect(mismatchTitle(page)).toBeVisible({ timeout: 30_000 });
    await closeX(page).click();
    await expect(mismatchTitle(page)).toBeHidden();
    await page.goto('/profile');
    await expect(page.getByText(AV.unverified, { exact: true }).first()).toBeVisible();
  });

  test('AV-030 Several failed checks in a row are not blocked', async ({ page }) => {
    test.setTimeout(6 * 60_000);
    const cards = [TEST_CARDS.line1Fails, TEST_CARDS.postcodeFails, TEST_CARDS.bothFail, TEST_CARDS.cvcFails, TEST_CARDS.line1Fails, TEST_CARDS.postcodeFails];
    for (const [i, card] of cards.entries()) {
      await failCheck(page, card);
      await expect(page.getByText(/too many|try again (in|later)|wait/i), `attempt ${i + 1}: no limit message`).toHaveCount(0);
      await tryAgain(page).click();
      await expect(sheetTitle(page), `attempt ${i + 1}: Try again opens the card pop-up`).toBeVisible();
    }
    // The 7th attempt with a passing card is checked on Thursdays (AV-E2E-02), so this resident stays unverified.
  });

  test('AV-045 No connection when clicking Verify: nothing is checked; back online it works', async ({ page, context }) => {
    await openCardSheet(page);
    await fillCard(page, TEST_CARDS.line1Fails);
    const before = await status(page);
    await context.setOffline(true);
    await verifyButton(page).click();
    await page.waitForTimeout(4_000);
    const shown = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ');
    console.log(`AV-045 offline: ${shown.match(/[^.]*(connection|offline|network)[^.]*\./i)?.[0] || '(no connection message found)'}`);
    await expect.soft(page.getByText(/no (internet )?connection|you.re offline|network/i).first(), 'a no-connection message shows').toBeVisible({ timeout: 2_000 });
    await expect(page.getByRole('heading', { name: AV.successHeading })).toHaveCount(0);
    await context.setOffline(false);
    const after = await status(page);
    expect(after.updated_at ?? null, 'no check was sent while offline').toBe(before.updated_at ?? null);
    // Back online: the check runs normally (this card fails, so the resident stays unverified)
    await failCheck(page, TEST_CARDS.line1Fails);
  });

  test('AV-048 Refreshing with the card pop-up open closes it and sends nothing', async ({ page }) => {
    await openCardSheet(page);
    await fillCard(page, TEST_CARDS.line1Fails);
    const before = await status(page);
    await page.reload();
    await expect(page.getByRole('heading', { name: AV.verifyHeading })).toBeVisible();
    await expect(sheetTitle(page)).toBeHidden();
    const after = await status(page);
    expect(after.updated_at ?? null, 'nothing was sent').toBe(before.updated_at ?? null);
  });

  for (const [label, width, height] of [['desktop', 1280, 800], ['tablet', 744, 1133], ['mobile', 393, 852]] as const) {
    test(`AV-081 Verify screen and card pop-up fit the ${label} width (${width} px)`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto(AV.verifyPath);
      await expect(page.getByRole('heading', { name: AV.verifyHeading })).toBeVisible();
      const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(await overflow(), 'verify screen: no sideways scrolling').toBeLessThanOrEqual(1);
      await page.getByRole('button', { name: 'Verify my address' }).click();
      await expect(sheetTitle(page)).toBeVisible({ timeout: 15_000 });
      await cardFrame(page);
      expect(await overflow(), 'card pop-up: no sideways scrolling').toBeLessThanOrEqual(1);
      await verifyButton(page).scrollIntoViewIfNeeded();
      await expect(verifyButton(page)).toBeInViewport();
      await expect(closeX(page)).toBeInViewport();
    });
  }
});

test.describe('Address verification, pass with a card (web)', () => {
  test.beforeEach(() => needsInbox());

  // Thursdays only: signs up a new resident (one code email), fails once, then passes.
  test('AV-E2E-01 AV-E2E-02 AV-003 AV-017 AV-020 AV-024 AV-025 AV-043 Fail, Try again, pass: success pop-up, verified everywhere @journey-b', async ({ page, browser }) => {
    test.setTimeout(8 * 60_000);
    await freshMember(page, 'avpass');
    await page.goto('/profile');
    await expect(page.getByText(AV.unverified, { exact: true }).first()).toBeVisible();

    // A second browser, signed in as the same resident, with the profile already open (AV-043)
    const cookies = await page.context().storageState();
    const other: BrowserContext = await browser.newContext({ storageState: cookies });
    const otherPage = await other.newPage();
    await otherPage.goto('/profile');
    await expect(otherPage.getByText(AV.unverified, { exact: true }).first()).toBeVisible();

    // AV-E2E-02: fail, Try again, then the passing card
    await page.getByRole('link', { name: 'Get verified' }).click();
    await page.getByRole('button', { name: 'Verify my address' }).click();
    await expect(sheetTitle(page)).toBeVisible({ timeout: 15_000 });
    await failCheck(page, TEST_CARDS.line1Fails);
    await tryAgain(page).click();
    await expect(sheetTitle(page)).toBeVisible();

    // AV-020: clicking Verify twice quickly sends one check to Stripe
    const confirms: string[] = [];
    page.on('request', (r) => {
      if (/api\.stripe\.com\/v1\/setup_intents\/[^/]+\/confirm/.test(r.url())) confirms.push(r.url());
    });
    await fillCard(page, TEST_CARDS.plain);
    await verifyButton(page).dblclick();

    // AV-017 / AV-024: success pop-up with Proceed
    await expect(page.getByRole('heading', { name: AV.successHeading })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(AV.successText)).toBeVisible();
    expect(confirms.length, 'one card check sent').toBe(1);
    const s = await status(page);
    expect(s.is_verified).toBe(true);
    expect(s.card_last4).toBe('4242');
    await page.getByRole('link', { name: 'Proceed' }).or(page.getByRole('button', { name: 'Proceed' })).first().click();

    // AV-003 / AV-025: back on the profile, verified: no badge, no Get verified, only Edit profile
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByText(AV.unverified, { exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Get verified' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Edit profile' })).toBeVisible();

    // AV-043: the other browser shows verified after reopening the profile, without logging out
    await otherPage.goto('/home/feed');
    await otherPage.goto('/profile');
    await expect(otherPage.getByText(AV.unverified, { exact: true }), 'second browser: no badge').toHaveCount(0);
    await expect(otherPage.getByRole('link', { name: 'Get verified' }), 'second browser: no Get verified').toHaveCount(0);
    await other.close();
  });
});

test.describe('Address verification: not automated yet', () => {
  const reasons: [string, string][] = [
    ['AV-006 AV-008 AV-023 AV-047 AV-056 AV-063 AV-080', 'app only'],
    ['AV-004 AV-005 AV-025 (labels)', 'needs a verified and an unverified neighbour with Feed posts and comments (TD-23); Home feed tests come next'],
    ['AV-011 AV-031 to AV-042', 'blocked actions need the Committee board, Updates and Feed poll set-up (TD-28) and API checks; added with those features'],
    ['AV-018 AV-064 AV-065 AV-073 AV-074 AV-077 AV-078', 'need backend or Stripe dashboard access (TD-29)'],
    ['AV-024 (X instead of Proceed)', 'needs a second fresh resident; to be added once change of address can make a resident unverified again'],
    ['AV-049', 'needs backend to count checks'],
    ['AV-050 AV-E2E-07', 'Deutsch: added with the Profile & Settings language tests'],
    ['AV-051 to AV-053 AV-E2E-04', 'change home address: added with Profile & Settings'],
    ['AV-054 to AV-076 AV-E2E-05 AV-E2E-06', 'contest needs the switch turned on and backend approve/reject (TD-24, TD-26)'],
    ['AV-079', 'needs the analytics debug view (TD-19)'],
  ];
  for (const [ids, why] of reasons) test.skip(`${ids}: ${why}`, () => {});
});
