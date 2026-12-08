import { expect, Page } from '@playwright/test';
import { AUTH, openSignIn, submitEmail } from './auth';
import { freshAddress, waitForCode } from './inbox';

/** Screens and text seen on the live dev web app (explorer run, 8 Dec 2026). */
export const ONB = {
  addressPath: '/onboarding/address',
  matchPath: '/onboarding/match',
  createPath: '/onboarding/create',
  homeTypePath: '/onboarding/home-type',
  welcomePath: '/onboarding/welcome',
  verifyPath: '/onboarding/verify',
  profilePath: '/onboarding/profile',
  invitePath: '/onboarding/invite',
  pickCommunityHeading: 'Pick your community',
  homeTypeHeading: 'What type of home do you live in?',
  verifyHeading: 'Verify your home address.',
  profileHeading: 'Add a profile picture and bio',
  inviteHeading: 'Bring your neighbours closer',
  // A seeded test community on dev, and a street that matches it.
  joinStreet: 'Elmhurst Road Reading',
  joinCommunity: 'Elmhurst Road Neighbours',
  // Release 1 tour, in order (ONB-150).
  tourSteps: ["Share what’s on your mind", 'Committee posts', 'Your Calendar', 'Your Community', 'Your Profile'],
};

export const PASSWORD = 'Keys!Onboard2026';

export const suggestions = (page: Page) =>
  page.locator('[role=option], [role=listbox] li, ul li button').filter({ visible: true });
export const addressBox = (page: Page) => page.getByPlaceholder('Start typing your address');

/** Signs up a brand-new account and finishes account setup. Returns its email. Ends on the address screen. */
export async function signUpToAddress(page: Page, tag: string, firstName = 'Qa', lastName = 'Nightly') {
  const email = freshAddress(tag);
  await openSignIn(page);
  const since = new Date();
  await submitEmail(page, email);
  await expect(page).toHaveURL(new RegExp(`${AUTH.verifyPath}$`), { timeout: 15_000 });
  await page.locator('input[name="code"]').fill(await waitForCode(email, since));
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: AUTH.accountSetupHeading })).toBeVisible();
  await page.locator('input[name="firstName"]').fill(firstName);
  await page.locator('input[name="lastName"]').fill(lastName);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('input[name="confirmPassword"]').fill(PASSWORD);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: AUTH.homeAddressHeading })).toBeVisible({ timeout: 20_000 });
  return email;
}

/** Types an address search and picks a suggestion (the first, or one matching `pick`). Returns its text. */
export async function pickAddress(page: Page, query: string, pick?: (texts: string[]) => number) {
  await addressBox(page).fill('');
  await addressBox(page).pressSequentially(query, { delay: 30 });
  await expect(suggestions(page).first(), `address suggestions for "${query}"`).toBeVisible({ timeout: 15_000 });
  const texts = (await suggestions(page).allTextContents()).map((t) => t.trim());
  const index = pick ? Math.max(0, pick(texts)) : 0;
  // Picking loads the full address (and a map) before Continue works: wait for it.
  const details = page.waitForResponse((r) => /\/address-lookup\/[^/?]+/.test(r.url()) && r.request().method() === 'GET', { timeout: 15_000 });
  await suggestions(page).nth(index).click();
  await details;
  await page.waitForTimeout(800);
  return texts[index];
}

/** Picks a house on the searched street ("12 Cedar Road, ..."), not a business or a block. */
export const houseOnStreet = (query: string) => (texts: string[]) => {
  const streetName = query.split(' ').slice(0, -1).join(' ').toLowerCase();
  const onStreet = texts.findIndex((t) => new RegExp(`^\\d+[a-z]?\\s+${streetName}`, 'i').test(t.trim()));
  return onStreet >= 0 ? onStreet : texts.findIndex((t) => /^\d+[a-z]?\s+\S/i.test(t.trim())); // else any numbered house
};

/** On "What type of home do you live in?": picks House (0) or Building (1) and proceeds. */
export async function chooseHomeType(page: Page, which: 'House' | 'Building') {
  await expect(page.getByRole('heading', { name: ONB.homeTypeHeading })).toBeVisible({ timeout: 15_000 });
  await page.locator('input[name="homeType"]').nth(which === 'House' ? 0 : 1).check({ force: true });
  await page.getByRole('button', { name: 'Proceed' }).click();
}

/** From the completion screen to Home, taking the shortest path (skip verify, no photo, skip invite). */
export async function finishQuickly(page: Page) {
  await page.getByRole('link', { name: 'Enter community' }).click();
  await page.getByRole('link', { name: 'Skip for now' }).click();
  await expect(page.getByRole('heading', { name: ONB.profileHeading })).toBeVisible();
  await page.locator('input[name="safety"]').check({ force: true });
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: ONB.inviteHeading })).toBeVisible();
  await page.getByRole('link', { name: 'Skip', exact: true }).click();
  await expect(page).toHaveURL(/\/home\/feed/);
}

/** Clicks Next on every tour card and Done on the last. Returns the card titles in order. */
export async function walkTour(page: Page): Promise<string[]> {
  const titles: string[] = [];
  for (let i = 0; i < 15; i++) {
    const next = page.getByRole('button', { name: 'Next', exact: true });
    const done = page.getByRole('button', { name: 'Done', exact: true });
    await expect(next.or(done).first()).toBeVisible({ timeout: 10_000 });
    const headings = (await page.getByRole('heading').allTextContents()).map((h) => h.trim());
    const card = headings.find((h) => !['Feed', 'Messages', 'Create post'].includes(h) && !h.startsWith('Calendar') && !h.startsWith('Welcome to'));
    titles.push(card || '(no title)');
    if (await done.isVisible().catch(() => false)) {
      await done.click();
      break;
    }
    await next.click();
    await page.waitForTimeout(400);
  }
  return titles;
}
