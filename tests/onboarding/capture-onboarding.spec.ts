import { expect, Page, test } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { AUTH, openSignIn, submitEmail, testEmail } from '../helpers/auth';
import { needsInbox } from '../helpers/inbox';
import { chooseHomeType, houseOnStreet, ONB, pickAddress, signUpToAddress, walkTour } from '../helpers/onboarding';

/**
 * Capture (explore mode only): walks every web onboarding screen at the desktop design size
 * (1280 wide) and saves a screenshot plus the visible text of each one into screens/,
 * for comparing against the Resident WEB (Phase 1) Figma frames.
 */

test.use({ viewport: { width: 1280, height: 832 }, permissions: ['clipboard-read', 'clipboard-write'] });
const OUT = path.join(__dirname, '..', '..', 'screens');
fs.mkdirSync(OUT, { recursive: true });

let n = 0;
async function snap(page: Page, name: string) {
  await page.waitForTimeout(1_200);
  n++;
  const base = path.join(OUT, `${String(n).padStart(2, '0')}-${name}`);
  await page.screenshot({ path: `${base}.jpg`, type: 'jpeg', quality: 70, fullPage: true });
  const text = await page.evaluate(() => document.body.innerText);
  fs.writeFileSync(`${base}.txt`, `${page.url()}\n\n${text}`);
}

test.describe.configure({ mode: 'serial' });

test('CAPTURE A Sign-in, login, reset and the join path @explore', async ({ page, browser }) => {
  needsInbox();
  test.setTimeout(10 * 60_000);
  n = 0;
  // First visit and language
  await page.goto('/');
  await snap(page, 'first-visit');
  await page.goto('/auth');
  await snap(page, 'email-empty');
  await page.goto(`${AUTH.languagePath}?back=%2Fauth`);
  await snap(page, 'language');
  await openSignIn(page);
  await submitEmail(page, 'jane@');
  await snap(page, 'email-invalid');
  // Login and forgot password (existing test account, no password typed in)
  if (testEmail) {
    await submitEmail(page, testEmail);
    await snap(page, 'login-empty');
    await page.getByPlaceholder('Enter password').fill('Wrong-Password-1!');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await snap(page, 'login-incorrect');
    await page.goto(AUTH.resetPath);
    await snap(page, 'forgot-password');
  }
  // Sign-up: verify email (empty, invalid), account setup (empty, errors, filled)
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 832 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(15_000);
  // signUpToAddress does sign-up end to end; here we capture along the way by hand
  const { freshAddress, waitForCode } = await import('../helpers/inbox');
  const email = freshAddress('capture');
  await openSignIn(p);
  const since = new Date();
  await submitEmail(p, email);
  await expect(p).toHaveURL(new RegExp(`${AUTH.verifyPath}$`));
  await snap(p, 'verify-email-empty');
  await p.locator('input[name="code"]').fill('000001');
  await p.getByRole('button', { name: 'Continue', exact: true }).click();
  await snap(p, 'verify-email-invalid');
  await p.locator('input[name="code"]').fill(await waitForCode(email, since));
  await p.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(p.getByRole('heading', { name: AUTH.accountSetupHeading })).toBeVisible();
  await snap(p, 'account-setup-empty');
  await p.getByRole('button', { name: 'Continue', exact: true }).click();
  await snap(p, 'account-setup-errors');
  await p.locator('input[name="firstName"]').fill('Duncan');
  await p.locator('input[name="lastName"]').fill('Capture');
  await p.locator('input[name="password"]').fill('Keys!Onboard2026');
  await p.locator('input[name="confirmPassword"]').fill('Keys!Onboard2026x');
  await snap(p, 'account-setup-mismatch');
  await p.locator('input[name="confirmPassword"]').fill('Keys!Onboard2026');
  await snap(p, 'account-setup-filled');
  await p.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(p.getByRole('heading', { name: AUTH.homeAddressHeading })).toBeVisible({ timeout: 20_000 });
  await snap(p, 'address-default');
  await p.getByPlaceholder('Start typing your address').pressSequentially('Elmhurst Road Rea', { delay: 30 });
  await p.waitForTimeout(2_500);
  await snap(p, 'address-suggestions');
  await pickAddress(p, ONB.joinStreet);
  await snap(p, 'address-filled');
  await p.locator('input[name="communityCode"]').fill('ZZZZ9999');
  await p.getByRole('button', { name: 'Continue', exact: true }).click();
  await snap(p, 'address-code-error');
  await p.locator('input[name="communityCode"]').fill('');
  await p.getByRole('button', { name: /^Continue$|Continue without a code/ }).first().click();
  await expect(p.getByRole('heading', { name: ONB.pickCommunityHeading })).toBeVisible();
  await snap(p, 'match-pick-community');
  await p.locator('input[name="communityId"]').first().check({ force: true });
  await snap(p, 'match-selected');
  await p.getByRole('link', { name: 'Not my community' }).click();
  await snap(p, 'what-kind-of-area-street-greyed');
  await p.goBack();
  await p.locator('input[name="communityId"]').first().check({ force: true });
  await p.getByRole('button', { name: /^Join/ }).click();
  await expect(p.getByRole('heading', { name: ONB.homeTypeHeading })).toBeVisible();
  await snap(p, 'home-type-default');
  await p.locator('input[name="homeType"]').nth(1).check({ force: true });
  await snap(p, 'home-type-building-selected');
  await p.getByRole('button', { name: 'Proceed' }).click();
  await snap(p, 'pick-building-list');
  await p.locator('input[name="buildingId"]').first().check({ force: true }).catch(() => {});
  await snap(p, 'pick-building-selected');
  await p.getByRole('link', { name: /isn.t listed/i }).click();
  await snap(p, 'name-building-empty');
  await p.getByRole('button', { name: 'Create building' }).click();
  await snap(p, 'name-building-error-empty');
  await p.locator('input[name="name"]:visible').fill('qa house 12081842');
  await p.getByRole('button', { name: 'Create building' }).click();
  await snap(p, 'name-building-duplicate');
  await p.getByRole('link', { name: /Pick it from the list/ }).click();
  await p.locator('input[name="buildingId"]').first().check({ force: true });
  await p.getByRole('button', { name: /^Join/ }).click();
  await expect(p.getByRole('heading', { name: /^Welcome to/ })).toBeVisible();
  await snap(p, 'welcome-to-community');
  await p.getByRole('link', { name: 'Enter community' }).click();
  await snap(p, 'verify-almost-done');
  await p.getByRole('button', { name: 'How does address verification protect me?' }).click();
  await snap(p, 'verify-explainer');
  await p.goto(ONB.verifyPath);
  await p.getByRole('button', { name: 'Verify my address' }).click();
  await snap(p, 'verify-choose-method');
  await p.goto(ONB.verifyPath);
  await p.getByRole('link', { name: 'Skip for now' }).click();
  await expect(p.getByRole('heading', { name: ONB.profileHeading })).toBeVisible();
  await snap(p, 'profile-empty');
  await p.getByRole('button', { name: 'Continue', exact: true }).click();
  await snap(p, 'profile-error-no-tick');
  await p.locator('input[type=file]').setInputFiles(path.join(__dirname, '..', 'fixtures', 'photo.gif'));
  await snap(p, 'profile-photo-error');
  await p.locator('input[type=file]').setInputFiles(path.join(__dirname, '..', 'fixtures', 'photo.jpg'));
  await p.locator('textarea[name="about"]').fill('Hi neighbours! I am new to the area and excited to meet people nearby.');
  await snap(p, 'profile-filled');
  await p.getByRole('button', { name: 'Keys safety guidelines' }).click();
  await snap(p, 'profile-safety-popup');
  await p.getByRole('button', { name: 'Got it' }).click();
  await p.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(p.getByRole('heading', { name: ONB.inviteHeading })).toBeVisible();
  await snap(p, 'invite');
  await p.getByRole('button', { name: /Tap to copy link/ }).click();
  await p.waitForTimeout(300);
  await snap(p, 'invite-link-copied');
  await p.getByRole('link', { name: /^(Skip|Continue)$/ }).click();
  await snap(p, 'welcome-post-overlay');
  await p.getByRole('button', { name: 'Post now' }).click();
  await snap(p, 'welcome-post-composer');
  await p.getByRole('button', { name: 'Post', exact: true }).click();
  await p.waitForTimeout(500);
  await snap(p, 'welcome-post-published');
  for (let i = 1; i <= 8; i++) {
    const next = p.getByRole('button', { name: 'Next', exact: true });
    const done = p.getByRole('button', { name: 'Done', exact: true });
    if (!(await next.or(done).first().isVisible().catch(() => false))) break;
    await snap(p, `tour-${i}`);
    if (await done.isVisible().catch(() => false)) { await done.click(); break; }
    await next.click();
  }
  await snap(p, 'home-feed');
  await ctx.close();
});

test('CAPTURE B Pioneer: street community and development screens @explore', async ({ page }) => {
  needsInbox();
  test.setTimeout(10 * 60_000);
  n = 100;
  await signUpToAddress(page, 'capturepio', 'Qa', 'Pioneer');
  const street = 'Harehills Lane Leeds';
  await pickAddress(page, street, houseOnStreet(street));
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForTimeout(1_500);
  await snap(page, 'pioneer-matching');
  await page.getByRole('link', { name: /Create my community|Not my community/ }).first().click();
  await snap(page, 'what-kind-of-area-default');
  await page.locator('input[name="type"]').nth(0).check({ force: true }).catch(() => {});
  await snap(page, 'what-kind-of-area-street-selected');
  if (await page.locator('input[name="type"]').nth(0).isEnabled()) {
    await page.getByRole('button', { name: 'Proceed' }).click();
    await snap(page, 'pioneering-a-street');
    await page.goBack();
  }
  await page.locator('input[name="type"]').nth(1).check({ force: true });
  await snap(page, 'what-kind-of-area-development-selected');
  await page.getByRole('button', { name: 'Proceed' }).click();
  await snap(page, 'development-name-empty');
  await page.locator('input[name="name"]').fill('Riverside Quarter');
  await page.getByRole('button', { name: 'Proceed' }).click();
  await snap(page, 'development-name-exact-match');
  await page.locator('input[name="name"]').fill('The Riverside Quarter Estate');
  await page.getByRole('button', { name: 'Proceed' }).click();
  await snap(page, 'development-name-check-list');
  await page.getByRole('button', { name: /^Join Riverside Quarter/ }).click();
  await snap(page, 'development-join-existing');
  await page.goBack();
  await page.getByRole('button', { name: 'Continue with creation' }).click();
  await snap(page, 'development-are-you-sure');
  // Don't create a development with a Riverside-like name (it would block the name-check test): go back and use a made-up name.
  await page.getByRole('button', { name: 'Go back' }).or(page.getByRole('link', { name: 'Go back' })).first().click();
  await page.getByRole('link', { name: /Back to the development.s name/ }).click();
  await page.locator('input[name="name"]').fill(`Zapek Morvol ${Date.now() % 10000}`);
  await page.getByRole('button', { name: 'Proceed' }).click();
  await page.waitForTimeout(3_000);
  await snap(page, 'shape-development');
  const boxes = page.getByRole('checkbox');
  for (let i = 1; i < Math.min(await boxes.count(), 3); i++) await boxes.nth(i).check({ force: true });
  await snap(page, 'shape-development-ticked');
  await page.getByRole('button', { name: 'Add streets' }).click();
  await chooseHomeType(page, 'House');
  await expect(page.getByRole('heading', { name: /is live/i })).toBeVisible({ timeout: 20_000 });
  await snap(page, 'community-is-live');
});

test('CAPTURE C Tablet and mobile widths of key screens @explore', async ({ page }) => {
  needsInbox();
  test.setTimeout(8 * 60_000);
  n = 200;
  const sizes = [
    { tag: 'tablet', width: 744, height: 1133 },
    { tag: 'mobile', width: 393, height: 852 },
  ];
  const both = async (name: string) => {
    for (const s of sizes) {
      await page.setViewportSize({ width: s.width, height: s.height });
      await snap(page, `${name}-${s.tag}`);
    }
    await page.setViewportSize({ width: 1280, height: 832 });
  };
  await page.goto('/auth');
  await both('email');
  await signUpToAddress(page, 'capturesizes', 'Qa', 'Sizes');
  await pickAddress(page, ONB.joinStreet);
  await both('address-filled');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: ONB.pickCommunityHeading })).toBeVisible();
  await page.locator('input[name="communityId"]').first().check({ force: true });
  await both('match-selected');
  await page.getByRole('button', { name: /^Join/ }).click();
  await chooseHomeType(page, 'House');
  await page.getByRole('link', { name: 'Enter community' }).click();
  await expect(page.getByRole('heading', { name: ONB.verifyHeading })).toBeVisible();
  await both('verify-almost-done');
  await page.getByRole('link', { name: 'Skip for now' }).click();
  await page.locator('input[type=file]').setInputFiles(path.join(__dirname, '..', 'fixtures', 'photo.jpg'));
  await page.locator('textarea[name="about"]').fill('Hi neighbours! I am new to the area and excited to meet people nearby.');
  await page.locator('input[name="safety"]').check({ force: true });
  await both('profile-filled');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: ONB.inviteHeading })).toBeVisible();
  await page.getByRole('button', { name: /Tap to copy link/ }).click();
  await both('invite-copied');
});
