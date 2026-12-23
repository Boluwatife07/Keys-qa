import { expect, Page } from '@playwright/test';
import { parkedMember } from './pool';
import { AV, fillCard, openCardSheet, TEST_CARDS } from './verification';

/** A parked resident who is verified (verified once with Stripe's 4242 test card on dev, then kept). */
export async function parkedVerified(page: Page, name: string) {
  const r = await parkedMember(page, name);
  const s = await (await page.request.get('/api/users/verification-status')).json();
  if (!s.is_verified) {
    console.log(`PARKED ACCOUNT "${name}" is not verified yet: verifying it once with the test card`);
    await openCardSheet(page);
    await fillCard(page, TEST_CARDS.plain);
    await page.getByRole('button', { name: 'Verify', exact: true }).click();
    await expect(page.getByRole('heading', { name: AV.successHeading })).toBeVisible({ timeout: 30_000 });
    await page.goto('/home/feed');
  }
  return r;
}
