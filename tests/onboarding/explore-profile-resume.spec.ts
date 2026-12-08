import { expect, Page, test } from '@playwright/test';
import path from 'path';
import { logIn } from '../helpers/auth';
import { describePage } from '../helpers/diagnostics';
import { needsInbox } from '../helpers/inbox';
import { bigBmp } from '../helpers/images';
import { chooseHomeType, ONB, PASSWORD, pickAddress, signUpToAddress } from '../helpers/onboarding';

/** Explorer for profile photo/bio/safety and for resuming onboarding (explore mode only). */

const FIX = path.join(__dirname, '..', 'fixtures');
async function show(page: Page, label: string) {
  await page.waitForTimeout(1_200);
  console.log(`\n--- ${label} ---\n${await describePage(page)}\n`);
}

test('EXPLORE Profile setup: photo, crop, types, size, bio, safety @explore', async ({ page }) => {
  needsInbox();
  test.setTimeout(8 * 60_000);
  await signUpToAddress(page, 'exprof', 'Qa', 'Photo');
  await pickAddress(page, ONB.joinStreet);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.locator('input[name="communityId"]').first().check({ force: true });
  await page.getByRole('button', { name: /^Join/ }).click();
  await chooseHomeType(page, 'House');
  await page.getByRole('link', { name: 'Enter community' }).click();
  await page.getByRole('link', { name: 'Skip for now' }).click();
  await expect(page.getByRole('heading', { name: ONB.profileHeading })).toBeVisible();
  await show(page, 'PROFILE');
  console.log(`BIO VALUE: "${await page.locator('textarea[name="about"]').inputValue()}"`);

  // Safety guidelines
  await page.getByRole('button', { name: 'Keys safety guidelines' }).click();
  await show(page, 'SAFETY GUIDELINES OPEN');
  const gotIt = page.getByRole('button', { name: /Got it|Close/i }).first();
  if (await gotIt.isVisible().catch(() => false)) await gotIt.click();
  await show(page, 'SAFETY CLOSED');

  // Continue without tick
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await show(page, 'CONTINUE WITHOUT TICK');

  // Photos
  const file = page.locator('input[type=file]');
  console.log(`FILE INPUT accept="${await file.getAttribute('accept')}"`);
  for (const f of ['photo.jpg', 'photo.png', 'photo.gif', 'photo.webp', 'photo.heic']) {
    await file.setInputFiles(path.join(FIX, f));
    await show(page, `AFTER PICKING ${f}`);
    const slider = page.getByRole('slider');
    console.log(`slider visible: ${await slider.isVisible().catch(() => false)}`);
    const done = page.getByRole('button', { name: /^Done$|Save|Apply/ }).first();
    if (await done.isVisible().catch(() => false)) {
      await done.click();
      await show(page, `AFTER DONE ${f}`);
    }
  }
  await file.setInputFiles({ name: 'big-photo.bmp', mimeType: 'image/bmp', buffer: bigBmp(16) });
  await show(page, 'AFTER PICKING 16 MB BMP');
  const done = page.getByRole('button', { name: /^Done$|Save|Apply/ }).first();
  if (await done.isVisible().catch(() => false)) {
    await done.click();
    await show(page, 'AFTER DONE BIG');
  }

  // Bio
  const bio = page.locator('textarea[name="about"]');
  await bio.fill('x'.repeat(170));
  console.log(`BIO LENGTH after typing 170: ${(await bio.inputValue()).length}`);
  await show(page, 'BIO 170');
});

test('EXPLORE Resume onboarding after logging out at each step @explore', async ({ page, browser }) => {
  needsInbox();
  test.setTimeout(8 * 60_000);
  const email = await signUpToAddress(page, 'exresume', 'Qa', 'Resume');

  const resumeAt = async (label: string) => {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await logIn(p, email, PASSWORD).catch((e) => console.log(`login error: ${e}`));
    await show(p, `RESUME after stopping at ${label}`);
    await ctx.close();
  };

  await show(page, 'ADDRESS (stop 1)');
  await resumeAt('address');

  await pickAddress(page, ONB.joinStreet);
  await page.reload();
  await show(page, 'ADDRESS AFTER REFRESH (picked, not continued)');
  await pickAddress(page, ONB.joinStreet);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: ONB.pickCommunityHeading })).toBeVisible({ timeout: 15_000 });
  await page.goBack();
  await show(page, 'BROWSER BACK FROM MATCH');
  await page.goForward();
  await page.locator('input[name="communityId"]').first().check({ force: true });
  await page.getByRole('button', { name: /^Join/ }).click();
  await expect(page.getByRole('heading', { name: ONB.homeTypeHeading })).toBeVisible({ timeout: 15_000 });
  await show(page, 'HOME TYPE (stop 2)');
  await page.goBack();
  await show(page, 'BROWSER BACK FROM HOME TYPE');
  await page.goto(ONB.homeTypePath);
  await resumeAt('home type');

  await chooseHomeType(page, 'House');
  await page.getByRole('link', { name: 'Enter community' }).click();
  await page.getByRole('link', { name: 'Skip for now' }).click();
  await expect(page.getByRole('heading', { name: ONB.profileHeading })).toBeVisible();
  await page.locator('textarea[name="about"]').fill('Typed but not saved');
  await page.reload();
  await show(page, 'PROFILE AFTER REFRESH');
  console.log(`BIO after refresh: "${await page.locator('textarea[name="about"]').inputValue()}"`);
  await resumeAt('profile');

  await page.locator('input[name="safety"]').check({ force: true });
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: ONB.inviteHeading })).toBeVisible();
  await resumeAt('invite');
});
