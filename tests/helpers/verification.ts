import { expect, Frame, Page } from '@playwright/test';

/**
 * Address verification on web (screens learned from the explorer run, 23 Dec 2026).
 * Dev uses Stripe in TEST mode, so only Stripe's published test card numbers are used here.
 */
export const AV = {
  verifyPath: '/verify',
  verifyHeading: 'Verify your home address.',
  explainerHeading: /How does address verification protect me and my community/i,
  sheetTitle: 'Verify address',
  successHeading: 'Successful',
  successText: 'Congratulations, your account has been verified.',
  mismatchHeading: /We couldn.t verify your address/i,
  unverified: 'Unverified',
};

/** Stripe test cards (never real cards). Which ones KEYS treats as pass or fail is logged by the explorer. */
export const TEST_CARDS = {
  plain: '4242424242424242', // Visa, all checks pass in Stripe test mode
  line1Fails: '4000000000000028', // address line 1 check fails
  postcodeFails: '4000000000000036', // postcode check fails
  bothFail: '4000000000000010', // address line 1 and postcode checks fail
  declined: '4000000000000002', // card declined
  cvcFails: '4000000000000101', // CVC check fails
};

/** The Stripe frame that holds the card number field. */
export async function cardFrame(page: Page): Promise<Frame> {
  for (let i = 0; i < 60; i++) {
    for (const f of page.frames()) {
      if (!/js\.stripe\.com/.test(f.url())) continue;
      if (await f.locator('input[name="number"], input[name="cardnumber"]').count().catch(() => 0)) return f;
    }
    await page.waitForTimeout(500);
  }
  const frames = page.frames().map((f) => f.url().slice(0, 100));
  throw new Error(`Stripe card fields did not load within 30 s. Frames on the page: ${JSON.stringify(frames)}`);
}

/** Opens "Verify address" from /verify and waits for the card fields. */
export async function openCardSheet(page: Page) {
  await page.goto(AV.verifyPath);
  await expect(page.getByRole('heading', { name: AV.verifyHeading })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Verify my address' }).click();
  await expect(page.getByRole('heading', { name: AV.sheetTitle })).toBeVisible({ timeout: 15_000 });
  return cardFrame(page);
}

/** Types a test card into the Stripe fields (any extra Stripe fields such as postcode are filled too). */
export async function fillCard(page: Page, number: string, opts: { expiry?: string; cvc?: string } = {}) {
  const f = await cardFrame(page);
  const num = f.locator('input[name="number"], input[name="cardnumber"]').first();
  await num.fill('');
  await num.pressSequentially(number, { delay: 20 });
  await f.locator('input[name="expiry"], input[name="exp-date"]').first().pressSequentially(opts.expiry ?? '1234', { delay: 20 });
  await f.locator('input[name="cvc"]').first().pressSequentially(opts.cvc ?? '123', { delay: 20 });
  const postal = f.locator('input[name="postalCode"], input[name="postal"]');
  if (await postal.count()) await postal.first().fill('RG1 5HY').catch(() => undefined);
}

/** Names of every input in the Stripe frames, for the log. */
export async function stripeInputs(page: Page) {
  const out: string[] = [];
  for (const f of page.frames()) {
    if (!/js\.stripe\.com/.test(f.url())) continue;
    for (const el of await f.locator('input, select').all()) {
      out.push(`${await el.getAttribute('name')}:${await el.getAttribute('autocomplete')}`);
    }
  }
  return out;
}
