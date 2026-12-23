import { expect, Page } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { AUTH, continueButton, loginButton, openSignIn, passwordField, submitEmail } from './auth';
import { inboxEmail, waitForCode } from './inbox';
import { chooseHomeType, ONB, PASSWORD, pickAddress, signUpToAddress } from './onboarding';

/**
 * Parked test accounts, to save sign-up code emails.
 *
 * Tests that only look at a step (and never move the account past it) share an account that is
 * "parked" on that step, with a fixed address like keysqa+qa-pool-address@gmail.com.
 * It is signed up once (one code email, ever) and after that it just logs in with the password.
 * Logging in brings the person back to the step where they stopped (ONB-163, ONB-165).
 * If a parked account has somehow moved past its step, the test signs up a new account instead and says so.
 */

/** Files kept between runs (the workflow saves and restores this folder). */
export const STATE_DIR = process.env.QA_STATE_DIR || os.tmpdir();
export const statePath = (name: string) => {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  return path.join(STATE_DIR, name);
};

export function poolAddress(name: string): string {
  const [user, domain] = inboxEmail.split('@');
  return `${user}+qa-pool-${name}@${domain}`.toLowerCase();
}

/** Logs in to the parked account, or signs it up the first time. Returns the path it lands on. */
async function openPoolAccount(page: Page, name: string): Promise<string> {
  const email = poolAddress(name);
  await openSignIn(page);
  const since = new Date();
  await submitEmail(page, email);
  await page.waitForURL(new RegExp(`(${AUTH.loginPath}|${AUTH.verifyPath})$`), { timeout: 20_000 });

  if (page.url().endsWith(AUTH.verifyPath)) {
    // First time this parked account is used: sign it up (one code email).
    console.log(`PARKED ACCOUNT "${name}" is new: signing it up`);
    await page.locator('input[name="code"]').fill(await waitForCode(email, since));
    await continueButton(page).click();
    await expect(page.getByRole('heading', { name: AUTH.accountSetupHeading })).toBeVisible();
    await page.locator('input[name="firstName"]').fill('Qa');
    await page.locator('input[name="lastName"]').fill(name === 'profile' ? 'Profile' : 'Parked');
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.locator('input[name="confirmPassword"]').fill(PASSWORD);
    await continueButton(page).click();
    await expect(page.getByRole('heading', { name: AUTH.homeAddressHeading })).toBeVisible({ timeout: 20_000 });
  } else {
    await passwordField(page).fill(PASSWORD);
    await loginButton(page).click();
    await expect(page).not.toHaveURL(/\/auth/, { timeout: 20_000 });
    await page.waitForTimeout(1_500);
  }
  return new URL(page.url()).pathname;
}

/**
 * A signed-in account sitting on "What's your home address?", ready for tests that look at the
 * address step and the screens after it WITHOUT joining or creating anything.
 */
export async function parkedAtAddress(page: Page): Promise<string> {
  const where = await openPoolAccount(page, 'address');
  if (where !== ONB.addressPath) await page.goto(ONB.addressPath);
  const onAddress = await page
    .getByRole('heading', { name: AUTH.homeAddressHeading })
    .waitFor({ timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  if (onAddress) return poolAddress('address');
  console.log(`PARKED ACCOUNT "address" is no longer on the address step (on ${where}): signing up a new account for this test`);
  await page.context().clearCookies();
  return signUpToAddress(page, 'address');
}

/** Joins Elmhurst Road Neighbours as a house and stops on profile setup. */
export async function joinElmhurstToProfile(page: Page) {
  await pickAddress(page, ONB.joinStreet);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: ONB.pickCommunityHeading })).toBeVisible({ timeout: 15_000 });
  await page.locator('input[name="communityId"]').first().check({ force: true });
  await page.getByRole('button', { name: /^Join/ }).click();
  await chooseHomeType(page, 'House');
  await page.getByRole('link', { name: 'Enter community' }).click();
  await page.getByRole('link', { name: 'Skip for now' }).click();
  await expect(page.getByRole('heading', { name: ONB.profileHeading })).toBeVisible();
}

/**
 * A signed-in member of Elmhurst Road Neighbours sitting on "Add a profile picture and bio",
 * for tests that try photos and the bio WITHOUT pressing Continue.
 */
export async function parkedAtProfile(page: Page): Promise<string> {
  const where = await openPoolAccount(page, 'profile');
  if (where === ONB.addressPath) await joinElmhurstToProfile(page); // first use: take it to profile setup once
  else if (where !== ONB.profilePath) await page.goto(ONB.profilePath);
  const onProfile = await page
    .getByRole('heading', { name: ONB.profileHeading })
    .waitFor({ timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  if (onProfile) return poolAddress('profile');
  console.log(`PARKED ACCOUNT "profile" is no longer on profile setup (on ${where}): signing up a new account for this test`);
  await page.context().clearCookies();
  const email = await signUpToAddress(page, 'profile', 'Qa', 'Profile');
  await joinElmhurstToProfile(page);
  return email;
}

/**
 * A resident of Elmhurst Road Neighbours who finished onboarding and skipped address verification
 * (so is unverified). `name` picks which parked member, e.g. 'member' or 'member-b'.
 * Returns the email and the path the account landed on after logging in.
 */
export async function parkedMember(page: Page, name = 'member'): Promise<{ email: string; where: string }> {
  let where = await openPoolAccount(page, name);
  if (where === ONB.addressPath) {
    // First use: join Elmhurst Road Neighbours as a house, skip verification, finish onboarding once.
    await finishAsUnverifiedMember(page);
  } else if (where.startsWith('/onboarding')) {
    throw new Error(`PARKED ACCOUNT "${name}" is stuck part-way through onboarding (on ${where})`);
  }
  await clearWelcomeAndTour(page);
  where = new URL(page.url()).pathname;
  return { email: poolAddress(name), where };
}

/** From the address step: join Elmhurst Road Neighbours as a house, skip verification and finish onboarding. */
export async function finishAsUnverifiedMember(page: Page) {
  await joinElmhurstToProfile(page);
  await page.locator('input[name="safety"]').check({ force: true });
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: ONB.inviteHeading })).toBeVisible();
  await page.getByRole('link', { name: /^(Skip|Continue)$/ }).click();
  await expect(page).toHaveURL(/\/home/, { timeout: 20_000 });
  await clearWelcomeAndTour(page);
}

/** A brand-new unverified resident of Elmhurst Road Neighbours (one sign-up code email). */
export async function freshMember(page: Page, tag: string): Promise<string> {
  const email = await signUpToAddress(page, tag, 'Qa', 'Verify');
  await finishAsUnverifiedMember(page);
  return email;
}

/** Skips the product tour ("Step 1 of 8") if it is showing on the page. */
export async function skipTour(page: Page) {
  const step = page.getByText(/^Step \d+ of \d+$/).first();
  if (await step.waitFor({ state: 'visible', timeout: 4_000 }).then(() => true).catch(() => false)) {
    await page.getByRole('button', { name: 'Skip', exact: true }).first().click();
    await step.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => undefined);
  }
}

/** Clears the one-off welcome post prompt and tour if they show. */
export async function clearWelcomeAndTour(page: Page) {
  if (/\/home/.test(page.url())) await skipTour(page);
  for (let i = 0; i < 12; i++) {
    const skip = page.getByRole('link', { name: 'Skip', exact: true }).or(page.getByRole('button', { name: 'Skip', exact: true })).first();
    const next = page.getByRole('button', { name: /^(Next|Done)$/ }).first();
    if (await skip.isVisible({ timeout: 1_500 }).catch(() => false)) await skip.click();
    else if (await next.isVisible({ timeout: 1_500 }).catch(() => false)) await next.click();
    else break;
    await page.waitForTimeout(400);
  }
}
